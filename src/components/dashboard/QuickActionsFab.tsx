import React, { useState, useEffect, useRef } from 'react';
import { useErp } from '../../context/ErpContext';
import { QuickScannerModal } from '../common/QuickScannerModal';
import { Expense } from '../../types/erp';
import {
  Plus,
  X,
  ShoppingCart,
  PackagePlus,
  Receipt,
  QrCode,
  UserPlus,
  ArrowRight,
  Sparkles,
  Zap,
  CheckCircle2,
  DollarSign,
  BarChart3
} from 'lucide-react';

export const QuickActionsFab: React.FC = () => {
  const {
    db,
    setCurrentPage,
    saveProduct,
    saveExpense,
    saveCustomer,
    language,
    addToast,
    formatCurrency,
    activeBranchId
  } = useErp();

  const [isOpen, setIsOpen] = useState(false);
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [scannerModalOpen, setScannerModalOpen] = useState(false);

  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // Form states for in-place quick creation
  const [productForm, setProductForm] = useState({
    name: '',
    sku: '',
    categoryId: db.categories[0]?.id || '',
    branchId: activeBranchId === 'all' ? (db.branches[0]?.id || '') : activeBranchId,
    purchasePrice: 15000,
    sellingPrice: 25000,
    quantity: 10,
    minStock: 5,
    unit: 'pcs',
    description: ''
  });

  const [expenseForm, setExpenseForm] = useState({
    category: 'Supplies' as Expense['category'],
    amount: 25000,
    method: 'M-Pesa' as Expense['method'],
    description: '',
    payee: '',
    receiptNumber: '',
    branchId: activeBranchId === 'all' ? (db.branches[0]?.id || '') : activeBranchId,
    status: 'Approved' as Expense['status']
  });

  const [customerForm, setCustomerForm] = useState({
    name: '',
    phone: '',
    email: '',
    tinNumber: '',
    city: 'Dar es Salaam',
    address: ''
  });

  // Keyboard shortcut: Alt+Q to toggle quick actions, Escape to close
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
      if (e.altKey && (e.key === 'q' || e.key === 'Q')) {
        e.preventDefault();
        setIsOpen(prev => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Click outside listener
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        menuRef.current &&
        !menuRef.current.contains(e.target as Node) &&
        buttonRef.current &&
        !buttonRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const handleOpenSale = () => {
    setIsOpen(false);
    setCurrentPage('sales');
    addToast(
      language === 'sw' ? 'Umeelekezwa kwenye rejista ya mauzo (POS)' : 'Redirected to POS Register',
      'info'
    );
  };

  const handleOpenAddProduct = () => {
    setIsOpen(false);
    setProductForm({
      name: '',
      sku: `SKU-${Date.now().toString().slice(-5)}`,
      categoryId: db.categories[0]?.id || '',
      branchId: activeBranchId === 'all' ? (db.branches[0]?.id || '') : activeBranchId,
      purchasePrice: 15000,
      sellingPrice: 25000,
      quantity: 10,
      minStock: 5,
      unit: 'pcs',
      description: ''
    });
    setProductModalOpen(true);
  };

  const handleOpenAddExpense = () => {
    setIsOpen(false);
    setExpenseForm({
      category: 'Supplies',
      amount: 25000,
      method: 'M-Pesa',
      description: '',
      payee: '',
      receiptNumber: `EXP-${Date.now().toString().slice(-4)}`,
      branchId: activeBranchId === 'all' ? (db.branches[0]?.id || '') : activeBranchId,
      status: 'Approved'
    });
    setExpenseModalOpen(true);
  };

  const handleOpenAddCustomer = () => {
    setIsOpen(false);
    setCustomerForm({
      name: '',
      phone: '',
      email: '',
      tinNumber: '',
      city: 'Dar es Salaam',
      address: ''
    });
    setCustomerModalOpen(true);
  };

  const handleOpenScanner = () => {
    setIsOpen(false);
    setScannerModalOpen(true);
  };

  const handleOpenReports = () => {
    setIsOpen(false);
    setCurrentPage('reports');
  };

  const submitProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!productForm.name.trim()) {
      addToast(language === 'sw' ? 'Tafadhali ingiza jina la bidhaa' : 'Please enter product name', 'warning');
      return;
    }
    saveProduct({
      name: productForm.name.trim(),
      sku: productForm.sku.trim() || `SKU-${Date.now().toString().slice(-5)}`,
      categoryId: productForm.categoryId,
      branchId: productForm.branchId,
      purchasePrice: Number(productForm.purchasePrice) || 0,
      sellingPrice: Number(productForm.sellingPrice) || 0,
      quantity: Number(productForm.quantity) || 0,
      minStock: Number(productForm.minStock) || 5,
      unit: productForm.unit || 'pcs',
      description: productForm.description
    });
    setProductModalOpen(false);
  };

  const submitExpense = (e: React.FormEvent) => {
    e.preventDefault();
    if (!expenseForm.description.trim() || Number(expenseForm.amount) <= 0) {
      addToast(
        language === 'sw' ? 'Tafadhali ingiza maelezo na kiasi cha gharama' : 'Please enter expense description and amount',
        'warning'
      );
      return;
    }
    saveExpense({
      category: expenseForm.category,
      amount: Number(expenseForm.amount),
      method: expenseForm.method,
      description: expenseForm.description.trim(),
      payee: expenseForm.payee.trim(),
      receiptNumber: expenseForm.receiptNumber.trim(),
      branchId: expenseForm.branchId,
      status: expenseForm.status
    });
    setExpenseModalOpen(false);
  };

  const submitCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerForm.name.trim() || !customerForm.phone.trim()) {
      addToast(
        language === 'sw' ? 'Tafadhali weka jina na namba ya simu ya mteja' : 'Please enter customer name and phone',
        'warning'
      );
      return;
    }
    saveCustomer({
      name: customerForm.name.trim(),
      phone: customerForm.phone.trim(),
      email: customerForm.email.trim(),
      tinNumber: customerForm.tinNumber.trim(),
      city: customerForm.city.trim(),
      address: customerForm.address.trim()
    });
    setCustomerModalOpen(false);
  };

  return (
    <>
      {/* Floating Action Container - Fixed at bottom-right corner */}
      <div className="fixed bottom-6 right-6 z-40 select-none">
        {/* Backdrop for click outside / focus trapping when open */}
        {isOpen && (
          <div
            className="fixed inset-0 bg-slate-950/20 backdrop-blur-2xs -z-10 animate-fade-in transition-opacity"
            onClick={() => setIsOpen(false)}
            aria-hidden="true"
          />
        )}

        {/* Popover Speed-Dial Menu */}
        {isOpen && (
          <div
            ref={menuRef}
            className="absolute bottom-16 right-0 mb-2 w-80 sm:w-88 bg-white rounded-3xl shadow-2xl border border-slate-200/90 overflow-hidden transform origin-bottom-right transition-all animate-in fade-in zoom-in-95 duration-150"
            role="menu"
            aria-orientation="vertical"
          >
            {/* Menu Header */}
            <div className="px-5 py-3.5 bg-gradient-to-r from-emerald-950 to-emerald-800 text-white flex items-center justify-between border-b border-emerald-900">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-300">
                  <Zap className="w-4 h-4 text-emerald-300" />
                </div>
                <div>
                  <h3 className="text-xs font-black tracking-wide uppercase">
                    {language === 'sw' ? 'Vitendo vya Haraka' : 'Quick Actions'}
                  </h3>
                  <p className="text-[10px] text-emerald-200/80">
                    {language === 'sw' ? 'Njia za mkato kuboresha kasi' : 'Workflow speed shortcuts'}
                  </p>
                </div>
              </div>
              <span className="text-[10px] font-mono bg-emerald-900/80 text-emerald-300 px-2 py-0.5 rounded border border-emerald-800">
                Alt+Q
              </span>
            </div>

            {/* Action Items List */}
            <div className="p-2 space-y-1 bg-white">
              {/* 1. New Sale (POS) */}
              <button
                type="button"
                onClick={handleOpenSale}
                className="w-full flex items-center gap-3 p-2.5 rounded-2xl hover:bg-emerald-50/80 active:bg-emerald-100/70 text-left transition-all group cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center flex-shrink-0 group-hover:scale-105 group-hover:bg-emerald-700 group-hover:text-white transition-all shadow-2xs">
                  <ShoppingCart className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900 group-hover:text-emerald-700">
                      {language === 'sw' ? 'Mauzo Mapya (POS)' : 'New Sale (POS)'}
                    </span>
                    <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-100/80 px-1.5 py-0.5 rounded">
                      Fast
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 truncate">
                    {language === 'sw' ? 'Fungua POS kurekodi mauzo ya mteja' : 'Open register for checkout & receipt'}
                  </p>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-emerald-700 group-hover:translate-x-0.5 transition-all" />
              </button>

              {/* 2. Add Product */}
              <button
                type="button"
                onClick={handleOpenAddProduct}
                className="w-full flex items-center gap-3 p-2.5 rounded-2xl hover:bg-emerald-50/80 active:bg-emerald-100/70 text-left transition-all group cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-800 flex items-center justify-center flex-shrink-0 group-hover:scale-105 group-hover:bg-blue-600 group-hover:text-white transition-all shadow-2xs">
                  <PackagePlus className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900 group-hover:text-blue-700">
                      {language === 'sw' ? 'Ongeza Bidhaa' : 'Add Product'}
                    </span>
                    <span className="text-[10px] font-semibold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded">
                      Catalog
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 truncate">
                    {language === 'sw' ? 'Sajili SKU mpya na weka bei na stoo' : 'Quick register new SKU & inventory'}
                  </p>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-blue-600 group-hover:translate-x-0.5 transition-all" />
              </button>

              {/* 3. New Expense */}
              <button
                type="button"
                onClick={handleOpenAddExpense}
                className="w-full flex items-center gap-3 p-2.5 rounded-2xl hover:bg-emerald-50/80 active:bg-emerald-100/70 text-left transition-all group cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center flex-shrink-0 group-hover:scale-105 group-hover:bg-amber-600 group-hover:text-white transition-all shadow-2xs">
                  <Receipt className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900 group-hover:text-amber-700">
                      {language === 'sw' ? 'Gharama Mpya' : 'New Expense'}
                    </span>
                    <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded">
                      Finance
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 truncate">
                    {language === 'sw' ? 'Rekodi bili, mishahara, au ununuzi' : 'Record bills, rent, supplies, or fees'}
                  </p>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-amber-600 group-hover:translate-x-0.5 transition-all" />
              </button>

              {/* 4. Scan Barcode / QR */}
              <button
                type="button"
                onClick={handleOpenScanner}
                className="w-full flex items-center gap-3 p-2.5 rounded-2xl hover:bg-emerald-50/80 active:bg-emerald-100/70 text-left transition-all group cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-purple-100 text-purple-800 flex items-center justify-center flex-shrink-0 group-hover:scale-105 group-hover:bg-purple-600 group-hover:text-white transition-all shadow-2xs">
                  <QrCode className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900 group-hover:text-purple-700">
                      {language === 'sw' ? 'Skani Msimbo / QR' : 'Scan Barcode / QR'}
                    </span>
                    <span className="text-[10px] font-semibold text-purple-700 bg-purple-50 px-1.5 py-0.5 rounded">
                      Camera
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 truncate">
                    {language === 'sw' ? 'Tafuta bidhaa au risiti kwa kamera' : 'Instant product & invoice lookup'}
                  </p>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-purple-600 group-hover:translate-x-0.5 transition-all" />
              </button>

              {/* 5. New Customer */}
              <button
                type="button"
                onClick={handleOpenAddCustomer}
                className="w-full flex items-center gap-3 p-2.5 rounded-2xl hover:bg-emerald-50/80 active:bg-emerald-100/70 text-left transition-all group cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-teal-100 text-teal-800 flex items-center justify-center flex-shrink-0 group-hover:scale-105 group-hover:bg-teal-600 group-hover:text-white transition-all shadow-2xs">
                  <UserPlus className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900 group-hover:text-teal-700">
                      {language === 'sw' ? 'Mteja Mpya' : 'New Customer'}
                    </span>
                    <span className="text-[10px] font-semibold text-teal-700 bg-teal-50 px-1.5 py-0.5 rounded">
                      CRM
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 truncate">
                    {language === 'sw' ? 'Sajili mawasiliano na TIN ya mteja' : 'Quick save client details & TIN'}
                  </p>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-teal-600 group-hover:translate-x-0.5 transition-all" />
              </button>

              {/* 6. Reports & Analytics */}
              <button
                type="button"
                onClick={handleOpenReports}
                className="w-full flex items-center gap-3 p-2.5 rounded-2xl hover:bg-emerald-50/80 active:bg-emerald-100/70 text-left transition-all group cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-800 flex items-center justify-center flex-shrink-0 group-hover:scale-105 group-hover:bg-indigo-600 group-hover:text-white transition-all shadow-2xs">
                  <BarChart3 className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900 group-hover:text-indigo-700">
                      {language === 'sw' ? 'Ripoti na Takwimu' : 'Reports & Analytics'}
                    </span>
                    <span className="text-[10px] font-semibold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded">
                      5 Views
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 truncate">
                    {language === 'sw' ? 'Leo, Wiki, Mwezi, Mwaka na Muda Wote' : 'Today, Week, Month, Year, All Time'}
                  </p>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-indigo-600 group-hover:translate-x-0.5 transition-all" />
              </button>
            </div>

            {/* Footer with hint */}
            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-500">
              <span className="flex items-center gap-1 font-medium">
                <Sparkles className="w-3 h-3 text-emerald-600" />
                <span>milemarket · Smart Business</span>
              </span>
              <span>ESC to close</span>
            </div>
          </div>
        )}

        {/* Primary Trigger Button */}
        <button
          ref={buttonRef}
          type="button"
          onClick={() => setIsOpen(prev => !prev)}
          className={`group flex items-center gap-2.5 px-4 py-3 sm:px-5 sm:py-3.5 rounded-full font-bold text-xs sm:text-sm text-white shadow-xl transition-all duration-200 cursor-pointer ${
            isOpen
              ? 'bg-slate-900 shadow-slate-950/30 rotate-0'
              : 'bg-emerald-700 hover:bg-emerald-800 active:scale-95 shadow-emerald-950/30 hover:shadow-2xl ring-4 ring-emerald-500/20'
          }`}
          aria-haspopup="true"
          aria-expanded={isOpen}
          title="Quick Actions Menu (Alt+Q)"
        >
          <div
            className={`transition-transform duration-200 ${
              isOpen ? 'rotate-45' : 'rotate-0 group-hover:rotate-90'
            }`}
          >
            <Plus className="w-5 h-5 sm:w-5 sm:h-5 stroke-[2.5]" />
          </div>
          <span className="hidden sm:inline font-black tracking-tight">
            {isOpen
              ? language === 'sw' ? 'Funga' : 'Close'
              : language === 'sw' ? 'Vitendo vya Haraka' : 'Quick Actions'}
          </span>
          <span className="sm:hidden font-black">
            {isOpen ? 'Close' : 'Actions'}
          </span>
        </button>
      </div>

      {/* ================= IN-PLACE QUICK ADD PRODUCT MODAL ================= */}
      {productModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fade-in"
          onClick={e => {
            if (e.target === e.currentTarget) setProductModalOpen(false);
          }}
        >
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-200 flex flex-col my-auto max-h-[92vh]">
            <div className="px-6 py-4 bg-gradient-to-r from-emerald-950 to-emerald-800 text-white flex items-center justify-between border-b border-emerald-900">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-blue-500/30 border border-blue-400/40 flex items-center justify-center text-blue-200">
                  <PackagePlus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-sm sm:text-base">
                    {language === 'sw' ? 'Ongeza Bidhaa Haraka' : 'Quick Add Product'}
                  </h3>
                  <p className="text-xs text-emerald-200/80">
                    {language === 'sw' ? 'Sajili SKU mpya kwenye katalogi' : 'Create new SKU & initial stock in seconds'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setProductModalOpen(false)}
                className="p-1.5 text-emerald-300 hover:text-white rounded-xl hover:bg-emerald-900 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={submitProduct} className="p-6 space-y-4 overflow-y-auto text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Product Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={productForm.name}
                  onChange={e => setProductForm({ ...productForm, name: e.target.value })}
                  placeholder="e.g. Samsung 25W Fast Charger Type-C"
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl focus:border-emerald-600 focus:bg-white bg-slate-50 outline-none text-xs sm:text-sm font-medium"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">SKU / Barcode</label>
                  <input
                    type="text"
                    value={productForm.sku}
                    onChange={e => setProductForm({ ...productForm, sku: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono text-xs focus:border-emerald-600 outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Category</label>
                  <select
                    value={productForm.categoryId}
                    onChange={e => setProductForm({ ...productForm, categoryId: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-emerald-600 outline-none bg-white text-xs"
                  >
                    {db.categories.map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Selling Price (TZS) *</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={productForm.sellingPrice}
                    onChange={e => setProductForm({ ...productForm, sellingPrice: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono font-bold text-emerald-950 focus:border-emerald-600 outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Cost Price (TZS)</label>
                  <input
                    type="number"
                    min="0"
                    value={productForm.purchasePrice}
                    onChange={e => setProductForm({ ...productForm, purchasePrice: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono focus:border-emerald-600 outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Initial Stock</label>
                  <input
                    type="number"
                    min="0"
                    value={productForm.quantity}
                    onChange={e => setProductForm({ ...productForm, quantity: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono font-bold focus:border-emerald-600 outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Min Stock Alert</label>
                  <input
                    type="number"
                    min="1"
                    value={productForm.minStock}
                    onChange={e => setProductForm({ ...productForm, minStock: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono focus:border-emerald-600 outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Unit</label>
                  <select
                    value={productForm.unit}
                    onChange={e => setProductForm({ ...productForm, unit: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-emerald-600 outline-none bg-white"
                  >
                    <option value="pcs">pcs</option>
                    <option value="box">box</option>
                    <option value="kg">kg</option>
                    <option value="ltr">ltr</option>
                    <option value="pair">pair</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Branch Location</label>
                <select
                  value={productForm.branchId}
                  onChange={e => setProductForm({ ...productForm, branchId: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-emerald-600 outline-none bg-white text-xs"
                >
                  {db.branches.map(b => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setProductModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 font-bold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-[#005B3A] hover:bg-[#00472d] text-white font-bold shadow-md shadow-emerald-950/20 cursor-pointer flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Save Product</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= IN-PLACE QUICK ADD EXPENSE MODAL ================= */}
      {expenseModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fade-in"
          onClick={e => {
            if (e.target === e.currentTarget) setExpenseModalOpen(false);
          }}
        >
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-200 flex flex-col my-auto max-h-[92vh]">
            <div className="px-6 py-4 bg-gradient-to-r from-emerald-950 to-[#005B3A] text-white flex items-center justify-between border-b border-emerald-900">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-500/30 border border-amber-400/40 flex items-center justify-center text-amber-200">
                  <Receipt className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-sm sm:text-base">
                    {language === 'sw' ? 'Rekodi Gharama Haraka' : 'Quick Record Expense'}
                  </h3>
                  <p className="text-xs text-emerald-200/80">
                    {language === 'sw' ? 'Hurekodi malipo ya bili au uendeshaji mara moja' : 'Instantly log business expenditure'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setExpenseModalOpen(false)}
                className="p-1.5 text-emerald-300 hover:text-white rounded-xl hover:bg-emerald-900 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={submitExpense} className="p-6 space-y-4 overflow-y-auto text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Expense Description <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={expenseForm.description}
                  onChange={e => setExpenseForm({ ...expenseForm, description: e.target.value })}
                  placeholder="e.g. TANESCO token purchase / Store water bill"
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl focus:border-emerald-600 focus:bg-white bg-slate-50 outline-none text-xs sm:text-sm font-medium"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Amount (TZS) *</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={expenseForm.amount}
                    onChange={e => setExpenseForm({ ...expenseForm, amount: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono font-black text-emerald-950 text-sm focus:border-emerald-600 outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Category</label>
                  <select
                    value={expenseForm.category}
                    onChange={e => setExpenseForm({ ...expenseForm, category: e.target.value as Expense['category'] })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-emerald-600 outline-none bg-white text-xs font-medium"
                  >
                    <option value="Utilities">Utilities (Umeme/Maji)</option>
                    <option value="Rent">Rent (Kodi ya Pango)</option>
                    <option value="Salaries">Salaries (Mishahara)</option>
                    <option value="Supplies">Supplies (Vifaa vya Ofisi)</option>
                    <option value="Marketing">Marketing (Matangazo)</option>
                    <option value="Logistics">Logistics (Usafiri/Mizigo)</option>
                    <option value="Other">Other (Nyinginezo)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Payment Method</label>
                  <select
                    value={expenseForm.method}
                    onChange={e => setExpenseForm({ ...expenseForm, method: e.target.value as Expense['method'] })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-emerald-600 outline-none bg-white"
                  >
                    <option value="M-Pesa">Vodacom M-Pesa</option>
                    <option value="Cash">Cash (Pesa Taslimu)</option>
                    <option value="Bank">Bank Transfer (NMB/CRDB)</option>
                    <option value="Card">Credit/Debit Card</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Payee / Vendor</label>
                  <input
                    type="text"
                    value={expenseForm.payee}
                    onChange={e => setExpenseForm({ ...expenseForm, payee: e.target.value })}
                    placeholder="e.g. TANESCO / TTCL / Kariakoo Mart"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-emerald-600 outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Receipt / Voucher #</label>
                  <input
                    type="text"
                    value={expenseForm.receiptNumber}
                    onChange={e => setExpenseForm({ ...expenseForm, receiptNumber: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono focus:border-emerald-600 outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Branch</label>
                  <select
                    value={expenseForm.branchId}
                    onChange={e => setExpenseForm({ ...expenseForm, branchId: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-emerald-600 outline-none bg-white"
                  >
                    {db.branches.map(b => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setExpenseModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 font-bold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-[#005B3A] hover:bg-[#00472d] text-white font-bold shadow-md shadow-emerald-950/20 cursor-pointer flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Record Expense</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= IN-PLACE QUICK ADD CUSTOMER MODAL ================= */}
      {customerModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fade-in"
          onClick={e => {
            if (e.target === e.currentTarget) setCustomerModalOpen(false);
          }}
        >
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-200 flex flex-col my-auto max-h-[92vh]">
            <div className="px-6 py-4 bg-gradient-to-r from-emerald-950 to-[#005B3A] text-white flex items-center justify-between border-b border-emerald-900">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-teal-500/30 border border-teal-400/40 flex items-center justify-center text-teal-200">
                  <UserPlus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-sm sm:text-base">
                    {language === 'sw' ? 'Sajili Mteja Mpya' : 'Quick Register Customer'}
                  </h3>
                  <p className="text-xs text-emerald-200/80">
                    {language === 'sw' ? 'Weka taarifa za mteja na TIN yake' : 'Save customer contacts & tax identifier'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCustomerModalOpen(false)}
                className="p-1.5 text-emerald-300 hover:text-white rounded-xl hover:bg-emerald-900 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={submitCustomer} className="p-6 space-y-4 overflow-y-auto text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Customer Full Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={customerForm.name}
                  onChange={e => setCustomerForm({ ...customerForm, name: e.target.value })}
                  placeholder="e.g. Juma Said Bakari"
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl focus:border-emerald-600 focus:bg-white bg-slate-50 outline-none text-xs sm:text-sm font-medium"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Phone Number <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    value={customerForm.phone}
                    onChange={e => setCustomerForm({ ...customerForm, phone: e.target.value })}
                    placeholder="+255 7..."
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-emerald-600 outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Email Address</label>
                  <input
                    type="email"
                    value={customerForm.email}
                    onChange={e => setCustomerForm({ ...customerForm, email: e.target.value })}
                    placeholder="customer@email.com"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-emerald-600 outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Tax ID / TIN Number</label>
                  <input
                    type="text"
                    value={customerForm.tinNumber}
                    onChange={e => setCustomerForm({ ...customerForm, tinNumber: e.target.value })}
                    placeholder="123-456-789"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono focus:border-emerald-600 outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">City / Location</label>
                  <input
                    type="text"
                    value={customerForm.city}
                    onChange={e => setCustomerForm({ ...customerForm, city: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-emerald-600 outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Physical Address</label>
                <input
                  type="text"
                  value={customerForm.address}
                  onChange={e => setCustomerForm({ ...customerForm, address: e.target.value })}
                  placeholder="Kariakoo, Msimbazi Street"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-emerald-600 outline-none"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setCustomerModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 font-bold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-[#005B3A] hover:bg-[#00472d] text-white font-bold shadow-md shadow-emerald-950/20 cursor-pointer flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Save Customer</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= UNIVERSAL SCANNER MODAL ================= */}
      <QuickScannerModal
        isOpen={scannerModalOpen}
        onClose={() => setScannerModalOpen(false)}
        mode="general"
      />
    </>
  );
};
