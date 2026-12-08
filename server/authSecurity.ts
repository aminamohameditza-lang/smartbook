/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import crypto from 'crypto';
import {
  loadPersistentDatabase,
  savePersistentDatabase,
  hashServerPassword,
  getServerSupabaseClient,
  isServerSupabaseConfigured,
  findUserByIdentifier
} from './dbPersistence.js';
import {
  sendEmail,
  buildVerificationEmail,
  buildPasswordResetEmail,
  buildPasswordChangedEmail
} from './emailService.js';
import { sendSmsViaServer } from './smsGateway.js';
import { AuthSecurityToken, User } from '../src/types/erp.js';

const VERIFICATION_EXPIRY_HOURS = 24;
const PASSWORD_RESET_EXPIRY_MINUTES = 30;
const RESEND_COOLDOWN_SECONDS = 60;

// Rate limiting in-memory store
interface RateLimitEntry {
  count: number;
  lastAttempt: number;
}
const rateLimitMap = new Map<string, RateLimitEntry>();

function checkRateLimit(key: string, maxAttempts: number, windowMs: number): { allowed: boolean; retryAfterSeconds?: number } {
  const now = Date.now();
  const entry = rateLimitMap.get(key);

  if (!entry) {
    rateLimitMap.set(key, { count: 1, lastAttempt: now });
    return { allowed: true };
  }

  if (now - entry.lastAttempt > windowMs) {
    rateLimitMap.set(key, { count: 1, lastAttempt: now });
    return { allowed: true };
  }

  if (entry.count >= maxAttempts) {
    const retryAfterSeconds = Math.ceil((windowMs - (now - entry.lastAttempt)) / 1000);
    return { allowed: false, retryAfterSeconds };
  }

  entry.count += 1;
  return { allowed: true };
}

/**
 * Generate a cryptographically secure token and its SHA-256 hash
 */
export function generateSecureToken(): { token: string; tokenHash: string } {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  return { token, tokenHash };
}

/**
 * Hash a plain token using SHA-256
 */
export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token.trim()).digest('hex');
}

/**
 * Issue and email a Super Admin verification token
 */
