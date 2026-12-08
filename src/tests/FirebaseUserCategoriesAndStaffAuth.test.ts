import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  syncStaffToFirestore,
  updateStaffStatusInFirestore,
  updateStaffPermissionsInFirestore,
  deleteStaffFromFirestore,
  logSystemActivity
} from '../services/firebaseStaffProvisioning';
import { staffLogin } from '../services/staffAuthService';
import { User } from '../types/erp';

// Mock Firebase functions
vi.mock('../firebase', () => {
  const store = new Map<string, any>();
  const appObj = { name: '[DEFAULT]' };
  const authObj = {
    currentUser: {
      uid: 'super-admin-uid-123',
      displayName: 'Super Admin Amina',
      email: 'aminamohameditza@gmail.com'
    }
  };
  const dbObj = {};
  return {
    app: appObj,
    auth: authObj,
    db: dbObj,
    getFirebaseApp: () => appObj,
    getFirebaseAuth: () => authObj,
    getFirebaseDb: () => dbObj,
    ensureFirebaseAuthReady: vi.fn(async () => authObj.currentUser),
    login: vi.fn(),
    signOut: vi.fn().mockResolvedValue(undefined),
    doc: vi.fn((_db, collectionName, ...rest) => {
      const path = [collectionName, ...rest].join('/');
      return { path, id: rest[rest.length - 1] };
    }),
    collection: vi.fn((_db, collectionName) => ({ id: collectionName })),
    getDoc: vi.fn(async (docRef) => {
      const data = store.get(docRef.path);
      return {
        exists: () => Boolean(data),
        data: () => data
      };
    }),
    setDoc: vi.fn(async (docRef, data, options) => {
      if (options?.merge && store.has(docRef.path)) {
        store.set(docRef.path, { ...store.get(docRef.path), ...data });
      } else {
        store.set(docRef.path, data);
      }
    }),
    deleteDoc: vi.fn(async (docRef) => {
      store.delete(docRef.path);
    }),
    __store: store
  };
});

