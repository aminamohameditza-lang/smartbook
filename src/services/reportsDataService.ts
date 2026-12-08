import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabaseClient';
import { recordSupabaseQueryTrace } from './authDiagnostic';
import {
  fromSupplierRow,
  fromCategoryRow,
  fromInventoryMovementRow,
  fromPaymentRow,
  fromExpenseRow,
  fromDiscountApprovalRow,
  fromNotificationRow,
  fromBusinessSettingsRow
} from './supabaseDataService';
import {
  Order,
  Expense,
  Branch,
  User,
  Product,
  Customer,
  AuditLogItem,
  Supplier,
  Category,
  InventoryTransaction,
  Payment,
  DiscountApprovalRequest,
  NotificationItem,
  CustomRole,
  Department,
  StaffTask,
  SmsLogItem,
  SmsSettings,
  BusinessSettings,
  LoginHistoryEntry
} from '../types/erp';

export interface RemoteSyncState {
  isLoading: boolean;
  isSupabaseLive: boolean;
  lastSyncedAt: string | null;
  remoteOrderCount: number;
  remoteExpenseCount: number;
  error: string | null;
}

export interface RemoteOrganizationSnapshot {
  branches: Branch[];
  users: User[];
  customers: Customer[];
  products: Product[];
  orders: Order[];
  auditLogs: AuditLogItem[];
  suppliers?: Supplier[];
  categories?: Category[];
  inventoryTransactions?: InventoryTransaction[];
  payments?: Payment[];
  expenses?: Expense[];
  discountApprovals?: DiscountApprovalRequest[];
  notifications?: NotificationItem[];
  roles?: CustomRole[];
  departments?: Department[];
  tasks?: StaffTask[];
  smsLogs?: SmsLogItem[];
  smsSettings?: SmsSettings;
  settings?: BusinessSettings | null;
  loginHistory?: LoginHistoryEntry[];
  errors: string[];
}

function matchesBusiness(rowBusinessId: string | null | undefined, targetBusinessId: string): boolean {
  const cleanTarget = (targetBusinessId || 'biz-default').trim();
  if (!rowBusinessId) {
    return cleanTarget === 'biz-default';
  }
  return rowBusinessId === cleanTarget;
}

/**
 * Fetch remote organization entities (branches, staff, customers, products, sales_orders, audit_logs)
 * from connected Supabase PostgreSQL scoped strictly to the authorized businessId (and branchId for non-Super Admins).
 * Records query traces for diagnostic RLS & businessId filter auditing.
 */