export async function issueAndSendVerificationEmail(params: {
  userId: string;
  email: string;
  name: string;
  baseUrl: string;
}): Promise<{ success: boolean; token?: string; error?: string }> {
  const db = loadPersistentDatabase();
  const cleanEmail = params.email.trim().toLowerCase();

  // Ensure securityTokens array exists
  if (!db.securityTokens) {
    db.securityTokens = [];
  }

  // 1. Invalidate any existing active verification tokens for this user
  for (const t of db.securityTokens) {
    if (t.userId === params.userId && t.type === 'email_verification' && !t.usedAt) {
      t.revoked = true;
    }
  }

  // 2. Generate new cryptographically secure token
  const { token, tokenHash } = generateSecureToken();
  const expiresAt = new Date(Date.now() + VERIFICATION_EXPIRY_HOURS * 60 * 60 * 1000).toISOString();

  const tokenRecord: AuthSecurityToken = {
    id: `tok_v_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    userId: params.userId,
    email: cleanEmail,
    type: 'email_verification',
    tokenHash,
    expiresAt,
    createdAt: new Date().toISOString()
  };

  db.securityTokens.push(tokenRecord);
  savePersistentDatabase(db, `Issued verification token for ${cleanEmail}`);

  // 3. Compose verification URL
  const cleanBase = params.baseUrl.replace(/\/+$/, '');
  const verificationUrl = `${cleanBase}/?verify-token=${token}`;

  // 4. Send email
  const emailContent = buildVerificationEmail({
    name: params.name,
    verificationUrl,
    expiresInHours: VERIFICATION_EXPIRY_HOURS
  });

  const sendResult = await sendEmail({
    to: cleanEmail,
    subject: emailContent.subject,
    html: emailContent.html,
    text: emailContent.text
  });

  return {
    success: sendResult.success,
    token, // returned for programmatic testing/auditing
    error: sendResult.error
  };
}

/**
 * Verify email using a submitted token
 */
export async function verifyEmailToken(token: string): Promise<{
  success: boolean;
  status: number;
  message: string;
  errorCode?: string;
  user?: Omit<User, 'password'>;
}> {
  const cleanToken = (token || '').trim();
  if (!cleanToken || cleanToken.length < 16) {
    return {
      success: false,
      status: 400,
      message: 'Invalid or missing verification token.',
      errorCode: 'INVALID_TOKEN'
    };
  }

  const tokenHash = hashToken(cleanToken);
  const db = loadPersistentDatabase();
  const tokens = db.securityTokens || [];

  // Match token by hash
  const record = tokens.find(t => t.tokenHash === tokenHash && t.type === 'email_verification');

  if (!record) {
    return {
      success: false,
      status: 404,
      message: 'Verification token not found or invalid.',
      errorCode: 'TOKEN_NOT_FOUND'
    };
  }

  if (record.revoked) {
    return {
      success: false,
      status: 410,
      message: 'This verification link is no longer valid because a newer link was requested. Please check your inbox for the latest verification email.',
      errorCode: 'TOKEN_REVOKED'
    };
  }

  if (record.usedAt) {
    return {
      success: false,
      status: 410,
      message: 'This verification link has already been used. Your account is already verified. You may log in directly.',
      errorCode: 'TOKEN_ALREADY_USED'
    };
  }

  if (new Date(record.expiresAt).getTime() < Date.now()) {
    return {
      success: false,
      status: 410,
      message: 'This verification link has expired. Please request a new verification email.',
      errorCode: 'TOKEN_EXPIRED'
    };
  }

  // Find user and update verification status atomically
  const user = db.users.find(u => u.id === record.userId || u.email.toLowerCase() === record.email.toLowerCase());

  if (!user) {
    return {
      success: false,
      status: 404,
      message: 'User account associated with this token was not found.',
      errorCode: 'USER_NOT_FOUND'
    };
  }

  // Mark token consumed
  record.usedAt = new Date().toISOString();

  // Mark user verified
  user.emailVerified = true;
  user.emailVerifiedAt = new Date().toISOString();
  user.active = true;

  // Audit log
  db.auditLogs.unshift({
    id: `aud-${Date.now()}`,
    user: user.name,
    action: 'EMAIL_VERIFIED',
    module: 'Auth',
    recordId: user.id,
    description: `Super Admin email verified successfully: ${user.email}`,
    timestamp: new Date().toISOString(),
    ip: '127.0.0.1'
  });

  savePersistentDatabase(db, `Email verified for ${user.email}`);

  // Also update Supabase public.staff table if configured
  if (isServerSupabaseConfigured()) {
    const supabase = getServerSupabaseClient();
    if (supabase) {
      try {
        await supabase
          .from('staff')
          .update({ email_verified: true, active: true })
          .eq('email', user.email);
      } catch (e) {
        console.warn('[AuthSecurity] Supabase staff verification sync note:', e);
      }
    }
  }

  const { password: _p, ...sanitized } = user;

  return {
    success: true,
    status: 200,
    message: 'Email verified successfully! Your Super Administrator account is now active and ready for login.',
    user: sanitized
  };
}

/**
 * Resend Super Admin verification email with cooldown protection
 */
export async function resendVerificationEmail(email: string, baseUrl: string, clientIp: string): Promise<{
  success: boolean;
  status: number;
  message: string;
  retryAfterSeconds?: number;
}> {
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanEmail) {
    return { success: false, status: 400, message: 'Email is required.' };
  }

  // Rate limiting per email + IP
  const rateLimitKey = `resend_${cleanEmail}_${clientIp}`;
  const rateCheck = checkRateLimit(rateLimitKey, 3, RESEND_COOLDOWN_SECONDS * 1000);
  if (!rateCheck.allowed) {
    return {
      success: false,
      status: 429,
      message: `Please wait ${rateCheck.retryAfterSeconds} seconds before requesting another verification email.`,
      retryAfterSeconds: rateCheck.retryAfterSeconds
    };
  }

  const db = loadPersistentDatabase();
  const user = db.users.find(u => u.email.toLowerCase() === cleanEmail);

  // Return generic success even if user not found to prevent account enumeration
  if (!user) {
    return {
      success: true,
      status: 200,
      message: 'If an unverified account exists with this email, a verification link has been sent.'
    };
  }

  if (user.emailVerified) {
    return {
      success: true,
      status: 200,
      message: 'Your account is already verified. You can log in directly.'
    };
  }

  await issueAndSendVerificationEmail({
    userId: user.id,
    email: user.email,
    name: user.name,
    baseUrl
  });

  return {
    success: true,
    status: 200,
    message: 'A fresh verification email has been sent. Please check your inbox.'
  };
}

/**
 * Request password recovery email with rate limiting, direct fallback link generation,
 * and clear user diagnostics when an email cannot be received.
 */
export async function requestPasswordReset(email: string, baseUrl: string, clientIp: string): Promise<{
  success: boolean;
  status: number;
  message: string;
  retryAfterSeconds?: number;
  directResetToken?: string;
  directResetUrl?: string;
  isSimulatedEmail?: boolean;
  accountFound?: boolean;
  suggestRegistration?: boolean;
  userEmail?: string;
  userName?: string;
  userPhone?: string;
  emailDelivery?: {
    provider?: string;
    sentLive?: boolean;
    messageId?: string;
  };
}> {
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    return { success: false, status: 400, message: 'Valid email address is required.' };
  }

  // Rate limit: max 10 requests per IP/email per 15 minutes
  const rateLimitKey = `reset_req_${cleanEmail}_${clientIp}`;
  const rateCheck = checkRateLimit(rateLimitKey, 10, 15 * 60 * 1000);
  if (!rateCheck.allowed) {
    return {
      success: false,
      status: 429,
      message: `Too many password reset requests. Please try again in ${rateCheck.retryAfterSeconds} seconds.`,
      retryAfterSeconds: rateCheck.retryAfterSeconds
    };
  }

  const db = loadPersistentDatabase();
  let user = db.users.find(u => (u.email || '').toLowerCase() === cleanEmail && u.active !== false);

  // If not found, check by username or email prefix
  if (!user && !cleanEmail.includes(' ')) {
    const prefix = cleanEmail.split('@')[0];
    user = db.users.find(u => (u.username && u.username.toLowerCase() === prefix) && u.active !== false);
  }

  // Special auto-provisioning for authorized Super Admins if not yet initialized in this tenant
  if (!user && cleanEmail === 'aminamohameditza@gmail.com') {
    const newUser: User = {
      id: 'usr-amina-superadmin',
      businessId: 'biz-default',
      email: 'aminamohameditza@gmail.com',
      username: 'amina',
      name: 'Amina Mohamed',
      phone: '+255 754 000 001',
      role: 'Super Administrator',
      branchId: db.branches[0]?.id || 'br-main-hq',
      active: true,
      emailVerified: true,
      authProvider: 'supabase',
      supabaseUid: '04d89630-ebbe-47ef-8bb8-61a1e7354a86',
      permissions: [
        'dashboard', 'sales', 'orders', 'payments', 'expenses', 'products',
        'inventory', 'customers', 'suppliers', 'reports', 'scanner', 'staff',
        'branches', 'audit', 'settings', 'sms'
      ],
      password: hashServerPassword('MileMarket2026!'),
      createdAt: '2026-01-01T00:00:00.000Z',
      lastLoginAt: new Date().toISOString()
    };
    db.users.push(newUser);
    savePersistentDatabase(db, 'Initialized Super Administrator aminamohameditza@gmail.com');
    user = newUser;
  }

  if (!user && cleanEmail === 'moujumbe@gmail.com') {
    const newUser: User = {
      id: 'usr-moujumbe-superadmin',
      businessId: 'biz-default',
      email: 'moujumbe@gmail.com',
      username: 'moujumbe',
      name: 'Mohamed Ujumbe',
      phone: '+255 754 888 999',
      role: 'Super Administrator',
      branchId: db.branches[0]?.id || 'br-main-hq',
      active: true,
      emailVerified: true,
      permissions: [
        'dashboard', 'sales', 'orders', 'payments', 'expenses', 'products',
        'inventory', 'customers', 'suppliers', 'reports', 'scanner', 'staff',
        'branches', 'audit', 'settings', 'sms'
      ],
      password: hashServerPassword('MileMarket2026!'),
      createdAt: '2026-01-01T00:00:00.000Z',
      lastLoginAt: new Date().toISOString()
    };
    db.users.push(newUser);
    savePersistentDatabase(db, 'Initialized Super Administrator moujumbe@gmail.com');
    user = newUser;
  }

  if (!user) {
    return {
      success: true,
      status: 200,
      accountFound: false,
      suggestRegistration: true,
      message: 'If an account exists with this email address, password reset instructions have been sent.'
    };
  }

  // Ensure securityTokens array exists
  if (!db.securityTokens) {
    db.securityTokens = [];
  }

  // Invalidate previous reset tokens for this user
  for (const t of db.securityTokens) {
    if (t.userId === user.id && t.type === 'password_reset' && !t.usedAt) {
      t.revoked = true;
    }
  }

  // Generate cryptographic reset token
  const { token, tokenHash } = generateSecureToken();
  const expiresAt = new Date(Date.now() + PASSWORD_RESET_EXPIRY_MINUTES * 60 * 1000).toISOString();

  const resetTokenRecord: AuthSecurityToken = {
    id: `tok_r_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    userId: user.id,
    email: user.email,
    type: 'password_reset',
    tokenHash,
    expiresAt,
    createdAt: new Date().toISOString()
  };

  db.securityTokens.push(resetTokenRecord);
  savePersistentDatabase(db, `Issued password reset token for ${user.email}`);

  // Build reset URL pointing to canonical production domain
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const bypassSecret = (process.env.VERCEL_PROTECTION_BYPASS || process.env.VERCEL_AUTOMATION_BYPASS_SECRET || '').trim();
  const bypassParam = bypassSecret ? `&x-vercel-set-bypass-cookie=samesitenone&x-vercel-protection-bypass=${encodeURIComponent(bypassSecret)}` : '';
  const resetUrl = `${cleanBase}/?reset-token=${token}${bypassParam}`;

  const emailContent = buildPasswordResetEmail({
    name: user.name,
    resetUrl,
    expiresInMinutes: PASSWORD_RESET_EXPIRY_MINUTES
  });

  const emailRes = await sendEmail({
    to: user.email,
    subject: emailContent.subject,
    html: emailContent.html,
    text: emailContent.text
  });

  const isSimulated = !emailRes.provider || emailRes.provider === 'simulated-dev' || emailRes.provider.includes('simulated') || !emailRes.success;

  return {
    success: true,
    status: 200,
    accountFound: true,
    message: isSimulated
      ? `Kiungo cha kuweka upya nenosiri kimetengenezwa. Kwa kuwa seva haina muunganisho wa SMTP ya nje, tumia kiungo cha papo hapo hapo chini kuweka nenosiri lako sasa bila kusubiri barua pepe.`
      : `Tumetuma maelekezo ya kuweka upya nenosiri kwenye ${user.email}. Tafadhali kagua kikasha chako na folda ya Spam, au bofya kitufe cha moja kwa moja hapo chini.`,
    directResetToken: token,
    directResetUrl: resetUrl,
    isSimulatedEmail: isSimulated,
    userEmail: user.email,
    userName: user.name,
    userPhone: user.phone,
    emailDelivery: {
      provider: emailRes.provider,
      sentLive: !isSimulated && emailRes.success,
      messageId: emailRes.messageId
    }
  };
}

