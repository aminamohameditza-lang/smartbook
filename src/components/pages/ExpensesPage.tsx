import React, { useState, useMemo } from 'react';
import { useErp } from '../../context/ErpContext';
import { Expense } from '../../types/erp';
import { exportToCsv } from '../../utils/export';
import { exportExpensesReportToPdf } from '../../utils/pdfExport';
import {
  Receipt,
  Search,
  Plus,
  Download,
  CheckCircle,
  XCircle,
  Clock,
  Trash2,
  X,
  Filter,
  AlertCircle,
  FileText
} from 'lucide-react';

export const ExpensesPage: React.FC = () => {
  const { db, saveExpense, updateExpenseStatus, deleteExpense, formatCurrency, formatDate, activeBranchId, currentUser, language, addToast } = useErp();

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const [modalOpen, setModalOpen] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    category: 'Utilities' as Expense['category'],
    amount: 1500,
    method: 'Bank' as Expense['method'],
    description: '',
    payee: '',
    receiptNumber: '',
    date: new Date().toISOString().slice(0, 10),
    status: 'Approved' as Expense['status']
  });

  const categories: Expense['category'][] = [
    'Utilities',
    'Rent',
    'Salaries',
    'Supplies',
    'Marketing',
    'Logistics',
    'Other'
  ];

  const filteredExpenses = useMemo(() => {
    return db.expenses.filter(e => {
      const matchSearch =
        !search ||
        e.description.toLowerCase().includes(search.toLowerCase()) ||
        (e.payee || '').toLowerCase().includes(search.toLowerCase()) ||
        (e.receiptNumber || '').toLowerCase().includes(search.toLowerCase());

      const matchCat = !categoryFilter || e.category === categoryFilter;
      const matchStatus = !statusFilter || e.status === statusFilter;
      return matchSearch && matchCat && matchStatus;
    });
  }, [db.expenses, search, categoryFilter, statusFilter]);

  const totalApproved = useMemo(() => {
    return db.expenses.filter(e => e.status === 'Approved').reduce((s, e) => s + e.amount, 0);
  }, [db.expenses]);

  const totalPending = useMemo(() => {
    return db.expenses.filter(e => e.status === 'Pending').reduce((s, e) => s + e.amount, 0);
  }, [db.expenses]);

  const totalPages = Math.max(1, Math.ceil(filteredExpenses.length / pageSize));
  const currentPageSafe = Math.min(page, totalPages);
  const pagedExpenses = filteredExpenses.slice((currentPageSafe - 1) * pageSize, currentPageSafe * pageSize);

  const handleOpenAdd = () => {
    setFormData({
      category: 'Supplies',
      amount: 2500,
      method: 'Bank',
      description: '',
      payee: '',
      receiptNumber: '',
      date: new Date().toISOString().slice(0, 10),
      status: 'Approved'
    });
    setModalOpen(true);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.description.trim() || formData.amount <= 0) {
      alert('Description and valid amount are required');
      return;
    }
    saveExpense({
      ...formData,
      amount: Number(formData.amount),
      date: new Date(formData.date).toISOString()
    });
    setModalOpen(false);
  };

  const handleExport = () => {
    const groups: Record<string, Expense[]> = {};
    filteredExpenses.forEach(e => {
      const cat = e.category || 'Other';
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(e);
    });

    const rows: Record<string, any>[] = [];
    let grandTotal = 0;

    Object.entries(groups).forEach(([catName, catExpenses]) => {
      let catTotal = 0;
      catExpenses.forEach(e => {
        catTotal += e.amount;
        grandTotal += e.amount;

        rows.push({
          Category: e.category,
          Description: e.description,
          Payee: e.payee || '',
          Amount: e.amount,
          Method: e.method,
          Status: e.status,
          ReceiptNumber: e.receiptNumber || '',
          Date: e.date
        });
      });

      rows.push({
        Category: `Subtotal (${catName})`,
        Description: `${catExpenses.length} vouchers`,
        Payee: '',
        Amount: catTotal,
        Method: '',
        Status: '',
        ReceiptNumber: '',
        Date: ''
      });
    });

    rows.push({
      Category: 'GRAND TOTAL',
      Description: `${filteredExpenses.length} total vouchers`,
      Payee: '',
      Amount: grandTotal,
      Method: '',
      Status: '',
      ReceiptNumber: '',
      Date: ''
    });

    exportToCsv('company-expenses', rows);
    addToast('CSV expenses exported', 'success');
  };

  const handleExportPdf = () => {
    try {
      const activeBranch = db.branches.find(b => b.id === activeBranchId);
      exportExpensesReportToPdf({
        expenses: filteredExpenses,
        branchName: activeBranch ? activeBranch.name : 'All Consolidated Branches (HQ)',
        userName: currentUser?.name || 'Administrator',
        periodName: categoryFilter ? `Category: ${categoryFilter}` : 'All Categories'
      });
      addToast(
        language === 'sw' ? 'Ripoti ya Matumizi (PDF) imepakuliwa!' : 'Expenses PDF report downloaded successfully!',
        'success'
      );
    } catch (e) {
      console.error(e);
      addToast('Failed to export expenses PDF', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Approved Outflows
          </span>
          <div className="text-xl sm:text-2xl font-black text-slate-900 mt-1 truncate">
            {formatCurrency(totalApproved)}
          </div>
          <div className="text-xs text-slate-400 mt-1">Operational budget disbursed</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Pending Authorization
          </span>
          <div className="text-xl sm:text-2xl font-black text-amber-600 mt-1 truncate">
            {formatCurrency(totalPending)}
          </div>
          <div className="text-xs text-slate-400 mt-1">Awaiting management review</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Total Filings
            </span>
            <div className="text-xl sm:text-2xl font-black text-slate-900 mt-1">
              {db.expenses.length}
            </div>
            <div className="text-xs text-slate-400 mt-1">Expense entries on file</div>
          </div>
          <button
            onClick={handleOpenAdd}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#005B3A] hover:bg-[#004D2E] active:bg-[#003D24] text-white font-bold text-xs shadow-md shadow-emerald-900/20 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Expense</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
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
              placeholder="Search expenses by memo, recipient, slip #..."
              className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:border-indigo-600 focus:bg-white transition-all"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={e => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            className="text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-700 focus:outline-none focus:border-indigo-600"
          >
            <option value="">All Categories</option>
            {categories.map(c => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={e => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-700 focus:outline-none focus:border-indigo-600"
          >
            <option value="">All Statuses</option>
            <option value="Approved">Approved</option>
            <option value="Pending">Pending</option>
            <option value="Rejected">Rejected</option>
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

      {/* Mobile-First Expenses Cards (< md) */}
      <div className="md:hidden space-y-3.5">
        {pagedExpenses.length === 0 ? (
          <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center text-slate-400">
            <Receipt className="w-12 h-12 mx-auto mb-2 opacity-30 text-rose-500" />
            <div className="text-base font-bold text-slate-700">No expenses recorded</div>
            <div className="text-xs text-slate-400 mt-1">Keep track of operational costs, rent and bills</div>
            <button
              onClick={handleOpenAdd}
              className="mt-4 px-5 py-3 bg-[#005B3A] text-white text-sm font-black rounded-2xl hover:bg-[#00472D] transition-colors cursor-pointer inline-flex items-center gap-2 min-h-[48px]"
            >
              <Plus className="w-4 h-4" />
              <span>Add Expense</span>
            </button>
          </div>
        ) : (
          pagedExpenses.map(e => (
            <div
              key={e.id}
              className="bg-white rounded-3xl border-2 border-slate-200/90 p-4.5 shadow-sm space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="font-black text-slate-900 text-lg leading-tight truncate">
                    {e.description}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-slate-500 font-mono">
                    <span className="bg-slate-100 px-2 py-0.5 rounded-md font-bold text-slate-700">
                      {e.category}
                    </span>
                    <span>· {formatDate(e.date)}</span>
                    {e.receiptNumber && <span>· Ref: {e.receiptNumber}</span>}
                  </div>
                </div>

                <span
                  className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-black flex-shrink-0 ${
                    e.status === 'Approved'
                      ? 'bg-emerald-100 text-emerald-800'
                      : e.status === 'Pending'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-red-100 text-red-800'
                  }`}
                >
                  {e.status}
                </span>
              </div>

              {/* Amount and Payment Info */}
              <div className="flex items-center justify-between p-3 rounded-2xl bg-rose-50/40 border border-rose-100">
                <div className="text-xs text-slate-600">
                  {e.payee && <div>Payee: <span className="font-bold text-slate-800">{e.payee}</span></div>}
                  {e.method && <div>Method: <span className="font-semibold text-slate-700">{e.method}</span></div>}
                </div>
                <div className="text-right">
                  <span className="text-[10px] font-black uppercase text-slate-400 block tracking-wider">
                    Total Amount
                  </span>
                  <div className="text-xl font-black font-mono text-rose-600">
                    {formatCurrency(e.amount)}
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-100">
                {e.status === 'Pending' && (
                  <>
                    <button
                      type="button"
                      onClick={() => updateExpenseStatus(e.id, 'Approved')}
                      className="py-2.5 px-3 bg-emerald-100 hover:bg-emerald-200 text-emerald-800 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer min-h-[44px]"
                    >
                      <CheckCircle className="w-4 h-4" />
                      <span>Approve</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => updateExpenseStatus(e.id, 'Rejected')}
                      className="py-2.5 px-3 bg-amber-100 hover:bg-amber-200 text-amber-800 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer min-h-[44px]"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>Reject</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setDeleteConfirmId(e.id)}
                  className="py-2.5 px-3 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer min-h-[44px]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Table (Hidden on mobile < md) */}
      <div className="hidden md:block bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto scrollbar-thin">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Description / Memo</th>
                <th className="py-3 px-4 hidden sm:table-cell">Payee</th>
                <th className="py-3 px-4 hidden md:table-cell">Method</th>
                <th className="py-3 px-4 text-right">Amount</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagedExpenses.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    <Receipt className="w-10 h-10 mx-auto mb-2 opacity-30 text-rose-500" />
                    <div className="text-sm font-semibold text-slate-600">No expenses recorded</div>
                    <div className="text-xs text-slate-400 mt-0.5">Keep track of operational costs, rent and bills</div>
                  </td>
                </tr>
              ) : (
                pagedExpenses.map(e => (
                  <tr key={e.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4 font-mono text-slate-500 text-[11px]">
                      {formatDate(e.date)}
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-semibold text-slate-800 bg-slate-100 px-2 py-0.5 rounded text-[11px]">
                        {e.category}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900">{e.description}</div>
                      {e.receiptNumber && (
                        <div className="text-[10px] font-mono text-slate-400">Ref: {e.receiptNumber}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 hidden sm:table-cell text-slate-600">
                      {e.payee || '—'}
                    </td>
                    <td className="py-3 px-4 hidden md:table-cell text-slate-600">
                      {e.method}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-black text-rose-600 text-sm">
                      {formatCurrency(e.amount)}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          e.status === 'Approved'
                            ? 'bg-emerald-100 text-emerald-800'
                            : e.status === 'Pending'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-red-100 text-red-800'
                        }`}
                      >
                        {e.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {e.status === 'Pending' && (
                          <>
                            <button
                              onClick={() => updateExpenseStatus(e.id, 'Approved')}
                              className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                              title="Approve Expense"
                            >
                              <CheckCircle className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => updateExpenseStatus(e.id, 'Rejected')}
                              className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                              title="Reject Expense"
                            >
                              <XCircle className="w-4 h-4" />
                            </button>
                          </>
                        )}
                        <button
                          onClick={() => setDeleteConfirmId(e.id)}
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                          title="Delete Expense"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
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
              {filteredExpenses.length === 0 ? 0 : (currentPageSafe - 1) * pageSize + 1}
            </span>{' '}
            to{' '}
            <span className="font-semibold text-slate-800">
              {Math.min(currentPageSafe * pageSize, filteredExpenses.length)}
            </span>{' '}
            of <span className="font-semibold text-slate-800">{filteredExpenses.length}</span> expenses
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

      {/* Add Expense Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
          onClick={e => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200 flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/50">
              <h3 className="font-bold text-slate-900 text-base">Record Operational Expense</h3>
              <button onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-600 p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Expense Category *</label>
                <select
                  value={formData.category}
                  onChange={e => setFormData({ ...formData, category: e.target.value as any })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-indigo-600 outline-none"
                >
                  {categories.map(c => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Amount ({db.settings.currencySymbol}) *</label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={formData.amount}
                  onChange={e => setFormData({ ...formData, amount: parseFloat(e.target.value) || 0 })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-indigo-600 outline-none font-bold text-base font-mono"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Description / Purpose *</label>
                <input
                  type="text"
                  required
                  value={formData.description}
                  onChange={e => setFormData({ ...formData, description: e.target.value })}
                  placeholder="e.g. Office high-speed fiber internet subscription"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-indigo-600 outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Payee / Beneficiary</label>
                  <input
                    type="text"
                    value={formData.payee}
                    onChange={e => setFormData({ ...formData, payee: e.target.value })}
                    placeholder="Telecom Provider"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-indigo-600 outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Receipt / Voucher #</label>
                  <input
                    type="text"
                    value={formData.receiptNumber}
                    onChange={e => setFormData({ ...formData, receiptNumber: e.target.value })}
                    placeholder="RCP-901"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-indigo-600 outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Payment Method</label>
                  <select
                    value={formData.method}
                    onChange={e => setFormData({ ...formData, method: e.target.value as any })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-indigo-600 outline-none"
                  >
                    <option value="Bank">Bank Transfer</option>
                    <option value="Cash">Cash Voucher</option>
                    <option value="Card">Corporate Card</option>
                    <option value="Mobile Money">Mobile Money</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Initial Status</label>
                  <select
                    value={formData.status}
                    onChange={e => setFormData({ ...formData, status: e.target.value as any })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-indigo-600 outline-none"
                  >
                    <option value="Approved">Approved (Paid)</option>
                    <option value="Pending">Pending Approval</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Expense Date</label>
                <input
                  type="date"
                  value={formData.date}
                  onChange={e => setFormData({ ...formData, date: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-indigo-600 outline-none"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 font-semibold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-md shadow-indigo-600/20 cursor-pointer"
                >
                  Record Expense
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      {deleteConfirmId && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-5 border border-slate-200 text-center">
            <div className="w-12 h-12 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto mb-3">
              <AlertCircle className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-base text-slate-900">Delete Expense</h3>
            <p className="text-xs text-slate-500 mt-1">
              Are you sure you want to remove this expense entry from company records?
            </p>
            <div className="flex items-center justify-center gap-2 mt-5">
              <button
                onClick={() => setDeleteConfirmId(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  deleteExpense(deleteConfirmId);
                  setDeleteConfirmId(null);
                }}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-xs font-bold text-white shadow-md shadow-red-600/20 cursor-pointer"
              >
                Delete Expense
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