export async function fetchRemoteOrganizationSnapshot(
  businessId: string,
  restrictedBranchId?: string
): Promise<RemoteOrganizationSnapshot> {
  const snapshot: RemoteOrganizationSnapshot = {
    branches: [],
    users: [],
    customers: [],
    products: [],
    orders: [],
    auditLogs: [],
    errors: []
  };

  const client = getSupabaseClient();
  if (!client || !isSupabaseConfigured()) {
    return snapshot;
  }

  const cleanBizId = (businessId || 'biz-default').trim();
  const cleanBranchScope = (restrictedBranchId || '').trim();
  const matchesBranchScope = (rowBranchId?: string | null) => {
    if (!cleanBranchScope || cleanBranchScope === 'all') return true;
    return rowBranchId === cleanBranchScope;
  };

  const matchesBranchScopeForShared = (rowBranchId?: string | null) => {
    if (!cleanBranchScope || cleanBranchScope === 'all') return true;
    if (!rowBranchId || rowBranchId === 'all' || rowBranchId === '') return true;
    return rowBranchId === cleanBranchScope;
  };

  let executionRole: 'authenticated' | 'anon' = 'anon';
  let authUid: string | undefined;
  let jwtBusinessId: string | undefined;
  try {
    if (typeof client.auth?.getSession === 'function') {
      const { data: sessData } = await client.auth.getSession();
      if (sessData?.session?.user) {
        executionRole = 'authenticated';
        authUid = sessData.session.user.id;
        jwtBusinessId = sessData.session.user.user_metadata?.business_id;
      }
    }
  } catch {
    // Non-fatal: default executionRole remains 'anon'
  }

  try {
    const timedQuery = async <T extends { data: any; error: any }>(exec: () => PromiseLike<T>) => {
      const t0 = Date.now();
      try {
        const res = await exec();
        return { res: res || ({ data: null, error: null } as unknown as T), durationMs: Date.now() - t0 };
      } catch (err: any) {
        return {
          res: { data: null, error: { message: err?.message || String(err) } } as unknown as T,
          durationMs: Date.now() - t0
        };
      }
    };

    const safeTableSelect = (
      table: string,
      opts: { limitCount?: number; orderByCreatedAt?: boolean } = {}
    ) => {
      return timedQuery(async () => {
        const tableRef: any = client.from(table);
        if (!tableRef || typeof tableRef.select !== 'function') {
          return { data: null, error: null };
        }
        let q: any = tableRef.select('*');
        if (opts.orderByCreatedAt && q && typeof q.order === 'function') {
          q = q.order('created_at', { ascending: false });
        }
        if (opts.limitCount && q && typeof q.limit === 'function') {
          q = q.limit(opts.limitCount);
        }
        return await q;
      });
    };

    const [
      branchesTimed,
      staffTimed,
      customersTimed,
      productsTimed,
      ordersTimed,
      auditTimed,
      suppliersTimed,
      categoriesTimed,
      invTimed,
      paymentsTimed,
      expensesTimed,
      discountsTimed,
      notifTimed,
      rolesTimed,
      deptsTimed,
      tasksTimed,
      smsLogsTimed,
      smsSettingsTimed,
      bizSettingsTimed,
      loginHistoryTimed
    ] = await Promise.all([
      safeTableSelect('branches', { limitCount: 500 }),
      safeTableSelect('staff', { limitCount: 500 }),
      safeTableSelect('customers', { limitCount: 1000 }),
      safeTableSelect('products', { limitCount: 2000 }),
      safeTableSelect('sales_orders', { limitCount: 1000, orderByCreatedAt: true }),
      safeTableSelect('audit_logs', { limitCount: 500, orderByCreatedAt: true }),
      safeTableSelect('suppliers', { limitCount: 500 }),
      safeTableSelect('categories', { limitCount: 500 }),
      safeTableSelect('inventory_movements', { limitCount: 1000, orderByCreatedAt: true }),
      safeTableSelect('payments', { limitCount: 1000, orderByCreatedAt: true }),
      safeTableSelect('expenses', { limitCount: 1000, orderByCreatedAt: true }),
      safeTableSelect('discount_approvals', { limitCount: 500, orderByCreatedAt: true }),
      safeTableSelect('notifications', { limitCount: 200, orderByCreatedAt: true }),
      safeTableSelect('custom_roles', { limitCount: 200 }),
      safeTableSelect('departments', { limitCount: 200 }),
      safeTableSelect('staff_tasks', { limitCount: 500, orderByCreatedAt: true }),
      safeTableSelect('sms_history', { limitCount: 500, orderByCreatedAt: true }),
      safeTableSelect('sms_settings', { limitCount: 20 }),
      safeTableSelect('business_settings', { limitCount: 20 }),
      safeTableSelect('login_history', { limitCount: 200, orderByCreatedAt: true })
    ]);

    const branchesRes = branchesTimed.res;
    const staffRes = staffTimed.res;
    const customersRes = customersTimed.res;
    const productsRes = productsTimed.res;
    const ordersRes = ordersTimed.res;
    const auditRes = auditTimed.res;

    if (branchesRes.error) {
      snapshot.errors.push(`branches: ${branchesRes.error.message}`);
    } else if (Array.isArray(branchesRes.data)) {
      snapshot.branches = branchesRes.data
        .filter((row: any) => row && row.id && matchesBusiness(row.business_id, cleanBizId) && matchesBranchScope(row.id))
        .map((row: any) => ({
          id: row.id,
          businessId: row.business_id || cleanBizId,
          name: row.name || 'Branch',
          code: row.code || 'BR-01',
          city: row.city || 'Dar es Salaam',
          address: row.address || '',
          phone: row.phone || '',
          managerName: row.manager_name || row.managerName || '',
          isHeadquarters: Boolean(row.is_headquarters ?? row.isHeadquarters),
          status: (row.status as 'Active' | 'Inactive') || 'Active'
        }));
    }
    recordSupabaseQueryTrace({
      phase: 'workspace_hydration',
      source: 'reportsDataService',
      tableOrOp: 'branches',
      method: 'select',
      filters: ['select(*)', 'limit(500)', `clientFilter(business_id=${cleanBizId})`],
      executionRole,
      authUid,
      jwtBusinessId,
      rawRowCount: Array.isArray(branchesRes.data) ? branchesRes.data.length : branchesRes.error ? null : 0,
      postFilterRowCount: branchesRes.error ? null : snapshot.branches.length,
      durationMs: branchesTimed.durationMs,
      rawError: branchesRes.error
    });

    if (staffRes.error) {
      snapshot.errors.push(`staff: ${staffRes.error.message}`);
    } else if (Array.isArray(staffRes.data)) {
      snapshot.users = staffRes.data
        .filter((row: any) => row && row.id && matchesBusiness(row.business_id, cleanBizId) && (matchesBranchScope(row.branch_id) || (authUid && row.user_id === authUid)))
        .map((row: any) => ({
          id: row.id,
          businessId: row.business_id || cleanBizId,
          email: (row.email || '').trim().toLowerCase(),
          username: row.username || (row.email ? String(row.email).split('@')[0] : undefined),
          name: row.name || 'Staff User',
          role: row.role || 'Cashier / Sales Staff',
          active: row.active !== false,
          status: row.status || (row.active === false ? 'Inactive' : 'Active'),
          department: row.department,
          jobTitle: row.job_title,
          branchId: row.branch_id || undefined,
          phone: row.phone || '',
          permissions: Array.isArray(row.permissions) ? row.permissions : undefined,
          actionPermissions: row.action_permissions,
          mustChangePassword: row.must_change_password,
          authProvider: 'supabase',
          supabaseUid: row.user_id || undefined,
          emailVerified: row.email_verified !== false,
          createdAt: row.created_at || new Date().toISOString(),
          lastLoginAt: row.last_login_at
        }));
    }
    recordSupabaseQueryTrace({
      phase: 'workspace_hydration',
      source: 'reportsDataService',
      tableOrOp: 'staff',
      method: 'select',
      filters: ['select(*)', 'limit(500)', `clientFilter(business_id=${cleanBizId})`],
      executionRole,
      authUid,
      jwtBusinessId,
      rawRowCount: Array.isArray(staffRes.data) ? staffRes.data.length : staffRes.error ? null : 0,
      postFilterRowCount: staffRes.error ? null : snapshot.users.length,
      durationMs: staffTimed.durationMs,
      rawError: staffRes.error
    });

    if (customersRes.error) {
      snapshot.errors.push(`customers: ${customersRes.error.message}`);
    } else if (Array.isArray(customersRes.data)) {
      snapshot.customers = customersRes.data
        .filter((row: any) => row && row.id && matchesBusiness(row.business_id, cleanBizId) && matchesBranchScopeForShared(row.branch_id || row.branchId))
        .map((row: any) => ({
          id: row.id,
          businessId: row.business_id || cleanBizId,
          branchId: row.branch_id || row.branchId || undefined,
          number: row.number || `CUS-${String(row.id).slice(0, 4).toUpperCase()}`,
          name: row.name || 'Customer',
          phone: row.phone || '',
          email: row.email || undefined,
          address: row.address || undefined,
          city: row.city || undefined,
          tinNumber: row.tin_number || undefined,
          country: row.country || 'Tanzania',
          status: (row.status as 'Active' | 'Inactive') || 'Active',
          loyaltyPoints: Number(row.loyalty_points ?? row.loyaltyPoints ?? 0),
          creditLimit: Number(row.credit_limit ?? row.creditLimit ?? 0),
          creditBalance: Number(row.credit_balance ?? row.creditBalance ?? 0),
          totalSpent: Number(row.total_spent ?? row.totalSpent ?? 0),
          lastPurchaseAt: row.last_purchase_at || undefined,
          notes: row.notes || undefined,
          createdAt: row.created_at || new Date().toISOString()
        }));
    }
    recordSupabaseQueryTrace({
      phase: 'workspace_hydration',
      source: 'reportsDataService',
      tableOrOp: 'customers',
      method: 'select',
      filters: ['select(*)', 'limit(1000)', `clientFilter(business_id=${cleanBizId})`],
      executionRole,
      authUid,
      jwtBusinessId,
      rawRowCount: Array.isArray(customersRes.data) ? customersRes.data.length : customersRes.error ? null : 0,
      postFilterRowCount: customersRes.error ? null : snapshot.customers.length,
      durationMs: customersTimed.durationMs,
      rawError: customersRes.error
    });

    if (productsRes.error) {
      snapshot.errors.push(`products: ${productsRes.error.message}`);
    } else if (Array.isArray(productsRes.data)) {
      snapshot.products = productsRes.data
        .filter((row: any) => row && row.id && matchesBusiness(row.business_id, cleanBizId) && matchesBranchScopeForShared(row.branch_id || row.branchId))
        .map((row: any) => ({
          id: row.id,
          businessId: row.business_id || cleanBizId,
          code: row.code || `PRD-${String(row.id).slice(0, 4).toUpperCase()}`,
          name: row.name || 'Unnamed Product',
          sku: row.sku || '',
          barcode: row.barcode || undefined,
          qr_code_data: row.qr_code_data || undefined,
          categoryId: row.category_id || row.categoryId || row.category || 'c1',
          branchId: row.branch_id || row.branchId || undefined,
          description: row.description || '',
          purchasePrice: Number(row.purchase_price ?? row.purchasePrice ?? row.cost_price ?? 0),
          sellingPrice: Number(row.selling_price ?? row.sellingPrice ?? 0),
          quantity: Number(row.quantity ?? row.stock_quantity ?? row.stock ?? 0),
          minStock: Number(row.min_stock ?? row.minStock ?? row.min_stock_alert ?? 5),
          supplierId: row.supplier_id || row.supplierId || 's1',
          unit: row.unit || 'pcs',
          status: (row.status as 'Active' | 'Inactive') || 'Active',
          imageUrl: row.image_url || row.imageUrl || undefined,
          createdAt: row.created_at || new Date().toISOString()
        }));
    }
    recordSupabaseQueryTrace({
      phase: 'workspace_hydration',
      source: 'reportsDataService',
      tableOrOp: 'products',
      method: 'select',
      filters: ['select(*)', 'limit(2000)', `clientFilter(business_id=${cleanBizId})`],
      executionRole,
      authUid,
      jwtBusinessId,
      rawRowCount: Array.isArray(productsRes.data) ? productsRes.data.length : productsRes.error ? null : 0,
      postFilterRowCount: productsRes.error ? null : snapshot.products.length,
      durationMs: productsTimed.durationMs,
      rawError: productsRes.error
    });

    if (ordersRes.error) {
      snapshot.errors.push(`sales_orders: ${ordersRes.error.message}`);
    } else if (Array.isArray(ordersRes.data)) {
      snapshot.orders = ordersRes.data
        .filter((row: any) => row && row.id && matchesBusiness(row.business_id, cleanBizId) && matchesBranchScope(row.branch_id))
        .map((row: any) => {
          const items = Array.isArray(row.items) ? row.items : [];
          const totalAmount = Number(row.total_amount || 0);
          const taxAmount = Number(row.tax_amount || 0);
          const subtotalAmount =
            row.subtotal_amount !== undefined && row.subtotal_amount !== null
              ? Number(row.subtotal_amount)
              : totalAmount - taxAmount;
          return {
            id: row.id,
            businessId: row.business_id || cleanBizId,
            number: row.order_number || `ORD-${String(row.id).slice(0, 6)}`,
            branchId: row.branch_id || undefined,
            customerId: row.customer_id || null,
            status: row.status || 'Completed',
            saleSource: row.sale_source === 'Manual Sale' ? 'Manual Sale' : 'POS',
            idempotencyKey: row.idempotency_key || undefined,
            items: items.map((it: any) => ({
              productId: it.productId || it.product_id || it.id || '',
              name: it.name || it.product_name || 'Item',
              price: Number(it.price || 0),
              quantity: Number(it.quantity || it.qty || 1),
              originalPrice: it.originalPrice !== undefined ? Number(it.originalPrice) : undefined,
              discountType: it.discountType,
              discountValue: it.discountValue !== undefined ? Number(it.discountValue) : undefined,
              itemDiscount: it.itemDiscount !== undefined ? Number(it.itemDiscount) : undefined,
              finalPrice: it.finalPrice !== undefined ? Number(it.finalPrice) : undefined
            })),
            subtotal: subtotalAmount,
            tax: taxAmount,
            discount: Number(row.discount_amount ?? row.discount ?? 0),
            total: totalAmount,
            paymentMethod: row.payment_method || 'Cash',
            paymentStatus: row.payment_status || (row.status === 'Refunded' ? 'Refunded' : 'Paid'),
            cashTendered: row.cash_tendered !== undefined && row.cash_tendered !== null ? Number(row.cash_tendered) : undefined,
            changeDue: row.change_due !== undefined && row.change_due !== null ? Number(row.change_due) : undefined,
            paymentsBreakdown: Array.isArray(row.payments_breakdown) ? row.payments_breakdown : undefined,
            efdReceiptNumber: row.efd_receipt_number,
            efdZNumber: row.efd_z_number,
            cashierId: row.cashier_id || undefined,
            cashierName: row.cashier_name || undefined,
            refundedAt: row.refunded_at || undefined,
            refundReason: row.refund_reason || undefined,
            refundedBy: row.refunded_by || undefined,
            notes: row.notes,
            createdAt: row.created_at || new Date().toISOString()
          };
        });
    }
    recordSupabaseQueryTrace({
      phase: 'workspace_hydration',
      source: 'reportsDataService',
      tableOrOp: 'sales_orders',
      method: 'select',
      filters: ['select(*)', 'order(created_at.desc)', 'limit(1000)', `clientFilter(business_id=${cleanBizId})`],
      executionRole,
      authUid,
      jwtBusinessId,
      rawRowCount: Array.isArray(ordersRes.data) ? ordersRes.data.length : ordersRes.error ? null : 0,
      postFilterRowCount: ordersRes.error ? null : snapshot.orders.length,
      durationMs: ordersTimed.durationMs,
      rawError: ordersRes.error
    });

    if (auditRes.error) {
      snapshot.errors.push(`audit_logs: ${auditRes.error.message}`);
    } else if (Array.isArray(auditRes.data)) {
      snapshot.auditLogs = auditRes.data
        .filter((row: any) => row && row.id && matchesBusiness(row.business_id, cleanBizId) && matchesBranchScope(row.branch_id))
        .map((row: any) => ({
          id: row.id,
          businessId: row.business_id || cleanBizId,
          branchId: row.branch_id || undefined,
          user: row.user_name || row.user || 'System',
          action: row.action || 'LOG',
          module: row.module || 'System',
          recordId: row.record_id || row.recordId || '',
          description: row.description || '',
          timestamp: row.timestamp || row.created_at || new Date().toISOString(),
          ip: row.ip_address || row.ip || '127.0.0.1'
        }));
    }
    recordSupabaseQueryTrace({
      phase: 'workspace_hydration',
      source: 'reportsDataService',
      tableOrOp: 'audit_logs',
      method: 'select',
      filters: ['select(*)', 'order(created_at.desc)', 'limit(500)', `clientFilter(business_id=${cleanBizId})`],
      executionRole,
      authUid,
      jwtBusinessId,
      rawRowCount: Array.isArray(auditRes.data) ? auditRes.data.length : auditRes.error ? null : 0,
      postFilterRowCount: auditRes.error ? null : snapshot.auditLogs.length,
      durationMs: auditTimed.durationMs,
      rawError: auditRes.error
    });

    // Hydrate secondary ERP tables (non-fatal if tables are not yet provisioned or excluded in mocks)
    if (!suppliersTimed.res.error && Array.isArray(suppliersTimed.res.data)) {
      snapshot.suppliers = suppliersTimed.res.data
        .filter((row: any) => row && row.id && matchesBusiness(row.business_id, cleanBizId) && matchesBranchScopeForShared(row.branch_id))
        .map((row: any) => fromSupplierRow(row, cleanBizId));
    }

    if (!categoriesTimed.res.error && Array.isArray(categoriesTimed.res.data)) {
      snapshot.categories = categoriesTimed.res.data
        .filter((row: any) => row && row.id && matchesBusiness(row.business_id, cleanBizId))
        .map((row: any) => fromCategoryRow(row, cleanBizId));
    }

    if (!invTimed.res.error && Array.isArray(invTimed.res.data)) {
      snapshot.inventoryTransactions = invTimed.res.data
        .filter((row: any) => row && row.id && matchesBusiness(row.business_id, cleanBizId) && matchesBranchScope(row.branch_id))
        .map((row: any) => fromInventoryMovementRow(row, cleanBizId));
    }

    if (!paymentsTimed.res.error && Array.isArray(paymentsTimed.res.data)) {
      snapshot.payments = paymentsTimed.res.data
        .filter((row: any) => row && row.id && matchesBusiness(row.business_id, cleanBizId) && matchesBranchScope(row.branch_id))
        .map((row: any) => fromPaymentRow(row, cleanBizId));
    }

    if (!expensesTimed.res.error && Array.isArray(expensesTimed.res.data)) {
      snapshot.expenses = expensesTimed.res.data
        .filter((row: any) => row && row.id && matchesBusiness(row.business_id, cleanBizId) && matchesBranchScope(row.branch_id))
        .map((row: any) => fromExpenseRow(row, cleanBizId));
    }

    if (!discountsTimed.res.error && Array.isArray(discountsTimed.res.data)) {
      snapshot.discountApprovals = discountsTimed.res.data
        .filter((row: any) => row && row.id && matchesBusiness(row.business_id, cleanBizId) && matchesBranchScope(row.branch_id))
        .map((row: any) => fromDiscountApprovalRow(row, cleanBizId));
    }

    if (!notifTimed.res.error && Array.isArray(notifTimed.res.data)) {
      snapshot.notifications = notifTimed.res.data
        .filter((row: any) => row && row.id && matchesBusiness(row.business_id, cleanBizId) && matchesBranchScopeForShared(row.branch_id))
        .map((row: any) => fromNotificationRow(row, cleanBizId));
    }

    if (!rolesTimed.res.error && Array.isArray(rolesTimed.res.data)) {
      snapshot.roles = rolesTimed.res.data
        .filter((row: any) => row && row.id && matchesBusiness(row.business_id, cleanBizId))
        .map((row: any) => ({
          id: row.id,
          businessId: row.business_id || cleanBizId,
          name: row.name,
          description: row.description || '',
          isSystem: false,
          permissions: Array.isArray(row.permissions) ? row.permissions : [],
          actionPermissions: row.action_permissions || {},
          createdAt: row.created_at || new Date().toISOString(),
          updatedAt: row.created_at || new Date().toISOString()
        }));
    }

    if (!deptsTimed.res.error && Array.isArray(deptsTimed.res.data)) {
      snapshot.departments = deptsTimed.res.data
        .filter((row: any) => row && row.id && matchesBusiness(row.business_id, cleanBizId))
        .map((row: any) => ({
          id: row.id,
          businessId: row.business_id || cleanBizId,
          name: row.name,
          code: row.code || '',
          description: row.description || '',
          headOfDepartment: row.manager_name || undefined,
          staffCount: Number(row.staff_count ?? 0)
        }));
    }

    if (!tasksTimed.res.error && Array.isArray(tasksTimed.res.data)) {
      snapshot.tasks = tasksTimed.res.data
        .filter((row: any) => row && row.id && matchesBusiness(row.business_id, cleanBizId) && matchesBranchScopeForShared(row.branch_id))
        .map((row: any) => ({
          id: row.id,
          businessId: row.business_id || cleanBizId,
          branchId: row.branch_id || undefined,
          assignedToId: row.assigned_to_id || '',
          assignedToName: row.assigned_to_name || '',
          createdById: row.assigned_by_id || '',
          createdByName: row.assigned_by_name || '',
          title: row.title || '',
          description: row.description || '',
          priority: row.priority || 'Medium',
          status: row.status || 'Pending',
          dueDate: row.due_date || '',
          createdAt: row.created_at || new Date().toISOString(),
          updatedAt: row.created_at || new Date().toISOString()
        }));
    }

    if (!smsLogsTimed.res.error && Array.isArray(smsLogsTimed.res.data)) {
      snapshot.smsLogs = smsLogsTimed.res.data
        .filter((row: any) => row && row.id && matchesBusiness(row.business_id, cleanBizId) && matchesBranchScopeForShared(row.branch_id))
        .map((row: any) => ({
          id: String(row.id),
          businessId: row.business_id || cleanBizId,
          branchId: row.branch_id || undefined,
          recipientPhone: row.recipient || '',
          message: row.message || '',
          segmentsCount: Number(row.recipient_count ?? 1),
          senderId: row.sender_id || 'MILEMARKET',
          status: (row.status ? String(row.status).charAt(0).toUpperCase() + String(row.status).slice(1) : 'Sent') as SmsLogItem['status'],
          providerResponse: row.response_summary || undefined,
          gatewayMessageId: row.provider_message_id || undefined,
          errorMessage: row.error_details || undefined,
          initiatedByUserId: row.user_id || '',
          initiatedByUserName: row.user_name || 'Staff',
          createdAt: row.created_at || new Date().toISOString()
        }));
    }

    if (!smsSettingsTimed.res.error && Array.isArray(smsSettingsTimed.res.data)) {
      const sRow = smsSettingsTimed.res.data.find((r: any) => r && matchesBusiness(r.business_id, cleanBizId));
      if (sRow) {
        snapshot.smsSettings = {
          businessId: sRow.business_id || cleanBizId,
          providerEndpoint: sRow.proxy_url || '',
          defaultSenderId: sRow.sender_id || 'MILEMARKET',
          isConfigured: Boolean(sRow.enabled),
          dailyLimit: 1000,
          monthlyLimit: 15000,
          allowBranchManagerSend: true,
          allowCashierSend: false,
          updatedAt: sRow.updated_at || sRow.created_at
        };
      }
    }

    if (!bizSettingsTimed.res.error && Array.isArray(bizSettingsTimed.res.data)) {
      const bRow = bizSettingsTimed.res.data.find((r: any) => r && matchesBusiness(r.business_id, cleanBizId));
      if (bRow) {
        snapshot.settings = fromBusinessSettingsRow(bRow);
      }
    }

    if (!loginHistoryTimed.res.error && Array.isArray(loginHistoryTimed.res.data)) {
      snapshot.loginHistory = loginHistoryTimed.res.data
        .filter((row: any) => row && row.id && matchesBusiness(row.business_id, cleanBizId))
        .map((row: any) => ({
          id: row.id,
          businessId: row.business_id || cleanBizId,
          userId: row.user_id || undefined,
          userName: row.user_name || undefined,
          email: row.email || '',
          timestamp: row.timestamp || row.created_at || new Date().toISOString(),
          ip: row.ip_address || undefined,
          device: row.device || undefined,
          status: (row.status as 'Success' | 'Failed') || 'Success'
        }));
    }
  } catch (err: any) {
    snapshot.errors.push(err?.message || 'Supabase fetch exception');
  }

  return snapshot;
}

