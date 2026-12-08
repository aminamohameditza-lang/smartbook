import {
  getOfflineTransactions,
  getPendingOfflineCount,
  isNetworkOnline,
  syncOfflineTransactionsToSupabase,
  subscribeToSyncEvents,
  OfflineSaleTransaction
} from './offlineSyncService';

export interface BackgroundSyncResult {
  total: number;
  synced: number;
  failed: number;
  errors: string[];
  durationMs: number;
  timestamp: string;
  source: 'connection_restored' | 'manual' | 'heartbeat' | 'visibility_change' | 'service_worker' | 'custom_event';
}

export interface BackgroundSyncState {
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  lastSyncTime: string | null;
  lastSyncResult: BackgroundSyncResult | null;
  lastError: string | null;
  syncAttempts: number;
  serviceWorkerSyncSupported: boolean;
}

export type BackgroundSyncListener = (state: BackgroundSyncState) => void;
export type SyncCompletionCallback = (result: BackgroundSyncResult) => void;

const SYNC_COMPLETED_EVENT = 'milemarket_background_sync_completed';

class BackgroundSyncService {
  private isOnline: boolean = true;
  private isSyncing: boolean = false;
  private activeSyncPromise: Promise<BackgroundSyncResult> | null = null;
  private lastSyncTime: string | null = null;
  private lastSyncResult: BackgroundSyncResult | null = null;
  private lastError: string | null = null;
  private syncAttempts: number = 0;
  private listeners: Set<BackgroundSyncListener> = new Set();
  private completionCallbacks: Set<SyncCompletionCallback> = new Set();
  private heartbeatIntervalId: any = null;
  private retryTimeoutId: any = null;
  private unsubscribeSyncEvents: (() => void) | null = null;
  private isInitialized: boolean = false;

  constructor() {
    this.isOnline = isNetworkOnline();
  }

  /**
   * Initialize the background sync engine. Attaches all network listeners,
   * visibility observers, active heartbeat probers, and Service Worker sync triggers.
   */
  public init(): void {
    if (this.isInitialized || typeof window === 'undefined') return;
    this.isInitialized = true;
    this.isOnline = isNetworkOnline();

    // 1. Browser online/offline event listeners
    window.addEventListener('online', this.handleOnlineEvent);
    window.addEventListener('offline', this.handleOfflineEvent);

    // 2. Custom sync events (simulated offline mode toggle, new transaction queued)
    this.unsubscribeSyncEvents = subscribeToSyncEvents(() => {
      const currentOnline = isNetworkOnline();
      const wasOffline = !this.isOnline;
      this.isOnline = currentOnline;
      this.notifyListeners();

      if (wasOffline && currentOnline) {
        this.onConnectionRestored('custom_event');
      } else if (currentOnline && getPendingOfflineCount() > 0 && !this.isSyncing) {
        // Trigger sync if new pending transactions were queued while online
        this.triggerSync('custom_event').catch(() => {});
      }
    });

    // 3. Document visibility & window focus (e.g. mobile phone unlocked, tab refocused)
    window.addEventListener('focus', this.handleFocusOrVisibility);
    document.addEventListener('visibilitychange', this.handleFocusOrVisibility);

    // 4. Register PWA Service Worker Background Sync (if supported by modern browser)
    this.registerServiceWorkerSync();

    // 5. Active connection verification heartbeat (probes real internet packets when pending items exist)
    this.startHeartbeat();

    // If online on start and pending items exist, trigger initial queue drain
    if (this.isOnline && getPendingOfflineCount() > 0) {
      setTimeout(() => {
        this.triggerSync('heartbeat').catch(() => {});
      }, 1500);
    }
  }

  /**
   * Handler for window 'online' event
   */
  private handleOnlineEvent = (): void => {
    this.isOnline = true;
    this.notifyListeners();
    this.onConnectionRestored('connection_restored');
  };

  /**
   * Handler for window 'offline' event
   */
  private handleOfflineEvent = (): void => {
    this.isOnline = false;
    this.notifyListeners();
  };

  /**
   * Handler for window focus and visibility changes
   */
  private handleFocusOrVisibility = (): void => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      const onlineNow = isNetworkOnline();
      const wasOffline = !this.isOnline;
      this.isOnline = onlineNow;
      this.notifyListeners();

