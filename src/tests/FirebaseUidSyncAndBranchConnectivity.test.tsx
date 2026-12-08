import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockSecondaryUser = { uid: 'fb-staff-uid-777', email: 'asha.cashier@milemarket.co.tz' };
const mockSecondaryAuth = { name: 'secondary-auth' };
const mockSecondaryApp = { name: 'staff-provisioner-mock' };

const {
  mockStore,
  batchCommitMock,
  httpsCallableMock,
  createUserMock,
  secondarySignOutMock,
  deleteAppMock
} = vi.hoisted(() => {
  return {
    mockStore: new Map<string, any>(),
    batchCommitMock: vi.fn(),
    httpsCallableMock: vi.fn(),
    createUserMock: vi.fn(),
    secondarySignOutMock: vi.fn(),
    deleteAppMock: vi.fn()
  };
});

vi.mock('firebase/app', async importOriginal => {
  const actual = await importOriginal<typeof import('firebase/app')>();
  return {
    ...actual,
    initializeApp: vi.fn(() => mockSecondaryApp),
    deleteApp: deleteAppMock.mockResolvedValue(undefined)
  };
});

vi.mock('firebase/auth', async importOriginal => {
  const actual = await importOriginal<typeof import('firebase/auth')>();
  return {
    ...actual,
    getAuth: vi.fn(() => mockSecondaryAuth),
    setPersistence: vi.fn().mockResolvedValue(undefined),
    createUserWithEmailAndPassword: createUserMock,
    updateProfile: vi.fn().mockResolvedValue(undefined),
    signOut: secondarySignOutMock.mockResolvedValue(undefined)
  };
});

vi.mock('firebase/functions', async importOriginal => {
  const actual = await importOriginal<typeof import('firebase/functions')>();
  return {
    ...actual,
    getFunctions: vi.fn(() => ({})),
    httpsCallable: vi.fn(() => httpsCallableMock)
  };
});

vi.mock('../firebase', () => {
  const makeDocRef = (collectionName: string, ...rest: string[]) => {
    const path = [collectionName, ...rest].join('/');
    return { path, id: rest[rest.length - 1] || collectionName };
  };

  const mockApp = { name: '[DEFAULT]' };
  const mockAuth = {
    currentUser: {
      uid: 'super-admin-uid-001',
      displayName: 'Amina Mohamed',
      email: 'aminamohameditza@gmail.com',
      emailVerified: true,
      getIdToken: vi.fn().mockResolvedValue('mock-id-token')
    }
  };
  const mockDb = {};

  return {
    app: mockApp,
    auth: mockAuth,
    db: mockDb,
    getFirebaseApp: () => mockApp,
    getFirebaseAuth: () => mockAuth,
    getFirebaseDb: () => mockDb,
    ensureFirebaseAuthReady: vi.fn(async () => mockAuth.currentUser),
    login: vi.fn(),
    signOut: vi.fn().mockResolvedValue(undefined),
    doc: vi.fn((_db, collectionName, ...rest) => makeDocRef(collectionName, ...rest)),
    collection: vi.fn((_db, ...segments) => ({ path: segments.join('/'), id: segments[segments.length - 1] })),
    query: vi.fn((ref) => ref),
    where: vi.fn(() => ({})),
    getDoc: vi.fn(async (docRef: any) => {
      const data = mockStore.get(docRef.path);
      return {
        id: docRef.id,
        exists: () => Boolean(data),
        data: () => data
      };
    }),
    getDocs: vi.fn(async (colRef: any) => {
      const prefix = `${colRef.path}/`;
      const docs: any[] = [];
      for (const [k, v] of mockStore.entries()) {
        if (k.startsWith(prefix) && !k.slice(prefix.length).includes('/')) {
          docs.push({
            id: k.slice(prefix.length),
            data: () => v
          });
        }
      }
      return {
        empty: docs.length === 0,
        docs,
        forEach: (cb: (d: any) => void) => docs.forEach(cb)
      };
    }),
    setDoc: vi.fn(async (docRef: any, data: any, options?: any) => {
      if (options?.merge && mockStore.has(docRef.path)) {
        mockStore.set(docRef.path, { ...mockStore.get(docRef.path), ...data });
      } else {
        mockStore.set(docRef.path, data);
      }
    }),
    deleteDoc: vi.fn(async (docRef: any) => {
      mockStore.delete(docRef.path);
    }),
    writeBatch: vi.fn(() => {
      const ops: Array<{ type: 'set'; path: string; data: any; merge?: boolean }> = [];
      return {
        set: (docRef: any, data: any, opts?: any) => {
          ops.push({ type: 'set', path: docRef.path, data, merge: opts?.merge });
        },
        commit: async () => {
          await batchCommitMock(ops);
          for (const op of ops) {
            if (op.merge && mockStore.has(op.path)) {
              mockStore.set(op.path, { ...mockStore.get(op.path), ...op.data });
            } else {
              mockStore.set(op.path, op.data);
            }
          }
        }
      };
    })
  };
});