/**
 * Fetch real sales orders from connected Supabase database for the given business.
 * Ensures strict deduplication against local orders.
 */
export async function fetchRemoteSalesOrders(businessId: string): Promise<Order[]> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseConfigured()) {
    return [];
  }

  try {
    const { data, error } = await client
      .from('sales_orders')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(1000);

    if (error) {
      console.warn('Error fetching sales orders from Supabase:', error.message);
      return [];
    }

    if (!Array.isArray(data)) return [];

    // Filter by business_id if present
    const validRows = data.filter(row => !row.business_id || row.business_id === businessId || businessId === 'biz-default');

    return validRows.map(row => {
      const items = Array.isArray(row.items) ? row.items : [];
      const totalAmount = Number(row.total_amount || 0);
      const taxAmount = Number(row.tax_amount || 0);
      const subtotalAmount =
        row.subtotal_amount !== undefined && row.subtotal_amount !== null
          ? Number(row.subtotal_amount)
          : totalAmount - taxAmount;
      return {
        id: row.id,
        businessId: row.business_id || businessId,
        number: row.order_number || `ORD-${row.id.slice(0, 6)}`,
        branchId: row.branch_id || undefined,
        customerId: row.customer_id || null,
        status: row.status || 'Completed',
        saleSource: row.sale_source === 'Manual Sale' ? 'Manual Sale' : 'POS',
        idempotencyKey: row.idempotency_key || undefined,
        items: items.map((it: any) => ({
          productId: it.productId || it.product_id || it.id || '',
          name: it.name || it.product_name || 'Item',
          price: Number(it.price || 0),
          quantity: Number(it.quantity || it.qty || 1),
          originalPrice: it.originalPrice !== undefined ? Number(it.originalPrice) : undefined,
          discountType: it.discountType,
          discountValue: it.discountValue !== undefined ? Number(it.discountValue) : undefined,
          itemDiscount: it.itemDiscount !== undefined ? Number(it.itemDiscount) : undefined,
          finalPrice: it.finalPrice !== undefined ? Number(it.finalPrice) : undefined
        })),
        subtotal: subtotalAmount,
        tax: taxAmount,
        discount: Number(row.discount_amount ?? row.discount ?? 0),
        total: totalAmount,
        paymentMethod: row.payment_method || 'Cash',
        paymentStatus: row.payment_status || (row.status === 'Refunded' ? 'Refunded' : 'Paid'),
        cashTendered: row.cash_tendered !== undefined && row.cash_tendered !== null ? Number(row.cash_tendered) : undefined,
        changeDue: row.change_due !== undefined && row.change_due !== null ? Number(row.change_due) : undefined,
        paymentsBreakdown: Array.isArray(row.payments_breakdown) ? row.payments_breakdown : undefined,
        efdReceiptNumber: row.efd_receipt_number,
        efdZNumber: row.efd_z_number,
        cashierId: row.cashier_id || undefined,
        cashierName: row.cashier_name || undefined,
        refundedAt: row.refunded_at || undefined,
        refundReason: row.refund_reason || undefined,
        refundedBy: row.refunded_by || undefined,
        notes: row.notes,
        createdAt: row.created_at || new Date().toISOString()
      };
    });
  } catch (err: any) {
    console.warn('Network error reading sales orders from Supabase:', err.message);
    return [];
  }
}

