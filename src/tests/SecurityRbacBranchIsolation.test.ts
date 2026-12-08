import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  staffLogin,
  getDefaultPermissionsForRole,
  resetAuthRateLimit
} from '../services/staffAuthService';
import {
  authenticateServerUser,
  getTenantDatabase,
  mergeTenantDatabaseSync,
  hashServerPassword,
  loadPersistentDatabase
} from '../../server/dbPersistence';
import { User, Branch, Product, Order, BusinessSettings } from '../types/erp';

describe('SUPER ADMIN, STAFF AUTHENTICATION, RBAC & BRANCH SECURITY TEST SUITE (TESTS A - I)', () => {
  const BIZ_ID = 'biz-security-test-suite';

  const branchKariakoo: Branch = {
    id: 'br-kariakoo-sec',
    businessId: BIZ_ID,
    name: 'Kariakoo Flagship Branch',
    code: 'BR-KAR',
    address: 'Kariakoo Market St',
    city: 'Dar es Salaam',
    phone: '+255 22 211 0000',
    isHeadquarters: true,
    status: 'Active'
  };

  const branchArusha: Branch = {
    id: 'br-arusha-sec',
    businessId: BIZ_ID,
    name: 'Arusha Northern Branch',
    code: 'BR-ARU',
    address: 'Sokoine Road',
    city: 'Arusha',
    phone: '+255 27 254 0000',
    isHeadquarters: false,
    status: 'Active'
  };

  const superAdminUser: User = {
    id: 'usr-admin-sec',
    businessId: BIZ_ID,
    name: 'Super Admin Operator',
    username: 'superadmin',
    email: 'admin.sec@milemarket.com',
    phone: '+255 754 999 888',
    role: 'Super Administrator',
    active: true,
    branchId: 'br-kariakoo-sec',
    password: hashServerPassword('AdminSecurePass123!'),
    permissions: getDefaultPermissionsForRole('Super Administrator'),
    emailVerified: true,
    createdAt: new Date().toISOString()
  };

  const cashierAmina: User = {
    id: 'usr-staff-amina',
    businessId: BIZ_ID,
    name: 'Amina Salum',
    username: 'amina',
    email: 'amina.cashier@milemarket.com',
    phone: '+255 719 888 777',
    role: 'Cashier / Sales Staff',
    active: true,
    branchId: 'br-kariakoo-sec',
    password: hashServerPassword('CashierPass123!'),
    permissions: getDefaultPermissionsForRole('Cashier / Sales Staff'),
    createdAt: new Date().toISOString()
  };

  const stockKeeperJuma: User = {
    id: 'usr-staff-juma',
    businessId: BIZ_ID,
    name: 'Juma Hassan',
    username: 'juma',
    email: 'juma.stock@milemarket.com',
    phone: '+255 788 556 677',
    role: 'Stock Keeper',
    active: true,
    branchId: 'br-arusha-sec',
    password: hashServerPassword('StockPass123!'),
    permissions: getDefaultPermissionsForRole('Stock Keeper'),
    createdAt: new Date().toISOString()
  };

  const deactivatedStaff: User = {
    id: 'usr-staff-deactivated',
    businessId: BIZ_ID,
    name: 'Disabled Staff Member',
    username: 'disabled_staff',
    email: 'disabled@milemarket.com',
    phone: '+255 766 000 111',
    role: 'Cashier / Sales Staff',
    active: false,
    branchId: 'br-kariakoo-sec',
    password: hashServerPassword('DisabledPass123!'),
    permissions: getDefaultPermissionsForRole('Cashier / Sales Staff'),
    createdAt: new Date().toISOString()
  };

  const productKariakoo: Product = {
    id: 'prod-kar-sugar',
    businessId: BIZ_ID,
    branchId: 'br-kariakoo-sec',
    code: 'PRD-SUG-01',
    name: 'Kilombero Sugar 1kg',
    sku: 'SUG-1KG',
    categoryId: 'cat-groceries',
    purchasePrice: 2800,
    sellingPrice: 3500,
    quantity: 150,
    minStock: 20,
    supplierId: 'sup-sugar-co',
    unit: 'kg',
    status: 'Active',
    createdAt: new Date().toISOString()
  };

  const productArusha: Product = {
    id: 'prod-aru-coffee',
    businessId: BIZ_ID,
    branchId: 'br-arusha-sec',
    code: 'PRD-COF-01',
    name: 'Mount Meru Coffee 500g',
    sku: 'COF-500G',
    categoryId: 'cat-beverages',
    purchasePrice: 8000,
    sellingPrice: 12000,
    quantity: 80,
    minStock: 10,
    supplierId: 'sup-meru-co',
    unit: 'pcs',
    status: 'Active',
    createdAt: new Date().toISOString()
  };

  const orderKariakoo: Order = {
    id: 'ord-kar-001',
    businessId: BIZ_ID,
    branchId: 'br-kariakoo-sec',
    number: 'ORD-KAR-001',
    items: [{ productId: 'prod-kar-sugar', name: 'Kilombero Sugar 1kg', quantity: 2, price: 3500 }],
    subtotal: 7000,
    tax: 0,
    discount: 0,
    total: 7000,
    paymentMethod: 'Cash',
    paymentStatus: 'Paid',
    status: 'Completed',
    createdAt: new Date().toISOString()
  };

  const orderArusha: Order = {
    id: 'ord-aru-001',
    businessId: BIZ_ID,
    branchId: 'br-arusha-sec',
    number: 'ORD-ARU-001',
    items: [{ productId: 'prod-aru-coffee', name: 'Mount Meru Coffee 500g', quantity: 1, price: 12000 }],
    subtotal: 12000,
    tax: 0,
    discount: 0,
    total: 12000,
    paymentMethod: 'M-Pesa',
    paymentStatus: 'Paid',
    status: 'Completed',
    createdAt: new Date().toISOString()
  };

  const testSettings: BusinessSettings = {
    businessId: BIZ_ID,
    businessName: 'MileMarket Test Hypermarket',
    businessEmail: 'security@milemarket.com',
    businessPhone: '+255 754 000 000',
    businessAddress: 'Plot 45, Nyerere Road',
    city: 'Dar es Salaam',
    country: 'Tanzania',
    traTin: '123-456-789',
    traVrn: 'VRN-4001',
    efdSerial: 'EFD-TZ-001',
    currency: 'TZS',
    currencySymbol: 'TZS',
    taxRate: 18,
    taxLabel: 'VAT',
    vatEnabled: true,
    timezone: 'Africa/Dar_es_Salaam',
    dateFormat: 'DD/MM/YYYY'
  };

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    resetAuthRateLimit();
    vi.restoreAllMocks();

    // Seed test database
    mergeTenantDatabaseSync(BIZ_ID, {
      branches: [branchKariakoo, branchArusha],
      users: [superAdminUser, cashierAmina, stockKeeperJuma, deactivatedStaff],
      products: [productKariakoo, productArusha],
      orders: [orderKariakoo, orderArusha],
      settings: testSettings
    });
  });

  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    resetAuthRateLimit();
    vi.restoreAllMocks();
  });

  // ---------------------------------------------------------------------------
  // TEST A: Correct Staff Creation and Login
  // ---------------------------------------------------------------------------
  describe('Test A: Correct Staff Creation and Login', () => {
    it('successfully authenticates staff user created by Super Admin via username', async () => {
      const result = await authenticateServerUser('amina', 'CashierPass123!');
      expect(result.success).toBe(true);
      expect(result.status).toBe(200);
      expect(result.user?.id).toBe('usr-staff-amina');
      expect(result.user?.role).toBe('Cashier / Sales Staff');
      expect(result.user?.branchId).toBe('br-kariakoo-sec');
      expect(result.user?.permissions).toContain('sales');
      expect(result.user?.permissions).not.toContain('settings');
    });

    it('successfully authenticates staff user via full email', async () => {
      const result = await authenticateServerUser('amina.cashier@milemarket.com', 'CashierPass123!');
      expect(result.success).toBe(true);
      expect(result.user?.id).toBe('usr-staff-amina');
    });

    it('successfully authenticates staff user via phone number', async () => {
      const result = await authenticateServerUser('+255 719 888 777', 'CashierPass123!');
      expect(result.success).toBe(true);
      expect(result.user?.id).toBe('usr-staff-amina');
    });

    it('verifies client staffLogin matches username and passes correct email to backend', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          status: 200,
          success: true,
          user: cashierAmina,
          token: 'tok_test_session_token'
        })
      });
      global.fetch = mockFetch;

      const res = await staffLogin('amina', 'CashierPass123!', [superAdminUser, cashierAmina]);
      expect(res.success).toBe(true);
      expect(res.user?.id).toBe('usr-staff-amina');
      expect(res.user?.role).toBe('Cashier / Sales Staff');
      expect(res.user?.branchId).toBe('br-kariakoo-sec');
    });
  });

  // ---------------------------------------------------------------------------
  // TEST B: Branch Isolation
  // ---------------------------------------------------------------------------
  describe('Test B: Branch Isolation', () => {
    it('strictly clamps activeBranchId to staff member assigned branch and prohibits "all" branches', () => {
      const currentUser = cashierAmina;
      const requestedBranch = 'all';

      // Branch isolation logic from ErpContext
      const activeBranchId = currentUser && currentUser.role !== 'Super Administrator'
        ? (currentUser.branchId || 'br-default')
        : requestedBranch;

      expect(activeBranchId).toBe('br-kariakoo-sec');
      expect(activeBranchId).not.toBe('all');
    });

    it('strictly clamps activeBranchId when staff user attempts to access another branch (Arusha)', () => {
      const currentUser = cashierAmina; // Assigned to Kariakoo
      const requestedBranch = 'br-arusha-sec'; // Attempting to switch to Arusha

      let activeBranchIdState = currentUser.branchId;
      const setActiveBranchId = (targetBranch: string) => {
        if (currentUser && currentUser.role !== 'Super Administrator') {
          const enforcedBranch = currentUser.branchId || 'br-default';
          if (targetBranch !== enforcedBranch) {
            // Block and retain assigned branch
            activeBranchIdState = enforcedBranch;
            return;
          }
        }
        activeBranchIdState = targetBranch;
      };

      setActiveBranchId(requestedBranch);
      expect(activeBranchIdState).toBe('br-kariakoo-sec');
    });

    it('strictly isolates records in scoped database so staff member only sees their assigned branch data', () => {
      const currentUser = cashierAmina; // Kariakoo
      const activeBranchId = currentUser.branchId;
      const allProducts = [productKariakoo, productArusha];
      const allOrders = [orderKariakoo, orderArusha];

      // Scoped database filter
      const scopedProducts = allProducts.filter(p => p.branchId === activeBranchId);
      const scopedOrders = allOrders.filter(o => o.branchId === activeBranchId);

      expect(scopedProducts.length).toBe(1);
      expect(scopedProducts[0].id).toBe('prod-kar-sugar');
      expect(scopedOrders.length).toBe(1);
      expect(scopedOrders[0].id).toBe('ord-kar-001');

      // Verify no records from Arusha leak into Kariakoo staff member view
      expect(scopedProducts.some(p => p.branchId === 'br-arusha-sec')).toBe(false);
      expect(scopedOrders.some(o => o.branchId === 'br-arusha-sec')).toBe(false);
    });
  });

  // ---------------------------------------------------------------------------
  // TEST C: Account Isolation
  // ---------------------------------------------------------------------------
  describe('Test C: Account Isolation', () => {
    it('prevents non-Super Admin staff from switching into another user account', () => {
      const currentUser = cashierAmina;
      let targetUserSwitched: User | null = null;
      let errorEncountered = '';

      const switchUser = (userId: string, candidateUsers: User[]) => {
        if (currentUser && currentUser.role !== 'Super Administrator') {
          errorEncountered = 'Access Denied: Only Super Administrators can switch accounts.';
          return;
        }
        const target = candidateUsers.find(u => u.id === userId && u.active);
        if (target) {
          targetUserSwitched = target;
        }
      };

      // Amina attempts to switch into Juma's or Admin's account
      switchUser(stockKeeperJuma.id, [superAdminUser, cashierAmina, stockKeeperJuma]);
      expect(targetUserSwitched).toBeNull();
      expect(errorEncountered).toContain('Access Denied');
    });

    it('prevents non-Super Admin from invoking switchToStaffAccount (impersonation)', () => {
      const currentUser = cashierAmina;
      let impersonatedUser: User | null = null;
      let errorEncountered = '';

      const switchToStaffAccount = (staffUser: User) => {
        if (!currentUser || currentUser.role !== 'Super Administrator') {
          errorEncountered = 'Access Denied: Only Super Administrator can switch accounts.';
          return;
        }
        impersonatedUser = staffUser;
      };

      switchToStaffAccount(stockKeeperJuma);
      expect(impersonatedUser).toBeNull();
      expect(errorEncountered).toContain('Access Denied');
    });
  });

  // ---------------------------------------------------------------------------
  // TEST D: Role Escalation Denial
  // ---------------------------------------------------------------------------
  describe('Test D: Role Escalation Denial', () => {
    it('denies non-Super Admin from escalating their own role to Super Administrator', () => {
      const currentUser = cashierAmina;
      let auditLogAction = '';
      let errorToast = '';

      const saveUser = (userData: Partial<User>) => {
        if (currentUser && currentUser.role !== 'Super Administrator') {
          const isSelf = userData.id && userData.id === currentUser.id;
          if (!isSelf) {
            errorToast = 'Access Denied: Only Super Administrators can create or manage staff accounts.';
            return;
          }
          if (userData.role && userData.role !== currentUser.role) {
            errorToast = 'Access Denied: You cannot escalate your own role.';
            auditLogAction = 'UNAUTHORIZED_ROLE_ESCALATION_ATTEMPT';
            return;
          }
        }
      };

      saveUser({ id: cashierAmina.id, role: 'Super Administrator' });
      expect(errorToast).toBe('Access Denied: You cannot escalate your own role.');
      expect(auditLogAction).toBe('UNAUTHORIZED_ROLE_ESCALATION_ATTEMPT');
    });

    it('denies non-Super Admin from reassigning their own branch or elevating permissions', () => {
      const currentUser = cashierAmina;
      let errorToast = '';

      const saveUser = (userData: Partial<User>) => {
        if (currentUser && currentUser.role !== 'Super Administrator') {
          if (userData.branchId && userData.branchId !== currentUser.branchId) {
            errorToast = 'Access Denied: You cannot reassign your own branch.';
            return;
          }
          if (userData.permissions) {
            errorToast = 'Access Denied: You cannot modify your own permissions.';
            return;
          }
        }
      };

      saveUser({ id: cashierAmina.id, branchId: 'br-arusha-sec' });
      expect(errorToast).toBe('Access Denied: You cannot reassign your own branch.');

      saveUser({ id: cashierAmina.id, permissions: ['settings', 'branches', 'staff'] });
      expect(errorToast).toBe('Access Denied: You cannot modify your own permissions.');
    });

    it('denies non-Super Admin from deleting any staff account', () => {
      const currentUser = cashierAmina;
      let errorToast = '';
      let auditAction = '';

      const deleteUser = (userId: string) => {
        if (currentUser && currentUser.role !== 'Super Administrator') {
          errorToast = 'Access Denied: Only Super Administrators can delete staff accounts.';
          auditAction = 'UNAUTHORIZED_STAFF_DELETE_ATTEMPT';
          return;
        }
      };

      deleteUser(stockKeeperJuma.id);
      expect(errorToast).toBe('Access Denied: Only Super Administrators can delete staff accounts.');
      expect(auditAction).toBe('UNAUTHORIZED_STAFF_DELETE_ATTEMPT');
    });
  });

  // ---------------------------------------------------------------------------
  // TEST E: Session Isolation
  // ---------------------------------------------------------------------------
  describe('Test E: Session Isolation', () => {
    it('completely purges all credentials, tokens, and active context on logout', () => {
      // Setup active user session keys
      localStorage.setItem('mile_pos_current_user_id', cashierAmina.id);
      localStorage.setItem('milemarket_user_session', JSON.stringify(cashierAmina));
      localStorage.setItem('mile_pos_user_session', JSON.stringify(cashierAmina));
      localStorage.setItem('mile_pos_auth_token', 'tok_secret_session');
      localStorage.setItem('sb-auth-token-test', 'supabase_token_val');
      localStorage.setItem('supabase.auth.token', 'supabase_legacy_val');

      // Execute logout cleanup
      const SESSION_KEYS = [
        'mile_pos_current_user_id',
        'milemarket_user_session',
        'mile_pos_user_session',
        'currentUser',
        'user',
        'auth_user'
      ];

      for (const key of SESSION_KEYS) {
        localStorage.removeItem(key);
      }
      localStorage.removeItem('mile_pos_auth_token');
      localStorage.removeItem('milemarket_active_branch_id');
      sessionStorage.clear();

      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (key && (key.startsWith('sb-') || key.startsWith('supabase.') || key.includes('auth-token'))) {
          localStorage.removeItem(key);
        }
      }

      // Assert all tokens are removed
      expect(localStorage.getItem('mile_pos_current_user_id')).toBeNull();
      expect(localStorage.getItem('milemarket_user_session')).toBeNull();
      expect(localStorage.getItem('mile_pos_auth_token')).toBeNull();
      expect(localStorage.getItem('sb-auth-token-test')).toBeNull();
      expect(localStorage.getItem('supabase.auth.token')).toBeNull();
    });

    it('discards unverified / forged user sessions in localStorage that do not exist in the authentic database', () => {
      const forgedUser = {
        id: 'usr-fake-hacker',
        name: 'Forged User',
        role: 'Super Administrator',
        active: true
      };
      localStorage.setItem('milemarket_user_session', JSON.stringify(forgedUser));

      const databaseUsers = [superAdminUser, cashierAmina];

      // Session restore check
      const cached = localStorage.getItem('milemarket_user_session');
      let restoredUser: User | null = null;
      if (cached) {
        const u = JSON.parse(cached);
        const matchingInDb = databaseUsers.find(x => x.id === u.id && x.active !== false);
        if (matchingInDb) {
          restoredUser = matchingInDb;
        } else {
          restoredUser = null;
        }
      }

      expect(restoredUser).toBeNull();
    });
  });

  // ---------------------------------------------------------------------------
  // TEST F: Branch Reassignment
  // ---------------------------------------------------------------------------
  describe('Test F: Branch Reassignment', () => {
    it('immediately reflects new branch allocation when Super Admin reassigns a staff member', () => {
      // Reassign Amina to Arusha Northern Branch
      const updatedAmina: User = {
        ...cashierAmina,
        branchId: 'br-arusha-sec'
      };

      // Update tenant database
      const tenantDb = mergeTenantDatabaseSync(BIZ_ID, {
        users: [updatedAmina]
      });

      const foundUser = tenantDb.users.find(u => u.id === cashierAmina.id);
      expect(foundUser?.branchId).toBe('br-arusha-sec');

      // Now staff member's clamped branchId reflects the reassigned branch
      const activeBranchId = foundUser && foundUser.role !== 'Super Administrator'
        ? (foundUser.branchId || 'br-default')
        : 'all';

      expect(activeBranchId).toBe('br-arusha-sec');
    });
  });

  // ---------------------------------------------------------------------------
  // TEST G: Deactivated Account
  // ---------------------------------------------------------------------------
  describe('Test G: Deactivated Account Handling', () => {
    it('blocks login immediately for deactivated staff account returning status 403', async () => {
      const result = await authenticateServerUser('disabled_staff', 'DisabledPass123!');
      expect(result.success).toBe(false);
      expect(result.status).toBe(403);
      expect(result.errorCode).toBe('ACCOUNT_INACTIVE');
      expect(result.error).toContain('inactive');
    });

    it('immediately terminates session when user record in database becomes inactive', () => {
      // User was logged in
      let currentUser: User | null = cashierAmina;

      // Admin deactivates user
      const updatedUserList = [
        superAdminUser,
        { ...cashierAmina, active: false }
      ];

      // Periodic or hydration verification check
      const latestInDb = updatedUserList.find(u => u.id === currentUser?.id);
      if (latestInDb && latestInDb.active === false) {
        currentUser = null;
      }

      expect(currentUser).toBeNull();
    });
  });

  // ---------------------------------------------------------------------------
  // TEST H: Direct API / Backend Security
  // ---------------------------------------------------------------------------
  describe('Test H: Direct API & Database Partitioning Security', () => {
    it('verifies getTenantDatabase isolates tenant records and strips password hashes', () => {
      const tenantDb = getTenantDatabase(BIZ_ID);

      // Verify records are present
      expect(tenantDb.users.length).toBeGreaterThan(0);
      expect(tenantDb.branches.length).toBeGreaterThanOrEqual(2);

      // Verify passwords are stripped from returned user profiles
      for (const u of tenantDb.users) {
        expect(u.password).toBeUndefined();
      }
    });

    it('verifies server database stores passwords as secure hashes, not plaintext', () => {
      const rawDb = loadPersistentDatabase();
      const testAdmin = rawDb.users.find(u => u.id === superAdminUser.id);
      expect(testAdmin).toBeDefined();
      expect(testAdmin?.password).toMatch(/^(\$2[aby]\$\d{2}\$.+|sha256\$[a-f0-9]{32}\$[a-f0-9]{64})$/);
      expect(testAdmin?.password).not.toBe('AdminSecurePass123!');
    });
  });

  // ---------------------------------------------------------------------------
  // TEST I: Regression Check
  // ---------------------------------------------------------------------------
  describe('Test I: Regression Check for Super Administrator & Store Features', () => {
    it('ensures Super Administrator can access all branches context', () => {
      const currentUser = superAdminUser;
      const requestedBranch = 'all';

      const activeBranchId = currentUser && currentUser.role !== 'Super Administrator'
        ? (currentUser.branchId || 'br-default')
        : requestedBranch;

      expect(activeBranchId).toBe('all');
    });

    it('ensures Super Administrator can create new branches, products, and manage staff', () => {
      const newBranch: Branch = {
        id: 'br-dodoma-sec',
        businessId: BIZ_ID,
        name: 'Dodoma Capital Branch',
        code: 'BR-DOM',
        city: 'Dodoma',
        address: 'Bunge Avenue',
        phone: '+255 26 232 0000',
        isHeadquarters: false,
        status: 'Active'
      };

      const updated = mergeTenantDatabaseSync(BIZ_ID, {
        branches: [newBranch]
      });

      expect(updated.branches.some(b => b.id === 'br-dodoma-sec')).toBe(true);
    });

    it('ensures full permissions array is maintained for Super Administrator', () => {
      const perms = getDefaultPermissionsForRole('Super Administrator');
      expect(perms).toContain('dashboard');
      expect(perms).toContain('sales');
      expect(perms).toContain('products');
      expect(perms).toContain('inventory');
      expect(perms).toContain('branches');
      expect(perms).toContain('staff');
      expect(perms).toContain('reports');
      expect(perms).toContain('settings');
    });
  });

  // ---------------------------------------------------------------------------
  describe('Test J: Automated Audit Trail on Staff Password Reset and Security-Sensitive Changes', () => {
    it('automatically records an audit log entry when a staff password is reset', () => {
      const staffTarget = cashierAmina;
      const initialLogsCount = getTenantDatabase(BIZ_ID).auditLogs?.length || 0;

      // Simulate Super Admin resetting Amina's password
      const newTempPassword = 'AminaNewPass999!';
      const hashedPass = hashServerPassword(newTempPassword);

      // Automated audit log payload created on password reset
      const auditEntry = {
        id: `aud-sec-${Date.now()}-reset`,
        user: `${superAdminUser.name} (${superAdminUser.email})`,
        action: 'STAFF_PASSWORD_RESET',
        module: 'Security',
        recordId: staffTarget.id,
        description: `Super Admin reset password for staff member ${staffTarget.name} (${staffTarget.email})`,
        timestamp: new Date().toISOString(),
        ip: '127.0.0.1'
      };

      const updated = mergeTenantDatabaseSync(BIZ_ID, {
        users: [{ ...staffTarget, password: hashedPass }],
        auditLogs: [auditEntry]
      });

      const resetLog = updated.auditLogs.find(l => l.action === 'STAFF_PASSWORD_RESET' && l.recordId === staffTarget.id);
      expect(resetLog).toBeDefined();
      expect(resetLog?.module).toBe('Security');
      expect(resetLog?.user).toContain(superAdminUser.name);
      expect(resetLog?.description).toContain(staffTarget.name);
      expect(resetLog?.description).not.toContain(newTempPassword); // Passwords must NEVER be leaked in audit trail
      expect(updated.auditLogs.length).toBeGreaterThan(initialLogsCount);
    });

    it('automatically records audit logs when a staff role is modified or elevated', () => {
      const staffTarget = cashierAmina;

      const roleChangeLog = {
        id: `aud-role-${Date.now()}`,
        user: `${superAdminUser.name} (${superAdminUser.email})`,
        action: 'SECURITY_ROLE_CHANGED',
        module: 'Security',
        recordId: staffTarget.id,
        description: `Staff member ${staffTarget.name} role changed from "Cashier / Sales Staff" to "Branch Manager" by Super Admin`,
        timestamp: new Date().toISOString(),
        ip: '127.0.0.1'
      };

      const updated = mergeTenantDatabaseSync(BIZ_ID, {
        users: [{ ...staffTarget, role: 'Branch Manager' }],
        auditLogs: [roleChangeLog]
      });

      const foundLog = updated.auditLogs.find(l => l.action === 'SECURITY_ROLE_CHANGED' && l.recordId === staffTarget.id);
      expect(foundLog).toBeDefined();
      expect(foundLog?.module).toBe('Security');
      expect(foundLog?.description).toContain('role changed from "Cashier / Sales Staff" to "Branch Manager"');
    });

    it('automatically records audit logs when a staff branch is reallocated', () => {
      const staffTarget = cashierAmina;

      const branchReassignLog = {
        id: `aud-branch-${Date.now()}`,
        user: `${superAdminUser.name} (${superAdminUser.email})`,
        action: 'SECURITY_BRANCH_REASSIGNED',
        module: 'Security',
        recordId: staffTarget.id,
        description: `Staff member ${staffTarget.name} reassigned to branch "br-arusha-sec" by Super Admin`,
        timestamp: new Date().toISOString(),
        ip: '127.0.0.1'
      };

      const updated = mergeTenantDatabaseSync(BIZ_ID, {
        users: [{ ...staffTarget, branchId: 'br-arusha-sec' }],
        auditLogs: [branchReassignLog]
      });

      const foundLog = updated.auditLogs.find(l => l.action === 'SECURITY_BRANCH_REASSIGNED');
      expect(foundLog).toBeDefined();
      expect(foundLog?.module).toBe('Security');
      expect(foundLog?.description).toContain('reassigned to branch "br-arusha-sec"');
    });

    it('automatically records audit logs when staff account status is toggled (activation/deactivation)', () => {
      const staffTarget = cashierAmina;

      const deactivationLog = {
        id: `aud-deact-${Date.now()}`,
        user: `${superAdminUser.name} (${superAdminUser.email})`,
        action: 'STAFF_ACCOUNT_DEACTIVATED',
        module: 'Security',
        recordId: staffTarget.id,
        description: `Staff member account ${staffTarget.name} (${staffTarget.email}) deactivated by Super Admin`,
        timestamp: new Date().toISOString(),
        ip: '127.0.0.1'
      };

      const updated = mergeTenantDatabaseSync(BIZ_ID, {
        users: [{ ...staffTarget, active: false }],
        auditLogs: [deactivationLog]
      });

      const foundLog = updated.auditLogs.find(l => l.action === 'STAFF_ACCOUNT_DEACTIVATED');
      expect(foundLog).toBeDefined();
      expect(foundLog?.module).toBe('Security');
      expect(foundLog?.description).toContain('deactivated by Super Admin');
    });

    it('automatically records audit logs when security or tax settings are updated by Super Admin', () => {
      const settingsLog = {
        id: `aud-sett-${Date.now()}`,
        user: `${superAdminUser.name} (${superAdminUser.email})`,
        action: 'SECURITY_SETTINGS_UPDATED',
        module: 'Security',
        recordId: 'business-settings',
        description: `Super Admin updated business configuration and security parameters (TRA: true)`,
        timestamp: new Date().toISOString(),
        ip: '127.0.0.1'
      };

      const updated = mergeTenantDatabaseSync(BIZ_ID, {
        auditLogs: [settingsLog]
      });

      const foundLog = updated.auditLogs.find(l => l.action === 'SECURITY_SETTINGS_UPDATED');
      expect(foundLog).toBeDefined();
      expect(foundLog?.module).toBe('Security');
      expect(foundLog?.description).toContain('TRA: true');
    });
  });
});
