import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { Order } from '../types/erp';

const {
  setDocMock,
  deleteDocMock,
  docMock,
  mockErpState,
  mockAuth
} = vi.hoisted(() => ({
  setDocMock: vi.fn(async () => undefined),
  deleteDocMock: vi.fn(async () => undefined),
  docMock: vi.fn((_db: any, ...segments: string[]) => ({
    path: segments.join('/')
  })),
  mockAuth: {
    currentUser: {
      uid: 'uid-admin-1',
      email: 'aminamohameditza@gmail.com',
      displayName: 'Super Admin',
      emailVerified: true,
      isAnonymous: false,
      tenantId: null,
      providerData: []
    } as any
  },
  mockErpState: {
    isOnline: true,
    isSyncingData: false,
    isSyncingOffline: false,
    pendingOfflineCount: 0,
    syncOfflineNow: vi.fn(async () => undefined),
    setOfflineSyncModalOpen: vi.fn(),
    refreshOrganizationData: vi.fn(async () => undefined),
    databaseHealth: {
      syncState: 'live_firebase' as string,
      lastSyncedAt: '2026-11-29T12:00:00.000Z'
    },
    dataSyncError: null as string | null
  }
}));

vi.mock('../firebase', () => {
  const mockDb = { __mockDb: true };
  return {
    auth: mockAuth,
    db: mockDb,
    getFirebaseApp: () => ({ name: '[DEFAULT]' }),
    getFirebaseAuth: () => mockAuth,
    getFirebaseDb: () => mockDb,
    ensureFirebaseAuthReady: vi.fn(async () => mockAuth.currentUser),
    doc: docMock,
    setDoc: setDocMock,
    deleteDoc: deleteDocMock,
  OperationType: {
    CREATE: 'create',
    UPDATE: 'update',
    DELETE: 'delete',
    LIST: 'list',
    GET: 'get',
    WRITE: 'write'
  },
  handleFirestoreError: vi.fn((err: unknown, op: string, path: string | null) => {
    throw new Error(JSON.stringify({ error: String(err), operationType: op, path }));
  })
  };
});

vi.mock('../context/ErpContext', () => ({
  useErp: () => mockErpState
}));

import { backgroundSyncService, initBackgroundSync } from '../services/backgroundSyncService';
import {
  queueOfflineTransaction,
  queueOfflineAction,
  clearAllOfflineTransactions,
  clearAllOfflineActions,
  getOfflineTransactions,
  getOfflineActions,
  getPendingOfflineCount,
  setSimulatedOffline
} from '../services/offlineSyncService';
import * as supabaseLib from '../lib/supabaseClient';
import { SyncStatusIndicator } from '../components/common/SyncStatusIndicator';