import {
  createStaffAccountViaCloudFunction,
  reconcileUserCategoriesInFirestore
} from '../services/firebaseStaffProvisioning';
import { staffLogin, resetAuthRateLimit } from '../services/staffAuthService';
import {
  classifySyncError,
  fetchServerDatabaseStateDetailed,
  syncBranchImmediately
} from '../services/dbPersistenceClient';
import * as supabaseLib from '../lib/supabaseClient';

describe('Firebase UID Synchronization, Staff Provisioning & Live Branch Sync', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    mockStore.clear();
    batchCommitMock.mockReset().mockResolvedValue(undefined);
    httpsCallableMock.mockReset().mockRejectedValue({ code: 'functions/not-found', message: 'Not deployed in test' });
    createUserMock.mockReset().mockResolvedValue({ user: mockSecondaryUser });
    secondarySignOutMock.mockReset().mockResolvedValue(undefined);
    deleteAppMock.mockReset().mockResolvedValue(undefined);
    resetAuthRateLimit();
    localStorage.clear();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('1. createStaffAccountViaCloudFunction creates Auth user on isolated secondary app + atomically syncs all Firestore collections without signing out Super Admin', async () => {
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ success: false, errorCode: 'FIREBASE_ADMIN_UNAVAILABLE' }), {
        status: 501,
        headers: { 'Content-Type': 'application/json' }
      })
    ) as typeof fetch;

    const fb = await import('../firebase');
    const primaryAdminBefore = fb.getFirebaseAuth().currentUser?.uid;

    const res = await createStaffAccountViaCloudFunction({
      email: 'asha.cashier@milemarket.co.tz',
      password: 'StaffPass2026!',
      fullName: 'Asha Cashier',
      role: 'Cashier / Sales Staff',
      organizationId: 'biz-mile-01',
      businessId: 'biz-mile-01',
      branchId: 'br-main-hq',
      department: 'Sales & POS',
      phone: '+255712000111'
    });

    expect(res.success).toBe(true);
    expect(res.uid).toBe('fb-staff-uid-777');
    expect(fb.getFirebaseAuth().currentUser?.uid).toBe(primaryAdminBefore);
    expect(fb.signOut).not.toHaveBeenCalled();
    expect(secondarySignOutMock).toHaveBeenCalled();
    expect(deleteAppMock).toHaveBeenCalled();

    const userCat = mockStore.get('user_categories/fb-staff-uid-777');
    const userDoc = mockStore.get('users/fb-staff-uid-777');
    const staffDoc = mockStore.get('staff/fb-staff-uid-777');
    const orgStaffDoc = mockStore.get('organizations/biz-mile-01/staff/fb-staff-uid-777');

    expect(userCat).toBeDefined();
    expect(userCat.uid).toBe('fb-staff-uid-777');
    expect(userCat.role).toBe('Cashier / Sales Staff');
    expect(userCat.isActive).toBe(true);
    expect(userCat.accountStatus).toBe('Active');
    expect(userCat.branchId).toBe('br-main-hq');

    expect(userDoc.status).toBe('Active');
    expect(userDoc.active).toBe(true);
    expect(userDoc.isActive).toBe(true);
    expect(staffDoc.status).toBe('Active');
    expect(staffDoc.active).toBe(true);

    const sysLogs = Array.from(mockStore.entries()).filter(([k]) => k.startsWith('system_audit_logs/'));
    expect(sysLogs.length).toBeGreaterThanOrEqual(1);
    expect(sysLogs[0][1].action).toBe('STAFF_REGISTERED');
    expect(sysLogs[0][1].targetUid).toBe('fb-staff-uid-777');

    for (const d of [userCat, userDoc, staffDoc, orgStaffDoc]) {
      expect(d).toBeDefined();
      expect(d.password).toBeUndefined();
      expect(d.passwordHash).toBeUndefined();
    }
  });

  it('2. createStaffAccountViaCloudFunction returns FIRESTORE_SYNC_FAILED if Firestore batch commit fails instead of faking success', async () => {
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ success: false, errorCode: 'FIREBASE_ADMIN_UNAVAILABLE' }), {
        status: 501,
        headers: { 'Content-Type': 'application/json' }
      })
    ) as typeof fetch;

    batchCommitMock.mockRejectedValueOnce(new Error('Missing or insufficient permissions'));

    const res = await createStaffAccountViaCloudFunction({
      email: 'fail.sync@milemarket.co.tz',
      password: 'StaffPass2026!',
      fullName: 'Fail Sync',
      role: 'Accountant',
      organizationId: 'biz-mile-01'
    });

    expect(res.success).toBe(false);
    expect(res.errorCode).toBe('FIRESTORE_SYNC_FAILED');
    expect(res.error).toContain('insufficient permissions');
  });

  it('3. staffLogin rejects UID mismatch in user_categories/{uid} with UID_MISMATCH and signs out Firebase user', async () => {
    const fb = await import('../firebase');
    vi.spyOn(supabaseLib, 'isSupabaseConfigured').mockReturnValue(false);

    mockStore.set('user_categories/fb-staff-uid-777', {
      uid: 'wrong-legacy-uid-999',
      email: 'asha.cashier@milemarket.co.tz',
      fullName: 'Asha Cashier',
      role: 'Cashier / Sales Staff',
      isActive: true,
      accountStatus: 'Active'
    });

    (fb.login as any).mockResolvedValueOnce({
      uid: 'fb-staff-uid-777',
      email: 'asha.cashier@milemarket.co.tz',
      emailVerified: true
    });

    const res = await staffLogin('asha.cashier@milemarket.co.tz', 'StaffPass2026!', []);
    expect(res.success).toBe(false);
    expect(res.errorCode).toBe('UID_MISMATCH');
    expect(fb.signOut).toHaveBeenCalled();
  });

  it('4. reconcileUserCategoriesInFirestore backfills valid UID profiles while flagging mismatches and legacy records missing Firebase Auth UID', async () => {
    mockStore.set('users/fb-valid-no-cat', {
      uid: 'fb-valid-no-cat',
      firebaseUid: 'fb-valid-no-cat',
      name: 'Grace Storekeeper',
      email: 'grace@milemarket.co.tz',
      role: 'Storekeeper',
      branchId: 'br-main-hq',
      active: true
    });
    mockStore.set('user_categories/fb-already-ok', {
      uid: 'fb-already-ok',
      fullName: 'Ok Staff',
      email: 'ok@milemarket.co.tz',
      role: 'Sales Manager',
      isActive: true
    });
    mockStore.set('user_categories/fb-mismatch-doc', {
      uid: 'different-uid',
      fullName: 'Mismatch User',
      email: 'mismatch@milemarket.co.tz',
      role: 'Accountant'
    });

    const report = await reconcileUserCategoriesInFirestore({
      organizationId: 'biz-mile-01',
      localUsers: [
        {
          id: 'usr-legacy-no-auth',
          businessId: 'biz-mile-01',
          name: 'Legacy Local Only',
          email: 'legacy@milemarket.co.tz',
          role: 'Cashier / Sales Staff',
          active: true,
          permissions: ['sales'],
          createdAt: '2026-01-01T00:00:00.000Z'
        }
      ]
    });

    expect(report.fixedCount).toBeGreaterThanOrEqual(1);
    expect(report.alreadyValidCount).toBe(1);
    expect(report.uidMismatches.some(m => m.docId === 'fb-mismatch-doc')).toBe(true);
    expect(report.missingAuthUsers.some(u => u.email === 'legacy@milemarket.co.tz')).toBe(true);
    expect(mockStore.get('user_categories/fb-valid-no-cat')?.role).toBe('Storekeeper');
  });

  it('5. classifySyncError, fetchServerDatabaseStateDetailed & syncBranchImmediately categorize sync outcomes and write branches without Supabase dependency', async () => {
    expect(classifySyncError(new TypeError('Failed to fetch')).category).toBe('network_error');
    expect(classifySyncError({ status: 401, message: 'Unauthorized' }).category).toBe('auth_error');
    expect(classifySyncError({ status: 403, code: 'permission-denied', message: 'Missing or insufficient permissions' }).category).toBe('permission_denied');
    expect(classifySyncError({ status: 404, message: 'Not Found' }).category).toBe('missing_endpoint');
    expect(classifySyncError({ status: 500, message: 'Internal Error' }).category).toBe('server_error');

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/branches')) {
        return new Response(
          JSON.stringify({
            success: true,
            branch: { id: 'br-mwanza-live', businessId: 'biz-mile-01', name: 'Mwanza Branch', code: 'BR-MWZ', city: 'Mwanza', address: 'Nyerere Rd', phone: '', isHeadquarters: false, status: 'Active' }
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/api/db/state')) {
        return new Response(
          JSON.stringify({
            success: true,
            db: { branches: [{ id: 'br-mwanza-live', businessId: 'biz-mile-01', name: 'Mwanza Branch', code: 'BR-MWZ', city: 'Mwanza', address: '', phone: '', isHeadquarters: false, status: 'Active' }], users: [], customers: [], suppliers: [], categories: [], products: [], inventoryTransactions: [], orders: [], payments: [], expenses: [], notifications: [], auditLogs: [], settings: {} }
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ success: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }) as typeof fetch;

    const branchSync = await syncBranchImmediately('biz-mile-01', {
      id: 'br-mwanza-live',
      businessId: 'biz-mile-01',
      name: 'Mwanza Branch',
      code: 'BR-MWZ',
      city: 'Mwanza',
      address: 'Nyerere Rd',
      phone: '',
      isHeadquarters: false,
      status: 'Active'
    });

    expect(branchSync.firestoreOk).toBe(true);
    expect(branchSync.serverOk).toBe(true);
    expect(mockStore.get('businesses/biz-mile-01/branches/br-mwanza-live')?.name).toBe('Mwanza Branch');

    const detailedState = await fetchServerDatabaseStateDetailed('biz-mile-01');
    expect(detailedState.ok).toBe(true);
    expect(detailedState.data?.branches?.[0]?.id).toBe('br-mwanza-live');
  });
});
