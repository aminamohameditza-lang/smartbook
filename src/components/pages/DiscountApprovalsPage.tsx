import React, { useState, useMemo } from 'react';
import { useErp } from '../../context/ErpContext';
import { DiscountApprovalRequest, DiscountApprovalStatus } from '../../types/erp';
import {
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
  Building,
  User,
  Tag,
  Search,
  Filter,
  Check,
  X
} from 'lucide-react';

export const DiscountApprovalsPage: React.FC = () => {
  const {
    db,
    approveDiscountRequest,
    rejectDiscountRequest,
    currentUser,
    formatCurrency,
    formatDateTime,
    language,
    t,
    addToast
  } = useErp();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [rejectModalReq, setRejectModalReq] = useState<DiscountApprovalRequest | null>(null);
  const [rejectionReasonInput, setRejectionReasonInput] = useState('');

  const approvals = db.discountApprovals || [];

  const filteredApprovals = useMemo(() => {
    return approvals.filter(req => {
      if (statusFilter !== 'all' && req.status !== statusFilter) return false;
      if (
        search &&
        !`${req.productName} ${req.cashierName} ${req.id}`.toLowerCase().includes(search.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [approvals, statusFilter, search]);

  const pendingCount = approvals.filter(r => r.status === 'Pending').length;

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header Banner */}
      <div className="bg-white rounded-3xl border border-slate-200/90 p-6 shadow-2xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-[#005B3A] flex items-center justify-center font-bold shadow-xs">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-slate-900">
                {language === 'sw' ? 'Idhini ya Punguzo la POS' : 'POS Discount Approval Center'}
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                {language === 'sw'
                  ? 'Kagua na uidhinishe au ukatae maombi ya punguzo yanayozidi kiwango cha kawaida cha wafanyakazi.'
                  : 'Review and approve or reject cashier discount requests exceeding standard cashier limits.'}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-3.5 py-1.5 bg-amber-50 text-amber-800 border border-amber-200 rounded-2xl text-xs font-bold flex items-center gap-2">
            <Clock className="w-4 h-4 text-amber-600 animate-pulse" />
            <span>Pending Requests: {pendingCount}</span>
          </span>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search by product or cashier..."
            className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:border-[#005B3A] focus:bg-white outline-none"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto overflow-x-auto">
          {['all', 'Pending', 'Approved', 'Rejected'].map(status => (
            <button
              key={status}
              onClick={() => setStatusFilter(status)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold capitalize transition-all cursor-pointer whitespace-nowrap ${
                statusFilter === status
                  ? 'bg-[#005B3A] text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {status === 'all' ? 'All Requests' : status}
            </button>
          ))}
        </div>
      </div>

      {/* Approvals Table */}
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto scrollbar-thin">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Request / Date</th>
                <th className="py-3 px-4">Cashier & Branch</th>
                <th className="py-3 px-4">Product & Qty</th>
                <th className="py-3 px-4">Original Price</th>
                <th className="py-3 px-4">Requested Discount</th>
                <th className="py-3 px-4">Final Price</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredApprovals.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    <Tag className="w-10 h-10 mx-auto mb-2 opacity-30 text-[#005B3A]" />
                    <div className="font-extrabold text-slate-700 text-sm">No discount requests found</div>
                    <div className="text-xs text-slate-400 mt-0.5">Cashier discount requests requiring manager approval will appear here.</div>
                  </td>
                </tr>
              ) : (
                filteredApprovals.map(req => {
                  const branchObj = db.branches.find(b => b.id === req.branchId);
                  const isSelf = req.cashierId === currentUser?.id;

                  return (
                    <tr key={req.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-mono font-bold text-slate-900">#{req.id.toUpperCase()}</div>
                        <div className="text-[10px] text-slate-400">{formatDateTime(req.createdAt)}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{req.cashierName}</div>
                        <div className="text-[10px] text-slate-500">{branchObj?.name || 'Main Branch'}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-black text-slate-900">{req.productName}</div>
                        <div className="text-[10px] text-slate-500 font-mono">Qty: {req.quantity}</div>
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-slate-700">
                        {formatCurrency(req.originalPrice)}
                      </td>
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-black bg-red-50 text-red-700">
                          {req.discountType === 'percent' ? `${req.discountValue}%` : formatCurrency(req.discountValue)}
                          <span className="text-[10px] font-mono">(-{formatCurrency(req.discountAmount)})</span>
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono font-black text-[#005B3A]">
                        {formatCurrency(req.finalPrice)}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold ${
                            req.status === 'Approved'
                              ? 'bg-emerald-100 text-emerald-800'
                              : req.status === 'Rejected'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {req.status === 'Approved' && <CheckCircle2 className="w-3 h-3" />}
                          {req.status === 'Rejected' && <XCircle className="w-3 h-3" />}
                          {req.status === 'Pending' && <Clock className="w-3 h-3 animate-pulse" />}
                          <span>{req.status}</span>
                        </span>
                        {req.approverName && (
                          <div className="text-[9px] text-slate-400 mt-0.5">By: {req.approverName}</div>
                        )}
                        {req.rejectionReason && (
                          <div className="text-[9px] text-rose-600 mt-0.5">Reason: {req.rejectionReason}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {req.status === 'Pending' ? (
                          <div className="inline-flex items-center gap-1.5">
                            {isSelf && currentUser?.role !== 'Super Administrator' ? (
                              <span className="text-[10px] text-amber-600 italic font-semibold">Cannot approve own request</span>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => approveDiscountRequest(req.id)}
                                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs shadow-xs transition-colors cursor-pointer flex items-center gap-1"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Approve</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRejectModalReq(req);
                                    setRejectionReasonInput('');
                                  }}
                                  className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold text-xs shadow-xs transition-colors cursor-pointer flex items-center gap-1"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  <span>Reject</span>
                                </button>
                              </>
                            )}
                          </div>
                        ) : (
                          <span className="text-[10px] text-slate-400 font-semibold italic">Processed</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Rejection Modal */}
      {rejectModalReq && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 space-y-5 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center">
                  <XCircle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 text-base">Reject Discount Request</h3>
                  <p className="text-xs text-slate-400">Request #{rejectModalReq.id.toUpperCase()}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRejectModalReq(null)}
                className="p-2 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Rejection Reason (Required)
                </label>
                <textarea
                  rows={3}
                  value={rejectionReasonInput}
                  onChange={e => setRejectionReasonInput(e.target.value)}
                  placeholder="Explain why this discount request is being declined..."
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-950 focus:border-rose-600 focus:bg-white outline-none resize-none"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setRejectModalReq(null)}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!rejectionReasonInput.trim()) {
                      addToast('Please provide a reason for rejection', 'error');
                      return;
                    }
                    rejectDiscountRequest(rejectModalReq.id, rejectionReasonInput.trim());
                    setRejectModalReq(null);
                  }}
                  className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl shadow-xs transition-colors cursor-pointer"
                >
                  Confirm Rejection
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
