import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabaseClient';
import { Order, OrderPaymentSplit, PaymentStatus, SaleSource } from '../types/erp';
import { getFirebaseAuth, getFirebaseDb, doc, setDoc, deleteDoc, OperationType, handleFirestoreError } from '../firebase';
import { isValidFirestoreId, sanitizeForFirestore } from './firestoreReportingService';
import {
  syncBranchToSupabase,
  deleteBranchFromSupabase,
  syncProductToSupabase,
  deleteProductFromSupabase,
  syncExpenseToSupabase,
  deleteExpenseFromSupabase,
  syncInventoryMovementToSupabase,
  syncOrderToSupabase,
  syncCustomerToSupabase,
  deleteCustomerFromSupabase,
  syncSupplierToSupabase,
  deleteSupplierFromSupabase,
  syncCategoryToSupabase,
  deleteCategoryFromSupabase,
  syncPaymentToSupabase,
  syncBusinessSettingsToSupabase
} from './supabaseDataService';

export interface OfflineSaleTransaction {
  id: string; // Internal queue ID
  businessId?: string;
  orderId: string;
  orderNumber: string;
  branchId: string;
  cashierId?: string;
  cashierName?: string;
  customerName?: string;
  customerPhone?: string;
  items: Array<{
    productId: string;
    name: string;
    price: number;
    quantity: number;
  }>;
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  paymentMethod: string;
  paymentStatus?: PaymentStatus;
  saleSource?: SaleSource;
  idempotencyKey?: string;
  paymentsBreakdown?: OrderPaymentSplit[];
  cashTendered?: number;
  changeDue?: number;
  efdReceiptNumber: string;
  efdZNumber?: string;
  notes?: string;
  createdAt: string;
  queuedAt: string;
  status: 'pending' | 'syncing' | 'synced' | 'failed';
  error?: string;
  syncedAt?: string;
  retryCount: number;
}

export type OfflineActionType =
  | 'branch_upsert'
  | 'branch_delete'
  | 'product_upsert'
  | 'product_delete'
  | 'expense_upsert'
  | 'expense_delete'
  | 'inventory_tx'
  | 'order_upsert'
  | 'customer_upsert'
  | 'customer_delete'
  | 'supplier_upsert'
  | 'supplier_delete'
  | 'category_upsert'
  | 'category_delete'
  | 'payment_upsert'
  | 'settings_upsert'
  | 'db_snapshot';

export type OfflineFirestoreCollection =
  | 'branches'
  | 'products'
  | 'expenses'
  | 'inventoryTransactions'
  | 'orders'
  | 'customers'
  | 'suppliers'
  | 'categories'
  | 'payments'
  | 'businesses';

export interface OfflineAction {
  id: string;
  type: OfflineActionType;
  businessId: string;
  collectionName: OfflineFirestoreCollection;
  documentId: string;
  operation: 'upsert' | 'delete';
  payload?: Record<string, any>;
  summary: string;
  queuedAt: string;
  status: 'pending' | 'syncing' | 'synced' | 'failed';
  error?: string;
  syncedAt?: string;
  retryCount: number;
}

const OFFLINE_QUEUE_KEY = 'milemarket_pos_offline_transactions';
const OFFLINE_ACTIONS_QUEUE_KEY = 'milemarket_offline_actions_queue';
const SIMULATED_OFFLINE_KEY = 'milemarket_pos_simulated_offline';
const SYNC_EVENT_NAME = 'milemarket_offline_sync_event';

/**
 * Retrieve current simulated offline state
 */
export function getSimulatedOffline(): boolean {
  try {
    return localStorage.getItem(SIMULATED_OFFLINE_KEY) === 'true';
  } catch {
    return false;
  }
}

/**
 * Set or toggle simulated offline state for testing
 */
export function setSimulatedOffline(value: boolean): void {
  try {
    localStorage.setItem(SIMULATED_OFFLINE_KEY, value ? 'true' : 'false');
    notifySyncListeners();
  } catch (e) {
    console.error('Failed to set simulated offline state:', e);
  }
}

/**
 * Check if the application currently has active network connectivity
 * Accounts for real browser connection and manual simulated offline mode
 */
export function isNetworkOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  if (getSimulatedOffline()) return false;
  return navigator.onLine;
}

/**
 * Read all queued POS transactions from localStorage
 */
