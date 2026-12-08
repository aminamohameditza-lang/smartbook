import { getSupabaseClient, getSupabaseConfig, isSupabaseConfigured } from '../lib/supabaseClient';
import type {
  Branch,
  Customer,
  Supplier,
  Category,
  Product,
  InventoryTransaction,
  Order,
  Payment,
  Expense,
  DiscountApprovalRequest,
  StaffTask,
  Department,
  CustomRole,
  BusinessSettings,
  SmsSettings,
  SmsLogItem,
  NotificationItem,
  AuditLogItem,
  LoginHistoryEntry,
  ProjectClient,
  ErpProject,
  ProjectEmployee,
  ProjectAssignment,
  ProjectInvoice
} from '../types/erp';

export interface SupabaseSyncResult {
  success: boolean;
  skipped?: boolean;
  error?: string;
}

export interface SupabaseRealtimeChangePayload {
  table: string;
  eventType: 'INSERT' | 'UPDATE' | 'DELETE' | string;
  newRow: Record<string, any> | null;
  oldRow: Record<string, any> | null;
}

function getSafeClient() {
  if (!isSupabaseConfigured()) return null;
  const client = getSupabaseClient();
  if (!client || typeof client.from !== 'function') return null;
  return client;
}

function cleanBiz(businessId?: string): string {
  return (businessId || 'biz-default').trim() || 'biz-default';
}

function normalizeBranch(branchId?: string): string | null {
  const b = (branchId || '').trim();
  if (!b || b === 'all') return null;
  return b;
}

/**
 * Resiliency wrapper: attempts upsert on a Supabase table and strips unknown columns if
 * PostgREST returns PGRST204 / 42703 due to a partially migrated schema.
 */
async function safeUpsert(
  table: string,
  row: Record<string, any>,
  options: { onConflict?: string; optionalCols?: string[] } = {}
): Promise<SupabaseSyncResult> {
  const client = getSafeClient();
  if (!client) return { success: false, skipped: true };

  try {
    const query = client.from(table);
    if (!query || typeof query.upsert !== 'function') {
      return { success: false, skipped: true };
    }

    const upsertOpts = options.onConflict ? { onConflict: options.onConflict } : { onConflict: 'id' };
    const { error } = await query.upsert(row, upsertOpts);
    if (!error) return { success: true };

    const msg = String(error.message || '');
    const code = String(error.code || '');
    if (
      (code === 'PGRST204' || code === '42703' || msg.includes('Could not find')) &&
      options.optionalCols &&
      options.optionalCols.length > 0
    ) {
      const stripped = { ...row };
      for (const col of options.optionalCols) {
        delete stripped[col];
      }
      const { error: retryErr } = await query.upsert(stripped, upsertOpts);
      if (!retryErr) return { success: true };
      return { success: false, error: retryErr.message };
    }

    return { success: false, error: msg };
  } catch (err: any) {
    return { success: false, error: err?.message || String(err) };
  }
}

async function safeDelete(table: string, id: string, businessId?: string): Promise<SupabaseSyncResult> {
  const client = getSafeClient();
  if (!client || !id) return { success: false, skipped: true };

  try {
    const tableRef = client.from(table);
    if (!tableRef || typeof tableRef.delete !== 'function') {
      return { success: false, skipped: true };
    }
    let q = tableRef.delete().eq('id', id);
    if (businessId && typeof q?.eq === 'function') {
      q = q.eq('business_id', cleanBiz(businessId));
    }
    const { error } = await q;
    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || String(err) };
  }
}

// ------------------------------------------------------------------------------
// ROW MAPPERS (camelCase <-> snake_case)
// ------------------------------------------------------------------------------

export function toBranchRow(b: Branch, businessId?: string): Record<string, any> {
  return {
    id: b.id,
    business_id: cleanBiz(b.businessId || businessId),
    name: b.name,
    code: b.code || 'BR-01',
    city: b.city || '',
    address: b.address || '',
    phone: b.phone || '',
    manager_name: b.managerName || '',
    is_headquarters: Boolean(b.isHeadquarters),
    status: b.status || 'Active'
  };
}

export function toCustomerRow(c: Customer, businessId?: string): Record<string, any> {
  return {
    id: c.id,
    business_id: cleanBiz(c.businessId || businessId),
    branch_id: normalizeBranch(c.branchId),
    number: c.number || `CUS-${c.id.slice(0, 6).toUpperCase()}`,
    name: c.name,
    phone: c.phone || '',
    email: c.email || null,
    address: c.address || null,
    city: c.city || null,
    tin_number: c.tinNumber || null,
    country: c.country || 'Tanzania',
    status: c.status || 'Active',
    loyalty_points: Number(c.loyaltyPoints || 0),
    credit_limit: Number(c.creditLimit || 0),
    credit_balance: Number(c.creditBalance || 0),
    total_spent: Number(c.totalSpent || 0),
    last_purchase_at: c.lastPurchaseAt || null,
    notes: c.notes || null,
    created_at: c.createdAt || new Date().toISOString()
  };
}

