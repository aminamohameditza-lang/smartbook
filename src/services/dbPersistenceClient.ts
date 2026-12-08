import { ErpDatabase, User, Branch } from '../types/erp';
import { apiClient } from './apiClient';
import { getFirebaseAuth, getFirebaseDb, doc, getDoc, setDoc, deleteDoc, OperationType, handleFirestoreError } from '../firebase';
import {
  fetchFirestoreBranchReportData,
  isValidFirestoreId,
  sanitizeForFirestore,
  syncBusinessBranchCollectionsToFirestore
} from './firestoreReportingService';

export const PRIMARY_DB_KEY = 'mile_pos_production_v6';

export const LEGACY_DB_KEYS = [
  'mile_pos_production_v5',
  'mile_pos_production_v4',
  'milemarket_production_db_v5',
  'milemarket_db_v5',
  'milemarket_db_v4',
  'mile_pos_v5',
  'mile_pos_v4'
];

export const SESSION_KEYS = [
  'mile_pos_current_user_id',
  'milemarket_user_session',
  'mile_pos_user_session',
  'currentUser',
  'user',
  'auth_user'
];

const LEGACY_DEMO_BRANCH_ID_SET = new Set(['br-arusha-02', 'br-mwanza-03', 'br-dodoma-04']);

function mergeArrayById<T extends { id?: string }>(primary: T[] = [], legacy: T[] = []): T[] {
  const map = new Map<string, T>();
  for (const item of legacy) {
    if (item && item.id) map.set(item.id, item);
  }
  for (const item of primary) {
    if (item && item.id) {
      map.set(item.id, { ...(map.get(item.id) || {}), ...item });
    }
  }
  return Array.from(map.values());
}

/**
 * Scans current PRIMARY_DB_KEY and all legacy localStorage keys so user/business records
 * are never lost across storage key version upgrades.
 */
export function scanAndMigrateAllLegacyKeys(): Partial<ErpDatabase> | null {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return null;

  const parseKey = (key: string): Partial<ErpDatabase> | null => {
    try {
      const raw = localStorage.getItem(key);
      if (!raw || !raw.trim().startsWith('{')) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? (parsed as Partial<ErpDatabase>) : null;
    } catch {
      return null;
    }
  };

  let primary = parseKey(PRIMARY_DB_KEY);
  let migratedAnyLegacy = false;

  for (const legacyKey of LEGACY_DB_KEYS) {
    const legacyData = parseKey(legacyKey);
    if (!legacyData) continue;
    migratedAnyLegacy = true;
    if (!primary) {
      primary = legacyData;
    } else {
      primary = {
        ...legacyData,
        ...primary,
        users: mergeArrayById(primary.users as any, legacyData.users as any) as User[],
        branches: mergeArrayById(primary.branches as any, legacyData.branches as any) as Branch[],
        products: mergeArrayById(primary.products as any, legacyData.products as any),
        orders: mergeArrayById(primary.orders as any, legacyData.orders as any),
        customers: mergeArrayById(primary.customers as any, legacyData.customers as any),
        suppliers: mergeArrayById(primary.suppliers as any, legacyData.suppliers as any),
        expenses: mergeArrayById(primary.expenses as any, legacyData.expenses as any),
        payments: mergeArrayById(primary.payments as any, legacyData.payments as any),
        inventoryTransactions: mergeArrayById(primary.inventoryTransactions as any, legacyData.inventoryTransactions as any)
      };
    }
  }

  if (primary && migratedAnyLegacy) {
    try {
      localStorage.setItem(PRIMARY_DB_KEY, JSON.stringify(primary));
    } catch {}
  }

  return primary;
}

/**
 * Strips known legacy demo branch IDs from cached IndexedDB/local snapshots while preserving
 * all legitimate tenant and biz-default records.
 */
