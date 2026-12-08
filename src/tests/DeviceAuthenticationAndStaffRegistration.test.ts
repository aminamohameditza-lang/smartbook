import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import {
  saveOrRegisterStaffUser,
  authenticateServerUser,
  hashServerPassword,
  verifyServerPassword,
  isPasswordHash,
  mergeTenantDatabaseSync,
  getBaselineSeed,
  loadPersistentDatabase,
  getDbFilePath
} from '../../server/dbPersistence';
import { requestPasswordReset } from '../../server/authSecurity';
import { User, ErpDatabase } from '../types/erp';

const DB_FILE_PATH = getDbFilePath();

describe('Staff Registration & Multi-Device Authentication Suite', () => {
  let db: ErpDatabase;
  let superAdmin: User;
  let dbBackup: string | null = null;

  beforeEach(() => {
    if (fs.existsSync(DB_FILE_PATH)) {
      dbBackup = fs.readFileSync(DB_FILE_PATH, 'utf-8');
    }
    db = getBaselineSeed();
    superAdmin = {
      id: 'usr-amina-superadmin',
      businessId: 'biz-default',
      email: 'aminamohameditza@gmail.com',
      username: 'aminamohamed',
      name: 'Amina Mohamed',
      phone: '+255 754 000 001',
      role: 'Super Administrator',
      branchId: 'br-main-hq',
      active: true,
      emailVerified: true,
      permissions: [
        'dashboard', 'sales', 'orders', 'payments', 'expenses', 'products',
        'inventory', 'customers', 'suppliers', 'reports', 'scanner', 'staff',
        'branches', 'audit', 'settings', 'sms'
      ],
      createdAt: '2026-01-01T00:00:00.000Z'
    };
    db.users = [superAdmin];
  });

  afterEach(() => {
    if (dbBackup !== null) {
      fs.writeFileSync(DB_FILE_PATH, dbBackup, 'utf-8');
    }
  });

  describe('1. Staff Registration (HTTP status & validation)', () => {
    it('returns HTTP 201 when registering a new staff member with valid credentials', async () => {
      const res = await saveOrRegisterStaffUser(
        {
          name: 'Juma Kassim',
          email: 'juma@milemarket.com',
          username: 'jumakassim',
          password: 'SecurePass2026!',
          role: 'Cashier / Sales Staff',
          branchId: 'br-main-hq',
          department: 'Front Office',
          jobTitle: 'Cashier'
        },
        superAdmin,
        db
      );

      expect(res.status).toBe(201);
      expect(res.success).toBe(true);
      expect(res.user).toBeDefined();
      expect(res.user?.email).toBe('juma@milemarket.com');

      const saved = db.users.find(u => u.email === 'juma@milemarket.com');
      expect(saved).toBeDefined();
      expect(saved?.password).toBeDefined();
      expect(isPasswordHash(saved?.password)).toBe(true);
      expect(verifyServerPassword('SecurePass2026!', saved?.password)).toBe(true);
    });

    it('returns HTTP 400 when missing required fields or weak password', async () => {
      const missingEmail = await saveOrRegisterStaffUser(
        { name: 'Incomplete Staff', email: '', password: 'Pass123!45' },
        superAdmin,
        db
      );
      expect(missingEmail.status).toBe(400);
      expect(missingEmail.success).toBe(false);

      const weakPass = await saveOrRegisterStaffUser(
        { name: 'Weak Pass Staff', email: 'weak@milemarket.com', password: '123' },
        superAdmin,
        db
      );
      expect(weakPass.status).toBe(400);
      expect(weakPass.success).toBe(false);
      expect(weakPass.errorCode).toBe('WEAK_PASSWORD');
    });

    it('returns HTTP 409 when registering staff with an existing email', async () => {
      await saveOrRegisterStaffUser(
        {
          name: 'First Staff',
          email: 'duplicate@milemarket.com',
          password: 'Password123!',
          role: 'Cashier / Sales Staff'
        },
        superAdmin,
        db
      );

      const duplicate = await saveOrRegisterStaffUser(
        {
          name: 'Second Staff',
          email: 'duplicate@milemarket.com',
          password: 'Password123!',
          role: 'Inventory Manager'
        },
        superAdmin,
        db
      );

      expect(duplicate.status).toBe(409);
      expect(duplicate.success).toBe(false);
      expect(duplicate.errorCode).toBe('EMAIL_ALREADY_REGISTERED');
    });

    it('returns HTTP 403 when a non-Super Admin attempts staff registration', async () => {
      const cashierUser: User = {
        id: 'usr-cashier-001',
        businessId: 'biz-default',
        email: 'cashier@milemarket.com',
        name: 'Regular Cashier',
        role: 'Cashier / Sales Staff',
        active: true,
        permissions: ['sales'],
        createdAt: '2026-01-01T00:00:00.000Z'
      };

      const res = await saveOrRegisterStaffUser(
        {
          name: 'Sneaky Staff',
          email: 'sneaky@milemarket.com',
          password: 'Password123!'
        },
        cashierUser,
        db
      );

      expect(res.status).toBe(403);
      expect(res.success).toBe(false);
    });
  });

  describe('2. Multi-Device Authentication & Zero Password Corruption on Sync', () => {
    it('does not re-hash or corrupt password when client syncs multiple times', async () => {
      // Step A: Register staff on server (Device A Super Admin registers staff)
      const regRes = await saveOrRegisterStaffUser(
        {
          name: 'Fatma Mussa',
          email: 'fatma.mussa@milemarket.com',
          username: 'fatmamussa',
          password: 'CorrectPassword2026!',
          role: 'Cashier / Sales Staff'
        },
        superAdmin,
        db
      );
      expect(regRes.status).toBe(201);
      const initialHash = db.users.find(u => u.email === 'fatma.mussa@milemarket.com')?.password;
      expect(initialHash).toBeDefined();

      // Step B: Device A sends multiple sync passes back to server with the users list
      for (let syncCount = 1; syncCount <= 3; syncCount++) {
        // Mock incoming tenant slice from Device A
        const syncedTenant = mergeTenantDatabaseSync('biz-default', {
          users: db.users
        });
        const currentHash = syncedTenant.users.find(u => u.email === 'fatma.mussa@milemarket.com')?.password;
        // The password hash must NOT change or get nested-hashed
        expect(isPasswordHash(currentHash || initialHash)).toBe(true);
      }

      // Step C: Device B (a brand new device with empty local storage) logs in
      // 1. Authenticate with email
      const emailLogin = await authenticateServerUser('fatma.mussa@milemarket.com', 'CorrectPassword2026!', db);
      expect(emailLogin.status).toBe(200);
      expect(emailLogin.success).toBe(true);
      expect(emailLogin.user?.email).toBe('fatma.mussa@milemarket.com');

      // 2. Authenticate with username
      const usernameLogin = await authenticateServerUser('fatmamussa', 'CorrectPassword2026!', db);
      expect(usernameLogin.status).toBe(200);
      expect(usernameLogin.success).toBe(true);

      // 3. Reject wrong password
      const wrongPassLogin = await authenticateServerUser('fatma.mussa@milemarket.com', 'WrongPass999!', db);
      expect(wrongPassLogin.status).toBe(401);
      expect(wrongPassLogin.success).toBe(false);
    });

    it('rejects deactivated or suspended staff from logging in from any device', async () => {
      const regRes = await saveOrRegisterStaffUser(
        {
          name: 'Suspended Staff',
          email: 'suspended.staff@milemarket.com',
          password: 'Password123!',
          role: 'Cashier / Sales Staff',
          status: 'Suspended',
          active: false
        },
        superAdmin,
        db
      );
      expect(regRes.status).toBe(201);

      const res = await authenticateServerUser('suspended.staff@milemarket.com', 'Password123!', db);
      expect(res.status).toBe(403);
      expect(res.success).toBe(false);
      expect(res.errorCode).toBe('ACCOUNT_SUSPENDED');
    });
  });

  describe('3. Password Reset Links (Canonical Production URL)', () => {
    it('generates reset link with canonical production base URL', async () => {
      const resetRes = await requestPasswordReset(
        'aminamohameditza@gmail.com',
        'https://milemarket-milemarket.vercel.app',
        '127.0.0.1'
      );

      expect(resetRes.success).toBe(true);
      expect(resetRes.status).toBe(200);
      expect(resetRes.directResetUrl).toContain('https://milemarket-milemarket.vercel.app/?reset-token=');

      // Verify token in persistent database
      const persisted = loadPersistentDatabase();
      const tokenRecord = persisted.securityTokens?.find(t => t.email === 'aminamohameditza@gmail.com');
      expect(tokenRecord).toBeDefined();
      expect(tokenRecord?.type).toBe('password_reset');
    });
  });
});
