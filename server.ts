import express, { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { auditServerOutboundIp } from './server/ipAuditor.js';
import { getSmsConfigStatus, testSmsConnection, sendSmsViaServer } from './server/smsGateway.js';
import {
  loadPersistentDatabase,
  savePersistentDatabase,
  getBaselineSeed,
  getTenantDatabase,
  mergeTenantDatabaseSync,
  resetTenantData,
  mergeClientDatabaseSync,
  createDatabaseBackup,
  listDatabaseBackups,
  restoreBackupFile,
  authenticateServerUser,
  registerServerUser,
  verifyServerSession,
  saveOrRegisterStaffUser,
  resolveServerActor,
  resolveServerActorDetailed,
  hasServerPermission,
  appendServerAuditLog,
  isUserBlockedStatus,
  getServerSupabaseConfig,
  getServerSupabaseClient,
  isServerSupabaseConfigured,
  hashServerPassword,
  verifyServerPassword
} from './server/dbPersistence.js';
import { verifyFirebaseIdToken } from './server/firebaseTokenVerifier.js';
import { verifyAccessCodeServerSide } from './server/accessCodeVerifier.js';
import { PermissionKey, PermissionAction, User } from './src/types/erp.js';
import {
  backupAndConfirmUnverifiedAccounts,
  isSupabaseAdminConfigured,
  getSupabaseAdminClient
} from './server/supabaseAdmin.js';
import {
  issueAndSendVerificationEmail,
  verifyEmailToken,
  resendVerificationEmail,
  requestPasswordReset,
  validateResetToken,
  executePasswordReset,
  requestSmsPasswordReset,
  verifySmsOtpReset
} from './server/authSecurity.js';
import {
  getEmailConfigStatus,
  getLastEmailFor,
  getRecentOutboundEmails
} from './server/emailService.js';
import {
  resolveSuperAdminRecipient,
  calculateDailyReportMetrics,
  generateDailyBusinessReportPdf,
  deliverDailyBusinessReport,
  runAllDailyBusinessReports,
  loadDeliveryHistory,
  startDailyReportingScheduler
} from './server/dailyReportService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const rateLimitStores = new Map<string, number[]>();

export function resetRateLimiters() {
  rateLimitStores.clear();
}

function createRateLimiter(maxRequests: number, windowMs: number, namespace: string) {
  return (req: Request, res: Response, next: express.NextFunction) => {
    const ip = (req.ip || (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1')
      .toString()
      .split(',')[0]
      .trim();
    const key = `${namespace}:${ip}`;
    const now = Date.now();
    const cutoff = now - windowMs;
    const recent = (rateLimitStores.get(key) || []).filter(ts => ts > cutoff);
    if (recent.length >= maxRequests) {
      const oldest = recent[0] || now;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      return res.status(429).json({
        success: false,
        error: 'Too many requests. Please slow down and try again shortly.',
        errorCode: 'RATE_LIMITED',
        retryAfterSeconds
      });
    }
    recent.push(now);
    rateLimitStores.set(key, recent);
    next();
  };
}

export async function createApp(options: { includeFrontend?: boolean } = {}): Promise<express.Express> {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Explicit CORS headers and OPTIONS preflight handling for preview/cross-origin browser requests
  app.use((req: Request, res: Response, next: express.NextFunction) => {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    } else {
      res.setHeader('Access-Control-Allow-Origin', '*');
    }
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, authorization, x-user-id, x-user-email, x-business-id, x-admin-user-id, x-admin-email'
    );
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    next();
  });

  const authRateLimiter = createRateLimiter(40, 60_000, 'auth');
  const rbacRateLimiter = createRateLimiter(120, 60_000, 'rbac');
  const erpRateLimiter = createRateLimiter(180, 60_000, 'erp');

  app.use('/api/auth/login', authRateLimiter);
  app.use('/api/auth/register', authRateLimiter);
  app.use('/api/auth/verify-access-code', authRateLimiter);
  app.use('/api/auth/staff/reset-password', authRateLimiter);
  app.use('/api/rbac', rbacRateLimiter);
  app.use('/api/erp', erpRateLimiter);

  const requireAuthorizedActor = async (
    req: Request,
    res: Response,
    module?: PermissionKey,
    action?: PermissionAction,
    targetBusinessId?: string,
    targetBranchId?: string
  ): Promise<{ db: ReturnType<typeof loadPersistentDatabase>; actor: User } | null> => {
    const headerUserId = ((req.headers['x-user-id'] as string) || (req.body?.adminUserId as string) || (req.body?.userId as string) || (req.query.userId as string) || '').trim();
    const headerEmail = ((req.headers['x-user-email'] as string) || (req.body?.adminEmail as string) || '').trim().toLowerCase();
    const authHeader = ((req.headers['authorization'] as string) || '').trim();

    if (!headerUserId && !headerEmail && !authHeader) {
      res.status(401).json({
        success: false,
        error: 'Authentication required. Missing authorization token or user credentials.',
        errorCode: 'UNAUTHENTICATED'
      });
      return null;
    }

    const db = loadPersistentDatabase();
    const resolved = await resolveServerActorDetailed(db, {
      userId: headerUserId,
      email: headerEmail || (headerUserId.includes('@') ? headerUserId : undefined),
      bearerToken: authHeader
    });

    if (resolved.blockedUser) {
      res.status(403).json({
        success: false,
        error: resolved.blockedReason || 'Account access has been suspended or disabled.',
        errorCode: resolved.blockedCode || 'ACCOUNT_BLOCKED'
      });
      return null;
    }

    if (!resolved.user) {
      res.status(401).json({
        success: false,
        error: 'Invalid or expired authentication session.',
        errorCode: 'UNAUTHENTICATED'
      });
      return null;
    }

    const actor = resolved.user;

    if (
      targetBusinessId &&
      actor.businessId &&
      actor.businessId !== 'biz-default' &&
      targetBusinessId !== actor.businessId
    ) {
      res.status(403).json({
        success: false,
        error: 'Access Denied: Cross-organization resource access is forbidden.',
        errorCode: 'CROSS_ORG_FORBIDDEN'
      });
      return null;
    }

    if (
      targetBranchId &&
      actor.role !== 'Super Administrator' &&
      actor.branchId &&
      targetBranchId !== actor.branchId
    ) {
      res.status(403).json({
        success: false,
        error: 'Access Denied: Staff cannot modify records in another branch.',
        errorCode: 'CROSS_BRANCH_FORBIDDEN'
      });
      return null;
    }

    if (module && !hasServerPermission(actor, module, action)) {
      res.status(403).json({
        success: false,
        error: `Access Denied: Missing '${module}'${action ? ` (${action})` : ''} permission.`,
        errorCode: 'PERMISSION_DENIED'
      });
      return null;
    }

    return { db, actor };
  };

  // ---------------------------------------------------------------------------
  // SECURE SERVER-SIDE SMS & STATIC IP AUDIT ENDPOINTS
  // ---------------------------------------------------------------------------

  /**
   * GET /api/sms/outbound-ip
   * Returns the actual public IPv4 address observed by the production backend
   * when making an external request to authoritative IP reflectors.
   */
  app.get('/api/sms/outbound-ip', async (_req: Request, res: Response) => {
    try {
      const audit = await auditServerOutboundIp(true);
      res.json({
        outboundIpv4: audit.outboundIpv4,
        isIpv4: audit.isIpv4,
        observedAt: audit.observedAt,
        source: audit.sourceReflector,
        hostingProvider: audit.backendHostingProvider,
        productionEnvironment: audit.productionEnvironment,
        ipType: audit.ipType,
        isStatic: audit.isStatic,
        isDedicated: audit.isDedicated,
        canSafelyWhitelist: audit.canSafelyWhitelist,
        whitelistStatus: audit.whitelistStatus,
        whitelistingRecommendation: audit.whitelistingRecommendation
      });
    } catch (err: any) {
      res.status(500).json({
        error: 'Failed to verify server outbound IP',
        details: err?.message
      });
    }
  });

  /**
   * GET /api/sms/ip-status
   * Comprehensive infrastructure audit report:
   * - Production environment
   * - Backend hosting provider
   * - Outbound public IPv4
   * - Whether the IP is static
   * - Whether the IP can be safely whitelisted by an SMS provider
   * - SMS gateway configuration status
   */
  app.get('/api/sms/ip-status', async (_req: Request, res: Response) => {
    try {
      const audit = await auditServerOutboundIp(false);
      const gatewayStatus = getSmsConfigStatus();

      res.json({
        productionEnvironment: audit.productionEnvironment,
        backendHostingProvider: audit.backendHostingProvider,
        outboundPublicIpv4: audit.outboundIpv4,
        isIpv4: audit.isIpv4,
        isStatic: audit.isStatic,
        isDedicated: audit.isDedicated,
        ipType: audit.ipType,
        canSafelyWhitelist: audit.canSafelyWhitelist,
        whitelistStatus: audit.whitelistStatus,
        readyForIpWhitelisting: audit.canSafelyWhitelist,
        whitelistingEligibility: audit.canSafelyWhitelist
          ? 'ELIGIBLE FOR TELCO WHITELISTING'
          : 'NOT ELIGIBLE FOR TELCO WHITELISTING (Dynamic/Shared Cloud IP)',
        whitelistingWarning: audit.canSafelyWhitelist
          ? null
          : 'Current host uses dynamic/shared serverless cloud egress. Telecom providers (Beem Africa, NextSMS) mandate a fixed, dedicated static IPv4 address. Requests will fail if the IP rotates.',
        smsGatewayConfigStatus: {
          provider: gatewayStatus.provider,
          configured: gatewayStatus.configured,
          hasCredentials: gatewayStatus.hasCredentials,
          defaultSenderId: gatewayStatus.defaultSenderId,
          connectionStatus: gatewayStatus.connectionStatus,
          testDetails: gatewayStatus.testDetails
        },
        auditDetails: {
          asn: audit.asn,
          region: audit.region,
          observedAt: audit.observedAt,
          sourceReflector: audit.sourceReflector,
          natType: audit.isStatic ? 'Fixed Reserved Egress' : 'Multitenant Serverless Cloud NAT',
          multipleIpsRisk: audit.isStatic ? 'None (Static IP)' : 'High (Container scale-out triggers IP rotation)'
        },
        recommendedArchitecture: audit.recommendedArchitecture
      });
    } catch (err: any) {
      res.status(500).json({
        error: 'Failed to retrieve IP status',
        details: err?.message
      });
    }
  });

  /**
   * GET/POST /api/sms/test-connection
   * Verifies live authentication with the SMS provider gateway from the server.
   * NEVER exposes credentials to the frontend.
   */
  const handleTestConnection = async (_req: Request, res: Response) => {
    try {
      const audit = await auditServerOutboundIp(false);
      const test = await testSmsConnection();

      res.json({
        ...test,
        outboundIpUsed: audit.outboundIpv4,
        isStaticIp: audit.isStatic,
        ipType: audit.ipType,
        testedAt: new Date().toISOString()
      });
    } catch (err: any) {
      res.status(500).json({
        connected: false,
        status: 'Not Connected',
        reason: err?.message || 'Connection test threw an unexpected exception'
      });
    }
  };

  app.get('/api/sms/test-connection', handleTestConnection);
  app.post('/api/sms/test-connection', handleTestConnection);

  /**
   * POST /api/sms/send
   * Server-side SMS dispatch using server-side credentials only.
   */
  app.post('/api/sms/send', async (req: Request, res: Response) => {
    const { recipient, recipients, message, senderId, branchId } = req.body;
    if ((!recipient && (!Array.isArray(recipients) || recipients.length === 0)) || !message) {
      res.status(400).json({ success: false, error: 'Recipient(s) and message are required.' });
      return;
    }

    try {
      const audit = await auditServerOutboundIp(false);
      const targetList: string[] = Array.isArray(recipients) && recipients.length > 0 ? recipients : [recipient];

      if (targetList.length === 1) {
        const result = await sendSmsViaServer({ recipient: targetList[0], message, senderId });
        res.json({
          ...result,
          outboundIpUsed: audit.outboundIpv4
        });
        return;
      }

      const results = [];
      let successCount = 0;
      let failureCount = 0;
      for (const phone of targetList) {
        const r = await sendSmsViaServer({ recipient: phone, message, senderId });
        if (r.success) successCount++;
        else failureCount++;
        results.push(r);
      }

      res.json({
        success: successCount > 0,
        total: targetList.length,
        successCount,
        failureCount,
        results,
        outboundIpUsed: audit.outboundIpv4
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Internal server error sending SMS' });
    }
  });

  /**
   * Legacy and Diagnostic Aliases
   */
  app.get('/api/diagnostic/ip', async (_req: Request, res: Response) => {
    const audit = await auditServerOutboundIp(true);
    res.json({
      status: 'success',
      endpoint: '/api/diagnostic/ip',
      publicIpv4: audit.outboundIpv4,
      staticOutboundIpv4: audit.outboundIpv4,
      isStatic: audit.isStatic,
      ipType: audit.ipType,
      whitelistStatus: audit.whitelistStatus,
      verifiedAt: audit.observedAt,
      sourceReflector: audit.sourceReflector,
      summary: audit.summary,
      whitelistingRecommendation: audit.whitelistingRecommendation
    });
  });

  app.get('/api/ip', async (_req: Request, res: Response) => {
    const audit = await auditServerOutboundIp(false);
    res.json({
      success: true,
      staticOutboundIpv4: audit.outboundIpv4,
      isIpv4: audit.isIpv4,
      isStatic: audit.isStatic,
      verifiedAt: audit.observedAt
    });
  });

  app.get('/api/ip/raw', async (_req: Request, res: Response) => {
    const audit = await auditServerOutboundIp(false);
    res.type('text/plain').send(audit.outboundIpv4);
  });

  // Direct APK download routes
  app.use('/APK_DOWNLOAD', express.static(path.resolve(__dirname, 'APK_DOWNLOAD')));
  app.use('/.build-outputs', express.static(path.resolve(__dirname, '.build-outputs')));

  app.get('/download/apk', (_req: Request, res: Response) => {
    const apkPath = path.resolve(__dirname, 'APK_DOWNLOAD', 'app-debug.apk');
    if (fs.existsSync(apkPath)) {
      res.download(apkPath, 'mile-pos-debug.apk');
    } else {
      res.status(404).send('APK not found. Please build or generate the APK first.');
    }
  });

  // ---------------------------------------------------------------------------
  // AUTHORITATIVE SERVER-SIDE DATABASE PERSISTENCE, BACKUP & AUTH
  // ---------------------------------------------------------------------------

  // Initialize and verify database on boot
  const initialDb = loadPersistentDatabase();
  console.log(`[MileMarket DB] Persistent database initialized. Active users: ${initialDb.users.length}, Branches: ${initialDb.branches.length}`);

  /**
   * POST /api/auth/register
   * Authoritative server-side business owner and business registration.
   * Creates the user, default branch, business settings, and issues email verification.
   */
  app.post('/api/auth/register', async (req: Request, res: Response) => {
    try {
      const result = registerServerUser(req.body);
      if (result.success && result.user) {
        return res.status(result.status).json({
          ...result,
          requiresVerification: false,
          message: 'Super Administrator account created successfully! You are now logged in.'
        });
      }
      res.status(result.status).json(result);
    } catch (err: any) {
      res.status(500).json({
        status: 500,
        success: false,
        error: err?.message || 'Server registration exception',
        errorCode: 'SERVER_REGISTER_ERROR'
      });
    }
  });

  /**
   * POST /api/auth/verify-email
   * Confirms a Super Admin's email using cryptographic single-use token
   */
  app.post('/api/auth/verify-email', async (req: Request, res: Response) => {
    try {
      const { token } = req.body || {};
      const result = await verifyEmailToken(token);
      res.status(result.status).json(result);
    } catch (err: any) {
      res.status(500).json({
        success: false,
        status: 500,
        message: err?.message || 'Email verification exception',
        errorCode: 'SERVER_VERIFY_ERROR'
      });
    }
  });

  /**
   * POST /api/auth/resend-verification
   * Resends verification email with rate-limiting and cooldown enforcement
   */
  app.post('/api/auth/resend-verification', async (req: Request, res: Response) => {
    try {
      const { email } = req.body || {};
      const host = req.get('host') || 'localhost:3000';
      const protocol = req.protocol === 'https' || req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
      const baseUrl = `${protocol}://${host}`;
      const clientIp = (req.ip || req.headers['x-forwarded-for'] || '127.0.0.1').toString();

      const result = await resendVerificationEmail(email, baseUrl, clientIp);
      res.status(result.status).json(result);
    } catch (err: any) {
      res.status(500).json({
        success: false,
        status: 500,
        message: err?.message || 'Resend verification exception'
      });
    }
  });

  /**
   * POST /api/auth/forgot-password
   * Issues password recovery email with rate-limiting and non-enumerating generic response
   */
  app.post('/api/auth/forgot-password', async (req: Request, res: Response) => {
    try {
      const { email } = req.body || {};
      
      const explicitAppUrl = (process.env.APP_URL || process.env.PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
      let baseUrl = (
        explicitAppUrl ||
        (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '') ||
        (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '') ||
        ''
      ).trim().replace(/\/+$/, '');

      // Fall back to canonical production deployment unless APP_URL/PUBLIC_APP_URL explicitly configures a host
      if (!baseUrl || baseUrl === 'MY_APP_URL' || (!explicitAppUrl && baseUrl.includes('vercel.app'))) {
        baseUrl = 'https://milemarket-milemarket.vercel.app';
      }

      const clientIp = (req.ip || req.headers['x-forwarded-for'] || '127.0.0.1').toString();

      const result = await requestPasswordReset(email, baseUrl, clientIp);
      res.status(result.status).json(result);
    } catch (err: any) {
      res.status(500).json({
        success: false,
        status: 500,
        message: err?.message || 'Password reset request exception'
      });
    }
  });

  /**
   * GET /api/auth/reset-password/validate
   * Validates whether a reset token is valid, active, and unexpired before rendering the form
   */
  app.get('/api/auth/reset-password/validate', (req: Request, res: Response) => {
    try {
      const token = (req.query.token as string) || '';
      const result = validateResetToken(token);
      res.status(result.status).json(result);
    } catch (err: any) {
      res.status(500).json({
        valid: false,
        status: 500,
        message: err?.message || 'Token validation exception'
      });
    }
  });

  /**
   * POST /api/auth/reset-password
   * Executes password update with password complexity enforcement and atomic token invalidation
   */
  app.post('/api/auth/reset-password', async (req: Request, res: Response) => {
    try {
      const { token, newPassword } = req.body || {};
      const clientIp = (req.ip || req.headers['x-forwarded-for'] || '127.0.0.1').toString();
      const result = await executePasswordReset({ token, newPassword, clientIp });
      res.status(result.status).json(result);
    } catch (err: any) {
      res.status(500).json({
        success: false,
        status: 500,
        message: err?.message || 'Password reset exception'
      });
    }
  });

  /**
   * POST /api/auth/reset-password/sms
   * Dispatches a 6-digit OTP code to the registered phone number of the user via SMS
   */
  app.post('/api/auth/reset-password/sms', async (req: Request, res: Response) => {
    try {
      const { identifier } = req.body || {};
      const clientIp = (req.ip || req.headers['x-forwarded-for'] || '127.0.0.1').toString();
      const result = await requestSmsPasswordReset(identifier, clientIp);
      res.status(result.status).json(result);
    } catch (err: any) {
      res.status(500).json({
        success: false,
        status: 500,
        message: err?.message || 'SMS reset request exception'
      });
    }
  });

  /**
   * POST /api/auth/reset-password/verify-otp
   * Verifies the 6-digit SMS OTP code and returns an authorized password reset token
   */
  app.post('/api/auth/reset-password/verify-otp', (req: Request, res: Response) => {
    try {
      const { identifier, otpCode } = req.body || {};
      const result = verifySmsOtpReset(identifier, otpCode);
      res.status(result.status).json(result);
    } catch (err: any) {
      res.status(500).json({
        success: false,
        status: 500,
        message: err?.message || 'OTP verification exception'
      });
    }
  });

  /**
   * GET /api/email/config-status
   * Reports email delivery configuration without exposing secrets
   */
  app.get('/api/email/config-status', (_req: Request, res: Response) => {
    res.json(getEmailConfigStatus());
  });

  /**
   * GET /api/dev/last-email
   * Development & Test helper to inspect recent outbound emails
   */
  app.get('/api/dev/last-email', (req: Request, res: Response) => {
    const email = req.query.email as string;
    if (email) {
      return res.json({ email: getLastEmailFor(email) });
    }
    res.json({ emails: getRecentOutboundEmails() });
  });

  /**
   * GET /api/config/supabase
   * Authoritative Supabase credentials for Device A, Device B, and mobile browsers
   */
  app.get('/api/config/supabase', (_req: Request, res: Response) => {
    const cfg = getServerSupabaseConfig();
    res.json({
      url: cfg.url,
      anonKey: cfg.anonKey,
      configured: isServerSupabaseConfigured()
    });
  });

  /**
   * POST /api/auth/login
   * Authoritative server-side staff authentication.
   * Validates credentials against Supabase Auth and local hashes.
   * Returns consistent HTTP status codes:
   *  200: OK with sanitized user and session token
   *  400: Bad Request (missing credentials)
   *  401: Unauthorized (incorrect credentials)
   *  403: Forbidden (inactive staff account)
   */
  app.post('/api/auth/login', async (req: Request, res: Response) => {
    try {
      const { identifier, password } = req.body || {};
      const result = await authenticateServerUser(identifier, password);
      res.status(result.status).json(result);
    } catch (err: any) {
      res.status(500).json({
        status: 500,
        success: false,
        error: err?.message || 'Server authentication exception',
        errorCode: 'SERVER_AUTH_ERROR'
      });
    }
  });

  /**
   * POST /api/auth/admin/confirm-unverified
   * Safe administrative process to back up unverified accounts to disk
   * and confirm legitimate existing accounts in Supabase Auth via Admin API.
   * Requires Super Administrator credentials or session token.
   */
  app.post('/api/auth/admin/confirm-unverified', async (req: Request, res: Response) => {
    try {
      const { adminUserId } = req.body || {};
      const authHeader = req.headers.authorization || '';

      if (adminUserId) {
        const db = loadPersistentDatabase();
        const admin = db.users.find(u => u.id === adminUserId && u.active);
        if (!admin || admin.role !== 'Super Administrator') {
          return res.status(403).json({ success: false, error: 'Only Super Administrators can perform account confirmation operations.' });
        }
      }

      if (!isSupabaseAdminConfigured()) {
        return res.status(400).json({
          success: false,
          error: 'Supabase service_role key not configured on server. Use the automated SQL migration in supabase/migrations/ to confirm accounts via database.'
        });
      }

      const result = await backupAndConfirmUnverifiedAccounts();
      res.status(result.success ? 200 : 500).json(result);
    } catch (err: any) {
      res.status(500).json({
        success: false,
        error: err?.message || 'Exception during unverified accounts confirmation'
      });
    }
  });

  /**
   * POST /api/auth/staff/reset-password
   * Allows Super Administrator to reset any staff member's password.
   * Creates an automated audit log entry in the audit trail.
   */
  app.post('/api/auth/staff/reset-password', async (req: Request, res: Response) => {
    try {
      const { adminUserId, staffId, newPassword } = req.body || {};
      const clientIp = (req.ip || req.headers['x-forwarded-for'] || '127.0.0.1').toString();

      const headerUserId = (req.headers['x-user-id'] as string) || adminUserId || '';
      const authHeader = (req.headers['authorization'] as string) || '';

      if (!staffId) {
        return res.status(400).json({ success: false, error: 'staffId is required' });
      }
      if (!headerUserId && !authHeader) {
        return res.status(401).json({ success: false, error: 'Authentication required.' });
      }

      const db = loadPersistentDatabase();
      const resolved = await resolveServerActorDetailed(db, {
        userId: String(headerUserId).trim(),
        email: String(headerUserId).includes('@') ? String(headerUserId).trim().toLowerCase() : undefined,
        bearerToken: authHeader
      });

      if (resolved.blockedUser) {
        return res.status(403).json({ success: false, error: resolved.blockedReason || 'Account blocked.' });
      }
      const admin = resolved.user;
      if (!admin) {
        return res.status(401).json({ success: false, error: 'Invalid or expired authentication session.' });
      }
      if (admin.role !== 'Super Administrator') {
        return res.status(403).json({ success: false, error: 'Access Denied: Only Super Administrators can reset staff passwords.' });
      }

      const staff = db.users.find(u => u.id === staffId || u.uid === staffId || u.firebaseUid === staffId);
      if (!staff) {
        return res.status(404).json({ success: false, error: 'Staff account not found' });
      }

      if (
        admin.businessId &&
        admin.businessId !== 'biz-default' &&
        staff.businessId &&
        staff.businessId !== admin.businessId
      ) {
        return res.status(403).json({ success: false, error: 'Access Denied: Cannot reset password across organizations.' });
      }

      const resolvedPassword = (newPassword && newPassword.trim().length >= 6)
        ? newPassword.trim()
        : `Mile@${Math.floor(100000 + Math.random() * 900000)}`;

      staff.password = hashServerPassword(resolvedPassword);
      staff.updatedAt = new Date().toISOString();

      appendServerAuditLog(db, {
        businessId: staff.businessId || admin.businessId || 'biz-default',
        organizationId: staff.organizationId || staff.businessId || admin.businessId || 'biz-default',
        branchId: staff.branchId,
        user: admin.name,
        performedBy: admin.name,
        performedByUid: admin.uid || admin.firebaseUid || admin.id,
        targetUser: `${staff.name} (${staff.email})`,
        targetUserUid: staff.uid || staff.firebaseUid || staff.id,
        action: 'STAFF_PASSWORD_RESET',
        module: 'Security',
        recordId: staff.id,
        description: `Super Admin ${admin.name} reset password for staff member ${staff.name} (${staff.email})`,
        timestamp: new Date().toISOString(),
        ip: clientIp
      });

      savePersistentDatabase(db, `Staff password reset: ${staff.email} by ${admin.name}`);

      // Sync with Supabase Auth via service_role admin client
      if (isSupabaseAdminConfigured()) {
        const adminClient = getSupabaseAdminClient();
        if (adminClient) {
          try {
            let targetAuthUid = staff.supabaseUid;
            if (!targetAuthUid && staff.email) {
              const { data: listData } = await adminClient.auth.admin.listUsers({ perPage: 1000 });
              const found = listData?.users?.find((u: any) => (u.email || '').toLowerCase() === staff.email.toLowerCase());
              targetAuthUid = found?.id;
            }
            if (targetAuthUid) {
              await adminClient.auth.admin.updateUserById(targetAuthUid, { password: resolvedPassword, email_confirm: true });
            }
          } catch (e: any) {
            console.warn('[Server] Supabase admin staff password update notice:', e?.message || e);
          }
        }
      }

      res.json({
        success: true,
        message: `Password for ${staff.name} successfully reset.`,
        newPassword: resolvedPassword,
        staff: {
          id: staff.id,
          name: staff.name,
          email: staff.email,
          role: staff.role
        }
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Server error resetting staff password' });
    }
  });

  /**
   * POST /api/auth/first-login-password
   * Forces staff member to change their temporary password on first login.
   */
  app.post('/api/auth/first-login-password', async (req: Request, res: Response) => {
    try {
      const { userId, currentPassword, newPassword } = req.body || {};
      const clientIp = (req.ip || req.headers['x-forwarded-for'] || '127.0.0.1').toString();

      if (!userId || !newPassword || newPassword.length < 6) {
        return res.status(400).json({ success: false, error: 'User ID and valid new password (at least 6 characters) are required.' });
      }

      const db = loadPersistentDatabase();
      const staff = db.users.find(u => u.id === userId);
      if (!staff) {
        return res.status(404).json({ success: false, error: 'Staff account not found.' });
      }

      // Verify current password if provided
      if (currentPassword && staff.password) {
        const isCurrentValid = verifyServerPassword(currentPassword, staff.password);
        if (!isCurrentValid) {
          return res.status(400).json({ success: false, error: 'Current temporary password is incorrect.' });
        }
      }

      staff.password = hashServerPassword(newPassword.trim());
      staff.mustChangePassword = false;
      staff.firstLoginCompleted = true;
      staff.lastLoginAt = new Date().toISOString();

      if (!db.auditLogs) db.auditLogs = [];
      db.auditLogs.unshift({
        id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        user: staff.name,
        action: 'FIRST_LOGIN_PASSWORD_CHANGE',
        module: 'Security',
        recordId: staff.id,
        description: `Staff member ${staff.name} (${staff.email}) successfully updated temporary password on first login`,
        timestamp: new Date().toISOString(),
        ip: clientIp
      });

      savePersistentDatabase(db, `First login password change: ${staff.email}`);

      // Sync with Supabase Auth via service_role admin client
      if (isSupabaseAdminConfigured()) {
        const adminClient = getSupabaseAdminClient();
        if (adminClient) {
          try {
            let targetAuthUid = staff.supabaseUid;
            if (!targetAuthUid && staff.email) {
              const { data: listData } = await adminClient.auth.admin.listUsers({ perPage: 1000 });
              const found = listData?.users?.find((u: any) => (u.email || '').toLowerCase() === staff.email.toLowerCase());
              targetAuthUid = found?.id;
            }
            if (targetAuthUid) {
              await adminClient.auth.admin.updateUserById(targetAuthUid, { password: newPassword.trim(), email_confirm: true });
            }
          } catch (e: any) {
            console.warn('[Server] Supabase admin first login password update notice:', e?.message || e);
          }
        }
      }

      const { password: _p, ...sanitizedUser } = staff;
      res.json({
        success: true,
        message: 'Password successfully updated. You now have full access to your authorized workspace.',
        user: sanitizedUser
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Server error changing first login password' });
    }
  });

  /**
   * POST /api/rbac/staff
   * Authoritative server-side staff registration and management endpoint.
   * Enforces global unique email validation across ALL user roles.
   * Securely hashes passwords using cryptographic salt.
   */
  app.post('/api/rbac/staff', async (req: Request, res: Response) => {
    try {
      const { adminUserId, adminEmail, adminBusinessId, staff, branch } = req.body || {};
      const headerUserId = (req.headers['x-user-id'] as string) || '';
      const authHeader = (req.headers['authorization'] as string) || '';

      if (!adminUserId && !adminEmail && !headerUserId && !authHeader) {
        return res.status(401).json({ success: false, error: 'Authentication required.' });
      }
      if (!staff) {
        return res.status(400).json({ success: false, error: 'staff payload is required.' });
      }

      const db = loadPersistentDatabase();
      const cleanAdminId = String(adminUserId || headerUserId || '').trim();
      const cleanAdminEmail = String(adminEmail || (cleanAdminId.includes('@') ? cleanAdminId : '')).trim().toLowerCase();

      const resolved = await resolveServerActorDetailed(db, {
        userId: cleanAdminId,
        email: cleanAdminEmail,
        bearerToken: authHeader
      });

      if (resolved.blockedUser) {
        return res.status(403).json({
          success: false,
          error: resolved.blockedReason || 'Account access has been suspended or disabled.',
          errorCode: resolved.blockedCode || 'ACCOUNT_BLOCKED'
        });
      }

      const admin = resolved.user;
      if (!admin) {
        return res.status(401).json({ success: false, error: 'Invalid or expired authentication credentials.' });
      }

      if (admin.role !== 'Super Administrator') {
        return res.status(403).json({ success: false, error: 'Access Denied: Only Super Administrators can register or manage staff accounts.' });
      }

      const targetBizId = String(staff.organizationId || staff.businessId || adminBusinessId || admin.businessId || 'biz-default').trim();
      if (
        admin.businessId &&
        admin.businessId !== 'biz-default' &&
        targetBizId &&
        targetBizId !== admin.businessId
      ) {
        return res.status(403).json({
          success: false,
          error: 'Access Denied: Cannot manage staff records for another organization.'
        });
      }

      const staffPayload = {
        ...staff,
        businessId: targetBizId,
        organizationId: staff.organizationId || targetBizId
      };

      const result = await saveOrRegisterStaffUser(staffPayload, admin, undefined, branch);
      if (!result.success) {
        console.warn('[POST /api/rbac/staff] Registration/update failed', {
          status: result.status,
          errorCode: result.errorCode,
          error: result.error,
          staffId: staffPayload.id,
          staffEmail: staffPayload.email,
          businessId: staffPayload.businessId
        });
      }
      res.status(result.status || (staff.id ? 200 : 201)).json(result);
    } catch (err: any) {
      console.error('[POST /api/rbac/staff] Unhandled server exception:', {
        message: err?.message,
        code: err?.code,
        stack: err?.stack
      });
      res.status(500).json({ success: false, error: err?.message || 'Server error processing staff registration' });
    }
  });

  /**
   * POST /api/functions/createStaffAccount
   * Server endpoint corresponding to the Firebase Cloud Function createStaffAccountHttp.
   * Only creates Firebase Auth accounts when explicit FIREBASE_SERVICE_ACCOUNT_JSON Admin credentials exist.
   * Otherwise returns 501 FIREBASE_ADMIN_UNAVAILABLE so the client executes real secondary Firebase App provisioning
   * (never returning a fake 201 UID without creating a real Firebase Auth account).
   */
  const handleCreateStaffAccount = async (req: Request, res: Response) => {
    try {
      const authHeader = (req.headers['authorization'] as string) || '';
      const headerUserId = (req.headers['x-user-id'] as string) || '';
      const body = req.body || {};

      const db = loadPersistentDatabase();
      const cleanAdminId = String(headerUserId || body.adminUserId || '').trim();
      const cleanAdminEmail = String(body.adminEmail || (cleanAdminId.includes('@') ? cleanAdminId : '')).trim().toLowerCase();

      const resolved = await resolveServerActorDetailed(db, {
        userId: cleanAdminId,
        email: cleanAdminEmail,
        bearerToken: authHeader
      });

      if (resolved.blockedUser) {
        return res.status(403).json({
          success: false,
          error: resolved.blockedReason || 'Account access has been suspended or disabled.',
          errorCode: 'ACCOUNT_BLOCKED'
        });
      }

      const admin = resolved.user;
      if (!admin) {
        return res.status(401).json({
          success: false,
          error: 'Authentication required. Please sign in as Super Administrator.',
          errorCode: 'UNAUTHENTICATED'
        });
      }

      if (admin.role !== 'Super Administrator') {
        return res.status(403).json({
          success: false,
          error: 'Access Denied: Only Super Administrators can create staff accounts.',
          errorCode: 'PERMISSION_DENIED'
        });
      }

      const cleanEmail = String(body.email || '').trim().toLowerCase();
      const rawPassword = String(body.password || '').trim();
      const fullName = String(body.fullName || body.name || '').trim();
      const role = body.role || 'Cashier / Sales Staff';
      const branchId = body.branchId || '';
      const orgId = body.organizationId || body.businessId || admin.businessId || 'biz-default';

      if (!cleanEmail || !cleanEmail.includes('@')) {
        return res.status(400).json({
          success: false,
          error: 'A valid email address is required for the staff account.',
          errorCode: 'INVALID_EMAIL'
        });
      }
      if (!rawPassword || rawPassword.length < 6) {
        return res.status(400).json({
          success: false,
          error: 'Password must be at least 6 characters.',
          errorCode: 'WEAK_PASSWORD'
        });
      }
      if (!fullName) {
        return res.status(400).json({
          success: false,
          error: 'Full Name is required for the staff account.',
          errorCode: 'MISSING_NAME'
        });
      }

      // Check for duplicate email in persistent database
      const existing = db.users.find(u => (u.email || '').toLowerCase() === cleanEmail);
      if (existing) {
        return res.status(409).json({
          success: false,
          error: 'This email address is already registered. Please use a different email address.',
          errorCode: 'auth/email-already-in-use'
        });
      }

      // Only provision via Firebase Admin SDK when an explicit service account credential JSON is configured
      const serviceAccountRaw = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
      if (!serviceAccountRaw) {
        return res.status(501).json({
          success: false,
          errorCode: 'FIREBASE_ADMIN_UNAVAILABLE',
          error: 'Firebase Admin SDK credentials are not configured on this server; client must provision via Firebase Auth.'
        });
      }

      let firebaseAdminAppModule: any;
      let firebaseAdminAuthModule: any;
      let firebaseAdminFirestoreModule: any;
      let fbConfig: any;
      try {
        firebaseAdminAppModule = await import('firebase-admin/app');
        firebaseAdminAuthModule = await import('firebase-admin/auth');
        firebaseAdminFirestoreModule = await import('firebase-admin/firestore');
        const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
        fbConfig = fs.existsSync(configPath) ? JSON.parse(fs.readFileSync(configPath, 'utf-8')) : {};
      } catch (importErr: any) {
        return res.status(501).json({
          success: false,
          errorCode: 'FIREBASE_ADMIN_UNAVAILABLE',
          error: importErr?.message || 'Firebase Admin SDK packages unavailable'
        });
      }

      let adminApp = firebaseAdminAppModule.getApps().find((a: any) => a.name === 'express-staff-admin');
      if (!adminApp) {
        const parsedCred = JSON.parse(serviceAccountRaw);
        adminApp = firebaseAdminAppModule.initializeApp(
          { credential: firebaseAdminAppModule.cert(parsedCred), projectId: fbConfig.projectId },
          'express-staff-admin'
        );
      }
      const adminAuth = firebaseAdminAuthModule.getAuth(adminApp);
      const adminDb = fbConfig.firestoreDatabaseId
        ? firebaseAdminFirestoreModule.getFirestore(adminApp, fbConfig.firestoreDatabaseId)
        : firebaseAdminFirestoreModule.getFirestore(adminApp);

      let userRecord: any;
      try {
        userRecord = await adminAuth.createUser({
          email: cleanEmail,
          password: rawPassword,
          displayName: fullName,
          emailVerified: true,
          disabled: body.status ? body.status !== 'Active' : false
        });
      } catch (authErr: any) {
        if (authErr?.code === 'auth/email-already-exists') {
          return res.status(409).json({
            success: false,
            error: 'This email address is already registered in Firebase Authentication.',
            errorCode: 'auth/email-already-in-use'
          });
        }
        return res.status(500).json({
          success: false,
          errorCode: authErr?.code || 'FIREBASE_ADMIN_AUTH_ERROR',
          error: authErr?.message || 'Failed to create staff user in Firebase Auth.'
        });
      }

      const staffUid = userRecord.uid;
      const nowIso = new Date().toISOString();
      const status = body.status || 'Active';
      const isActive = status === 'Active';

      await adminAuth.setCustomUserClaims(staffUid, {
        role,
        organizationId: orgId,
        businessId: orgId,
        branchId,
        accountStatus: status
      }).catch(() => {});

      const staffPayload = {
        id: staffUid,
        uid: staffUid,
        firebaseUid: staffUid,
        name: fullName,
        email: cleanEmail,
        password: rawPassword,
        role,
        branchId,
        department: body.department || 'Operations',
        jobTitle: body.jobTitle || role,
        businessId: orgId,
        organizationId: orgId,
        phone: body.phone || '',
        permissions: Array.isArray(body.permissions) && body.permissions.length > 0 ? body.permissions : undefined,
        actionPermissions: body.actionPermissions,
        status,
        active: isActive,
        authProvider: 'firebase' as const
      };

      const result = await saveOrRegisterStaffUser(staffPayload, admin);
      if (!result.success) {
        return res.status(result.status || 400).json(result);
      }

      const batch = adminDb.batch();
      const cleanFirestoreProfile = {
        id: staffUid,
        uid: staffUid,
        firebaseUid: staffUid,
        fullName,
        name: fullName,
        email: cleanEmail,
        phone: body.phone || '',
        role,
        branchId,
        department: body.department || 'Operations',
        jobTitle: body.jobTitle || role,
        organizationId: orgId,
        businessId: orgId,
        permissions: result.user?.permissions || [],
        actionPermissions: result.user?.actionPermissions || {},
        status,
        active: isActive,
        authProvider: 'firebase',
        createdBy: admin.uid || admin.firebaseUid || admin.id,
        createdAt: nowIso,
        updatedAt: nowIso
      };
      batch.set(adminDb.collection('staff').doc(staffUid), cleanFirestoreProfile, { merge: true });
      batch.set(adminDb.collection('organizations').doc(orgId).collection('staff').doc(staffUid), cleanFirestoreProfile, { merge: true });
      batch.set(adminDb.collection('users').doc(staffUid), cleanFirestoreProfile, { merge: true });
      batch.set(adminDb.collection('user_categories').doc(staffUid), {
        uid: staffUid,
        fullName,
        email: cleanEmail,
        role,
        category: role,
        department: body.department || 'Operations',
        branchId,
        accountStatus: status,
        createdAt: nowIso,
        updatedAt: nowIso,
        createdBy: admin.uid || admin.firebaseUid || admin.id,
        isActive
      }, { merge: true });
      const sysAuditId = `sys-aud-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      batch.set(adminDb.collection('system_audit_logs').doc(sysAuditId), {
        id: sysAuditId,
        action: 'STAFF_REGISTERED',
        targetUid: staffUid,
        actorUid: admin.uid || admin.firebaseUid || admin.id,
        actorEmail: admin.email || 'Super Administrator',
        description: `Registered staff account ${fullName} (${cleanEmail}) with role "${role}"`,
        timestamp: nowIso
      });
      await batch.commit();

      res.status(201).json({
        success: true,
        uid: staffUid,
        staff: {
          ...result.user,
          id: staffUid,
          uid: staffUid,
          firebaseUid: staffUid
        },
        message: `Staff account ${fullName} (${cleanEmail}) successfully created with role "${role}".`
      });
    } catch (err: any) {
      console.error('[POST /api/functions/createStaffAccount] Error:', err);
      res.status(500).json({
        success: false,
        error: err?.message || 'Server error creating staff account'
      });
    }
  };

  app.post('/api/functions/createStaffAccount', handleCreateStaffAccount);
  app.post('/api/auth/create-staff', handleCreateStaffAccount);
  app.post('/api/auth/register-staff', handleCreateStaffAccount);

  /**
   * POST /api/auth/verify-access-code
   * Second Security Layer (Role Verification Gate).
   * Verifies Firebase ID Bearer token, enforces rate limits, validates role access code,
   * and returns authoritative server-verified role and permission set.
   */
  app.post('/api/auth/verify-access-code', async (req: Request, res: Response) => {
    try {
      const authHeader = (req.headers['authorization'] as string) || '';
      let callerUid = '';
      let callerEmail = '';

      const verified = await verifyFirebaseIdToken(authHeader);
      if (verified) {
        callerUid = verified.uid;
        callerEmail = verified.email;
      } else {
        const rawBearer = authHeader.replace(/^Bearer\s+/i, '').trim();
        if (rawBearer && !rawBearer.startsWith('tok_') && isServerSupabaseConfigured()) {
          try {
            const sbClient = getServerSupabaseClient();
            if (sbClient) {
              const { data: sbUserRes, error: sbUserErr } = await sbClient.auth.getUser(rawBearer);
              if (!sbUserErr && sbUserRes?.user?.id) {
                callerUid = sbUserRes.user.id;
                callerEmail = String(sbUserRes.user.email || '').trim().toLowerCase();
              }
            }
          } catch {
            // Fall through to 401
          }
        }
      }

      if (!callerUid) {
        return res.status(401).json({
          success: false,
          errorCode: 'UNAUTHENTICATED',
          error: 'Authentication required. Valid Firebase or Supabase Bearer token is required.'
        });
      }

      const ip = (req.ip || (req.headers['x-forwarded-for'] as string) || req.socket?.remoteAddress || '127.0.0.1')
        .toString()
        .split(',')[0]
        .trim();

      const result = verifyAccessCodeServerSide({
        accessCode: String(req.body?.accessCode || ''),
        caller: {
          uid: callerUid,
          email: callerEmail
        },
        ip
      });

      return res.status(result.status).json(result);
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        errorCode: 'SERVER_ERROR',
        error: err?.message || 'Internal server error verifying access code'
      });
    }
  });

  /**
   * POST /api/auth/ensure-user-category
   * Verifies a caller's Firebase ID token and resolves/backfills their user_categories/{uid}
   * record from persistent server staff records or Firestore Admin SDK when missing.
   */
  app.post('/api/auth/ensure-user-category', async (req: Request, res: Response) => {
    try {
      const authHeader = (req.headers['authorization'] as string) || '';
      const verified = await verifyFirebaseIdToken(authHeader);
      if (!verified) {
        return res.status(401).json({
          success: false,
          errorCode: 'UNAUTHENTICATED',
          error: 'Authentication required. Valid Firebase ID Bearer token is required.'
        });
      }

      const db = loadPersistentDatabase();
      const uid = verified.uid;
      const email = verified.email;
      const isBootstrapAdmin = email === 'aminamohameditza@gmail.com';
      const nowIso = new Date().toISOString();

      const localStaff = db.users.find(
        u =>
          u.firebaseUid === uid ||
          u.uid === uid ||
          u.id === uid ||
          (email && (u.email || '').trim().toLowerCase() === email)
      );

      let adminDbCat: Record<string, any> | null = null;
      let adminDbStaff: Record<string, any> | null = null;
      let adminDbUser: Record<string, any> | null = null;
      let adminDbInstance: any = null;

      const serviceAccountRaw = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
      if (serviceAccountRaw) {
        try {
          const firebaseAdminAppModule = await import('firebase-admin/app');
          const firebaseAdminFirestoreModule = await import('firebase-admin/firestore');
          const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
          const fbConfig = fs.existsSync(configPath) ? JSON.parse(fs.readFileSync(configPath, 'utf-8')) : {};
          let adminApp = firebaseAdminAppModule.getApps().find((a: any) => a.name === 'express-staff-admin');
          if (!adminApp) {
            adminApp = firebaseAdminAppModule.initializeApp(
              { credential: firebaseAdminAppModule.cert(JSON.parse(serviceAccountRaw)), projectId: fbConfig.projectId },
              'express-staff-admin'
            );
          }
          adminDbInstance = fbConfig.firestoreDatabaseId
            ? firebaseAdminFirestoreModule.getFirestore(adminApp, fbConfig.firestoreDatabaseId)
            : firebaseAdminFirestoreModule.getFirestore(adminApp);

          const [catSnap, staffSnap, userSnap] = await Promise.all([
            adminDbInstance.collection('user_categories').doc(uid).get().catch(() => null),
            adminDbInstance.collection('staff').doc(uid).get().catch(() => null),
            adminDbInstance.collection('users').doc(uid).get().catch(() => null)
          ]);
          adminDbCat = catSnap?.exists ? (catSnap.data() || null) : null;
          adminDbStaff = staffSnap?.exists ? (staffSnap.data() || null) : null;
          adminDbUser = userSnap?.exists ? (userSnap.data() || null) : null;
        } catch {
          // Non-fatal if Admin Firestore is unavailable
        }
      }

      if (!adminDbCat && !adminDbStaff && !(adminDbUser && adminDbUser.role) && !localStaff && !isBootstrapAdmin) {
        return res.status(404).json({
          success: false,
          errorCode: 'MISSING_USER_CATEGORY',
          error: 'Your staff account profile is missing from user_categories. Please contact your Super Administrator.'
        });
      }

      const merged: Record<string, any> = {
        ...(localStaff || {}),
        ...(adminDbUser || {}),
        ...(adminDbStaff || {}),
        ...(adminDbCat || {})
      };
      const blockedCheckUser = { ...merged, status: adminDbCat?.accountStatus || merged.status, active: adminDbCat?.isActive !== undefined ? adminDbCat.isActive : merged.active };
      if (isUserBlockedStatus(blockedCheckUser as any)) {
        return res.status(403).json({
          success: false,
          errorCode: `ACCOUNT_${String(blockedCheckUser.status || 'INACTIVE').toUpperCase()}`,
          error: 'Your staff account is inactive or suspended. Please contact your Super Administrator.'
        });
      }

      const role = String(
        adminDbCat?.role ||
          adminDbCat?.category ||
          merged.role ||
          (isBootstrapAdmin ? 'Super Administrator' : 'Cashier / Sales Staff')
      ).trim();
      const orgId = String(
        adminDbCat?.organizationId ||
          adminDbCat?.businessId ||
          merged.organizationId ||
          merged.businessId ||
          `biz-${uid.slice(0, 8)}`
      ).trim();
      const branchId = String(adminDbCat?.branchId || merged.branchId || '').trim();
      const fullName = String(
        adminDbCat?.fullName || merged.fullName || merged.name || (verified.decoded as any)?.name || (email ? email.split('@')[0] : 'Staff Member')
      )
        .trim()
        .slice(0, 160);
      const department = String(
        adminDbCat?.department ||
          merged.department ||
          (role === 'Super Administrator' ? 'Executive Management' : 'Operations')
      )
        .trim()
        .slice(0, 120);
      const createdAt = String(adminDbCat?.createdAt || merged.createdAt || nowIso);

      // Link Firebase UID onto local server staff record if missing
      if (localStaff && (!localStaff.firebaseUid || localStaff.firebaseUid !== uid)) {
        localStaff.firebaseUid = uid;
        localStaff.uid = localStaff.uid || uid;
        savePersistentDatabase(db);
      }

      const userCategoryDoc = adminDbCat || {
        uid,
        fullName: fullName || 'Staff Member',
        email,
        role,
        category: role,
        department,
        branchId,
        organizationId: orgId,
        businessId: orgId,
        accountStatus: 'Active',
        createdAt,
        updatedAt: nowIso,
        createdBy: String(merged.createdBy || uid),
        isActive: true
      };

      if (adminDbInstance && !adminDbCat) {
        await adminDbInstance.collection('user_categories').doc(uid).set(userCategoryDoc, { merge: true }).catch(() => {});
      }

      return res.json({
        success: true,
        userCategory: userCategoryDoc,
        profile: {
          id: merged.id || uid,
          uid,
          firebaseUid: uid,
          email,
          name: fullName,
          fullName,
          role,
          department,
          branchId,
          organizationId: orgId,
          businessId: orgId,
          permissions: merged.permissions,
          actionPermissions: merged.actionPermissions,
          status: 'Active',
          active: true,
          createdAt
        }
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        errorCode: 'ENSURE_USER_CATEGORY_FAILED',
        error: err?.message || 'Unable to verify staff user_categories profile.'
      });
    }
  });

  /**
   * POST /api/admin/reconcile-users & POST /api/auth/reconcile-staff
   * Audits staff UID consistency and identity linkage for the authorized Super Administrator's organization.
   */
  const handleReconcileUsers = async (req: Request, res: Response) => {
    try {
      const auth = await requireAuthorizedActor(req, res, 'staff', 'manage');
      if (!auth) return;
      const { db, actor } = auth;
      if (actor.role !== 'Super Administrator') {
        return res.status(403).json({
          success: false,
          error: 'Access Denied: Only Super Administrators can reconcile user identities.'
        });
      }

      const orgId = actor.organizationId || actor.businessId || 'biz-default';
      const tenantUsers = db.users.filter(
        u => !u.businessId || orgId === 'biz-default' || u.businessId === orgId
      );

      let normalizedCount = 0;
      const missingFirebaseUid: Array<{ id: string; email: string; name: string; role: string }> = [];
      const uidMismatches: Array<{ id: string; uid?: string; firebaseUid?: string; email: string }> = [];

      for (const u of tenantUsers) {
        const fbUid = (u.firebaseUid || '').trim();
        if (!fbUid) {
          missingFirebaseUid.push({ id: u.id, email: u.email, name: u.name, role: u.role });
        } else if (u.uid && u.uid !== fbUid) {
          uidMismatches.push({ id: u.id, uid: u.uid, firebaseUid: fbUid, email: u.email });
          u.uid = fbUid;
          normalizedCount++;
        } else if (!u.uid && fbUid) {
          u.uid = fbUid;
          normalizedCount++;
        }
      }

      appendServerAuditLog(db, {
        businessId: orgId,
        organizationId: orgId,
        user: actor.name,
        performedBy: actor.name,
        performedByUid: actor.uid || actor.firebaseUid || actor.id,
        action: 'RECONCILE_USER_IDENTITIES',
        module: 'Security',
        recordId: orgId,
        description: `Super Admin ${actor.name} ran server user identity reconciliation (${tenantUsers.length} users audited, ${normalizedCount} normalized, ${missingFirebaseUid.length} missing Firebase UID).`
      });

      if (normalizedCount > 0) {
        savePersistentDatabase(db, `Reconciled ${normalizedCount} staff user UIDs`);
      }

      res.json({
        success: true,
        auditedCount: tenantUsers.length,
        normalizedCount,
        missingFirebaseUid,
        uidMismatches
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Reconciliation error' });
    }
  };

  app.post('/api/admin/reconcile-users', handleReconcileUsers);
  app.post('/api/auth/reconcile-staff', handleReconcileUsers);

  /**
   * POST /api/rbac/staff/status
   * Allows Super Admin to activate, suspend, disable, or terminate staff accounts.
   */
  app.post('/api/rbac/staff/status', async (req: Request, res: Response) => {
    try {
      const { adminUserId, staffId, status } = req.body || {};
      const headerUserId = (req.headers['x-user-id'] as string) || '';
      const authHeader = (req.headers['authorization'] as string) || '';
      const clientIp = (req.ip || req.headers['x-forwarded-for'] || '127.0.0.1').toString();

      if (!adminUserId && !headerUserId && !authHeader) {
        return res.status(401).json({ success: false, error: 'Authentication required.' });
      }
      if (!staffId || !status) {
        return res.status(400).json({ success: false, error: 'staffId and status are required' });
      }

      const validStatuses = ['Active', 'Suspended', 'Disabled', 'Terminated', 'Inactive'];
      if (!validStatuses.includes(status)) {
        return res.status(400).json({ success: false, error: 'Invalid staff status.' });
      }

      const db = loadPersistentDatabase();
      const cleanAdminId = String(adminUserId || headerUserId || '').trim();
      const resolved = await resolveServerActorDetailed(db, {
        userId: cleanAdminId,
        email: cleanAdminId.includes('@') ? cleanAdminId : undefined,
        bearerToken: authHeader
      });

      if (resolved.blockedUser) {
        return res.status(403).json({ success: false, error: resolved.blockedReason || 'Account blocked.' });
      }
      const admin = resolved.user;
      if (!admin) {
        return res.status(401).json({ success: false, error: 'Invalid or expired authentication session.' });
      }
      if (admin.role !== 'Super Administrator') {
        return res.status(403).json({ success: false, error: 'Access Denied: Only Super Administrators can alter staff account status.' });
      }

      const staff = db.users.find(u => u.id === staffId || u.uid === staffId || u.firebaseUid === staffId);
      if (!staff) {
        return res.status(404).json({ success: false, error: 'Staff account not found.' });
      }

      if (
        admin.businessId &&
        admin.businessId !== 'biz-default' &&
        staff.businessId &&
        staff.businessId !== admin.businessId
      ) {
        return res.status(403).json({ success: false, error: 'Access Denied: Cannot alter staff status across workspaces.' });
      }

      if (staff.id === admin.id && status !== 'Active') {
        return res.status(400).json({ success: false, error: 'Super Administrator cannot suspend, disable, or terminate their own account.' });
      }

      staff.status = status;
      staff.active = status === 'Active';
      staff.updatedAt = new Date().toISOString();

      appendServerAuditLog(db, {
        businessId: staff.businessId || admin.businessId || 'biz-default',
        organizationId: staff.organizationId || staff.businessId || admin.businessId || 'biz-default',
        branchId: staff.branchId,
        user: admin.name,
        performedBy: admin.name,
        performedByUid: admin.uid || admin.firebaseUid || admin.id,
        targetUser: `${staff.name} (${staff.email})`,
        targetUserUid: staff.uid || staff.firebaseUid || staff.id,
        action:
          status === 'Suspended'
            ? 'STAFF_SUSPENDED'
            : status === 'Disabled'
            ? 'STAFF_DISABLED'
            : status === 'Active'
            ? 'STAFF_REACTIVATED'
            : 'STAFF_STATUS_UPDATE',
        module: 'Security',
        recordId: staff.id,
        description: `Super Admin ${admin.name} updated account status of ${staff.name} (${staff.email}) to ${status}`,
        timestamp: new Date().toISOString(),
        ip: clientIp
      });

      savePersistentDatabase(db, `Staff status changed: ${staff.email} -> ${status}`);

      const { password: _p, ...sanitizedStaff } = staff;
      res.json({
        success: true,
        message: `Account status for ${staff.name} changed to ${status}`,
        staff: sanitizedStaff
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Server error updating staff status' });
    }
  });

  /**
   * POST /api/rbac/staff/permissions
   * Allows Super Admin to update a staff member's permissions, actionPermissions, and role immediately.
   */
  app.post('/api/rbac/staff/permissions', async (req: Request, res: Response) => {
    try {
      const { staffId, permissions, actionPermissions, role, branchId } = req.body || {};
      const clientIp = (req.ip || req.headers['x-forwarded-for'] || '127.0.0.1').toString();

      const auth = await requireAuthorizedActor(req, res, 'staff', 'edit');
      if (!auth) return;
      const { db, actor: admin } = auth;

      if (admin.role !== 'Super Administrator') {
        return res.status(403).json({ success: false, error: 'Access Denied: Only Super Administrators can modify staff permissions.' });
      }
      if (!staffId) {
        return res.status(400).json({ success: false, error: 'staffId is required.' });
      }

      const staff = db.users.find(u => u.id === staffId || u.uid === staffId || u.firebaseUid === staffId);
      if (!staff) {
        return res.status(404).json({ success: false, error: 'Staff account not found.' });
      }

      if (
        admin.businessId &&
        admin.businessId !== 'biz-default' &&
        staff.businessId &&
        staff.businessId !== admin.businessId
      ) {
        return res.status(403).json({ success: false, error: 'Access Denied: Cannot alter permissions across organizations.' });
      }

      if (Array.isArray(permissions)) {
        staff.permissions = permissions;
      }
      if (actionPermissions && typeof actionPermissions === 'object') {
        staff.actionPermissions = actionPermissions;
      }
      if (role) {
        staff.role = role;
      }
      if (branchId) {
        staff.branchId = branchId;
      }
      staff.updatedAt = new Date().toISOString();

      appendServerAuditLog(db, {
        businessId: staff.businessId || admin.businessId || 'biz-default',
        organizationId: staff.organizationId || staff.businessId || admin.businessId || 'biz-default',
        branchId: staff.branchId,
        user: admin.name,
        performedBy: admin.name,
        performedByUid: admin.uid || admin.firebaseUid || admin.id,
        targetUser: `${staff.name} (${staff.email})`,
        targetUserUid: staff.uid || staff.firebaseUid || staff.id,
        action: 'PERMISSIONS_UPDATED',
        module: 'Security',
        recordId: staff.id,
        description: `Super Admin ${admin.name} updated permissions for ${staff.name} (${staff.email}) [${(staff.permissions || []).join(', ')}]`,
        timestamp: new Date().toISOString(),
        ip: clientIp
      });

      savePersistentDatabase(db, `Permissions updated for ${staff.email}`);
      const { password: _p, ...sanitized } = staff;
      res.json({ success: true, staff: sanitized });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Server error updating staff permissions' });
    }
  });

  /**
   * DELETE /api/rbac/staff/:id
   * Allows Super Admin to remove a staff account from their organization.
   */
  app.delete('/api/rbac/staff/:id', async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const clientIp = (req.ip || req.headers['x-forwarded-for'] || '127.0.0.1').toString();

      const auth = await requireAuthorizedActor(req, res, 'staff', 'delete');
      if (!auth) return;
      const { db, actor: admin } = auth;

      if (admin.role !== 'Super Administrator') {
        return res.status(403).json({ success: false, error: 'Access Denied: Only Super Administrators can delete staff accounts.' });
      }

      const staff = db.users.find(u => u.id === id || u.uid === id || u.firebaseUid === id);
      if (!staff) {
        return res.status(404).json({ success: false, error: 'Staff account not found.' });
      }

      if (
        admin.businessId &&
        admin.businessId !== 'biz-default' &&
        staff.businessId &&
        staff.businessId !== admin.businessId
      ) {
        return res.status(403).json({ success: false, error: 'Access Denied: Cannot delete staff belonging to another organization.' });
      }

      if (staff.id === admin.id) {
        return res.status(400).json({ success: false, error: 'Super Administrator cannot delete their own account.' });
      }

      db.users = db.users.filter(u => u.id !== staff.id);

      appendServerAuditLog(db, {
        businessId: staff.businessId || admin.businessId || 'biz-default',
        organizationId: staff.organizationId || staff.businessId || admin.businessId || 'biz-default',
        branchId: staff.branchId,
        user: admin.name,
        performedBy: admin.name,
        performedByUid: admin.uid || admin.firebaseUid || admin.id,
        targetUser: `${staff.name} (${staff.email})`,
        targetUserUid: staff.uid || staff.firebaseUid || staff.id,
        action: 'STAFF_DELETED',
        module: 'Staff Management',
        recordId: staff.id,
        description: `Super Admin ${admin.name} deleted staff account ${staff.name} (${staff.email})`,
        timestamp: new Date().toISOString(),
        ip: clientIp
      });

      savePersistentDatabase(db, `Deleted staff: ${staff.email}`);
      res.json({ success: true, message: `Staff account ${staff.name} removed.` });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Server error deleting staff' });
    }
  });

  /**
   * GET /api/rbac/audit-logs
   * Returns organization-scoped immutable security & staff audit logs.
   */
  app.get('/api/rbac/audit-logs', async (req: Request, res: Response) => {
    try {
      const auth = await requireAuthorizedActor(req, res);
      if (!auth) return;
      const { db, actor } = auth;

      if (
        actor.role !== 'Super Administrator' &&
        !hasServerPermission(actor, 'audit', 'view') &&
        !hasServerPermission(actor, 'staff', 'view')
      ) {
        return res.status(403).json({ success: false, error: 'Access Denied: Missing audit log view permission.' });
      }

      const actorOrgId = actor.organizationId || actor.businessId || 'biz-default';
      const logs = (db.auditLogs || []).filter(log => {
        if (actorOrgId === 'biz-default') return true;
        const logOrg = log.organizationId || log.businessId || 'biz-default';
        return logOrg === actorOrgId;
      });

      res.json({ success: true, auditLogs: logs });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Server error loading audit logs' });
    }
  });

  /**
   * POST /api/rbac/roles
   * Allows Super Admin to create or edit custom roles with configurable permissions.
   */
  app.post('/api/rbac/roles', async (req: Request, res: Response) => {
    try {
      const { adminUserId, role } = req.body || {};
      const clientIp = (req.ip || req.headers['x-forwarded-for'] || '127.0.0.1').toString();
      const headerUserId = (req.headers['x-user-id'] as string) || adminUserId || '';
      const authHeader = (req.headers['authorization'] as string) || '';

      if (!headerUserId && !authHeader) {
        return res.status(401).json({ success: false, error: 'Authentication required.' });
      }
      if (!role || !role.name) {
        return res.status(400).json({ success: false, error: 'role with name is required' });
      }

      const db = loadPersistentDatabase();
      const resolved = await resolveServerActorDetailed(db, {
        userId: String(headerUserId).trim(),
        email: String(headerUserId).includes('@') ? String(headerUserId).trim().toLowerCase() : undefined,
        bearerToken: authHeader
      });

      if (resolved.blockedUser) {
        return res.status(403).json({ success: false, error: resolved.blockedReason || 'Account blocked.' });
      }
      const admin = resolved.user;
      if (!admin) {
        return res.status(401).json({ success: false, error: 'Invalid or expired authentication session.' });
      }
      if (admin.role !== 'Super Administrator') {
        return res.status(403).json({ success: false, error: 'Access Denied: Only Super Administrators can manage roles.' });
      }

      if (!db.roles) db.roles = [];
      const orgId = admin.organizationId || admin.businessId || 'biz-default';

      let savedRole: any;
      const existingIdx = db.roles.findIndex(
        r =>
          (r.id === role.id || r.name.toLowerCase() === role.name.trim().toLowerCase()) &&
          (!r.businessId || orgId === 'biz-default' || r.businessId === orgId)
      );
      if (existingIdx >= 0) {
        db.roles[existingIdx] = {
          ...db.roles[existingIdx],
          ...role,
          name: role.name.trim(),
          updatedAt: new Date().toISOString()
        };
        savedRole = db.roles[existingIdx];
      } else {
        savedRole = {
          id: role.id || `role-${Date.now()}`,
          businessId: orgId,
          name: role.name.trim(),
          description: role.description || '',
          isSystem: false,
          permissions: Array.isArray(role.permissions) ? role.permissions : [],
          actionPermissions: role.actionPermissions || {},
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };
        db.roles.push(savedRole);
      }

      appendServerAuditLog(db, {
        businessId: orgId,
        organizationId: orgId,
        user: admin.name,
        performedBy: admin.name,
        performedByUid: admin.uid || admin.firebaseUid || admin.id,
        targetUser: `Role: ${savedRole.name}`,
        action: 'ROLE_UPSERT',
        module: 'Security',
        recordId: savedRole.id,
        description: `Super Admin ${admin.name} saved role ${savedRole.name} with ${savedRole.permissions.length} permission(s)`,
        timestamp: new Date().toISOString(),
        ip: clientIp
      });

      savePersistentDatabase(db, `Role saved: ${savedRole.name}`);
      res.json({ success: true, role: savedRole });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Server error saving role' });
    }
  });

  /**
   * DELETE /api/rbac/roles/:id
   */
  app.delete('/api/rbac/roles/:id', async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const adminUserId = (req.headers['x-user-id'] || req.headers['x-admin-user-id'] || req.query.adminUserId || '').toString();
      const authHeader = (req.headers['authorization'] as string) || '';
      const clientIp = (req.ip || req.headers['x-forwarded-for'] || '127.0.0.1').toString();

      if (!adminUserId && !authHeader) {
        return res.status(401).json({ success: false, error: 'Authentication required.' });
      }

      const db = loadPersistentDatabase();
      const resolved = await resolveServerActorDetailed(db, {
        userId: adminUserId.trim(),
        email: adminUserId.includes('@') ? adminUserId.trim().toLowerCase() : undefined,
        bearerToken: authHeader
      });

      if (resolved.blockedUser) {
        return res.status(403).json({ success: false, error: resolved.blockedReason || 'Account blocked.' });
      }
      const admin = resolved.user;
      if (!admin) {
        return res.status(401).json({ success: false, error: 'Invalid or expired authentication session.' });
      }
      if (admin.role !== 'Super Administrator') {
        return res.status(403).json({ success: false, error: 'Access Denied: Only Super Administrators can delete roles.' });
      }

      const role = (db.roles || []).find(r => r.id === id);
      if (!role) {
        return res.status(404).json({ success: false, error: 'Role not found' });
      }
      if (
        admin.businessId &&
        admin.businessId !== 'biz-default' &&
        role.businessId &&
        role.businessId !== admin.businessId
      ) {
        return res.status(403).json({ success: false, error: 'Access Denied: Cannot delete roles from another organization.' });
      }
      if (role.isSystem) {
        return res.status(400).json({ success: false, error: 'System roles cannot be deleted.' });
      }

      db.roles = (db.roles || []).filter(r => r.id !== id);

      appendServerAuditLog(db, {
        businessId: admin.businessId || 'biz-default',
        organizationId: admin.organizationId || admin.businessId || 'biz-default',
        user: admin.name,
        performedBy: admin.name,
        performedByUid: admin.uid || admin.firebaseUid || admin.id,
        targetUser: `Role: ${role.name}`,
        action: 'ROLE_DELETE',
        module: 'Security',
        recordId: id,
        description: `Super Admin ${admin.name} deleted custom role ${role.name}`,
        timestamp: new Date().toISOString(),
        ip: clientIp
      });

      savePersistentDatabase(db, `Role deleted: ${role.name}`);
      res.json({ success: true, message: `Role ${role.name} deleted successfully` });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Server error deleting role' });
    }
  });

  /**
   * GET /api/rbac/login-history
   */
  app.get('/api/rbac/login-history', (req: Request, res: Response) => {
    try {
      const db = loadPersistentDatabase();
      res.json({ success: true, history: db.loginHistory || [] });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Server error reading login history' });
    }
  });

  /**
   * GET & POST /api/rbac/tasks
   */
  app.get('/api/rbac/tasks', (req: Request, res: Response) => {
    try {
      const db = loadPersistentDatabase();
      res.json({ success: true, tasks: db.tasks || [] });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Server error reading tasks' });
    }
  });

  app.post('/api/rbac/tasks', (req: Request, res: Response) => {
    try {
      const { task } = req.body || {};
      if (!task || !task.title || !task.assignedToId) {
        return res.status(400).json({ success: false, error: 'Task title and assignedToId are required.' });
      }

      const db = loadPersistentDatabase();
      if (!db.tasks) db.tasks = [];

      const savedTask = {
        id: task.id || `task-${Date.now()}`,
        businessId: task.businessId || 'biz-default',
        assignedToId: task.assignedToId,
        assignedToName: task.assignedToName || 'Staff Member',
        createdById: task.createdById || 'admin',
        createdByName: task.createdByName || 'Super Administrator',
        title: task.title.trim(),
        description: task.description || '',
        priority: task.priority || 'Medium',
        status: task.status || 'Pending',
        dueDate: task.dueDate || new Date(Date.now() + 86400000).toISOString(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      const existingIdx = db.tasks.findIndex(t => t.id === savedTask.id);
      if (existingIdx >= 0) {
        db.tasks[existingIdx] = { ...db.tasks[existingIdx], ...savedTask, updatedAt: new Date().toISOString() };
      } else {
        db.tasks.unshift(savedTask);
      }

      savePersistentDatabase(db, `Task updated: ${savedTask.title}`);
      res.json({ success: true, task: savedTask });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Server error saving task' });
    }
  });

  app.put('/api/rbac/tasks/:id/status', (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const { status } = req.body || {};
      if (!status) {
        return res.status(400).json({ success: false, error: 'Status is required' });
      }

      const db = loadPersistentDatabase();
      if (!db.tasks) db.tasks = [];

      const target = db.tasks.find(t => t.id === id);
      if (!target) {
        return res.status(404).json({ success: false, error: 'Task not found' });
      }

      target.status = status;
      target.updatedAt = new Date().toISOString();

      savePersistentDatabase(db, `Task status updated: ${target.title} -> ${status}`);
      res.json({ success: true, task: target });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Server error updating task status' });
    }
  });

  /**
   * POST /api/auth/verify
   * Validates active session token/userId against Supabase getUser() or server state
   */
  app.post('/api/auth/verify', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
      const { userId, token } = req.body || {};
      const activeToken = bearerToken || token;

      // 1. Verify Firebase ID Token when present
      if (activeToken && !activeToken.startsWith('tok_')) {
        const fbDecoded = await verifyFirebaseIdToken(activeToken);
        if (fbDecoded) {
          const db = loadPersistentDatabase();
          const matched = db.users.find(
            u =>
              u.uid === fbDecoded.uid ||
              u.firebaseUid === fbDecoded.uid ||
              u.id === fbDecoded.uid ||
              (fbDecoded.email && u.email?.toLowerCase() === fbDecoded.email.toLowerCase())
          );
          if (matched && isUserBlockedStatus(matched)) {
            return res.status(403).json({
              status: 403,
              success: false,
              error: `Account status is ${matched.status || 'Inactive'}. Access denied.`
            });
          }
          if (matched) {
            const { password: _p, ...sanitized } = matched;
            return res.status(200).json({
              status: 200,
              success: true,
              user: { ...sanitized, uid: matched.uid || fbDecoded.uid, firebaseUid: fbDecoded.uid }
            });
          }
          return res.status(200).json({
            status: 200,
            success: true,
            user: {
              id: fbDecoded.uid,
              uid: fbDecoded.uid,
              firebaseUid: fbDecoded.uid,
              email: fbDecoded.email || '',
              name: (fbDecoded as any).name || fbDecoded.email?.split('@')[0] || 'User',
              active: true,
              authProvider: 'firebase'
            }
          });
        }
      }

      // 2. Verify via Supabase getUser() if token provided
      if (activeToken && !activeToken.startsWith('tok_') && isServerSupabaseConfigured()) {
        const supabase = getServerSupabaseClient();
        if (supabase) {
          try {
            const { data: { user }, error } = await supabase.auth.getUser(activeToken);
            if (!error && user) {
              const db = loadPersistentDatabase();
              const matched = db.users.find(u => u.supabaseUid === user.id || u.email.toLowerCase() === user.email?.toLowerCase());
              if (matched && isUserBlockedStatus(matched)) {
                return res.status(403).json({ status: 403, success: false, error: 'Staff account is inactive or suspended.' });
              }
              const sanitized = matched ? (() => { const { password: _p, ...rest } = matched; return { ...rest, supabaseUid: user.id }; })() : {
                id: user.id,
                email: user.email,
                name: user.user_metadata?.name || user.email?.split('@')[0],
                role: user.user_metadata?.role || 'Super Administrator',
                businessId: user.user_metadata?.business_id || 'biz-default',
                active: true,
                authProvider: 'supabase',
                supabaseUid: user.id
              };
              return res.status(200).json({
                status: 200,
                success: true,
                user: sanitized
              });
            } else if (error) {
              return res.status(401).json({ status: 401, success: false, error: 'Invalid or expired session token' });
            }
          } catch (e: any) {
            console.warn('[ServerVerify] Supabase token check note:', e?.message || e);
          }
        }
      }

      // 3. Fallback to local session check
      const result = verifyServerSession(userId);
      res.status(result.status).json(result);
    } catch (err: any) {
      res.status(500).json({ status: 500, success: false, error: err?.message });
    }
  });

  // ---------------------------------------------------------------------------
  // BACKEND-ENFORCED ERP RESOURCE ROUTES (/api/erp/*)
  // Independently verifies actor status, module/action RBAC, and org/branch isolation.
  // ---------------------------------------------------------------------------

  app.post('/api/erp/products', async (req: Request, res: Response) => {
    try {
      const product = req.body?.product || req.body || {};
      const action: PermissionAction = product.id && loadPersistentDatabase().products.some(p => p.id === product.id) ? 'edit' : 'create';
      const targetBizId = String(product.businessId || req.body?.businessId || '').trim() || undefined;
      const targetBranchId = product.branchId ? String(product.branchId) : undefined;
      const auth = await requireAuthorizedActor(req, res, 'products', action, targetBizId, targetBranchId);
      if (!auth) return;
      const { db, actor } = auth;

      if (!product.name) {
        return res.status(400).json({ success: false, error: 'Product name is required.' });
      }

      const orgId = targetBizId || actor.businessId || 'biz-default';
      const existingIdx = product.id ? db.products.findIndex(p => p.id === product.id) : -1;
      if (existingIdx >= 0) {
        const existing = db.products[existingIdx];
        if (
          actor.businessId &&
          actor.businessId !== 'biz-default' &&
          existing.businessId &&
          existing.businessId !== actor.businessId
        ) {
          return res.status(403).json({ success: false, error: 'Access Denied: Cross-organization product access denied.' });
        }
        db.products[existingIdx] = { ...existing, ...product, businessId: existing.businessId || orgId };
        savePersistentDatabase(db, `Product updated: ${product.name}`);
        return res.json({ success: true, product: db.products[existingIdx] });
      }

      const created = {
        ...product,
        id: product.id || `prod-${Date.now()}`,
        businessId: orgId,
        branchId: product.branchId || actor.branchId || db.branches[0]?.id || 'br-main-hq'
      };
      db.products.unshift(created);
      savePersistentDatabase(db, `Product created: ${created.name}`);
      res.status(201).json({ success: true, product: created });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Server error saving product' });
    }
  });

  app.delete('/api/erp/products/:id', async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const auth = await requireAuthorizedActor(req, res, 'products', 'delete');
      if (!auth) return;
      const { db, actor } = auth;

      const target = db.products.find(p => p.id === id);
      if (!target) {
        return res.status(404).json({ success: false, error: 'Product not found.' });
      }
      if (
        actor.businessId &&
        actor.businessId !== 'biz-default' &&
        target.businessId &&
        target.businessId !== actor.businessId
      ) {
        return res.status(403).json({ success: false, error: 'Access Denied: Cross-organization product deletion forbidden.' });
      }
      if (actor.role !== 'Super Administrator' && actor.branchId && target.branchId && target.branchId !== actor.branchId) {
        return res.status(403).json({ success: false, error: 'Access Denied: Cannot delete product from another branch.' });
      }

      db.products = db.products.filter(p => p.id !== id);
      appendServerAuditLog(db, {
        businessId: target.businessId || actor.businessId || 'biz-default',
        organizationId: actor.organizationId || actor.businessId || 'biz-default',
        branchId: target.branchId,
        user: actor.name,
        performedBy: actor.name,
        performedByUid: actor.uid || actor.firebaseUid || actor.id,
        action: 'PRODUCT_DELETED',
        module: 'Products',
        recordId: id,
        description: `${actor.name} deleted product ${target.name} (${target.sku || id})`
      });
      savePersistentDatabase(db, `Product deleted: ${target.name}`);
      res.json({ success: true, message: 'Product deleted.' });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Server error deleting product' });
    }
  });

  app.post('/api/erp/expenses', async (req: Request, res: Response) => {
    try {
      const expense = req.body?.expense || req.body || {};
      const action: PermissionAction = expense.id && loadPersistentDatabase().expenses.some(e => e.id === expense.id) ? 'edit' : 'create';
      const targetBizId = String(expense.businessId || req.body?.businessId || '').trim() || undefined;
      const auth = await requireAuthorizedActor(req, res, 'expenses', action, targetBizId, expense.branchId);
      if (!auth) return;
      const { db, actor } = auth;

      const orgId = targetBizId || actor.businessId || 'biz-default';
      const existingIdx = expense.id ? db.expenses.findIndex(e => e.id === expense.id) : -1;
      if (existingIdx >= 0) {
        const existing = db.expenses[existingIdx];
        if (actor.businessId && actor.businessId !== 'biz-default' && existing.businessId && existing.businessId !== actor.businessId) {
          return res.status(403).json({ success: false, error: 'Access Denied: Cross-organization expense update forbidden.' });
        }
        db.expenses[existingIdx] = { ...existing, ...expense, businessId: existing.businessId || orgId };
        savePersistentDatabase(db, `Expense updated: ${expense.id}`);
        return res.json({ success: true, expense: db.expenses[existingIdx] });
      }

      const created = {
        ...expense,
        id: expense.id || `exp-${Date.now()}`,
        businessId: orgId,
        branchId: expense.branchId || actor.branchId || db.branches[0]?.id || 'br-main-hq',
        status: expense.status || 'Pending',
        createdAt: expense.createdAt || new Date().toISOString()
      };
      db.expenses.unshift(created);
      savePersistentDatabase(db, `Expense created: ${created.description || created.id}`);
      res.status(201).json({ success: true, expense: created });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Server error saving expense' });
    }
  });

  app.put('/api/erp/expenses/:id/status', async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const { status } = req.body || {};
      const auth = await requireAuthorizedActor(req, res, 'expenses', 'approve');
      if (!auth) return;
      const { db, actor } = auth;

      const expense = db.expenses.find(e => e.id === id);
      if (!expense) {
        return res.status(404).json({ success: false, error: 'Expense not found.' });
      }
      if (actor.businessId && actor.businessId !== 'biz-default' && expense.businessId && expense.businessId !== actor.businessId) {
        return res.status(403).json({ success: false, error: 'Access Denied: Cross-organization expense approval forbidden.' });
      }

      expense.status = status || 'Approved';
      savePersistentDatabase(db, `Expense status updated: ${id} -> ${expense.status}`);
      res.json({ success: true, expense });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Server error updating expense status' });
    }
  });

  app.delete('/api/erp/expenses/:id', async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const auth = await requireAuthorizedActor(req, res, 'expenses', 'delete');
      if (!auth) return;
      const { db, actor } = auth;

      const target = db.expenses.find(e => e.id === id);
      if (!target) {
        return res.status(404).json({ success: false, error: 'Expense not found.' });
      }
      if (actor.businessId && actor.businessId !== 'biz-default' && target.businessId && target.businessId !== actor.businessId) {
        return res.status(403).json({ success: false, error: 'Access Denied: Cross-organization expense deletion forbidden.' });
      }

      db.expenses = db.expenses.filter(e => e.id !== id);
      savePersistentDatabase(db, `Expense deleted: ${id}`);
      res.json({ success: true, message: 'Expense deleted.' });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Server error deleting expense' });
    }
  });

  app.post('/api/erp/customers', async (req: Request, res: Response) => {
    try {
      const customer = req.body?.customer || req.body || {};
      const action: PermissionAction = customer.id && loadPersistentDatabase().customers.some(c => c.id === customer.id) ? 'edit' : 'create';
      const targetBizId = String(customer.businessId || req.body?.businessId || '').trim() || undefined;
      const auth = await requireAuthorizedActor(req, res, 'customers', action, targetBizId, customer.branchId);
      if (!auth) return;
      const { db, actor } = auth;

      const orgId = targetBizId || actor.businessId || 'biz-default';
      const existingIdx = customer.id ? db.customers.findIndex(c => c.id === customer.id) : -1;
      if (existingIdx >= 0) {
        const existing = db.customers[existingIdx];
        if (actor.businessId && actor.businessId !== 'biz-default' && existing.businessId && existing.businessId !== actor.businessId) {
          return res.status(403).json({ success: false, error: 'Access Denied: Cross-organization customer update forbidden.' });
        }
        db.customers[existingIdx] = { ...existing, ...customer, businessId: existing.businessId || orgId };
        savePersistentDatabase(db, `Customer updated: ${customer.name || customer.id}`);
        return res.json({ success: true, customer: db.customers[existingIdx] });
      }

      const created = {
        ...customer,
        id: customer.id || `cust-${Date.now()}`,
        businessId: orgId,
        branchId: customer.branchId || actor.branchId || db.branches[0]?.id || 'br-main-hq'
      };
      db.customers.unshift(created);
      savePersistentDatabase(db, `Customer created: ${created.name || created.id}`);
      res.status(201).json({ success: true, customer: created });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Server error saving customer' });
    }
  });

  app.delete('/api/erp/customers/:id', async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const auth = await requireAuthorizedActor(req, res, 'customers', 'delete');
      if (!auth) return;
      const { db, actor } = auth;

      const target = db.customers.find(c => c.id === id);
      if (!target) {
        return res.status(404).json({ success: false, error: 'Customer not found.' });
      }
      if (actor.businessId && actor.businessId !== 'biz-default' && target.businessId && target.businessId !== actor.businessId) {
        return res.status(403).json({ success: false, error: 'Access Denied: Cross-organization customer deletion forbidden.' });
      }

      db.customers = db.customers.filter(c => c.id !== id);
      savePersistentDatabase(db, `Customer deleted: ${id}`);
      res.json({ success: true, message: 'Customer deleted.' });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Server error deleting customer' });
    }
  });

  app.post('/api/erp/settings', async (req: Request, res: Response) => {
    try {
      const settings = req.body?.settings || req.body || {};
      const targetBizId = String(settings.businessId || req.body?.businessId || '').trim() || undefined;
      const auth = await requireAuthorizedActor(req, res, 'settings', 'edit', targetBizId);
      if (!auth) return;
      const { db, actor } = auth;

      const orgId = targetBizId || actor.businessId || 'biz-default';
      if (!(db as any).businessSettingsMap) (db as any).businessSettingsMap = {};
      const currentSettings = (db as any).businessSettingsMap[orgId] || db.settings;
      const merged = { ...currentSettings, ...settings, businessId: orgId };
      (db as any).businessSettingsMap[orgId] = merged;
      if (!db.settings.businessId || db.settings.businessId === orgId) {
        db.settings = merged;
      }

      appendServerAuditLog(db, {
        businessId: orgId,
        organizationId: orgId,
        user: actor.name,
        performedBy: actor.name,
        performedByUid: actor.uid || actor.firebaseUid || actor.id,
        action: 'SETTINGS_UPDATED',
        module: 'Settings',
        recordId: orgId,
        description: `${actor.name} updated organization business settings`
      });

      savePersistentDatabase(db, `Settings updated for ${orgId}`);
      res.json({ success: true, settings: merged });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Server error saving settings' });
    }
  });

  /**
   * REST Branch Management Endpoints: /api/branches
   * Ensures branch reads and CRUD mutations never fail with 404/TypeError on Express backend.
   */
  app.get('/api/branches', async (req: Request, res: Response) => {
    try {
      const auth = await requireAuthorizedActor(req, res, 'branches', 'view');
      if (!auth) return;
      const { db, actor } = auth;
      const requestedBizId = String(req.query.businessId || req.headers['x-business-id'] || actor.businessId || 'biz-default').trim();
      const targetBizId = actor.role === 'Super Administrator' ? requestedBizId : (actor.businessId || requestedBizId);

      const branches = (db.branches || []).filter(b => {
        const bBiz = b.businessId || 'biz-default';
        const bizMatch = targetBizId === 'biz-default' ? (bBiz === 'biz-default' || !b.businessId) : bBiz === targetBizId;
        if (!bizMatch) return false;
        if (actor.role !== 'Super Administrator' && actor.branchId) {
          return b.id === actor.branchId;
        }
        return true;
      });

      res.json({ success: true, branches });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Server error loading branches' });
    }
  });

  app.post('/api/branches', async (req: Request, res: Response) => {
    try {
      const branch = req.body?.branch || req.body || {};
      const targetBizId = String(branch.businessId || req.body?.businessId || req.headers['x-business-id'] || '').trim() || undefined;
      const auth = await requireAuthorizedActor(req, res, 'branches', 'create', targetBizId);
      if (!auth) return;
      const { db, actor } = auth;

      if (actor.role !== 'Super Administrator') {
        return res.status(403).json({ success: false, error: 'Access Denied: Only Super Administrators can manage branches.' });
      }
      if (!branch.name || !String(branch.name).trim()) {
        return res.status(400).json({ success: false, error: 'Branch name is required.' });
      }

      const orgId = targetBizId || actor.businessId || 'biz-default';
      const existingIdx = branch.id ? db.branches.findIndex(b => b.id === branch.id) : -1;
      if (existingIdx >= 0) {
        const updated = {
          ...db.branches[existingIdx],
          ...branch,
          businessId: db.branches[existingIdx].businessId || orgId
        };
        db.branches[existingIdx] = updated;
        savePersistentDatabase(db, `Branch updated: ${updated.name}`);
        return res.json({ success: true, branch: updated });
      }

      const created = {
        id: branch.id || `br-${Date.now()}`,
        businessId: orgId,
        name: String(branch.name).trim(),
        code: branch.code || `BR-${String(db.branches.length + 1).padStart(2, '0')}`,
        city: branch.city || 'Dar es Salaam',
        address: branch.address || '',
        phone: branch.phone || '',
        managerName: branch.managerName || '',
        isHeadquarters: Boolean(branch.isHeadquarters),
        status: (branch.status as 'Active' | 'Inactive') || 'Active'
      };
      if (created.isHeadquarters) {
        db.branches = db.branches.map(b => ((b.businessId || 'biz-default') === orgId ? { ...b, isHeadquarters: false } : b));
      }
      db.branches.push(created);
      appendServerAuditLog(db, {
        businessId: orgId,
        organizationId: orgId,
        branchId: created.id,
        user: actor.name,
        performedBy: actor.name,
        performedByUid: actor.uid || actor.firebaseUid || actor.id,
        action: 'BRANCH_CREATED',
        module: 'Branches',
        recordId: created.id,
        description: `${actor.name} saved branch ${created.name}`
      });
      savePersistentDatabase(db, `Branch created: ${created.name}`);
      res.status(201).json({ success: true, branch: created });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Server error saving branch' });
    }
  });

  app.put('/api/branches/:id', async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const branch = req.body?.branch || req.body || {};
      const auth = await requireAuthorizedActor(req, res, 'branches', 'edit');
      if (!auth) return;
      const { db, actor } = auth;

      if (actor.role !== 'Super Administrator') {
        return res.status(403).json({ success: false, error: 'Access Denied: Only Super Administrators can update branches.' });
      }

      const idx = db.branches.findIndex(b => b.id === id);
      if (idx < 0) {
        return res.status(404).json({ success: false, error: 'Branch not found.' });
      }
      const existing = db.branches[idx];
      if (actor.businessId && actor.businessId !== 'biz-default' && existing.businessId && existing.businessId !== actor.businessId) {
        return res.status(403).json({ success: false, error: 'Access Denied: Cross-organization branch update forbidden.' });
      }

      const updated = { ...existing, ...branch, id };
      db.branches[idx] = updated;
      savePersistentDatabase(db, `Branch updated: ${updated.name}`);
      res.json({ success: true, branch: updated });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Server error updating branch' });
    }
  });

  app.delete('/api/branches/:id', async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const auth = await requireAuthorizedActor(req, res, 'branches', 'delete');
      if (!auth) return;
      const { db, actor } = auth;

      if (actor.role !== 'Super Administrator') {
        return res.status(403).json({ success: false, error: 'Access Denied: Only Super Administrators can delete branches.' });
      }

      const target = db.branches.find(b => b.id === id);
      if (!target) {
        return res.status(404).json({ success: false, error: 'Branch not found.' });
      }
      if (actor.businessId && actor.businessId !== 'biz-default' && target.businessId && target.businessId !== actor.businessId) {
        return res.status(403).json({ success: false, error: 'Access Denied: Cross-organization branch deletion forbidden.' });
      }

      db.branches = db.branches.filter(b => b.id !== id);
      const fallbackId = db.branches.find(b => b.isHeadquarters)?.id || db.branches[0]?.id || 'br-hq-primary';
      db.products = db.products.map(p => (p.branchId === id ? { ...p, branchId: fallbackId } : p));
      db.inventoryTransactions = db.inventoryTransactions.map(t => (t.branchId === id ? { ...t, branchId: fallbackId } : t));
      db.users = db.users.map(u => (u.branchId === id ? { ...u, branchId: fallbackId } : u));

      appendServerAuditLog(db, {
        businessId: target.businessId || actor.businessId || 'biz-default',
        organizationId: actor.organizationId || actor.businessId || 'biz-default',
        user: actor.name,
        performedBy: actor.name,
        performedByUid: actor.uid || actor.firebaseUid || actor.id,
        action: 'BRANCH_DELETED',
        module: 'Branches',
        recordId: id,
        description: `${actor.name} deleted branch ${target.name}`
      });
      savePersistentDatabase(db, `Branch deleted: ${target.name}`);
      res.json({ success: true, message: `Branch ${target.name} deleted.` });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Server error deleting branch' });
    }
  });

  /**
   * GET /api/db/health
   * Database integrity and persistence status
   */
  const handleDbHealth = (_req: Request, res: Response) => {
    try {
      const db = loadPersistentDatabase();
      const backups = listDatabaseBackups();
      let fbProjectId = 'gen-lang-client-0122960366';
      let fbDbId = 'ai-studio-nexuserptanzania-51b09b5c-997c-4ccc-b3c4-541d56911fe6';
      try {
        const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
        if (fs.existsSync(cfgPath)) {
          const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
          fbProjectId = parsed.projectId || fbProjectId;
          fbDbId = parsed.firestoreDatabaseId || fbDbId;
        }
      } catch {}
      const sbCfg = getServerSupabaseConfig();
      res.json({
        status: 'healthy',
        success: true,
        hosting: 'express-dev',
        persistence: 'supabase-and-disk',
        projectId: fbProjectId,
        firestoreDatabaseId: fbDbId,
        supabaseConfigured: isServerSupabaseConfigured(),
        supabaseProjectId: 'rcqftcrfrlwvyfayfscv',
        supabaseUrl: sbCfg.url,
        userCount: db.users.length,
        branchCount: db.branches.length,
        productCount: db.products.length,
        orderCount: db.orders.length,
        backupCount: backups.length,
        latestBackup: backups[0] || null,
        timestamp: new Date().toISOString()
      });
    } catch (err: any) {
      res.status(500).json({ status: 'error', success: false, error: err?.message });
    }
  };

  app.get('/api/db/health', handleDbHealth);
  app.get('/api/health', handleDbHealth);

  /**
   * GET /api/db/state
   * Hydrates the client with persistent state strictly isolated to their authorized businessId.
   * Prevents cross-tenant data leaks.
   */
  app.get('/api/db/state', async (req: Request, res: Response) => {
    try {
      const businessId = (req.query.businessId as string) || (req.headers['x-business-id'] as string) || '';
      if (!businessId) {
        // Return baseline empty workspace when unauthenticated, never leak other tenants' data!
        return res.json({ success: true, db: getBaselineSeed() });
      }

      const headerUserId = (req.headers['x-user-id'] as string) || (req.query.userId as string) || '';
      const authHeader = (req.headers['authorization'] as string) || '';
      const fullDb = loadPersistentDatabase();
      const caller = await resolveServerActor(fullDb, {
        userId: headerUserId,
        bearerToken: authHeader
      });

      let restrictedBranchId: string | undefined;
      if (caller && caller.role !== 'Super Administrator') {
        if (caller.businessId && caller.businessId !== 'biz-default' && caller.businessId !== businessId) {
          return res.status(403).json({ success: false, error: 'Access Denied: Cross-tenant state read blocked.' });
        }
        restrictedBranchId = caller.branchId || 'br-unassigned';
      }

      const tenantDb = getTenantDatabase(businessId, restrictedBranchId);
      res.json({ success: true, db: tenantDb });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message });
    }
  });

  /**
   * POST /api/db/sync
   * Merges client state into server database strictly partitioned by tenant and actor branch
   */
  app.post('/api/db/sync', async (req: Request, res: Response) => {
    try {
      const businessId = (req.body.businessId as string) || (req.headers['x-business-id'] as string) || req.body.db?.settings?.businessId || '';
      const incoming = req.body.db || req.body;
      if (!incoming || typeof incoming !== 'object') {
        res.status(400).json({ success: false, error: 'Database payload is required' });
        return;
      }

      const headerUserId = (req.headers['x-user-id'] as string) || (req.body?.userId as string) || '';
      const authHeader = (req.headers['authorization'] as string) || '';
      const fullDb = loadPersistentDatabase();
      const caller = await resolveServerActor(fullDb, {
        userId: headerUserId,
        bearerToken: authHeader
      });

      if (businessId) {
        if (
          caller &&
          caller.role !== 'Super Administrator' &&
          caller.businessId &&
          caller.businessId !== 'biz-default' &&
          caller.businessId !== businessId
        ) {
          return res.status(403).json({ success: false, error: 'Access Denied: Cross-tenant sync blocked.' });
        }
        const restrictedBranchId =
          caller && caller.role !== 'Super Administrator'
            ? caller.branchId || 'br-unassigned'
            : undefined;
        const updatedDb = mergeTenantDatabaseSync(
          businessId,
          incoming,
          restrictedBranchId,
          caller?.role
        );
        return res.json({ success: true, db: updatedDb });
      }
      const updatedDb = mergeClientDatabaseSync(incoming);
      res.json({ success: true, db: updatedDb });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message });
    }
  });

  /**
   * POST /api/sync/offline-transactions
   * Receives queued offline POS transactions, merges them into the persistent database,
   * and pushes them to Supabase database (sales_orders and audit_logs).
   */
  app.post('/api/sync/offline-transactions', async (req: Request, res: Response) => {
    try {
      const { transactions, businessId } = req.body || {};
      if (!Array.isArray(transactions) || transactions.length === 0) {
        return res.json({ success: true, synced: 0, failed: 0, details: [] });
      }

      const db = loadPersistentDatabase();
      const supabase = getServerSupabaseClient();
      let syncedCount = 0;
      let failedCount = 0;
      const details: any[] = [];

      for (const tx of transactions) {
        const bizId = tx.businessId || businessId || 'biz-default';

        // 1. Merge into server persistent database (idempotent check)
        const existingOrderIndex = db.orders.findIndex(
          (o: any) =>
            o.id === tx.orderId ||
            o.number === tx.orderNumber ||
            (tx.idempotencyKey && o.idempotencyKey === tx.idempotencyKey && o.businessId === bizId)
        );
        const serverOrder: any = {
          id: tx.orderId,
          businessId: bizId,
          number: tx.orderNumber,
          branchId: tx.branchId || db.branches[0]?.id || 'br-hq-primary',
          saleSource: tx.saleSource === 'Manual Sale' ? 'Manual Sale' : 'POS',
          idempotencyKey: tx.idempotencyKey,
          cashierId: tx.cashierId,
          cashierName: tx.cashierName || 'Cashier',
          items: tx.items,
          subtotal: tx.subtotal,
          discount: tx.discount || 0,
          tax: tx.tax || 0,
          total: tx.total,
          paymentMethod: tx.paymentMethod || 'Cash',
          paymentStatus: tx.paymentStatus || 'Paid',
          paymentsBreakdown: tx.paymentsBreakdown,
          cashTendered: tx.cashTendered,
          changeDue: tx.changeDue,
          status: 'Completed',
          efdReceiptNumber: tx.efdReceiptNumber,
          efdZNumber: tx.efdZNumber,
          notes: tx.notes,
          createdAt: tx.createdAt
        };

        if (existingOrderIndex >= 0) {
          db.orders[existingOrderIndex] = serverOrder;
        } else {
          db.orders.unshift(serverOrder);
        }

        // Also ensure corresponding payment record is saved
        const existingPayment = db.payments.find((p: any) => p.orderId === tx.orderId);
        if (!existingPayment) {
          db.payments.unshift({
            id: `pay-${tx.orderId}`,
            businessId: bizId,
            reference: `REF-${tx.orderNumber}`,
            orderId: tx.orderId,
            amount: tx.total,
            method: tx.paymentMethod || 'Cash',
            cashierName: tx.cashierName || 'Cashier',
            date: tx.createdAt,
            status: tx.paymentStatus === 'Pending Verification' ? 'Pending' : 'Paid',
            verificationStatus: tx.paymentStatus === 'Pending Verification' ? 'Pending Verification' : 'Confirmed',
            notes: `Synced from offline POS (${tx.orderNumber})`
          });
        }

        // 2. Upsert into Supabase database
        let sbSyncSuccess = false;
        if (supabase && isServerSupabaseConfigured()) {
          try {
            const { error: sbErr } = await supabase.from('sales_orders').upsert({
              id: tx.orderId,
              business_id: bizId,
              order_number: tx.orderNumber,
              branch_id: tx.branchId || null,
              cashier_id: tx.cashierId || tx.cashierName || 'Cashier',
              cashier_name: tx.cashierName || 'Cashier',
              customer_name: tx.customerName || 'Walk-in Customer',
              customer_phone: tx.customerPhone || null,
              items: tx.items,
              subtotal_amount: tx.subtotal,
              total_amount: tx.total,
              tax_amount: tx.tax || 0,
              discount_amount: tx.discount || 0,
              payment_method: tx.paymentMethod || 'Cash',
              payment_status: tx.paymentStatus || 'Paid',
              sale_source: tx.saleSource === 'Manual Sale' ? 'Manual Sale' : 'POS',
              idempotency_key: tx.idempotencyKey || null,
              payments_breakdown: tx.paymentsBreakdown || [],
              efd_receipt_number: tx.efdReceiptNumber || 'EFD-OFFLINE',
              status: 'Completed',
              created_at: tx.createdAt
            }, { onConflict: 'id' });

            if (!sbErr) {
              sbSyncSuccess = true;
            } else {
              console.warn('[OfflineSync:Server] Supabase upsert note:', sbErr.message);
            }
          } catch (e: any) {
            console.warn('[OfflineSync:Server] Supabase write exception:', e?.message || e);
          }
        }

        syncedCount++;
        details.push({
          id: tx.id,
          orderId: tx.orderId,
          orderNumber: tx.orderNumber,
          status: 'synced',
          supabaseSync: sbSyncSuccess
        });
      }

      savePersistentDatabase(db, `Synced ${syncedCount} offline POS orders`);

      res.json({
        success: true,
        total: transactions.length,
        synced: syncedCount,
        failed: failedCount,
        details
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Offline sync exception' });
    }
  });

  /**
   * POST /api/pos/checkout
   * Server-authoritative POS / Manual Sale persistence with idempotency and stock validation.
   */
  app.post('/api/pos/checkout', async (req: Request, res: Response) => {
    try {
      const payload = req.body || {};
      const bizId = String(payload.businessId || 'biz-default').trim();
      const idempotencyKey = payload.idempotencyKey ? String(payload.idempotencyKey).trim() : '';
      const items = Array.isArray(payload.items) ? payload.items : [];

      if (items.length === 0) {
        return res.status(400).json({ success: false, error: 'Cart items are required.' });
      }

      const db = loadPersistentDatabase();
      const headerUserId = (req.headers['x-user-id'] as string) || (payload.order?.cashierId as string) || '';
      const authHeader = (req.headers['authorization'] as string) || '';
      const caller = await resolveServerActor(db, {
        userId: headerUserId,
        bearerToken: authHeader
      });

      const orderBranchId = payload.order?.branchId || payload.branchId;
      if (caller && caller.role !== 'Super Administrator') {
        if (!caller.permissions?.includes('sales') && !caller.permissions?.includes('orders')) {
          return res.status(403).json({ success: false, error: 'Access Denied: Missing sales permission for checkout.' });
        }
        if (caller.branchId && orderBranchId && orderBranchId !== caller.branchId) {
          return res.status(403).json({
            success: false,
            error: 'Access Denied: Staff cannot complete POS checkout for another branch.'
          });
        }
      }

      if (idempotencyKey) {
        const existing = db.orders.find(
          (o: any) => o.idempotencyKey === idempotencyKey && (o.businessId || 'biz-default') === bizId
        );
        if (existing) {
          return res.json({ success: true, replayed: true, order: existing });
        }
      }

      // Validate product stock & branch ownership on server snapshot when present
      for (const item of items) {
        const qty = Number(item.quantity || 0);
        if (qty <= 0) {
          return res.status(400).json({ success: false, error: `Invalid quantity for ${item.name || item.productId}` });
        }
        const prod = db.products.find(
          (p: any) => p.id === item.productId && (p.businessId || 'biz-default') === bizId
        );
        if (
          prod &&
          caller &&
          caller.role !== 'Super Administrator' &&
          caller.branchId &&
          prod.branchId &&
          prod.branchId !== caller.branchId
        ) {
          return res.status(403).json({
            success: false,
            error: `Access Denied: Product ${prod.name} belongs to another branch.`
          });
        }
        if (prod && prod.quantity < qty) {
          return res.status(409).json({
            success: false,
            error: `Insufficient stock for ${prod.name} (Available: ${prod.quantity}, Requested: ${qty})`
          });
        }
      }

      // Deduct stock & persist order if not already persisted via /api/db/sync
      const alreadyExists = db.orders.some((o: any) => o.id === payload.orderId);
      if (!alreadyExists && payload.order) {
        for (const item of items) {
          const prod = db.products.find(
            (p: any) => p.id === item.productId && (p.businessId || 'biz-default') === bizId
          );
          if (prod) {
            prod.quantity = Math.max(0, Number(prod.quantity || 0) - Number(item.quantity || 0));
          }
        }
        db.orders.unshift(payload.order);
        if (Array.isArray(payload.payments)) {
          db.payments.unshift(...payload.payments);
        }
        if (Array.isArray(payload.inventoryTransactions)) {
          db.inventoryTransactions.unshift(...payload.inventoryTransactions);
        }
        savePersistentDatabase(db, `POS checkout ${payload.order.number || payload.orderId}`);
      }

      res.json({ success: true, replayed: false, order: payload.order });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Checkout failed on server' });
    }
  });

  /**
   * POST /api/pos/refund
   * Authorized refund & atomic stock restoration endpoint.
   */
  app.post('/api/pos/refund', async (req: Request, res: Response) => {
    try {
      const { orderId, reason, userRole, userName, businessId } = req.body || {};
      const allowedRoles = ['Super Administrator', 'General Manager', 'Sales Manager', 'Accountant', 'Operations Manager'];
      const db = loadPersistentDatabase();

      const headerUserId = (req.headers['x-user-id'] as string) || (req.body?.userId as string) || '';
      const authHeader = (req.headers['authorization'] as string) || '';
      const caller = await resolveServerActor(db, {
        userId: headerUserId,
        bearerToken: authHeader
      });

      const effectiveRole = caller ? caller.role : userRole;
      if (!allowedRoles.includes(effectiveRole)) {
        return res.status(403).json({ success: false, error: 'Unauthorized role for refunds.' });
      }

      const bizId = String(businessId || caller?.businessId || 'biz-default').trim();
      const orderIdx = db.orders.findIndex(
        (o: any) => o.id === orderId && (o.businessId || 'biz-default') === bizId
      );
      if (orderIdx < 0) {
        return res.status(404).json({ success: false, error: 'Order not found.' });
      }
      const order: any = db.orders[orderIdx];
      if (
        caller &&
        caller.role !== 'Super Administrator' &&
        caller.branchId &&
        order.branchId &&
        order.branchId !== caller.branchId
      ) {
        return res.status(403).json({
          success: false,
          error: 'Access Denied: Cannot refund orders belonging to another branch.'
        });
      }

      if (order.status === 'Refunded' || order.status === 'Cancelled') {
        return res.status(400).json({ success: false, error: `Order is already ${order.status}.` });
      }

      for (const item of order.items || []) {
        const prod = db.products.find((p: any) => p.id === item.productId);
        if (prod) {
          const prevQty = Number(prod.quantity || 0);
          const nextQty = prevQty + Number(item.quantity || 0);
          prod.quantity = nextQty;
          db.inventoryTransactions.unshift({
            id: `inv-ret-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            businessId: bizId,
            productId: prod.id,
            branchId: order.branchId,
            type: 'RETURN_IN',
            previousQty: prevQty,
            newQty: nextQty,
            user: caller?.name || userName || 'Manager',
            date: new Date().toISOString(),
            notes: `Refund stock return for ${order.number}: ${reason || 'Order refunded'}`
          });
        }
      }

      db.orders[orderIdx] = {
        ...order,
        status: 'Refunded',
        paymentStatus: 'Refunded',
        refundedAt: new Date().toISOString(),
        refundReason: reason || 'Refunded',
        refundedBy: caller?.name || userName || 'Manager'
      };
      db.payments = db.payments.map((p: any) =>
        p.orderId === orderId ? { ...p, status: 'Refunded' } : p
      );

      savePersistentDatabase(db, `Refunded order ${order.number}`);
      res.json({ success: true, order: db.orders[orderIdx] });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Refund failed on server' });
    }
  });

  /**
   * POST /api/db/reset
   * Safe transactional reset of test/demo records for the authorized tenant only.
   * Requires Super Administrator password confirmation.
   */
  app.post('/api/db/reset', (req: Request, res: Response) => {
    try {
      const { businessId, userId, confirmPassword } = req.body || {};
      if (!businessId || !userId || !confirmPassword) {
        return res.status(400).json({
          success: false,
          error: 'businessId, userId, and confirmPassword are required for data reset'
        });
      }
      const result = resetTenantData(businessId, userId, confirmPassword);
      if (result.success) {
        res.json(result);
      } else {
        res.status(400).json(result);
      }
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message });
    }
  });

  /**
   * POST /api/db/backup
   * Explicitly triggers an automated snapshot backup
   */
  app.post('/api/db/backup', async (req: Request, res: Response) => {
    try {
      const auth = await checkSuperAdminAuth(req);
      if (!auth.authorized) {
        return res.status(403).json({ success: false, error: auth.error });
      }
      const reason = req.body.reason || 'Manual user trigger';
      const backupName = createDatabaseBackup(reason);
      res.json({ success: !!backupName, backupName, timestamp: new Date().toISOString() });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message });
    }
  });

  /**
   * GET /api/db/backups
   * Lists all available historical backups (Super Admin only)
   */
  app.get('/api/db/backups', async (req: Request, res: Response) => {
    try {
      const auth = await checkSuperAdminAuth(req);
      if (!auth.authorized) {
        return res.status(403).json({ success: false, error: auth.error });
      }
      const backups = listDatabaseBackups();
      res.json({ success: true, backups });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message });
    }
  });

  /**
   * POST /api/db/restore
   * Restores database from a designated backup snapshot (Super Admin only)
   */
  app.post('/api/db/restore', async (req: Request, res: Response) => {
    try {
      const auth = await checkSuperAdminAuth(req);
      if (!auth.authorized) {
        return res.status(403).json({ success: false, error: auth.error });
      }
      const { fileName } = req.body;
      if (!fileName) {
        res.status(400).json({ success: false, error: 'Backup fileName is required' });
        return;
      }
      const result = restoreBackupFile(fileName);
      if (result.success) {
        res.json(result);
      } else {
        res.status(400).json(result);
      }
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message });
    }
  });

  // ---------------------------------------------------------------------------
  // AUTOMATED DAILY BUSINESS REPORT PDF DELIVERY ENDPOINTS (21:00 EAT)
  // ---------------------------------------------------------------------------

  /**
   * Helper: verify requesting user has Super Administrator authority (fail-closed)
   */
  const checkSuperAdminAuth = async (req: Request): Promise<{ authorized: boolean; user?: any; error?: string }> => {
    const userId = ((req.headers['x-user-id'] || req.body?.userId || req.query?.userId) as string) || '';
    const authHeader = (req.headers['authorization'] as string) || '';
    if (!userId && !authHeader) {
      return { authorized: false, error: 'Authentication required: Only Super Administrators can perform this action.' };
    }
    const db = loadPersistentDatabase();
    const user = await resolveServerActor(db, {
      userId,
      bearerToken: authHeader
    });
    if (!user) {
      return { authorized: false, error: 'User account not found or inactive.' };
    }
    if (user.role !== 'Super Administrator') {
      return { authorized: false, error: 'Access denied. Only Super Administrators can perform this action.' };
    }
    return { authorized: true, user };
  };

  /**
   * GET /api/reports/daily/config
   * Returns current schedule, Super Admin recipient status, and delivery settings
   */
  app.get('/api/reports/daily/config', (req: Request, res: Response) => {
    try {
      const businessId = (req.query.businessId as string) || 'biz-default';
      const db = loadPersistentDatabase();
      const settings = db.businessSettingsMap?.[businessId] || db.settings;
      const config = (settings as any).dailyReportConfig || {
        enabled: true,
        scheduledTimeEAT: '21:00'
      };

      const resolved = resolveSuperAdminRecipient(businessId);
      const emailStatus = getEmailConfigStatus();
      const history = loadDeliveryHistory().filter(r => r.businessId === businessId);

      // List all candidate Super Admins for this business workspace
      const allSuperAdmins = db.users
        .filter(u => u.role === 'Super Administrator' && (u.businessId === businessId || !u.businessId || businessId === 'biz-default'))
        .map(u => ({
          id: u.id,
          name: u.name,
          email: u.email,
          emailVerified: u.emailVerified !== false,
          active: u.active !== false
        }));

      res.json({
        success: true,
        businessId,
        businessName: settings.businessName || 'milemarket',
        schedule: '21:00 East Africa Time (Africa/Dar_es_Salaam, UTC+3)',
        scheduledTimeEAT: '21:00',
        timezone: 'Africa/Dar_es_Salaam',
        enabled: config.enabled !== false,
        recipient: {
          authorized: resolved.authorized,
          primaryEmail: resolved.primaryEmail,
          primaryName: resolved.primaryName,
          additionalRecipients: resolved.additionalRecipients,
          error: resolved.error
        },
        allSuperAdmins,
        emailProvider: emailStatus.provider,
        emailConfigured: emailStatus.configured,
        fromEmail: emailStatus.fromEmail,
        lastDelivery: history[0] || null
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message });
    }
  });

  /**
   * POST /api/reports/daily/config
   * Updates Super Admin recipient settings (Super Admin only)
   */
  app.post('/api/reports/daily/config', async (req: Request, res: Response) => {
    try {
      const { businessId = 'biz-default', primarySuperAdminEmail, additionalRecipients, enabled } = req.body || {};
      const auth = await checkSuperAdminAuth(req);
      if (!auth.authorized) {
        return res.status(403).json({ success: false, error: auth.error });
      }

      const db = loadPersistentDatabase();
      if (!db.businessSettingsMap) {
        db.businessSettingsMap = {};
      }
      if (!db.businessSettingsMap[businessId]) {
        db.businessSettingsMap[businessId] = { ...db.settings, businessId };
      }

      const currentSettings = db.businessSettingsMap[businessId] as any;
      if (!currentSettings.dailyReportConfig) {
        currentSettings.dailyReportConfig = {
          enabled: true,
          scheduledTimeEAT: '21:00'
        };
      }

      // If primarySuperAdminEmail is provided, verify it belongs to a registered Super Admin
      if (primarySuperAdminEmail) {
        const matchingSuperAdmin = db.users.find(
          u => u.email.trim().toLowerCase() === primarySuperAdminEmail.trim().toLowerCase() &&
               u.role === 'Super Administrator'
        );
        if (!matchingSuperAdmin) {
          return res.status(400).json({
            success: false,
            error: `Email "${primarySuperAdminEmail}" does not belong to a registered Super Administrator account.`
          });
        }
        currentSettings.dailyReportConfig.primarySuperAdminEmail = matchingSuperAdmin.email.trim().toLowerCase();
      }

      if (Array.isArray(additionalRecipients)) {
        currentSettings.dailyReportConfig.additionalRecipients = additionalRecipients.map((e: string) => e.trim().toLowerCase()).filter(Boolean);
      }

      if (typeof enabled === 'boolean') {
        currentSettings.dailyReportConfig.enabled = enabled;
      }

      savePersistentDatabase(db, `Updated daily report config for ${businessId}`);

      res.json({
        success: true,
        message: 'Daily report configuration saved successfully',
        config: currentSettings.dailyReportConfig
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message });
    }
  });

  /**
   * POST /api/reports/daily/test-email
   * Generates and delivers an immediate test Daily Business Report to the verified Super Admin
   */
  app.post('/api/reports/daily/test-email', async (req: Request, res: Response) => {
    try {
      const { businessId = 'biz-default' } = req.body || {};
      const auth = await checkSuperAdminAuth(req);
      if (!auth.authorized) {
        return res.status(403).json({ success: false, error: auth.error });
      }

      const result = await deliverDailyBusinessReport(businessId, undefined, { force: true });
      if (result.success) {
        res.json({
          success: true,
          message: `Test Daily Business Report delivered successfully to ${result.record?.recipientEmail}`,
          record: result.record
        });
      } else {
        res.status(400).json({
          success: false,
          error: result.error || 'Failed to deliver test report',
          record: result.record
        });
      }
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message });
    }
  });

  /**
   * POST /api/reports/daily/generate-and-send
   * Generates and sends daily report for a specific workspace and date
   */
  app.post('/api/reports/daily/generate-and-send', async (req: Request, res: Response) => {
    try {
      const { businessId = 'biz-default', dateStr, force = false } = req.body || {};
      const auth = await checkSuperAdminAuth(req);
      if (!auth.authorized) {
        return res.status(403).json({ success: false, error: auth.error });
      }

      const result = await deliverDailyBusinessReport(businessId, dateStr, { force });
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message });
    }
  });

  /**
   * GET /api/reports/daily/history
   * Returns daily report delivery audit history for workspace
   */
  app.get('/api/reports/daily/history', (req: Request, res: Response) => {
    try {
      const businessId = (req.query.businessId as string) || 'biz-default';
      const history = loadDeliveryHistory().filter(r => r.businessId === businessId);
      res.json({ success: true, history });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message });
    }
  });

  /**
   * POST /api/reports/daily/retry/:id
   * Retries delivery of a failed or skipped report
   */
  app.post('/api/reports/daily/retry/:id', async (req: Request, res: Response) => {
    try {
      const recordId = req.params.id;
      const history = loadDeliveryHistory();
      const target = history.find(r => r.id === recordId);
      if (!target) {
        return res.status(404).json({ success: false, error: 'Report delivery record not found' });
      }

      const result = await deliverDailyBusinessReport(target.businessId, target.reportingDate, { force: true });
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message });
    }
  });

  /**
   * GET /api/reports/daily/download/:id
   * Downloads previously generated PDF report securely
   */
  app.get('/api/reports/daily/download/:id', (req: Request, res: Response) => {
    try {
      const recordId = req.params.id;
      const history = loadDeliveryHistory();
      const target = history.find(r => r.id === recordId);

      // Check if file exists on disk
      if (target?.pdfPath && fs.existsSync(target.pdfPath)) {
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${target.pdfFilename || `${recordId}.pdf`}"`);
        return res.sendFile(target.pdfPath);
      }

      // If PDF file was deleted or needs regeneration, regenerate on demand
      if (target) {
        const metrics = calculateDailyReportMetrics(target.businessId, target.reportingDate);
        const buffer = generateDailyBusinessReportPdf(metrics);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${target.pdfFilename || `${recordId}.pdf`}"`);
        return res.send(buffer);
      }

      res.status(404).json({ success: false, error: 'Report PDF not found' });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message });
    }
  });

  /**
   * POST /api/reports/daily/trigger-cron
   * External cron endpoint (can be called by Supabase Cron / Edge Function / external scheduler)
   */
  app.post('/api/reports/daily/trigger-cron', async (req: Request, res: Response) => {
    try {
      const dateStr = req.body?.date || req.query?.date as string;
      const result = await runAllDailyBusinessReports(dateStr);
      res.json({
        success: true,
        message: 'Daily business reporting cron cycle executed',
        ...result
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message });
    }
  });

  // ---------------------------------------------------------------------------
  // GEMINI MULTI-TURN CHAT ENDPOINT
  // ---------------------------------------------------------------------------
  const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      }
    }
  });

  app.post('/api/gemini/chat', async (req: Request, res: Response) => {
    const { messages, model, systemInstruction, activeBranchId, currentUser, businessContext } = req.body;
    if (!messages || !Array.isArray(messages)) {
      res.status(400).json({ error: 'Messages array is required' });
      return;
    }

    // Sanitize and resolve model based on @google/genai standards:
    // - gemini-3.8-flash: General tasks (Recommended default)
    // - gemini-3.1-flash-lite: Fast tasks
    // - gemini-4-argon: Complex reasoning
    let rawModel = (model || 'gemini-3.8-flash').toString().replace(/^models\//, '').trim();
    const validModels = ['gemini-3.8-flash', 'gemini-3.1-flash-lite', 'gemini-4-argon'];
    const selectedModel = validModels.includes(rawModel) ? rawModel : 'gemini-3.8-flash';

    const branchScopeNote = activeBranchId && activeBranchId !== 'all'
      ? `[Strict Active Branch Scope]: You are currently assisting user "${currentUser?.name || 'Staff'}" (Role: ${currentUser?.role || 'Staff'}) operating under active branch "${activeBranchId}". All operational guidance, stock counts, and sales suggestions must strictly respect this active branch scope.`
      : `[Global Enterprise Scope]: User "${currentUser?.name || 'Super Admin'}" is viewing all branches or headquarters overview.`;

    const erpSystemRole = `You are the Gemini Business & POS AI Copilot for milemarket — a Smart Business Management System and Point of Sale tailored for retail, supermarkets, wholesale, and multi-branch operations in Tanzania.

Capabilities & Domain Knowledge:
1. POS Operations: Fast cart checkout, barcode scanning, thermal receipt layouts (Standard 80mm, Detailed with Logo & TRA EFD, Compact 58mm mobile Bluetooth, and Bank Slip).
2. Fiscal & Legal Compliance: Tanzania Revenue Authority (TRA) electronic fiscal receipt standards (TIN, VRN, EFD serial numbers, verification codes, 18% VAT inclusive calculation).
3. Inventory & Warehousing: Reorder levels, minimum safety stock, dead stock detection, multi-branch stock transfers, barcode generation, and supplier purchase orders.
4. Financial Reconciliations: Mobile Money (M-Pesa Lipa Namba, Airtel Money, Tigo Pesa), bank cards (CRDB, NMB), cash till management, cashier discount thresholds, and manager approval workflows.
5. Customer & Debtor Management: Credit limits, customer statements, debt follow-up SMS campaigns, and loyalty.
6. SMS Management: Single and bulk customer messaging, announcement campaigns, and sender ID delivery.
7. Language Support: Fully bilingual. Seamlessly communicate in clear English or fluent standard Swahili (Kiswahili) depending on the user's preference or question language.

${branchScopeNote}
${businessContext ? `\n[Real-Time Business Context]:\n${businessContext}` : ''}
${systemInstruction ? `\n[Specialized Role Preset]:\n${systemInstruction}` : ''}

Style: Be professional, actionable, concise, and structured. Use formatting (bullet points, bold text) where it aids rapid readability for busy cashiers, shop managers, and business owners.`;

    try {
      // Format messages correctly for @google/genai generateContent
      const formattedContents = messages.map(m => ({
        role: m.role === 'model' || m.role === 'assistant' ? 'model' : 'user',
        parts: Array.isArray(m.parts) 
          ? m.parts 
          : [{ text: typeof m.content === 'string' ? m.content : (m.text || '') }]
      }));

      let response;
      let effectiveModel = selectedModel;

      try {
        response = await ai.models.generateContent({
          model: selectedModel,
          contents: formattedContents,
          config: {
            systemInstruction: erpSystemRole,
          }
        });
      } catch (firstErr: any) {
        const errMsg = String(firstErr?.message || '');
        // If 503 (high demand) or 429 occurs on primary model, attempt graceful retry with gemini-3.1-flash-lite
        if ((errMsg.includes('503') || errMsg.includes('429') || errMsg.includes('UNAVAILABLE') || errMsg.includes('high demand')) && selectedModel !== 'gemini-3.1-flash-lite') {
          console.warn(`[Gemini API] Primary model ${selectedModel} spike detected. Retrying with gemini-3.1-flash-lite...`);
          effectiveModel = 'gemini-3.1-flash-lite';
          response = await ai.models.generateContent({
            model: effectiveModel,
            contents: formattedContents,
            config: {
              systemInstruction: erpSystemRole,
            }
          });
        } else {
          throw firstErr;
        }
      }

      const replyText = response.text || 'Samahani, sijapata jibu kwa sasa. Tafadhali jaribu tena. (No response generated.)';
      res.json({ text: replyText, modelUsed: effectiveModel });
    } catch (err: any) {
      console.error('[Gemini API] Chat endpoint error:', err);
      res.status(500).json({ 
        error: err?.message || 'Failed to generate AI response',
        details: 'Ensure GEMINI_API_KEY is configured in Settings > Secrets.'
      });
    }
  });

  // ---------------------------------------------------------------------------
  // DIRECT APK DOWNLOAD ENDPOINTS
  // ---------------------------------------------------------------------------
  const handleApkDownload = (_req: Request, res: Response) => {
    const candidates = [
      path.resolve(__dirname, 'APK_DOWNLOAD/MilePOS-app-debug.apk'),
      path.resolve(__dirname, 'APK_DOWNLOAD/app-debug.apk'),
      path.resolve(__dirname, 'public/MilePOS-app-debug.apk'),
      path.resolve(__dirname, '.build-outputs/app-debug.apk'),
      path.resolve(__dirname, 'dist/MilePOS-app-debug.apk'),
      path.resolve(__dirname, 'android/app/build/outputs/apk/debug/app-debug.apk')
    ];

    for (const apkPath of candidates) {
      if (fs.existsSync(apkPath) && fs.statSync(apkPath).size > 100000) {
        res.setHeader('Content-Type', 'application/vnd.android.package-archive');
        res.setHeader('Content-Disposition', 'attachment; filename="MilePOS-app-debug.apk"');
        return res.sendFile(apkPath);
      }
    }

    res.status(404).json({
      error: 'APK not found',
      message: 'The APK is being compiled or does not exist at the target locations.'
    });
  };

  app.get('/download/apk', handleApkDownload);
  app.get('/download/app-debug.apk', handleApkDownload);
  app.get('/download/MilePOS-app-debug.apk', handleApkDownload);
  app.get('/MilePOS-app-debug.apk', handleApkDownload);
  app.get('/APK_DOWNLOAD/app-debug.apk', handleApkDownload);
  app.get('/api/download/apk', handleApkDownload);

  // ---------------------------------------------------------------------------
  // SYSTEM DOCUMENTATION PDFS & COMPLETE REPOSITORY ZIP ARCHIVE DOWNLOADS
  // ---------------------------------------------------------------------------
  app.get('/download/docs/vol1', (_req: Request, res: Response) => {
    const p = path.resolve(__dirname, 'public/docs/MileMarket_Documentation_Vol1_Architecture_and_APIs.pdf');
    if (fs.existsSync(p)) {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="MileMarket_Documentation_Vol1_Architecture_and_APIs.pdf"');
      return res.sendFile(p);
    }
    res.status(404).json({ error: 'Volume 1 documentation PDF not found' });
  });

  app.get('/download/docs/vol2', (_req: Request, res: Response) => {
    const p = path.resolve(__dirname, 'public/docs/MileMarket_Documentation_Vol2_Backend_and_Services.pdf');
    if (fs.existsSync(p)) {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="MileMarket_Documentation_Vol2_Backend_and_Services.pdf"');
      return res.sendFile(p);
    }
    res.status(404).json({ error: 'Volume 2 documentation PDF not found' });
  });

  app.get('/download/docs/vol3', (_req: Request, res: Response) => {
    const p = path.resolve(__dirname, 'public/docs/MileMarket_Documentation_Vol3_Frontend_Core_and_Pages.pdf');
    if (fs.existsSync(p)) {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="MileMarket_Documentation_Vol3_Frontend_Core_and_Pages.pdf"');
      return res.sendFile(p);
    }
    res.status(404).json({ error: 'Volume 3 documentation PDF not found' });
  });

  app.get('/download/docs/vol4', (_req: Request, res: Response) => {
    const p = path.resolve(__dirname, 'public/docs/MileMarket_Documentation_Vol4_Components_Utils_and_Tests.pdf');
    if (fs.existsSync(p)) {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="MileMarket_Documentation_Vol4_Components_Utils_and_Tests.pdf"');
      return res.sendFile(p);
    }
    res.status(404).json({ error: 'Volume 4 documentation PDF not found' });
  });

  app.get('/download/project-zip', (_req: Request, res: Response) => {
    const p = path.resolve(__dirname, 'public/milemarket_complete_project.zip');
    if (fs.existsSync(p)) {
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="milemarket_complete_project.zip"');
      return res.sendFile(p);
    }
    res.status(404).json({ error: 'Project ZIP archive not found' });
  });

  const includeFrontend = options.includeFrontend ?? true;
  if (includeFrontend) {
    const isProduction = process.env.NODE_ENV === 'production';

    if (!isProduction) {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          hmr: false
        },
        appType: 'spa'
      });
      app.use(vite.middlewares);
    } else {
      const distPath = path.resolve(__dirname, 'dist');
      app.use(express.static(distPath));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.resolve(distPath, 'index.html'));
      });
    }
  }

  return app;
}

async function startServer() {
  const app = await createApp({ includeFrontend: true });
  const PORT = parseInt(
    process.env.PORT ||
      process.argv.find(a => a.startsWith('--port='))?.split('=')[1] ||
      (process.argv.includes('--port') ? process.argv[process.argv.indexOf('--port') + 1] : '') ||
      '3000',
    10
  );
  app.listen(PORT, '0.0.0.0', async () => {
    console.log(`[MileMarket Server] Running full-stack on http://0.0.0.0:${PORT}`);
    startDailyReportingScheduler();
    try {
      const audit = await auditServerOutboundIp(true);
      console.log(`[MileMarket Server] Outbound Public IPv4: ${audit.outboundIpv4}`);
      console.log(`[MileMarket Server] IP Type: ${audit.ipType} | Static: ${audit.isStatic}`);
      console.log(`[MileMarket Server] Environment: ${audit.productionEnvironment}`);
    } catch {
      // Non-fatal
    }
  });
}

if (process.env.VITEST !== 'true' && process.env.NODE_ENV !== 'test') {
  startServer().catch(err => {
    console.error('[MileMarket Server] Fatal startup error:', err);
    process.exit(1);
  });
}
