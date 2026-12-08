import React, { useState, useMemo } from 'react';
import { useErp } from '../../context/ErpContext';
import { Supplier } from '../../types/erp';
import { exportToCsv } from '../../utils/export';
import {
  Truck,
  Search,
  Plus,
  Download,
  Edit2,
  Trash2,
  X,
  Phone,
  Mail,
  MapPin,
  Building,
  Package,
  AlertCircle
} from 'lucide-react';

export const SuppliersPage: React.FC = () => {
  const { db, saveSupplier, deleteSupplier, formatDate } = useErp();

  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const [modalOpen, setModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Partial<Supplier> | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    company: '',
    contact: '',
    phone: '',
    email: '',
    address: '',
    taxInfo: '',
    status: 'Active' as 'Active' | 'Inactive',
    notes: ''
  });

  const filtered = useMemo(() => {
    return db.suppliers.filter(s => {
      if (search && !`${s.company} ${s.contact || ''} ${s.phone} ${s.email || ''} ${s.number}`.toLowerCase().includes(search.toLowerCase())) {
        return false;
      }
      return true;
    });
  }, [db.suppliers, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPageSafe = Math.min(page, totalPages);
  const pagedSuppliers = filtered.slice((currentPageSafe - 1) * pageSize, currentPageSafe * pageSize);

  const handleOpenAdd = () => {
    setEditingSupplier(null);
    setFormData({
      company: '',
      contact: '',
      phone: '',
      email: '',
      address: '',
      taxInfo: '',
      status: 'Active',
      notes: ''
    });
    setModalOpen(true);
  };

  const handleOpenEdit = (s: Supplier) => {
    setEditingSupplier(s);
    setFormData({
      company: s.company,
      contact: s.contact || '',
      phone: s.phone,
      email: s.email || '',
      address: s.address || '',
      taxInfo: s.taxInfo || '',
      status: s.status,
      notes: s.notes || ''
    });
    setModalOpen(true);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.company.trim() || !formData.phone.trim()) {
      alert('Company Name and Phone are required');
      return;
    }
    saveSupplier({
      ...(editingSupplier?.id ? { id: editingSupplier.id } : {}),
      ...formData
    });
    setModalOpen(false);
  };

  const handleExport = () => {
    const rows = filtered.map(s => ({
      Number: s.number,
      Company: s.company,
      Contact: s.contact || '',
      Phone: s.phone,
      Email: s.email || '',
      Address: s.address || '',
      TaxPin: s.taxInfo || '',
      Status: s.status,
      Created: s.createdAt
    }));
    exportToCsv('suppliers-export', rows);
  };

  return (
    <div className="space-y-4">
      {/* Top filter bar */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={e => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search suppliers by company, representative, email..."
            className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:border-indigo-600 focus:bg-white transition-all"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleExport}
            className="flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200/80 text-slate-700 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4 text-slate-500" />
            <span>Export CSV</span>
          </button>

          <button
            onClick={handleOpenAdd}
            className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white rounded-xl text-xs font-bold shadow-md shadow-indigo-600/20 transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Supplier</span>
          </button>
        </div>
      </div>

      {/* Mobile-First Supplier Cards (< md) */}
      <div className="md:hidden space-y-3.5">
        {pagedSuppliers.length === 0 ? (
          <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center text-slate-400">
            <Truck className="w-12 h-12 mx-auto mb-2 opacity-30 text-emerald-600" />
            <div className="text-base font-bold text-slate-700">No suppliers found</div>
            <div className="text-xs text-slate-400 mt-1">Register your wholesale partners and vendors</div>
            <button
              onClick={handleOpenAdd}
              className="mt-4 px-5 py-3 bg-[#005B3A] text-white text-sm font-black rounded-2xl hover:bg-[#00472D] transition-colors cursor-pointer inline-flex items-center gap-2 min-h-[48px]"
            >
              <Plus className="w-4 h-4" />
              <span>Add Supplier</span>
            </button>
          </div>
        ) : (
          pagedSuppliers.map(s => {
            const suppliedCount = db.products.filter(p => p.supplierId === s.id).length;

            return (
              <div
                key={s.id}
                className="bg-white rounded-3xl border-2 border-slate-200/90 p-4.5 shadow-sm space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="font-black text-slate-900 text-lg leading-tight truncate">
                      {s.company}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-slate-500 font-mono">
                      <span className="bg-slate-100 px-2 py-0.5 rounded-md font-bold">
                        {s.number}
                      </span>
                      {s.taxInfo && <span>· TIN: {s.taxInfo}</span>}
                    </div>
                  </div>

                  <span
                    className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-black flex-shrink-0 ${
                      s.status === 'Active'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {s.status}
                  </span>
                </div>

                {/* Contact and Catalog items */}
                <div className="grid grid-cols-2 gap-2 p-3 rounded-2xl bg-slate-50/80 border border-slate-100 text-xs">
                  <div>
                    <span className="text-[10px] font-black uppercase text-slate-400 block tracking-wider">
                      Contact
                    </span>
                    <div className="font-bold text-slate-800 truncate mt-0.5">
                      {s.contact || 'Direct Sales'}
                    </div>
                    <div className="text-slate-500 font-mono mt-0.5 truncate">
                      {s.phone}
                    </div>
                  </div>

                  <div className="text-right">
                    <span className="text-[10px] font-black uppercase text-slate-400 block tracking-wider">
                      Catalog Items
                    </span>
                    <div className="text-base font-black font-mono text-[#005B3A] mt-0.5">
                      {suppliedCount} items
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => handleOpenEdit(s)}
                    className="py-2.5 px-3 bg-[#E8F5EF] hover:bg-emerald-100 text-[#005B3A] rounded-xl font-black text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer min-h-[44px]"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDeleteConfirmId(s.id)}
                    className="py-2.5 px-3 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer min-h-[44px]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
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
                <th className="py-3 px-4">Supplier Code</th>
                <th className="py-3 px-4">Company Name</th>
                <th className="py-3 px-4 hidden md:table-cell">Contact Rep</th>
                <th className="py-3 px-4 hidden lg:table-cell">Email</th>
                <th className="py-3 px-4">Phone</th>
                <th className="py-3 px-4 hidden sm:table-cell">Catalog Items</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagedSuppliers.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    <Truck className="w-10 h-10 mx-auto mb-2 opacity-30 text-indigo-500" />
                    <div className="text-sm font-semibold text-slate-600">No suppliers found</div>
                    <div className="text-xs text-slate-400 mt-0.5">Register your wholesale partners and vendors</div>
                  </td>
                </tr>
              ) : (
                pagedSuppliers.map(s => {
                  const suppliedCount = db.products.filter(p => p.supplierId === s.id).length;
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-mono font-semibold text-slate-600">
                        {s.number}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{s.company}</div>
                        {s.taxInfo && (
                          <div className="text-[10px] text-slate-400 font-mono">{s.taxInfo}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 hidden md:table-cell text-slate-700">
                        {s.contact || '—'}
                      </td>
                      <td className="py-3 px-4 hidden lg:table-cell text-slate-500">
                        {s.email || '—'}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {s.phone}
                      </td>
                      <td className="py-3 px-4 hidden sm:table-cell">
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md text-[11px]">
                          <Package className="w-3 h-3 text-slate-400" />
                          {suppliedCount} items
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            s.status === 'Active'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {s.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => handleOpenEdit(s)}
                            className="p-1.5 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                            title="Edit Supplier"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => setDeleteConfirmId(s.id)}
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                            title="Delete Supplier"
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
            of <span className="font-semibold text-slate-800">{filtered.length}</span> suppliers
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

      {/* Modal Add/Edit */}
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
                {editingSupplier?.id ? 'Edit Supplier Record' : 'Register New Vendor / Supplier'}
              </h3>
              <button
                onClick={() => setModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Company / Entity Name *</label>
                  <input
                    type="text"
                    required
                    value={formData.company}
                    onChange={e => setFormData({ ...formData, company: e.target.value })}
                    placeholder="e.g. Coastal Imports Ltd"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-indigo-600 outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Contact Person</label>
                  <input
                    type="text"
                    value={formData.contact}
                    onChange={e => setFormData({ ...formData, contact: e.target.value })}
                    placeholder="James Njoroge"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-indigo-600 outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Telephone Phone *</label>
                  <input
                    type="text"
                    required
                    value={formData.phone}
                    onChange={e => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="+254 700 111 222"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-indigo-600 outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Email Address</label>
                  <input
                    type="email"
                    value={formData.email}
                    onChange={e => setFormData({ ...formData, email: e.target.value })}
                    placeholder="contact@supplier.com"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-indigo-600 outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Tax PIN / Registration</label>
                  <input
                    type="text"
                    value={formData.taxInfo}
                    onChange={e => setFormData({ ...formData, taxInfo: e.target.value })}
                    placeholder="PIN: P051234567X"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-indigo-600 outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Address / Depot Location</label>
                  <input
                    type="text"
                    value={formData.address}
                    onChange={e => setFormData({ ...formData, address: e.target.value })}
                    placeholder="Industrial Area, Enterprise Road"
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
                  <label className="block font-semibold text-slate-700 mb-1">Payment & Terms Notes</label>
                  <textarea
                    rows={2}
                    value={formData.notes}
                    onChange={e => setFormData({ ...formData, notes: e.target.value })}
                    placeholder="Net 30 terms, wholesale discounts, primary delivery schedule..."
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-indigo-600 outline-none"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 font-semibold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-md shadow-indigo-600/20"
                >
                  {editingSupplier?.id ? 'Save Changes' : 'Save Supplier'}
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
            <h3 className="font-bold text-base text-slate-900">Delete Supplier</h3>
            <p className="text-xs text-slate-500 mt-1">
              Are you sure you want to remove this vendor? Existing products linked to this supplier will retain their inventory records.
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
                  deleteSupplier(deleteConfirmId);
                  setDeleteConfirmId(null);
                }}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-xs font-bold text-white shadow-md shadow-red-600/20 cursor-pointer"
              >
                Delete Vendor
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
