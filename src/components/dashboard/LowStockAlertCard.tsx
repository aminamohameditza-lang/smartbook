import React, { useState, useMemo } from 'react';
import { useErp } from '../../context/ErpContext';
import { Product } from '../../types/erp';
import {
  AlertTriangle,
  AlertCircle,
  Package,
  Boxes,
  ArrowRight,
  TrendingDown,
  CheckCircle2,
  ShieldCheck,
  Plus,
  Edit3,
  Search,
  Filter,
  DollarSign,
  Building2,
  Layers,
  X,
  RefreshCw,
  Sliders
} from 'lucide-react';

type ThresholdFilterType = 'minStock' | 'outOfStock' | 'under5' | 'under10' | 'custom';

export const LowStockAlertCard: React.FC = () => {
  const {
    db,
    activeBranchId,
    adjustStock,
    saveProduct,
    formatCurrency,
    setCurrentPage,
    language,
    addToast,
    currentUser
  } = useErp();

  // Threshold filter options
  const [thresholdMode, setThresholdMode] = useState<ThresholdFilterType>('minStock');
  const [customThreshold, setCustomThreshold] = useState<number>(15);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'lowest' | 'deficit' | 'name'>('lowest');

  // Quick Restock Modal state
  const [restockProduct, setRestockProduct] = useState<Product | null>(null);
  const [restockQty, setRestockQty] = useState<number>(10);
  const [restockNotes, setRestockNotes] = useState<string>('');
  const [isRestocking, setIsRestocking] = useState<boolean>(false);

  // Edit Threshold Modal state
  const [thresholdProduct, setThresholdProduct] = useState<Product | null>(null);
  const [editThresholdValue, setEditThresholdValue] = useState<number>(5);

  // Products filtered by active branch
  const branchProducts = useMemo(() => {
    if (activeBranchId === 'all') return db.products;
    return db.products.filter(p => p.branchId === activeBranchId);
  }, [db.products, activeBranchId]);

  // Determine threshold for any given product based on mode
  const getProductThreshold = (p: Product): number => {
    if (thresholdMode === 'outOfStock') return 0;
    if (thresholdMode === 'under5') return 5;
    if (thresholdMode === 'under10') return 10;
    if (thresholdMode === 'custom') return customThreshold;
    return p.minStock ?? 5; // Default 'minStock'
  };

  // Filter low stock products
  const lowStockProducts = useMemo(() => {
    return branchProducts.filter(p => {
      const threshold = getProductThreshold(p);
      const isBelowThreshold = thresholdMode === 'outOfStock' 
        ? p.quantity === 0 
        : p.quantity <= threshold;

      if (!isBelowThreshold) return false;

      // Category filter
      if (selectedCategory !== 'all' && p.categoryId !== selectedCategory) {
        return false;
      }

      // Search filter
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const matchName = p.name.toLowerCase().includes(query);
        const matchCode = p.code.toLowerCase().includes(query);
        const matchSku = p.sku.toLowerCase().includes(query);
        if (!matchName && !matchCode && !matchSku) return false;
      }

      return true;
    });
  }, [branchProducts, thresholdMode, customThreshold, selectedCategory, searchQuery]);

  // Sorted items
  const sortedLowStockProducts = useMemo(() => {
    return [...lowStockProducts].sort((a, b) => {
      if (sortBy === 'lowest') {
        return a.quantity - b.quantity;
      }
      if (sortBy === 'deficit') {
        const deficitA = Math.max(0, getProductThreshold(a) - a.quantity);
        const deficitB = Math.max(0, getProductThreshold(b) - b.quantity);
        return deficitB - deficitA;
      }
      return a.name.localeCompare(b.name);
    });
  }, [lowStockProducts, sortBy, thresholdMode, customThreshold]);

  // Overall branch metrics for alerts
  const outOfStockCount = useMemo(() => {
    return branchProducts.filter(p => p.quantity === 0).length;
  }, [branchProducts]);

  const belowMinStockCount = useMemo(() => {
    return branchProducts.filter(p => p.quantity > 0 && p.quantity <= (p.minStock ?? 5)).length;
  }, [branchProducts]);

  const totalReplenishmentCost = useMemo(() => {
    return lowStockProducts.reduce((sum, p) => {
      const threshold = getProductThreshold(p);
      const deficit = Math.max(0, threshold - p.quantity);
      return sum + (deficit * (p.purchasePrice || 0));
    }, 0);
  }, [lowStockProducts, thresholdMode, customThreshold]);

  // Handle Quick Restock submission
  const handleQuickRestockSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockProduct || restockQty <= 0) return;

    setIsRestocking(true);
    try {
      adjustStock(
        restockProduct.id,
        'STOCK_IN',
        Number(restockQty),
        restockNotes.trim() || `Quick restock intake via Dashboard Low Stock Alert (${currentUser?.name || 'Staff'})`
      );
      addToast(
        language === 'sw'
          ? `Stoo imeongezwa: +${restockQty} ${restockProduct.unit} kwa ${restockProduct.name}`
          : `Stock replenished: +${restockQty} ${restockProduct.unit} added to ${restockProduct.name}`,
        'success'
      );
      setRestockProduct(null);
      setRestockQty(10);
      setRestockNotes('');
    } catch {
      addToast('Failed to adjust stock', 'error');
    } finally {
      setIsRestocking(false);
    }
  };

  // Handle Edit Threshold submission
  const handleEditThresholdSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!thresholdProduct || editThresholdValue < 0) return;

    try {
      saveProduct({
        id: thresholdProduct.id,
        minStock: Number(editThresholdValue)
      });
      addToast(
        language === 'sw'
          ? `Kiwango cha chini cha tahadhari kwa "${thresholdProduct.name}" kimewekwa kuwa ${editThresholdValue} ${thresholdProduct.unit}`
          : `Minimum threshold for "${thresholdProduct.name}" set to ${editThresholdValue} ${thresholdProduct.unit}`,
        'success'
      );
      setThresholdProduct(null);
    } catch {
      addToast('Failed to update minimum threshold', 'error');
    }
  };

  // If no products exist in the store catalog yet (new user workspace)
  if (branchProducts.length === 0) {
    return (
      <div className="bg-white rounded-3xl p-6 sm:p-7 border border-slate-200/80 shadow-xs relative overflow-hidden">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-800 flex items-center justify-center border border-emerald-100 flex-shrink-0">
              <Package className="w-6 h-6 text-emerald-700" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                  {language === 'sw' ? 'Tahadhari ya Bidhaa Zinazoisha' : 'Low Stock Alert'}
                </h3>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600">
                  {language === 'sw' ? 'Hakuna Bidhaa' : 'No Catalog Data'}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {language === 'sw'
                  ? 'Kadi hii inafuatilia na kuonyesha bidhaa zilizopungua chini ya kiwango cha usalama.'
                  : 'Automated monitoring of inventory items falling below user-defined threshold limits.'}
              </p>
            </div>
          </div>

          <button
            onClick={() => setCurrentPage('products')}
            className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer inline-flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>{language === 'sw' ? 'Weka Bidhaa ya Kwanza' : 'Add First Product'}</span>
          </button>
        </div>

        <div className="mt-5 py-8 bg-emerald-50/50 rounded-2xl border border-dashed border-emerald-200/80 text-center">
          <Boxes className="w-10 h-10 mx-auto text-emerald-600/40 mb-2" />
          <p className="text-xs sm:text-sm font-bold text-slate-700">
            {language === 'sw' ? 'Bado huna bidhaa zilizosajiliwa stoo' : 'No inventory records found in catalog'}
          </p>
          <p className="text-xs text-slate-400 mt-0.5 max-w-md mx-auto">
            {language === 'sw'
              ? 'Ukiongeza bidhaa na kuweka viwango vya chini vya stoo (Minimum Stock), mfumo utakuarifu hapa papo hapo bidhaa zikipungua.'
              : 'Add products to your catalog with reorder thresholds to receive automated alerts before running out of stock.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-3xl p-5 sm:p-7 border border-slate-200/80 shadow-xs relative overflow-hidden transition-all">
      {/* Decorative Top Accent Line based on alert status */}
      <div
        className={`absolute top-0 left-0 right-0 h-1 ${
          outOfStockCount > 0
            ? 'bg-gradient-to-r from-red-500 via-rose-500 to-amber-500'
            : belowMinStockCount > 0
            ? 'bg-gradient-to-r from-amber-500 via-orange-400 to-yellow-500'
            : 'bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600'
        }`}
      />

      {/* ======================================================== */}
      {/* 1. CARD HEADER & SUMMARY METRICS */}
      {/* ======================================================== */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-100">
        <div className="flex items-start sm:items-center gap-3.5">
          <div
            className={`w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0 shadow-xs ${
              outOfStockCount > 0
                ? 'bg-red-50 text-red-600 border border-red-200'
                : belowMinStockCount > 0
                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
            }`}
          >
            {outOfStockCount > 0 ? (
              <AlertCircle className="w-6 h-6 text-red-600 animate-pulse" />
            ) : belowMinStockCount > 0 ? (
              <AlertTriangle className="w-6 h-6 text-amber-600" />
            ) : (
              <ShieldCheck className="w-6 h-6 text-emerald-600" />
            )}
          </div>

          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                {language === 'sw' ? 'Tahadhari ya Bidhaa Zinazoisha (Low Stock Alert)' : 'Low Stock Alert'}
              </h2>

              {/* Status Badges */}
              {outOfStockCount > 0 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black bg-red-100 text-red-700 animate-pulse">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-600" />
                  {outOfStockCount} {language === 'sw' ? 'Zimekwisha (0)' : 'Out of Stock'}
                </span>
              )}

              {belowMinStockCount > 0 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-600" />
                  {belowMinStockCount} {language === 'sw' ? 'Chini ya Kiwango' : 'Below Min Stock'}
                </span>
              )}

              {outOfStockCount === 0 && belowMinStockCount === 0 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                  {language === 'sw' ? 'Stoo Yote ni Shwari' : 'All Stock Healthy'}
                </span>
              )}
            </div>

            <p className="text-xs text-slate-500 mt-0.5">
              {language === 'sw'
                ? `Uchambuzi wa stoo: Bidhaa zilizopo chini ya viwango vilivyowekwa.`
                : `Real-time monitoring: Highlights items needing urgent reorder.`}
            </p>
          </div>
        </div>

        {/* Header Right Actions */}
        <div className="flex flex-wrap items-center gap-2">
          {totalReplenishmentCost > 0 && (
            <div className="px-3 py-1.5 rounded-2xl bg-slate-50 border border-slate-200/80 text-left">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                {language === 'sw' ? 'Gharama ya Kujaza Stoo' : 'Est. Restock Budget'}
              </span>
              <span className="text-xs sm:text-sm font-mono font-bold text-slate-900">
                {formatCurrency(totalReplenishmentCost)}
              </span>
            </div>
          )}

          <button
            onClick={() => setCurrentPage('inventory')}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold transition-colors cursor-pointer"
          >
            <span>{language === 'sw' ? 'Fungua Stoo / Inventory' : 'Manage Inventory'}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* ======================================================== */}
      {/* 2. THRESHOLD CONTROLS & FILTER TOOLBAR */}
      {/* ======================================================== */}
      <div className="mt-4 pt-1 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
        {/* Threshold Mode Selector Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-thin">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mr-1 flex items-center gap-1">
            <Sliders className="w-3 h-3" />
            <span>Threshold:</span>
          </span>

          <button
            onClick={() => setThresholdMode('minStock')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
              thresholdMode === 'minStock'
                ? 'bg-emerald-700 text-white shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
            }`}
          >
            {language === 'sw' ? 'Kiwango cha Bidhaa (minStock)' : 'Defined Min Level (minStock)'}
          </button>

          <button
            onClick={() => setThresholdMode('outOfStock')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
              thresholdMode === 'outOfStock'
                ? 'bg-red-600 text-white shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
            }`}
          >
            {language === 'sw' ? 'Zimekwisha Kabisa (0)' : 'Out of Stock (0)'}
          </button>

          <button
            onClick={() => setThresholdMode('under5')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
              thresholdMode === 'under5'
                ? 'bg-emerald-700 text-white shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
            }`}
          >
            ≤ 5 {language === 'sw' ? 'vipande' : 'units'}
          </button>

          <button
            onClick={() => setThresholdMode('under10')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
              thresholdMode === 'under10'
                ? 'bg-emerald-700 text-white shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
            }`}
          >
            ≤ 10 {language === 'sw' ? 'vipande' : 'units'}
          </button>

          <button
            onClick={() => setThresholdMode('custom')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
              thresholdMode === 'custom'
                ? 'bg-emerald-700 text-white shadow-xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
            }`}
          >
            <span>Custom</span>
            {thresholdMode === 'custom' && (
              <span className="font-mono bg-white/20 px-1 rounded text-[10px]">
                ≤{customThreshold}
              </span>
            )}
          </button>
        </div>

        {/* Custom Threshold Input if custom mode selected */}
        {thresholdMode === 'custom' && (
          <div className="flex items-center gap-2 bg-emerald-50/70 border border-emerald-200 px-3 py-1 rounded-xl">
            <span className="text-[11px] font-bold text-emerald-900">
              {language === 'sw' ? 'Weka idadi ya kizingiti:' : 'Custom threshold level:'}
            </span>
            <input
              type="number"
              min="1"
              max="9999"
              value={customThreshold}
              onChange={e => setCustomThreshold(Math.max(1, Number(e.target.value) || 1))}
              className="w-16 px-2 py-0.5 bg-white border border-emerald-300 rounded text-xs font-mono font-bold text-center focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
            <span className="text-[11px] text-emerald-800">units</span>
          </div>
        )}
      </div>

      {/* Secondary Search & Sorting Filter Row */}
      <div className="mt-3 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder={
              language === 'sw'
                ? 'Tafuta bidhaa yenye tahadhari kwa jina au SKU...'
                : 'Filter alert items by product name, SKU or code...'
            }
            className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-emerald-600 focus:bg-white transition-all"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {/* Category Dropdown */}
          <select
            value={selectedCategory}
            onChange={e => setSelectedCategory(e.target.value)}
            className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:border-emerald-600"
          >
            <option value="all">
              {language === 'sw' ? 'Makundi Yote' : 'All Categories'}
            </option>
            {db.categories.map(cat => (
              <option key={cat.id} value={cat.id}>
                {language === 'sw' && cat.nameSw ? cat.nameSw : cat.name}
              </option>
            ))}
          </select>

          {/* Sort By Dropdown */}
          <select
            value={sortBy}
            onChange={e => setSortBy(e.target.value as any)}
            className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:border-emerald-600"
          >
            <option value="lowest">
              {language === 'sw' ? 'Idadi Ndogo Zaidi Kwanza' : 'Lowest Stock First'}
            </option>
            <option value="deficit">
              {language === 'sw' ? 'Pengo Kubwa la Stoo' : 'Highest Deficit First'}
            </option>
            <option value="name">
              {language === 'sw' ? 'Herufi (A-Z)' : 'Product Name (A-Z)'}
            </option>
          </select>
        </div>
      </div>

      {/* ======================================================== */}
      {/* 3. ALERT ITEMS LIST / TABLE */}
      {/* ======================================================== */}
      <div className="mt-4">
        {sortedLowStockProducts.length === 0 ? (
          /* Healthy / No Matching Low Stock Items State */
          <div className="py-10 px-4 bg-[#F4FAF7] rounded-2xl border border-emerald-200/80 text-center flex flex-col items-center justify-center">
            <div className="w-12 h-12 rounded-2xl bg-emerald-100/70 text-emerald-800 flex items-center justify-center mb-2.5">
              <ShieldCheck className="w-6 h-6 text-emerald-700" />
            </div>
            <h4 className="text-sm sm:text-base font-bold text-slate-800">
              {language === 'sw'
                ? 'Hakuna bidhaa zilizo chini ya kizingiti hiki!'
                : 'No products currently below this threshold'}
            </h4>
            <p className="text-xs text-slate-500 mt-0.5 max-w-md">
              {language === 'sw'
                ? `Bidhaa zote ${branchProducts.length} zilizosajiliwa ziko katika kiwango salama cha stoo kulingana na kigezo cha "${thresholdMode}".`
                : `All ${branchProducts.length} active inventory items are adequately stocked above the current filter criteria.`}
            </p>
            <button
              onClick={() => setCurrentPage('inventory')}
              className="mt-3.5 px-3.5 py-1.5 bg-emerald-700 text-white text-xs font-bold rounded-xl hover:bg-emerald-800 transition-colors cursor-pointer inline-flex items-center gap-1.5 shadow-2xs"
            >
              <span>{language === 'sw' ? 'Kagua Orodha ya Stoo' : 'Inspect Stock Catalog'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div>
            {/* Mobile-First Stacked Cards (Visible on mobile/tablet < md) */}
            <div className="md:hidden space-y-3">
              {sortedLowStockProducts.slice(0, 8).map(prod => {
                const threshold = getProductThreshold(prod);
                const isOut = prod.quantity === 0;
                const deficit = Math.max(0, threshold - prod.quantity);
                const restockCost = deficit * (prod.purchasePrice || 0);
                const category = db.categories.find(c => c.id === prod.categoryId);

                return (
                  <div
                    key={prod.id}
                    className={`p-4 rounded-2xl border transition-all ${
                      isOut
                        ? 'bg-red-50/60 border-red-200'
                        : 'bg-amber-50/50 border-amber-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${
                              isOut ? 'bg-red-600 animate-ping' : 'bg-amber-500'
                            }`}
                          />
                          <h4 className="font-extrabold text-slate-900 text-base leading-snug break-words">
                            {prod.name}
                          </h4>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs text-slate-500 font-mono">
                          <span className="bg-white/80 px-2 py-0.5 rounded-md border border-slate-200 font-bold">
                            SKU: {prod.sku}
                          </span>
                          {category && (
                            <span className="bg-slate-100 text-slate-700 px-2 py-0.5 rounded-md font-sans font-semibold">
                              {language === 'sw' && category.nameSw ? category.nameSw : category.name}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Prominent Stock Badge */}
                      <div className="text-right flex-shrink-0">
                        <div
                          className={`inline-block px-3 py-1 rounded-xl font-black text-sm font-mono ${
                            isOut
                              ? 'bg-red-600 text-white shadow-xs'
                              : 'bg-amber-500 text-white shadow-xs'
                          }`}
                        >
                          {prod.quantity} {prod.unit}
                        </div>
                        <div className="text-[11px] font-bold text-slate-500 mt-1">
                          Min: {threshold} {prod.unit}
                        </div>
                      </div>
                    </div>

                    {/* Progress Bar & Deficit */}
                    <div className="mt-3 pt-2.5 border-t border-slate-200/60 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span className="text-slate-500 font-semibold">Deficit:</span>
                        <span className="font-black text-red-700 font-mono">
                          -{deficit} {prod.unit}
                        </span>
                      </div>
                      {restockCost > 0 && (
                        <div className="text-slate-600 font-semibold font-mono text-xs">
                          Est: <span className="font-bold text-slate-900">{formatCurrency(restockCost)}</span>
                        </div>
                      )}
                    </div>

                    {/* Action Buttons with 48px touch targets */}
                    <div className="grid grid-cols-2 gap-2 mt-3 pt-2 border-t border-slate-200/60">
                      <button
                        type="button"
                        onClick={() => {
                          setThresholdProduct(prod);
                          setEditThresholdValue(prod.minStock ?? 5);
                        }}
                        className="w-full py-2.5 px-3 bg-white hover:bg-slate-100 text-slate-800 rounded-xl border border-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer min-h-[44px]"
                      >
                        <Edit3 className="w-3.5 h-3.5 text-slate-500" />
                        <span>Threshold</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setRestockProduct(prod);
                          setRestockQty(Math.max(10, deficit || 10));
                        }}
                        className="w-full py-2.5 px-3 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs min-h-[44px]"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{language === 'sw' ? 'Jaza Stoo' : 'Restock'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table (Hidden on mobile < md) */}
            <div className="hidden md:block overflow-x-auto scrollbar-thin rounded-2xl border border-slate-100">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 font-bold uppercase text-[10px] tracking-wider border-b border-slate-100">
                  <tr>
                    <th className="py-2.5 px-3.5">Product & SKU</th>
                    <th className="py-2.5 px-3 hidden sm:table-cell">Category</th>
                    <th className="py-2.5 px-3 text-right">In Stock</th>
                    <th className="py-2.5 px-3">Threshold Level</th>
                    <th className="py-2.5 px-3 text-right hidden md:table-cell">Deficit</th>
                    <th className="py-2.5 px-3 text-right hidden lg:table-cell">Restock Cost</th>
                    <th className="py-2.5 px-3 text-right">Quick Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sortedLowStockProducts.slice(0, 8).map(prod => {
                    const threshold = getProductThreshold(prod);
                    const isOut = prod.quantity === 0;
                    const deficit = Math.max(0, threshold - prod.quantity);
                    const restockCost = deficit * (prod.purchasePrice || 0);
                    const category = db.categories.find(c => c.id === prod.categoryId);
                    const branch = db.branches.find(b => b.id === prod.branchId);

                    // Progress bar calculation
                    const percentage = threshold > 0 ? Math.min(100, Math.round((prod.quantity / threshold) * 100)) : 0;

                    return (
                      <tr key={prod.id} className="hover:bg-slate-50/80 transition-colors group">
                        {/* Product Name & SKU */}
                        <td className="py-3 px-3.5">
                          <div className="flex items-center gap-2">
                            {isOut ? (
                              <span className="w-2 h-2 rounded-full bg-red-600 flex-shrink-0 animate-ping" />
                            ) : (
                              <span className="w-2 h-2 rounded-full bg-amber-500 flex-shrink-0" />
                            )}
                            <div>
                              <div className="font-bold text-slate-900 group-hover:text-emerald-800 transition-colors">
                                {prod.name}
                              </div>
                              <div className="text-[10px] text-slate-400 font-mono flex items-center gap-1 mt-0.5">
                                <span>{prod.code}</span>
                                <span>·</span>
                                <span>SKU: {prod.sku}</span>
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Category */}
                        <td className="py-3 px-3 hidden sm:table-cell text-slate-600">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-[11px] font-medium text-slate-700">
                            {category ? (language === 'sw' && category.nameSw ? category.nameSw : category.name) : 'General'}
                          </span>
                        </td>

                        {/* Current Stock */}
                        <td className="py-3 px-3 text-right">
                          <div className="inline-flex items-center gap-1 font-mono">
                            <span
                              className={`font-black text-sm px-2 py-0.5 rounded-lg ${
                                isOut
                                  ? 'bg-red-100 text-red-700 border border-red-200'
                                  : 'bg-amber-100 text-amber-800 border border-amber-200'
                              }`}
                            >
                              {prod.quantity} {prod.unit}
                            </span>
                          </div>
                        </td>

                        {/* Threshold & Visual Bar */}
                        <td className="py-3 px-3">
                          <div className="space-y-1 min-w-[120px]">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-slate-400">
                                Min: <strong className="text-slate-700 font-mono">{threshold} {prod.unit}</strong>
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setThresholdProduct(prod);
                                  setEditThresholdValue(prod.minStock ?? 5);
                                }}
                                className="text-[10px] text-emerald-700 hover:text-emerald-900 font-semibold hover:underline cursor-pointer"
                                title="Edit product minimum stock threshold"
                              >
                                Edit
                              </button>
                            </div>
                            {/* Mini Progress Bar */}
                            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${
                                  isOut ? 'bg-red-600' : 'bg-amber-500'
                                }`}
                                style={{ width: `${Math.max(5, percentage)}%` }}
                              />
                            </div>
                          </div>
                        </td>

                        {/* Deficit Count */}
                        <td className="py-3 px-3 text-right font-mono font-bold hidden md:table-cell">
                          {deficit > 0 ? (
                            <span className="text-red-600">
                              -{deficit} {prod.unit}
                            </span>
                          ) : (
                            <span className="text-slate-400">0</span>
                          )}
                        </td>

                        {/* Restock Cost */}
                        <td className="py-3 px-3 text-right font-mono text-slate-700 hidden lg:table-cell">
                          {restockCost > 0 ? formatCurrency(restockCost) : '—'}
                        </td>

                        {/* Actions */}
                        <td className="py-3 px-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {/* Quick Restock button */}
                            <button
                              type="button"
                              onClick={() => {
                                setRestockProduct(prod);
                                setRestockQty(Math.max(10, deficit || 10));
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-bold transition-all shadow-2xs cursor-pointer"
                              title={`Restock ${prod.name}`}
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>{language === 'sw' ? 'Jaza Stoo' : 'Restock'}</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Footer info bar showing total alert items count */}
        {sortedLowStockProducts.length > 8 && (
          <div className="mt-3 flex items-center justify-between text-xs text-slate-500 px-1">
            <span>
              {language === 'sw'
                ? `Inaonyesha bidhaa 8 kati ya ${sortedLowStockProducts.length} zenye tahadhari`
                : `Showing top 8 of ${sortedLowStockProducts.length} alert products`}
            </span>
            <button
              onClick={() => setCurrentPage('inventory')}
              className="font-bold text-emerald-700 hover:underline cursor-pointer flex items-center gap-1"
            >
              <span>{language === 'sw' ? 'Tazama zote kwenye Stoo' : 'View all in Inventory'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* ======================================================== */}
      {/* 4. MODAL: QUICK RESTOCK INTAKE */}
      {/* ======================================================== */}
      {restockProduct && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 relative">
            <button
              onClick={() => setRestockProduct(null)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 cursor-pointer p-1 rounded-full hover:bg-slate-100"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center">
                <Boxes className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-black text-slate-900 text-base leading-tight">
                  {language === 'sw' ? 'Kujaza Stoo ya Haraka' : 'Quick Stock Replenishment'}
                </h3>
                <p className="text-xs text-slate-400 font-mono mt-0.5">
                  {restockProduct.name} ({restockProduct.code})
                </p>
              </div>
            </div>

            <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 mb-4 grid grid-cols-2 gap-2 text-xs">
              <div>
                <span className="text-slate-400 block">{language === 'sw' ? 'Kiasi Kilichopo:' : 'Current Stock:'}</span>
                <span className="font-mono font-bold text-slate-800 text-sm">
                  {restockProduct.quantity} {restockProduct.unit}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">{language === 'sw' ? 'Kiwango cha Tahadhari:' : 'Min Threshold:'}</span>
                <span className="font-mono font-bold text-emerald-800 text-sm">
                  {restockProduct.minStock ?? 5} {restockProduct.unit}
                </span>
              </div>
            </div>

            <form onSubmit={handleQuickRestockSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  {language === 'sw' ? 'Idadi ya Kuongeza (Stock Intake) *' : 'Quantity to Add (Stock In) *'}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="1"
                    required
                    value={restockQty}
                    onChange={e => setRestockQty(Math.max(1, Number(e.target.value) || 1))}
                    className="flex-1 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono font-bold focus:outline-none focus:border-emerald-600 focus:bg-white"
                  />
                  <span className="text-xs font-bold text-slate-500 font-mono">
                    {restockProduct.unit}
                  </span>
                </div>

                {/* Quick Addition Presets */}
                <div className="flex items-center gap-1.5 mt-2">
                  {[5, 10, 25, 50, 100].map(qty => (
                    <button
                      key={qty}
                      type="button"
                      onClick={() => setRestockQty(qty)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-mono font-semibold transition-colors cursor-pointer ${
                        restockQty === qty
                          ? 'bg-emerald-700 text-white'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                      }`}
                    >
                      +{qty}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  {language === 'sw' ? 'Maelezo / Memo (Hiari)' : 'Intake Notes / Reason (Optional)'}
                </label>
                <input
                  type="text"
                  value={restockNotes}
                  onChange={e => setRestockNotes(e.target.value)}
                  placeholder="e.g. Received new shipment from supplier"
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-emerald-600 focus:bg-white"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRestockProduct(null)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  {language === 'sw' ? 'Ghairi' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={isRestocking}
                  className="px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-md cursor-pointer flex items-center gap-1.5 disabled:opacity-60"
                >
                  {isRestocking ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Plus className="w-3.5 h-3.5" />
                  )}
                  <span>{language === 'sw' ? 'Ongeza Kwenye Stoo' : 'Confirm Stock Intake'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* 5. MODAL: EDIT PRODUCT THRESHOLD */}
      {/* ======================================================== */}
      {thresholdProduct && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-slate-100 relative">
            <button
              onClick={() => setThresholdProduct(null)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 cursor-pointer p-1 rounded-full hover:bg-slate-100"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center">
                <Edit3 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-black text-slate-900 text-base leading-tight">
                  {language === 'sw' ? 'Weka Kiwango cha Tahadhari' : 'Configure Alert Threshold'}
                </h3>
                <p className="text-xs text-slate-400 font-mono mt-0.5">
                  {thresholdProduct.name}
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-500 mb-4">
              {language === 'sw'
                ? 'Bidhaa ikishuka chini au kufikia kiwango hiki, itaonyeshwa kwenye kadi ya tahadhari (Low Stock Alert).'
                : 'Whenever current inventory drops to or below this minimum quantity, an automated alert will be triggered.'}
            </p>

            <form onSubmit={handleEditThresholdSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  {language === 'sw' ? 'Kiwango cha Chini (Minimum Stock) *' : 'Minimum Stock Level (minStock) *'}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    required
                    value={editThresholdValue}
                    onChange={e => setEditThresholdValue(Math.max(0, Number(e.target.value) || 0))}
                    className="flex-1 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono font-bold focus:outline-none focus:border-emerald-600 focus:bg-white text-center"
                  />
                  <span className="text-xs font-bold text-slate-500 font-mono">
                    {thresholdProduct.unit}
                  </span>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setThresholdProduct(null)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  {language === 'sw' ? 'Ghairi' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-md cursor-pointer"
                >
                  {language === 'sw' ? 'Hifadhi Kiwango' : 'Save Threshold'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
