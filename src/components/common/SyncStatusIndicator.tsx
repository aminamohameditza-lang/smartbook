import React, { useState, useEffect } from 'react';
import { useErp } from '../../context/ErpContext';
import { backgroundSyncService, type BackgroundSyncState } from '../../services/backgroundSyncService';
import { CloudOff, RefreshCw, AlertTriangle, CheckCircle2, CloudUpload } from 'lucide-react';

export const SyncStatusIndicator: React.FC = () => {
  const {
    isOnline,
    isSyncingData,
    isSyncingOffline,
    pendingOfflineCount,
    syncOfflineNow,
    setOfflineSyncModalOpen,
    refreshOrganizationData,
    databaseHealth,
    dataSyncError
  } = useErp();

  const [isHovered, setIsHovered] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [bgSyncState, setBgSyncState] = useState<BackgroundSyncState>(() => backgroundSyncService.getState());
  const [recentlySyncedCount, setRecentlySyncedCount] = useState<number>(0);

  useEffect(() => {
    const unsubState = backgroundSyncService.subscribe(state => {
      setBgSyncState(state);
    });
    const unsubCompleted = backgroundSyncService.onSyncCompleted(result => {
      if (result.synced > 0) {
        setRecentlySyncedCount(result.synced);
        setTimeout(() => {
          setRecentlySyncedCount(0);
        }, 5000);
      }
    });
    return () => {
      unsubState();
      unsubCompleted();
    };
  }, []);

  const handleManualSync = async () => {
    setIsRefreshing(true);
    try {
      if (pendingOfflineCount > 0) {
        await syncOfflineNow();
      }
      await refreshOrganizationData();
    } finally {
      setTimeout(() => setIsRefreshing(false), 600);
    }
  };

  const isUpdating = isSyncingData || isSyncingOffline || bgSyncState.isSyncing || isRefreshing;
  const effectiveOnline = isOnline && bgSyncState.isOnline;
  const effectivePending = Math.max(pendingOfflineCount, bgSyncState.pendingCount);
  const syncState = databaseHealth?.syncState;
  const hasSyncError =
    Boolean(dataSyncError) ||
    Boolean(bgSyncState.lastError && effectivePending > 0 && effectiveOnline && !isUpdating) ||
    syncState === 'network_error' ||
    syncState === 'auth_error' ||
    syncState === 'permission_denied' ||
    syncState === 'missing_endpoint' ||
    syncState === 'server_error';

  const statusLabel = !effectiveOnline || syncState === 'cached_offline'
    ? effectivePending > 0
      ? `Offline • ${effectivePending} Pending`
      : 'Offline (Cached)'
    : isUpdating
    ? effectivePending > 0
      ? `Syncing ${effectivePending} to Firestore...`
      : 'Syncing...'
    : effectivePending > 0
    ? `${effectivePending} Pending Firestore`
    : recentlySyncedCount > 0
    ? `Synced ${recentlySyncedCount} to Firestore`
    : hasSyncError
    ? 'Sync Error'
    : syncState === 'live_firebase'
    ? 'Firestore Synced'
    : syncState === 'live_server'
    ? 'Live Server'
    : 'Cloud Synced';

  const compactLabel = !effectiveOnline || syncState === 'cached_offline'
    ? effectivePending > 0
      ? `${effectivePending}`
      : 'Off'
    : isUpdating
    ? 'Sync'
    : effectivePending > 0
    ? `${effectivePending}`
    : hasSyncError
    ? 'Err'
    : 'Live';

  const lastSyncedDisplay = bgSyncState.lastSyncTime || databaseHealth?.lastSyncedAt || null;

  return (
    <div
      className="relative flex items-center"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <button
        type="button"
        onClick={handleManualSync}
        disabled={isUpdating}
        data-testid="firestore-sync-status-badge"
        className={`flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer border shadow-2xs min-h-[38px] ${
          !effectiveOnline || syncState === 'cached_offline'
            ? 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
            : isUpdating
            ? 'bg-emerald-50 text-emerald-900 border-emerald-300 animate-pulse'
            : effectivePending > 0
            ? 'bg-sky-50 text-sky-900 border-sky-300 hover:bg-sky-100'
            : hasSyncError
            ? 'bg-rose-50 text-rose-900 border-rose-300 hover:bg-rose-100'
            : 'bg-white text-slate-700 border-black/5 hover:border-emerald-300 hover:text-emerald-950'
        }`}
        title={
          dataSyncError
            ? `${dataSyncError} — Click to retry Firestore sync`
            : effectivePending > 0
            ? `${effectivePending} local-first offline action(s) queued — Click to sync to Firestore`
            : 'Connected to Cloud Firestore background sync — Click to refresh'
        }
      >
        {!effectiveOnline || syncState === 'cached_offline' ? (
          <>
            <CloudOff className="w-3.5 h-3.5 text-amber-700 flex-shrink-0" />
            <span className="font-bold hidden sm:inline whitespace-nowrap">{statusLabel}</span>
            <span className="font-bold sm:hidden whitespace-nowrap">{compactLabel}</span>
          </>
        ) : isUpdating ? (
          <>
            <RefreshCw className="w-3.5 h-3.5 text-emerald-700 animate-spin flex-shrink-0" />
            <span className="font-bold hidden sm:inline whitespace-nowrap">{statusLabel}</span>
            <span className="font-bold sm:hidden whitespace-nowrap">{compactLabel}</span>
          </>
        ) : effectivePending > 0 ? (
          <>
            <CloudUpload className="w-3.5 h-3.5 text-sky-700 flex-shrink-0" />
            <span className="font-bold hidden sm:inline whitespace-nowrap">{statusLabel}</span>
            <span className="font-bold sm:hidden whitespace-nowrap">{compactLabel}</span>
          </>
        ) : hasSyncError ? (
          <>
            <AlertTriangle className="w-3.5 h-3.5 text-rose-600 flex-shrink-0" />
            <span className="font-bold hidden sm:inline whitespace-nowrap">{statusLabel}</span>
            <span className="font-bold sm:hidden whitespace-nowrap">{compactLabel}</span>
          </>
        ) : recentlySyncedCount > 0 ? (
          <>
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
            <span className="font-bold hidden sm:inline whitespace-nowrap text-emerald-900">{statusLabel}</span>
            <span className="font-bold sm:hidden whitespace-nowrap text-emerald-900">Synced</span>
          </>
        ) : (
          <>
            <span className="relative flex h-2 w-2 flex-shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <span className="font-bold hidden sm:inline whitespace-nowrap">{statusLabel}</span>
            <span className="font-bold sm:hidden whitespace-nowrap">{compactLabel}</span>
          </>
        )}
      </button>

      {/* Hover details popover */}
      {isHovered && (
        <div className="absolute top-full right-0 mt-2 w-72 rounded-2xl bg-white p-3.5 shadow-xl border border-slate-200 z-50 text-[11px] text-slate-600 animate-fade-in">
          <div className="font-black text-slate-900 mb-1.5 flex items-center justify-between gap-2">
            <span>Firestore Background Sync</span>
            <span
              className={`px-2 py-0.5 rounded-full font-mono text-[9px] ${
                !effectiveOnline || syncState === 'cached_offline'
                  ? 'bg-amber-100 text-amber-800'
                  : effectivePending > 0
                  ? 'bg-sky-100 text-sky-800'
                  : hasSyncError
                  ? 'bg-rose-100 text-rose-800'
                  : 'bg-emerald-100 text-emerald-800'
              }`}
            >
              {statusLabel}
            </span>
          </div>
          <p className="text-slate-500 mb-2.5 leading-relaxed">
            {!effectiveOnline
              ? `Device is offline. ${effectivePending} pending local-first action(s) are safely cached and will auto-push to Firestore once reconnected.`
              : isUpdating
              ? 'Pushing pending local-first offline actions and refreshing Cloud Firestore state...'
              : effectivePending > 0
              ? `${effectivePending} local-first offline action(s) ready to push to Cloud Firestore.`
              : dataSyncError
              ? dataSyncError
              : bgSyncState.lastError
              ? bgSyncState.lastError
              : 'Device online. All local-first actions are synchronized with Cloud Firestore.'}
          </p>
          <div className="flex items-center gap-2">
            {(hasSyncError || effectivePending > 0) && (
              <button
                type="button"
                onClick={handleManualSync}
                disabled={isUpdating || !effectiveOnline}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0B3B24] text-white font-bold hover:bg-emerald-900 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${isUpdating ? 'animate-spin' : ''}`} />
                <span>{effectivePending > 0 ? 'Push to Firestore' : 'Retry Sync'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setOfflineSyncModalOpen(true)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 font-bold hover:bg-slate-100 cursor-pointer"
            >
              <span>Queue ({effectivePending})</span>
            </button>
          </div>
          {lastSyncedDisplay && (
            <div className="text-[10px] text-slate-400 border-t border-slate-100 pt-2 mt-2">
              Last Synced: {new Date(lastSyncedDisplay).toLocaleTimeString()}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
