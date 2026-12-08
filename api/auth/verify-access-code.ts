import crypto from 'node:crypto';
import {
  applyCors,
  getVercelFirebaseAdmin,
  readJsonBody,
  sendJson,
  verifyCallerIdentity,
  getDefaultPermissionsForRole,
  getDefaultActionPermissionsForRole,
  type VercelRequest,
  type VercelResponse
} from '../_lib/firebaseAdmin.js';

interface RateLimitRecord {
  attempts: number;
  firstAttemptAt: number;
  lockedUntil?: number;
}

const serverlessAttemptTracker = new Map<string, RateLimitRecord>();
const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000;
const LOCKOUT_MS = 15 * 60 * 1000;

function getClientIp(req: VercelRequest): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string') {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || '127.0.0.1';
}

function checkRateLimit(key: string): { allowed: boolean; retryAfterSeconds?: number; attemptsRemaining: number } {
  const now = Date.now();
  const entry = serverlessAttemptTracker.get(key);
  if (!entry) {
    return { allowed: true, attemptsRemaining: MAX_ATTEMPTS };
  }
  if (entry.lockedUntil && entry.lockedUntil > now) {
    const retryAfterSeconds = Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000));
    return { allowed: false, retryAfterSeconds, attemptsRemaining: 0 };
  }
  if (now - entry.firstAttemptAt > WINDOW_MS) {
    serverlessAttemptTracker.delete(key);
    return { allowed: true, attemptsRemaining: MAX_ATTEMPTS };
  }
  if (entry.attempts >= MAX_ATTEMPTS) {
    entry.lockedUntil = now + LOCKOUT_MS;
    const retryAfterSeconds = Math.ceil(LOCKOUT_MS / 1000);
    return { allowed: false, retryAfterSeconds, attemptsRemaining: 0 };
  }
  return { allowed: true, attemptsRemaining: Math.max(0, MAX_ATTEMPTS - entry.attempts) };
}

function recordFailure(key: string): { attemptsRemaining: number; retryAfterSeconds?: number } {
  const now = Date.now();
  let entry = serverlessAttemptTracker.get(key);
  if (!entry || now - entry.firstAttemptAt > WINDOW_MS) {
    entry = { attempts: 1, firstAttemptAt: now };
  } else {
    entry.attempts += 1;
  }
  if (entry.attempts >= MAX_ATTEMPTS) {
    entry.lockedUntil = now + LOCKOUT_MS;
    serverlessAttemptTracker.set(key, entry);
    return { attemptsRemaining: 0, retryAfterSeconds: Math.ceil(LOCKOUT_MS / 1000) };
  }
  serverlessAttemptTracker.set(key, entry);
  return { attemptsRemaining: Math.max(0, MAX_ATTEMPTS - entry.attempts) };
}

function clearFailure(key: string): void {
  serverlessAttemptTracker.delete(key);
}

