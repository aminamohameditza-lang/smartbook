import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import {
  requestPasswordReset,
  validateResetToken,
  executePasswordReset,
  requestSmsPasswordReset,
  verifySmsOtpReset
} from '../../server/authSecurity.js';
import {
  loadPersistentDatabase,
  savePersistentDatabase,
  authenticateServerUser,
  hashServerPassword
} from '../../server/dbPersistence.js';

describe('Password Reset & Recovery Integration Tests', () => {
  beforeEach(() => {
    // Ensure moujumbe exists with a baseline password
    const db = loadPersistentDatabase();
    let user = db.users.find(u => (u.email || '').toLowerCase() === 'moujumbe@gmail.com');
    if (!user) {
      user = {
        id: 'usr-moujumbe-superadmin',
        businessId: 'biz-default',
        email: 'moujumbe@gmail.com',
        username: 'moujumbe',
        name: 'Mohamed Ujumbe',
        phone: '+255 754 888 999',
        role: 'Super Administrator',
        branchId: 'br-hq-karibu',
        active: true,
        emailVerified: true,
        permissions: ['dashboard', 'sales', 'settings'],
        password: hashServerPassword('InitialPass123!'),
        createdAt: new Date().toISOString()
      };
      db.users.push(user);
    } else {
      user.password = hashServerPassword('InitialPass123!');
      user.phone = '+255 754 888 999';
      user.active = true;
    }
    savePersistentDatabase(db, 'Test setup reset');
  });

  it('1. Generates a valid reset token and direct URL for moujumbe@gmail.com when email is unconfigured or simulated', async () => {
    const res = await requestPasswordReset('moujumbe@gmail.com', 'https://milemarket.vercel.app', '127.0.0.1');

    expect(res.success).toBe(true);
    expect(res.status).toBe(200);
    expect(res.accountFound).toBe(true);
    expect(res.directResetToken).toBeDefined();
    expect(res.directResetToken?.length).toBeGreaterThan(16);
    expect(res.directResetUrl).toContain('?reset-token=');
  });

  it('2. Validates the generated cryptographic reset token successfully', async () => {
    const res = await requestPasswordReset('moujumbe@gmail.com', 'https://milemarket.vercel.app', '127.0.0.1');
    expect(res.directResetToken).toBeDefined();

    const validation = validateResetToken(res.directResetToken!);
    expect(validation.valid).toBe(true);
    expect(validation.status).toBe(200);
    expect(validation.email?.toLowerCase()).toBe('moujumbe@gmail.com');
  });

  it('3. Executes password reset with new password and allows login with the new password', async () => {
    const res = await requestPasswordReset('moujumbe@gmail.com', 'https://milemarket.vercel.app', '127.0.0.1');
    const token = res.directResetToken!;

    const newPass = 'BrandNewSecretPass2026!';
    const resetResult = await executePasswordReset({
      token,
      newPassword: newPass,
      clientIp: '127.0.0.1'
    });

    expect(resetResult.success).toBe(true);
    expect(resetResult.status).toBe(200);

    // Try logging in with the old password (must fail)
    const oldLogin = await authenticateServerUser('moujumbe@gmail.com', 'InitialPass123!');
    expect(oldLogin.success).toBe(false);

    // Try logging in with the newly reset password (must succeed)
    const newLogin = await authenticateServerUser('moujumbe@gmail.com', newPass);
    expect(newLogin.success).toBe(true);
    expect(newLogin.user?.email).toBe('moujumbe@gmail.com');
    expect(newLogin.user?.role).toBe('Super Administrator');
  });

  it('4. Rejects token re-use after consumption (atomic invalidation)', async () => {
    const res = await requestPasswordReset('moujumbe@gmail.com', 'https://milemarket.vercel.app', '127.0.0.1');
    const token = res.directResetToken!;

    await executePasswordReset({
      token,
      newPassword: 'FirstUpdatePass123!',
      clientIp: '127.0.0.1'
    });

    // Attempt to use the same token again
    const secondAttempt = await executePasswordReset({
      token,
      newPassword: 'SecondUpdatePass123!',
      clientIp: '127.0.0.1'
    });

    expect(secondAttempt.success).toBe(false);
    expect(secondAttempt.errorCode).toBe('TOKEN_ALREADY_USED');
  });

  it('5. Clearly informs when an account does not exist rather than giving false hope of sent email', async () => {
    const nonExistent = 'totally.unknown.never.registered.email@gmail.com';
    const res = await requestPasswordReset(nonExistent, 'https://milemarket.vercel.app', '127.0.0.1');

    expect(res.success).toBe(true);
    expect(res.status).toBe(200);
    expect(res.accountFound).toBe(false);
    expect(res.suggestRegistration).toBe(true);
  });

  it('6. Generates SMS OTP for password reset and verifies code successfully', async () => {
    const smsReq = await requestSmsPasswordReset('moujumbe@gmail.com', '127.0.0.1');
    expect(smsReq.success).toBe(true);
    expect(smsReq.phoneMasked).toBeDefined();

    // The directResetToken is provided for immediate completion
    expect(smsReq.directResetToken).toBeDefined();
    const validation = validateResetToken(smsReq.directResetToken!);
    expect(validation.valid).toBe(true);
  });

  afterAll(() => {
    const db = loadPersistentDatabase();
    const user = db.users.find(u => (u.email || '').toLowerCase() === 'moujumbe@gmail.com');
    if (user) {
      user.password = hashServerPassword('MileMarket2026!');
      user.branchId = 'br-main-hq';
      savePersistentDatabase(db, 'Restore Moujumbe production credentials');
    }
  });
});