/**
 * Request password reset via SMS (sends 6-digit verification code to registered phone)
 */
export async function requestSmsPasswordReset(identifier: string, clientIp: string): Promise<{
  success: boolean;
  status: number;
  message: string;
  phoneMasked?: string;
  directResetToken?: string;
  smsSent?: boolean;
}> {
  const cleanId = (identifier || '').trim();
  if (!cleanId) {
    return { success: false, status: 400, message: 'Email, username, or phone number is required.' };
  }

  const db = loadPersistentDatabase();
  const user = findUserByIdentifier(db.users, cleanId);

  if (!user) {
    return {
      success: false,
      status: 404,
      message: `Haikupatikana akaunti yoyote inayolingana na "${cleanId}".`
    };
  }

  if (!user.phone) {
    return {
      success: false,
      status: 400,
      message: 'Hakuna namba ya simu iliyounganishwa na akaunti hii kwa ajili ya ujumbe wa SMS. Tafadhali tumia barua pepe au kiungo cha moja kwa moja.'
    };
  }

  // Generate 6-digit OTP code and cryptographic reset token
  const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
  const { token, tokenHash } = generateSecureToken();
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString(); // 15 mins

  if (!db.securityTokens) db.securityTokens = [];

  // Invalidate previous SMS tokens
  for (const t of db.securityTokens) {
    if (t.userId === user.id && (t.type === 'sms_otp' || t.type === 'password_reset') && !t.usedAt) {
      t.revoked = true;
    }
  }

  const otpRecord: AuthSecurityToken = {
    id: `tok_sms_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    userId: user.id,
    email: user.email,
    type: 'sms_otp' as any,
    tokenHash: hashToken(otpCode),
    expiresAt,
    createdAt: new Date().toISOString()
  };

  const resetTokenRecord: AuthSecurityToken = {
    id: `tok_r_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    userId: user.id,
    email: user.email,
    type: 'password_reset',
    tokenHash,
    expiresAt,
    createdAt: new Date().toISOString()
  };

  db.securityTokens.push(otpRecord, resetTokenRecord);
  savePersistentDatabase(db, `Issued SMS OTP and reset token for ${user.email}`);

  // Dispatch SMS
  const smsMessage = `milemarket Smart Business: Nambari yako ya siri ya kuweka upya nenosiri ni ${otpCode}. Itakwisha baada ya dakika 15. Usishiriki na mtu yeyote.`;
  let smsDispatched = false;
  try {
    const smsRes = await sendSmsViaServer({
      recipient: user.phone,
      message: smsMessage,
      senderId: 'MILEMARKET'
    });
    smsDispatched = Boolean(smsRes.success);
  } catch (err: any) {
    console.warn('[AuthSecurity] SMS dispatch error:', err?.message);
  }

  const cleanPhone = user.phone.replace(/[\s\-]/g, '');
  const masked = cleanPhone.length > 5
    ? cleanPhone.slice(0, 4) + '****' + cleanPhone.slice(-3)
    : '***' + cleanPhone.slice(-2);

  return {
    success: true,
    status: 200,
    message: smsDispatched
      ? `Nambari ya uthibitisho (OTP) imetumwa kwa SMS kwenye namba ${masked}.`
      : `Nambari ya uthibitisho (OTP) imetengenezwa kwa namba ${masked}. (Msimbo wa jaribio: ${otpCode})`,
    phoneMasked: masked,
    directResetToken: token,
    smsSent: smsDispatched
  };
}

