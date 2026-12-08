import React, { useState, useMemo, useEffect } from 'react';
import { useErp } from '../../context/ErpContext';
import {
  getOfflineTransactions,
  syncOfflineTransactionsToFirestore,
  OfflineSaleTransaction
} from '../../services/offlineSyncService';
import {
  Cloud,
  CloudCheck,
  RefreshCw,
  Search,
  Filter,
  CheckCircle2,
  Clock,
  AlertCircle,
  FileText,
  DollarSign,
  User,
  MapPin,
  Calendar,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { exportToCsv } from '../../utils/export';

export const OfflineSyncHistoryPage: React.FC = () => {
  const { formatCurrency, formatDateTime, language, addToast } = useErp();
  const [transactions, setTransactions] = useState<OfflineSaleTransaction[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [isSyncing, setIsSyncing] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const loadTransactions = () => {
    const list = getOfflineTransactions();
    setTransactions(list);
  };

  useEffect(() => {
    loadTransactions();
    // Listen to storage or custom events
    const handleStorage = () => loadTransactions();
    window.addEventListener('storage', handleStorage);
    window.addEventListener('milemarket_offline_sync_event', handleStorage);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('milemarket_offline_sync_event', handleStorage);
    };
  }, []);

  const filteredTransactions = useMemo(() => {
    return transactions.filter(tx => {
      const matchSearch =
        !search ||
        tx.orderNumber.toLowerCase().includes(search.toLowerCase()) ||
        (tx.cashierName && tx.cashierName.toLowerCase().includes(search.toLowerCase())) ||
        (tx.customerName && tx.customerName.toLowerCase().includes(search.toLowerCase())) ||
        tx.paymentMethod.toLowerCase().includes(search.toLowerCase());

      const matchStatus = !statusFilter || tx.status === statusFilter;
      return matchSearch && matchStatus;
    });
  }, [transactions, search, statusFilter]);

  const handleSyncAll = async () => {
    setIsSyncing(true);
    try {
      const res = await syncOfflineTransactionsToFirestore();
      loadTransactions();
      if (res.synced > 0) {
        addToast(
          language === 'sw'
            ? `Imesawazisha rekodi ${res.synced} za nje ya mtandao kwa Firestore!`
            : `Successfully synced ${res.synced} offline item(s) to Firestore!`,
          'success'
        );
      } else if (res.failed > 0) {
        addToast(
          language === 'sw'
            ? `Usawazishaji umeshindwa kwa manunuzi ${res.failed}. Angalia muunganisho.`
            : `Sync failed for ${res.failed} transaction(s). Check connection.`,
          'error'
        );
      } else {
        addToast(
          language === 'sw' ? 'Hakuna manunuzi yanayosubiri usawazishaji.' : 'No pending offline transactions to sync.',
          'info'
        );
      }
    } catch (e) {
      console.error(e);
      addToast('Error during offline sync', 'error');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleExport = () => {
    const rows = filteredTransactions.map(t => ({
      OrderNumber: t.orderNumber,
      Status: t.status.toUpperCase(),
      Cashier: t.cashierName || 'Cashier',
      Customer: t.customerName || 'Walk-in',
      Branch: t.branchId || 'Main',
      Subtotal: t.subtotal,
      Tax: t.tax,
      Total: t.total,
      PaymentMethod: t.paymentMethod,
      CreatedAt: t.createdAt,
      SyncedAt: t.syncedAt || 'Not Synced',
      Error: t.error || ''
    }));
    exportToCsv('offline-sync-history', rows);
    addToast('Offline sync history exported to CSV', 'success');
  };

  const stats = useMemo(() => {
    const total = transactions.length;
    const synced = transactions.filter(t => t.status === 'synced').length;
    const pending = transactions.filter(t => t.status === 'pending').length;
    const failed = transactions.filter(t => t.status === 'failed').length;
    const totalRevenue = transactions.filter(t => t.status === 'synced').reduce((acc, t) => acc + t.total, 0);
    return { total, synced, pending, failed, totalRevenue };
  }, [transactions]);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'synced':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-100 text-emerald-800 font-bold text-xs border border-emerald-200">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Synced</span>
          </span>
        );
      case 'pending':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-amber-100 text-amber-800 font-bold text-xs border border-amber-200">
            <Clock className="w-3.5 h-3.5" />
            <span>Pending Sync</span>
          </span>
        );
      case 'failed':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-rose-100 text-rose-800 font-bold text-xs border border-rose-200">
            <AlertCircle className="w-3.5 h-3.5" />
            <span>Failed</span>
          </span>
        );
      case 'syncing':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-indigo-100 text-indigo-800 font-bold text-xs border border-indigo-200 animate-pulse">
            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            <span>Syncing...</span>
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <div className="space-y-5 max-w-7xl mx-auto pb-12">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-teal-900 via-emerald-900 to-slate-900 rounded-3xl p-6 text-white shadow-lg flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border border-emerald-800/50">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-300">
            <Cloud className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight">Offline Sync History</h1>
            <p className="text-xs sm:text-sm text-emerald-100/80">
              Complete transparency of locally cached offline POS sales, cloud sync status, timestamps, and order details
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={handleSyncAll}
            disabled={isSyncing}
            className="flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-2xl font-bold text-xs sm:text-sm shadow-md transition-all cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>{isSyncing ? 'Syncing...' : 'Sync Pending Now'}</span>
          </button>
          <button
            onClick={handleExport}
            className="flex items-center gap-2 px-4 py-2.5 bg-white/10 hover:bg-white/20 text-white rounded-2xl font-bold text-xs sm:text-sm border border-white/20 transition-all cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Stats Overview */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-bold uppercase tracking-wider mb-1">
            <span>Total Cached</span>
            <Cloud className="w-4 h-4 text-slate-400" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-slate-900 font-mono">{stats.total}</div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs">
          <div className="flex items-center justify-between text-emerald-600 text-xs font-bold uppercase tracking-wider mb-1">
            <span>Successfully Synced</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-emerald-700 font-mono">{stats.synced}</div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs">
          <div className="flex items-center justify-between text-amber-600 text-xs font-bold uppercase tracking-wider mb-1">
            <span>Pending Sync</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-amber-700 font-mono">{stats.pending}</div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs">
          <div className="flex items-center justify-between text-emerald-600 text-xs font-bold uppercase tracking-wider mb-1">
            <span>Synced Revenue</span>
            <DollarSign className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-lg sm:text-xl font-black text-emerald-700 font-mono truncate">{formatCurrency(stats.totalRevenue)}</div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search by receipt number, cashier, customer, payment..."
              className="w-full pl-10 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:border-emerald-600 focus:bg-white transition-all"
            />
          </div>

          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            className="text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-slate-700 focus:outline-none focus:border-emerald-600 font-medium"
          >
            <option value="">All Sync Statuses</option>
            <option value="synced">Synced</option>
            <option value="pending">Pending Sync</option>
            <option value="failed">Failed</option>
          </select>
        </div>

        <div className="text-xs text-slate-500 font-bold">
          Showing {filteredTransactions.length} of {transactions.length} offline transaction records
        </div>
      </div>

      {/* Transactions Table / List */}
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm overflow-hidden">
        {filteredTransactions.length === 0 ? (
          <div className="p-12 text-center text-slate-500 flex flex-col items-center justify-center gap-3">
            <div className="w-16 h-16 rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
              <Cloud className="w-8 h-8" />
            </div>
            <p className="text-base font-bold text-slate-700">No offline sync transactions found</p>
            <p className="text-xs text-slate-400 max-w-sm">
              Any sales made while offline or cached in localStorage will appear here with detailed sync status and history timestamps.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 text-[11px] font-black text-slate-500 uppercase tracking-wider border-b border-slate-200">
                  <th className="py-3 px-4">Receipt / Order #</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Cashier / Staff</th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4 text-right">Total Amount</th>
                  <th className="py-3 px-4">Created Time</th>
                  <th className="py-3 px-4">Synced Time</th>
                  <th className="py-3 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                {filteredTransactions.map(tx => {
                  const isExpanded = expandedId === tx.id;
                  return (
                    <React.Fragment key={tx.id}>
                      <tr className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3.5 px-4 font-mono font-bold text-slate-900">
                          {tx.orderNumber}
                        </td>
                        <td className="py-3.5 px-4">{getStatusBadge(tx.status)}</td>
                        <td className="py-3.5 px-4 text-slate-700 font-semibold">{tx.cashierName || 'Cashier'}</td>
                        <td className="py-3.5 px-4 text-slate-600">{tx.customerName || 'Walk-in'}</td>
                        <td className="py-3.5 px-4 text-right font-mono font-black text-emerald-700">
                          {formatCurrency(tx.total)}
                        </td>
                        <td className="py-3.5 px-4 text-slate-500 text-xs">{formatDateTime(tx.createdAt)}</td>
                        <td className="py-3.5 px-4 text-slate-500 text-xs">
                          {tx.syncedAt ? formatDateTime(tx.syncedAt) : <span className="text-amber-600 font-semibold">Not synced yet</span>}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <button
                            onClick={() => setExpandedId(isExpanded ? null : tx.id)}
                            className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-xs inline-flex items-center gap-1 cursor-pointer transition-all"
                          >
                            <span>{isExpanded ? 'Hide Details' : 'View Items'}</span>
                            {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          </button>
                        </td>
                      </tr>

                      {/* Expanded Details Row */}
                      {isExpanded && (
                        <tr className="bg-slate-50/70 border-b border-slate-200">
                          <td colSpan={8} className="p-4 sm:p-6">
                            <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-4">
                              <div className="flex flex-col sm:flex-row justify-between gap-2 border-b border-slate-100 pb-3">
                                <div>
                                  <h4 className="font-bold text-slate-900 text-sm">Transaction Details: {tx.orderNumber}</h4>
                                  <p className="text-xs text-slate-500">Payment Method: <span className="font-semibold text-slate-800">{tx.paymentMethod}</span> | Branch: <span className="font-semibold text-slate-800">{tx.branchId || 'Main'}</span></p>
                                </div>
                                <div className="text-right">
                                  <p className="text-xs text-slate-500">EFD Receipt: <span className="font-mono font-semibold text-slate-800">{tx.efdReceiptNumber}</span></p>
                                  {tx.error && <p className="text-xs text-rose-600 font-semibold mt-0.5">Error: {tx.error}</p>}
                                </div>
                              </div>

                              <div>
                                <h5 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">Purchased Items ({tx.items.length})</h5>
                                <div className="border border-slate-200 rounded-xl overflow-hidden">
                                  <table className="w-full text-left text-xs">
                                    <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200">
                                      <tr>
                                        <th className="py-2 px-3">Item Name</th>
                                        <th className="py-2 px-3 text-right">Unit Price</th>
                                        <th className="py-2 px-3 text-center">Qty</th>
                                        <th className="py-2 px-3 text-right">Line Total</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                      {tx.items.map((item, idx) => (
                                        <tr key={idx} className="hover:bg-slate-50">
                                          <td className="py-2 px-3 font-semibold text-slate-800">{item.name}</td>
                                          <td className="py-2 px-3 text-right font-mono text-slate-600">{formatCurrency(item.price)}</td>
                                          <td className="py-2 px-3 text-center font-bold text-slate-700">{item.quantity}</td>
                                          <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">{formatCurrency(item.price * item.quantity)}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </div>

                              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center pt-2 border-t border-slate-100 text-xs">
                                <div className="text-slate-500">
                                  Queued at: <span className="font-medium text-slate-700">{formatDateTime(tx.queuedAt)}</span>
                                  {tx.retryCount > 0 && <span className="ml-2 text-amber-600 font-semibold">({tx.retryCount} retries)</span>}
                                </div>
                                <div className="space-y-1 text-right mt-2 sm:mt-0 font-mono">
                                  <div>Subtotal: <span className="font-bold text-slate-800">{formatCurrency(tx.subtotal)}</span></div>
                                  {tx.discount > 0 && <div>Discount: <span className="font-bold text-emerald-700">-{formatCurrency(tx.discount)}</span></div>}
                                  {tx.tax > 0 && <div>VAT: <span className="font-bold text-slate-800">{formatCurrency(tx.tax)}</span></div>}
                                  <div className="text-sm font-black text-emerald-800 border-t border-slate-200 pt-1">Final Total: {formatCurrency(tx.total)}</div>
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
