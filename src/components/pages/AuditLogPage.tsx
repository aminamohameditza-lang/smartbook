import React, { useState, useMemo } from 'react';
import { useErp } from '../../context/ErpContext';
import { exportToCsv } from '../../utils/export';
import { exportAuditTrailReportToPdf } from '../../utils/pdfExport';
import {
  ShieldCheck,
  Search,
  Download,
  Filter,
  User,
  Clock,
  Laptop,
  Database,
  FileText
} from 'lucide-react';
import { isSupabaseConfigured } from '../../lib/supabaseClient';

export const AuditLogPage: React.FC = () => {
  const { db, formatDateTime, currentUser, language, addToast } = useErp();
  const isConnectedToSupabase = isSupabaseConfigured();

  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 12;

  const modules = ['Security', 'Auth', 'Staff', 'Orders', 'POS', 'Products', 'Customers', 'Suppliers', 'Inventory', 'Payments', 'Expenses', 'Settings', 'System'];

  const filteredLogs = useMemo(() => {
    return db.auditLogs.filter(log => {
      const matchSearch =
        !search ||
        log.description.toLowerCase().includes(search.toLowerCase()) ||
        log.user.toLowerCase().includes(search.toLowerCase()) ||
        log.action.toLowerCase().includes(search.toLowerCase());

      const matchModule = !moduleFilter || log.module === moduleFilter;
      return matchSearch && matchModule;
    });
  }, [db.auditLogs, search, moduleFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / pageSize));
  const currentPageSafe = Math.min(page, totalPages);
  const pagedLogs = filteredLogs.slice((currentPageSafe - 1) * pageSize, currentPageSafe * pageSize);

  const handleExport = () => {
    const rows = filteredLogs.map(l => ({
      Timestamp: l.timestamp,
      Operator: l.user,
      Action: l.action,
      Module: l.module,
      RecordID: l.recordId,
      Description: l.description,
      IPAddress: l.ip
    }));
    exportToCsv('compliance-audit-trail', rows);
    addToast('CSV audit trail exported', 'success');
  };

  const handleExportPdf = () => {
    try {
      exportAuditTrailReportToPdf({
        logs: filteredLogs,
        userName: currentUser?.name || 'Administrator'
      });
      addToast(
        language === 'sw' ? 'Kumbukumbu ya Usalama (PDF) imepakuliwa!' : 'Security Audit Trail PDF downloaded successfully!',
        'success'
      );
    } catch (e) {
      console.error(e);
      addToast('Failed to export audit PDF', 'error');
    }
  };

  const getActionBadge = (action: string) => {
    if (action.includes('PASSWORD_RESET') || action.includes('PASSWORD_CHANGE')) {
      return 'bg-amber-100 text-amber-900 font-bold border border-amber-300';
    }
    if (action.includes('SECURITY_') || action.includes('STAFF_ACCOUNT_') || action.includes('DATABASE_RESET_SECURITY')) {
      return 'bg-indigo-100 text-indigo-900 font-bold border border-indigo-300';
    }
    if (action.includes('UNAUTHORIZED') || action.includes('BLOCKED')) return 'bg-rose-100 text-rose-800 font-bold border border-rose-200';
    if (action.includes('DELETE')) return 'bg-red-100 text-red-800';
    if (action.includes('CREATE') || action.includes('SALE')) return 'bg-emerald-100 text-emerald-800';
    if (action.includes('UPDATE')) return 'bg-emerald-100 text-emerald-800';
    if (action.includes('LOGIN') || action.includes('LOGOUT')) return 'bg-purple-100 text-purple-800';
    return 'bg-slate-100 text-slate-700';
  };

  return (
    <div className="space-y-4">
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-[#022c22] via-[#064e3b] to-[#047857] rounded-3xl p-5 text-white shadow-md flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border border-emerald-800/40">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-300">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-black tracking-tight">Security, RBAC & Audit Trail</h2>
            <p className="text-xs text-emerald-100/80">
              Immutable logging of staff logins, permission validations, sales, and system access
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className={`px-2.5 py-1 rounded-xl text-xs font-bold flex items-center gap-1.5 border ${
            isConnectedToSupabase
              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30'
              : 'bg-white/10 text-emerald-200 border-white/20'
          }`}>
            <Database className="w-3.5 h-3.5" />
            <span>{isConnectedToSupabase ? 'Supabase Audit Table Synced' : 'Audit Logging Active'}</span>
          </span>
        </div>
      </div>

      {/* Top filter bar */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={e => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search audit trail by user, action, memo..."
              className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:border-indigo-600 focus:bg-white transition-all"
            />
          </div>

          <select
            value={moduleFilter}
            onChange={e => {
              setModuleFilter(e.target.value);
              setPage(1);
            }}
            className="text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-700 focus:outline-none focus:border-indigo-600"
          >
            <option value="">All Operational Modules</option>
            {modules.map(m => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleExport}
            className="flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200/80 text-slate-700 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4 text-slate-500" />
            <span>CSV</span>
          </button>

          <button
            onClick={handleExportPdf}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-[#005B3A] hover:bg-[#004D2E] active:bg-[#003D24] text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            <span>{language === 'sw' ? 'Pakua PDF' : 'Export PDF'}</span>
          </button>
        </div>
      </div>

      {/* Mobile-First Audit Log Cards (< md) */}
      <div className="md:hidden space-y-3">
        {pagedLogs.length === 0 ? (
          <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center text-slate-400">
            <ShieldCheck className="w-10 h-10 mx-auto mb-2 opacity-30 text-[#005B3A]" />
            <div className="text-base font-bold text-slate-700">No logs match criteria</div>
            <div className="text-xs text-slate-400 mt-1">Every financial and inventory change is permanently tracked</div>
          </div>
        ) : (
          pagedLogs.map(l => (
            <div
              key={l.id}
              className="bg-white rounded-2xl border-2 border-slate-200/90 p-4 shadow-xs space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-black text-slate-900 text-base">{l.user}</div>
                  <div className="text-xs text-slate-500 font-mono mt-0.5">
                    {formatDateTime(l.timestamp)}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap justify-end">
                  <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-black ${getActionBadge(l.action)}`}>
                    {l.action}
                  </span>
                  <span className="font-black text-[#005B3A] bg-emerald-50 px-2 py-0.5 rounded-md text-xs">
                    {l.module}
                  </span>
                </div>
              </div>

              <div className="text-sm font-semibold text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-100">
                {l.description}
                {l.recordId && (
                  <span className="block mt-1 font-mono text-xs text-slate-400">
                    ID: {l.recordId}
                  </span>
                )}
              </div>

              <div className="text-right text-[11px] font-mono text-slate-400 pt-1">
                IP: {l.ip}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Log Table (Hidden on mobile < md) */}
      <div className="hidden md:block bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto scrollbar-thin">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-4">Operator</th>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Module</th>
                <th className="py-3 px-4">Event Description</th>
                <th className="py-3 px-4 hidden sm:table-cell text-right font-mono">IP Address</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagedLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    <ShieldCheck className="w-10 h-10 mx-auto mb-2 opacity-30 text-indigo-500" />
                    <div className="text-sm font-semibold text-slate-600">No logs match criteria</div>
                    <div className="text-xs text-slate-400 mt-0.5">Every financial and inventory change is permanently tracked</div>
                  </td>
                </tr>
              ) : (
                pagedLogs.map(l => (
                  <tr key={l.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-2.5 px-4 font-mono text-slate-500 text-[11px] whitespace-nowrap">
                      {formatDateTime(l.timestamp)}
                    </td>
                    <td className="py-2.5 px-4 font-bold text-slate-900 whitespace-nowrap">
                      {l.user}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold ${getActionBadge(l.action)}`}>
                        {l.action}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span className="font-semibold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded text-[10px]">
                        {l.module}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">
                      {l.description}
                      {l.recordId && (
                        <span className="ml-2 font-mono text-[10px] text-slate-400">
                          [ID: {l.recordId}]
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 hidden sm:table-cell text-right font-mono text-slate-400 text-[11px]">
                      {l.ip}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="p-4 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <div>
            Showing{' '}
            <span className="font-semibold text-slate-800">
              {filteredLogs.length === 0 ? 0 : (currentPageSafe - 1) * pageSize + 1}
            </span>{' '}
            to{' '}
            <span className="font-semibold text-slate-800">
              {Math.min(currentPageSafe * pageSize, filteredLogs.length)}
            </span>{' '}
            of <span className="font-semibold text-slate-800">{filteredLogs.length}</span> audit events
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setPage(p => Math.max(p - 1, 1))}
              disabled={currentPageSafe <= 1}
              className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 font-medium cursor-pointer"
            >
              Previous
            </button>
            <span className="px-2 font-semibold text-slate-700">
              {currentPageSafe} / {totalPages}
            </span>
            <button
              onClick={() => setPage(p => Math.min(p + 1, totalPages))}
              disabled={currentPageSafe >= totalPages}
              className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 font-medium cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