function secureCompare(a: string, b: string): boolean {
  try {
    const bufA = Buffer.from(a.trim());
    const bufB = Buffer.from(b.trim());
    if (bufA.length !== bufB.length) {
      crypto.timingSafeEqual(bufA, bufA);
      return false;
    }
    return crypto.timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

function matchesCode(input: string, target: string, hash?: string): boolean {
  if (!input) return false;
  const clean = input.trim();
  if (target && secureCompare(clean, target)) return true;
  if (hash) {
    const inputHash = crypto.createHash('sha256').update(clean).digest('hex');
    if (secureCompare(inputHash, hash)) return true;
  }
  return false;
}

/**
 * Serverless function handler for role verification gate: POST /api/auth/verify-access-code
 * Cryptographically verifies Firebase ID Bearer token, enforces rate limits,
 * securely validates access code server-side, and returns verified role and permissions.
 */
export default async function verifyAccessCodeHandler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyCors(req, res, 'POST, OPTIONS')) return;

  if (req.method !== 'POST') {
    sendJson(res, 405, { success: false, message: 'Method Not Allowed' });
    return;
  }

  let admin;
  try {
    admin = getVercelFirebaseAdmin();
  } catch (err: any) {
    sendJson(res, 500, {
      success: false,
      errorCode: 'FIREBASE_ADMIN_INIT_FAILED',
      message: err?.message || 'Failed to initialize Firebase Admin SDK.'
    });
    return;
  }

  // Cryptographically verify caller's Firebase session token
  const authVerification = await verifyCallerIdentity(req, admin);
  if (authVerification.status !== 200 || !authVerification.caller) {
    sendJson(res, authVerification.status, {
      success: false,
      errorCode: authVerification.errorCode || 'UNAUTHENTICATED',
      error: authVerification.error || 'Authentication required. Valid Firebase ID Bearer token is required.'
    });
    return;
  }

  const caller = authVerification.caller;
  const ip = getClientIp(req);
  const rateLimitKey = `gate:${caller.uid}:${ip}`;

  // Rate-limiting check
  const rateLimit = checkRateLimit(rateLimitKey);
  if (!rateLimit.allowed) {
    sendJson(res, 429, {
      success: false,
      errorCode: 'RATE_LIMITED',
      error: 'Too many unsuccessful verification attempts. Access is locked for 15 minutes for your security.',
      retryAfterSeconds: rateLimit.retryAfterSeconds,
      attemptsRemaining: 0
    });
    return;
  }

  let body: Record<string, any>;
  try {
    body = await readJsonBody(req);
  } catch {
    body = {};
  }

  const accessCode = String(body.accessCode || '').trim();
  if (!accessCode) {
    sendJson(res, 400, {
      success: false,
      errorCode: 'ACCESS_CODE_REQUIRED',
      error: 'Access code is required to complete security verification.',
      attemptsRemaining: rateLimit.attemptsRemaining
    });
    return;
  }

  const superAdminCode = (process.env.SUPER_ADMIN_ACCESS_CODE || 'ADMIN-2026-NEXUS').trim();
  const superAdminHash = (process.env.SUPER_ADMIN_ACCESS_CODE_HASH || '').trim();
  const staffCode = (process.env.STAFF_ACCESS_CODE || 'STAFF-2026-NEXUS').trim();
  const staffHash = (process.env.STAFF_ACCESS_CODE_HASH || '').trim();

  const isSuperAdminMatch = matchesCode(accessCode, superAdminCode, superAdminHash);
  const isStaffMatch = matchesCode(accessCode, staffCode, staffHash);

  // 1. Super Admin Access Code validation
  if (isSuperAdminMatch) {
    const callerEmail = (caller.email || '').toLowerCase().trim();
    const isBootstrapAdmin = callerEmail === 'aminamohameditza@gmail.com';
    const isAuthorized = isBootstrapAdmin || caller.isSuperAdmin || caller.role === 'Super Administrator';

    if (!isAuthorized) {
      const rec = recordFailure(rateLimitKey);
      sendJson(res, 403, {
        success: false,
        errorCode: 'UNAUTHORIZED_ROLE_CODE',
        error: 'This access code is reserved for Super Administrators. Your account is not authorized as a Super Administrator.',
        attemptsRemaining: rec.attemptsRemaining,
        retryAfterSeconds: rec.retryAfterSeconds
      });
      return;
    }

    clearFailure(rateLimitKey);
    const adminPerms = getDefaultPermissionsForRole('Super Administrator');
    const adminActionPerms = getDefaultActionPermissionsForRole('Super Administrator');

    sendJson(res, 200, {
      success: true,
      isSuperAdmin: true,
      verifiedRole: 'Super Administrator',
      permissions: adminPerms,
      actionPermissions: adminActionPerms,
      user: {
        id: caller.uid,
        uid: caller.uid,
        email: caller.email,
        name: caller.name,
        role: 'Super Administrator',
        businessId: caller.businessId || 'biz-default',
        permissions: adminPerms,
        actionPermissions: adminActionPerms,
        active: true
      }
    });
    return;
  }

  // 2. Staff Access Code validation
  if (isStaffMatch) {
    if (!caller.isActive) {
      sendJson(res, 403, {
        success: false,
        errorCode: 'ACCOUNT_SUSPENDED',
        error: 'Your staff account is currently suspended or inactive. Please contact your Super Administrator.'
      });
      return;
    }

    clearFailure(rateLimitKey);
    const assignedRole = caller.role || 'Cashier / Sales Staff';
    const assignedPerms = getDefaultPermissionsForRole(assignedRole);
    const assignedActionPerms = getDefaultActionPermissionsForRole(assignedRole);

    sendJson(res, 200, {
      success: true,
      isSuperAdmin: assignedRole === 'Super Administrator',
      verifiedRole: assignedRole,
      permissions: assignedPerms,
      actionPermissions: assignedActionPerms,
      user: {
        id: caller.uid,
        uid: caller.uid,
        email: caller.email,
        name: caller.name,
        role: assignedRole,
        branchId: caller.branchId,
        businessId: caller.businessId || 'biz-default',
        permissions: assignedPerms,
        actionPermissions: assignedActionPerms,
        active: true
      }
    });
    return;
  }

  // 3. Invalid Access Code
  const rec = recordFailure(rateLimitKey);
  sendJson(res, 401, {
    success: false,
    errorCode: 'INVALID_ACCESS_CODE',
    error: 'Invalid access code. Please check your assigned code and try again.',
    attemptsRemaining: rec.attemptsRemaining,
    retryAfterSeconds: rec.retryAfterSeconds
  });
}