export function toSupplierRow(s: Supplier, businessId?: string): Record<string, any> {
  return {
    id: s.id,
    business_id: cleanBiz(s.businessId || businessId),
    name: s.company || s.contact || 'Supplier',
    contact_person: s.contact || '',
    phone: s.phone || '',
    email: s.email || '',
    address: s.address || '',
    country: s.city || 'Tanzania',
    category: s.number || '',
    payment_terms: s.taxInfo || 'Net 30',
    status: s.status || 'Active',
    created_at: s.createdAt || new Date().toISOString()
  };
}

export function fromSupplierRow(row: any, fallbackBizId = 'biz-default'): Supplier {
  return {
    id: row.id,
    businessId: row.business_id || fallbackBizId,
    number: row.number || row.category || `SUP-${String(row.id || '').slice(0, 4).toUpperCase()}`,
    company: row.company || row.name || 'Supplier',
    contact: row.contact || row.contact_person || '',
    phone: row.phone || '',
    email: row.email || '',
    address: row.address || '',
    city: row.city || row.country || 'Dar es Salaam',
    taxInfo: row.tax_info || row.payment_terms || '',
    status: (row.status as 'Active' | 'Inactive') || 'Active',
    notes: row.notes || undefined,
    createdAt: row.created_at || new Date().toISOString()
  };
}

export function toCategoryRow(cat: Category, businessId?: string): Record<string, any> {
  return {
    id: cat.id,
    business_id: cleanBiz(cat.businessId || businessId),
    name: cat.name,
    description: cat.description || '',
    color: cat.nameSw || '#1A4731'
  };
}

export function fromCategoryRow(row: any, fallbackBizId = 'biz-default'): Category {
  return {
    id: row.id,
    businessId: row.business_id || fallbackBizId,
    name: row.name || 'General',
    nameSw: row.name_sw || (row.color && !String(row.color).startsWith('#') ? row.color : undefined),
    description: row.description || ''
  };
}

export function toProductRow(p: Product, businessId?: string, categoryName?: string): Record<string, any> {
  return {
    id: p.id,
    business_id: cleanBiz(p.businessId || businessId),
    branch_id: normalizeBranch(p.branchId),
    code: p.code || `PRD-${p.id.slice(0, 6).toUpperCase()}`,
    name: p.name,
    sku: p.sku || '',
    barcode: p.barcode || null,
    qr_code_data: p.qr_code_data || p.barcode || p.sku || null,
    category_id: p.categoryId || '',
    category: categoryName || p.categoryId || 'General',
    description: p.description || '',
    purchase_price: Number(p.purchasePrice || 0),
    cost_price: Number(p.purchasePrice || 0),
    selling_price: Number(p.sellingPrice || 0),
    quantity: Number(p.quantity || 0),
    stock_quantity: Number(p.quantity || 0),
    min_stock: Number(p.minStock ?? 5),
    min_stock_alert: Number(p.minStock ?? 5),
    supplier_id: p.supplierId || null,
    unit: p.unit || 'pcs',
    status: p.status || 'Active',
    image_url: p.imageUrl || null,
    created_at: p.createdAt || new Date().toISOString(),
    updated_at: new Date().toISOString()
  };
}

export function toInventoryMovementRow(tx: InventoryTransaction, businessId?: string): Record<string, any> {
  return {
    id: tx.id,
    business_id: cleanBiz(tx.businessId || businessId),
    product_id: tx.productId,
    branch_id: normalizeBranch(tx.branchId),
    type: tx.type,
    previous_qty: Number(tx.previousQty || 0),
    new_qty: Number(tx.newQty || 0),
    quantity_delta: Number(tx.newQty || 0) - Number(tx.previousQty || 0),
    user_name: tx.user || 'Staff',
    notes: tx.notes || '',
    date: tx.date || new Date().toISOString(),
    created_at: tx.date || new Date().toISOString()
  };
}

export function fromInventoryMovementRow(row: any, fallbackBizId = 'biz-default'): InventoryTransaction {
  return {
    id: row.id,
    businessId: row.business_id || fallbackBizId,
    productId: row.product_id,
    branchId: row.branch_id || undefined,
    type: row.type || 'ADJUSTMENT',
    previousQty: Number(row.previous_qty ?? 0),
    newQty: Number(row.new_qty ?? 0),
    user: row.user_name || 'Staff',
    date: row.date || row.created_at || new Date().toISOString(),
    notes: row.notes || undefined
  };
}