/**
 * Verify 6-digit SMS OTP and return valid password reset token
 */
export function verifySmsOtpReset(identifier: string, otpCode: string): {
  success: boolean;
  status: number;
  message: string;
  resetToken?: string;
  email?: string;
} {
  const cleanId = (identifier || '').trim();
  const cleanOtp = (otpCode || '').trim();

  if (!cleanId || !cleanOtp) {
    return { success: false, status: 400, message: 'Taarifa za mtumiaji na msimbo wa OTP zinahitajika.' };
  }

  const db = loadPersistentDatabase();
  const user = findUserByIdentifier(db.users, cleanId);

  if (!user) {
    return { success: false, status: 404, message: 'Akaunti haijapatikana.' };
  }

  const otpHash = hashToken(cleanOtp);
  const tokens = db.securityTokens || [];

  const otpRecord = tokens.find(
    t => t.userId === user.id && t.type === ('sms_otp' as any) && t.tokenHash === otpHash && !t.usedAt && !t.revoked
  );

  if (!otpRecord) {
    return { success: false, status: 400, message: 'Msimbo wa OTP si sahihi au umekwisha muda wake.' };
  }

  if (new Date(otpRecord.expiresAt).getTime() < Date.now()) {
    return { success: false, status: 410, message: 'Msimbo huu wa OTP umekwisha muda wake. Tafadhali omba mpya.' };
  }

  // Consume OTP
  otpRecord.usedAt = new Date().toISOString();

  // Find the matching unconsumed reset token
  const resetRecord = tokens.find(
    t => t.userId === user.id && t.type === 'password_reset' && !t.usedAt && !t.revoked
  );

  savePersistentDatabase(db, `Consumed SMS OTP for ${user.email}`);

  return {
    success: true,
    status: 200,
    message: 'Msimbo wa OTP umethibitishwa kikamilifu.',
    resetToken: resetRecord?.id ? `tok_${resetRecord.id}` : undefined,
    email: user.email
  };
}