export function scrubLegacyDemoCache(dbState: ErpDatabase): ErpDatabase {
  if (!dbState || typeof dbState !== 'object') return dbState;
  const cleanedBranches = Array.isArray(dbState.branches)
    ? dbState.branches.filter(b => b && !LEGACY_DEMO_BRANCH_ID_SET.has(b.id))
    : [];
  return {
    ...dbState,
    branches: cleanedBranches
  };
}

export type SyncErrorCategory =
  | 'network_error'
  | 'auth_error'
  | 'permission_denied'
  | 'missing_endpoint'
  | 'server_error';

export interface SyncFetchResult<T> {
  ok: boolean;
  data: T | null;
  errorCategory?: SyncErrorCategory;
  errorMessage?: string;
  httpStatus?: number;
}

export function classifySyncError(err: any): { category: SyncErrorCategory; message: string; httpStatus?: number } {
  const status = typeof err?.status === 'number' ? err.status : undefined;
  const code = String(err?.code || '').toLowerCase();
  const rawMsg = String(err?.message || err || 'Unknown sync error');
  const lower = rawMsg.toLowerCase();

  if (status === 401 || code === 'unauthorized' || code.includes('unauthenticated')) {
    return { category: 'auth_error', message: rawMsg, httpStatus: status };
  }
  if (status === 403 || code.includes('permission-denied') || lower.includes('missing or insufficient permissions')) {
    return { category: 'permission_denied', message: rawMsg, httpStatus: status };
  }
  if (status === 404 || status === 405 || code === 'not_found') {
    return { category: 'missing_endpoint', message: rawMsg, httpStatus: status };
  }
  if (
    err?.isNetworkError ||
    err?.name === 'TypeError' ||
    lower.includes('failed to fetch') ||
    lower.includes('network') ||
    lower.includes('offline') ||
    code.includes('unavailable')
  ) {
    return { category: 'network_error', message: rawMsg, httpStatus: status };
  }
  return { category: 'server_error', message: rawMsg, httpStatus: status };
}

/**
 * Fetch persistent state from backend server with explicit error categorization
 */
export async function fetchServerDatabaseStateDetailed(businessId?: string): Promise<SyncFetchResult<ErpDatabase>> {
  try {
    const res = await apiClient.db.getState(businessId);
    if (res.data && res.data.success && res.data.db) {
      return { ok: true, data: res.data.db as ErpDatabase, httpStatus: res.status };
    }
    return {
      ok: false,
      data: null,
      errorCategory: 'server_error',
      errorMessage: res.data?.error || 'Backend returned empty database state.',
      httpStatus: res.status
    };
  } catch (err: any) {
    if (err?.isRaceCondition) {
      return { ok: true, data: null };
    }
    const classified = classifySyncError(err);
    console.info('[Persistence Client] Backend state fetch note:', classified);
    return {
      ok: false,
      data: null,
      errorCategory: classified.category,
      errorMessage: classified.message,
      httpStatus: classified.httpStatus
    };
  }
}

/**
 * Fetch persistent state from backend server strictly scoped to authorized businessId
 */
export async function fetchServerDatabaseState(businessId?: string): Promise<ErpDatabase | null> {
  const res = await fetchServerDatabaseStateDetailed(businessId);
  return res.data;
}

/**
 * Fetch persistent state from Firestore with explicit error categorization
 */