export function toOrderRow(o: Order, businessId?: string): Record<string, any> {
  return {
    id: o.id,
    business_id: cleanBiz(o.businessId || businessId),
    order_number: o.number,
    branch_id: normalizeBranch(o.branchId),
    customer_id: o.customerId || null,
    status: o.status || 'Completed',
    items: o.items || [],
    subtotal_amount: Number(o.subtotal || 0),
    tax_amount: Number(o.tax || 0),
    discount_amount: Number(o.discount || 0),
    total_amount: Number(o.total || 0),
    payment_method: o.paymentMethod || 'Cash',
    payment_status: o.paymentStatus || 'Paid',
    sale_source: o.saleSource || 'POS',
    idempotency_key: o.idempotencyKey || null,
    cash_tendered: o.cashTendered ?? null,
    change_due: o.changeDue ?? null,
    payments_breakdown: o.paymentsBreakdown || [],
    cashier_id: o.cashierId || null,
    cashier_name: o.cashierName || null,
    efd_receipt_number: o.efdReceiptNumber || null,
    efd_z_number: o.efdZNumber || null,
    refunded_at: o.refundedAt || null,
    refund_reason: o.refundReason || null,
    refunded_by: o.refundedBy || null,
    notes: o.notes || null,
    created_at: o.createdAt || new Date().toISOString()
  };
}

export function toPaymentRow(p: Payment, businessId?: string): Record<string, any> {
  return {
    id: p.id,
    business_id: cleanBiz(p.businessId || businessId),
    reference: p.reference,
    branch_id: normalizeBranch(p.branchId),
    amount: Number(p.amount || 0),
    method: p.method || 'Cash',
    provider: p.provider || null,
    transaction_reference: p.transactionReference || null,
    customer_id: p.customerId || null,
    order_id: p.orderId || null,
    status: p.status || 'Paid',
    verification_status: p.verificationStatus || 'Confirmed',
    verified_by: p.verifiedBy || null,
    verified_at: p.verifiedAt || null,
    cashier_name: p.cashierName || null,
    split_group_id: p.splitGroupId || null,
    notes: p.notes || null,
    date: p.date || new Date().toISOString(),
    created_at: p.date || new Date().toISOString()
  };
}

export function fromPaymentRow(row: any, fallbackBizId = 'biz-default'): Payment {
  return {
    id: row.id,
    businessId: row.business_id || fallbackBizId,
    reference: row.reference || `PAY-${String(row.id || '').slice(0, 6)}`,
    branchId: row.branch_id || undefined,
    amount: Number(row.amount ?? 0),
    method: row.method || 'Cash',
    provider: row.provider || undefined,
    transactionReference: row.transaction_reference || undefined,
    customerId: row.customer_id || null,
    orderId: row.order_id || null,
    status: row.status || 'Paid',
    verificationStatus: row.verification_status || 'Confirmed',
    verifiedBy: row.verified_by || undefined,
    verifiedAt: row.verified_at || undefined,
    cashierName: row.cashier_name || undefined,
    splitGroupId: row.split_group_id || undefined,
    date: row.date || row.created_at || new Date().toISOString(),
    notes: row.notes || undefined
  };
}

export function toExpenseRow(e: Expense, businessId?: string): Record<string, any> {
  return {
    id: e.id,
    business_id: cleanBiz(e.businessId || businessId),
    branch_id: normalizeBranch(e.branchId),
    title: e.description || e.category || 'Expense',
    category: e.category || 'Other',
    amount: Number(e.amount || 0),
    date: e.date || e.createdAt || new Date().toISOString(),
    payment_method: e.method || 'Cash',
    status: e.status || 'Approved',
    notes: e.description || '',
    attachment_url: e.receiptNumber || null,
    recorded_by: e.payee || null,
    created_at: e.createdAt || new Date().toISOString()
  };
}

export function fromExpenseRow(row: any, fallbackBizId = 'biz-default'): Expense {
  return {
    id: row.id,
    businessId: row.business_id || fallbackBizId,
    branchId: row.branch_id || undefined,
    category: row.category || 'Other',
    amount: Number(row.amount ?? 0),
    method: (row.payment_method || row.method || 'Cash') as Expense['method'],
    description: row.notes || row.description || row.title || 'Expense',
    date: row.date || row.created_at || new Date().toISOString(),
    status: (row.status as Expense['status']) || 'Approved',
    payee: row.recorded_by || row.payee || undefined,
    receiptNumber: row.attachment_url || row.receipt_number || undefined,
    createdAt: row.created_at || row.date || new Date().toISOString()
  };
}