describe('Firestore Background Sync Service & Status Badge', () => {
  beforeEach(() => {
    clearAllOfflineTransactions();
    clearAllOfflineActions();
    setSimulatedOffline(false);
    backgroundSyncService.stop();
    vi.clearAllMocks();
    mockAuth.currentUser = {
      uid: 'uid-admin-1',
      email: 'aminamohameditza@gmail.com',
      displayName: 'Super Admin',
      emailVerified: true,
      isAnonymous: false,
      tenantId: null,
      providerData: []
    };
    mockErpState.isOnline = true;
    mockErpState.isSyncingData = false;
    mockErpState.isSyncingOffline = false;
    mockErpState.pendingOfflineCount = 0;
    mockErpState.dataSyncError = null;
    mockErpState.databaseHealth = {
      syncState: 'live_firebase',
      lastSyncedAt: '2026-11-29T12:00:00.000Z'
    };
  });

  afterEach(() => {
    clearAllOfflineTransactions();
    clearAllOfflineActions();
    setSimulatedOffline(false);
    backgroundSyncService.stop();
  });

  it('1. Pushes queued offline POS orders and local-first actions directly to Firestore when reconnected without Supabase', async () => {
    vi.spyOn(supabaseLib, 'isSupabaseConfigured').mockReturnValue(false);
    vi.spyOn(supabaseLib, 'getSupabaseClient').mockReturnValue(null);

    // Go offline and queue local-first actions + POS sale
    setSimulatedOffline(true);

    const offlineOrder: Order = {
      id: 'ord-fs-01',
      businessId: 'biz-test-1',
      number: 'ORD-FS-001',
      branchId: 'br-hq-01',
      items: [{ productId: 'prod-1', name: 'Cooking Oil 5L', price: 25000, quantity: 2 }],
      subtotal: 50000,
      tax: 0,
      discount: 0,
      total: 50000,
      status: 'Completed',
      paymentMethod: 'Cash',
      paymentStatus: 'Paid',
      createdAt: '2026-11-29T10:00:00.000Z'
    };

    queueOfflineTransaction(offlineOrder, 'Cashier Asha', 'Walk-in');
    queueOfflineAction({
      type: 'product_upsert',
      businessId: 'biz-test-1',
      collectionName: 'products',
      documentId: 'prod-fs-01',
      operation: 'upsert',
      payload: { id: 'prod-fs-01', name: 'Sugar 1kg', sellingPrice: 3500, quantity: 20 },
      summary: 'Add product Sugar 1kg'
    });
    queueOfflineAction({
      type: 'expense_delete',
      businessId: 'biz-test-1',
      collectionName: 'expenses',
      documentId: 'exp-del-01',
      operation: 'delete',
      summary: 'Delete draft expense'
    });

    expect(getPendingOfflineCount()).toBe(3);

    // Come back online and drain queue via background sync
    setSimulatedOffline(false);
    const bgSync = initBackgroundSync();
    const res = await bgSync.onConnectionRestored('connection_restored');

    expect(res).not.toBeNull();
    expect(res?.total).toBe(3);
    expect(res?.synced).toBe(3);
    expect(res?.failed).toBe(0);
    expect(getPendingOfflineCount()).toBe(0);

    // Verify Firestore writes for order, audit log, product upsert, and expense delete
    expect(setDocMock).toHaveBeenCalledWith(
      { path: 'businesses/biz-test-1/orders/ord-fs-01' },
      expect.objectContaining({
        id: 'ord-fs-01',
        number: 'ORD-FS-001',
        total: 50000
      }),
      { merge: true }
    );

    expect(setDocMock).toHaveBeenCalledWith(
      { path: 'businesses/biz-test-1/products/prod-fs-01' },
      expect.objectContaining({
        id: 'prod-fs-01',
        businessId: 'biz-test-1',
        name: 'Sugar 1kg'
      }),
      { merge: true }
    );

    expect(deleteDocMock).toHaveBeenCalledWith({
      path: 'businesses/biz-test-1/expenses/exp-del-01'
    });

    expect(getOfflineTransactions()[0].status).toBe('synced');
    expect(getOfflineActions().every(a => a.status === 'synced')).toBe(true);
  });

  it('2. Deduplicates repeated offline edits for the same Firestore document before syncing', () => {
    setSimulatedOffline(true);

    queueOfflineAction({
      type: 'branch_upsert',
      businessId: 'biz-test-1',
      collectionName: 'branches',
      documentId: 'br-02',
      operation: 'upsert',
      payload: { id: 'br-02', name: 'Draft Name' },
      summary: 'Branch: Draft Name'
    });

    queueOfflineAction({
      type: 'branch_upsert',
      businessId: 'biz-test-1',
      collectionName: 'branches',
      documentId: 'br-02',
      operation: 'upsert',
      payload: { id: 'br-02', name: 'Arusha Central' },
      summary: 'Branch: Arusha Central'
    });

    const actions = getOfflineActions();
    expect(actions).toHaveLength(1);
    expect(actions[0].payload?.name).toBe('Arusha Central');
    expect(getPendingOfflineCount()).toBe(1);
  });

  it('3. Displays accurate SyncStatusIndicator badge states for Offline, Pending Firestore, and Synced', async () => {
    vi.spyOn(supabaseLib, 'isSupabaseConfigured').mockReturnValue(false);

    // State A: Offline with 1 pending item
    setSimulatedOffline(true);
    queueOfflineAction({
      type: 'expense_upsert',
      businessId: 'biz-test-1',
      collectionName: 'expenses',
      documentId: 'exp-01',
      operation: 'upsert',
      payload: { id: 'exp-01', amount: 12000 },
      summary: 'Expense: Utilities'
    });
    mockErpState.isOnline = false;
    mockErpState.pendingOfflineCount = 1;
    mockErpState.databaseHealth = { syncState: 'cached_offline', lastSyncedAt: '2026-11-29T12:00:00.000Z' };

    const bgSync = initBackgroundSync();
    const { rerender } = render(<SyncStatusIndicator />);

    const badge = screen.getByTestId('firestore-sync-status-badge');
    expect(badge.textContent).toContain('Offline • 1 Pending');

    // State B: Back online and synced to Firestore
    setSimulatedOffline(false);
    mockErpState.isOnline = true;
    mockErpState.pendingOfflineCount = 0;
    mockErpState.databaseHealth = { syncState: 'live_firebase', lastSyncedAt: '2026-11-29T12:05:00.000Z' };

    await act(async () => {
      await bgSync.onConnectionRestored('connection_restored');
    });

    rerender(<SyncStatusIndicator />);
    expect(screen.getByTestId('firestore-sync-status-badge').textContent).toContain('Synced 1 to Firestore');
  });
});
