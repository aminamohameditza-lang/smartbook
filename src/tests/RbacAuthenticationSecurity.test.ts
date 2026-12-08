import { describe, it, expect, beforeEach } from 'vitest';
import {
  saveOrRegisterStaffUser,
  authenticateServerUser,
  registerServerUser,
  loadPersistentDatabase,
  hashServerPassword,
  verifyServerPassword
} from '../../server/dbPersistence';
import { staffLogin, hashPassword, verifyPassword } from '../services/staffAuthService';
import { User, ErpDatabase } from '../types/erp';

describe('RBAC & Global Unique Email Authentication Security Suite', () => {
  let db: ErpDatabase;
  const adminUser: User = {
    id: 'usr-admin-001',
    businessId: 'biz-test',
    name: 'Super Admin Jane',
    username: 'jane_admin',
    email: 'admin@company.com',
    password: 'password123',
    role: 'Super Administrator',
    branchId: 'br-hq',
    phone: '0712345678',
    active: true,
    status: 'Active',
    permissions: ['dashboard', 'branches', 'staff', 'products', 'inventory', 'sales', 'orders', 'reports', 'settings'],
    createdAt: new Date().toISOString()
  };

  beforeEach(() => {
    db = loadPersistentDatabase();
    // Seed admin user
    db.users = [adminUser];
  });

  // TEST 1: Super Admin registers a staff member with staff@company.com
  it('TEST 1: Successfully registers a new staff account with real hashed credentials', async () => {
    const res = await saveOrRegisterStaffUser(
      {
        name: 'Alex Staff',
        email: 'staff@company.com',
        password: 'SecurePassword123!',
        role: 'Cashier / Sales Staff',
        department: 'Sales & POS',
        jobTitle: 'Senior Cashier',
        active: true,
        status: 'Active'
      },
      adminUser,
      db
    );

    expect(res.success).toBe(true);
    expect(res.user).toBeDefined();
    expect(res.user?.email).toBe('staff@company.com');
    
    // Check in database that the password was hashed securely
    const savedInDb = db.users.find(u => u.email === 'staff@company.com');
    expect(savedInDb).toBeDefined();
    expect(savedInDb?.password).toBeDefined();
    expect(savedInDb?.password).not.toBe('SecurePassword123!');
    expect(
      Boolean(
        savedInDb?.password?.startsWith('$2a$') ||
        savedInDb?.password?.startsWith('$2b$') ||
        savedInDb?.password?.startsWith('sha256$')
      )
    ).toBe(true);
    
    // Verified against hash
    const passMatches = verifyServerPassword('SecurePassword123!', savedInDb?.password || '');
    expect(passMatches).toBe(true);
  });

  // TEST 2: Super Admin attempts to register ANOTHER staff member using staff@company.com
  it('TEST 2: Rejects duplicate staff email registration with exact error message', async () => {
    // 1. Register first staff
    await saveOrRegisterStaffUser(
      {
        name: 'Alex Staff',
        email: 'staff@company.com',
        password: 'Pass123!Staff',
        role: 'Cashier / Sales Staff'
      },
      adminUser,
      db
    );

    // 2. Attempt duplicate registration
    const dupRes = await saveOrRegisterStaffUser(
      {
        name: 'Another Alex',
        email: 'staff@company.com',
        password: 'AnotherPassword456!',
        role: 'Inventory Manager'
      },
      adminUser,
      db
    );

    expect(dupRes.success).toBe(false);
    expect(dupRes.status).toBe(409);
    expect(dupRes.error).toBe('This email address is already registered. Please use a different email address.');
  });

  // TEST 3: Super Admin attempts to create another Super Admin using staff@company.com
  it('TEST 3: Rejects creating a Super Admin using existing staff email', async () => {
    // First register staff
    await saveOrRegisterStaffUser(
      {
        name: 'Alex Staff',
        email: 'staff@company.com',
        password: 'Pass123!Staff',
        role: 'Cashier / Sales Staff'
      },
      adminUser,
      db
    );

    // Attempt to register super admin with same email
    const dupAdminRes = await saveOrRegisterStaffUser(
      {
        name: 'Co-Admin Staff',
        email: 'staff@company.com',
        password: 'AdminPassword999!',
        role: 'Super Administrator'
      },
      adminUser,
      db
    );

    expect(dupAdminRes.success).toBe(false);
    expect(dupAdminRes.status).toBe(409);
    expect(dupAdminRes.error).toBe('This email address is already registered. Please use a different email address.');
  });

  // TEST 4: Staff logs in with staff@company.com and correct password
  it('TEST 4: Authenticates staff successfully with correct password', async () => {
    const regRes = await saveOrRegisterStaffUser(
      {
        name: 'Alex Staff',
        email: 'staff@company.com',
        password: 'StaffCorrectPassword2026!',
        role: 'Cashier / Sales Staff',
        active: true,
        status: 'Active'
      },
      adminUser,
      db
    );

    const authRes = await authenticateServerUser('staff@company.com', 'StaffCorrectPassword2026!', db);
    expect(authRes.success).toBe(true);
    expect(authRes.user).toBeDefined();
    expect(authRes.user?.email).toBe('staff@company.com');
  });

  // TEST 5: Staff logs in with incorrect password
  it('TEST 5: Rejects login with incorrect password', async () => {
    await saveOrRegisterStaffUser(
      {
        name: 'Alex Staff',
        email: 'staff@company.com',
        password: 'RealPassword123!',
        role: 'Cashier / Sales Staff'
      },
      adminUser,
      db
    );

    const authRes = await authenticateServerUser('staff@company.com', 'WrongPassword!', db);
    expect(authRes.success).toBe(false);
    expect(authRes.status).toBe(401);
    expect(authRes.error).toBe('Invalid email/username or password');
  });

  // TEST 6: User attempts login with email that does not exist
  it('TEST 6: Rejects login when email does not exist in the database', async () => {
    const authRes = await authenticateServerUser('nonexistent@company.com', 'AnyPassword123!', db);
    expect(authRes.success).toBe(false);
    expect(authRes.status).toBe(401);
    expect(authRes.error).toBe('Invalid email/username or password');
  });

  // TEST 7: Email with different capitalization (e.g., STAFF@COMPANY.COM)
  it('TEST 7: Normalizes email casing and trims whitespace for uniqueness and login', async () => {
    await saveOrRegisterStaffUser(
      {
        name: 'Alex Staff',
        email: 'staff@company.com',
        password: 'SecretPassword!',
        role: 'Cashier / Sales Staff'
      },
      adminUser,
      db
    );

    // Duplicate attempt with uppercase and spaces
    const dupRes = await saveOrRegisterStaffUser(
      {
        name: 'Uppercase Alex',
        email: '  STAFF@COMPANY.COM  ',
        password: 'AnotherSecretPassword!',
        role: 'Accountant'
      },
      adminUser,
      db
    );

    expect(dupRes.success).toBe(false);
    expect(dupRes.status).toBe(409);
    expect(dupRes.error).toBe('This email address is already registered. Please use a different email address.');

    // Login with uppercase and spaces should succeed
    const authRes = await authenticateServerUser('  STAFF@COMPANY.COM  ', 'SecretPassword!', db);
    expect(authRes.success).toBe(true);
    expect(authRes.user?.email).toBe('staff@company.com');
  });

  // TEST 8: Simultaneous registration of same email
  it('TEST 8: Race condition / simultaneous duplicate email registration creates only one account', async () => {
    const p1 = saveOrRegisterStaffUser(
      { name: 'User 1', email: 'race@company.com', password: 'Pass1Password!', role: 'Cashier / Sales Staff' },
      adminUser,
      db
    );
    const p2 = saveOrRegisterStaffUser(
      { name: 'User 2', email: 'race@company.com', password: 'Pass2Password!', role: 'Cashier / Sales Staff' },
      adminUser,
      db
    );

    const [res1, res2] = await Promise.all([p1, p2]);
    const successes = [res1, res2].filter(r => r.success);
    const failures = [res1, res2].filter(r => !r.success);

    expect(successes.length).toBe(1);
    expect(failures.length).toBe(1);
    expect(failures[0].error).toBe('This email address is already registered. Please use a different email address.');
  });

  // TEST 9: Super Admin changes staff role -> updates existing account, no duplicate created
  it('TEST 9: Updating staff role preserves unique account without creating duplicates', async () => {
    const regRes = await saveOrRegisterStaffUser(
      {
        name: 'Alex Staff',
        email: 'staff@company.com',
        password: 'InitialPassword123!',
        role: 'Cashier / Sales Staff'
      },
      adminUser,
      db
    );
    const staffId = regRes.user!.id;

    // Update role to Inventory Manager
    const updateRes = await saveOrRegisterStaffUser(
      {
        id: staffId,
        email: 'staff@company.com',
        role: 'Inventory Manager'
      },
      adminUser,
      db
    );

    expect(updateRes.success).toBe(true);
    expect(updateRes.user?.role).toBe('Inventory Manager');

    // Verify there is still only ONE user with this email
    const matches = db.users.filter(u => u.email.toLowerCase() === 'staff@company.com');
    expect(matches.length).toBe(1);
  });

  // TEST 10: Super Admin deactivates/suspends account -> Denies login (403 Forbidden)
  it('TEST 10: Denies login with 403 Forbidden when account is Suspended or Terminated', async () => {
    const regRes = await saveOrRegisterStaffUser(
      {
        name: 'Suspended Staff',
        email: 'suspended@company.com',
        password: 'ValidPassword123!',
        role: 'Cashier / Sales Staff',
        active: true,
        status: 'Active'
      },
      adminUser,
      db
    );
    const staffId = regRes.user!.id;

    // Suspend staff account
    await saveOrRegisterStaffUser(
      {
        id: staffId,
        email: 'suspended@company.com',
        active: false,
        status: 'Suspended'
      },
      adminUser,
      db
    );

    const authRes = await authenticateServerUser('suspended@company.com', 'ValidPassword123!', db);
    expect(authRes.success).toBe(false);
    expect(authRes.status).toBe(403);
    expect(authRes.error).toBe('This staff account has been suspended by the Super Administrator. Access is temporarily blocked.');

    // Fallback client-side staffLogin verification also denies access
    const fallbackAuth = await staffLogin('suspended@company.com', 'ValidPassword123!', db.users);
    expect(fallbackAuth.success).toBe(false);
    expect(fallbackAuth.errorCode).toBe('ACCOUNT_INACTIVE');
  });
});