export function toDiscountApprovalRow(d: DiscountApprovalRequest, businessId?: string): Record<string, any> {
  return {
    id: d.id,
    business_id: cleanBiz(d.businessId || businessId),
    branch_id: normalizeBranch(d.branchId),
    requested_by_id: d.cashierId,
    requested_by_name: d.cashierName,
    customer_id: d.productId,
    customer_name: d.productName,
    order_subtotal: Number(d.originalPrice || 0),
    requested_discount_percent: d.discountType === 'percent' ? Number(d.discountValue || 0) : 0,
    requested_discount_amount: Number(d.discountAmount || 0),
    reason: d.rejectionReason || '',
    status: d.status || 'Pending',
    reviewed_by: d.approverName || d.approverId || null,
    reviewed_at: d.updatedAt || null,
    cart_snapshot: [
      {
        productId: d.productId,
        productName: d.productName,
        originalPrice: d.originalPrice,
        quantity: d.quantity,
        discountType: d.discountType,
        discountValue: d.discountValue,
        discountAmount: d.discountAmount,
        finalPrice: d.finalPrice,
        approverId: d.approverId
      }
    ],
    created_at: d.createdAt || new Date().toISOString()
  };
}

export function fromDiscountApprovalRow(row: any, fallbackBizId = 'biz-default'): DiscountApprovalRequest {
  const snap = Array.isArray(row.cart_snapshot) && row.cart_snapshot[0] ? row.cart_snapshot[0] : {};
  return {
    id: row.id,
    businessId: row.business_id || fallbackBizId,
    branchId: row.branch_id || '',
    cashierId: row.requested_by_id || '',
    cashierName: row.requested_by_name || 'Cashier',
    productId: snap.productId || row.customer_id || '',
    productName: snap.productName || row.customer_name || 'Product',
    originalPrice: Number(snap.originalPrice ?? row.order_subtotal ?? 0),
    quantity: Number(snap.quantity ?? 1),
    discountType: snap.discountType || (Number(row.requested_discount_percent || 0) > 0 ? 'percent' : 'fixed'),
    discountValue: Number(snap.discountValue ?? row.requested_discount_percent ?? row.requested_discount_amount ?? 0),
    discountAmount: Number(snap.discountAmount ?? row.requested_discount_amount ?? 0),
    finalPrice: Number(snap.finalPrice ?? 0),
    status: row.status || 'Pending',
    rejectionReason: row.reason || undefined,
    approverId: snap.approverId || undefined,
    approverName: row.reviewed_by || undefined,
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.reviewed_at || row.created_at || new Date().toISOString()
  };
}

export function toNotificationRow(n: NotificationItem, businessId?: string): Record<string, any> {
  return {
    id: n.id,
    business_id: cleanBiz(n.businessId || businessId),
    branch_id: normalizeBranch(n.branchId),
    title: n.title,
    message: n.message,
    type: n.type || 'info',
    read: Boolean(n.read),
    link_page: n.linkPage || null,
    created_at: n.createdAt || new Date().toISOString()
  };
}

export function fromNotificationRow(row: any, fallbackBizId = 'biz-default'): NotificationItem {
  return {
    id: row.id,
    businessId: row.business_id || fallbackBizId,
    branchId: row.branch_id || undefined,
    title: row.title || 'Notification',
    message: row.message || '',
    type: row.type || 'info',
    read: Boolean(row.read),
    createdAt: row.created_at || new Date().toISOString(),
    linkPage: row.link_page || undefined
  };
}

export function toBusinessSettingsRow(s: BusinessSettings, businessId?: string): Record<string, any> {
  const biz = cleanBiz(s.businessId || businessId);
  return {
    id: `settings-${biz}`,
    business_id: biz,
    business_name: s.businessName || 'MileMarket Business',
    tin_number: s.traTin || '',
    vrn_number: s.traVrn || '',
    address: s.businessAddress || '',
    city: s.city || '',
    phone: s.businessPhone || '',
    email: s.businessEmail || '',
    currency: s.currency || 'TZS',
    tax_rate: Number(s.taxRate ?? 18),
    efd_enabled: Boolean(s.efdSerial || s.vatEnabled),
    extra_settings: s,
    updated_at: new Date().toISOString()
  };
}

export function fromBusinessSettingsRow(row: any): BusinessSettings | null {
  if (!row) return null;
  if (row.extra_settings && typeof row.extra_settings === 'object' && row.extra_settings.businessName) {
    return {
      ...row.extra_settings,
      businessId: row.business_id || row.extra_settings.businessId
    };
  }
  return {
    businessId: row.business_id,
    businessName: row.business_name || 'MileMarket Business',
    businessEmail: row.email || '',
    businessPhone: row.phone || '',
    businessAddress: row.address || '',
    city: row.city || '',
    country: 'Tanzania',
    traTin: row.tin_number || '',
    traVrn: row.vrn_number || '',
    efdSerial: '',
    currency: row.currency || 'TZS',
    currencySymbol: row.currency === 'USD' ? '$' : 'TZS',
    taxRate: Number(row.tax_rate ?? 18),
    taxLabel: 'VAT',
    vatEnabled: Boolean(row.efd_enabled ?? true),
    timezone: 'Africa/Dar_es_Salaam',
    dateFormat: 'DD/MM/YYYY'
  };
}

