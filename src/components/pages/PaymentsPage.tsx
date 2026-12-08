import React, { useState, useMemo } from 'react';
import { useErp } from '../../context/ErpContext';
import { Payment } from '../../types/erp';
import { exportToCsv } from '../../utils/export';
import { exportPaymentsReportToPdf, exportInvoicePdf } from '../../utils/pdfExport';
import {
  CreditCard,
  Search,
  Plus,
  Download,
  CheckCircle2,
  DollarSign,
  X,
  Calendar,
  Building,
  User,
  Receipt,
  Eye,
  FileText
} from 'lucide-react';

export const PaymentsPage: React.FC = () => {
  const { db, savePayment, formatCurrency, formatDate, formatDateTime, currentUser, activeBranchId, language, addToast } = useErp();

  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const [modalOpen, setModalOpen] = useState(false);
  const [viewPayment, setViewPayment] = useState<Payment | null>(null);

  const [formData, setFormData] = useState({
    amount: 1000,
    method: 'Cash' as 'Cash' | 'Card' | 'Mobile Money' | 'Bank',
    customerId: '',
    orderId: '',
    status: 'Paid' as 'Paid' | 'Pending',
    date: new Date().toISOString().slice(0, 10),
    notes: ''
  });

  const filtered = useMemo(() => {
    return db.payments.filter(p => {
      const cust = db.customers.find(c => c.id === p.customerId);
      const matchSearch =
        !search ||
        p.reference.toLowerCase().includes(search.toLowerCase()) ||
        (cust?.name || '').toLowerCase().includes(search.toLowerCase()) ||
        (p.notes || '').toLowerCase().includes(search.toLowerCase());

      const matchMethod = !methodFilter || p.method === methodFilter;
      return matchSearch && matchMethod;
    });
  }, [db.payments, db.customers, search, methodFilter]);

  const totalCollected = useMemo(() => {
    return db.payments.filter(p => p.status === 'Paid').reduce((sum, p) => sum + p.amount, 0);
  }, [db.payments]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPageSafe = Math.min(page, totalPages);
  const pagedPayments = filtered.slice((currentPageSafe - 1) * pageSize, currentPageSafe * pageSize);

  const handleOpenAdd = () => {
    setFormData({
      amount: 1000,
      method: 'Cash',
      customerId: '',
      orderId: '',
      status: 'Paid',
      date: new Date().toISOString().slice(0, 10),
      notes: ''
    });
    setModalOpen(true);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (formData.amount <= 0) {
      alert('Please specify a valid payment amount');
      return;
    }

    savePayment({
      amount: Number(formData.amount),
      method: formData.method,
      customerId: formData.customerId || null,
      orderId: formData.orderId || null,
      status: formData.status,
      date: new Date(formData.date).toISOString(),
      notes: formData.notes
    });

    setModalOpen(false);
  };

  const handleExport = () => {
    const groups: Record<string, Payment[]> = {};
    filtered.forEach(p => {
      const m = p.method || 'Cash';
      if (!groups[m]) groups[m] = [];
      groups[m].push(p);
    });

    const rows: Record<string, any>[] = [];
    let grandTotal = 0;

    Object.entries(groups).forEach(([methodName, methodPayments]) => {
      let methodTotal = 0;
      methodPayments.forEach(p => {
        methodTotal += p.amount;
        grandTotal += p.amount;
        const cust = db.customers.find(c => c.id === p.customerId)?.name || 'Direct / Walk-in';
        const order = db.orders.find(o => o.id === p.orderId)?.number || 'N/A';
        rows.push({
          Reference: p.reference,
          Customer: cust,
          OrderNumber: order,
          Amount: p.amount,
          Method: p.method,
          Status: p.status,
          Date: p.date,
          Notes: p.notes || ''
        });
      });

      rows.push({
        Reference: 'SUBTOTAL',
        Customer: '',
        OrderNumber: '',
        Amount: methodTotal,
        Method: `Subtotal (${methodName})`,
        Status: `${methodPayments.length} txns`,
        Date: '',
        Notes: ''
      });
    });

    rows.push({
      Reference: 'GRAND TOTAL',
      Customer: '',
      OrderNumber: '',
      Amount: grandTotal,
      Method: 'OVERALL PAYMENTS GRAND TOTAL',
      Status: `${filtered.length} total txns`,
      Date: '',
      Notes: ''
    });

    exportToCsv('payments-ledger', rows);
    addToast('CSV payments exported', 'success');
  };

  const handleExportPdf = () => {
    try {
      const activeBranch = db.branches.find(b => b.id === activeBranchId);
      exportPaymentsReportToPdf({
        payments: filtered,
        branchName: activeBranch ? activeBranch.name : 'All Consolidated Branches (HQ)',
        userName: currentUser?.name || 'Administrator'
      });
      addToast(
        language === 'sw' ? 'Taarifa ya Malipo (PDF) imepakuliwa!' : 'Payments Ledger PDF downloaded successfully!',
        'success'
      );
    } catch (e) {
      console.error(e);
      addToast('Failed to export payments PDF', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner KPI */}
      <div className="bg-gradient-to-r from-emerald-800 to-teal-800 rounded-2xl p-5 text-white shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-200">
            Total Revenue Collected
          </span>
          <div className="text-2xl sm:text-3xl font-black mt-1 font-mono">
            {formatCurrency(totalCollected)}
          </div>
          <p className="text-xs text-emerald-100 mt-1">
            Reconciled payments from retail POS counters and direct bank deposits
          </p>
        </div>

        <button
          onClick={handleOpenAdd}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white text-emerald-900 font-bold text-xs shadow-md hover:bg-emerald-50 transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4 text-emerald-700" />
          <span>Record New Payment</span>
        </button>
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
              placeholder="Search reference (PAY-0001), client, notes..."
              className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:border-indigo-600 focus:bg-white transition-all"
            />
          </div>

          <select
            value={methodFilter}
            onChange={e => {
              setMethodFilter(e.target.value);
              setPage(1);
            }}
            className="text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-700 focus:outline-none focus:border-indigo-600"
          >
            <option value="">All Payment Methods</option>
            <option value="Cash">Cash</option>
            <option value="Card">Card</option>
            <option value="Mobile Money">Mobile Money (M-Pesa)</option>
            <option value="Bank">Bank Transfer</option>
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

      {/* Mobile-First Payments Cards (< md) */}
      <div className="md:hidden space-y-3.5">
        {pagedPayments.length === 0 ? (
          <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center text-slate-400">
            <Receipt className="w-10 h-10 mx-auto mb-2 opacity-30 text-[#005B3A]" />
            <div className="text-base font-bold text-slate-700">No payment records found</div>
            <div className="text-xs text-slate-400 mt-1">Payments created at the POS or manually entered appear here</div>
          </div>
        ) : (
          pagedPayments.map(p => {
            const cust = db.customers.find(c => c.id === p.customerId);
            const order = db.orders.find(o => o.id === p.orderId);

            return (
              <div
                key={p.id}
                className="bg-white rounded-3xl border-2 border-slate-200/90 p-4.5 shadow-sm space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <span className="font-mono text-xs font-black bg-slate-100 text-slate-700 px-2 py-0.5 rounded-md">
                      {p.reference}
                    </span>
                    <div className="font-black text-slate-900 text-lg leading-tight mt-1 truncate">
                      {cust?.name || 'Walk-in Retail Cashier'}
                    </div>
                    <div className="text-xs text-slate-500 font-mono mt-0.5">
                      {formatDate(p.date)} {order ? `· Order ${order.number}` : ''}
                    </div>
                  </div>

                  <span
                    className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-black flex-shrink-0 ${
                      p.status === 'Paid'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {p.status}
                  </span>
                </div>

                <div className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 border border-slate-100">
                  <div>
                    <span className="text-[10px] font-black uppercase text-slate-400 block tracking-wider">
                      Payment Method
                    </span>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-white border border-slate-200 mt-0.5">
                      <CreditCard className="w-3.5 h-3.5 text-slate-500" />
                      <span>{p.method}</span>
                    </span>
                  </div>

                  <div className="text-right">
                    <span className="text-[10px] font-black uppercase text-slate-400 block tracking-wider">
                      Amount Received
                    </span>
                    <div className="text-xl font-black font-mono text-[#005B3A] mt-0.5">
                      {formatCurrency(p.amount)}
                    </div>
                  </div>
                </div>

                {/* Mobile Actions */}
                <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      if (order) {
                        const branchObj = db.branches.find(b => b.id === (order.branchId || activeBranchId));
                        exportInvoicePdf(order, db.settings, branchObj ? branchObj.name : 'Dar es Salaam Flagship - HQ');
                        addToast(`Receipt for ${p.reference} downloaded!`, 'success');
                      } else {
                        addToast(`Payment record ${p.reference} confirmed`, 'info');
                      }
                    }}
                    className="py-2.5 px-4 bg-emerald-50 hover:bg-emerald-100 text-[#005B3A] rounded-xl font-black text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer min-h-[44px] flex-1"
                  >
                    <FileText className="w-4 h-4" />
                    <span>Download Receipt</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Table (Hidden on mobile < md) */}
      <div className="hidden md:block bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto scrollbar-thin">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Payment Ref</th>
                <th className="py-3 px-4">Customer Account</th>
                <th className="py-3 px-4 hidden sm:table-cell">Linked Order</th>
                <th className="py-3 px-4 hidden md:table-cell">Date</th>
                <th className="py-3 px-4">Tender Method</th>
                <th className="py-3 px-4 text-right">Amount Received</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagedPayments.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    <Receipt className="w-10 h-10 mx-auto mb-2 opacity-30 text-emerald-500" />
                    <div className="text-sm font-semibold text-slate-600">No payment records found</div>
                    <div className="text-xs text-slate-400 mt-0.5">Payments created at the POS or manually entered appear here</div>
                  </td>
                </tr>
              ) : (
                pagedPayments.map(p => {
                  const cust = db.customers.find(c => c.id === p.customerId);
                  const order = db.orders.find(o => o.id === p.orderId);

                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-mono font-bold text-slate-800">
                        {p.reference}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{cust?.name || 'Walk-in Retail Cashier'}</div>
                        {cust && <div className="text-[10px] text-slate-400 font-mono">{cust.number}</div>}
                      </td>
                      <td className="py-3 px-4 hidden sm:table-cell font-mono text-slate-600">
                        {order ? order.number : '—'}
                      </td>
                      <td className="py-3 px-4 hidden md:table-cell text-slate-500 font-mono text-[11px]">
                        {formatDate(p.date)}
                      </td>
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded text-[11px]">
                          {p.method}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-black text-emerald-700 text-sm">
                        {formatCurrency(p.amount)}
                      </td>
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                          <CheckCircle2 className="w-3 h-3" />
                          {p.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          onClick={() => setViewPayment(p)}
                          className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors cursor-pointer"
                          title="View Payment Receipt"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="p-4 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <div>
            Showing{' '}
            <span className="font-semibold text-slate-800">
              {filtered.length === 0 ? 0 : (currentPageSafe - 1) * pageSize + 1}
            </span>{' '}
            to{' '}
            <span className="font-semibold text-slate-800">
              {Math.min(currentPageSafe * pageSize, filtered.length)}
            </span>{' '}
            of <span className="font-semibold text-slate-800">{filtered.length}</span> payments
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

      {/* Record Payment Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
          onClick={e => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200 flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/50">
              <h3 className="font-bold text-slate-900 text-base">Record Payment Receipt</h3>
              <button onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-600 p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="p-6 space-y-4 text-xs">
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
                <label className="block font-semibold text-slate-700 mb-1">Payment Method</label>
                <select
                  value={formData.method}
                  onChange={e => setFormData({ ...formData, method: e.target.value as any })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-indigo-600 outline-none"
                >
                  <option value="Cash">Cash Counter</option>
                  <option value="Card">Credit / Debit Card</option>
                  <option value="Mobile Money">Mobile Money (M-Pesa)</option>
                  <option value="Bank">Direct Bank Transfer</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Customer Account (Optional)</label>
                <select
                  value={formData.customerId}
                  onChange={e => setFormData({ ...formData, customerId: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-indigo-600 outline-none"
                >
                  <option value="">Walk-in Retail Cash</option>
                  {db.customers.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.number})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Link to Order (Optional)</label>
                <select
                  value={formData.orderId}
                  onChange={e => setFormData({ ...formData, orderId: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-indigo-600 outline-none font-mono"
                >
                  <option value="">None / Standalone Deposit</option>
                  {db.orders.map(o => (
                    <option key={o.id} value={o.id}>
                      {o.number} ({formatCurrency(o.total)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Transaction Date</label>
                <input
                  type="date"
                  value={formData.date}
                  onChange={e => setFormData({ ...formData, date: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-indigo-600 outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Payment Reference / Notes</label>
                <input
                  type="text"
                  value={formData.notes}
                  onChange={e => setFormData({ ...formData, notes: e.target.value })}
                  placeholder="e.g. M-Pesa transaction code, terminal slip #482..."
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
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-md shadow-emerald-600/20 cursor-pointer"
                >
                  Save Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Payment Receipt Modal */}
      {viewPayment && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
          onClick={e => {
            if (e.target === e.currentTarget) setViewPayment(null);
          }}
        >
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200 p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Payment Verified</h3>
                  <div className="font-mono text-xs text-slate-400">{viewPayment.reference}</div>
                </div>
              </div>
              <button onClick={() => setViewPayment(null)} className="text-slate-400 hover:text-slate-600 p-1">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 bg-slate-50 rounded-xl text-center">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Amount Paid</span>
              <div className="text-2xl font-black text-emerald-700 font-mono mt-1">
                {formatCurrency(viewPayment.amount)}
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-400">Payment Method:</span>
                <span className="font-bold text-slate-800">{viewPayment.method}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-400">Date:</span>
                <span className="font-semibold text-slate-800">{formatDateTime(viewPayment.date)}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-400">Customer:</span>
                <span className="font-semibold text-slate-800">
                  {db.customers.find(c => c.id === viewPayment.customerId)?.name || 'Walk-in Retail Cash'}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-400">Linked Order:</span>
                <span className="font-mono font-semibold text-slate-800">
                  {db.orders.find(o => o.id === viewPayment.orderId)?.number || 'N/A'}
                </span>
              </div>
              {viewPayment.notes && (
                <div className="pt-1 text-slate-600">
                  <span className="font-semibold">Notes:</span> {viewPayment.notes}
                </div>
              )}
            </div>

            <button
              onClick={() => setViewPayment(null)}
              className="w-full py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs transition-colors cursor-pointer"
            >
              Close Receipt
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
