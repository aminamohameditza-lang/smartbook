import React, { useState, useEffect } from 'react';
import { useErp } from '../../context/ErpContext';
import {
  getOfflineTransactions,
  getOfflineActions,
  getSimulatedOffline,
  setSimulatedOffline,
  isNetworkOnline,
  syncOfflineTransactionsToFirestore,
  removeOfflineTransaction,
  removeOfflineAction,
  clearSyncedOfflineTransactions,
  clearSyncedOfflineActions,
  clearAllOfflineTransactions,
  clearAllOfflineActions,
  subscribeToSyncEvents,
  OfflineSaleTransaction,
  OfflineAction
} from '../../services/offlineSyncService';
import { getFirebaseAuth } from '../../firebase';
import {
  Wifi,
  WifiOff,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Database,
  Trash2,
  X,
  ArrowRight,
  Clock,
  HardDrive,
  ShieldCheck,
  Check,
  Sparkles,
  ShoppingBag
} from 'lucide-react';

interface OfflineSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const OfflineSyncModal: React.FC<OfflineSyncModalProps> = ({ isOpen, onClose }) => {
  const { formatCurrency, formatDateTime, language, addToast } = useErp();

  const [queue, setQueue] = useState<OfflineSaleTransaction[]>([]);
  const [actionsQueue, setActionsQueue] = useState<OfflineAction[]>([]);
  const [online, setOnline] = useState<boolean>(true);
  const [simulatedOffline, setSimulated] = useState<boolean>(false);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  const refreshState = () => {
    setQueue(getOfflineTransactions());
    setActionsQueue(getOfflineActions());
    setOnline(isNetworkOnline());
    setSimulated(getSimulatedOffline());
  };

  useEffect(() => {
    if (isOpen) {
      refreshState();
    }
  }, [isOpen]);

  useEffect(() => {
    const unsubscribe = subscribeToSyncEvents(() => {
      refreshState();
    });
    return () => unsubscribe();
  }, []);

  if (!isOpen) return null;

  const pendingTxCount = queue.filter(t => t.status === 'pending' || t.status === 'failed').length;
  const pendingActionCount = actionsQueue.filter(a => a.status === 'pending' || a.status === 'failed').length;
  const pendingCount = pendingTxCount + pendingActionCount;
  const syncedCount =
    queue.filter(t => t.status === 'synced').length +
    actionsQueue.filter(a => a.status === 'synced').length;
  const isFirestoreReady = Boolean(getFirebaseAuth().currentUser);

  const handleToggleSimulatedOffline = () => {
    const nextVal = !simulatedOffline;
    setSimulatedOffline(nextVal);
    setSimulated(nextVal);
    setOnline(!nextVal && (typeof navigator !== 'undefined' ? navigator.onLine : true));

    if (nextVal) {
      addToast(
        language === 'sw'
          ? 'Hali ya nje ya mtandao (Simulated Offline) imewashwa. Mauzo sasa yatahifadhiwa kwenye localStorage.'
          : 'Simulated Offline mode enabled. New POS sales will now be cached in localStorage.',
        'warning'
      );
    } else {
      addToast(
        language === 'sw'
          ? 'Umerudi mtandaoni! Kuanzisha usawazishaji wa mauzo...'
          : 'Back online! Syncing cached offline sales...',
        'success'
      );
      handleSyncNow();
    }
  };