// ------------------------------------------------------------------------------
// ENTITY SYNC OPERATIONS
// ------------------------------------------------------------------------------

export async function syncBranchToSupabase(branch: Branch, businessId?: string): Promise<SupabaseSyncResult> {
  return safeUpsert('branches', toBranchRow(branch, businessId));
}

export async function deleteBranchFromSupabase(id: string, businessId?: string): Promise<SupabaseSyncResult> {
  return safeDelete('branches', id, businessId);
}

export async function syncCustomerToSupabase(customer: Customer, businessId?: string): Promise<SupabaseSyncResult> {
  return safeUpsert('customers', toCustomerRow(customer, businessId), {
    optionalCols: ['branch_id', 'tin_number', 'credit_limit', 'credit_balance', 'total_spent', 'last_purchase_at']
  });
}

export async function deleteCustomerFromSupabase(id: string, businessId?: string): Promise<SupabaseSyncResult> {
  return safeDelete('customers', id, businessId);
}

export async function syncSupplierToSupabase(supplier: Supplier, businessId?: string): Promise<SupabaseSyncResult> {
  return safeUpsert('suppliers', toSupplierRow(supplier, businessId));
}

export async function deleteSupplierFromSupabase(id: string, businessId?: string): Promise<SupabaseSyncResult> {
  return safeDelete('suppliers', id, businessId);
}

export async function syncCategoryToSupabase(category: Category, businessId?: string): Promise<SupabaseSyncResult> {
  return safeUpsert('categories', toCategoryRow(category, businessId));
}

export async function deleteCategoryFromSupabase(id: string, businessId?: string): Promise<SupabaseSyncResult> {
  return safeDelete('categories', id, businessId);
}

export async function syncProductToSupabase(
  product: Product,
  businessId?: string,
  categoryName?: string
): Promise<SupabaseSyncResult> {
  return safeUpsert('products', toProductRow(product, businessId, categoryName), {
    optionalCols: ['code', 'qr_code_data', 'category_id', 'description', 'purchase_price', 'quantity', 'min_stock', 'supplier_id', 'status', 'image_url', 'updated_at']
  });
}

export async function syncProductsBulkToSupabase(
  products: Product[],
  businessId?: string,
  categories?: Category[]
): Promise<SupabaseSyncResult> {
  const client = getSafeClient();
  if (!client || products.length === 0) return { success: false, skipped: true };

  try {
    const catMap = new Map((categories || []).map(c => [c.id, c.name]));
    const rows = products.map(p => toProductRow(p, businessId, catMap.get(p.categoryId) || p.categoryId));
    const { error } = await client.from('products').upsert(rows, { onConflict: 'id' });
    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || String(err) };
  }
}

export async function deleteProductFromSupabase(id: string, businessId?: string): Promise<SupabaseSyncResult> {
  return safeDelete('products', id, businessId);
}

export async function syncInventoryMovementToSupabase(
  tx: InventoryTransaction,
  businessId?: string
): Promise<SupabaseSyncResult> {
  return safeUpsert('inventory_movements', toInventoryMovementRow(tx, businessId));
}

export async function syncOrderToSupabase(order: Order, businessId?: string): Promise<SupabaseSyncResult> {
  return safeUpsert('sales_orders', toOrderRow(order, businessId), {
    optionalCols: [
      'customer_id', 'subtotal_amount', 'discount_amount', 'payment_status',
      'sale_source', 'idempotency_key', 'cash_tendered', 'change_due',
      'payments_breakdown', 'cashier_name', 'efd_z_number', 'refunded_at',
      'refund_reason', 'refunded_by', 'notes'
    ]
  });
}

export async function updateOrderStatusInSupabase(
  orderId: string,
  status: string,
  businessId?: string,
  paymentStatus?: string
): Promise<SupabaseSyncResult> {
  const client = getSafeClient();
  if (!client) return { success: false, skipped: true };
  try {
    const tableRef = client.from('sales_orders');
    if (!tableRef || typeof tableRef.update !== 'function') return { success: false, skipped: true };
    const patch: Record<string, any> = { status };
    if (paymentStatus !== undefined) patch.payment_status = paymentStatus;
    let q = tableRef.update(patch).eq('id', orderId);
    if (businessId && typeof q?.eq === 'function') q = q.eq('business_id', cleanBiz(businessId));
    const { error } = await q;
    return error ? { success: false, error: error.message } : { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || String(err) };
  }
}

export async function syncPaymentToSupabase(payment: Payment, businessId?: string): Promise<SupabaseSyncResult> {
  return safeUpsert('payments', toPaymentRow(payment, businessId));
}

