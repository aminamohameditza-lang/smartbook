import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  staffLogin,
  findUserByIdentifier,
  hashPassword,
  resetAuthRateLimit
} from '../services/staffAuthService';
import {
  authenticateServerUser,
  findUserByIdentifier as serverFindUser,
  hashServerPassword,
  loadPersistentDatabase,
  savePersistentDatabase
} from '../../server/dbPersistence';
import { User } from '../types/erp';

describe('Staff Login Credentials & Identifier Resolution Tests', () => {
  const staffMember: User = {
    id: 'staff-fatma-001',
    businessId: 'biz-test-superadmin',
    name: 'Fatma Kassim',
    username: 'fatma',
    email: 'fatma@milemarket.com',
    phone: '+255 754 333 444',
    role: 'Cashier / Sales Staff',
    active: true,
    branchId: 'br-hq-01',
    password: 'password123',
    permissions: ['sales', 'orders'],
    createdAt: new Date().toISOString()
  };

  const registeredUsers: User[] = [staffMember];

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    resetAuthRateLimit();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    resetAuthRateLimit();
    vi.restoreAllMocks();
  });

  describe('findUserByIdentifier (Universal Identifier Resolution)', () => {
    it('matches user by exact email address', () => {
      const match = findUserByIdentifier(registeredUsers, 'fatma@milemarket.com');
      expect(match).toBeDefined();
      expect(match?.id).toBe('staff-fatma-001');
    });

    it('matches user by exact email with surrounding whitespace or uppercase', () => {
      const match = findUserByIdentifier(registeredUsers, '  FATMA@MILEMARKET.COM  ');
      expect(match).toBeDefined();
      expect(match?.id).toBe('staff-fatma-001');
    });

    it('matches user by username property', () => {
      const match = findUserByIdentifier(registeredUsers, 'fatma');
      expect(match).toBeDefined();
      expect(match?.id).toBe('staff-fatma-001');
    });

    it('matches user by email prefix (before the @ sign)', () => {
      const userWithoutExplicitUsername: User = {
        ...staffMember,
        username: undefined,
        email: 'juma.said@milemarket.com'
      };
      const match = findUserByIdentifier([userWithoutExplicitUsername], 'juma.said');
      expect(match).toBeDefined();
      expect(match?.email).toBe('juma.said@milemarket.com');
    });

    it('matches user by full name', () => {
      const match = findUserByIdentifier(registeredUsers, 'Fatma Kassim');
      expect(match).toBeDefined();
      expect(match?.id).toBe('staff-fatma-001');
    });

    it('matches user by full name lowercase without spaces', () => {
      const match = findUserByIdentifier(registeredUsers, 'fatmakassim');
      expect(match).toBeDefined();
      expect(match?.id).toBe('staff-fatma-001');
    });

    it('matches user by full name separated by dot or underscore', () => {
      const matchDot = findUserByIdentifier(registeredUsers, 'fatma.kassim');
      expect(matchDot).toBeDefined();
      expect(matchDot?.id).toBe('staff-fatma-001');

      const matchUnderscore = findUserByIdentifier(registeredUsers, 'fatma_kassim');
      expect(matchUnderscore).toBeDefined();
      expect(matchUnderscore?.id).toBe('staff-fatma-001');
    });

    it('matches user by phone number in local format', () => {
      const match = findUserByIdentifier(registeredUsers, '0754333444');
      expect(match).toBeDefined();
      expect(match?.id).toBe('staff-fatma-001');
    });

    it('matches user by phone number in international format', () => {
      const match = findUserByIdentifier(registeredUsers, '+255754333444');
      expect(match).toBeDefined();
      expect(match?.id).toBe('staff-fatma-001');
    });

    it('returns undefined for non-existent credentials', () => {
      const match = findUserByIdentifier(registeredUsers, 'unknown_staff');
      expect(match).toBeUndefined();
    });
  });

  describe('staffLogin (Client Authentication Flow)', () => {
    it('successfully logs in staff using email and password', async () => {
      const res = await staffLogin('fatma@milemarket.com', 'password123', registeredUsers);
      expect(res.success).toBe(true);
      expect(res.user?.name).toBe('Fatma Kassim');
      expect(res.user?.role).toBe('Cashier / Sales Staff');
    });

    it('successfully logs in staff using username "fatma"', async () => {
      const res = await staffLogin('fatma', 'password123', registeredUsers);
      expect(res.success).toBe(true);
      expect(res.user?.id).toBe('staff-fatma-001');
      expect(res.user?.name).toBe('Fatma Kassim');
    });

    it('successfully logs in staff using name "Fatma Kassim"', async () => {
      const res = await staffLogin('Fatma Kassim', 'password123', registeredUsers);
      expect(res.success).toBe(true);
      expect(res.user?.id).toBe('staff-fatma-001');
    });

    it('successfully logs in staff using phone number "0754333444"', async () => {
      const res = await staffLogin('0754333444', 'password123', registeredUsers);
      expect(res.success).toBe(true);
      expect(res.user?.id).toBe('staff-fatma-001');
    });

    it('rejects login with wrong password', async () => {
      const res = await staffLogin('fatma', 'wrongpassword', registeredUsers);
      expect(res.success).toBe(false);
      expect(['INVALID_CREDENTIALS', 'INVALID_PASSWORD']).toContain(res.errorCode);
    });

    it('blocks deactivated staff account with ACCOUNT_INACTIVE', async () => {
      const inactiveStaff: User = { ...staffMember, active: false };
      const res = await staffLogin('fatma', 'password123', [inactiveStaff]);
      expect(res.success).toBe(false);
      expect(res.errorCode).toBe('ACCOUNT_INACTIVE');
      expect(res.error).toContain('inactive');
    });

    it('supports cryptographically salted SHA-256 hashed passwords', async () => {
      const hashed = await hashPassword('secureStaffPass2026!');
      const userWithHash: User = {
        ...staffMember,
        password: hashed
      };
      const res = await staffLogin('fatma', 'secureStaffPass2026!', [userWithHash]);
      expect(res.success).toBe(true);
      expect(res.user?.id).toBe('staff-fatma-001');
    });
  });

  describe('authenticateServerUser (Server-Side Multi-Device Authentication)', () => {
    it('authenticates staff registered by Super Admin via server database', async () => {
      const db = loadPersistentDatabase();
      const existingUserIdx = db.users.findIndex(u => u.id === staffMember.id);
      if (existingUserIdx >= 0) {
        db.users[existingUserIdx] = { ...staffMember, password: hashServerPassword('serverPass2026') };
      } else {
        db.users.push({ ...staffMember, password: hashServerPassword('serverPass2026') });
      }
      savePersistentDatabase(db, 'Test staff user registered');

      // 1. Login with username
      const resUsername = await authenticateServerUser('fatma', 'serverPass2026');
      expect(resUsername.status).toBe(200);
      expect(resUsername.success).toBe(true);
      expect(resUsername.user?.name).toBe('Fatma Kassim');
      expect(resUsername.token).toBeDefined();

      // 2. Login with email
      const resEmail = await authenticateServerUser('fatma@milemarket.com', 'serverPass2026');
      expect(resEmail.status).toBe(200);
      expect(resEmail.success).toBe(true);

      // 3. Login with phone
      const resPhone = await authenticateServerUser('0754333444', 'serverPass2026');
      expect(resPhone.status).toBe(200);
      expect(resPhone.success).toBe(true);

      // Clean up test staff from persistent db
      const dbAfter = loadPersistentDatabase();
      dbAfter.users = dbAfter.users.filter(u => u.id !== staffMember.id);
      savePersistentDatabase(dbAfter, 'Cleaned test staff user');
    });
  });
});