describe('Firebase Staff Provisioning, user_categories & system_audit_logs', () => {
  let mockStore: Map<string, any>;

  beforeEach(async () => {
    const fb = await import('../firebase');
    mockStore = (fb as any).__store;
    mockStore.clear();
  });

  const sampleStaff: User = {
    id: 'staff-uid-999',
    uid: 'staff-uid-999',
    firebaseUid: 'staff-uid-999',
    name: 'Juma Rashid',
    email: 'juma.rashid@milemarket.co.tz',
    role: 'Cashier / Sales Staff',
    active: true,
    status: 'Active',
    department: 'Sales & POS',
    branchId: 'br-kariakoo',
    phone: '+255712345678',
    permissions: ['dashboard', 'sales', 'orders'],
    authProvider: 'firebase',
    createdAt: '2026-11-28T00:00:00.000Z'
  };

  it('syncStaffToFirestore populates user_categories/{uid} with all required fields', async () => {
    await syncStaffToFirestore({
      organizationId: 'biz-test-01',
      staff: sampleStaff,
      createdByUid: 'super-admin-uid-123',
      createdByName: 'Super Admin Amina'
    });

    const userCatDoc = mockStore.get('user_categories/staff-uid-999');
    expect(userCatDoc).toBeDefined();
    expect(userCatDoc.uid).toBe('staff-uid-999');
    expect(userCatDoc.fullName).toBe('Juma Rashid');
    expect(userCatDoc.email).toBe('juma.rashid@milemarket.co.tz');
    expect(userCatDoc.role).toBe('Cashier / Sales Staff');
    expect(userCatDoc.category).toBe('Cashier / Sales Staff');
    expect(userCatDoc.department).toBe('Sales & POS');
    expect(userCatDoc.branchId).toBe('br-kariakoo');
    expect(userCatDoc.accountStatus).toBe('Active');
    expect(userCatDoc.isActive).toBe(true);
    expect(userCatDoc.createdBy).toBe('super-admin-uid-123');
    expect(userCatDoc.createdAt).toBe('2026-11-28T00:00:00.000Z');
    expect(userCatDoc.updatedAt).toBeDefined();
  });

  it('logSystemActivity records audit logs into system_audit_logs collection', async () => {
    await logSystemActivity('STAFF_REGISTERED', 'staff-uid-999', 'Super Admin registered staff member Juma Rashid');

    // Find entry in mockStore under system_audit_logs
    let foundLog: any = null;
    for (const [key, val] of mockStore.entries()) {
      if (key.startsWith('system_audit_logs/')) {
        foundLog = val;
        break;
      }
    }

    expect(foundLog).toBeDefined();
    expect(foundLog.action).toBe('STAFF_REGISTERED');
    expect(foundLog.targetUid).toBe('staff-uid-999');
    expect(foundLog.actorUid).toBe('super-admin-uid-123');
    expect(foundLog.actorEmail).toBe('aminamohameditza@gmail.com');
    expect(foundLog.description).toContain('Juma Rashid');
    expect(foundLog.timestamp).toBeDefined();
  });

  it('updateStaffStatusInFirestore updates user_categories and logs activity', async () => {
    // Initial sync
    await syncStaffToFirestore({
      organizationId: 'biz-test-01',
      staff: sampleStaff
    });

    // Suspend staff
    await updateStaffStatusInFirestore({
      organizationId: 'biz-test-01',
      staffUid: 'staff-uid-999',
      status: 'Suspended'
    });

    const userCatDoc = mockStore.get('user_categories/staff-uid-999');
    expect(userCatDoc.accountStatus).toBe('Suspended');
    expect(userCatDoc.isActive).toBe(false);

    // Verify audit log created
    let statusLog: any = null;
    for (const [key, val] of mockStore.entries()) {
      if (key.startsWith('system_audit_logs/') && val.action === 'STAFF_STATUS_UPDATED') {
        statusLog = val;
        break;
      }
    }
    expect(statusLog).toBeDefined();
    expect(statusLog.description).toContain('Suspended');
  });

  it('deleteStaffFromFirestore removes user_categories/{uid} and logs activity', async () => {
    await syncStaffToFirestore({
      organizationId: 'biz-test-01',
      staff: sampleStaff
    });

    expect(mockStore.has('user_categories/staff-uid-999')).toBe(true);

    await deleteStaffFromFirestore({
      organizationId: 'biz-test-01',
      staffUid: 'staff-uid-999'
    });

    expect(mockStore.has('user_categories/staff-uid-999')).toBe(false);

    let deleteLog: any = null;
    for (const [key, val] of mockStore.entries()) {
      if (key.startsWith('system_audit_logs/') && val.action === 'STAFF_DELETED') {
        deleteLog = val;
        break;
      }
    }
    expect(deleteLog).toBeDefined();
  });

  it('syncStaffToFirestore never stores plaintext passwords or hashes in Firestore', async () => {
    const staffWithPassword: User = {
      ...sampleStaff,
      password: 'SuperSecretPassword123!'
    };

    await syncStaffToFirestore({
      organizationId: 'biz-test-01',
      staff: staffWithPassword,
      createdByUid: 'super-admin-uid-123',
      createdByName: 'Super Admin Amina'
    });

    const userCatDoc = mockStore.get('user_categories/staff-uid-999');
    const userDoc = mockStore.get('users/staff-uid-999');
    const orgStaffDoc = mockStore.get('organizations/biz-test-01/staff/staff-uid-999');

    for (const d of [userCatDoc, userDoc, orgStaffDoc]) {
      expect(d).toBeDefined();
      expect(d.password).toBeUndefined();
      expect(d.passwordHash).toBeUndefined();
    }
  });

  it('staffLogin blocks deactivated staff account with ACCOUNT_INACTIVE', async () => {
    const inactiveStaff: User = {
      ...sampleStaff,
      active: false,
      status: 'Suspended',
      password: 'validPass123'
    };

    const res = await staffLogin('juma.rashid@milemarket.co.tz', 'validPass123', [inactiveStaff]);
    expect(res.success).toBe(false);
    expect(res.errorCode).toBe('ACCOUNT_INACTIVE');
  });

  it('staffLogin rejects Firebase-authenticated user missing from user_categories with MISSING_USER_CATEGORY', async () => {
    const fb = await import('../firebase');
    const supabaseLib = await import('../lib/supabaseClient');
    vi.spyOn(supabaseLib, 'isSupabaseConfigured').mockReturnValue(false);

    (fb.login as any).mockResolvedValueOnce({
      uid: 'orphan-firebase-uid',
      email: 'orphan@milemarket.co.tz',
      emailVerified: true
    });

    const res = await staffLogin('orphan@milemarket.co.tz', 'validPass123', []);
    expect(res.success).toBe(false);
    expect(res.errorCode).toBe('MISSING_USER_CATEGORY');
    expect(fb.signOut).toHaveBeenCalled();
  });

  it('staffLogin succeeds with active user_categories/{uid}, resolves role/department, and logs STAFF_LOGIN without writing user_categories', async () => {
    const fb = await import('../firebase');
    const supabaseLib = await import('../lib/supabaseClient');
    vi.spyOn(supabaseLib, 'isSupabaseConfigured').mockReturnValue(false);

    // Seed user_categories/{uid} as created by Super Admin
    await syncStaffToFirestore({
      organizationId: 'biz-test-01',
      staff: sampleStaff,
      createdByUid: 'super-admin-uid-123'
    });

    // Clear setDoc call history after provisioning so we can verify staffLogin does NOT write user_categories
    (fb.setDoc as any).mockClear();
    // Simulate staff session on Firebase Auth
    (fb.getFirebaseAuth() as any).currentUser = {
      uid: 'staff-uid-999',
      email: 'juma.rashid@milemarket.co.tz',
      emailVerified: true
    };
    (fb.login as any).mockResolvedValueOnce({
      uid: 'staff-uid-999',
      email: 'juma.rashid@milemarket.co.tz',
      emailVerified: true
    });

    const res = await staffLogin('juma.rashid@milemarket.co.tz', 'validPass123', []);
    expect(res.success).toBe(true);
    expect(res.user?.uid).toBe('staff-uid-999');
    expect(res.user?.role).toBe('Cashier / Sales Staff');
    expect(res.user?.department).toBe('Sales & POS');
    expect(res.user?.branchId).toBe('br-kariakoo');

    // Verify staffLogin did NOT attempt to write to user_categories/{uid}
    const setDocPaths = (fb.setDoc as any).mock.calls.map((c: any[]) => c[0]?.path);
    expect(setDocPaths).not.toContain('user_categories/staff-uid-999');

    // Verify STAFF_LOGIN was written to system_audit_logs
    let loginLog: any = null;
    for (const [key, val] of mockStore.entries()) {
      if (key.startsWith('system_audit_logs/') && val.action === 'STAFF_LOGIN') {
        loginLog = val;
        break;
      }
    }
    expect(loginLog).toBeDefined();
    expect(loginLog.targetUid).toBe('staff-uid-999');

    // Restore admin currentUser for subsequent tests
    (fb.getFirebaseAuth() as any).currentUser = {
      uid: 'super-admin-uid-123',
      displayName: 'Super Admin Amina',
      email: 'aminamohameditza@gmail.com'
    };
  });

  it('staffLogin blocks Firebase-authenticated user whose user_categories/{uid} is Suspended', async () => {
    const fb = await import('../firebase');
    const supabaseLib = await import('../lib/supabaseClient');
    vi.spyOn(supabaseLib, 'isSupabaseConfigured').mockReturnValue(false);

    await syncStaffToFirestore({
      organizationId: 'biz-test-01',
      staff: sampleStaff
    });
    await updateStaffStatusInFirestore({
      organizationId: 'biz-test-01',
      staffUid: 'staff-uid-999',
      status: 'Suspended'
    });

    (fb.login as any).mockResolvedValueOnce({
      uid: 'staff-uid-999',
      email: 'juma.rashid@milemarket.co.tz',
      emailVerified: true
    });

    const res = await staffLogin('juma.rashid@milemarket.co.tz', 'validPass123', []);
    expect(res.success).toBe(false);
    expect(res.errorCode).toBe('ACCOUNT_SUSPENDED');
    expect(fb.signOut).toHaveBeenCalled();
  });

  it('staffLogin recovers and self-heals user_categories/{uid} when staff/{uid} exists', async () => {
    const fb = await import('../firebase');
    const supabaseLib = await import('../lib/supabaseClient');
    vi.spyOn(supabaseLib, 'isSupabaseConfigured').mockReturnValue(false);

    mockStore.set('staff/staff-uid-recover', {
      uid: 'staff-uid-recover',
      id: 'staff-uid-recover',
      fullName: 'Neema Mwamba',
      name: 'Neema Mwamba',
      email: 'neema@milemarket.co.tz',
      role: 'Sales Manager',
      department: 'Sales & POS',
      branchId: 'br-kariakoo',
      organizationId: 'biz-test-01',
      businessId: 'biz-test-01',
      status: 'Active',
      active: true
    });

    (fb.login as any).mockResolvedValueOnce({
      uid: 'staff-uid-recover',
      email: 'neema@milemarket.co.tz',
      emailVerified: false
    });

    const res = await staffLogin('neema@milemarket.co.tz', 'validPass123', []);
    expect(res.success).toBe(true);
    expect(res.user?.role).toBe('Sales Manager');
    expect(res.user?.branchId).toBe('br-kariakoo');

    const healedCat = mockStore.get('user_categories/staff-uid-recover');
    expect(healedCat).toBeDefined();
    expect(healedCat.uid).toBe('staff-uid-recover');
    expect(healedCat.role).toBe('Sales Manager');
    expect(healedCat.isActive).toBe(true);
  });

  it('staffLogin allows bootstrap Super Admin (aminamohameditza@gmail.com) and self-heals missing user_categories/{uid}', async () => {
    const fb = await import('../firebase');
    const supabaseLib = await import('../lib/supabaseClient');
    vi.spyOn(supabaseLib, 'isSupabaseConfigured').mockReturnValue(false);

    (fb.login as any).mockResolvedValueOnce({
      uid: 'amina-bootstrap-uid',
      email: 'aminamohameditza@gmail.com',
      displayName: 'Amina Mohamed',
      emailVerified: false
    });

    const res = await staffLogin('aminamohameditza@gmail.com', 'MileMarket2026!', []);
    expect(res.success).toBe(true);
    expect(res.user?.role).toBe('Super Administrator');

    const healedCat = mockStore.get('user_categories/amina-bootstrap-uid');
    expect(healedCat).toBeDefined();
    expect(healedCat.role).toBe('Super Administrator');
    expect(healedCat.email).toBe('aminamohameditza@gmail.com');
  });
});