export async function fetchFirestoreBusinessStateDetailed(
  businessId?: string
): Promise<SyncFetchResult<Partial<ErpDatabase>>> {
  if (!getFirebaseAuth().currentUser) {
    return {
      ok: false,
      data: null,
      errorCategory: 'auth_error',
      errorMessage: 'No active Firebase Authentication session.'
    };
  }
  const cleanBizId = (businessId || '').trim();
  if (!isValidFirestoreId(cleanBizId)) {
    return {
      ok: false,
      data: null,
      errorCategory: 'server_error',
      errorMessage: 'Invalid business ID for Firestore query.'
    };
  }

  try {
    const [bizDocSnap, subSnap] = await Promise.all([
      getDoc(doc(getFirebaseDb(), 'businesses', cleanBizId)),
      fetchFirestoreBranchReportData(cleanBizId, 'all')
    ]);

    if (subSnap.error && !bizDocSnap.exists()) {
      const classified = classifySyncError(subSnap.error);
      return {
        ok: false,
        data: null,
        errorCategory: classified.category,
        errorMessage: classified.message
      };
    }

    const baseData = bizDocSnap.exists() ? (bizDocSnap.data() as Partial<ErpDatabase>) : null;
    const hasSubData =
      subSnap.branches.length > 0 ||
      subSnap.orders.length > 0 ||
      subSnap.expenses.length > 0 ||
      subSnap.products.length > 0 ||
      subSnap.inventoryTransactions.length > 0;

    if (!baseData && !hasSubData) {
      return { ok: true, data: null };
    }

    return {
      ok: true,
      data: {
        ...(baseData || {}),
        branches: subSnap.branches.length > 0 ? subSnap.branches : (baseData?.branches || []),
        orders: subSnap.orders.length > 0 ? subSnap.orders : (baseData?.orders || []),
        expenses: subSnap.expenses.length > 0 ? subSnap.expenses : (baseData?.expenses || []),
        products: subSnap.products.length > 0 ? subSnap.products : (baseData?.products || []),
        inventoryTransactions:
          subSnap.inventoryTransactions.length > 0
            ? subSnap.inventoryTransactions
            : (baseData?.inventoryTransactions || [])
      }
    };
  } catch (err) {
    const classified = classifySyncError(err);
    try {
      handleFirestoreError(err, OperationType.GET, `businesses/${cleanBizId}`);
    } catch {}
    return {
      ok: false,
      data: null,
      errorCategory: classified.category,
      errorMessage: classified.message
    };
  }
}

/**
 * Fetch persistent state from Firestore strictly scoped to authorized businessId
 */
export async function fetchFirestoreBusinessState(businessId?: string): Promise<Partial<ErpDatabase> | null> {
  const res = await fetchFirestoreBusinessStateDetailed(businessId);
  return res.data;
}

/**
 * Immediately syncs a single branch create/update to Firestore `businesses/{bizId}/branches/{branchId}`
 * and Express `/api/branches`.
 */
export async function syncBranchImmediately(businessId: string, branch: Branch): Promise<{
  firestoreOk: boolean;
  serverOk: boolean;
  error?: string;
}> {
  const cleanBizId = (businessId || branch.businessId || 'biz-default').trim();
  let firestoreOk = false;
  let serverOk = false;
  let lastErr: string | undefined;

  if (getFirebaseAuth().currentUser && isValidFirestoreId(cleanBizId) && isValidFirestoreId(branch.id)) {
    try {
      const payload = sanitizeForFirestore({
        ...branch,
        businessId: cleanBizId,
        updatedAt: new Date().toISOString()
      });
      await setDoc(doc(getFirebaseDb(), 'businesses', cleanBizId, 'branches', branch.id), payload, { merge: true });
      firestoreOk = true;
    } catch (err: any) {
      lastErr = err?.message || String(err);
      console.warn('[Persistence Client] Immediate Firestore branch write warning:', lastErr);
    }
  }

  try {
    const res = await apiClient.branches.save(branch, cleanBizId);
    if (res.data?.success) {
      serverOk = true;
    }
  } catch (err: any) {
    if (!lastErr) lastErr = err?.message || String(err);
  }

  return { firestoreOk, serverOk, error: lastErr };
}

/**
 * Immediately deletes a branch from Firestore `businesses/{bizId}/branches/{branchId}` and Express `/api/branches/:id`.
 */
