import { render, renderHook, act } from '@testing-library/react';
import { screen, within } from '@testing-library/dom';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ErpProvider, useErp } from '../context/ErpContext';
import { BranchesPage } from '../components/pages/BranchesPage';
import {
  createSupabaseStaffAccount,
  updateSupabaseStaffAccount,
  getDefaultPermissionsForRole
} from '../services/staffAuthService';
import {
  getTenantDatabase,
  mergeTenantDatabaseSync,
  resolveServerActor,
  saveOrRegisterStaffUser,
  hashServerPassword,
  getBaselineSeed
} from '../../server/dbPersistence';
import { Branch, User } from '../types/erp';

vi.mock('canvas-confetti', () => ({
  default: vi.fn()
}));

const mockSupabaseControl = {
  enabled: false,
  fakeClient: null as any
};

vi.mock('../lib/supabaseClient', async () => {
  const actual = await vi.importActual<typeof import('../lib/supabaseClient')>('../lib/supabaseClient');
  return {
    ...actual,
    isSupabaseConfigured: () => (mockSupabaseControl.enabled ? true : actual.isSupabaseConfigured()),
    getSupabaseClient: () => (mockSupabaseControl.enabled ? mockSupabaseControl.fakeClient : null),
    createIsolatedSupabaseClient: () => (mockSupabaseControl.enabled ? mockSupabaseControl.fakeClient : null)
  };
});

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <ErpProvider>{children}</ErpProvider>
);