/**
 * Merge local and remote orders without duplicates or double-counting.
 * Orders with same ID or order number are deduplicated.
 */
export function mergeAndDeduplicateOrders(localOrders: Order[], remoteOrders: Order[]): Order[] {
  const seenIds = new Set<string>();
  const seenNumbers = new Set<string>();
  const merged: Order[] = [];

  // Local orders first (which may include pending/completed offline sales)
  for (const o of localOrders) {
    if (!o || !o.id) continue;
    seenIds.add(o.id);
    if (o.number) seenNumbers.add(o.number.toLowerCase());
    merged.push(o);
  }

  // Remote orders added only if not duplicate
  for (const ro of remoteOrders) {
    if (!ro || !ro.id) continue;
    if (seenIds.has(ro.id)) continue;
    if (ro.number && seenNumbers.has(ro.number.toLowerCase())) continue;

    seenIds.add(ro.id);
    if (ro.number) seenNumbers.add(ro.number.toLowerCase());
    merged.push(ro);
  }

  return merged;
}

/**
 * Deduplicate expenses by ID
 */
export function mergeAndDeduplicateExpenses(localExpenses: Expense[], remoteExpenses: Expense[]): Expense[] {
  const seenIds = new Set<string>();
  const merged: Expense[] = [];

  for (const e of localExpenses) {
    if (!e || !e.id) continue;
    seenIds.add(e.id);
    merged.push(e);
  }

  for (const re of remoteExpenses) {
    if (!re || !re.id) continue;
    if (seenIds.has(re.id)) continue;
    seenIds.add(re.id);
    merged.push(re);
  }

  return merged;
}

/**
 * Forced Synchronization Handshake: Verifies local 'last_updated_at' state
 * against Supabase server and triggers a full fetch if local data is stale or incomplete.
 */
export async function verifyAndPerformSyncHandshake(businessId: string, localProductCount: number): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseConfigured()) return false;

  try {
    const syncKey = `milemarket_last_sync_${businessId}`;
    const localSyncTime = localStorage.getItem(syncKey);
    const now = Date.now();

    // If synced within the last 60 seconds and products exist locally, skip unless empty
    if (localSyncTime && now - Number(localSyncTime) < 60000 && localProductCount > 0) {
      return false;
    }

    // Query latest product timestamp from Supabase
    const { data: latestProduct } = await client
      .from('products')
      .select('created_at')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    const serverLatestTime = latestProduct?.created_at ? new Date(latestProduct.created_at).getTime() : 0;
    const localLastTime = localSyncTime ? Number(localSyncTime) : 0;

    if (serverLatestTime > localLastTime || !localSyncTime || localProductCount === 0) {
      localStorage.setItem(syncKey, String(now));
      return true; // Stale or incomplete data detected, force full fetch
    }
  } catch (e) {
    console.warn('[SyncHandshake] Verification warning:', e);
  }
  return false;
}

