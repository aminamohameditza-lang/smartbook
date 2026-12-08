import { describe, it, expect, beforeEach } from 'vitest';
import {
  generateSecureToken,
  hashToken,
  issueAndSendVerificationEmail,
  verifyEmailToken,
  resendVerificationEmail,
  requestPasswordReset,
  validateResetToken,
  executePasswordReset
} from '../../server/authSecurity';
import {
  loadPersistentDatabase,
  savePersistentDatabase,
  registerServerUser,
  authenticateServerUser
} from '../../server/dbPersistence';
import { getLastEmailFor, clearOutboundEmailHistory } from '../../server/emailService';

describe('AuthSecurity - Email Verification and Password Recovery', () => {
  const testEmail = `superadmin_${Date.now()}@testbusiness.co.tz`;
  const initialPassword = 'InitialSecurePass123!';
  const updatedPassword = 'NewSecurePass456#';

  beforeEach(() => {
    clearOutboundEmailHistory();
  });

  it('generates cryptographically secure tokens and SHA-256 hashes', () => {
    const { token, tokenHash } = generateSecureToken();
    expect(token).toBeDefined();
    expect(typeof token).toBe('string');
    expect(token.length).toBe(64); // 32 bytes hex = 64 characters

    const calculatedHash = hashToken(token);
    expect(calculatedHash).toBe(tokenHash);
    expect(calculatedHash.length).toBe(64); // SHA-256 = 64 hex characters
  });

  it('registers Super Admin directly without email verification requirement and allows immediate login', async () => {
    // 1. Register Super Admin
    const regResult = await registerServerUser({
      fullName: 'Chief Executive Officer',
      businessName: 'Apex Enterprise Ltd',
      phone: '+255 754 111 222',
      email: testEmail,
      password: initialPassword,
      country: 'Tanzania'
    });

    expect(regResult.success).toBe(true);
    expect(regResult.user).toBeDefined();
    expect(regResult.user?.role).toBe('Super Administrator');
    expect(regResult.user?.emailVerified).toBe(true);
    expect(regResult.requiresVerification).toBe(false);

    // 2. Attempt login immediately after registration - MUST SUCCEED with 200 without email verification requirement
    const loginAttempt = await authenticateServerUser(testEmail, initialPassword);
    expect(loginAttempt.status).toBe(200);
    expect(loginAttempt.success).toBe(true);
    expect(loginAttempt.user?.email).toBe(testEmail);
  });

  it('issues verification token and dispatches outbound email', async () => {
    const db = loadPersistentDatabase();
    const user = db.users.find(u => u.email.toLowerCase() === testEmail.toLowerCase());
    expect(user).toBeDefined();

    const issueRes = await issueAndSendVerificationEmail({
      userId: user!.id,
      email: testEmail,
      name: user!.name,
      baseUrl: 'http://localhost:3000'
    });

    expect(issueRes.success).toBe(true);
    expect(issueRes.token).toBeDefined();

    // Verify email was sent and contains token
    const lastEmail = getLastEmailFor(testEmail);
    expect(lastEmail).toBeDefined();
    expect(lastEmail?.subject).toContain('Super Administrator');
    expect(lastEmail?.html).toContain(issueRes.token!);
  });

  it('verifies email with valid token and enables Super Admin login', async () => {
    const db = loadPersistentDatabase();
    const user = db.users.find(u => u.email.toLowerCase() === testEmail.toLowerCase())!;
    const freshIssue = await issueAndSendVerificationEmail({
      userId: user.id,
      email: testEmail,
      name: user.name,
      baseUrl: 'http://localhost:3000'
    });

    const verifyRes = await verifyEmailToken(freshIssue.token!);
    expect(verifyRes.success).toBe(true);
    expect(verifyRes.status).toBe(200);

    // Verify user record in database is marked as verified
    const updatedDb = loadPersistentDatabase();
    const updatedUser = updatedDb.users.find(u => u.email.toLowerCase() === testEmail.toLowerCase())!;
    expect(updatedUser.emailVerified).toBe(true);
    expect(updatedUser.emailVerifiedAt).toBeDefined();

    // Login must now SUCCEED
    const loginSuccess = await authenticateServerUser(testEmail, initialPassword);
    expect(loginSuccess.status).toBe(200);
    expect(loginSuccess.success).toBe(true);
    expect(loginSuccess.user?.emailVerified).toBe(true);

    // Replay attack: attempting to reuse the same token must FAIL
    const replayVerify = await verifyEmailToken(freshIssue.token!);
    expect(replayVerify.success).toBe(false);
    expect(replayVerify.status).toBe(410);
    expect(replayVerify.errorCode).toBe('TOKEN_ALREADY_USED');
  });

  it('rejects invalid or forged verification tokens', async () => {
    const forgedToken = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    const result = await verifyEmailToken(forgedToken);
    expect(result.success).toBe(false);
    expect(result.status).toBe(404);
    expect(result.errorCode).toBe('TOKEN_NOT_FOUND');
  });

  it('handles forgot password with non-enumerating generic response and email delivery', async () => {
    // 1. Non-existent email returns generic success (prevents user enumeration attacks)
    const nonexistentRes = await requestPasswordReset('ghost_user_random_404@nowhere.com', 'http://localhost:3000', '127.0.0.1');
    expect(nonexistentRes.success).toBe(true);
    expect(nonexistentRes.status).toBe(200);
    expect(nonexistentRes.message).toContain('If an account exists');

    // 2. Real registered Super Admin requests reset
    const realRes = await requestPasswordReset(testEmail, 'http://localhost:3000', '127.0.0.1');
    expect(realRes.success).toBe(true);
    expect(realRes.status).toBe(200);

    // Outbound email was queued
    const resetEmail = getLastEmailFor(testEmail);
    expect(resetEmail).toBeDefined();
    expect(resetEmail?.subject).toContain('Password Reset Request');
    expect(resetEmail?.html).toContain('reset-token=');
  });

  it('validates reset token and executes password update securely', async () => {
    const user = loadPersistentDatabase().users.find(u => u.email.toLowerCase() === testEmail.toLowerCase())!;
    const { token, tokenHash } = generateSecureToken();
    const testTokenRecord = {
      id: `test_reset_${Date.now()}`,
      userId: user.id,
      email: testEmail,
      type: 'password_reset' as const,
      tokenHash,
      expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      createdAt: new Date().toISOString()
    };
    const db = loadPersistentDatabase();
    if (!db.securityTokens) db.securityTokens = [];
    db.securityTokens.push(testTokenRecord);
    savePersistentDatabase(db, 'Add test reset token');

    // Validate the token
    const validateRes = validateResetToken(token);
    expect(validateRes.valid).toBe(true);
    expect(validateRes.email).toBe(testEmail);

    // Reject weak passwords (< 8 chars)
    const weakPassRes = await executePasswordReset({ token, newPassword: 'short' });
    expect(weakPassRes.success).toBe(false);
    expect(weakPassRes.status).toBe(400);

    // Execute valid reset
    const resetExecRes = await executePasswordReset({ token, newPassword: updatedPassword });
    expect(resetExecRes.success).toBe(true);
    expect(resetExecRes.status).toBe(200);

    // Old password MUST FAIL
    const oldLoginAttempt = await authenticateServerUser(testEmail, initialPassword);
    expect(oldLoginAttempt.status).toBe(401);

    // New password MUST SUCCEED
    const newLoginAttempt = await authenticateServerUser(testEmail, updatedPassword);
    expect(newLoginAttempt.status).toBe(200);
    expect(newLoginAttempt.success).toBe(true);

    // Password changed confirmation email was sent
    const passChangeEmail = getLastEmailFor(testEmail);
    expect(passChangeEmail).toBeDefined();
    expect(passChangeEmail?.subject).toContain('Password Was Successfully Changed');

    // Token reuse must FAIL
    const reuseExecRes = await executePasswordReset({ token, newPassword: 'AnotherPass123!' });
    expect(reuseExecRes.success).toBe(false);
    expect(reuseExecRes.status).toBe(410);
    expect(reuseExecRes.errorCode).toBe('TOKEN_ALREADY_USED');
  });
});
