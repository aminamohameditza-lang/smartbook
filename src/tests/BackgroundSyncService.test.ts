import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  backgroundSyncService,
  initBackgroundSync,
  BackgroundSyncResult
} from '../services/backgroundSyncService';
import {
  queueOfflineTransaction,
  getOfflineTransactions,
  clearAllOfflineTransactions,
  getPendingOfflineCount,
  setSimulatedOffline
} from '../services/offlineSyncService';
import * as offlineSyncLib from '../services/offlineSyncService';
import * as supabaseLib from '../lib/supabaseClient';
import { Order } from '../types/erp';

describe('Background Sync Service — Connection Restoration & Automated Supabase Push', () => {
  beforeEach(() => {
    clearAllOfflineTransactions();
    setSimulatedOffline(false);
    backgroundSyncService.stop();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    clearAllOfflineTransactions();
    setSimulatedOffline(false);
    backgroundSyncService.stop();
    vi.restoreAllMocks();
  });

  it('1. Initializes background sync engine with proper defaults and subscribers', () => {
    const bgSync = initBackgroundSync();
    expect(bgSync).toBeDefined();

    const state = bgSync.getState();
    expect(state.pendingCount).toBe(0);
    expect(state.isSyncing).toBe(false);

    let emittedState: any = null;
    const unsubscribe = bgSync.subscribe((st) => {
      emittedState = st;
    });

    expect(emittedState).toBeDefined();
    expect(emittedState.pendingCount).toBe(0);
    unsubscribe();
  });

  it('2. Correctly tracks queued offline POS transactions in state', () => {
    const dummyOrder: Order = {
      id: 'ord-bg-001',
      businessId: 'biz-default',
      number: 'ORD-BG-001',
      branchId: 'br-hq',
      items: [{ productId: 'p1', name: 'Safari Lager', price: 3000, quantity: 2 }],
      subtotal: 6000,
      tax: 1080,
      discount: 0,
      total: 7080,
      status: 'Completed',
      paymentMethod: 'Cash',
      paymentStatus: 'Paid',
      createdAt: new Date().toISOString()
    };

    queueOfflineTransaction(dummyOrder, 'Cashier Juma', 'Walk-in Customer');
    expect(getPendingOfflineCount()).toBe(1);

    const bgSync = initBackgroundSync();
    expect(bgSync.getState().pendingCount).toBe(1);
  });

  it('3. Automatically detects connection restoration and pushes queued transactions to Supabase', async () => {
    const dummyOrder: Order = {
      id: 'ord-bg-002',
      businessId: 'biz-default',
      number: 'ORD-BG-002',
      branchId: 'br-hq',
      items: [{ productId: 'p2', name: 'Kilimanjaro Water 1.5L', price: 1500, quantity: 4 }],
      subtotal: 6000,
      tax: 0,
      discount: 0,
      total: 6000,
      status: 'Completed',
      paymentMethod: 'M-Pesa',
      paymentStatus: 'Paid',
      createdAt: new Date().toISOString()
    };

    queueOfflineTransaction(dummyOrder, 'Cashier Amina', 'John Doe');
    expect(getPendingOfflineCount()).toBe(1);

    // Mock Supabase client
    const upsertSpy = vi.fn().mockResolvedValue({ error: null });
    const insertAuditSpy = vi.fn().mockResolvedValue({ error: null });

    const mockSupabase = {
      from: (table: string) => {
        if (table === 'sales_orders') {
          return { upsert: upsertSpy };
        }
        if (table === 'audit_logs') {
          return { insert: insertAuditSpy };
        }
        return {
          select: () => ({ maybeSingle: async () => ({ data: null, error: null }) })
        };
      }
    };

    vi.spyOn(supabaseLib, 'getSupabaseClient').mockReturnValue(mockSupabase as any);
    vi.spyOn(supabaseLib, 'isSupabaseConfigured').mockReturnValue(true);

    const bgSync = initBackgroundSync();

    let completionResult: BackgroundSyncResult | null = null;
    bgSync.onSyncCompleted((res) => {
      completionResult = res;
    });

    // Simulate connection restoration
    const result = await bgSync.onConnectionRestored('connection_restored');

    expect(result).toBeDefined();
    expect(result?.synced).toBe(1);
    expect(result?.failed).toBe(0);
    expect(result?.source).toBe('connection_restored');

    // Supabase upsert was called with sales order details
    expect(upsertSpy).toHaveBeenCalledTimes(1);
    expect(upsertSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'ord-bg-002',
        order_number: 'ORD-BG-002',
        total_amount: 6000,
        payment_method: 'M-Pesa'
      }),
      { onConflict: 'id' }
    );

    // Completion callback fired
    expect(completionResult).toBeDefined();
    expect((completionResult as any)?.synced).toBe(1);

    // Queue status updated
    expect(getPendingOfflineCount()).toBe(0);
    const tx = getOfflineTransactions()[0];
    expect(tx.status).toBe('synced');
    expect(tx.syncedAt).toBeDefined();
  });

  it('4. Atomic locking: Prevents duplicate parallel executions when multiple triggers fire', async () => {
    const dummyOrder: Order = {
      id: 'ord-bg-003',
      businessId: 'biz-default',
      number: 'ORD-BG-003',
      branchId: 'br-hq',
      items: [{ productId: 'p3', name: 'Azam Juice', price: 1000, quantity: 1 }],
      subtotal: 1000,
      tax: 0,
      discount: 0,
      total: 1000,
      status: 'Completed',
      paymentMethod: 'Cash',
      paymentStatus: 'Paid',
      createdAt: new Date().toISOString()
    };

    queueOfflineTransaction(dummyOrder, 'Cashier Juma', 'Customer 1');

    const syncSpy = vi.spyOn(offlineSyncLib, 'syncOfflineTransactionsToSupabase').mockImplementation(async () => {
      // Simulate network latency
      await new Promise(r => setTimeout(r, 50));
      return { total: 1, synced: 1, failed: 0, errors: [] };
    });

    const bgSync = initBackgroundSync();

    // Fire 3 simultaneous trigger calls (e.g. online event + focus + heartbeat)
    const p1 = bgSync.triggerSync('connection_restored');
    const p2 = bgSync.triggerSync('visibility_change');
    const p3 = bgSync.triggerSync('heartbeat');

    const [r1, r2, r3] = await Promise.all([p1, p2, p3]);

    // All promises resolve to the same result
    expect(r1).toBe(r2);
    expect(r2).toBe(r3);
    // The underlying sync was only executed ONCE
    expect(syncSpy).toHaveBeenCalledTimes(1);
  });

  it('5. Safe handling when no transactions are pending', async () => {
    const bgSync = initBackgroundSync();
    const result = await bgSync.onConnectionRestored('connection_restored');
    expect(result).toBeNull();
    expect(bgSync.getState().isSyncing).toBe(false);
  });

  it('6. Handles failed sync items gracefully without throwing unhandled exceptions', async () => {
    const dummyOrder: Order = {
      id: 'ord-bg-004',
      businessId: 'biz-default',
      number: 'ORD-BG-004',
      branchId: 'br-hq',
      items: [{ productId: 'p4', name: 'Faulty Item', price: 500, quantity: 1 }],
      subtotal: 500,
      tax: 0,
      discount: 0,
      total: 500,
      status: 'Completed',
      paymentMethod: 'Cash',
      paymentStatus: 'Paid',
      createdAt: new Date().toISOString()
    };

    queueOfflineTransaction(dummyOrder, 'Cashier Juma', 'Customer 2');

    // Simulate Supabase returning a network failure
    const mockSupabase = {
      from: () => ({
        upsert: vi.fn().mockResolvedValue({ error: { message: 'Network connection aborted' } }),
        insert: vi.fn().mockResolvedValue({ error: null })
      })
    };

    vi.spyOn(supabaseLib, 'getSupabaseClient').mockReturnValue(mockSupabase as any);
    vi.spyOn(supabaseLib, 'isSupabaseConfigured').mockReturnValue(true);

    // Mock fetch to simulate offline backend too
    const globalFetch = global.fetch;
    global.fetch = vi.fn().mockRejectedValue(new Error('Failed to fetch'));

    const bgSync = initBackgroundSync();
    const result = await bgSync.triggerSync('manual');

    expect(result.failed).toBe(1);
    expect(result.synced).toBe(0);
    expect(bgSync.getState().lastError).toBeDefined();

    // Transaction is marked failed with error recorded in queue
    const queued = getOfflineTransactions()[0];
    expect(queued.status).toBe('failed');
    expect(queued.retryCount).toBeGreaterThan(0);

    global.fetch = globalFetch;
  });
});