export function getOfflineTransactions(): OfflineSaleTransaction[] {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch (err) {
    console.error('Error reading offline transactions from localStorage:', err);
    return [];
  }
}

/**
 * Save POS transactions array to localStorage
 */
function saveOfflineTransactions(list: OfflineSaleTransaction[]): void {
  try {
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(list));
    notifySyncListeners();
  } catch (err) {
    console.error('Error saving offline transactions to localStorage:', err);
  }
}

/**
 * Read all queued generic local-first offline actions from localStorage
 */
export function getOfflineActions(): OfflineAction[] {
  try {
    const raw = localStorage.getItem(OFFLINE_ACTIONS_QUEUE_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch (err) {
    console.error('Error reading offline actions from localStorage:', err);
    return [];
  }
}

/**
 * Save offline actions array to localStorage
 */
function saveOfflineActions(list: OfflineAction[]): void {
  try {
    localStorage.setItem(OFFLINE_ACTIONS_QUEUE_KEY, JSON.stringify(list));
    notifySyncListeners();
  } catch (err) {
    console.error('Error saving offline actions to localStorage:', err);
  }
}

/**
 * Queue a generic local-first offline action (branch, product, stock, expense, snapshot)
 * Deduplicates pending/failed mutations for the same business + collection + document.
 */
export function queueOfflineAction(
  actionInput: Omit<OfflineAction, 'id' | 'queuedAt' | 'status' | 'retryCount'>
): OfflineAction {
  const current = getOfflineActions();
  const cleanBizId = (actionInput.businessId || 'biz-default').trim();
  const cleanDocId = (actionInput.documentId || '').trim();

  const existingIndex = current.findIndex(
    a =>
      (a.status === 'pending' || a.status === 'failed') &&
      a.businessId === cleanBizId &&
      a.collectionName === actionInput.collectionName &&
      a.documentId === cleanDocId
  );

  const nextAction: OfflineAction = {
    id:
      existingIndex >= 0
        ? current[existingIndex].id
        : 'act_' + Math.random().toString(36).substring(2, 9) + '_' + Date.now().toString(36),
    type: actionInput.type,
    businessId: cleanBizId,
    collectionName: actionInput.collectionName,
    documentId: cleanDocId,
    operation: actionInput.operation,
    payload: actionInput.payload ? sanitizeForFirestore(actionInput.payload) : undefined,
    summary: actionInput.summary,
    queuedAt: new Date().toISOString(),
    status: 'pending',
    retryCount: existingIndex >= 0 ? current[existingIndex].retryCount : 0
  };

  let updated: OfflineAction[];
  if (existingIndex >= 0) {
    updated = [...current];
    updated[existingIndex] = nextAction;
  } else {
    updated = [nextAction, ...current];
  }

  saveOfflineActions(updated);
  return nextAction;
}

export function removeOfflineAction(id: string): void {
  const current = getOfflineActions();
  saveOfflineActions(current.filter(a => a.id !== id));
}

export function clearSyncedOfflineActions(): void {
  const current = getOfflineActions();
  saveOfflineActions(current.filter(a => a.status !== 'synced'));
}

export function clearAllOfflineActions(): void {
  saveOfflineActions([]);
}

/**
 * Queue a POS transaction in localStorage when offline or when remote sync fails
 */
export function queueOfflineTransaction(
  order: Order,
  cashierName?: string,
  customerName?: string
): OfflineSaleTransaction {
  const currentQueue = getOfflineTransactions();

  // Avoid duplicate queueing of the same order
  const existing = currentQueue.find(item => item.orderId === order.id || item.orderNumber === order.number);
  if (existing) {
    return existing;
  }

  const tx: OfflineSaleTransaction = {
    id: 'off_' + Math.random().toString(36).substring(2, 9) + '_' + Date.now().toString(36),
    businessId: order.businessId || 'biz-default',
    orderId: order.id,
    orderNumber: order.number,
    branchId: order.branchId || '',
    cashierName: cashierName || 'Cashier',
    customerName: customerName || 'Walk-in Customer',
    items: order.items.map(it => ({
      productId: it.productId,
      name: it.name,
      price: it.price,
      quantity: it.quantity
    })),
    subtotal: order.subtotal,
    discount: order.discount,
    tax: order.tax,
    total: order.total,
    paymentMethod: order.paymentMethod || 'Cash',
    paymentStatus: order.paymentStatus || 'Paid',
    saleSource: order.saleSource || 'POS',
    idempotencyKey: order.idempotencyKey,
    paymentsBreakdown: order.paymentsBreakdown,
    cashTendered: order.cashTendered,
    changeDue: order.changeDue,
    cashierId: order.cashierId,
    efdReceiptNumber: order.efdReceiptNumber || 'EFD-OFFLINE',
    efdZNumber: order.efdZNumber,
    notes: order.notes,
    createdAt: order.createdAt,
    queuedAt: new Date().toISOString(),
    status: 'pending',
    retryCount: 0
  };

  const updatedQueue = [tx, ...currentQueue];
  saveOfflineTransactions(updatedQueue);
  return tx;
}

/**
 * Remove a specific transaction from the queue
 */
export function removeOfflineTransaction(id: string): void {
  const currentQueue = getOfflineTransactions();
  const updated = currentQueue.filter(t => t.id !== id && t.orderId !== id);
  saveOfflineTransactions(updated);
}

/**
 * Clear all offline transactions
 */
export function clearAllOfflineTransactions(): void {
  saveOfflineTransactions([]);
}

/**
 * Clear only transactions that have been successfully synced
 */
export function clearSyncedOfflineTransactions(): void {
  const currentQueue = getOfflineTransactions();
  const updated = currentQueue.filter(t => t.status !== 'synced');
  saveOfflineTransactions(updated);
}

/**
 * Get count of queued POS transactions waiting to be synced
 */
export function getPendingOfflineTransactionsCount(): number {
  const list = getOfflineTransactions();
  return list.filter(t => t.status === 'pending' || t.status === 'failed').length;
}

/**
 * Get count of generic local-first offline actions waiting to be synced
 */
export function getPendingOfflineActionsCount(): number {
  const list = getOfflineActions();
  return list.filter(a => a.status === 'pending' || a.status === 'failed').length;
}

/**
 * Get total count of ALL pending local-first offline transactions & actions
 */
export function getPendingOfflineCount(): number {
  return getPendingOfflineTransactionsCount() + getPendingOfflineActionsCount();
}

function extractReadableSyncError(err: any): string {
  const raw = err?.message || String(err || 'Sync failed');
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.error === 'string') {
      return parsed.error;
    }
  } catch {}
  return raw;
}