export async function syncExpenseToSupabase(expense: Expense, businessId?: string): Promise<SupabaseSyncResult> {
  return safeUpsert('expenses', toExpenseRow(expense, businessId));
}

export async function deleteExpenseFromSupabase(id: string, businessId?: string): Promise<SupabaseSyncResult> {
  return safeDelete('expenses', id, businessId);
}

export async function syncDiscountApprovalToSupabase(
  req: DiscountApprovalRequest,
  businessId?: string
): Promise<SupabaseSyncResult> {
  return safeUpsert('discount_approvals', toDiscountApprovalRow(req, businessId));
}

export async function syncNotificationToSupabase(
  item: NotificationItem,
  businessId?: string
): Promise<SupabaseSyncResult> {
  return safeUpsert('notifications', toNotificationRow(item, businessId));
}

export async function markNotificationReadInSupabase(id: string, businessId?: string): Promise<SupabaseSyncResult> {
  const client = getSafeClient();
  if (!client) return { success: false, skipped: true };
  try {
    const tableRef = client.from('notifications');
    if (!tableRef || typeof tableRef.update !== 'function') return { success: false, skipped: true };
    let q = tableRef.update({ read: true }).eq('id', id);
    if (businessId && typeof q?.eq === 'function') q = q.eq('business_id', cleanBiz(businessId));
    const { error } = await q;
    return error ? { success: false, error: error.message } : { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || String(err) };
  }
}

export async function markAllNotificationsReadInSupabase(businessId: string): Promise<SupabaseSyncResult> {
  const client = getSafeClient();
  if (!client) return { success: false, skipped: true };
  try {
    const tableRef = client.from('notifications');
    if (!tableRef || typeof tableRef.update !== 'function') return { success: false, skipped: true };
    const { error } = await tableRef.update({ read: true }).eq('business_id', cleanBiz(businessId));
    return error ? { success: false, error: error.message } : { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || String(err) };
  }
}

export async function clearNotificationsInSupabase(businessId: string): Promise<SupabaseSyncResult> {
  const client = getSafeClient();
  if (!client) return { success: false, skipped: true };
  try {
    const tableRef = client.from('notifications');
    if (!tableRef || typeof tableRef.delete !== 'function') return { success: false, skipped: true };
    const { error } = await tableRef.delete().eq('business_id', cleanBiz(businessId));
    return error ? { success: false, error: error.message } : { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || String(err) };
  }
}

export async function syncCustomRoleToSupabase(role: CustomRole, businessId?: string): Promise<SupabaseSyncResult> {
  return safeUpsert('custom_roles', {
    id: role.id,
    business_id: cleanBiz(role.businessId || businessId),
    name: role.name,
    description: role.description || '',
    permissions: role.permissions || [],
    action_permissions: role.actionPermissions || {},
    created_at: role.createdAt || new Date().toISOString()
  });
}

export async function deleteCustomRoleFromSupabase(id: string, businessId?: string): Promise<SupabaseSyncResult> {
  return safeDelete('custom_roles', id, businessId);
}

export async function syncDepartmentToSupabase(dept: Department, businessId?: string): Promise<SupabaseSyncResult> {
  return safeUpsert('departments', {
    id: dept.id,
    business_id: cleanBiz(dept.businessId || businessId),
    name: dept.name,
    code: dept.code || '',
    manager_name: dept.headOfDepartment || '',
    description: dept.description || '',
    staff_count: Number(dept.staffCount || 0)
  });
}

export async function syncStaffTaskToSupabase(task: StaffTask, businessId?: string): Promise<SupabaseSyncResult> {
  return safeUpsert('staff_tasks', {
    id: task.id,
    business_id: cleanBiz(task.businessId || businessId),
    branch_id: normalizeBranch(task.branchId),
    title: task.title,
    description: task.description || '',
    assigned_to_id: task.assignedToId,
    assigned_to_name: task.assignedToName,
    assigned_by_id: task.createdById,
    assigned_by_name: task.createdByName,
    priority: task.priority,
    status: task.status,
    due_date: task.dueDate || null,
    created_at: task.createdAt || new Date().toISOString()
  });
}

export async function syncBusinessSettingsToSupabase(
  settings: BusinessSettings,
  businessId?: string
): Promise<SupabaseSyncResult> {
  return safeUpsert('business_settings', toBusinessSettingsRow(settings, businessId), {
    onConflict: 'business_id'
  });
}