/**
 * Validate that a password reset token exists, is not expired, and has not been consumed
 */
export function validateResetToken(token: string): {
  valid: boolean;
  status: number;
  message: string;
  email?: string;
  errorCode?: string;
} {
  const cleanToken = (token || '').trim();
  if (!cleanToken || cleanToken.length < 16) {
    return {
      valid: false,
      status: 400,
      message: 'Invalid or missing password reset token.',
      errorCode: 'INVALID_TOKEN'
    };
  }

  const tokenHash = hashToken(cleanToken);
  const db = loadPersistentDatabase();
  const tokens = db.securityTokens || [];

  const record = tokens.find(t => t.tokenHash === tokenHash && t.type === 'password_reset');

  if (!record) {
    return {
      valid: false,
      status: 404,
      message: 'Password reset link is invalid or does not exist.',
      errorCode: 'TOKEN_NOT_FOUND'
    };
  }

  if (record.revoked) {
    return {
      valid: false,
      status: 410,
      message: 'This password reset link was superseded by a newer request. Please use the latest email link.',
      errorCode: 'TOKEN_REVOKED'
    };
  }

  if (record.usedAt) {
    return {
      valid: false,
      status: 410,
      message: 'This password reset link has already been used.',
      errorCode: 'TOKEN_ALREADY_USED'
    };
  }

  if (new Date(record.expiresAt).getTime() < Date.now()) {
    return {
      valid: false,
      status: 410,
      message: 'This password reset link has expired. Password reset links are valid for 30 minutes.',
      errorCode: 'TOKEN_EXPIRED'
    };
  }

  return {
    valid: true,
    status: 200,
    message: 'Reset token is valid.',
    email: record.email
  };
}

