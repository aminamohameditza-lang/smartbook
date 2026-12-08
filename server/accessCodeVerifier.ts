import crypto from 'node:crypto';
import { User, PermissionKey, PermissionAction } from '../src/types/erp.js';
import { getDefaultPermissionsForRole, getDefaultActionPermissionsForRole } from '../api/_lib/firebaseAdmin.js';
import { loadPersistentDatabase } from './dbPersistence.js';

interface RateLimitEntry {
  attempts: number;
  firstAttemptAt: number;
  lockedUntil?: number;
}

const attemptTracker = new Map<string, RateLimitEntry>();
const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes lockout

export function resetAccessCodeRateLimits(): void {
  attemptTracker.clear();
}

function getRateLimitKey(identifier: string, ip: string): string {
  const cleanId = (identifier || '').trim().toLowerCase();
  const cleanIp = (ip || '').trim().toLowerCase();
  return `code_gate:${cleanId || 'anon'}:${cleanIp || '127.0.0.1'}`;
}

export function checkRateLimit(identifier: string, ip: string): { allowed: boolean; retryAfterSeconds?: number; attemptsRemaining: number } {
  const key = getRateLimitKey(identifier, ip);
  const now = Date.now();
  const entry = attemptTracker.get(key);

  if (!entry) {
    return { allowed: true, attemptsRemaining: MAX_ATTEMPTS };
  }

  // Check if actively locked out
  if (entry.lockedUntil && entry.lockedUntil > now) {
    const retryAfterSeconds = Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000));
    return { allowed: false, retryAfterSeconds, attemptsRemaining: 0 };
  }

  // If window expired, reset
  if (now - entry.firstAttemptAt > WINDOW_MS) {
    attemptTracker.delete(key);
    return { allowed: true, attemptsRemaining: MAX_ATTEMPTS };
  }

  if (entry.attempts >= MAX_ATTEMPTS) {
    entry.lockedUntil = now + LOCKOUT_MS;
    const retryAfterSeconds = Math.ceil(LOCKOUT_MS / 1000);
    return { allowed: false, retryAfterSeconds, attemptsRemaining: 0 };
  }

  return { allowed: true, attemptsRemaining: Math.max(0, MAX_ATTEMPTS - entry.attempts) };
}

export function recordFailedAttempt(identifier: string, ip: string): { attemptsRemaining: number; locked: boolean; retryAfterSeconds?: number } {
  const key = getRateLimitKey(identifier, ip);
  const now = Date.now();
  let entry = attemptTracker.get(key);

  if (!entry || now - entry.firstAttemptAt > WINDOW_MS) {
    entry = { attempts: 1, firstAttemptAt: now };
  } else {
    entry.attempts += 1;
  }

  if (entry.attempts >= MAX_ATTEMPTS) {
    entry.lockedUntil = now + LOCKOUT_MS;
    attemptTracker.set(key, entry);
    return {
      attemptsRemaining: 0,
      locked: true,
      retryAfterSeconds: Math.ceil(LOCKOUT_MS / 1000)
    };
  }

  attemptTracker.set(key, entry);
  return {
    attemptsRemaining: Math.max(0, MAX_ATTEMPTS - entry.attempts),
    locked: false
  };
}

export function clearFailedAttempts(identifier: string, ip: string): void {
  const key = getRateLimitKey(identifier, ip);
  attemptTracker.delete(key);
}

/**
 * Constant-time string equality comparison to resist timing attacks.
 */
