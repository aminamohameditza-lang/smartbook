import React, { useState, useMemo } from 'react';
import { useErp } from '../../context/ErpContext';
import { Customer } from '../../types/erp';
import { exportToCsv } from '../../utils/export';
import { exportCustomersReportToPdf } from '../../utils/pdfExport';
import {
  Users,
  Search,
  Plus,
  Download,
  Eye,
  Edit2,
  Trash2,
  X,
  Phone,
  Mail,
  MapPin,
  Calendar,
  DollarSign,
  ShoppingBag,
  CheckCircle,
  AlertCircle,
  FileText,
  MessageSquare,
  Send,
  RefreshCw,
  Radio
} from 'lucide-react';
import { sendBulkSms, calculateSmsSegments, sendSingleSms } from '../../services/smsService';

export const CustomersPage: React.FC = () => {
  const { db, saveCustomer, deleteCustomer, formatCurrency, formatDate, setSelectedOrderForInvoice, currentUser, activeBranchId, language, addToast } = useErp();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 8;
  const [activeView, setActiveView] = useState<'directory' | 'loyalty'>('directory');

  const totalOutstandingPoints = useMemo(() => {
    return db.customers.reduce((sum, c) => sum + (c.loyaltyPoints || 0), 0);
  }, [db.customers]);

  const totalPointsRedeemed = useMemo(() => {
    return db.orders.reduce((sum, o) => sum + (o.loyaltyPointsRedeemed || 0), 0);
  }, [db.orders]);

  const totalLoyaltyDiscounts = useMemo(() => {
    return db.orders.reduce((sum, o) => sum + (o.loyaltyDiscount || 0), 0);
  }, [db.orders]);

  const topCustomersByPoints = useMemo(() => {
    return [...db.customers].sort((a, b) => (b.loyaltyPoints || 0) - (a.loyaltyPoints || 0));
  }, [db.customers]);

  // Modals state
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Partial<Customer> | null>(null);
  const [viewCustomer, setViewCustomer] = useState<Customer | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  // Bulk SMS state
  const [bulkSmsOpen, setBulkSmsOpen] = useState(false);
  const [bulkSmsText, setBulkSmsText] = useState('Habari mteja wetu wa milemarket, tuna ofa maalum ya punguzo la 10% wiki hii. Karibu dukani!');
  const [bulkSmsSending, setBulkSmsSending] = useState(false);
  const [bulkSmsReport, setBulkSmsReport] = useState<any>(null);

  // Form fields
  const isSuperAdmin = !currentUser || currentUser.role === 'Super Administrator';
  const defaultBranchId =
    activeBranchId !== 'all'
      ? activeBranchId
      : (currentUser?.branchId || db.branches[0]?.id || '');

  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    email: '',
    branchId: defaultBranchId,
    city: 'Dar es Salaam',
    address: '',
    tinNumber: '',
    country: 'Tanzania',
    status: 'Active' as 'Active' | 'Inactive',
    notes: ''
  });

  const filteredCustomers = useMemo(() => {
    return db.customers.filter(c => {
      if (search && !`${c.name} ${c.email || ''} ${c.phone} ${c.number}`.toLowerCase().includes(search.toLowerCase())) {
        return false;
      }
      if (statusFilter && c.status !== statusFilter) {
        return false;
      }
      return true;
    });
  }, [db.customers, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredCustomers.length / pageSize));
  const currentPageSafe = Math.min(page, totalPages);
  const pagedCustomers = filteredCustomers.slice((currentPageSafe - 1) * pageSize, currentPageSafe * pageSize);

  const handleOpenAdd = () => {
    setEditingCustomer(null);
    setFormData({
      name: '',
      phone: '',
      email: '',
      branchId: defaultBranchId,
      city: 'Dar es Salaam',
      address: '',
      tinNumber: '',
      country: 'Tanzania',
      status: 'Active',
      notes: ''
    });
    setFormModalOpen(true);
  };

  const handleOpenEdit = (c: Customer) => {
    setEditingCustomer(c);
    setFormData({
      name: c.name,
      phone: c.phone,
      email: c.email || '',
      branchId: c.branchId || defaultBranchId,
      city: c.city || 'Dar es Salaam',
      address: c.address || '',
      tinNumber: c.tinNumber || '',
      country: c.country || 'Tanzania',
      status: c.status,
      notes: c.notes || ''
    });
    setFormModalOpen(true);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.phone.trim()) {
      addToast('Name and Phone are mandatory', 'warning');
      return;
    }
    saveCustomer({
      ...(editingCustomer?.id ? { id: editingCustomer.id } : {}),
      ...formData
    });
    setFormModalOpen(false);
  };

  const getCustomerComputedSpend = (customer: Customer): number => {
    const validOrdersTotal = db.orders
      .filter(
        o =>
          o.customerId === customer.id &&
          o.status !== 'Cancelled' &&
          o.status !== 'Refunded'
      )
      .reduce((sum, o) => sum + o.total, 0);
    return Math.max(validOrdersTotal, customer.totalSpent || 0);
  };

  const handleExport = () => {
    const rows = filteredCustomers.map(c => ({
      Number: c.number,
      Name: c.name,
      Phone: c.phone,
      Email: c.email || '',
      City: c.city || '',
      Address: c.address || '',
      TIN: c.tinNumber || '',
      TotalSpent: getCustomerComputedSpend(c),
      CreditBalance: c.creditBalance || 0,
      LoyaltyPoints: c.loyaltyPoints || 0,
      Status: c.status,
      Created: c.createdAt
    }));
    exportToCsv('customers-export', rows);
    addToast('CSV customer list exported', 'success');
  };

  const handleExportPdf = () => {
    try {
      const activeBranch = db.branches.find(b => b.id === activeBranchId);
      exportCustomersReportToPdf({
        customers: filteredCustomers,
        branchName: activeBranch ? activeBranch.name : 'All Consolidated Branches (HQ)',
        userName: currentUser?.name || 'Administrator'
      });
      addToast(
        language === 'sw' ? 'Orodha ya Wateja (PDF) imepakuliwa!' : 'Customer Directory PDF downloaded successfully!',
        'success'
      );
    } catch (e) {
      console.error(e);
      addToast('Failed to export customers PDF', 'error');
    }
  };

  // Stats for viewed customer (unified POS & Manual Sale history)
  const customerOrders = useMemo(() => {
    if (!viewCustomer) return [];
    return db.orders.filter(o => o.customerId === viewCustomer.id);
  }, [viewCustomer, db.orders]);

  const customerTotalSpent = useMemo(() => {
    if (!viewCustomer) return 0;
    const validOrdersSum = db.orders
      .filter(
        o =>
          o.customerId === viewCustomer.id &&
          o.status !== 'Cancelled' &&
          o.status !== 'Refunded'
      )
      .reduce((sum, o) => sum + o.total, 0);
    const paidSum = db.payments
      .filter(p => p.customerId === viewCustomer.id && p.status === 'Paid')
      .reduce((sum, p) => sum + p.amount, 0);
    return Math.max(validOrdersSum, paidSum, viewCustomer.totalSpent || 0);
  }, [viewCustomer, db.orders, db.payments]);

  return (
    <div className="space-y-4">
      {/* View Switcher Tabs */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveView('directory')}
          className={`px-4 py-2 rounded-xl font-black text-xs sm:text-sm transition-all cursor-pointer flex items-center gap-2 ${
            activeView === 'directory'
              ? 'bg-[#005B3A] text-white shadow-md'
              : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Customer Directory</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveView('loyalty')}
          className={`px-4 py-2 rounded-xl font-black text-xs sm:text-sm transition-all cursor-pointer flex items-center gap-2 ${
            activeView === 'loyalty'
              ? 'bg-amber-600 text-white shadow-md'
              : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <span>⭐ Loyalty Dashboard</span>
        </button>
      </div>

      {activeView === 'loyalty' ? (
        <div className="space-y-6 animate-fade-in">
          {/* KPI Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-2xs space-y-2">
              <div className="text-xs font-black uppercase text-slate-400 tracking-wider">Outstanding Points</div>
              <div className="text-2xl sm:text-3xl font-black text-[#005B3A] font-mono">
                {totalOutstandingPoints.toLocaleString()} <span className="text-sm font-bold text-slate-500">pts</span>
              </div>
              <div className="text-xs text-slate-500">Active balances across all customers</div>
            </div>

            <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-2xs space-y-2">
              <div className="text-xs font-black uppercase text-slate-400 tracking-wider">Total Points Redeemed</div>
              <div className="text-2xl sm:text-3xl font-black text-amber-600 font-mono">
                {totalPointsRedeemed.toLocaleString()} <span className="text-sm font-bold text-slate-500">pts</span>
              </div>
              <div className="text-xs text-slate-500">Redeemed across POS checkouts</div>
            </div>

            <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-2xs space-y-2">
              <div className="text-xs font-black uppercase text-slate-400 tracking-wider">Loyalty Discounts Given</div>
              <div className="text-2xl sm:text-3xl font-black text-emerald-700 font-mono">
                {formatCurrency(totalLoyaltyDiscounts)}
              </div>
              <div className="text-xs text-slate-500">Total discount value applied from points</div>
            </div>

            <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-2xs space-y-2">
              <div className="text-xs font-black uppercase text-slate-400 tracking-wider">Loyalty Program Members</div>
              <div className="text-2xl sm:text-3xl font-black text-indigo-600 font-mono">
                {db.customers.length}
              </div>
              <div className="text-xs text-slate-500">Registered active clients</div>
            </div>
          </div>

          {/* Top Customers Leaderboard */}
          <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-2xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-black text-lg text-slate-900">Top Customers by Loyalty Points</h3>
                <p className="text-xs text-slate-500">Leaderboard of top clients ranked by available reward points</p>
              </div>
            </div>

            <div className="overflow-x-auto scrollbar-thin">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Rank</th>
                    <th className="py-3 px-4">Customer Name</th>
                    <th className="py-3 px-4">Contact Phone</th>
                    <th className="py-3 px-4">Client ID</th>
                    <th className="py-3 px-4 text-right">Available Points</th>
                    <th className="py-3 px-4 text-right">Equivalent Discount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {topCustomersByPoints.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-slate-400">
                        <Users className="w-10 h-10 mx-auto mb-2 opacity-30 text-amber-500" />
                        <div className="text-sm font-semibold text-slate-600">No customers registered</div>
                      </td>
                    </tr>
                  ) : (
                    topCustomersByPoints.map((c, index) => (
                      <tr key={c.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4 font-black font-mono text-slate-500">
                          #{index + 1}
                        </td>
                        <td className="py-3 px-4 font-bold text-slate-900 flex items-center gap-2">
                          <span>{c.name}</span>
                          {index === 0 && <span className="bg-amber-100 text-amber-800 text-[10px] px-2 py-0.5 rounded-full font-black">👑 Leader</span>}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-600">{c.phone}</td>
                        <td className="py-3 px-4 font-mono text-slate-500">{c.number}</td>
                        <td className="py-3 px-4 text-right font-mono font-black text-amber-600 text-sm">
                          ⭐ {c.loyaltyPoints || 0} pts
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-emerald-700">
                          {formatCurrency((c.loyaltyPoints || 0) * 50)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Top action header */}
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
              placeholder="Search by name, phone, email, TIN..."
              className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:border-emerald-600 focus:bg-white transition-all"
            />
          </div>

          <select
            value={statusFilter}
            onChange={e => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-700 focus:outline-none focus:border-emerald-600"
          >
            <option value="">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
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

          <button
            onClick={() => {
              setBulkSmsReport(null);
              setBulkSmsOpen(true);
            }}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-[#005B3A] border border-emerald-200 rounded-xl text-xs font-black transition-colors cursor-pointer"
            title="Send Bulk SMS through Dedicated Static IP Proxy"
          >
            <MessageSquare className="w-4 h-4 text-[#005B3A]" />
            <span>Bulk SMS</span>
          </button>

          <button
            onClick={handleOpenAdd}
            className="flex items-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 active:bg-emerald-900 text-white rounded-xl text-xs font-bold shadow-md shadow-emerald-700/20 transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Customer</span>
          </button>
        </div>
      </div>

      {/* Mobile-First Customer Cards (< md) */}
      <div className="md:hidden space-y-3.5">
        {pagedCustomers.length === 0 ? (
          <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center text-slate-400">
            <Users className="w-12 h-12 mx-auto mb-2 opacity-30 text-emerald-600" />
            <div className="text-base font-bold text-slate-700">No customers found</div>
            <div className="text-xs text-slate-400 mt-1">Try altering the filter or add a new customer</div>
            <button
              onClick={handleOpenAdd}
              className="mt-4 px-5 py-3 bg-[#005B3A] text-white text-sm font-black rounded-2xl hover:bg-[#00472D] transition-colors cursor-pointer inline-flex items-center gap-2 min-h-[48px]"
            >
              <Plus className="w-4 h-4" />
              <span>Add Customer</span>
            </button>
          </div>
        ) : (
          pagedCustomers.map(c => (
            <div
              key={c.id}
              className="bg-white rounded-3xl border-2 border-slate-200/90 p-4.5 shadow-sm space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="font-black text-slate-900 text-lg leading-tight truncate">
                    {c.name}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-slate-500 font-mono">
                    <span className="bg-slate-100 px-2 py-0.5 rounded-md font-bold">
                      {c.number}
                    </span>
                    {c.phone && <span>· {c.phone}</span>}
                  </div>
                </div>

                <span
                  className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-black flex-shrink-0 ${
                    c.status === 'Active'
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {c.status}
                </span>
              </div>

              {(c.email || c.city) && (
                <div className="text-xs text-slate-600 pt-1 border-t border-slate-100 flex flex-wrap gap-x-4 gap-y-1">
                  {c.email && <span>📧 {c.email}</span>}
                  {c.city && <span>📍 {c.city}</span>}
                </div>
              )}

              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setViewCustomer(c)}
                  className="py-2.5 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer min-h-[44px]"
                >
                  <Eye className="w-4 h-4" />
                  <span>Profile</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleOpenEdit(c)}
                  className="py-2.5 px-3 bg-[#E8F5EF] hover:bg-emerald-100 text-[#005B3A] rounded-xl font-black text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer min-h-[44px]"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>

                <button
                  type="button"
                  onClick={() => setDeleteConfirmId(c.id)}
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

      {/* Customers Table (Hidden on mobile < md) */}
      <div className="hidden md:block bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto scrollbar-thin">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Client ID</th>
                <th className="py-3 px-4">Customer Name</th>
                <th className="py-3 px-4 hidden md:table-cell">Contact Phone</th>
                <th className="py-3 px-4 hidden lg:table-cell text-right">Total Spent</th>
                <th className="py-3 px-4 hidden lg:table-cell text-right">Credit Bal</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagedCustomers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    <Users className="w-10 h-10 mx-auto mb-2 opacity-30 text-[#005B3A]" />
                    <div className="text-sm font-semibold text-slate-600">No customers found</div>
                    <div className="text-xs text-slate-400 mt-0.5">Try altering the filter or add a new customer</div>
                  </td>
                </tr>
              ) : (
                pagedCustomers.map(c => {
                  const computedSpend = getCustomerComputedSpend(c);
                  return (
                  <tr key={c.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4 font-mono font-semibold text-slate-600 tabular-nums">
                      {c.number}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900">{c.name}</div>
                      <div className="text-[11px] text-slate-500">
                        {c.loyaltyPoints || 0} pts{c.city ? ` · ${c.city}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4 hidden md:table-cell text-slate-600 tabular-nums">
                      {c.phone}
                    </td>
                    <td className="py-3 px-4 hidden lg:table-cell text-right font-mono font-bold text-slate-900 tabular-nums">
                      {formatCurrency(computedSpend)}
                    </td>
                    <td className="py-3 px-4 hidden lg:table-cell text-right font-mono font-bold tabular-nums">
                      <span className={(c.creditBalance || 0) > 0 ? 'text-amber-700' : 'text-slate-400'}>
                        {formatCurrency(c.creditBalance || 0)}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold ${
                          c.status === 'Active'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {c.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => setViewCustomer(c)}
                          className="p-1.5 text-slate-400 hover:text-[#005B3A] hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                          title="View Profile"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleOpenEdit(c)}
                          className="p-1.5 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                          title="Edit Customer"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => setDeleteConfirmId(c.id)}
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                          title="Delete Customer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination bar */}
        <div className="p-4 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <div>
            Showing{' '}
            <span className="font-semibold text-slate-800">
              {filteredCustomers.length === 0 ? 0 : (currentPageSafe - 1) * pageSize + 1}
            </span>{' '}
            to{' '}
            <span className="font-semibold text-slate-800">
              {Math.min(currentPageSafe * pageSize, filteredCustomers.length)}
            </span>{' '}
            of <span className="font-semibold text-slate-800">{filteredCustomers.length}</span> clients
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

      {/* Add / Edit Customer Modal */}
      {formModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
          onClick={e => {
            if (e.target === e.currentTarget) setFormModalOpen(false);
          }}
        >
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-200 flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/50">
              <h3 className="font-bold text-slate-900 text-base">
                {editingCustomer?.id ? 'Edit Customer Details' : 'Register New Customer'}
              </h3>
              <button
                onClick={() => setFormModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={e => setFormData({ ...formData, name: e.target.value })}
                    placeholder="e.g. John Mwangi"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-indigo-600 outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Phone Number *</label>
                  <input
                    type="text"
                    required
                    value={formData.phone}
                    onChange={e => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="+254 712 345 678"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-indigo-600 outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Email Address</label>
                  <input
                    type="email"
                    value={formData.email}
                    onChange={e => setFormData({ ...formData, email: e.target.value })}
                    placeholder="john@example.com"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-indigo-600 outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">City / Region</label>
                  <input
                    type="text"
                    value={formData.city}
                    onChange={e => setFormData({ ...formData, city: e.target.value })}
                    placeholder="Nairobi"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-indigo-600 outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Street Address</label>
                  <input
                    type="text"
                    value={formData.address}
                    onChange={e => setFormData({ ...formData, address: e.target.value })}
                    placeholder="Westlands, Ring Road Apt 4B"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-indigo-600 outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Country</label>
                  <input
                    type="text"
                    value={formData.country}
                    onChange={e => setFormData({ ...formData, country: e.target.value })}
                    placeholder="Kenya"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-indigo-600 outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Account Status</label>
                  <select
                    value={formData.status}
                    onChange={e => setFormData({ ...formData, status: e.target.value as any })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-indigo-600 outline-none"
                  >
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    {language === 'sw' ? 'Tawi la Mteja (Branch)' : 'Assigned Store Branch'}
                  </label>
                  <select
                    value={formData.branchId}
                    onChange={e => setFormData({ ...formData, branchId: e.target.value })}
                    disabled={!isSuperAdmin}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-emerald-600 outline-none bg-slate-50 disabled:opacity-70 disabled:cursor-not-allowed"
                  >
                    {db.branches.map(b => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.city})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Notes / Preferences</label>
                  <textarea
                    rows={2}
                    value={formData.notes}
                    onChange={e => setFormData({ ...formData, notes: e.target.value })}
                    placeholder="Key account details, preferred payment methods, credit limits..."
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-indigo-600 outline-none"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setFormModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 font-semibold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#005B3A] hover:bg-[#00472D] text-white font-bold shadow-md cursor-pointer"
                >
                  {editingCustomer?.id ? 'Save Changes' : 'Create Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Customer Profile View Modal */}
      {viewCustomer && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
          onClick={e => {
            if (e.target === e.currentTarget) setViewCustomer(null);
          }}
        >
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden border border-slate-200 flex flex-col max-h-[85vh]">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/50">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#005B3A] text-white font-bold text-base flex items-center justify-center shadow-sm">
                  {viewCustomer.name.charAt(0)}
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">{viewCustomer.name}</h3>
                  <span className="font-mono text-xs text-slate-500">
                    {viewCustomer.number} · {viewCustomer.loyaltyPoints || 0} Loyalty Pts
                  </span>
                </div>
              </div>
              <button
                onClick={() => setViewCustomer(null)}
                className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6 scrollbar-thin">
              {/* Financial KPI chips */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Orders</div>
                  <div className="text-lg font-black text-slate-900 mt-0.5 tabular-nums">{customerOrders.length}</div>
                </div>
                <div className="bg-emerald-50/70 p-3 rounded-xl border border-emerald-200">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Total Spent</div>
                  <div className="text-lg font-black text-emerald-950 mt-0.5 tabular-nums">{formatCurrency(customerTotalSpent)}</div>
                </div>
                <div className="bg-amber-50/70 p-3 rounded-xl border border-amber-200">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-amber-800">Credit Balance</div>
                  <div className="text-lg font-black text-amber-950 mt-0.5 tabular-nums">{formatCurrency(viewCustomer.creditBalance || 0)}</div>
                </div>
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Status</div>
                  <div className="text-sm font-bold text-slate-900 mt-1.5">{viewCustomer.status}</div>
                </div>
              </div>

              {/* Information Grid */}
              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <span className="text-slate-400 font-semibold">Phone:</span>
                  <div className="font-medium text-slate-800 mt-0.5 flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-slate-400" />
                    {viewCustomer.phone}
                  </div>
                </div>
                <div>
                  <span className="text-slate-400 font-semibold">Email:</span>
                  <div className="font-medium text-slate-800 mt-0.5 flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-slate-400" />
                    {viewCustomer.email || 'None'}
                  </div>
                </div>
                <div>
                  <span className="text-slate-400 font-semibold">Location:</span>
                  <div className="font-medium text-slate-800 mt-0.5 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-slate-400" />
                    {viewCustomer.address || viewCustomer.city || 'No address registered'}
                  </div>
                </div>
                <div>
                  <span className="text-slate-400 font-semibold">Registered:</span>
                  <div className="font-medium text-slate-800 mt-0.5 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    {formatDate(viewCustomer.createdAt)}
                  </div>
                </div>
              </div>

              {viewCustomer.notes && (
                <div className="p-3 bg-amber-50/60 rounded-xl border border-amber-200/60 text-xs text-amber-900">
                  <span className="font-bold">Customer Notes:</span> {viewCustomer.notes}
                </div>
              )}

              {/* Order History */}
              <div className="border-t border-slate-100 pt-4">
                <h4 className="font-bold text-xs uppercase tracking-wider text-slate-500 mb-3 flex items-center gap-1.5">
                  <ShoppingBag className="w-3.5 h-3.5 text-[#005B3A]" /> Unified Purchase History (POS & Manual Sales)
                </h4>

                {customerOrders.length === 0 ? (
                  <div className="text-center py-6 text-slate-400 text-xs bg-slate-50 rounded-xl">
                    No orders on file for this customer yet.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-48 overflow-y-auto">
                    {customerOrders.map(o => (
                      <div
                        key={o.id}
                        onClick={() => setSelectedOrderForInvoice(o)}
                        className="flex items-center justify-between p-2.5 rounded-xl border border-slate-100 hover:border-emerald-200 hover:bg-emerald-50/40 text-xs transition-colors cursor-pointer group"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono font-bold text-slate-700 group-hover:text-[#005B3A] tabular-nums">
                            {o.number}
                          </span>
                          <span className="text-slate-500 text-[11px]">{o.saleSource || 'POS'}</span>
                          <span className="text-slate-400 text-[11px] tabular-nums">· {formatDate(o.createdAt)}</span>
                        </div>
                        <div className="flex items-center gap-3 flex-shrink-0">
                          <span className="font-bold text-slate-900 font-mono tabular-nums">{formatCurrency(o.total)}</span>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                              o.status === 'Completed'
                                ? 'bg-emerald-100 text-emerald-800'
                                : o.status === 'Refunded'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {o.status}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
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
            <h3 className="font-bold text-base text-slate-900">Confirm Deletion</h3>
            <p className="text-xs text-slate-500 mt-1">
              Are you sure you want to delete this customer? This record will be permanently removed.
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
                  deleteCustomer(deleteConfirmId);
                  setDeleteConfirmId(null);
                }}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-xs font-bold text-white shadow-md shadow-red-600/20 cursor-pointer"
              >
                Delete Client
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk SMS Campaign Modal */}
      {bulkSmsOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fade-in"
          onClick={e => {
            if (e.target === e.currentTarget && !bulkSmsSending) setBulkSmsOpen(false);
          }}
        >
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-200 flex flex-col my-auto max-h-[92vh]">
            <div className="px-6 py-4.5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#005B3A] text-white flex items-center justify-center shadow-xs">
                  <MessageSquare className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 text-base">
                    {language === 'sw' ? 'Tuma SMS za Pamoja (Bulk SMS)' : 'Bulk SMS Broadcast Campaign'}
                  </h3>
                  <p className="text-[11px] text-slate-500 font-semibold">
                    Static Outbound IPv4 Telecom Proxy Routing
                  </p>
                </div>
              </div>
              <button
                onClick={() => !bulkSmsSending && setBulkSmsOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto text-xs">
              {/* Recipient summary pill */}
              <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200/80 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-black uppercase text-emerald-800 tracking-wider block">
                    Targeted Customer Group
                  </span>
                  <div className="text-sm font-black text-slate-900 mt-0.5">
                    {filteredCustomers.filter(c => c.phone).length} Customers with Valid Phone Numbers
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-900">
                  {statusFilter ? `${statusFilter} Only` : 'Filtered List'}
                </span>
              </div>

              {/* Message Input */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-slate-700">SMS Message Content *</label>
                  {(() => {
                    const stats = calculateSmsSegments(bulkSmsText);
                    return (
                      <span className="text-[11px] font-mono text-slate-500 font-bold">
                        {stats.chars} chars · {stats.segments} SMS parts {stats.isUnicode ? '(Unicode)' : '(GSM-7)'}
                      </span>
                    );
                  })()}
                </div>
                <textarea
                  rows={4}
                  value={bulkSmsText}
                  onChange={e => setBulkSmsText(e.target.value)}
                  placeholder="Enter message to send to all selected customers..."
                  className="w-full p-3.5 border-2 border-slate-200 rounded-2xl text-xs sm:text-sm font-medium focus:border-emerald-600 outline-none resize-none leading-relaxed"
                />
              </div>

              {/* Security & Static Outbound Notice */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-slate-800 text-[11px]">
                  <Radio className="w-3.5 h-3.5 text-[#005B3A]" />
                  <span>Whitelisted Static Egress Guarantee</span>
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Requests are signed and forwarded to your dedicated SMS VPS backend. Telecom provider credentials remain private and are never exposed in frontend code.
                </p>
              </div>

              {/* Result report if any */}
              {bulkSmsReport && (
                <div className={`p-4 rounded-2xl border text-xs font-mono space-y-1 ${
                  bulkSmsReport.success
                    ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                    : 'bg-rose-50 text-rose-900 border-rose-200'
                }`}>
                  <div className="font-black text-sm">
                    {bulkSmsReport.success ? '✓ Bulk Dispatch Completed' : '✕ Broadcast Error'}
                  </div>
                  <div>{bulkSmsReport.message || bulkSmsReport.error}</div>
                  {bulkSmsReport.recipientCount && (
                    <div>Recipients Dispatched: {bulkSmsReport.recipientCount}</div>
                  )}
                  {bulkSmsReport.outboundIpUsed && (
                    <div>Outbound Static IP: {bulkSmsReport.outboundIpUsed}</div>
                  )}
                </div>
              )}

              {/* Actions */}
              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={bulkSmsSending}
                  onClick={() => setBulkSmsOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 font-bold cursor-pointer"
                >
                  Close
                </button>

                <button
                  type="button"
                  disabled={bulkSmsSending || !bulkSmsText.trim()}
                  onClick={async () => {
                    const validPhones = filteredCustomers
                      .map(c => c.phone)
                      .filter(Boolean);

                    if (validPhones.length === 0) {
                      addToast('No customers have phone numbers in this list', 'warning');
                      return;
                    }

                    setBulkSmsSending(true);
                    setBulkSmsReport(null);
                    try {
                      const res = await sendBulkSms(validPhones, bulkSmsText);
                      setBulkSmsReport(res);
                      if (res.success) {
                        addToast(`Bulk SMS sent to ${res.recipientCount} customers!`, 'success');
                      } else {
                        addToast(res.error || 'Failed to dispatch Bulk SMS', 'error');
                      }
                    } catch (e: any) {
                      setBulkSmsReport({ success: false, error: e?.message });
                      addToast(e?.message || 'Error communicating with SMS proxy', 'error');
                    } finally {
                      setBulkSmsSending(false);
                    }
                  }}
                  className="px-5 py-3 rounded-2xl bg-[#005B3A] hover:bg-[#004D2E] text-white font-black flex items-center gap-2 cursor-pointer shadow-sm disabled:opacity-50 min-h-[46px]"
                >
                  {bulkSmsSending ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  <span>
                    {bulkSmsSending ? 'Dispatching via Proxy...' : `Send to ${filteredCustomers.filter(c => c.phone).length} Clients`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      </>
      )}
    </div>
  );
};