export async function syncSmsSettingsToSupabase(
  smsSettings: SmsSettings,
  businessId?: string
): Promise<SupabaseSyncResult> {
  const biz = cleanBiz(smsSettings.businessId || businessId);
  return safeUpsert(
    'sms_settings',
    {
      id: `sms-settings-${biz}`,
      business_id: biz,
      enabled: Boolean(smsSettings.isConfigured),
      provider: 'Proxy',
      sender_id: smsSettings.defaultSenderId || 'MILEMARKET',
      proxy_url: smsSettings.providerEndpoint || '',
      updated_at: smsSettings.updatedAt || new Date().toISOString()
    },
    { onConflict: 'business_id' }
  );
}

export async function syncSmsLogToSupabase(log: SmsLogItem, businessId?: string): Promise<SupabaseSyncResult> {
  return safeUpsert('sms_history', {
    id: log.id,
    business_id: cleanBiz(log.businessId || businessId),
    user_id: log.initiatedByUserId || null,
    user_name: log.initiatedByUserName || 'Staff',
    user_role: 'Staff',
    branch_id: normalizeBranch(log.branchId),
    recipient: log.recipientPhone,
    recipient_count: Number(log.segmentsCount || 1),
    message: log.message,
    sender_id: log.senderId || 'MILEMARKET',
    status: String(log.status || 'Sent').toLowerCase(),
    provider_message_id: log.gatewayMessageId || null,
    response_summary: log.providerResponse || null,
    error_details: log.errorMessage || null,
    created_at: log.createdAt || new Date().toISOString()
  });
}

export async function syncAuditLogToSupabase(
  log: AuditLogItem,
  businessId?: string
): Promise<SupabaseSyncResult> {
  return safeUpsert('audit_logs', {
    id: log.id,
    business_id: cleanBiz(log.businessId || log.organizationId || businessId),
    user_id: log.performedByUid || log.user || 'system',
    user_name: log.performedBy || log.user || 'Staff',
    user_role: 'Staff',
    branch_id: normalizeBranch(log.branchId),
    action: log.action,
    module: log.module,
    record_id: log.recordId || null,
    description: log.description || '',
    ip_address: log.ip || null,
    timestamp: log.timestamp || new Date().toISOString(),
    created_at: log.timestamp || new Date().toISOString()
  });
}

export async function syncLoginHistoryToSupabase(
  entry: LoginHistoryEntry,
  businessId?: string
): Promise<SupabaseSyncResult> {
  return safeUpsert('login_history', {
    id: entry.id,
    business_id: cleanBiz(entry.businessId || businessId),
    user_id: entry.userId || entry.email,
    user_name: entry.userName || entry.email,
    email: entry.email,
    ip_address: entry.ip || null,
    device: entry.device || null,
    status: entry.status || 'Success',
    timestamp: entry.timestamp || new Date().toISOString(),
    created_at: entry.timestamp || new Date().toISOString()
  });
}

// Project Management Helpers
export async function syncProjectClientToSupabase(client: ProjectClient): Promise<SupabaseSyncResult> {
  return safeUpsert('project_clients', {
    id: client.id,
    business_id: cleanBiz(client.businessId),
    name: client.name,
    email: client.email,
    phone: client.phone || '',
    address: client.address || '',
    company: client.website || '',
    created_at: client.createdAt || new Date().toISOString()
  });
}

export async function deleteProjectClientFromSupabase(id: string, businessId?: string): Promise<SupabaseSyncResult> {
  return safeDelete('project_clients', id, businessId);
}

export async function syncErpProjectToSupabase(project: ErpProject): Promise<SupabaseSyncResult> {
  return safeUpsert('erp_projects', {
    id: project.id,
    business_id: cleanBiz(project.businessId),
    name: project.title,
    client_id: project.clientId,
    end_date: project.dueDate || '',
    budget: Number(project.totalBudget || 0),
    status: project.status || 'Planning',
    created_at: project.createdAt || new Date().toISOString()
  });
}

export async function deleteErpProjectFromSupabase(id: string, businessId?: string): Promise<SupabaseSyncResult> {
  return safeDelete('erp_projects', id, businessId);
}

export async function syncProjectEmployeeToSupabase(employee: ProjectEmployee): Promise<SupabaseSyncResult> {
  return safeUpsert('project_employees', {
    id: employee.id,
    business_id: cleanBiz(employee.businessId),
    name: employee.name,
    email: employee.email || '',
    role: employee.role,
    hourly_rate: Number(employee.hourlyRate || 0),
    created_at: employee.createdAt || new Date().toISOString()
  });
}

export async function deleteProjectEmployeeFromSupabase(id: string, businessId?: string): Promise<SupabaseSyncResult> {
  return safeDelete('project_employees', id, businessId);
}

export async function syncProjectAssignmentToSupabase(assignment: ProjectAssignment): Promise<SupabaseSyncResult> {
  return safeUpsert('project_assignments', {
    id: assignment.id,
    business_id: cleanBiz(assignment.businessId),
    project_id: assignment.projectId,
    employee_id: assignment.employeeId,
    role: assignment.roleOnProject,
    allocated_hours: Number(assignment.hoursAllocated || 0),
    created_at: assignment.createdAt || new Date().toISOString()
  });
}