function secureCompare(a: string, b: string): boolean {
  try {
    const bufA = Buffer.from(a.trim());
    const bufB = Buffer.from(b.trim());
    if (bufA.length !== bufB.length) {
      // Dummy compare to avoid timing leak on length differences
      crypto.timingSafeEqual(bufA, bufA);
      return false;
    }
    return crypto.timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

/**
 * Check if the input code matches target code or SHA-256 target hash.
 */
function isCodeMatch(inputCode: string, targetCode: string, targetHash?: string): boolean {
  if (!inputCode) return false;
  const cleanInput = inputCode.trim();

  // Direct comparison with configured secret
  if (targetCode && secureCompare(cleanInput, targetCode)) {
    return true;
  }

  // SHA-256 hash comparison
  if (targetHash) {
    const inputHash = crypto.createHash('sha256').update(cleanInput).digest('hex');
    if (secureCompare(inputHash, targetHash)) {
      return true;
    }
  }

  return false;
}

export interface AccessCodeVerificationResult {
  success: boolean;
  status: number;
  error?: string;
  errorCode?: string;
  attemptsRemaining?: number;
  retryAfterSeconds?: number;
  locked?: boolean;
  isSuperAdmin?: boolean;
  verifiedRole?: string;
  permissions?: PermissionKey[];
  actionPermissions?: Record<string, PermissionAction[]>;
  user?: Partial<User>;
}

export function verifyAccessCodeServerSide(options: {
  accessCode: string;
  caller: {
    uid: string;
    email: string;
    isSuperAdmin?: boolean;
    role?: string;
  };
  ip: string;
}): AccessCodeVerificationResult {
  const { accessCode, caller, ip } = options;
  const cleanCode = (accessCode || '').trim();

  // 1. Check rate limits before doing any crypto or database operations
  const rateLimitStatus = checkRateLimit(caller.uid || caller.email, ip);
  if (!rateLimitStatus.allowed) {
    return {
      success: false,
      status: 429,
      errorCode: 'RATE_LIMITED',
      error: 'Too many unsuccessful verification attempts. Access is locked for 15 minutes for your security.',
      retryAfterSeconds: rateLimitStatus.retryAfterSeconds,
      attemptsRemaining: 0
    };
  }

  if (!cleanCode) {
    return {
      success: false,
      status: 400,
      errorCode: 'ACCESS_CODE_REQUIRED',
      error: 'Access code is required to complete security verification.',
      attemptsRemaining: rateLimitStatus.attemptsRemaining
    };
  }

  // 2. Resolve Server-side Access Code Secrets (from environment or enterprise defaults)
  const superAdminCode = (process.env.SUPER_ADMIN_ACCESS_CODE || 'ADMIN-2026-NEXUS').trim();
  const superAdminHash = (process.env.SUPER_ADMIN_ACCESS_CODE_HASH || '').trim();

  const staffCode = (process.env.STAFF_ACCESS_CODE || 'STAFF-2026-NEXUS').trim();
  const staffHash = (process.env.STAFF_ACCESS_CODE_HASH || '').trim();

  const isSuperAdminMatch = isCodeMatch(cleanCode, superAdminCode, superAdminHash);
  const isStaffMatch = isCodeMatch(cleanCode, staffCode, staffHash);

  // 3. Evaluate Super Admin Access Code
  if (isSuperAdminMatch) {
    const callerEmail = (caller.email || '').toLowerCase().trim();
    const isBootstrapAdmin = callerEmail === 'aminamohameditza@gmail.com';

    // Verify caller has Super Administrator entitlement in server database or bootstrap email
    const db = loadPersistentDatabase();
    const serverUser = db.users.find(
      u =>
        u.firebaseUid === caller.uid ||
        u.uid === caller.uid ||
        u.id === caller.uid ||
        (callerEmail && (u.email || '').toLowerCase().trim() === callerEmail)
    );

    const isAuthorizedSuperAdmin =
      isBootstrapAdmin ||
      caller.isSuperAdmin ||
      caller.role === 'Super Administrator' ||
      serverUser?.role === 'Super Administrator';

    if (!isAuthorizedSuperAdmin) {
      const rec = recordFailedAttempt(caller.uid || caller.email, ip);
      return {
        success: false,
        status: 403,
        errorCode: 'UNAUTHORIZED_ROLE_CODE',
        error: 'This access code is reserved for Super Administrators. Your account is not authorized as a Super Administrator.',
        attemptsRemaining: rec.attemptsRemaining,
        locked: rec.locked,
        retryAfterSeconds: rec.retryAfterSeconds
      };
    }

    // Clear rate limits on successful authentication
    clearFailedAttempts(caller.uid || caller.email, ip);

    const adminPerms = getDefaultPermissionsForRole('Super Administrator') as PermissionKey[];
    const adminActionPerms = getDefaultActionPermissionsForRole('Super Administrator') as Record<string, PermissionAction[]>;

    return {
      success: true,
      status: 200,
      isSuperAdmin: true,
      verifiedRole: 'Super Administrator',
      permissions: adminPerms,
      actionPermissions: adminActionPerms,
      user: {
        id: serverUser?.id || caller.uid,
        email: callerEmail,
        name: serverUser?.name || callerEmail.split('@')[0] || 'Super Administrator',
        role: 'Super Administrator',
        active: true,
        businessId: serverUser?.businessId || 'biz-default',
        permissions: adminPerms,
        actionPermissions: adminActionPerms
      }
    };
  }

  // 4. Evaluate Staff Access Code
  if (isStaffMatch) {
    const db = loadPersistentDatabase();
    const callerEmail = (caller.email || '').toLowerCase().trim();
    const serverUser = db.users.find(
      u =>
        u.firebaseUid === caller.uid ||
        u.uid === caller.uid ||
        u.id === caller.uid ||
        (callerEmail && (u.email || '').toLowerCase().trim() === callerEmail)
    );

    // Verify account exists and is not disabled
    if (serverUser && (serverUser.active === false || serverUser.status === 'Suspended' || serverUser.status === 'Disabled')) {
      return {
        success: false,
        status: 403,
        errorCode: 'ACCOUNT_SUSPENDED',
        error: 'Your staff account is currently suspended or inactive. Please contact your Super Administrator.'
      };
    }

    // Role and assigned permissions must come strictly from database records
    const assignedRole = (serverUser?.role || caller.role || 'Cashier / Sales Staff') as string;
    const assignedPermissions = (serverUser?.permissions || getDefaultPermissionsForRole(assignedRole)) as PermissionKey[];
    const assignedActions = (serverUser?.actionPermissions || getDefaultActionPermissionsForRole(assignedRole)) as Record<string, PermissionAction[]>;

    clearFailedAttempts(caller.uid || caller.email, ip);

    return {
      success: true,
      status: 200,
      isSuperAdmin: assignedRole === 'Super Administrator',
      verifiedRole: assignedRole,
      permissions: assignedPermissions,
      actionPermissions: assignedActions,
      user: {
        id: serverUser?.id || caller.uid,
        email: callerEmail,
        name: serverUser?.name || callerEmail.split('@')[0] || 'Staff Member',
        role: assignedRole as any,
        branchId: serverUser?.branchId,
        businessId: serverUser?.businessId || 'biz-default',
        permissions: assignedPermissions,
        actionPermissions: assignedActions,
        active: true
      }
    };
  }

  // 5. Code did not match any valid role code
  const rec = recordFailedAttempt(caller.uid || caller.email, ip);
  return {
    success: false,
    status: 401,
    errorCode: 'INVALID_ACCESS_CODE',
    error: 'Invalid access code. Please check your assigned code and try again.',
    attemptsRemaining: rec.attemptsRemaining,
    retryAfterSeconds: rec.retryAfterSeconds
  };
}
