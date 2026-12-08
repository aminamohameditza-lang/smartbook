import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { waitFor } from '@testing-library/dom';
import {
  recordSupabaseQueryTrace,
  getSupabaseQueryTraces,
  clearSupabaseQueryTraces,
  getLastSuperAdminTraceReport,
  inspectContextProviderFilters,
  traceSuperAdminLoginQueries
} from '../services/authDiagnostic';
import { fetchRemoteOrganizationSnapshot } from '../services/reportsDataService';
import * as supabaseModule from '../lib/supabaseClient';
import { ErpProvider, useErp } from '../context/ErpContext';
import type { ErpDatabase, User } from '../types/erp';

const SUPER_ADMIN: User = {
  id: 'usr-amina-superadmin',
  businessId: 'biz-default',
  email: 'aminamohameditza@gmail.com',
  name: 'Amina Mohamed',
  role: 'Super Administrator',
  branchId: 'br-main-hq',
  active: true,
  permissions: ['dashboard', 'sales', 'orders', 'products', 'inventory', 'branches', 'staff', 'reports', 'audit', 'settings'],
  createdAt: '2026-01-01T00:00:00.000Z'
};

describe('Super Admin Supabase Query Diagnostic & RLS/Context Filter Inspection', () => {
  beforeEach(() => {
    localStorage.clear();
    clearSupabaseQueryTraces();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('1. Records sanitized Supabase query traces and detects RLS (42501/42P17), schema (42703), and anon empty-result blocks', () => {
    const rlsBlocked = recordSupabaseQueryTrace({
      phase: 'workspace_hydration',
      source: 'reportsDataService',
      tableOrOp: 'branches',
      method: 'select',
      filters: ['select(*)', 'token=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NSJ9.signature'],
      executionRole: 'authenticated',
      rawRowCount: null,
      durationMs: 24,
      rawError: { code: '42501', status: 403, message: 'new row violates row-level security policy for table "branches"' }
    });

    expect(rlsBlocked.status).toBe('error');
    expect(rlsBlocked.rlsRestricted).toBe(true);
    expect(rlsBlocked.errorCode).toBe('42501');
    expect(rlsBlocked.filters[1]).not.toContain('eyJhbGci');
    expect(rlsBlocked.restrictionReason).toContain('RLS policy denied');

    const anonBlocked = recordSupabaseQueryTrace({
      phase: 'rls_inspection',
      source: 'diagnosticProbe',
      tableOrOp: 'products',
      method: 'select',
      executionRole: 'anon',
      rawRowCount: 0,
      durationMs: 12
    });

    expect(anonBlocked.status).toBe('empty_possible_rls');
    expect(anonBlocked.rlsRestricted).toBe(true);
    expect(anonBlocked.restrictionReason).toContain('anon');

    const schemaErr = recordSupabaseQueryTrace({
      phase: 'workspace_hydration',
      source: 'reportsDataService',
      tableOrOp: 'audit_logs',
      method: 'select',
      executionRole: 'authenticated',
      rawRowCount: null,
      durationMs: 10,
      rawError: { code: '42703', message: 'column audit_logs.timestamp does not exist' }
    });

    expect(schemaErr.status).toBe('error');
    expect(schemaErr.rlsRestricted).toBe(false);
    expect(schemaErr.restrictionReason).toContain('Schema/column mismatch');

    const traces = getSupabaseQueryTraces();
    expect(traces).toHaveLength(3);
  });

  it('2. inspectContextProviderFilters flags activeBranchId !== "all" or businessId mismatch, and passes when "all" is active', () => {
    const dbSnapshot: Partial<ErpDatabase> = {
      branches: [
        { id: 'br-main-hq', businessId: 'biz-default', name: 'HQ', code: 'HQ-1', city: 'Dar', address: 'Kariakoo', phone: '+255700000001', isHeadquarters: true, status: 'Active' },
        { id: 'br-hq-karibu', businessId: 'biz-default', name: 'Karibu', code: 'KB-1', city: 'Dar', address: 'Posta', phone: '+255700000002', isHeadquarters: false, status: 'Active' }
      ],
      products: [
        {
          id: 'p1',
          businessId: 'biz-default',
          code: 'P1',
          name: 'Sugar',
          sku: 'S1',
          categoryId: 'c1',
          branchId: 'br-main-hq',
          purchasePrice: 1000,
          sellingPrice: 1500,
          quantity: 10,
          minStock: 2,
          supplierId: 's1',
          unit: 'kg',
          status: 'Active',
          createdAt: '2026-01-01T00:00:00.000Z'
        },
        {
          id: 'p2',
          businessId: 'biz-default',
          code: 'P2',
          name: 'Rice',
          sku: 'R1',
          categoryId: 'c1',
          branchId: 'br-hq-karibu',
          purchasePrice: 2000,
          sellingPrice: 2500,
          quantity: 20,
          minStock: 2,
          supplierId: 's1',
          unit: 'kg',
          status: 'Active',
          createdAt: '2026-01-01T00:00:00.000Z'
        }
      ],
      orders: [],
      expenses: [],
      payments: [],
      inventoryTransactions: [],
      users: [SUPER_ADMIN],
      customers: [],
      suppliers: [],
      auditLogs: [],
      notifications: []
    };

    const lockedInspection = inspectContextProviderFilters({
      user: SUPER_ADMIN,
      dbSnapshot,
      activeBranchId: 'br-main-hq'
    });
    expect(lockedInspection.restricted).toBe(true);
    expect(lockedInspection.branchLockedToSingleBranch).toBe(true);
    expect(lockedInspection.mismatches.find(m => m.entity === 'products')?.droppedByBranchId).toBe(1);

    const openInspection = inspectContextProviderFilters({
      user: SUPER_ADMIN,
      dbSnapshot,
      activeBranchId: 'all'
    });
    expect(openInspection.restricted).toBe(false);
    expect(openInspection.branchLockedToSingleBranch).toBe(false);
    expect(openInspection.mismatches).toHaveLength(0);
  });

  it('3. fetchRemoteOrganizationSnapshot uses created_at for audit_logs and maps Supabase schema fields accurately', async () => {
    const orderColumns: Record<string, string> = {};
    const makeChain = (table: string, rows: any[]) => {
      const chain: any = {
        select: () => chain,
        order: (col: string) => {
          orderColumns[table] = col;
          return chain;
        },
        limit: async () => ({ data: rows, error: null })
      };
      return chain;
    };

    const fakeClient: any = {
      auth: {
        getSession: async () => ({
          data: {
            session: {
              user: { id: 'uid-sa', user_metadata: { role: 'Super Administrator', business_id: 'biz-default' } }
            }
          },
          error: null
        })
      },
      from: (table: string) => {
        if (table === 'branches') {
          return makeChain(table, [{ id: 'br-1', business_id: 'biz-default', name: 'Main HQ', code: 'HQ', city: 'Dar' }]);
        }
        if (table === 'staff') {
          return makeChain(table, [{ id: 'usr-1', business_id: 'biz-default', email: 'aminamohameditza@gmail.com', name: 'Amina', role: 'Super Administrator' }]);
        }
        if (table === 'customers') {
          return makeChain(table, [{ id: 'cus-1', business_id: 'biz-default', name: 'Walk-in Client', phone: '+255700000001' }]);
        }
        if (table === 'products') {
          return makeChain(table, [{
            id: 'prod-1',
            business_id: 'biz-default',
            name: 'Cooking Oil',
            sku: 'OIL-1',
            cost_price: 4000,
            selling_price: 5500,
            stock_quantity: 25,
            min_stock_alert: 5,
            branch_id: 'br-1'
          }]);
        }
        if (table === 'sales_orders') {
          return makeChain(table, [{ id: 'ord-1', business_id: 'biz-default', order_number: 'ORD-100', total_amount: 11000, tax_amount: 0, items: [] }]);
        }
        if (table === 'audit_logs') {
          return makeChain(table, [{
            id: 'aud-1',
            business_id: 'biz-default',
            user_name: 'Amina',
            action: 'LOGIN',
            module: 'Auth',
            description: 'Signed in',
            ip_address: '10.0.0.1',
            created_at: '2026-11-13T10:00:00.000Z'
          }]);
        }
        return makeChain(table, []);
      }
    };

    vi.spyOn(supabaseModule, 'getSupabaseClient').mockReturnValue(fakeClient);
    vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);

    const snapshot = await fetchRemoteOrganizationSnapshot('biz-default');

    expect(orderColumns.audit_logs).toBe('created_at');
    expect(snapshot.errors).toEqual([]);
    expect(snapshot.products[0].purchasePrice).toBe(4000);
    expect(snapshot.products[0].quantity).toBe(25);
    expect(snapshot.products[0].minStock).toBe(5);
    expect(snapshot.auditLogs[0].ip).toBe('10.0.0.1');

    const traces = getSupabaseQueryTraces();
    expect(traces.filter(t => t.source === 'reportsDataService')).toHaveLength(6);
    expect(traces.every(t => t.executionRole === 'authenticated' && t.status === 'success')).toBe(true);
  });

  it('4. traceSuperAdminLoginQueries probes RLS + Context filters and identifies anon RLS restriction vs clean authenticated pass', async () => {
    const anonClient: any = {
      auth: {
        getSession: async () => ({ data: { session: null }, error: null })
      },
      from: () => {
        const chain: any = {
          select: () => chain,
          order: () => chain,
          limit: async () => ({ data: [], error: null })
        };
        return chain;
      }
    };

    vi.spyOn(supabaseModule, 'getSupabaseClient').mockReturnValue(anonClient);
    vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);

    const anonReport = await traceSuperAdminLoginQueries({
      user: SUPER_ADMIN,
      activeBranchId: 'all',
      runLiveProbes: true
    });

    expect(anonReport.executionRole).toBe('anon');
    expect(anonReport.rlsInspection.unauthenticatedFallback).toBe(true);
    expect(anonReport.rlsInspection.restricted).toBe(true);
    expect(anonReport.overallVerdict).toContain('RESTRICTED (SUPABASE RLS)');
  });

  it('5. Super Admin login through ErpProvider traces all Supabase login & hydration queries and saves diagnostic report', async () => {
    const makeTableChain = (rows: any[]) => {
      const chain: any = {
        select: () => chain,
        eq: () => chain,
        ilike: () => chain,
        order: () => chain,
        limit: async () => ({ data: rows, error: null }),
        maybeSingle: async () => ({ data: rows[0] || null, error: null }),
        insert: async () => ({ data: null, error: null }),
        update: () => chain,
        upsert: async () => ({ data: null, error: null })
      };
      return chain;
    };

    const fakeAuthUser = {
      id: '04d89630-ebbe-47ef-8bb8-61a1e7354a86',
      email: 'aminamohameditza@gmail.com',
      user_metadata: {
        name: 'Amina Mohamed',
        role: 'Super Administrator',
        business_id: 'biz-default',
        branch_id: 'br-main-hq'
      },
      created_at: '2026-01-01T00:00:00.000Z'
    };

    const fakeSession = {
      access_token: 'mock-access-token',
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: fakeAuthUser
    };

    let currentSession: any = null;
    const mockClient: any = {
      auth: {
        getSession: async () => ({ data: { session: currentSession }, error: null }),
        getUser: async () => ({ data: { user: currentSession?.user || null }, error: null }),
        signInWithPassword: async () => {
          currentSession = fakeSession;
          return { data: { user: fakeAuthUser, session: fakeSession }, error: null };
        },
        signOut: async () => {
          currentSession = null;
          return { error: null };
        },
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } })
      },
      from: (table: string) => {
        if (table === 'staff') {
          return makeTableChain([{
            id: 'usr-amina-superadmin',
            user_id: fakeAuthUser.id,
            business_id: 'biz-default',
            name: 'Amina Mohamed',
            email: 'aminamohameditza@gmail.com',
            role: 'Super Administrator',
            branch_id: 'br-main-hq',
            active: true
          }]);
        }
        if (table === 'branches') {
          return makeTableChain([
            { id: 'br-main-hq', business_id: 'biz-default', name: 'Main Branch (HQ)', code: 'BR-HQ-01', city: 'Dar' },
            { id: 'br-hq-karibu', business_id: 'biz-default', name: 'Karibu Mart HQ', code: 'BR-KB-02', city: 'Dar' }
          ]);
        }
        if (table === 'products') {
          return makeTableChain([
            { id: 'prd-1', business_id: 'biz-default', name: 'Item A', sku: 'A1', selling_price: 5000, stock_quantity: 12, branch_id: 'br-main-hq' },
            { id: 'prd-2', business_id: 'biz-default', name: 'Item B', sku: 'B1', selling_price: 8000, stock_quantity: 8, branch_id: 'br-hq-karibu' }
          ]);
        }
        if (table === 'sales_orders') {
          return makeTableChain([
            { id: 'ord-1', business_id: 'biz-default', order_number: 'ORD-001', total_amount: 13000, branch_id: 'br-hq-karibu', items: [] }
          ]);
        }
        if (table === 'audit_logs') {
          return makeTableChain([
            { id: 'aud-1', business_id: 'biz-default', user_name: 'Amina', action: 'LOGIN', module: 'Auth', description: 'OK', created_at: '2026-11-13T10:00:00.000Z' }
          ]);
        }
        return makeTableChain([]);
      }
    };

    vi.spyOn(supabaseModule, 'getSupabaseClient').mockReturnValue(mockClient);
    vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);

    const wrapper = ({ children }: { children: React.ReactNode }) => <ErpProvider>{children}</ErpProvider>;
    const { result } = renderHook(() => useErp(), { wrapper });

    await waitFor(() => expect(result.current.isInitialHydrating).toBe(false));

    let loginOk = false;
    await act(async () => {
      loginOk = await result.current.login('aminamohameditza@gmail.com', 'valid-pass-123');
    });

    expect(loginOk).toBe(true);
    expect(result.current.activeBranchId).toBe('all');
    expect(result.current.db.products.length).toBe(2);

    const traces = getSupabaseQueryTraces();
    const tracedTables = new Set(traces.map(t => t.tableOrOp));
    expect(tracedTables.has('auth.signInWithPassword')).toBe(true);
    expect(tracedTables.has('staff')).toBe(true);
    expect(tracedTables.has('branches')).toBe(true);
    expect(tracedTables.has('products')).toBe(true);
    expect(tracedTables.has('sales_orders')).toBe(true);
    expect(tracedTables.has('audit_logs')).toBe(true);

    const report = getLastSuperAdminTraceReport();
    expect(report).not.toBeNull();
    expect(report?.userRole).toBe('Super Administrator');
    expect(report?.supabaseSessionActive).toBe(true);
    expect(report?.rlsInspection.restricted).toBe(false);
    expect(report?.contextFilterInspection.restricted).toBe(false);
    expect(report?.overallVerdict).toContain('PASS');
  });
});