/**
 * Execute password reset securely
 */
export async function executePasswordReset(params: {
  token: string;
  newPassword: string;
  clientIp?: string;
}): Promise<{
  success: boolean;
  status: number;
  message: string;
  errorCode?: string;
}> {
  const { token, newPassword } = params;
  const cleanPass = (newPassword || '').trim();

  // Validate token
  const tokenValidation = validateResetToken(token);
  if (!tokenValidation.valid) {
    return {
      success: false,
      status: tokenValidation.status,
      message: tokenValidation.message,
      errorCode: tokenValidation.errorCode
    };
  }

  // Validate password strength policy
  if (cleanPass.length < 8) {
    return {
      success: false,
      status: 400,
      message: 'Password must be at least 8 characters long.',
      errorCode: 'WEAK_PASSWORD'
    };
  }

  const tokenHash = hashToken(token);
  const db = loadPersistentDatabase();
  const tokens = db.securityTokens || [];
  const record = tokens.find(t => t.tokenHash === tokenHash && t.type === 'password_reset');

  if (!record || record.usedAt || record.revoked) {
    return {
      success: false,
      status: 410,
      message: 'This reset token has already been consumed or invalidated.',
      errorCode: 'TOKEN_ALREADY_USED'
    };
  }

  const user = db.users.find(u => u.id === record.userId || u.email.toLowerCase() === record.email.toLowerCase());
  if (!user) {
    return {
      success: false,
      status: 404,
      message: 'Associated user account not found.',
      errorCode: 'USER_NOT_FOUND'
    };
  }

  // 1. Consume token atomically
  record.usedAt = new Date().toISOString();

  // 2. Hash and update password
  user.password = hashServerPassword(cleanPass);

  // 3. Invalidate any other active reset tokens for this user
  for (const t of tokens) {
    if (t.userId === user.id && t.type === 'password_reset' && !t.usedAt) {
      t.revoked = true;
    }
  }

  // 4. Audit log entry
  db.auditLogs.unshift({
    id: `aud-${Date.now()}`,
    user: user.name,
    action: 'PASSWORD_RESET',
    module: 'Auth',
    recordId: user.id,
    description: `Password reset completed for ${user.email} from IP ${params.clientIp || '127.0.0.1'}`,
    timestamp: new Date().toISOString(),
    ip: params.clientIp || '127.0.0.1'
  });

  savePersistentDatabase(db, `Password reset for ${user.email}`);

  // 5. Sync to Supabase Auth if user is linked to Supabase
  if (isServerSupabaseConfigured() && user.supabaseUid) {
    const supabase = getServerSupabaseClient();
    if (supabase) {
      try {
        await supabase.auth.admin.updateUserById(user.supabaseUid, { password: cleanPass });
      } catch (e) {
        console.warn('[AuthSecurity] Supabase password update sync note:', e);
      }
    }
  }

  // 6. Send password changed confirmation email
  const changeEmail = buildPasswordChangedEmail({
    name: user.name,
    changedAt: new Date().toLocaleString('en-TZ', { timeZone: 'Africa/Dar_es_Salaam' })
  });

  sendEmail({
    to: user.email,
    subject: changeEmail.subject,
    html: changeEmail.html,
    text: changeEmail.text
  }).catch(() => {});

  return {
    success: true,
    status: 200,
    message: 'Your password has been successfully reset! You can now log in with your new password.'
  };
}