export async function deleteBranchImmediately(businessId: string, branchId: string): Promise<void> {
  const cleanBizId = (businessId || 'biz-default').trim();
  if (getFirebaseAuth().currentUser && isValidFirestoreId(cleanBizId) && isValidFirestoreId(branchId)) {
    try {
      await deleteDoc(doc(getFirebaseDb(), 'businesses', cleanBizId, 'branches', branchId));
    } catch (err: any) {
      console.warn('[Persistence Client] Immediate Firestore branch delete warning:', err?.message || err);
    }
  }
  try {
    await apiClient.branches.delete(branchId, cleanBizId);
  } catch {
    // Non-fatal if Express endpoint unreachable
  }
}

/**
 * Push database state to backend server partitioned by businessId
 */
export async function syncDatabaseToServer(dbState: ErpDatabase, businessId?: string): Promise<boolean> {
  const cleanBizId = businessId || dbState.users?.[0]?.businessId || 'biz-default';
  let firestoreOk = false;
  const currentFbUser = getFirebaseAuth().currentUser;

  if (currentFbUser && isValidFirestoreId(cleanBizId)) {
    try {
      const docRef = doc(getFirebaseDb(), 'businesses', cleanBizId);
      const sanitizedState = sanitizeForFirestore({
        ...dbState,
        businessId: cleanBizId,
        ownerUid: currentFbUser.uid,
        updatedAt: new Date().toISOString()
      });
      await setDoc(docRef, sanitizedState, { merge: true });
      await syncBusinessBranchCollectionsToFirestore(dbState, cleanBizId);
      firestoreOk = true;
    } catch (fsErr) {
      try {
        handleFirestoreError(fsErr, OperationType.WRITE, `businesses/${cleanBizId}`);
      } catch {}
      console.warn('Firestore sync note:', fsErr);
    }
  }

  try {
    const res = await apiClient.db.sync(dbState, cleanBizId);
    return Boolean((res.data && res.data.success) || firestoreOk);
  } catch (err: any) {
    if (err?.isRaceCondition) {
      return true;
    }
    console.warn('[Persistence Client] Backend sync note:', err?.message || err);
    return firestoreOk;
  }
}

/**
 * Safe transactional reset of test/demo records for the authorized tenant only.
 * Takes a pre-reset snapshot backup, requires Super Administrator confirmation.
 */
export async function resetServerDatabase(
  businessId: string,
  userId: string,
  confirmPassword: string
): Promise<{ success: boolean; message: string; db?: ErpDatabase; backupName?: string }> {
  try {
    const res = await apiClient.db.reset(businessId, userId, confirmPassword);
    if (res.data && res.data.success) {
      return {
        success: true,
        message: res.data.message || 'System reset successfully',
        db: res.data.db,
        backupName: (res.data as any).backupName
      };
    }
    return {
      success: false,
      message: res.data?.error || 'Reset failed'
    };
  } catch (err: any) {
    return {
      success: false,
      message: err?.message || 'Server error during reset'
    };
  }
}

/**
 * Trigger immediate manual server backup snapshot
 */
export async function createServerDatabaseBackup(reason: string = 'Manual trigger'): Promise<{ success: boolean; backupName?: string }> {
  try {
    const res = await apiClient.db.backup(reason);
    return res.data || { success: false };
  } catch {
    return { success: false };
  }
}

/**
 * Retrieve backup list from server
 */
export async function fetchDatabaseBackups(): Promise<{ name: string; sizeBytes: number; createdAt: string }[]> {
  try {
    const res = await apiClient.db.getBackups();
    return res.data?.backups || [];
  } catch {
    return [];
  }
}

/**
 * Restore from specific server backup
 */
export async function restoreServerDatabaseBackup(fileName: string): Promise<{ success: boolean; message: string; db?: ErpDatabase }> {
  try {
    const res = await apiClient.db.restore(fileName);
    return res.data || { success: false, message: 'Restore request failed' };
  } catch (err: any) {
    return { success: false, message: err?.message || 'Restore request failed' };
  }
}