/**
 * Push a single queued POS transaction directly to Cloud Firestore (`businesses/{bizId}/orders/{orderId}`)
 * and append an immutable audit record in `system_audit_logs`.
 */
async function pushOfflineSaleToFirestore(item: OfflineSaleTransaction): Promise<boolean> {
  const currentFbUser = getFirebaseAuth().currentUser;
  if (!currentFbUser) return false;

  const bizId = (item.businessId || 'biz-default').trim();
  const orderId = (item.orderId || '').trim();
  if (!isValidFirestoreId(bizId) || !isValidFirestoreId(orderId)) {
    throw new Error(`Invalid Firestore ID for order sync (${bizId}/${orderId})`);
  }

  const nowIso = new Date().toISOString();
  const orderPath = `businesses/${bizId}/orders/${orderId}`;
  const orderPayload = sanitizeForFirestore({
    id: orderId,
    businessId: bizId,
    number: item.orderNumber,
    branchId: item.branchId || 'br-hq-primary',
    cashierId: item.cashierId || currentFbUser.uid,
    cashierName: item.cashierName || currentFbUser.displayName || 'Cashier',
    customerName: item.customerName || 'Walk-in Customer',
    customerPhone: item.customerPhone,
    items: item.items,
    subtotal: item.subtotal,
    discount: item.discount || 0,
    tax: item.tax || 0,
    total: item.total,
    paymentMethod: item.paymentMethod,
    paymentStatus: item.paymentStatus || 'Paid',
    saleSource: item.saleSource || 'POS',
    idempotencyKey: item.idempotencyKey,
    paymentsBreakdown: item.paymentsBreakdown || [],
    cashTendered: item.cashTendered,
    changeDue: item.changeDue,
    efdReceiptNumber: item.efdReceiptNumber,
    efdZNumber: item.efdZNumber,
    notes: item.notes,
    status: 'Completed',
    createdAt: item.createdAt,
    syncedAt: nowIso,
    updatedAt: nowIso
  });

  try {
    await setDoc(doc(getFirebaseDb(), 'businesses', bizId, 'orders', orderId), orderPayload, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, orderPath);
  }

  // Write immutable audit record (non-blocking if rules/connectivity differ)
  const auditId = `offsync_${orderId}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  if (isValidFirestoreId(auditId)) {
    try {
      await setDoc(
        doc(getFirebaseDb(), 'system_audit_logs', auditId),
        sanitizeForFirestore({
          id: auditId,
          action: 'OFFLINE_POS_SYNC',
          actorUid: currentFbUser.uid,
          timestamp: nowIso,
          businessId: bizId,
          orderId,
          orderNumber: item.orderNumber,
          total: item.total
        })
      );
    } catch {
      // Immutable audit entry may already exist on retry; do not fail order sync
    }
  }

  return true;
}

/**
 * Push a generic local-first offline action directly to Cloud Firestore
 */
async function pushOfflineActionToFirestore(action: OfflineAction): Promise<boolean> {
  const currentFbUser = getFirebaseAuth().currentUser;
  if (!currentFbUser) return false;

  const bizId = (action.businessId || 'biz-default').trim();
  const docId = (action.documentId || '').trim();
  if (!isValidFirestoreId(bizId) || !isValidFirestoreId(docId)) {
    throw new Error(`Invalid Firestore ID for offline action (${action.collectionName}/${docId})`);
  }

  const nowIso = new Date().toISOString();
  const fsDb = getFirebaseDb();

  if (action.collectionName === 'businesses') {
    const path = `businesses/${bizId}`;
    const payload = sanitizeForFirestore({
      ...(action.payload || {}),
      businessId: bizId,
      ownerUid: currentFbUser.uid,
      updatedAt: nowIso
    });
    try {
      await setDoc(doc(fsDb, 'businesses', bizId), payload, { merge: true });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
    return true;
  }

  const path = `businesses/${bizId}/${action.collectionName}/${docId}`;
  const targetRef = doc(fsDb, 'businesses', bizId, action.collectionName, docId);

  if (action.operation === 'delete') {
    try {
      await deleteDoc(targetRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
    return true;
  }

  const payload = sanitizeForFirestore({
    ...(action.payload || {}),
    id: docId,
    businessId: bizId,
    updatedAt: nowIso
  });

  try {
    await setDoc(targetRef, payload, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
  return true;
}

async function pushOfflineActionToSupabase(action: OfflineAction): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  const bizId = (action.businessId || 'biz-default').trim();
  const payload: any = action.payload || {};
  const id = action.documentId || payload.id;

  let res = { success: false, skipped: true } as { success: boolean; skipped?: boolean; error?: string };

  if (action.type === 'branch_upsert') {
    res = await syncBranchToSupabase({ ...payload, id }, bizId);
  } else if (action.type === 'branch_delete') {
    res = await deleteBranchFromSupabase(id, bizId);
  } else if (action.type === 'product_upsert') {
    res = await syncProductToSupabase({ ...payload, id }, bizId);
  } else if (action.type === 'product_delete') {
    res = await deleteProductFromSupabase(id, bizId);
  } else if (action.type === 'expense_upsert') {
    res = await syncExpenseToSupabase({ ...payload, id }, bizId);
  } else if (action.type === 'expense_delete') {
    res = await deleteExpenseFromSupabase(id, bizId);
  } else if (action.type === 'inventory_tx') {
    res = await syncInventoryMovementToSupabase({ ...payload, id }, bizId);
  } else if (action.type === 'order_upsert') {
    res = await syncOrderToSupabase({ ...payload, id }, bizId);
  } else if (action.type === 'customer_upsert') {
    res = await syncCustomerToSupabase({ ...payload, id }, bizId);
  } else if (action.type === 'customer_delete') {
    res = await deleteCustomerFromSupabase(id, bizId);
  } else if (action.type === 'supplier_upsert') {
    res = await syncSupplierToSupabase({ ...payload, id }, bizId);
  } else if (action.type === 'supplier_delete') {
    res = await deleteSupplierFromSupabase(id, bizId);
  } else if (action.type === 'category_upsert') {
    res = await syncCategoryToSupabase({ ...payload, id }, bizId);
  } else if (action.type === 'category_delete') {
    res = await deleteCategoryFromSupabase(id, bizId);
  } else if (action.type === 'payment_upsert') {
    res = await syncPaymentToSupabase({ ...payload, id }, bizId);
  } else if (action.type === 'settings_upsert' || action.type === 'db_snapshot') {
    if (payload.settings) {
      res = await syncBusinessSettingsToSupabase(payload.settings, bizId);
    } else if (payload.businessName) {
      res = await syncBusinessSettingsToSupabase(payload, bizId);
    }
  }

  return res.success;
}

/**
 * Sync all pending local-first offline transactions & actions to Cloud Firestore
 * (plus optional Supabase & Express server persistence when configured).
 */
export async function syncOfflineTransactionsToSupabase(): Promise<{
  total: number;
  synced: number;
  failed: number;
  errors: string[];
}> {
  const queue = getOfflineTransactions();
  const pendingTx = queue.filter(t => t.status === 'pending' || t.status === 'failed');

  const actionsQueue = getOfflineActions();
  const pendingActions = actionsQueue.filter(a => a.status === 'pending' || a.status === 'failed');

  const totalPending = pendingTx.length + pendingActions.length;
  if (totalPending === 0) {
    return { total: 0, synced: 0, failed: 0, errors: [] };
  }

  if (!isNetworkOnline()) {
    return {
      total: totalPending,
      synced: 0,
      failed: totalPending,
      errors: ['Cannot sync while in offline mode or simulated offline']
    };
  }

  const hasFirestoreAuth = Boolean(getFirebaseAuth().currentUser);
  const supabase = getSupabaseClient();
  const hasSupabase = Boolean(supabase && isSupabaseConfigured());

  if (!hasFirestoreAuth && !hasSupabase) {
    return {
      total: totalPending,
      synced: 0,
      failed: totalPending,
      errors: ['Waiting for active Firebase Authentication session to push offline changes to Firestore.']
    };
  }

  let syncedCount = 0;
  let failedCount = 0;
  const errors: string[] = [];

  // 1. Sync pending POS transactions
  const updatedQueue = [...queue];
  for (let i = 0; i < updatedQueue.length; i++) {
    const item = updatedQueue[i];
    if (item.status === 'synced') continue;

    item.status = 'syncing';
    saveOfflineTransactions(updatedQueue);

    try {
      let syncSuccessful = false;
      let firestoreErrMsg: string | null = null;

      // Primary target: Cloud Firestore
      if (hasFirestoreAuth) {
        try {
          const fsOk = await pushOfflineSaleToFirestore(item);
          if (fsOk) {
            syncSuccessful = true;
          }
        } catch (fsErr: any) {
          firestoreErrMsg = extractReadableSyncError(fsErr);
          console.warn('[OfflineSync] Firestore POS push failed:', firestoreErrMsg);
        }
      }

      // Secondary target: Supabase (when configured)
      if (hasSupabase && supabase) {
        try {
          const { error: orderError } = await supabase.from('sales_orders').upsert({
            id: item.orderId,
            business_id: item.businessId || 'biz-default',
            order_number: item.orderNumber,
            branch_id: item.branchId || null,
            cashier_id: item.cashierId || item.cashierName || 'Cashier',
            cashier_name: item.cashierName || 'Cashier',
            customer_name: item.customerName || 'Walk-in Customer',
            customer_phone: item.customerPhone || null,
            items: item.items,
            subtotal_amount: item.subtotal,
            total_amount: item.total,
            tax_amount: item.tax,
            discount_amount: item.discount || 0,
            payment_method: item.paymentMethod,
            payment_status: item.paymentStatus || 'Paid',
            sale_source: item.saleSource || 'POS',
            idempotency_key: item.idempotencyKey || null,
            payments_breakdown: item.paymentsBreakdown || [],
            efd_receipt_number: item.efdReceiptNumber,
            status: 'Completed',
            created_at: item.createdAt
          }, { onConflict: 'id' });

          if (!orderError) {
            syncSuccessful = true;
          } else {
            console.warn('[OfflineSync] Direct Supabase push note:', orderError.message);
          }

          try {
            await supabase.from('audit_logs').insert({
              user_id: item.cashierId || 'offline-sync',
              user_name: item.cashierName || 'Offline POS Sync',
              user_role: 'Cashier / Sales Staff',
              branch_id: item.branchId,
              action: 'OFFLINE_POS_SYNC',
              module: 'POS',
              record_id: item.orderId,
              description: `Synced offline order ${item.orderNumber} (TZS ${item.total.toLocaleString()}) via ${item.paymentMethod}`
            });
          } catch {}
        } catch (sbErr: any) {
          console.warn('[OfflineSync] Supabase direct write exception:', sbErr);
        }
      }

      // Optional backend persistence (/api/sync/offline-transactions)
      if (typeof window !== 'undefined' && !syncSuccessful) {
        try {
          const token = localStorage.getItem('mile_pos_auth_token');
          const base =
            window.location?.origin && window.location.origin !== 'null'
              ? window.location.origin
              : 'http://localhost:3000';
          const serverRes = await fetch(`${base}/api/sync/offline-transactions`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(token ? { Authorization: `Bearer ${token}` } : {})
            },
            body: JSON.stringify({
              transactions: [item],
              businessId: item.businessId || 'biz-default'
            })
          });

          if (serverRes.ok) {
            const data = await serverRes.json();
            if (data.success && data.synced > 0) {
              syncSuccessful = true;
            }
          }
        } catch (serverErr) {
          console.warn('[OfflineSync] Server backend sync note:', serverErr);
        }
      }

      if (!syncSuccessful) {
        throw new Error(firestoreErrMsg || 'Could not push transaction to Firestore or configured cloud database.');
      }

      item.status = 'synced';
      item.syncedAt = new Date().toISOString();
      item.error = undefined;
      syncedCount++;
    } catch (err: any) {
      item.status = 'failed';
      item.error = extractReadableSyncError(err);
      item.retryCount = (item.retryCount || 0) + 1;
      failedCount++;
      errors.push(`${item.orderNumber}: ${item.error}`);
    }
  }

  saveOfflineTransactions(updatedQueue);

  // 2. Sync pending generic local-first offline actions to Cloud Firestore & Supabase
  if (pendingActions.length > 0) {
    const updatedActions = [...actionsQueue];
    for (let i = 0; i < updatedActions.length; i++) {
      const act = updatedActions[i];
      if (act.status === 'synced') continue;

      act.status = 'syncing';
      saveOfflineActions(updatedActions);

      try {
        let actionSynced = false;
        let lastActionErr: any = null;

        if (hasFirestoreAuth) {
          try {
            const fsOk = await pushOfflineActionToFirestore(act);
            if (fsOk) actionSynced = true;
          } catch (fsErr) {
            lastActionErr = fsErr;
          }
        }

        if (hasSupabase) {
          try {
            const sbOk = await pushOfflineActionToSupabase(act);
            if (sbOk) actionSynced = true;
          } catch (sbErr) {
            lastActionErr = lastActionErr || sbErr;
          }
        }

        if (!actionSynced) {
          throw lastActionErr || new Error('Authentication session required to sync offline action to Firestore or Supabase.');
        }

        act.status = 'synced';
        act.syncedAt = new Date().toISOString();
        act.error = undefined;
        syncedCount++;
      } catch (err: any) {
        act.status = 'failed';
        act.error = extractReadableSyncError(err);
        act.retryCount = (act.retryCount || 0) + 1;
        failedCount++;
        errors.push(`${act.summary}: ${act.error}`);
      }
    }
    saveOfflineActions(updatedActions);
  }

  return {
    total: totalPending,
    synced: syncedCount,
    failed: failedCount,
    errors
  };
}

/**
 * Primary Firestore-named alias for syncing all local-first offline transactions and actions
 */
export async function syncOfflineTransactionsToFirestore(): Promise<{
  total: number;
  synced: number;
  failed: number;
  errors: string[];
}> {
  return syncOfflineTransactionsToSupabase();
}

/**
 * Event listener mechanism to broadcast connectivity & queue changes to React hooks
 */
function notifySyncListeners(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SYNC_EVENT_NAME));
  }
}

export function subscribeToSyncEvents(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};

  const handleOnline = () => callback();
  const handleOffline = () => callback();
  const handleCustom = () => callback();

  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);
  window.addEventListener(SYNC_EVENT_NAME, handleCustom);

  return () => {
    window.removeEventListener('online', handleOnline);
    window.removeEventListener('offline', handleOffline);
    window.removeEventListener(SYNC_EVENT_NAME, handleCustom);
  };
}