export async function deleteProjectAssignmentFromSupabase(id: string, businessId?: string): Promise<SupabaseSyncResult> {
  return safeDelete('project_assignments', id, businessId);
}

export async function syncProjectInvoiceToSupabase(invoice: ProjectInvoice): Promise<SupabaseSyncResult> {
  return safeUpsert('project_invoices', {
    id: invoice.id,
    business_id: cleanBiz(invoice.businessId),
    invoice_number: `INV-${invoice.id.slice(0, 6).toUpperCase()}`,
    project_id: invoice.projectId,
    amount: Number(invoice.amount || 0),
    total_amount: Number(invoice.amount || 0),
    issue_date: invoice.issueDate || '',
    due_date: invoice.dueDate || '',
    status: invoice.status || 'Draft',
    created_at: invoice.createdAt || new Date().toISOString()
  });
}

export async function deleteProjectInvoiceFromSupabase(id: string, businessId?: string): Promise<SupabaseSyncResult> {
  return safeDelete('project_invoices', id, businessId);
}

// ------------------------------------------------------------------------------
// REALTIME SUBSCRIPTION ENGINE
// ------------------------------------------------------------------------------

const REALTIME_TABLES = [
  'branches',
  'staff',
  'customers',
  'suppliers',
  'categories',
  'products',
  'inventory_movements',
  'sales_orders',
  'payments',
  'expenses',
  'discount_approvals',
  'notifications',
  'custom_roles',
  'business_settings',
  'sms_history',
  'audit_logs'
];

export function subscribeToSupabaseRealtime(
  businessId: string,
  restrictedBranchId: string | undefined,
  onTableChange: (change: SupabaseRealtimeChangePayload) => void
): () => void {
  const client = getSafeClient();
  // Guard strictly for test mocks or offline mode where .channel is absent
  if (!client || typeof client.channel !== 'function') {
    return () => {};
  }

  const cleanBusiness = cleanBiz(businessId);
  const cleanBranch = normalizeBranch(restrictedBranchId);

  try {
    const channel = client.channel(`milemarkettz-erp-${cleanBusiness}-${cleanBranch || 'all'}`);
    if (!channel || typeof channel.on !== 'function' || typeof channel.subscribe !== 'function') {
      return () => {};
    }

    for (const table of REALTIME_TABLES) {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table },
        (payload: any) => {
          const newRow = (payload?.new && Object.keys(payload.new).length > 0 ? payload.new : null) as Record<string, any> | null;
          const oldRow = (payload?.old && Object.keys(payload.old).length > 0 ? payload.old : null) as Record<string, any> | null;
          const targetRow = newRow || oldRow;
          if (!targetRow) return;

          const rowBiz = targetRow.business_id;
          if (rowBiz && rowBiz !== cleanBusiness) return;
          if (!rowBiz && cleanBusiness !== 'biz-default') return;

          if (cleanBranch && targetRow.branch_id && targetRow.branch_id !== cleanBranch) {
            return;
          }

          onTableChange({
            table,
            eventType: payload?.eventType || 'UPDATE',
            newRow,
            oldRow
          });
        }
      );
    }

    channel.subscribe();

    return () => {
      try {
        if (typeof client.removeChannel === 'function') {
          client.removeChannel(channel);
        } else if (typeof channel.unsubscribe === 'function') {
          channel.unsubscribe();
        }
      } catch {
        // Ignore cleanup errors
      }
    };
  } catch {
    return () => {};
  }
}

/**
 * Lightweight diagnostic check verifying live HTTP reachability to the configured Supabase project.
 */
export async function verifySupabaseDatabaseConnection(): Promise<{
  reachable: boolean;
  url: string;
  schemaReady: boolean;
  error?: string;
}> {
  const cfg = getSupabaseConfig();
  const client = getSafeClient();
  if (!client) {
    return {
      reachable: false,
      url: cfg.url,
      schemaReady: false,
      error: 'Supabase client is not configured'
    };
  }

  try {
    const { error } = await client.from('branches').select('id').limit(1);
    if (!error) {
      return { reachable: true, url: cfg.url, schemaReady: true };
    }
    const msg = String(error.message || '');
    const missingTable =
      error.code === '42P01' ||
      error.code === 'PGRST205' ||
      msg.includes('does not exist') ||
      msg.includes('schema cache');
    return {
      reachable: true,
      url: cfg.url,
      schemaReady: !missingTable,
      error: msg
    };
  } catch (err: any) {
    return {
      reachable: false,
      url: cfg.url,
      schemaReady: false,
      error: err?.message || String(err)
    };
  }
}
