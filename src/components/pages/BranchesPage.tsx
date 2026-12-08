import React, { useState } from 'react';
import { useErp } from '../../context/ErpContext';
import { Branch } from '../../types/erp';
import {
  GitBranch,
  Building2,
  MapPin,
  Phone,
  User,
  Plus,
  Edit2,
  Trash2,
  CheckCircle,
  X,
  Search,
  ExternalLink,
  ShieldCheck,
  BarChart2,
  Scale
} from 'lucide-react';

export const BranchesPage: React.FC = () => {
  const {
    db,
    saveBranch,
    deleteBranch,
    activeBranchId,
    setActiveBranchId,
    currentUser,
    formatCurrency,
    language,
    setCurrentPage
  } = useErp();

  const isSuperAdmin = !currentUser || currentUser.role === 'Super Administrator';

  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingBranch, setEditingBranch] = useState<Partial<Branch> | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    name: '',
    code: '',
    city: 'Dar es Salaam',
    address: '',
    phone: '',
    managerName: '',
    isHeadquarters: false,
    status: 'Active' as 'Active' | 'Inactive'
  });

  const filteredBranches = db.branches.filter(b =>
    `${b.name} ${b.city} ${b.code} ${b.managerName || ''}`
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  const handleOpenAdd = () => {
    setEditingBranch(null);
    setFormData({
      name: '',
      code: `BR-${Math.floor(10 + Math.random() * 89)}`,
      city: 'Dar es Salaam',
      address: '',
      phone: '+255 7',
      managerName: '',
      isHeadquarters: false,
      status: 'Active'
    });
    setModalOpen(true);
  };

  const handleOpenEdit = (b: Branch) => {
    setEditingBranch(b);
    setFormData({
      name: b.name,
      code: b.code,
      city: b.city,
      address: b.address,
      phone: b.phone,
      managerName: b.managerName || '',
      isHeadquarters: b.isHeadquarters,
      status: b.status
    });
    setModalOpen(true);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.city.trim()) {
      alert('Branch Name and City are required');
      return;
    }
    saveBranch({
      ...(editingBranch?.id ? { id: editingBranch.id } : {}),
      ...formData
    });
    setModalOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-emerald-900 to-emerald-950 rounded-2xl p-5 text-white shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/30 text-emerald-200 text-xs font-semibold">
              Multi-Branch Architecture
            </span>
            <span className="text-xs text-emerald-300 font-mono">
              {db.branches.length} Registered Locations
            </span>
          </div>
          <h2 className="text-xl font-bold mt-1">
            {language === 'sw' ? 'Usimamizi wa Matawi ya Biashara' : 'Branch Management & Store Outlets'}
          </h2>
          <p className="text-xs text-emerald-100/80 mt-0.5 max-w-xl">
            {language === 'sw'
              ? 'Tawi lako la Makao Makuu (HQ) liko tayari. Unaweza kuongeza, kubadilisha au kufuta matawi ya maduka, stoo au vituo vya mauzo kulingana na chaguo na mahitaji yako.'
              : 'Your primary Headquarters is active. Create, customize, and manage additional store outlets, wholesale counters, or regional warehouses according to your choice.'}
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            onClick={() => {
              localStorage.setItem('nexus_reports_tab', 'comparative');
              setCurrentPage('reports');
            }}
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 active:bg-white/30 text-white font-bold text-xs border border-white/20 transition-all cursor-pointer shadow-xs"
            title="Open cross-location comparative report"
          >
            <Scale className="w-4 h-4 text-emerald-300" />
            <span>{language === 'sw' ? 'Ripoti ya Ulinganisho wa Matawi' : 'Comparative Branch Report'}</span>
          </button>
          {isSuperAdmin && (
            <button
              onClick={handleOpenAdd}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:bg-emerald-600 text-white font-bold text-xs shadow-md transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{language === 'sw' ? 'Sajili Tawi Jipya' : 'Add New Branch'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Search & Active Branch Filter Banner */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder={language === 'sw' ? 'Tafuta tawi kwa jina, mji, namba ya tawi...' : 'Search branch by name, city, code...'}
            className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:border-emerald-600 focus:bg-white transition-all"
          />
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="text-slate-500 font-medium">
            {language === 'sw' ? 'Tawi linalotumika sasa:' : 'Active POS Context:'}
          </span>
          <span className="font-bold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200">
            {activeBranchId === 'all'
              ? (language === 'sw' ? 'Matawi Yote' : 'All Branches')
              : db.branches.find(b => b.id === activeBranchId)?.name}
          </span>
        </div>
      </div>

      {/* Branch Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredBranches.map(b => {
          const isCurrent = activeBranchId === b.id;
          const branchProducts = db.products.filter(p => p.branchId === b.id);
          const branchOrders = db.orders.filter(o => o.branchId === b.id);
          const branchSales = branchOrders.filter(o => o.status === 'Completed').reduce((sum, o) => sum + o.total, 0);
          const branchStaff = db.users.filter(u => u.branchId === b.id);

          return (
            <div
              key={b.id}
              className={`bg-white rounded-2xl border p-5 transition-all duration-200 shadow-2xs hover:shadow-md flex flex-col justify-between ${
                isCurrent
                  ? 'border-emerald-600 ring-2 ring-emerald-500/20 bg-emerald-50/20'
                  : 'border-slate-200/90'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono text-[10px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded">
                      {b.code}
                    </span>
                    <h3 className="font-bold text-slate-900 text-sm sm:text-base mt-1.5 leading-snug">
                      {b.name}
                    </h3>
                  </div>

                  {b.isHeadquarters && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 flex-shrink-0">
                      Makao Makuu (HQ)
                    </span>
                  )}
                </div>

                <div className="mt-3 space-y-1.5 text-xs text-slate-600">
                  <div className="flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-slate-400" />
                    <span>{b.address}, {b.city}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-slate-400" />
                    <span>{b.phone}</span>
                  </div>
                  {b.managerName && (
                    <div className="flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-slate-400" />
                      <span>{language === 'sw' ? 'Meneja:' : 'Manager:'} {b.managerName}</span>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 mt-4 p-3 bg-slate-50 rounded-xl border border-slate-100 text-xs">
                  <div>
                    <span className="text-[10px] text-slate-400 uppercase font-semibold">
                      {language === 'sw' ? 'Bidhaa' : 'Inventory'}
                    </span>
                    <div className="font-bold text-slate-900 mt-0.5">
                      {branchProducts.length} items
                    </div>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 uppercase font-semibold">
                      {language === 'sw' ? 'Mauzo' : 'Revenue'}
                    </span>
                    <div className="font-bold text-emerald-700 font-mono mt-0.5">
                      {formatCurrency(branchSales)}
                    </div>
                  </div>
                </div>

                {/* Assigned Staff List */}
                <div className="mt-3 p-3 bg-slate-50/80 rounded-xl border border-slate-100 text-xs">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-[10px] text-slate-500 uppercase font-bold flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                      <span>{language === 'sw' ? 'Wafanyakazi Waliopangwa' : 'Assigned Staff'}</span>
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 font-mono">
                        {branchStaff.length}
                      </span>
                      {isSuperAdmin && (
                        <button
                          type="button"
                          onClick={() => setCurrentPage('staff')}
                          className="text-[10px] font-bold text-emerald-700 hover:text-emerald-900 hover:underline cursor-pointer"
                        >
                          {language === 'sw' ? 'Simamia' : 'Manage Staff'}
                        </button>
                      )}
                    </div>
                  </div>

                  {branchStaff.length === 0 ? (
                    <div className="text-[11px] text-slate-400 italic py-1">
                      {language === 'sw'
                        ? 'Hakuna mfanyakazi aliyepangwa kwenye tawi hili bado'
                        : 'No staff assigned to this branch yet'}
                    </div>
                  ) : (
                    <ul className="space-y-1.5 max-h-32 overflow-y-auto pr-0.5">
                      {branchStaff.map(member => (
                        <li
                          key={member.id}
                          className="flex items-center justify-between gap-2 bg-white px-2.5 py-1.5 rounded-lg border border-slate-200/70"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold text-slate-800 truncate">{member.name}</div>
                            <div className="text-[10px] text-slate-500 truncate">{member.role}</div>
                          </div>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold flex-shrink-0 ${
                              member.active !== false
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-rose-50 text-rose-700 border border-rose-200'
                            }`}
                          >
                            {member.active !== false ? 'Active' : 'Inactive'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {/* Actions Footer */}
              <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                <button
                  onClick={() => setActiveBranchId(b.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    isCurrent
                      ? 'bg-emerald-700 text-white'
                      : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                  }`}
                >
                  {isCurrent
                    ? (language === 'sw' ? 'Tawi Lililochaguliwa' : 'Active Outlet')
                    : (language === 'sw' ? 'Tumia Tawi Hili' : 'Switch To Outlet')}
                </button>

                <div className="flex items-center gap-1">
                  <button
                    onClick={() => {
                      setActiveBranchId(b.id);
                      localStorage.setItem('nexus_reports_tab', 'comparative');
                      setCurrentPage('reports');
                    }}
                    className="p-1.5 text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg cursor-pointer transition-colors"
                    title={language === 'sw' ? 'Tazama ripoti ya ulinganisho wa tawi hili' : 'Compare branch in Reports'}
                  >
                    <BarChart2 className="w-4 h-4" />
                  </button>
                  {isSuperAdmin && (
                    <button
                      onClick={() => handleOpenEdit(b)}
                      className="p-1.5 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg cursor-pointer"
                      title="Edit Branch"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                  )}
                  {isSuperAdmin && !b.isHeadquarters && (
                    <button
                      onClick={() => setDeleteConfirmId(b.id)}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 hover:text-red-800 rounded-xl font-bold text-xs border border-red-200 transition-all cursor-pointer shadow-2xs"
                      title={language === 'sw' ? 'Futa Tawi' : 'Delete Branch'}
                    >
                      <Trash2 className="w-3.5 h-3.5 text-red-600" />
                      <span>{language === 'sw' ? 'Futa Tawi' : 'Delete'}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Add / Edit Branch Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
          onClick={e => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-200 flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/50">
              <h3 className="font-bold text-slate-900 text-base">
                {editingBranch?.id
                  ? (language === 'sw' ? 'Hariri Taarifa za Tawi' : 'Edit Branch Details')
                  : (language === 'sw' ? 'Sajili Tawi Jipya la Biashara' : 'Register New Store Branch')}
              </h3>
              <button onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-600 p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    {language === 'sw' ? 'Jina la Tawi *' : 'Branch Title *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={e => setFormData({ ...formData, name: e.target.value })}
                    placeholder="e.g. Kariakoo Flagship (Dar es Salaam)"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-emerald-600 outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Branch Code *</label>
                  <input
                    type="text"
                    required
                    value={formData.code}
                    onChange={e => setFormData({ ...formData, code: e.target.value })}
                    placeholder="BR-DAR-01"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-emerald-600 outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">City / Region in Tanzania *</label>
                  <input
                    type="text"
                    required
                    value={formData.city}
                    onChange={e => setFormData({ ...formData, city: e.target.value })}
                    placeholder="Dar es Salaam, Arusha, Mwanza, Dodoma..."
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-emerald-600 outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Physical Street Address</label>
                  <input
                    type="text"
                    value={formData.address}
                    onChange={e => setFormData({ ...formData, address: e.target.value })}
                    placeholder="e.g. Msimbazi & Aggrey Street, Kariakoo"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-emerald-600 outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Store Telephone</label>
                  <input
                    type="text"
                    value={formData.phone}
                    onChange={e => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="+255 754 000 111"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-emerald-600 outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Branch Manager Name</label>
                  <input
                    type="text"
                    value={formData.managerName}
                    onChange={e => setFormData({ ...formData, managerName: e.target.value })}
                    placeholder="Rashid Khalfan"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-emerald-600 outline-none"
                  />
                </div>

                <div className="sm:col-span-2 flex items-center gap-2">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={formData.isHeadquarters}
                      onChange={e => setFormData({ ...formData, isHeadquarters: e.target.checked })}
                      className="rounded border-slate-300 text-emerald-600 w-4 h-4"
                    />
                    <span className="font-semibold text-slate-700">Set as Headquarters / Central Depot</span>
                  </label>
                </div>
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
                  className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold shadow-md shadow-emerald-700/20 cursor-pointer"
                >
                  {editingBranch?.id ? 'Save Changes' : 'Create Branch'}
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
            <h3 className="font-bold text-base text-slate-900">
              {language === 'sw' ? 'Futa Tawi la Biashara' : 'Delete Store Branch'}
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              {language === 'sw'
                ? 'Una uhakika unataka kufuta tawi hili? Bidhaa zote na wafanyakazi watahamishiwa Makao Makuu (HQ) bila kupoteza kumbukumbu yoyote.'
                : 'Are you sure you want to remove this branch? Any products, transactions, and staff assigned to it will be safely reassigned to the primary Headquarters.'}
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
                  deleteBranch(deleteConfirmId);
                  setDeleteConfirmId(null);
                }}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-xs font-bold text-white shadow-md cursor-pointer"
              >
                Delete Branch
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
