import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'fs';
import {
  authenticateServerUser,
  registerServerUser,
  loadPersistentDatabase,
  savePersistentDatabase,
  getServerSupabaseClient,
  hashServerPassword,
  getDbFilePath
} from '../../server/dbPersistence.js';
import * as dbPersistence from '../../server/dbPersistence.js';

const DB_FILE_PATH = getDbFilePath();

describe('Supabase Production Authentication Upgrade — Zero Email Verification Roadblocks', () => {
  let dbBackup: string | null = null;

  beforeEach(() => {
    if (fs.existsSync(DB_FILE_PATH)) {
      dbBackup = fs.readFileSync(DB_FILE_PATH, 'utf-8');
    }
  });

  afterEach(() => {
    if (dbBackup) {
      fs.writeFileSync(DB_FILE_PATH, dbBackup, 'utf-8');
    }
    vi.restoreAllMocks();
  });

  it('1. New user registers and immediately gets direct access without mandatory email confirmation', () => {
    const testRegEmail = `prod_owner_${Date.now()}@mybusiness.co.tz`;
    const regResult = registerServerUser({
      fullName: 'Amina Test Owner',
      businessName: 'Amina Enterprise Ltd',
      email: testRegEmail,
      phone: '0712345678',
      password: 'StrongPassword123!',
      country: 'Tanzania'
    });

    expect(regResult.success).toBe(true);
    expect(regResult.status).toBe(201);
    expect(regResult.requiresVerification).toBe(false);
    expect(regResult.user?.emailVerified).toBe(true);
    expect(regResult.token).toBeDefined();

    // The newly registered user can log in immediately with their email and password
    const loginResult = authenticateServerUser(testRegEmail, 'StrongPassword123!');
    return loginResult.then(res => {
      expect(res.status).toBe(200);
      expect(res.success).toBe(true);
      expect(res.user?.email).toBe(testRegEmail);
      expect(res.token).toBeDefined();
    });
  });

  it('2. Existing verified account logs in successfully with valid credentials', async () => {
    const db = loadPersistentDatabase();
    const verifiedEmail = `verified_user_${Date.now()}@enterprise.co.tz`;
    db.users.push({
      id: `usr-verified-${Date.now()}`,
      businessId: 'biz-default',
      email: verifiedEmail,
      name: 'Verified Admin',
      role: 'Super Administrator',
      password: hashServerPassword('CorrectPass123!'),
      active: true,
      emailVerified: true,
      createdAt: new Date().toISOString()
    });
    savePersistentDatabase(db, 'Add test verified user');

    const res = await authenticateServerUser(verifiedEmail, 'CorrectPass123!');
    expect(res.status).toBe(200);
    expect(res.success).toBe(true);
    expect(res.user?.email).toBe(verifiedEmail);
    expect(res.token).toBeDefined();
  });

  it('3. Existing unverified account (Supabase returns "Email not confirmed") is NOT blocked and logs in with 200 OK', async () => {
    const unverifiedEmail = `unverified_existing_${Date.now()}@store.co.tz`;
    const db = loadPersistentDatabase();

    // User exists in persistent db but has emailVerified undefined or false
    db.users.push({
      id: `usr-unverified-${Date.now()}`,
      businessId: 'biz-default',
      email: unverifiedEmail,
      name: 'Unverified Merchant',
      role: 'Super Administrator',
      password: hashServerPassword('ValidMerchantPass123!'),
      active: true,
      emailVerified: false,
      createdAt: new Date().toISOString()
    });
    savePersistentDatabase(db, 'Add test unverified user');

    // Simulate Supabase returning "Email not confirmed"
    const mockSupabase = {
      from: () => ({
        select: () => ({
          eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
          ilike: () => ({ maybeSingle: async () => ({ data: null, error: null }) })
        })
      }),
      auth: {
        signInWithPassword: vi.fn().mockResolvedValue({
          data: { user: null, session: null },
          error: { message: 'Email not confirmed', status: 400 }
        })
      }
    };
    vi.spyOn(dbPersistence, 'getServerSupabaseClient').mockReturnValue(mockSupabase as any);

    // Should authenticate successfully instead of returning 400 EMAIL_NOT_CONFIRMED
    const res = await authenticateServerUser(unverifiedEmail, 'ValidMerchantPass123!');
    expect(res.status).toBe(200);
    expect(res.success).toBe(true);
    expect(res.user?.email).toBe(unverifiedEmail);
    expect(res.token).toBeDefined();
  });

  it('4. Multi-device access: User logging in from a second device with valid credentials succeeds immediately', async () => {
    const multiDeviceEmail = `multidevice_${Date.now()}@retail.co.tz`;
    const db = loadPersistentDatabase();

    // Simulate user registered previously
    db.users.push({
      id: `usr-multi-${Date.now()}`,
      businessId: 'biz-default',
      email: multiDeviceEmail,
      name: 'Multi-Device Staff',
      role: 'Cashier / Sales Staff',
      password: hashServerPassword('DevicePassword123!'),
      active: true,
      emailVerified: true,
      createdAt: new Date().toISOString()
    });
    savePersistentDatabase(db, 'Add multi-device user');

    // Device A logs in
    const deviceARes = await authenticateServerUser(multiDeviceEmail, 'DevicePassword123!');
    expect(deviceARes.status).toBe(200);
    expect(deviceARes.success).toBe(true);

    // Device B logs in (new session, fresh token)
    const deviceBRes = await authenticateServerUser(multiDeviceEmail, 'DevicePassword123!');
    expect(deviceBRes.status).toBe(200);
    expect(deviceBRes.success).toBe(true);
    expect(deviceBRes.token).toBeDefined();
    expect(deviceBRes.token).not.toBe(deviceARes.token);
  });

  it('5. Security: Incorrect password attempt is rejected with 401 INVALID_CREDENTIALS', async () => {
    const testEmail = `sec_check_${Date.now()}@shop.co.tz`;
    const db = loadPersistentDatabase();
    db.users.push({
      id: `usr-sec-${Date.now()}`,
      businessId: 'biz-default',
      email: testEmail,
      name: 'Security Test User',
      role: 'Super Administrator',
      password: hashServerPassword('CorrectPassword123!'),
      active: true,
      createdAt: new Date().toISOString()
    });
    savePersistentDatabase(db, 'Add security test user');

    const res = await authenticateServerUser(testEmail, 'WRONG_PASSWORD_XYZ');
    expect(res.status).toBe(401);
    expect(res.success).toBe(false);
    expect(res.errorCode).toBe('INVALID_CREDENTIALS');
  });

  it('6. Security: Inactive staff accounts remain blocked with 403 ACCOUNT_INACTIVE', async () => {
    const inactiveEmail = `inactive_staff_${Date.now()}@shop.co.tz`;
    const db = loadPersistentDatabase();
    db.users.push({
      id: `usr-inactive-${Date.now()}`,
      businessId: 'biz-default',
      email: inactiveEmail,
      name: 'Inactive Staff Member',
      role: 'Cashier / Sales Staff',
      password: hashServerPassword('StaffPassword123!'),
      active: false, // Inactive
      createdAt: new Date().toISOString()
    });
    savePersistentDatabase(db, 'Add inactive staff user');

    const res = await authenticateServerUser(inactiveEmail, 'StaffPassword123!');
    expect(res.status).toBe(403);
    expect(res.success).toBe(false);
    expect(res.errorCode).toBe('ACCOUNT_INACTIVE');
  });

  it('7. Zero Data Loss: Existing user records and their IDs/roles/business mappings are completely preserved', () => {
    const db = loadPersistentDatabase();
    expect(db.users.length).toBeGreaterThan(0);

    const aminaUser = db.users.find(u => u.email === 'aminamohameditza@gmail.com');
    expect(aminaUser).toBeDefined();
    expect(aminaUser?.role).toBe('Super Administrator');
    expect(aminaUser?.supabaseUid).toBe('04d89630-ebbe-47ef-8bb8-61a1e7354a86');

    // Verify all users retain their IDs and emails
    for (const user of db.users) {
      expect(user.id).toBeDefined();
      expect(user.email).toBeDefined();
      expect(user.role).toBeDefined();
    }
  });
});