  const handleSyncNow = async () => {
    if (isSyncing) return;
    setIsSyncing(true);

    try {
      const res = await syncOfflineTransactionsToFirestore();
      refreshState();

      if (res.synced > 0) {
        addToast(
          language === 'sw'
            ? `Rekodi ${res.synced} zimesawazishwa kikamilifu na Firestore!`
            : `Successfully synced ${res.synced} offline item(s) to Firestore!`,
          'success'
        );
      } else if (res.failed > 0) {
        addToast(
          language === 'sw'
            ? `Usawazishaji umeshindwa kwa rekodi ${res.failed}. Tafadhali angalia mtandao.`
            : `Failed to sync ${res.failed} item(s). Check connection or sign-in status.`,
          'error'
        );
      } else {
        addToast(
          language === 'sw' ? 'Hakuna rekodi zinazosubiri usawazishaji.' : 'No pending offline actions to sync.',
          'info'
        );
      }
    } catch (err: any) {
      console.error('Sync error:', err);
      addToast(err?.message || 'Error occurred during sync', 'error');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleRemove = (id: string, orderNumber: string) => {
    removeOfflineTransaction(id);
    refreshState();
    addToast(`Transaction #${orderNumber} removed from offline queue`, 'info');
  };

  const handleRemoveAction = (id: string, summary: string) => {
    removeOfflineAction(id);
    refreshState();
    addToast(`Action "${summary}" removed from offline queue`, 'info');
  };

  const handleClearSynced = () => {
    clearSyncedOfflineTransactions();
    clearSyncedOfflineActions();
    refreshState();
    addToast('Cleared synced items from cache', 'info');
  };

  const handleClearAll = () => {
    if (window.confirm('Are you sure you want to clear all offline transactions and actions from local cache?')) {
      clearAllOfflineTransactions();
      clearAllOfflineActions();
      refreshState();
      addToast('Offline sync queue cleared', 'info');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fade-in"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl overflow-hidden border border-slate-200 flex flex-col my-auto max-h-[92vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-emerald-950 via-[#005B3A] to-teal-950 text-white flex items-center justify-between border-b border-emerald-900">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shadow-inner ${
              online ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30' : 'bg-amber-500/20 text-amber-300 border border-amber-400/30'
            }`}>
              {online ? <Wifi className="w-5 h-5" /> : <WifiOff className="w-5 h-5" />}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-black text-sm sm:text-base">
                  {language === 'sw' ? 'Kituo cha Usawazishaji wa Mauzo (Offline Sync)' : 'POS Offline Sync Center'}
                </h3>
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider ${
                  online ? 'bg-emerald-400/20 text-emerald-200 border border-emerald-400/30' : 'bg-amber-400/20 text-amber-200 border border-amber-400/30'
                }`}>
                  {online ? 'Online' : 'Offline Mode'}
                </span>
              </div>
              <p className="text-xs text-emerald-200/80">
                {language === 'sw'
                  ? 'Hifadhi ya localStorage na usawazishaji wa Cloud Firestore'
                  : 'Local-First Caching & Cloud Firestore Synchronization'}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-emerald-300 hover:text-white rounded-xl hover:bg-emerald-900 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body Content */}
        <div className="p-6 space-y-5 overflow-y-auto">
          {/* Top 3 Stat Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* 1. Connection Status */}
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/90 space-y-1">
              <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block">
                Network Status
              </span>
              <div className="flex items-center gap-2">
                <span className={`w-2.5 h-2.5 rounded-full ${online ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
                <span className="font-extrabold text-xs sm:text-sm text-slate-800">
                  {online ? 'Connected' : 'Offline / Cached'}
                </span>
              </div>
              <span className="text-[11px] text-slate-500 block truncate">
                {simulatedOffline ? 'Simulated Offline mode' : online ? 'Real browser network active' : 'No network connection'}
              </span>
            </div>

            {/* 2. Pending Cache in localStorage */}
            <div className="p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-1">
              <span className="text-[10px] uppercase font-bold text-amber-800 tracking-wider block">
                Pending in Cache
              </span>
              <div className="flex items-center justify-between">
                <span className="font-black text-base sm:text-lg text-amber-950 font-mono">
                  {pendingCount}
                </span>
                <span className="text-[10px] font-bold text-amber-800 bg-amber-200/60 px-2 py-0.5 rounded-full">
                  localStorage
                </span>
              </div>
              <span className="text-[11px] text-amber-700 block">
                {pendingCount === 0 ? 'All transactions synced' : `${pendingCount} waiting for sync`}
              </span>
            </div>

            {/* 3. Cloud Firestore Database */}
            <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-1">
              <span className="text-[10px] uppercase font-bold text-emerald-800 tracking-wider block">
                Cloud Firestore
              </span>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 font-bold text-xs text-emerald-950">
                  <Database className="w-3.5 h-3.5 text-emerald-700" />
                  <span>{isFirestoreReady ? 'Authenticated' : 'Sign-in Needed'}</span>
                </div>
                <span className="text-[10px] font-bold text-emerald-800 bg-emerald-200/60 px-2 py-0.5 rounded-full font-mono">
                  {syncedCount} Synced
                </span>
              </div>
              <span className="text-[11px] text-emerald-700 block truncate">
                Auto-pushes when back online
              </span>
            </div>
          </div>

          {/* Test / Offline Simulation Bar */}
          <div className="p-4 rounded-2xl bg-[#E8F5EF] border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center flex-shrink-0 shadow-xs">
                <HardDrive className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs font-black text-emerald-950">
                  {language === 'sw' ? 'Jaribu Mauzo ya Nje ya Mtandao' : 'Simulate Offline Mode (Testing)'}
                </h4>
                <p className="text-[11px] text-emerald-800/80 leading-tight">
                  {language === 'sw'
                    ? 'Washa hii ili kujaribu POS bila intaneti. Mauzo yatahifadhiwa na kusawazishwa utakaporudi.'
                    : 'Toggle to test offline POS cashiering without disconnecting your actual internet.'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleToggleSimulatedOffline}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap shadow-xs ${
                simulatedOffline
                  ? 'bg-amber-600 hover:bg-amber-700 text-white shadow-amber-600/20'
                  : 'bg-white hover:bg-emerald-50 text-emerald-900 border border-emerald-300'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${simulatedOffline ? 'bg-white animate-ping' : 'bg-emerald-600'}`} />
              <span>{simulatedOffline ? 'Disable Simulation (Go Online)' : 'Enable Offline Simulation'}</span>
            </button>
          </div>

          {/* Queue List Header & Action Buttons */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-xs font-black uppercase tracking-wider text-slate-800">
                  Offline Sync Queue ({queue.length + actionsQueue.length})
                </h4>
                <p className="text-[11px] text-slate-400">
                  Local-first changes cached on device and pushed to Firestore automatically when online
                </p>
              </div>

              <div className="flex items-center gap-2">
                {syncedCount > 0 && (
                  <button
                    type="button"
                    onClick={handleClearSynced}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-[11px] font-semibold transition-colors cursor-pointer"
                  >
                    Clear Synced ({syncedCount})
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleSyncNow}
                  disabled={isSyncing || pendingCount === 0 || !online}
                  className="px-4 py-2 bg-[#005B3A] hover:bg-[#00472D] text-white rounded-xl text-xs font-black shadow-md shadow-emerald-950/20 transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>{isSyncing ? 'Syncing to Firestore...' : 'Sync Now to Firestore'}</span>
                </button>
              </div>
            </div>

            {/* List of Offline Orders & Actions */}
            {queue.length === 0 && actionsQueue.length === 0 ? (
              <div className="p-8 border border-dashed border-slate-200 rounded-2xl text-center text-slate-400 space-y-2">
                <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto opacity-70" />
                <div className="font-bold text-xs text-slate-700">Cache Queue is Clean</div>
                <p className="text-[11px] text-slate-400 max-w-sm mx-auto">
                  When you complete sales or make changes while disconnected from the internet, they will appear here and sync automatically to Cloud Firestore once back online.
                </p>
              </div>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {queue.map(tx => (
                  <div
                    key={tx.id}
                    className={`p-3.5 rounded-2xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                      tx.status === 'synced'
                        ? 'bg-emerald-50/40 border-emerald-200'
                        : tx.status === 'failed'
                        ? 'bg-red-50/40 border-red-200'
                        : 'bg-white border-slate-200 shadow-2xs'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div className={`w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 ${
                        tx.status === 'synced'
                          ? 'bg-emerald-100 text-emerald-800'
                          : tx.status === 'failed'
                          ? 'bg-red-100 text-red-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}>
                        <ShoppingBag className="w-4 h-4" />
                      </div>

                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-black text-slate-900 font-mono">{tx.orderNumber}</span>
                          <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase ${
                            tx.status === 'synced'
                              ? 'bg-emerald-100 text-emerald-800'
                              : tx.status === 'syncing'
                              ? 'bg-blue-100 text-blue-800 animate-pulse'
                              : tx.status === 'failed'
                              ? 'bg-red-100 text-red-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}>
                            {tx.status === 'synced' ? 'Synced to Firestore' : tx.status === 'syncing' ? 'Syncing...' : tx.status === 'failed' ? 'Sync Failed' : 'Pending Sync'}
                          </span>
                        </div>

                        <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2">
                          <span>{tx.customerName || 'Walk-in'}</span>
                          <span>·</span>
                          <span>{tx.items.reduce((s, it) => s + it.quantity, 0)} items</span>
                          <span>·</span>
                          <span className="font-semibold text-slate-700">{tx.paymentMethod}</span>
                        </div>

                        {tx.error && (
                          <div className="text-[10px] text-red-600 font-medium">
                            Error: {tx.error}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                      <div className="text-right">
                        <span className="font-black text-slate-900 font-mono text-sm block">
                          {formatCurrency(tx.total)}
                        </span>
                        <span className="text-[10px] text-slate-400 block">
                          {formatDateTime(tx.createdAt)}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRemove(tx.id, tx.orderNumber)}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors cursor-pointer"
                        title="Remove from offline queue"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {actionsQueue.length > 0 && (
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1 pt-1">
                {actionsQueue.map(act => (
                  <div
                    key={act.id}
                    className={`p-3 rounded-2xl border transition-all flex items-center justify-between gap-3 text-xs ${
                      act.status === 'synced'
                        ? 'bg-emerald-50/40 border-emerald-200'
                        : act.status === 'failed'
                        ? 'bg-red-50/40 border-red-200'
                        : 'bg-white border-slate-200 shadow-2xs'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-black text-slate-900 truncate">{act.summary}</span>
                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase ${
                          act.status === 'synced'
                            ? 'bg-emerald-100 text-emerald-800'
                            : act.status === 'syncing'
                            ? 'bg-blue-100 text-blue-800 animate-pulse'
                            : act.status === 'failed'
                            ? 'bg-red-100 text-red-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}>
                          {act.status === 'synced' ? 'Synced to Firestore' : act.status === 'syncing' ? 'Syncing...' : act.status === 'failed' ? 'Sync Failed' : 'Pending'}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-500 font-mono">
                        {act.collectionName}/{act.documentId} · {act.operation}
                      </div>
                      {act.error && (
                        <div className="text-[10px] text-red-600 font-medium">{act.error}</div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveAction(act.id, act.summary)}
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors cursor-pointer flex-shrink-0"
                      title="Remove action from offline queue"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Bottom Security Guarantee */}
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 text-[11px] text-slate-500 flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-emerald-700 flex-shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              <strong>Offline Business Continuity:</strong> Sales, products, expenses, and branch updates continue working during network interruptions. Changes are persisted locally in browser storage and automatically pushed to Cloud Firestore as soon as the device reconnects.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