function makeOkFetchMock() {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    if (url.includes('/api/rbac/staff')) {
      const parsedBody = init?.body ? JSON.parse(String(init.body)) : {};
      const staff = parsedBody.staff || {};
      return new Response(
        JSON.stringify({
          success: true,
          user: {
            ...staff,
            id: staff.id || `usr-${Date.now()}`,
            businessId: parsedBody.adminBusinessId || staff.businessId || 'biz-default',
            branchId: staff.branchId
          }
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  });
}

describe('Staff-to-Branch Assignment, Supabase FK Integrity & Full Branch Isolation', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    mockSupabaseControl.enabled = false;
    mockSupabaseControl.fakeClient = null;
    globalThis.fetch = makeOkFetchMock() as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    mockSupabaseControl.enabled = false;
    mockSupabaseControl.fakeClient = null;
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });

  // ---------------------------------------------------------------------------
  // 1. Super Admin registers staff for Branch A -> appears inside Branch A card
  // ---------------------------------------------------------------------------
  it('links newly registered staff to Branch A and renders them inside Branch A Assigned Staff list', async () => {
    let erpCtx!: ReturnType<typeof useErp>;

    const TestHarness: React.FC = () => {
      erpCtx = useErp();
      return <BranchesPage />;
    };

    render(
      <ErpProvider>
        <TestHarness />
      </ErpProvider>
    );

    await act(async () => {
      await erpCtx.saveUser({
        id: 'usr-sa-ui',
        businessId: 'biz-default',
        name: 'Amina SuperAdmin',
        email: 'amina.ui@milemarket.co.tz',
        role: 'Super Administrator',
        active: true
      });
    });

    act(() => {
      erpCtx.switchUser('usr-sa-ui');
      erpCtx.saveBranch({
        id: 'br-branch-a',
        businessId: 'biz-default',
        name: 'Branch Alpha Kariakoo',
        code: 'BR-ALP',
        city: 'Dar es Salaam',
        address: 'Kariakoo Msimbazi',
        phone: '+255 712 100 100',
        status: 'Active'
      });
      erpCtx.saveBranch({
        id: 'br-branch-b',
        businessId: 'biz-default',
        name: 'Branch Beta Arusha',
        code: 'BR-BET',
        city: 'Arusha',
        address: 'Sokoine Road',
        phone: '+255 712 200 200',
        status: 'Active'
      });
    });

    let saveRes: any;
    await act(async () => {
      saveRes = await erpCtx.saveUser({
        name: 'Zainab Cashier',
        email: 'zainab.brancha@milemarket.co.tz',
        password: 'ZainabPass2026!',
        role: 'Cashier / Sales Staff',
        branchId: 'br-branch-a',
        active: true
      });
    });

    expect(saveRes?.success).toBe(true);
    expect(saveRes?.user?.branchId).toBe('br-branch-a');

    // Locate Branch Alpha and Branch Beta cards in rendered DOM
    const branchAlphaHeading = screen.getByText('Branch Alpha Kariakoo');
    const branchAlphaCard = branchAlphaHeading.closest('div[class*="rounded-2xl"]') as HTMLElement;
    expect(branchAlphaCard).toBeTruthy();

    expect(within(branchAlphaCard).getByText('Assigned Staff')).toBeTruthy();
    expect(within(branchAlphaCard).getByText('Zainab Cashier')).toBeTruthy();
    expect(within(branchAlphaCard).getByText('Cashier / Sales Staff')).toBeTruthy();

    const branchBetaHeading = screen.getByText('Branch Beta Arusha');
    const branchBetaCard = branchBetaHeading.closest('div[class*="rounded-2xl"]') as HTMLElement;
    expect(branchBetaCard).toBeTruthy();

    expect(within(branchBetaCard).getByText('No staff assigned to this branch yet')).toBeTruthy();
    expect(within(branchBetaCard).queryByText('Zainab Cashier')).toBeNull();
  });

  // ---------------------------------------------------------------------------
  // 2. Supabase FK 23503 recovery syncs branch first & never nulls branch_id
  // ---------------------------------------------------------------------------
  it('syncs public.branches on FK 23503 and preserves branch_id on create, update, and server registration', async () => {
    const branchUpserts: any[] = [];
    const staffUpserts: any[] = [];
    const staffUpdates: any[] = [];
    let failFirstStaffUpsertWithFk = true;
    let failFirstStaffUpdateWithFk = true;

    const fakeSupabaseClient = {
      auth: {
        getSession: vi.fn().mockResolvedValue({
          data: { session: { user: { id: 'auth-admin-1' } } }
        }),
        signUp: vi.fn().mockResolvedValue({
          data: { user: { id: 'auth-staff-uid-1' } },
          error: null
        })
      },
      from: (table: string) => {
        if (table === 'branches') {
          return {
            upsert: vi.fn(async (payload: any) => {
              branchUpserts.push(payload);
              return { error: null };
            })
          };
        }
        if (table === 'staff') {
          return {
            upsert: vi.fn(async (payload: any) => {
              staffUpserts.push({ ...payload });
              if (failFirstStaffUpsertWithFk) {
                failFirstStaffUpsertWithFk = false;
                return {
                  error: {
                    code: '23503',
                    message: 'insert or update on table "staff" violates foreign key constraint "staff_branch_id_fkey"'
                  }
                };
              }
              return { error: null };
            }),
            update: vi.fn((payload: any) => {
              staffUpdates.push({ ...payload });
              return {
                eq: vi.fn(async () => {
                  if (failFirstStaffUpdateWithFk) {
                    failFirstStaffUpdateWithFk = false;
                    return {
                      error: {
                        code: '23503',
                        message: 'insert or update on table "staff" violates foreign key constraint "staff_branch_id_fkey"'
                      }
                    };
                  }
                  return { error: null };
                })
              };
            })
          };
        }
        return {
          upsert: vi.fn().mockResolvedValue({ error: null }),
          insert: vi.fn().mockResolvedValue({ error: null })
        };
      }
    };

    mockSupabaseControl.enabled = true;
    mockSupabaseControl.fakeClient = fakeSupabaseClient;

    const adminUser: User = {
      id: 'usr-sa-fk',
      businessId: 'biz-fk-test',
      name: 'Super Admin FK',
      email: 'admin.fk@milemarket.co.tz',
      role: 'Super Administrator',
      active: true,
      permissions: getDefaultPermissionsForRole('Super Administrator'),
      createdAt: new Date().toISOString()
    };

    const branchA: Branch = {
      id: 'br-branch-a',
      businessId: 'biz-fk-test',
      name: 'Branch Alpha FK',
      code: 'BR-FK-A',
      city: 'Dar es Salaam',
      address: 'Uhuru Street',
      phone: '+255 711 000 111',
      isHeadquarters: false,
      status: 'Active'
    };

    const newStaff: User = {
      id: 'usr-fk-staff-1',
      businessId: 'biz-fk-test',
      name: 'FK Recovery Staff',
      email: 'fk.staff@milemarket.co.tz',
      password: 'Password2026!',
      role: 'Cashier / Sales Staff',
      branchId: 'br-branch-a',
      active: true,
      permissions: getDefaultPermissionsForRole('Cashier / Sales Staff'),
      createdAt: new Date().toISOString()
    };

    const createRes = await createSupabaseStaffAccount(newStaff, adminUser, branchA);
    expect(createRes.success).toBe(true);
    expect(createRes.profileSynced).toBe(true);
    expect(branchUpserts.some(b => b.id === 'br-branch-a' && b.name === 'Branch Alpha FK')).toBe(true);
    expect(staffUpserts.length).toBe(2);
    // Critical: neither initial attempt nor FK retry ever nulls out branch_id
    expect(staffUpserts[0].branch_id).toBe('br-branch-a');
    expect(staffUpserts[1].branch_id).toBe('br-branch-a');

    const updateRes = await updateSupabaseStaffAccount(
      'usr-fk-staff-1',
      { businessId: 'biz-fk-test', branchId: 'br-branch-a', name: 'FK Recovery Staff Updated' },
      adminUser,
      branchA
    );
    expect(updateRes.success).toBe(true);
    expect(staffUpdates.length).toBe(2);
    expect(staffUpdates[0].branch_id).toBe('br-branch-a');
    expect(staffUpdates[1].branch_id).toBe('br-branch-a');

    // Server-side registration also preserves branchId without fallback clearing
    const seed = getBaselineSeed();
    const srvRes = await saveOrRegisterStaffUser(
      {
        businessId: 'biz-fk-test',
        name: 'Server Branch Staff',
        email: `srv.branch.${Date.now()}@milemarket.co.tz`,
        password: 'ServerPassword2026!',
        role: 'Stock Keeper',
        branchId: 'br-branch-a'
      },
      adminUser,
      seed,
      branchA
    );
    expect(srvRes.success).toBe(true);
    expect(srvRes.user?.branchId).toBe('br-branch-a');
  });

  // ---------------------------------------------------------------------------
  // 3. Frontend Branch Isolation on Staff Login + Cross-Branch Mutation Guards
  // ---------------------------------------------------------------------------
  it('automatically loads only assigned branch data on staff login and blocks cross-branch switching & mutations', async () => {
    const { result } = renderHook(() => useErp(), { wrapper });

    // Setup Super Admin and switch into Super Admin context
    await act(async () => {
      await result.current.saveUser({
        id: 'usr-sa-iso',
        businessId: 'biz-default',
        name: 'Super Admin Iso',
        email: 'sa.iso@milemarket.co.tz',
        role: 'Super Administrator',
        active: true
      });
    });

    act(() => {
      result.current.switchUser('usr-sa-iso');
      result.current.saveBranch({
        id: 'br-branch-a',
        businessId: 'biz-default',
        name: 'Branch Alpha Iso',
        code: 'BR-ISO-A',
        city: 'Dar es Salaam',
        status: 'Active'
      });
      result.current.saveBranch({
        id: 'br-branch-b',
        businessId: 'biz-default',
        name: 'Branch Beta Iso',
        code: 'BR-ISO-B',
        city: 'Mwanza',
        status: 'Active'
      });
    });

    await act(async () => {
      await result.current.saveUser({
        id: 'usr-staff-a',
        businessId: 'biz-default',
        name: 'Branch A Manager',
        email: 'staff.a@milemarket.co.tz',
        password: 'Password2026!',
        role: 'Branch Manager',
        branchId: 'br-branch-a',
        permissions: [
          'dashboard',
          'sales',
          'orders',
          'products',
          'inventory',
          'customers',
          'payments',
          'expenses',
          'reports'
        ],
        active: true
      });
      await result.current.saveUser({
        id: 'usr-staff-b',
        businessId: 'biz-default',
        name: 'Branch B Cashier',
        email: 'staff.b@milemarket.co.tz',
        password: 'Password2026!',
        role: 'Cashier / Sales Staff',
        branchId: 'br-branch-b',
        active: true
      });
    });

    // Seed Branch A and Branch B records across modules as Super Admin
    let orderAId = '';
    let orderBId = '';

    act(() => {
      result.current.saveCustomer({
        id: 'cust-iso-a',
        name: 'Customer Alpha',
        phone: '+255711111111',
        branchId: 'br-branch-a'
      });
      result.current.saveCustomer({
        id: 'cust-iso-b',
        name: 'Customer Beta',
        phone: '+255722222222',
        branchId: 'br-branch-b'
      });

      result.current.saveProduct({
        id: 'prod-iso-a',
        name: 'Sugar Alpha 1kg',
        sku: 'SUG-A',
        branchId: 'br-branch-a',
        purchasePrice: 2000,
        sellingPrice: 3000,
        quantity: 40
      });
      result.current.saveProduct({
        id: 'prod-iso-b',
        name: 'Rice Beta 5kg',
        sku: 'RIC-B',
        branchId: 'br-branch-b',
        purchasePrice: 10000,
        sellingPrice: 14000,
        quantity: 25
      });

      result.current.saveExpense({
        category: 'Utilities',
        description: 'Branch A Electricity',
        amount: 50000,
        branchId: 'br-branch-a'
      });
      result.current.saveExpense({
        category: 'Utilities',
        description: 'Branch B Water',
        amount: 35000,
        branchId: 'br-branch-b'
      });

      result.current.savePayment({
        amount: 15000,
        method: 'Cash',
        customerId: 'cust-iso-a',
        branchId: 'br-branch-a'
      });
      result.current.savePayment({
        amount: 28000,
        method: 'M-Pesa',
        customerId: 'cust-iso-b',
        branchId: 'br-branch-b'
      });
    });

    act(() => {
      result.current.setActiveBranchId('br-branch-a');
    });
    act(() => {
      const ordA = result.current.checkoutPOS(
        [{ productId: 'prod-iso-a', name: 'Sugar Alpha 1kg', quantity: 2, price: 3000 }],
        'cust-iso-a',
        0,
        'Cash'
      );
      orderAId = ordA.id;
    });

    act(() => {
      result.current.setActiveBranchId('br-branch-b');
    });
    act(() => {
      const ordB = result.current.checkoutPOS(
        [{ productId: 'prod-iso-b', name: 'Rice Beta 5kg', quantity: 1, price: 14000 }],
        'cust-iso-b',
        0,
        'Cash'
      );
      orderBId = ordB.id;
    });

    // Verify Super Admin sees ALL records across both branches when set to 'all'
    act(() => {
      result.current.setActiveBranchId('all');
    });
    expect(result.current.db.branches.some(b => b.id === 'br-branch-a')).toBe(true);
    expect(result.current.db.branches.some(b => b.id === 'br-branch-b')).toBe(true);
    expect(result.current.db.customers.some(c => c.id === 'cust-iso-a')).toBe(true);
    expect(result.current.db.customers.some(c => c.id === 'cust-iso-b')).toBe(true);
    expect(result.current.db.products.some(p => p.id === 'prod-iso-a')).toBe(true);
    expect(result.current.db.products.some(p => p.id === 'prod-iso-b')).toBe(true);
    expect(result.current.db.orders.some(o => o.id === orderAId)).toBe(true);
    expect(result.current.db.orders.some(o => o.id === orderBId)).toBe(true);

    // Switch into Staff A (assigned to br-branch-a)
    act(() => {
      result.current.switchUser('usr-staff-a');
    });

    expect(result.current.currentUser?.id).toBe('usr-staff-a');
    expect(result.current.activeBranchId).toBe('br-branch-a');

    // Attempt to switch to Branch B or 'all' -> must be blocked and remain on Branch A
    act(() => {
      result.current.setActiveBranchId('br-branch-b');
    });
    expect(result.current.activeBranchId).toBe('br-branch-a');

    act(() => {
      result.current.setActiveBranchId('all');
    });
    expect(result.current.activeBranchId).toBe('br-branch-a');

    // Verify complete isolation of every module to Branch A only
    expect(result.current.db.branches.map(b => b.id)).toEqual(['br-branch-a']);
    expect(result.current.db.users.some(u => u.id === 'usr-staff-a')).toBe(true);
    expect(result.current.db.users.some(u => u.id === 'usr-staff-b')).toBe(false);

    expect(result.current.db.customers.some(c => c.id === 'cust-iso-a')).toBe(true);
    expect(result.current.db.customers.some(c => c.id === 'cust-iso-b')).toBe(false);

    expect(result.current.db.products.some(p => p.id === 'prod-iso-a')).toBe(true);
    expect(result.current.db.products.some(p => p.id === 'prod-iso-b')).toBe(false);

    expect(result.current.db.orders.some(o => o.id === orderAId)).toBe(true);
    expect(result.current.db.orders.some(o => o.id === orderBId)).toBe(false);

    expect(result.current.db.inventoryTransactions.every(t => t.branchId === 'br-branch-a')).toBe(true);
    expect(result.current.db.payments.every(p => p.branchId === 'br-branch-a')).toBe(true);
    expect(result.current.db.expenses.every(e => e.branchId === 'br-branch-a')).toBe(true);
    expect(result.current.db.notifications.every(n => !n.branchId || n.branchId === 'br-branch-a')).toBe(true);
    expect(result.current.db.auditLogs.every(a => !a.branchId || a.branchId === 'br-branch-a')).toBe(true);

    // Attempt cross-branch writes as Staff A -> all must be rejected without corrupting Branch B
    let prodRes: any;
    let custRes: any;
    let refundRes: any;
    let branchRes: any;

    act(() => {
      prodRes = result.current.saveProduct({
        id: 'prod-iso-b',
        name: 'Tampered Rice Beta',
        branchId: 'br-branch-b'
      });
      result.current.adjustStock('prod-iso-b', 'STOCK_IN', 999, 'Unauthorized tamper');
      custRes = result.current.saveCustomer({
        id: 'cust-iso-b',
        name: 'Tampered Customer Beta',
        branchId: 'br-branch-b'
      });
      refundRes = result.current.refundOrder(orderBId, 'Cross-branch refund attempt');
      branchRes = result.current.saveBranch({
        name: 'Unauthorized Staff Branch',
        city: 'Dodoma'
      });
      result.current.deleteBranch('br-branch-b');
    });

    expect(prodRes).toBeNull();
    expect(custRes).toBeNull();
    expect(refundRes).toBeNull();
    expect(branchRes).toBeNull();

    // Sign out Staff A and restore Super Admin to verify Branch B records are untouched
    act(() => {
      result.current.logout();
    });
    act(() => {
      result.current.switchUser('usr-sa-iso');
      result.current.setActiveBranchId('all');
    });

    const untouchedProdB = result.current.db.products.find(p => p.id === 'prod-iso-b');
    const untouchedCustB = result.current.db.customers.find(c => c.id === 'cust-iso-b');
    const untouchedOrdB = result.current.db.orders.find(o => o.id === orderBId);
    const untouchedBranchB = result.current.db.branches.find(b => b.id === 'br-branch-b');

    expect(untouchedBranchB).toBeDefined();
    expect(untouchedProdB?.name).toBe('Rice Beta 5kg');
    expect(untouchedProdB?.quantity).toBe(24); // 25 initial - 1 sold in checkoutPOS
    expect(untouchedCustB?.name).toBe('Customer Beta');
    expect(untouchedOrdB?.status).toBe('Completed');
  });

  // ---------------------------------------------------------------------------
  // 4. Backend Persistence Isolation (getTenantDatabase, mergeTenantDatabaseSync, resolveServerActor)
  // ---------------------------------------------------------------------------
  it('enforces backend tenant + branch isolation on reads, merges, and actor resolution', async () => {
    const BIZ_ID = `biz-backend-iso-${Date.now()}`;

    const branchA: Branch = {
      id: 'br-branch-a',
      businessId: BIZ_ID,
      name: 'Backend Branch A',
      code: 'BK-A',
      city: 'Dar es Salaam',
      address: 'Kariakoo',
      phone: '+255711000001',
      isHeadquarters: true,
      status: 'Active'
    };

    const branchB: Branch = {
      id: 'br-branch-b',
      businessId: BIZ_ID,
      name: 'Backend Branch B',
      code: 'BK-B',
      city: 'Arusha',
      address: 'Sokoine',
      phone: '+255711000002',
      isHeadquarters: false,
      status: 'Active'
    };

    const superAdmin: User = {
      id: `usr-bk-sa-${Date.now()}`,
      businessId: BIZ_ID,
      name: 'Backend Super Admin',
      username: `bksa_${Date.now()}`,
      email: `bk.sa.${Date.now()}@milemarket.co.tz`,
      role: 'Super Administrator',
      active: true,
      branchId: 'br-branch-a',
      password: hashServerPassword('AdminPass123!'),
      permissions: getDefaultPermissionsForRole('Super Administrator'),
      createdAt: new Date().toISOString()
    };

    const staffA: User = {
      id: `usr-bk-a-${Date.now()}`,
      businessId: BIZ_ID,
      name: 'Backend Staff A',
      username: `bka_${Date.now()}`,
      email: `bk.a.${Date.now()}@milemarket.co.tz`,
      role: 'Cashier / Sales Staff',
      active: true,
      branchId: 'br-branch-a',
      password: hashServerPassword('StaffAPass123!'),
      permissions: getDefaultPermissionsForRole('Cashier / Sales Staff'),
      createdAt: new Date().toISOString()
    };

    const staffB: User = {
      id: `usr-bk-b-${Date.now()}`,
      businessId: BIZ_ID,
      name: 'Backend Staff B',
      username: `bkb_${Date.now()}`,
      email: `bk.b.${Date.now()}@milemarket.co.tz`,
      role: 'Cashier / Sales Staff',
      active: true,
      branchId: 'br-branch-b',
      password: hashServerPassword('StaffBPass123!'),
      permissions: getDefaultPermissionsForRole('Cashier / Sales Staff'),
      createdAt: new Date().toISOString()
    };

    const inactiveStaff: User = {
      id: `usr-bk-inactive-${Date.now()}`,
      businessId: BIZ_ID,
      name: 'Backend Inactive Staff',
      email: `bk.inactive.${Date.now()}@milemarket.co.tz`,
      role: 'Cashier / Sales Staff',
      active: false,
      branchId: 'br-branch-a',
      password: hashServerPassword('Inactive123!'),
      permissions: getDefaultPermissionsForRole('Cashier / Sales Staff'),
      createdAt: new Date().toISOString()
    };

    mergeTenantDatabaseSync(BIZ_ID, {
      branches: [branchA, branchB],
      users: [superAdmin, staffA, staffB, inactiveStaff],
      customers: [
        {
          id: 'bk-cust-a',
          businessId: BIZ_ID,
          branchId: 'br-branch-a',
          number: 'CUS-0001',
          name: 'Backend Cust A',
          phone: '+255700000001',
          email: '',
          address: '',
          city: 'Dar es Salaam',
          status: 'Active',
          loyaltyPoints: 0,
          createdAt: new Date().toISOString()
        },
        {
          id: 'bk-cust-b',
          businessId: BIZ_ID,
          branchId: 'br-branch-b',
          number: 'CUS-0002',
          name: 'Backend Cust B',
          phone: '+255700000002',
          email: '',
          address: '',
          city: 'Arusha',
          status: 'Active',
          loyaltyPoints: 0,
          createdAt: new Date().toISOString()
        }
      ],
      products: [
        {
          id: 'bk-prod-a',
          businessId: BIZ_ID,
          branchId: 'br-branch-a',
          code: 'PRD-A1',
          name: 'Backend Product A',
          sku: 'BK-PA1',
          categoryId: 'cat1',
          purchasePrice: 1000,
          sellingPrice: 1500,
          quantity: 10,
          minStock: 2,
          supplierId: 's1',
          unit: 'pcs',
          status: 'Active',
          createdAt: new Date().toISOString()
        },
        {
          id: 'bk-prod-b',
          businessId: BIZ_ID,
          branchId: 'br-branch-b',
          code: 'PRD-B1',
          name: 'Backend Product B',
          sku: 'BK-PB1',
          categoryId: 'cat1',
          purchasePrice: 2000,
          sellingPrice: 3000,
          quantity: 20,
          minStock: 2,
          supplierId: 's1',
          unit: 'pcs',
          status: 'Active',
          createdAt: new Date().toISOString()
        }
      ],
      inventoryTransactions: [
        {
          id: 'bk-tx-a',
          businessId: BIZ_ID,
          branchId: 'br-branch-a',
          productId: 'bk-prod-a',
          type: 'STOCK_IN',
          previousQty: 0,
          newQty: 10,
          user: 'Admin',
          date: new Date().toISOString()
        },
        {
          id: 'bk-tx-b',
          businessId: BIZ_ID,
          branchId: 'br-branch-b',
          productId: 'bk-prod-b',
          type: 'STOCK_IN',
          previousQty: 0,
          newQty: 20,
          user: 'Admin',
          date: new Date().toISOString()
        }
      ],
      orders: [
        {
          id: 'bk-ord-a',
          businessId: BIZ_ID,
          branchId: 'br-branch-a',
          number: 'ORD-A1',
          items: [{ productId: 'bk-prod-a', name: 'Backend Product A', quantity: 1, price: 1500 }],
          subtotal: 1500,
          tax: 0,
          discount: 0,
          total: 1500,
          paymentMethod: 'Cash',
          paymentStatus: 'Paid',
          status: 'Completed',
          createdAt: new Date().toISOString()
        },
        {
          id: 'bk-ord-b',
          businessId: BIZ_ID,
          branchId: 'br-branch-b',
          number: 'ORD-B1',
          items: [{ productId: 'bk-prod-b', name: 'Backend Product B', quantity: 1, price: 3000 }],
          subtotal: 3000,
          tax: 0,
          discount: 0,
          total: 3000,
          paymentMethod: 'Cash',
          paymentStatus: 'Paid',
          status: 'Completed',
          createdAt: new Date().toISOString()
        }
      ],
      payments: [
        {
          id: 'bk-pay-a',
          businessId: BIZ_ID,
          branchId: 'br-branch-a',
          reference: 'PAY-A1',
          amount: 1500,
          method: 'Cash',
          customerId: 'bk-cust-a',
          orderId: 'bk-ord-a',
          status: 'Paid',
          date: new Date().toISOString()
        },
        {
          id: 'bk-pay-b',
          businessId: BIZ_ID,
          branchId: 'br-branch-b',
          reference: 'PAY-B1',
          amount: 3000,
          method: 'Cash',
          customerId: 'bk-cust-b',
          orderId: 'bk-ord-b',
          status: 'Paid',
          date: new Date().toISOString()
        }
      ],
      expenses: [
        {
          id: 'bk-exp-a',
          businessId: BIZ_ID,
          branchId: 'br-branch-a',
          category: 'Rent',
          amount: 100000,
          method: 'Bank',
          description: 'Rent A',
          date: new Date().toISOString(),
          status: 'Approved',
          createdAt: new Date().toISOString()
        },
        {
          id: 'bk-exp-b',
          businessId: BIZ_ID,
          branchId: 'br-branch-b',
          category: 'Rent',
          amount: 200000,
          method: 'Bank',
          description: 'Rent B',
          date: new Date().toISOString(),
          status: 'Approved',
          createdAt: new Date().toISOString()
        }
      ],
      notifications: [
        {
          id: 'bk-notif-a',
          businessId: BIZ_ID,
          branchId: 'br-branch-a',
          title: 'Branch A Notif',
          message: 'A',
          type: 'info',
          read: false,
          createdAt: new Date().toISOString()
        },
        {
          id: 'bk-notif-b',
          businessId: BIZ_ID,
          branchId: 'br-branch-b',
          title: 'Branch B Notif',
          message: 'B',
          type: 'info',
          read: false,
          createdAt: new Date().toISOString()
        }
      ],
      auditLogs: [
        {
          id: 'bk-aud-a',
          businessId: BIZ_ID,
          branchId: 'br-branch-a',
          user: 'Staff A',
          action: 'SALE',
          module: 'POS',
          recordId: 'bk-ord-a',
          description: 'Sale A',
          timestamp: new Date().toISOString(),
          ip: '127.0.0.1'
        },
        {
          id: 'bk-aud-b',
          businessId: BIZ_ID,
          branchId: 'br-branch-b',
          user: 'Staff B',
          action: 'SALE',
          module: 'POS',
          recordId: 'bk-ord-b',
          description: 'Sale B',
          timestamp: new Date().toISOString(),
          ip: '127.0.0.1'
        }
      ],
      settings: {
        businessId: BIZ_ID,
        businessName: 'Original Business Name',
        businessEmail: 'orig@milemarket.co.tz',
        businessPhone: '+255700000000',
        businessAddress: 'Dar',
        city: 'Dar es Salaam',
        country: 'Tanzania',
        traTin: '123',
        traVrn: 'VRN',
        efdSerial: 'EFD',
        currency: 'TZS',
        currencySymbol: 'TZS',
        taxRate: 18,
        taxLabel: 'VAT',
        vatEnabled: true,
        timezone: 'Africa/Dar_es_Salaam',
        dateFormat: 'DD/MM/YYYY'
      }
    });

    // 4a. Restricted read returns strictly Branch A across all entities
    const branchADb = getTenantDatabase(BIZ_ID, 'br-branch-a');
    expect(branchADb.branches.map(b => b.id)).toEqual(['br-branch-a']);
    expect(branchADb.users.some(u => u.id === staffA.id)).toBe(true);
    expect(branchADb.users.some(u => u.id === staffB.id)).toBe(false);
    expect(branchADb.customers.map(c => c.id)).toEqual(['bk-cust-a']);
    expect(branchADb.products.map(p => p.id)).toEqual(['bk-prod-a']);
    expect(branchADb.inventoryTransactions.map(t => t.id)).toEqual(['bk-tx-a']);
    expect(branchADb.orders.map(o => o.id)).toEqual(['bk-ord-a']);
    expect(branchADb.payments.map(p => p.id)).toEqual(['bk-pay-a']);
    expect(branchADb.expenses.map(e => e.id)).toEqual(['bk-exp-a']);
    expect(branchADb.notifications.map(n => n.id)).toEqual(['bk-notif-a']);
    expect(branchADb.auditLogs.map(a => a.id)).toEqual(['bk-aud-a']);

    // 4b. Restricted merge drops cross-branch tampering, preserves users/branches/settings, accepts Branch A updates
    mergeTenantDatabaseSync(
      BIZ_ID,
      {
        branches: [
          {
            id: 'br-rogue',
            businessId: BIZ_ID,
            name: 'Rogue Branch',
            code: 'RG',
            city: 'Nowhere',
            address: '',
            phone: '',
            isHeadquarters: false,
            status: 'Active'
          }
        ],
        users: [
          {
            ...staffA,
            role: 'Super Administrator'
          }
        ],
        settings: {
          businessId: BIZ_ID,
          businessName: 'Hacked Business Name'
        } as any,
        products: [
          {
            id: 'bk-prod-b',
            businessId: BIZ_ID,
            branchId: 'br-branch-b',
            code: 'PRD-B1',
            name: 'Hacked Product B',
            sku: 'BK-PB1',
            categoryId: 'cat1',
            purchasePrice: 1,
            sellingPrice: 1,
            quantity: 999,
            minStock: 1,
            supplierId: 's1',
            unit: 'pcs',
            status: 'Active',
            createdAt: new Date().toISOString()
          },
          {
            id: 'bk-prod-a-new',
            businessId: BIZ_ID,
            code: 'PRD-A2',
            name: 'Valid Branch A Product',
            sku: 'BK-PA2',
            categoryId: 'cat1',
            purchasePrice: 500,
            sellingPrice: 800,
            quantity: 12,
            minStock: 2,
            supplierId: 's1',
            unit: 'pcs',
            status: 'Active',
            createdAt: new Date().toISOString()
          }
        ],
        customers: [
          {
            id: 'bk-cust-b',
            businessId: BIZ_ID,
            branchId: 'br-branch-b',
            number: 'CUS-0002',
            name: 'Hacked Cust B',
            phone: '',
            email: '',
            address: '',
            city: '',
            status: 'Active',
            loyaltyPoints: 0,
            createdAt: new Date().toISOString()
          }
        ]
      },
      'br-branch-a',
      'Cashier / Sales Staff'
    );

    const fullAfterMerge = getTenantDatabase(BIZ_ID);
    expect(fullAfterMerge.branches.some(b => b.id === 'br-rogue')).toBe(false);
    expect(fullAfterMerge.branches.length).toBe(2);
    expect(fullAfterMerge.users.find(u => u.id === staffA.id)?.role).toBe('Cashier / Sales Staff');
    expect(fullAfterMerge.settings.businessName).toBe('Original Business Name');
    expect(fullAfterMerge.products.find(p => p.id === 'bk-prod-b')?.name).toBe('Backend Product B');
    expect(fullAfterMerge.customers.find(c => c.id === 'bk-cust-b')?.name).toBe('Backend Cust B');
    // Valid Branch A record accepted and stamped with br-branch-a
    const acceptedProd = fullAfterMerge.products.find(p => p.id === 'bk-prod-a-new');
    expect(acceptedProd).toBeDefined();
    expect(acceptedProd?.branchId).toBe('br-branch-a');

    // 4c. resolveServerActor verifies active users and rejects deactivated users
    const fullRawDb = getTenantDatabase(BIZ_ID);
    const activeActor = await resolveServerActor(fullRawDb as any, { userId: staffA.id });
    expect(activeActor?.id).toBe(staffA.id);

    const deactivatedActor = await resolveServerActor(fullRawDb as any, { userId: inactiveStaff.id });
    expect(deactivatedActor).toBeNull();
  });
});
