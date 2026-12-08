import { renderHook, act } from '@testing-library/react';
import { waitFor } from '@testing-library/dom';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { ErpProvider, useErp } from '../context/ErpContext';
import {
  getDbFilePath,
  getBaselineSeed,
  loadPersistentDatabase,
  savePersistentDatabase,
  getTenantDatabase,
  mergeTenantDatabaseSync,
  hashServerPassword
} from '../../server/dbPersistence';
import { ErpDatabase, User } from '../types/erp';

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <ErpProvider>{children}</ErpProvider>
);

function buildSampleSuperAdminDb(): ErpDatabase {
  const seed = getBaselineSeed();
  const superAdmin: User = {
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
    password: hashServerPassword('MileMarket2026!'),
    createdAt: '2026-01-01T00:00:00.000Z'
  };

  const cashierStaff: User = {
    id: 'usr-cashier-primary',
    businessId: 'biz-default',
    email: 'baraka.cashier@milemarket.co.tz',
    username: 'barakacashier',
    name: 'Baraka Mwalimu',
    phone: '+255 712 111 222',
    role: 'Cashier / Sales Staff',
    branchId: 'br-hq-primary',
    active: true,
    emailVerified: true,
    permissions: ['dashboard', 'sales', 'orders', 'payments', 'customers'],
    password: hashServerPassword('Cashier2026!'),
    createdAt: '2026-02-01T00:00:00.000Z'
  };

  return {
    ...seed,
    branches: [
      {
        id: 'br-main-hq',
        businessId: 'biz-default',
        name: 'Main Branch (HQ)',
        code: 'BR-HQ-01',
        city: 'Dar es Salaam',
        address: 'Msimbazi Street, Kariakoo',
        phone: '+255 754 000 001',
        isHeadquarters: true,
        status: 'Active'
      },
      {
        id: 'br-hq-primary',
        businessId: 'biz-default',
        name: 'Main HQ Branch',
        code: 'BR-02',
        city: 'Dar es Salaam',
        address: 'Uhuru Street',
        phone: '+255 754 000 002',
        isHeadquarters: false,
        status: 'Active'
      },
      {
        id: 'br-hq-karibu',
        businessId: 'biz-default',
        name: 'Karibu Mart HQ',
        code: 'BR-03',
        city: 'Dar es Salaam',
        address: 'Kariakoo Msimbazi',
        phone: '+255 754 888 999',
        isHeadquarters: false,
        status: 'Active'
      }
    ],
    users: [superAdmin, cashierStaff],
    customers: [
      {
        id: 'cust-01',
        businessId: 'biz-default',
        number: 'CUS-0001',
        name: 'Juma Traders Ltd',
        phone: '+255 755 333 444',
        email: 'orders@jumatraders.co.tz',
        status: 'Active',
        createdAt: '2026-03-01T08:00:00.000Z'
      }
    ],
    suppliers: [
      {
        id: 'sup-01',
        businessId: 'biz-default',
        number: 'SUP-0001',
        company: 'Bakhresa Food Products Ltd',
        contact: 'Salum Ally',
        phone: '+255 22 286 1111',
        status: 'Active',
        createdAt: '2026-03-01T08:00:00.000Z'
      }
    ],
    products: [
      {
        id: 'prod-karibu-01',
        businessId: 'biz-default',
        code: 'PRD-0001',
        name: 'Premium Basmati Rice 5kg',
        sku: 'SKU-RICE-01',
        categoryId: 'c2',
        branchId: 'br-hq-karibu',
        purchasePrice: 14000,
        sellingPrice: 18000,
        quantity: 50,
        minStock: 10,
        supplierId: 'sup-01',
        unit: 'bag',
        status: 'Active',
        createdAt: '2026-04-01T08:00:00.000Z'
      },
      {
        id: 'prod-tz-01',
        businessId: 'biz-default',
        code: 'PRD-0101',
        name: 'Mchele Kyela Super Grade 1 (25kg)',
        sku: 'SKU-KYELA-25',
        categoryId: 'c2',
        branchId: 'br-hq-primary',
        purchasePrice: 62000,
        sellingPrice: 78000,
        quantity: 120,
        minStock: 20,
        supplierId: 'sup-01',
        unit: 'sack',
        status: 'Active',
        createdAt: '2026-04-02T08:00:00.000Z'
      }
    ],
    inventoryTransactions: [
      {
        id: 'inv-tx-1',
        businessId: 'biz-default',
        productId: 'prod-karibu-01',
        branchId: 'br-hq-karibu',
        type: 'STOCK_IN',
        previousQty: 0,
        newQty: 50,
        user: 'Amina Mohamed',
        date: '2026-04-01T09:00:00.000Z',
        notes: 'Initial intake'
      },
      {
        id: 'inv-tx-2',
        businessId: 'biz-default',
        productId: 'prod-tz-01',
        branchId: 'br-hq-primary',
        type: 'STOCK_IN',
        previousQty: 0,
        newQty: 120,
        user: 'Amina Mohamed',
        date: '2026-04-02T09:00:00.000Z',
        notes: 'Warehouse intake'
      }
    ],
    orders: [
      {
        id: 'ord-karibu-01',
        businessId: 'biz-default',
        number: 'ORD-0001',
        branchId: 'br-hq-karibu',
        customerId: 'cust-01',
        status: 'Completed',
        items: [{ productId: 'prod-karibu-01', name: 'Premium Basmati Rice 5kg', price: 18000, quantity: 2 }],
        subtotal: 36000,
        tax: 0,
        discount: 0,
        total: 36000,
        paymentMethod: 'M-Pesa',
        paymentStatus: 'Paid',
        createdAt: '2026-10-12T10:00:00.000Z'
      },
      {
        id: 'ord-primary-02',
        businessId: 'biz-default',
        number: 'ORD-0002',
        branchId: 'br-hq-primary',
        customerId: null,
        status: 'Completed',
        items: [{ productId: 'prod-tz-01', name: 'Mchele Kyela Super Grade 1 (25kg)', price: 78000, quantity: 3 }],
        subtotal: 234000,
        tax: 0,
        discount: 0,
        total: 234000,
        paymentMethod: 'Cash',
        paymentStatus: 'Paid',
        createdAt: '2026-10-15T10:00:00.000Z'
      }
    ],
    payments: [
      {
        id: 'pay-01',
        businessId: 'biz-default',
        reference: 'PAY-0001',
        branchId: 'br-hq-karibu',
        orderId: 'ord-karibu-01',
        amount: 36000,
        method: 'M-Pesa',
        status: 'Paid',
        date: '2026-10-12T10:01:00.000Z'
      }
    ],
    expenses: [
      {
        id: 'exp-01',
        businessId: 'biz-default',
        branchId: 'br-hq-primary',
        category: 'Rent',
        amount: 250000,
        method: 'Bank',
        date: '2026-10-18T07:31:00.000Z',
        description: 'Kariakoo Store Rent Allocation',
        status: 'Approved',
        createdAt: '2026-10-18T07:31:00.000Z'
      },
      {
        id: 'exp-02',
        businessId: 'biz-default',
        branchId: 'br-hq-karibu',
        category: 'Utilities',
        amount: 45000,
        method: 'M-Pesa',
        date: '2026-10-19T02:31:00.000Z',
        description: 'TANESCO LUKU Tokens',
        status: 'Approved',
        createdAt: '2026-10-19T02:31:00.000Z'
      }
    ],
    notifications: [
      {
        id: 'notif-01',
        businessId: 'biz-default',
        title: 'Sale Completed',
        message: 'Receipt issued for ORD-0001',
        type: 'success',
        read: false,
        createdAt: '2026-10-12T10:00:00.000Z'
      }
    ],
    auditLogs: [
      {
        id: 'aud-01',
        businessId: 'biz-default',
        user: 'Amina Mohamed',
        action: 'CREATE',
        module: 'Products',
        recordId: 'prod-karibu-01',
        description: 'Registered Premium Basmati Rice 5kg',
        timestamp: '2026-04-01T08:00:00.000Z',
        ip: '127.0.0.1'
      }
    ],
    settings: {
      ...seed.settings,
      businessId: 'biz-default',
      businessName: 'milemarket',
      businessEmail: 'aminamohameditza@gmail.com'
    }
  };
}

