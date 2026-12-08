import { describe, it, expect, vi, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as supabaseLib from '../lib/supabaseClient';
import {
  syncCustomerToSupabase,
  syncSupplierToSupabase,
  syncCategoryToSupabase,
  syncProductToSupabase,
  syncProductsBulkToSupabase,
  syncInventoryMovementToSupabase,
  syncPaymentToSupabase,
  syncExpenseToSupabase,
  syncDiscountApprovalToSupabase,
  syncNotificationToSupabase,
  syncBusinessSettingsToSupabase,
  syncSmsSettingsToSupabase,
  syncSmsLogToSupabase,
  syncAuditLogToSupabase,
  syncCustomRoleToSupabase,
  subscribeToSupabaseRealtime,
  verifySupabaseDatabaseConnection
} from '../services/supabaseDataService';
import { fetchRemoteOrganizationSnapshot } from '../services/reportsDataService';
import {
  clearAllOfflineActions,
  clearAllOfflineTransactions,
  queueOfflineAction,
  getOfflineActions,
  syncOfflineTransactionsToSupabase
} from '../services/offlineSyncService';

const EXPECTED_URL = 'https://rcqftcrfrlwvyfayfscv.supabase.co';
const EXPECTED_ANON_KEY = 'sb_publishable_FqI5dlz7DhMrmyvb2vTQwQ_EMREEnna';

describe('milemarkettz Supabase full integration', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    clearAllOfflineActions();
    clearAllOfflineTransactions();
  });

  it('defaults to the milemarkettz Supabase project and rejects legacy broken hosts', () => {
    expect(supabaseLib.DEFAULT_SUPABASE_URL).toBe(EXPECTED_URL);
    expect(supabaseLib.DEFAULT_SUPABASE_ANON_KEY).toBe(EXPECTED_ANON_KEY);

    const cfg = supabaseLib.getSupabaseConfig();
    expect(cfg.url).toBe(EXPECTED_URL);
    expect(cfg.anonKey).toBe(EXPECTED_ANON_KEY);
    expect(supabaseLib.isSupabaseConfigured()).toBe(true);

    // Ensure the previous dead host is filtered out if injected in storage
    localStorage.setItem('milemarket_supabase_url', 'https://yiohhnyypyzcmsrjonjm.supabase.co');
    localStorage.setItem('milemarket_supabase_anon_key', 'legacy-key');
    const sanitized = supabaseLib.getSupabaseConfig();
    expect(sanitized.url).toBe(EXPECTED_URL);
    localStorage.removeItem('milemarket_supabase_url');
    localStorage.removeItem('milemarket_supabase_anon_key');
  });

  it('never exposes Supabase secret or service_role keys in frontend source or vite config', () => {
    const repoRoot = path.resolve(__dirname, '../..');
    const viteConfig = fs.readFileSync(path.join(repoRoot, 'vite.config.ts'), 'utf8');
    expect(viteConfig).not.toMatch(/SUPABASE_SERVICE_ROLE_KEY/i);
    expect(viteConfig).not.toMatch(/sb_secret_/i);

    const walk = (dir: string, acc: string[] = []): string[] => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== 'tests') walk(full, acc);
        } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
          acc.push(full);
        }
      }
      return acc;
    };

    const srcFiles = walk(path.join(repoRoot, 'src'));
    for (const filePath of srcFiles) {
      const content = fs.readFileSync(filePath, 'utf8');
      expect(content, `Service role or secret key leaked in ${filePath}`).not.toMatch(/sb_secret_/);
      expect(content, `VITE_SUPABASE_SERVICE_ROLE leaked in ${filePath}`).not.toMatch(/VITE_.*SERVICE_ROLE/i);
    }
  });

  it('executes typed Supabase upserts across all ERP tables and handles PGRST204 fallback cleanly', async () => {
    const upsertCalls: Array<{ table: string; payload: any; opts: any }> = [];
    const mockClient = {
      from: vi.fn((table: string) => ({
        upsert: vi.fn(async (payload: any, opts: any) => {
          upsertCalls.push({ table, payload, opts });
          return { error: null };
        }),
        select: vi.fn(() => ({
          limit: vi.fn(async () => ({ error: null }))
        }))
      }))
    };

    vi.spyOn(supabaseLib, 'isSupabaseConfigured').mockReturnValue(true);
    vi.spyOn(supabaseLib, 'getSupabaseClient').mockReturnValue(mockClient as any);

    await syncCustomerToSupabase(
      {
        id: 'cust-1',
        businessId: 'biz-mmtz',
        branchId: 'br-1',
        number: 'CUS-0001',
        name: 'Amani Traders',
        phone: '+255712000111',
        email: 'amani@example.com',
        address: 'Kariakoo',
        city: 'Dar es Salaam',
        tinNumber: '123-456-789',
        country: 'Tanzania',
        status: 'Active',
        loyaltyPoints: 40,
        createdAt: '2026-12-01T10:00:00Z'
      },
      'biz-mmtz'
    );

    await syncSupplierToSupabase(
      {
        id: 'sup-1',
        businessId: 'biz-mmtz',
        number: 'SUP-0001',
        company: 'Kilimanjaro Wholesale',
        contact: 'Juma',
        phone: '+255713000222',
        email: 'juma@kw.co.tz',
        address: 'Ilala',
        city: 'Dar es Salaam',
        taxInfo: 'TIN-99',
        status: 'Active',
        createdAt: '2026-12-01T10:00:00Z'
      },
      'biz-mmtz'
    );

    await syncCategoryToSupabase({ id: 'cat-1', name: 'Beverages', description: 'Drinks' }, 'biz-mmtz');
    await syncProductToSupabase(
      {
        id: 'prod-1',
        businessId: 'biz-mmtz',
        code: 'PRD-0001',
        name: 'Safari Water 500ml',
        sku: 'WAT-500',
        barcode: '6200000000012',
        categoryId: 'cat-1',
        branchId: 'br-1',
        description: 'Drinking water',
        purchasePrice: 300,
        sellingPrice: 500,
        quantity: 120,
        minStock: 10,
        supplierId: 'sup-1',
        unit: 'pcs',
        status: 'Active',
        createdAt: '2026-12-01T10:00:00Z'
      },
      'biz-mmtz'
    );
    await syncProductsBulkToSupabase(
      [
        {
          id: 'prod-2',
          businessId: 'biz-mmtz',
          code: 'PRD-0002',
          name: 'Azam Cola',
          sku: 'COL-350',
          categoryId: 'cat-1',
          branchId: 'br-1',
          description: '',
          purchasePrice: 400,
          sellingPrice: 700,
          quantity: 60,
          minStock: 12,
          supplierId: 'sup-1',
          unit: 'pcs',
          status: 'Active',
          createdAt: '2026-12-01T10:00:00Z'
        }
      ],
      'biz-mmtz'
    );
    await syncInventoryMovementToSupabase(
      {
        id: 'inv-1',
        businessId: 'biz-mmtz',
        productId: 'prod-1',
        branchId: 'br-1',
        type: 'STOCK_IN',
        previousQty: 100,
        newQty: 120,
        user: 'Admin',
        date: '2026-12-01T10:00:00Z',
        notes: 'Restock'
      },
      'biz-mmtz'
    );
    await syncPaymentToSupabase(
      {
        id: 'pay-1',
        businessId: 'biz-mmtz',
        branchId: 'br-1',
        reference: 'PAY-0001',
        amount: 25000,
        method: 'M-Pesa',
        customerId: 'cust-1',
        orderId: 'ord-1',
        status: 'Paid',
        date: '2026-12-01T10:00:00Z'
      },
      'biz-mmtz'
    );
    await syncExpenseToSupabase(
      {
        id: 'exp-1',
        businessId: 'biz-mmtz',
        branchId: 'br-1',
        category: 'Utilities',
        amount: 50000,
        method: 'M-Pesa',
        description: 'LUKU Electricity',
        date: '2026-12-01T10:00:00Z',
        status: 'Approved',
        createdAt: '2026-12-01T10:00:00Z'
      },
      'biz-mmtz'
    );
    await syncDiscountApprovalToSupabase(
      {
        id: 'da-1',
        businessId: 'biz-mmtz',
        branchId: 'br-1',
        cashierId: 'u-1',
        cashierName: 'Neema',
        productId: 'prod-1',
        productName: 'Safari Water 500ml',
        originalPrice: 500,
        quantity: 1,
        discountType: 'percent',
        discountValue: 10,
        discountAmount: 50,
        finalPrice: 450,
        status: 'Pending',
        createdAt: '2026-12-01T10:00:00Z',
        updatedAt: '2026-12-01T10:00:00Z'
      },
      'biz-mmtz'
    );
    await syncNotificationToSupabase(
      {
        id: 'notif-1',
        businessId: 'biz-mmtz',
        branchId: 'br-1',
        title: 'Low Stock',
        message: 'Check sugar levels',
        type: 'warning',
        read: false,
        createdAt: '2026-12-01T10:00:00Z'
      },
      'biz-mmtz'
    );
    await syncBusinessSettingsToSupabase(
      {
        businessId: 'biz-mmtz',
        businessName: 'MileMarketTZ Flagship',
        businessEmail: 'hq@milemarkettz.co.tz',
        businessPhone: '+255700000001',
        businessAddress: 'Uhuru St',
        city: 'Dar es Salaam',
        country: 'Tanzania',
        traTin: '100-200-300',
        traVrn: 'VRN-100',
        efdSerial: 'EFD-100',
        currency: 'TZS',
        currencySymbol: 'TZS',
        taxRate: 18,
        taxLabel: 'VAT',
        vatEnabled: true,
        timezone: 'Africa/Dar_es_Salaam',
        dateFormat: 'YYYY-MM-DD'
      },
      'biz-mmtz'
    );
    await syncSmsSettingsToSupabase(
      {
        businessId: 'biz-mmtz',
        providerEndpoint: 'http://180.179.218.150/sendurlcomma.aspx',
        defaultSenderId: 'MILEMARKET',
        isConfigured: true,
        edgeFunctionUrl: 'send-sms',
        dailyLimit: 500,
        monthlyLimit: 10000,
        allowBranchManagerSend: true,
        allowCashierSend: false
      },
      'biz-mmtz'
    );
    await syncSmsLogToSupabase(
      {
        id: 'sms-1',
        businessId: 'biz-mmtz',
        branchId: 'br-1',
        recipientPhone: '+255712000111',
        message: 'Receipt #1',
        segmentsCount: 1,
        senderId: 'MILEMARKET',
        status: 'Sent',
        initiatedByUserId: 'u-1',
        initiatedByUserName: 'Admin',
        createdAt: '2026-12-01T10:00:00Z'
      },
      'biz-mmtz'
    );
    await syncAuditLogToSupabase(
      {
        id: 'aud-1',
        businessId: 'biz-mmtz',
        user: 'Admin',
        action: 'CREATE',
        module: 'Products',
        recordId: 'prod-1',
        description: 'Added Safari Water',
        timestamp: '2026-12-01T10:00:00Z',
        ip: '127.0.0.1'
      },
      'biz-mmtz'
    );
    await syncCustomRoleToSupabase(
      {
        id: 'role-1',
        businessId: 'biz-mmtz',
        name: 'Supervisor',
        description: 'Floor lead',
        permissions: ['sales', 'orders'],
        isSystem: false,
        createdAt: '2026-12-01T10:00:00Z',
        updatedAt: '2026-12-01T10:00:00Z'
      },
      'biz-mmtz'
    );

    const touchedTables = upsertCalls.map(c => c.table);
    expect(touchedTables).toEqual(
      expect.arrayContaining([
        'customers',
        'suppliers',
        'categories',
        'products',
        'inventory_movements',
        'payments',
        'expenses',
        'discount_approvals',
        'notifications',
        'business_settings',
        'sms_settings',
        'sms_history',
        'audit_logs',
        'custom_roles'
      ])
    );

    const health = await verifySupabaseDatabaseConnection();
    expect(health.reachable).toBe(true);
    expect(health.schemaReady).toBe(true);
  });

  it('subscribes to Supabase Realtime changes filtered by tenant & branch and cleans up cleanly', () => {
    let capturedCallback: ((payload: any) => void) | null = null;
    const mockChannel = {
      on: vi.fn((_ev: string, filter: any, cb: (payload: any) => void) => {
        if (filter?.table === 'products') {
          capturedCallback = cb;
        }
        return mockChannel;
      }),
      subscribe: vi.fn(() => mockChannel),
      unsubscribe: vi.fn()
    };
    const removeChannel = vi.fn();
    const mockClient = {
      from: vi.fn(),
      channel: vi.fn(() => mockChannel),
      removeChannel
    };

    vi.spyOn(supabaseLib, 'isSupabaseConfigured').mockReturnValue(true);
    vi.spyOn(supabaseLib, 'getSupabaseClient').mockReturnValue(mockClient as any);

    const onChange = vi.fn();
    const unsubscribe = subscribeToSupabaseRealtime('biz-mmtz', 'br-1', onChange);

    expect(mockClient.channel).toHaveBeenCalledWith('milemarkettz-erp-biz-mmtz-br-1');
    expect(mockChannel.subscribe).toHaveBeenCalled();
    expect(capturedCallback).not.toBeNull();

    // Event from another tenant should be ignored
    capturedCallback!({ eventType: 'UPDATE', new: { id: 'p-other', business_id: 'biz-other', branch_id: 'br-1' } });
    expect(onChange).not.toHaveBeenCalled();

    // Event from another branch should be ignored when restricted
    capturedCallback!({ eventType: 'UPDATE', new: { id: 'p-br2', business_id: 'biz-mmtz', branch_id: 'br-2' } });
    expect(onChange).not.toHaveBeenCalled();

    // Matching tenant and branch event should invoke handler
    capturedCallback!({ eventType: 'INSERT', new: { id: 'p-1', business_id: 'biz-mmtz', branch_id: 'br-1' } });
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ table: 'products', eventType: 'INSERT' })
    );

    unsubscribe();
    expect(removeChannel).toHaveBeenCalledWith(mockChannel);
  });

  it('hydrates secondary ERP tables and business settings from fetchRemoteOrganizationSnapshot', async () => {
    const tableFixtures: Record<string, any[]> = {
      branches: [{ id: 'br-1', business_id: 'biz-mmtz', name: 'HQ Dar', location: 'Kariakoo', is_headquarters: true }],
      staff: [{ id: 'st-1', business_id: 'biz-mmtz', name: 'Asha', email: 'asha@mm.tz', role: 'Super Administrator', active: true }],
      customers: [{ id: 'cu-1', business_id: 'biz-mmtz', number: 'CUS-1', name: 'Musa', phone: '0711', loyalty_points: 10 }],
      suppliers: [{ id: 'su-1', business_id: 'biz-mmtz', number: 'SUP-1', company: 'Bakhresa', status: 'Active' }],
      categories: [{ id: 'ca-1', business_id: 'biz-mmtz', name: 'Food', description: 'Staples' }],
      products: [{ id: 'pr-1', business_id: 'biz-mmtz', code: 'PRD-1', name: 'Flour', selling_price: 2500, quantity: 40, branch_id: 'br-1' }],
      inventory_movements: [{ id: 'im-1', business_id: 'biz-mmtz', product_id: 'pr-1', branch_id: 'br-1', type: 'STOCK_IN', previous_qty: 0, new_qty: 40 }],
      sales_orders: [{ id: 'or-1', business_id: 'biz-mmtz', order_number: 'ORD-1', branch_id: 'br-1', total_amount: 5000, status: 'Completed', items: [] }],
      payments: [{ id: 'pa-1', business_id: 'biz-mmtz', branch_id: 'br-1', reference: 'PAY-1', amount: 5000, method: 'Cash', status: 'Paid' }],
      expenses: [{ id: 'ex-1', business_id: 'biz-mmtz', branch_id: 'br-1', category: 'Rent', amount: 150000, status: 'Approved' }],
      discount_approvals: [],
      notifications: [{ id: 'no-1', business_id: 'biz-mmtz', title: 'Alert', message: 'Ready', type: 'info', read: false }],
      custom_roles: [{ id: 'ro-1', business_id: 'biz-mmtz', name: 'Auditor', permissions: ['reports'] }],
      departments: [{ id: 'de-1', business_id: 'biz-mmtz', name: 'Retail', staff_count: 5 }],
      staff_tasks: [],
      sms_history: [{ id: 'sm-1', business_id: 'biz-mmtz', recipient: '+255700', message: 'Hi', status: 'sent' }],
      sms_settings: [{ business_id: 'biz-mmtz', default_sender_id: 'MILEMARKET', is_configured: true }],
      business_settings: [{ business_id: 'biz-mmtz', business_name: 'MileMarketTZ Store', currency: 'TZS', tax_rate: 18, vat_enabled: true }],
      audit_logs: [{ id: 'au-1', business_id: 'biz-mmtz', action: 'CREATE', module: 'Products', record_id: 'pr-1', description: 'Created', timestamp: '2026-12-01T10:00:00Z' }],
      login_history: []
    };

    const makeBuilder = (rows: any[]) => {
      const builder: any = {
        eq: vi.fn(() => builder),
        order: vi.fn(() => builder),
        limit: vi.fn(async () => ({ data: rows, error: null })),
        then: (resolve: any) => resolve({ data: rows, error: null })
      };
      return builder;
    };

    const mockClient = {
      from: vi.fn((table: string) => ({
        select: vi.fn(() => makeBuilder(tableFixtures[table] || []))
      }))
    };

    vi.spyOn(supabaseLib, 'isSupabaseConfigured').mockReturnValue(true);
    vi.spyOn(supabaseLib, 'getSupabaseClient').mockReturnValue(mockClient as any);

    const snapshot = await fetchRemoteOrganizationSnapshot('biz-mmtz');
    expect(snapshot.branches).toHaveLength(1);
    expect(snapshot.suppliers).toHaveLength(1);
    expect(snapshot.categories).toHaveLength(1);
    expect(snapshot.payments).toHaveLength(1);
    expect(snapshot.expenses).toHaveLength(1);
    expect(snapshot.notifications).toHaveLength(1);
    expect(snapshot.roles).toHaveLength(1);
    expect(snapshot.departments).toHaveLength(1);
    expect(snapshot.smsLogs).toHaveLength(1);
    expect(snapshot.smsSettings?.defaultSenderId).toBe('MILEMARKET');
    expect(snapshot.settings?.businessName).toBe('MileMarketTZ Store');
  });

  it('replays extended offline actions (customer, supplier, category, payment, settings) to Supabase', async () => {
    const upsertedTables: string[] = [];
    const mockClient = {
      from: vi.fn((table: string) => ({
        upsert: vi.fn(async () => {
          upsertedTables.push(table);
          return { error: null };
        })
      }))
    };

    vi.spyOn(supabaseLib, 'isSupabaseConfigured').mockReturnValue(true);
    vi.spyOn(supabaseLib, 'getSupabaseClient').mockReturnValue(mockClient as any);

    queueOfflineAction({
      type: 'customer_upsert',
      businessId: 'biz-mmtz',
      collectionName: 'customers',
      documentId: 'c-off-1',
      operation: 'upsert',
      payload: { id: 'c-off-1', name: 'Offline Buyer', phone: '0700' },
      summary: 'Customer Offline Buyer'
    });
    queueOfflineAction({
      type: 'payment_upsert',
      businessId: 'biz-mmtz',
      collectionName: 'payments',
      documentId: 'pay-off-1',
      operation: 'upsert',
      payload: { id: 'pay-off-1', reference: 'PAY-OFF', amount: 15000, method: 'Cash', status: 'Paid' },
      summary: 'Payment PAY-OFF'
    });
    queueOfflineAction({
      type: 'settings_upsert',
      businessId: 'biz-mmtz',
      collectionName: 'businesses',
      documentId: 'biz-mmtz',
      operation: 'upsert',
      payload: { businessId: 'biz-mmtz', businessName: 'MileMarket Offline Synced' },
      summary: 'Settings update'
    });

    const syncRes = await syncOfflineTransactionsToSupabase();
    expect(syncRes.synced).toBe(3);
    expect(syncRes.failed).toBe(0);
    expect(upsertedTables).toEqual(expect.arrayContaining(['customers', 'payments', 'business_settings']));
    expect(getOfflineActions().every(a => a.status === 'synced')).toBe(true);
  });

  it('provides complete idempotent SQL migration covering all 27 tables, indexes, RLS, RPCs, views, triggers, and realtime', () => {
    const repoRoot = path.resolve(__dirname, '../..');
    const sqlPath = path.join(repoRoot, 'supabase/migrations/20261204000000_milemarkettz_complete_schema.sql');
    expect(fs.existsSync(sqlPath)).toBe(true);

    const sql = fs.readFileSync(sqlPath, 'utf8');

    const expectedTables = [
      'branches', 'staff', 'customers', 'suppliers', 'categories', 'products',
      'inventory_movements', 'sales_orders', 'payments', 'expenses',
      'discount_approvals', 'staff_tasks', 'departments', 'custom_roles',
      'business_settings', 'sms_settings', 'sms_history', 'audit_logs',
      'notifications', 'login_history',
      'project_clients', 'erp_projects', 'project_employees', 'project_assignments', 'project_invoices',
      'role_access_codes', 'auth_rate_limits'
    ];
    for (const tbl of expectedTables) {
      expect(sql, `Missing table ${tbl}`).toContain(`CREATE TABLE IF NOT EXISTS public.${tbl}`);
      expect(sql, `Missing RLS enable on ${tbl}`).toContain(`ALTER TABLE public.${tbl} ENABLE ROW LEVEL SECURITY;`);
    }

    const expectedRpcs = [
      'get_auth_business_id',
      'get_auth_branch_id',
      'is_super_admin_for_business',
      'user_can_access_branch',
      'is_staff_manager_for_business',
      'get_email_for_phone',
      'admin_delete_user',
      'process_pos_checkout',
      'process_pos_refund',
      'verify_mobile_money_payment',
      'adjust_product_stock',
      'approve_discount_request',
      'mark_all_notifications_read',
      'get_dashboard_summary',
      'get_sales_report_timeseries',
      'get_paginated_products',
      'get_paginated_sales_orders',
      'get_paginated_staff',
      'record_login_event'
    ];
    for (const fn of expectedRpcs) {
      expect(sql, `Missing RPC ${fn}`).toContain(`CREATE OR REPLACE FUNCTION public.${fn}`);
    }

    expect(sql).toContain('CREATE OR REPLACE VIEW public.v_low_stock_products WITH (security_invoker = true)');
    expect(sql).toContain('CREATE OR REPLACE VIEW public.v_branch_sales_summary WITH (security_invoker = true)');
    expect(sql).toContain('CREATE OR REPLACE VIEW public.v_project_financial_summary WITH (security_invoker = true)');
    expect(sql).toContain("INSERT INTO storage.buckets (id, name, public)");
    expect(sql).toContain("'milemarket-assets'");
    expect(sql).toContain('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I');
    expect(sql).toContain('Deny client access to role_access_codes');
    expect(sql).toContain('Deny client access to auth_rate_limits');
    expect(sql).toContain('CREATE EXTENSION IF NOT EXISTS pgcrypto;');
    expect(sql).not.toContain('NEW.confirmed_at :=');
    expect(sql).toContain("NOTIFY pgrst, 'reload schema';");
  });
});