      if (wasOffline && onlineNow) {
        this.onConnectionRestored('visibility_change');
      } else if (onlineNow && getPendingOfflineCount() > 0 && !this.isSyncing) {
        this.triggerSync('visibility_change').catch(() => {});
      }
    }
  };

  /**
   * Core handler when connection is verified to be restored.
   * Immediately inspects the queue and pushes pending transactions to Supabase.
   */
  public async onConnectionRestored(
    source: 'connection_restored' | 'manual' | 'heartbeat' | 'visibility_change' | 'service_worker' | 'custom_event' = 'connection_restored'
  ): Promise<BackgroundSyncResult | null> {
    const pendingCount = getPendingOfflineCount();

    if (pendingCount === 0) {
      return null;
    }

    console.info(`[BackgroundSync] Connection restored (${source}). Draining queue of ${pendingCount} offline item(s) to Firestore...`);

    try {
      const result = await this.triggerSync(source);
      return result;
    } catch (err: any) {
      console.warn('[BackgroundSync] Auto-sync on connection restore encountered an error:', err);
      // Schedule exponential retry if still online and pending items remain
      this.scheduleRetry();
      return null;
    }
  }

  /**
   * Trigger synchronization with atomic concurrency locking.
   * If a sync is already in flight, returns the active promise rather than double-pushing.
   */
  public triggerSync(
    source: 'connection_restored' | 'manual' | 'heartbeat' | 'visibility_change' | 'service_worker' | 'custom_event' = 'manual'
  ): Promise<BackgroundSyncResult> {
    if (this.activeSyncPromise) {
      return this.activeSyncPromise;
    }

    this.isSyncing = true;
    this.syncAttempts++;
    this.notifyListeners();

    const startTime = Date.now();

    this.activeSyncPromise = (async () => {
      try {
        // Also perform real ping verification before pushing
        const trulyOnline = await this.probeActualConnection();
        if (!trulyOnline) {
          this.isOnline = false;
          throw new Error('Network connection is not reachable');
        }

        const rawResult = await syncOfflineTransactionsToSupabase();
        const durationMs = Date.now() - startTime;
        const nowIso = new Date().toISOString();

        const syncResult: BackgroundSyncResult = {
          total: rawResult.total,
          synced: rawResult.synced,
          failed: rawResult.failed,
          errors: rawResult.errors,
          durationMs,
          timestamp: nowIso,
          source
        };

        this.lastSyncTime = nowIso;
        this.lastSyncResult = syncResult;
        this.lastError = syncResult.errors.length > 0 ? syncResult.errors[0] : null;

        // If items failed, schedule automatic backoff retry
        if (syncResult.failed > 0) {
          this.scheduleRetry();
        } else {
          this.lastError = null;
          // Reset retry backoff on clean success
          if (this.retryTimeoutId) {
            clearTimeout(this.retryTimeoutId);
            this.retryTimeoutId = null;
          }
        }

        // Broadcast completion to callbacks and custom window events
        this.broadcastCompletion(syncResult);

        return syncResult;
      } catch (err: any) {
        this.lastError = err?.message || 'Sync failed';
        this.scheduleRetry();
        throw err;
      } finally {
        this.isSyncing = false;
        this.activeSyncPromise = null;
        this.notifyListeners();
      }
    })();

    return this.activeSyncPromise;
  }

  /**
   * Schedule exponential backoff retry for failed transactions
   */
  private scheduleRetry(): void {
    if (this.retryTimeoutId) return;
    if (!this.isOnline || getPendingOfflineCount() === 0) return;

    // Exponential backoff: 3s, 6s, 12s, 24s... max 60s
    const delay = Math.min(60000, 3000 * Math.pow(2, Math.min(4, this.syncAttempts - 1)));
    console.info(`[BackgroundSync] Scheduling retry in ${delay / 1000}s...`);

    this.retryTimeoutId = setTimeout(() => {
      this.retryTimeoutId = null;
      if (this.isOnline && getPendingOfflineCount() > 0 && !this.isSyncing) {
        this.triggerSync('heartbeat').catch(() => {});
      }
    }, delay);
  }

  /**
   * Active heartbeat timer: periodically probes connection if pending transactions exist
   */
  private startHeartbeat(): void {
    if (this.heartbeatIntervalId) return;

    this.heartbeatIntervalId = setInterval(async () => {
      const pendingCount = getPendingOfflineCount();
      if (pendingCount === 0) return;

      const onlineNow = isNetworkOnline();
      if (!onlineNow) return;

      const reachable = await this.probeActualConnection();
      if (reachable) {
        const wasOffline = !this.isOnline;
        this.isOnline = true;
        this.notifyListeners();

        if ((wasOffline || pendingCount > 0) && !this.isSyncing) {
          this.triggerSync('heartbeat').catch(() => {});
        }
      }
    }, 15000);
  }

  /**
   * Probes actual internet connectivity by attempting a lightweight request with short timeout
   */
  public async probeActualConnection(): Promise<boolean> {
    if (typeof window === 'undefined') return true;
    if (!isNetworkOnline()) return false;

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);

      const base = (typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null')
        ? window.location.origin
        : 'http://localhost:3000';
      const healthRes = await fetch(`${base}/api/health`, {
        method: 'GET',
        headers: { 'Cache-Control': 'no-cache' },
        signal: controller.signal
      });
      if (healthRes.ok) {
        clearTimeout(timeout);
        return true;
      }
      const ipRes = await fetch(`${base}/api/ip`, {
        method: 'GET',
        headers: { 'Cache-Control': 'no-cache' },
        signal: controller.signal
      });
      clearTimeout(timeout);
      return ipRes.ok || navigator.onLine;
    } catch {
      // Fallback to navigator.onLine when health probe is unreachable
      return navigator.onLine;
    }
  }

  /**
   * Register Service Worker Background Sync (SyncManager API)
   */
  private async registerServiceWorkerSync(): Promise<void> {
    if (
      typeof window !== 'undefined' &&
      'serviceWorker' in navigator &&
      'SyncManager' in window
    ) {
      try {
        const registration = await navigator.serviceWorker.ready;
        if (registration && 'sync' in registration) {
          await (registration as any).sync.register('sync-offline-sales');
          console.info('[BackgroundSync] Service Worker SyncManager registered successfully.');
        }
      } catch (e) {
        console.warn('[BackgroundSync] Service Worker SyncManager registration notice:', e);
      }
    }
  }

  /**
   * Subscribe to state updates
   */
  public subscribe(listener: BackgroundSyncListener): () => void {
    this.listeners.add(listener);
    // Emit immediate current state
    listener(this.getState());

    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Register a callback to fire whenever an auto-sync or manual sync completes
   */
  public onSyncCompleted(callback: SyncCompletionCallback): () => void {
    this.completionCallbacks.add(callback);
    return () => {
      this.completionCallbacks.delete(callback);
    };
  }

  private broadcastCompletion(result: BackgroundSyncResult): void {
    for (const cb of this.completionCallbacks) {
      try {
        cb(result);
      } catch (err) {
        console.error('[BackgroundSync] Callback execution error:', err);
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent(SYNC_COMPLETED_EVENT, { detail: result })
      );
    }
  }

  private notifyListeners(): void {
    const state = this.getState();
    for (const listener of this.listeners) {
      try {
        listener(state);
      } catch (err) {
        console.error('[BackgroundSync] Listener error:', err);
      }
    }
  }

  /**
   * Snapshot of current background sync engine state
   */
  public getState(): BackgroundSyncState {
    return {
      isOnline: this.isOnline,
      isSyncing: this.isSyncing,
      pendingCount: getPendingOfflineCount(),
      lastSyncTime: this.lastSyncTime,
      lastSyncResult: this.lastSyncResult,
      lastError: this.lastError,
      syncAttempts: this.syncAttempts,
      serviceWorkerSyncSupported:
        typeof window !== 'undefined' && 'serviceWorker' in navigator && 'SyncManager' in window
    };
  }

  /**
   * Stop all listeners and background intervals (e.g. on hot reload or teardown)
   */
  public stop(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.handleOnlineEvent);
      window.removeEventListener('offline', this.handleOfflineEvent);
      window.removeEventListener('focus', this.handleFocusOrVisibility);
      document.removeEventListener('visibilitychange', this.handleFocusOrVisibility);
    }
    if (this.unsubscribeSyncEvents) {
      this.unsubscribeSyncEvents();
      this.unsubscribeSyncEvents = null;
    }
    if (this.heartbeatIntervalId) {
      clearInterval(this.heartbeatIntervalId);
      this.heartbeatIntervalId = null;
    }
    if (this.retryTimeoutId) {
      clearTimeout(this.retryTimeoutId);
      this.retryTimeoutId = null;
    }
    this.listeners.clear();
    this.completionCallbacks.clear();
    this.isInitialized = false;
  }
}

// Global Singleton Instance
export const backgroundSyncService = new BackgroundSyncService();

/**
 * Initialize the background sync engine. Safe to call multiple times.
 */
export function initBackgroundSync(): BackgroundSyncService {
  backgroundSyncService.init();
  return backgroundSyncService;
}