describe('Super Admin Account Data Restoration, Visibility & Preservation', () => {
  const originalFetch = globalThis.fetch;
  const prodDbPath = path.resolve(process.cwd(), 'data', 'milemarket_db.json');

  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('1. Isolates test persistence from production data/milemarket_db.json', () => {
    const testDbPath = getDbFilePath();
    expect(path.resolve(testDbPath)).not.toBe(prodDbPath);

    const sample = buildSampleSuperAdminDb();
    savePersistentDatabase(sample, 'Unit test verification');

    const loaded = loadPersistentDatabase();
    expect(loaded.products.length).toBe(2);
    expect(loaded.orders.length).toBe(2);
    expect(loaded.branches.length).toBe(3);

    // Also verifies legacy items missing businessId are returned for biz-default
    const legacyProduct = { ...sample.products[0], id: 'legacy-no-biz', businessId: undefined };
    const withLegacy = { ...loaded, products: [...loaded.products, legacyProduct] };
    savePersistentDatabase(withLegacy, 'Legacy product check');

    const tenantDb = getTenantDatabase('biz-default');
    expect(tenantDb.products.some(p => p.id === 'legacy-no-biz')).toBe(true);
    expect(tenantDb.products.length).toBe(3);
  });

  it('2. Super Admin login defaults to All Branches and restores all cross-branch records & metrics', async () => {
    const authoritativeDb = buildSampleSuperAdminDb();
    const { password: _removed, ...sanitizedAdmin } = authoritativeDb.users[0];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/auth/login')) {
        return new Response(
          JSON.stringify({
            success: true,
            user: sanitizedAdmin,
            token: 'test-token-amina'
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/api/db/state')) {
        return new Response(
          JSON.stringify({
            success: true,
            db: {
              ...authoritativeDb,
              users: authoritativeDb.users.map(({ password: _p, ...rest }) => rest)
            }
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    });
    globalThis.fetch = fetchMock as typeof fetch;

    const { result } = renderHook(() => useErp(), { wrapper });

    await waitFor(() => {
      expect(result.current.isInitialHydrating).toBe(false);
    });

    let loggedIn = false;
    await act(async () => {
      loggedIn = await result.current.login('aminamohameditza@gmail.com', 'MileMarket2026!');
    });

    expect(loggedIn).toBe(true);
    expect(result.current.currentUser?.role).toBe('Super Administrator');
    // Crucial check: Super Admin must NOT be locked to single user.branchId ('br-main-hq')
    expect(result.current.activeBranchId).toBe('all');

    // Every previously saved module must be restored across ALL branches
    expect(result.current.db.branches.length).toBe(3);
    expect(result.current.db.products.length).toBe(2);
    expect(result.current.db.inventoryTransactions.length).toBe(2);
    expect(result.current.db.orders.length).toBe(2);
    expect(result.current.db.payments.length).toBe(1);
    expect(result.current.db.expenses.length).toBe(2);
    expect(result.current.db.customers.length).toBe(1);
    expect(result.current.db.suppliers.length).toBe(1);
    expect(result.current.db.users.some(u => u.id === 'usr-amina-superadmin')).toBe(true);
    expect(result.current.db.users.some(u => u.id === 'usr-cashier-primary')).toBe(true);
    expect(result.current.db.auditLogs.length).toBeGreaterThanOrEqual(1);
    expect(result.current.db.settings.businessName).toBe('milemarket');

    const totalSales = result.current.db.orders.reduce((s, o) => s + o.total, 0);
    const totalExpenses = result.current.db.expenses.reduce((s, e) => s + e.amount, 0);
    expect(totalSales).toBe(270000);
    expect(totalExpenses).toBe(295000);
  });

  it('3. Logout + re-login from a fresh second device restores identical complete Super Admin dataset', async () => {
    const authoritativeDb = buildSampleSuperAdminDb();
    const { password: _removed, ...sanitizedAdmin } = authoritativeDb.users[0];

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/auth/login')) {
        return new Response(
          JSON.stringify({
            success: true,
            user: sanitizedAdmin,
            token: 'device-b-token'
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/api/db/state')) {
        return new Response(
          JSON.stringify({
            success: true,
            db: {
              ...authoritativeDb,
              users: authoritativeDb.users.map(({ password: _p, ...rest }) => rest)
            }
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    });
    globalThis.fetch = fetchMock as typeof fetch;

    // Device A login then logout
    const deviceA = renderHook(() => useErp(), { wrapper });
    await act(async () => {
      await deviceA.result.current.login('aminamohameditza@gmail.com', 'MileMarket2026!');
    });
    expect(deviceA.result.current.db.orders.length).toBe(2);

    act(() => {
      deviceA.result.current.logout();
    });
    expect(deviceA.result.current.currentUser).toBeNull();
    deviceA.unmount();

    // Simulate clean Device B browser storage
    localStorage.clear();

    const deviceB = renderHook(() => useErp(), { wrapper });
    await waitFor(() => {
      expect(deviceB.result.current.isInitialHydrating).toBe(false);
    });

    await act(async () => {
      const ok = await deviceB.result.current.login('aminamohameditza@gmail.com', 'MileMarket2026!');
      expect(ok).toBe(true);
    });

    expect(deviceB.result.current.activeBranchId).toBe('all');
    expect(deviceB.result.current.db.branches.map(b => b.id).sort()).toEqual([
      'br-hq-karibu',
      'br-hq-primary',
      'br-main-hq'
    ]);
    expect(deviceB.result.current.db.products.length).toBe(2);
    expect(deviceB.result.current.db.orders.length).toBe(2);
    expect(deviceB.result.current.db.expenses.length).toBe(2);
    expect(deviceB.result.current.db.customers.length).toBe(1);
    expect(deviceB.result.current.db.suppliers.length).toBe(1);
  });

  it('4. Non-Super Admin staff remains strictly isolated to their assigned branch', async () => {
    const authoritativeDb = buildSampleSuperAdminDb();
    const { password: _removed, ...sanitizedCashier } = authoritativeDb.users[1]; // assigned to br-hq-primary

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/auth/login')) {
        return new Response(
          JSON.stringify({
            success: true,
            user: sanitizedCashier,
            token: 'cashier-token'
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/api/db/state')) {
        return new Response(
          JSON.stringify({
            success: true,
            db: {
              ...authoritativeDb,
              users: authoritativeDb.users.map(({ password: _p, ...rest }) => rest)
            }
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    });
    globalThis.fetch = fetchMock as typeof fetch;

    const { result } = renderHook(() => useErp(), { wrapper });
    await act(async () => {
      const ok = await result.current.login('baraka.cashier@milemarket.co.tz', 'Cashier2026!');
      expect(ok).toBe(true);
    });

    expect(result.current.activeBranchId).toBe('br-hq-primary');
    // Only sees records in br-hq-primary, NOT br-hq-karibu
    expect(result.current.db.products.length).toBe(1);
    expect(result.current.db.products[0].id).toBe('prod-tz-01');
    expect(result.current.db.orders.length).toBe(1);
    expect(result.current.db.orders[0].id).toBe('ord-primary-02');

    // Attempt to switch to 'all' should be blocked
    act(() => {
      result.current.setActiveBranchId('all');
    });
    expect(result.current.activeBranchId).toBe('br-hq-primary');
  });

  it('5. Multi-tenant server merge preserves existing Super Admin data without touching other tenants', () => {
    const sample = buildSampleSuperAdminDb();
    savePersistentDatabase(sample, 'Initial multi-tenant test seed');

    // Sync records for a separate tenant
    mergeTenantDatabaseSync('biz-other-store', {
      branches: [
        {
          id: 'br-other-1',
          businessId: 'biz-other-store',
          name: 'Other Store HQ',
          code: 'BR-HQ-01',
          city: 'Arusha',
          address: '',
          phone: '',
          isHeadquarters: true,
          status: 'Active'
        }
      ],
      products: [
        {
          id: 'prod-other-1',
          businessId: 'biz-other-store',
          code: 'PRD-0001',
          name: 'Other Tenant Item',
          sku: 'OTH-1',
          categoryId: 'c1',
          branchId: 'br-other-1',
          purchasePrice: 1000,
          sellingPrice: 1500,
          quantity: 10,
          minStock: 2,
          supplierId: 'sup-other',
          unit: 'pcs',
          status: 'Active',
          createdAt: '2026-11-01T00:00:00.000Z'
        }
      ]
    });

    // Original Super Admin tenant biz-default must remain 100% untouched
    const originalTenant = getTenantDatabase('biz-default');
    expect(originalTenant.branches.length).toBe(3);
    expect(originalTenant.products.length).toBe(2);
    expect(originalTenant.orders.length).toBe(2);
    expect(originalTenant.expenses.length).toBe(2);
    expect(originalTenant.customers.length).toBe(1);
    expect(originalTenant.suppliers.length).toBe(1);

    const otherTenant = getTenantDatabase('biz-other-store');
    expect(otherTenant.products.length).toBe(1);
    expect(otherTenant.products[0].id).toBe('prod-other-1');
  });
});
