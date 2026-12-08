import React, { useState, useMemo, useRef, useCallback } from 'react';
import { useErp } from '../../context/ErpContext';
import { InventoryMovementType, Product } from '../../types/erp';
import { ProductQrModal } from '../common/ProductQrModal';
import { QuickScannerModal } from '../common/QuickScannerModal';
import { useBarcodeScanner, playScanSound } from '../../hooks/useBarcodeScanner';
import { exportInventoryReportToPdf } from '../../utils/pdfExport';
import {
  Warehouse,
  Search,
  SlidersHorizontal,
  Coins,
  AlertTriangle,
  XCircle,
  CheckCircle,
  Plus,
  ArrowRight,
  History,
  X,
  Boxes,
  BellRing,
  Edit3,
  ShieldAlert,
  QrCode,
  Camera,
  Barcode,
  Zap,
  FileText
} from 'lucide-react';

export const InventoryPage: React.FC = () => {
  const { db, saveProduct, adjustStock, formatCurrency, formatDateTime, activeBranchId, currentUser, language, addToast, setCurrentPage } = useErp();

  const [search, setSearch] = useState('');
  const [stockFilter, setStockFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [thresholdModalOpen, setThresholdModalOpen] = useState(false);
  const [selectedProductForThreshold, setSelectedProductForThreshold] = useState<Product | null>(null);
  const [newMinStockThreshold, setNewMinStockThreshold] = useState<number>(10);
  const [selectedProductForQr, setSelectedProductForQr] = useState<Product | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);

  const inventoryInputRef = useRef<HTMLInputElement>(null);

  const handleBarcodeScanned = useCallback((scannedCode: string) => {
    const raw = scannedCode.trim();
    if (!raw) return;

    const match = db.products.find(
      p =>
        p.code.toLowerCase() === raw.toLowerCase() ||
        p.sku.toLowerCase() === raw.toLowerCase() ||
        (p.barcode && p.barcode.toLowerCase() === raw.toLowerCase()) ||
        p.id === raw ||
        p.name.toLowerCase().includes(raw.toLowerCase())
    );

    setSearch(match ? match.code : raw);

    if (inventoryInputRef.current) {
      inventoryInputRef.current.value = match ? match.code : raw;
      inventoryInputRef.current.focus();
    }

    if (match) {
      playScanSound('success');
      addToast(
        language === 'sw'
          ? `Msimbo umepatikana: ${match.name} (${match.quantity} ${match.unit})`
          : `Scanner match: Filtered to ${match.name} (${match.quantity} ${match.unit} in stock)`,
        'success'
      );
    } else {
      playScanSound('error');
      addToast(
        language === 'sw'
          ? `Hakuna bidhaa ya stoo inayolingana na: "${raw}"`
          : `No inventory item found for barcode: "${raw}"`,
        'warning'
      );
    }
  }, [db.products, addToast, language]);

  const { isScanningActive, lastScannedBarcode } = useBarcodeScanner({
    onScan: handleBarcodeScanned,
    targetInputRef: inventoryInputRef,
    enabled: true,
    playSound: false
  });

  // Form for adjusting stock
  const [selectedProductId, setSelectedProductId] = useState('');
  const [movementType, setMovementType] = useState<InventoryMovementType>('STOCK_IN');
  const [quantity, setQuantity] = useState<number>(10);
  const [notes, setNotes] = useState('');

  const filteredProducts = useMemo(() => {
    return db.products.filter(p => {
      if (
        search &&
        !`${p.name} ${p.code} ${p.sku} ${p.barcode || ''}`
          .toLowerCase()
          .includes(search.toLowerCase())
      ) {
        return false;
      }
      if (stockFilter === 'ok' && p.quantity <= p.minStock) return false;
      if (stockFilter === 'low' && (p.quantity > p.minStock || p.quantity === 0)) return false;
      if (stockFilter === 'out' && p.quantity > 0) return false;
      return true;
    });
  }, [db.products, search, stockFilter]);

  // Low stock items matching user-defined threshold
  const lowStockProducts = useMemo(() => {
    return db.products.filter(p => p.quantity <= p.minStock);
  }, [db.products]);

  // Total valuation at cost
  const totalValuation = useMemo(() => {
    return db.products.reduce((acc, p) => acc + p.quantity * p.purchasePrice, 0);
  }, [db.products]);

  const totalRetailValuation = useMemo(() => {
    return db.products.reduce((acc, p) => acc + p.quantity * p.sellingPrice, 0);
  }, [db.products]);

  const outOfStockCount = useMemo(() => {
    return db.products.filter(p => p.quantity === 0).length;
  }, [db.products]);

  const selectedProdObj = db.products.find(p => p.id === selectedProductId);

  const handleOpenAdjust = (prodId?: string) => {
    setSelectedProductId(prodId || (db.products[0]?.id || ''));
    setMovementType('STOCK_IN');
    setQuantity(10);
    setNotes('');
    setModalOpen(true);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProductId) return;
    adjustStock(selectedProductId, movementType, quantity, notes);
    setModalOpen(false);
  };

  const handleOpenThresholdModal = (product: Product) => {
    setSelectedProductForThreshold(product);
    setNewMinStockThreshold(product.minStock);
    setThresholdModalOpen(true);
  };

  const handleSaveThreshold = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProductForThreshold) return;
    saveProduct({
      ...selectedProductForThreshold,
      minStock: Number(newMinStockThreshold)
    });
    addToast(
      language === 'sw'
        ? `Kiwango cha tahadhari kimebadilishwa kuwa ${newMinStockThreshold}`
        : `Low-stock threshold updated to ${newMinStockThreshold} for ${selectedProductForThreshold.name}`,
      'success'
    );
    setThresholdModalOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* Low-Stock Notification System Alert Banner */}
      {lowStockProducts.length > 0 && (
        <div className="bg-gradient-to-r from-amber-500 via-amber-600 to-orange-600 rounded-3xl p-5 text-white shadow-lg flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border border-amber-400/40 animate-pulse">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/20 backdrop-blur-xs flex items-center justify-center flex-shrink-0 text-white shadow">
              <BellRing className="w-5 h-5 animate-bounce" />
            </div>
            <div>
              <div className="font-black text-sm uppercase tracking-wide flex items-center gap-2">
                <span>{language === 'sw' ? 'Tahadhari ya Bidhaa Zinazokaribia Kuisha' : 'Low-Stock Notification System Triggered'}</span>
                <span className="bg-white text-amber-900 px-2 py-0.5 rounded-full text-xs font-mono font-black">
                  {lowStockProducts.length} {language === 'sw' ? 'Bidhaa' : 'Items'}
                </span>
              </div>
              <p className="text-xs text-amber-100 mt-0.5">
                {language === 'sw'
                  ? 'Bidhaa zifuatazo ziko chini ya kiwango cha tahadhari kilichowekwa na zinahitaji kuagizwa upya (reorder).'
                  : 'The following inventory items have breached their user-defined minimum stock thresholds and require replenishment.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {lowStockProducts.slice(0, 3).map(p => (
              <span key={p.id} className="bg-black/20 backdrop-blur-xs px-2.5 py-1 rounded-xl text-xs font-mono font-bold flex items-center gap-1.5 border border-white/10">
                <span className="w-2 h-2 rounded-full bg-red-300"></span>
                {p.name} ({p.quantity} {p.unit})
              </span>
            ))}
            <button
              onClick={() => setStockFilter('low')}
              className="px-3.5 py-2 bg-white text-amber-950 font-black text-xs rounded-xl shadow hover:bg-amber-50 transition-all cursor-pointer"
            >
              {language === 'sw' ? 'Onyesha Zote' : 'View Low Stock'}
            </button>
          </div>
        </div>
      )}

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Total SKUs</span>
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Boxes className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl font-extrabold text-slate-900 mt-2">{db.products.length}</div>
          <div className="text-[11px] text-slate-400 mt-1">Active inventory lines</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Asset Valuation</span>
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Coins className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl font-extrabold text-emerald-700 mt-2 truncate font-mono">
            {formatCurrency(totalValuation)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Retail potential: {formatCurrency(totalRetailValuation)}
          </div>
        </div>

        <div
          onClick={() => setStockFilter('low')}
          className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs hover:shadow-md transition-shadow cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Low Stock Alerts</span>
            <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl font-extrabold text-amber-600 mt-2">{lowStockProducts.length}</div>
          <div className="text-[11px] text-slate-400 mt-1">Below user-defined threshold</div>
        </div>

        <div
          onClick={() => setStockFilter('out')}
          className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs hover:shadow-md transition-shadow cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Out of Stock</span>
            <div className="w-8 h-8 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <XCircle className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl font-extrabold text-rose-600 mt-2">{outOfStockCount}</div>
          <div className="text-[11px] text-slate-400 mt-1">Unavailable for purchase</div>
        </div>
      </div>

      {/* Filter and Adjust Stock */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Filter stock by product name, code or SKU..."
              className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:border-emerald-600 focus:bg-white transition-all"
            />
          </div>

          <select
            value={stockFilter}
            onChange={e => setStockFilter(e.target.value)}
            className="text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-700 focus:outline-none focus:border-emerald-600 font-bold"
          >
            <option value="">All Stock Levels</option>
            <option value="ok">Healthy (In Stock)</option>
            <option value="low">Low Stock Warning</option>
            <option value="out">Out of Stock (Zero)</option>
          </select>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold transition-colors cursor-pointer"
            title="Scan Product QR / Barcode to Adjust Stock"
          >
            <Camera className="w-4 h-4 text-emerald-700" />
            <span>Scan QR</span>
          </button>

          <button
            type="button"
            onClick={() => {
              try {
                const activeBranch = db.branches.find(b => b.id === activeBranchId);
                exportInventoryReportToPdf({
                  products: filteredProducts,
                  branchName: activeBranch ? activeBranch.name : 'All Consolidated Branches (HQ)',
                  userName: currentUser?.name || 'Administrator',
                  categoryFilter: stockFilter ? `Stock: ${stockFilter.toUpperCase()}` : 'All Stock Levels'
                });
                addToast(
                  language === 'sw'
                    ? 'Ripoti ya Uthamini wa Stoo (PDF) imepakuliwa!'
                    : 'Inventory Stock Valuation PDF report downloaded successfully!',
                  'success'
                );
              } catch (e) {
                console.error(e);
                addToast('Failed to export inventory PDF', 'error');
              }
            }}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-[#005B3A] hover:bg-[#004D2E] active:bg-[#003D24] text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer"
            title="Download formatted PDF stock valuation document"
          >
            <FileText className="w-4 h-4" />
            <span>{language === 'sw' ? 'Pakua PDF' : 'Export PDF'}</span>
          </button>

          <button
            onClick={() => handleOpenAdjust()}
            className="flex items-center gap-2 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 active:bg-emerald-900 text-white rounded-xl text-xs font-bold shadow-md shadow-emerald-700/20 transition-all cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>Adjust Stock Levels</span>
          </button>
        </div>
      </div>

      {/* Stock Levels Mobile Cards (< md) */}
      <div className="md:hidden space-y-3.5">
        {filteredProducts.length === 0 ? (
          <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center text-slate-400">
            <Boxes className="w-12 h-12 mx-auto mb-2 opacity-30 text-emerald-600" />
            <div className="text-base font-bold text-slate-700">
              {language === 'sw' ? 'Hakuna bidhaa stoo bado' : 'No inventory yet'}
            </div>
            <div className="text-xs text-slate-400 mt-1">
              {language === 'sw'
                ? 'Sajili bidhaa mpya kwenye orodha kuanza kufuatilia stoo'
                : 'Add products to your catalog to track stock movements and health levels'}
            </div>
            <button
              onClick={() => setCurrentPage('products')}
              className="mt-4 px-5 py-3 bg-[#005B3A] text-white text-sm font-black rounded-2xl hover:bg-[#00472D] transition-colors cursor-pointer inline-flex items-center gap-2 min-h-[48px]"
            >
              <Plus className="w-4 h-4" />
              <span>{language === 'sw' ? 'Weka Bidhaa' : 'Add Product'}</span>
            </button>
          </div>
        ) : (
          filteredProducts.map(p => {
            const isOut = p.quantity === 0;
            const isLow = p.quantity <= p.minStock && !isOut;
            const category = db.categories.find(c => c.id === p.categoryId);

            return (
              <div
                key={p.id}
                className={`bg-white rounded-3xl border-2 p-4.5 shadow-sm space-y-3.5 transition-all ${
                  isOut
                    ? 'border-red-200 bg-red-50/20'
                    : isLow
                    ? 'border-amber-200 bg-amber-50/20'
                    : 'border-slate-200/90'
                }`}
              >
                {/* Header: Name, SKU, Status */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${
                          isOut ? 'bg-red-600 animate-ping' : isLow ? 'bg-amber-500 animate-pulse' : 'bg-emerald-500'
                        }`}
                      />
                      <h4 className="font-black text-slate-900 text-lg leading-tight truncate">
                        {p.name}
                      </h4>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs text-slate-500 font-mono">
                      <span className="bg-slate-100 px-2 py-0.5 rounded-md font-bold">
                        SKU: {p.sku}
                      </span>
                      {category && (
                        <span className="bg-emerald-50 text-emerald-800 px-2 py-0.5 rounded-md font-sans font-bold">
                          {language === 'sw' && category.nameSw ? category.nameSw : category.name}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Status Badge */}
                  <span
                    className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-black flex-shrink-0 ${
                      isOut
                        ? 'bg-red-100 text-red-800 border border-red-200'
                        : isLow
                        ? 'bg-amber-100 text-amber-800 border border-amber-200'
                        : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                    }`}
                  >
                    {isOut ? 'Out of Stock' : isLow ? '⚠️ Low Stock' : 'Optimal'}
                  </span>
                </div>

                {/* Stock & Price Metric Banner */}
                <div className="grid grid-cols-2 gap-3 p-3 rounded-2xl bg-slate-50/90 border border-slate-100">
                  <div>
                    <span className="text-[11px] font-black uppercase text-slate-400 block tracking-wider">
                      Current Stock
                    </span>
                    <div
                      className={`text-2xl font-black font-mono mt-0.5 ${
                        isOut ? 'text-red-600' : isLow ? 'text-amber-600' : 'text-slate-900'
                      }`}
                    >
                      {p.quantity} <span className="text-sm text-slate-500 font-sans font-bold">{p.unit}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 font-semibold mt-0.5">
                      Min Alert: <span className="font-mono font-bold text-slate-700">{p.minStock} {p.unit}</span>
                    </div>
                  </div>

                  <div className="text-right">
                    <span className="text-[11px] font-black uppercase text-slate-400 block tracking-wider">
                      Selling Price
                    </span>
                    <div className="text-xl font-black font-mono text-[#005B3A] mt-0.5">
                      {formatCurrency(p.sellingPrice)}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                      Cost: {formatCurrency(p.purchasePrice)}
                    </div>
                  </div>
                </div>

                {/* Action Buttons (Min 48px Touch Targets) */}
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleOpenAdjust(p.id)}
                    className="py-3 px-3 bg-[#005B3A] hover:bg-[#00472D] text-white rounded-xl font-black text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs min-h-[48px]"
                  >
                    <span>Adjust</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenThresholdModal(p)}
                    className="py-3 px-3 bg-amber-50 hover:bg-amber-100 text-amber-900 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors cursor-pointer border border-amber-200 min-h-[48px]"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-amber-700" />
                    <span>Threshold</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedProductForQr(p)}
                    className="py-3 px-3 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors cursor-pointer min-h-[48px]"
                  >
                    <QrCode className="w-4 h-4 text-emerald-800" />
                    <span>QR Code</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Stock Levels Desktop Table (Hidden on mobile < md) */}
      <div className="hidden md:block bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50/50">
          <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
            <Warehouse className="w-4 h-4 text-emerald-700" />
            <span>Real-Time Stock Audit & Threshold Alerts</span>
          </h3>
          <span className="text-xs text-slate-400 font-medium">Showing {filteredProducts.length} items</span>
        </div>

        <div className="overflow-x-auto scrollbar-thin">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Item & Code</th>
                <th className="py-3 px-4 hidden sm:table-cell">Barcode / SKU</th>
                <th className="py-3 px-4 text-right">Available Qty</th>
                <th className="py-3 px-4 text-right">
                  <span className="flex items-center justify-end gap-1">
                    <span>Min Threshold</span>
                    <ShieldAlert className="w-3 h-3 text-amber-600" />
                  </span>
                </th>
                <th className="py-3 px-4 text-right hidden lg:table-cell">Unit Cost</th>
                <th className="py-3 px-4 text-right">Asset Value</th>
                <th className="py-3 px-4">Health Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    <Boxes className="w-10 h-10 mx-auto mb-2 opacity-30 text-emerald-600" />
                    <div className="text-sm font-semibold text-slate-600">
                      {language === 'sw' ? 'Hakuna bidhaa stoo bado' : 'No inventory yet'}
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      {language === 'sw'
                        ? 'Sajili bidhaa mpya kwenye orodha kuanza kufuatilia stoo'
                        : 'Add products to your catalog to track stock movements and health levels'}
                    </div>
                    <button
                      onClick={() => setCurrentPage('products')}
                      className="mt-3 px-4 py-2 bg-[#005B3A] text-white text-xs font-bold rounded-xl hover:bg-[#00472D] transition-colors cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{language === 'sw' ? 'Weka Bidhaa' : 'Add Product'}</span>
                    </button>
                  </td>
                </tr>
              ) : (
                filteredProducts.map(p => {
                const isOut = p.quantity === 0;
                const isLow = p.quantity <= p.minStock && !isOut;
                return (
                  <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900">{p.name}</div>
                      <div className="text-[10px] font-mono text-slate-400">{p.code}</div>
                    </td>
                    <td className="py-3 px-4 hidden sm:table-cell font-mono text-slate-600">
                      <div>{p.sku}</div>
                      {p.barcode && (
                        <div className="text-[10px] text-slate-400">BC: {p.barcode}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-sm">
                      <span className={isOut ? 'text-red-600' : isLow ? 'text-amber-600 font-black animate-pulse' : 'text-slate-800'}>
                        {p.quantity} {p.unit}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-slate-600 font-bold">
                      <div className="flex items-center justify-end gap-1.5">
                        <span>{p.minStock} {p.unit}</span>
                        <button
                          onClick={() => handleOpenThresholdModal(p)}
                          className="p-1 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded transition-colors cursor-pointer"
                          title="Edit user-defined threshold"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right hidden lg:table-cell font-mono text-slate-500">
                      {formatCurrency(p.purchasePrice)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                      {formatCurrency(p.quantity * p.purchasePrice)}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                          isOut
                            ? 'bg-red-100 text-red-800'
                            : isLow
                            ? 'bg-amber-100 text-amber-800 shadow-2xs'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {isOut ? 'Out of Stock' : isLow ? '⚠️ Low Stock Alert' : 'Optimal'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => setSelectedProductForQr(p)}
                          className="p-1 text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 rounded transition-colors cursor-pointer"
                          title="Generate & View QR Code"
                        >
                          <QrCode className="w-3.5 h-3.5 text-emerald-700" />
                        </button>
                        <button
                          onClick={() => handleOpenThresholdModal(p)}
                          className="px-2.5 py-1 text-xs font-semibold bg-amber-50 hover:bg-amber-100 text-amber-800 rounded-lg transition-colors cursor-pointer"
                          title="Configure alert threshold"
                        >
                          Threshold
                        </button>
                        <button
                          onClick={() => handleOpenAdjust(p.id)}
                          className="px-2.5 py-1 text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-lg transition-colors cursor-pointer"
                        >
                          Adjust
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              }))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Adjust Stock Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
          onClick={e => { if (e.target === e.currentTarget) setModalOpen(false); }}
        >
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200">
            <div className="px-5 py-4 bg-emerald-950 text-white flex items-center justify-between">
              <h3 className="font-bold text-sm flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-emerald-300" />
                <span>Stock Level Adjustment & Restock</span>
              </h3>
              <button onClick={() => setModalOpen(false)} className="text-emerald-300 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Select Product / Item</label>
                <select
                  value={selectedProductId}
                  onChange={e => setSelectedProductId(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 focus:outline-none focus:border-emerald-600"
                >
                  {db.products.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.name} (Current: {p.quantity} {p.unit})
                    </option>
                  ))}
                </select>
              </div>

              {selectedProdObj && (
                <div className="bg-emerald-50/70 p-3 rounded-xl border border-emerald-100 flex items-center justify-between font-mono text-[11px]">
                  <div>SKU: <span className="font-bold text-slate-800">{selectedProdObj.sku}</span></div>
                  <div>Current Qty: <span className="font-bold text-emerald-800">{selectedProdObj.quantity} {selectedProdObj.unit}</span></div>
                  <div>Min Target: <span className="font-bold text-amber-700">{selectedProdObj.minStock} {selectedProdObj.unit}</span></div>
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">Movement Type</label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setMovementType('STOCK_IN')}
                    className={`py-2 px-3 rounded-xl font-bold text-xs border transition-all cursor-pointer ${
                      movementType === 'STOCK_IN'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    Stock In (+)
                  </button>
                  <button
                    type="button"
                    onClick={() => setMovementType('SALE_OUT')}
                    className={`py-2 px-3 rounded-xl font-bold text-xs border transition-all cursor-pointer ${
                      movementType === 'SALE_OUT'
                        ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    Stock Out (-)
                  </button>
                  <button
                    type="button"
                    onClick={() => setMovementType('ADJUSTMENT')}
                    className={`py-2 px-3 rounded-xl font-bold text-xs border transition-all cursor-pointer ${
                      movementType === 'ADJUSTMENT'
                        ? 'bg-amber-600 text-white border-amber-600 shadow-sm'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    Audit Set (=)
                  </button>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Quantity Units</label>
                <input
                  type="number"
                  min="1"
                  required
                  value={quantity}
                  onChange={e => setQuantity(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold text-sm focus:outline-none focus:border-emerald-600"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Reason / Notes / Supplier Delivery Ref</label>
                <input
                  type="text"
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  placeholder="e.g. Supplier delivery or physical count correction"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-medium focus:outline-none focus:border-emerald-600"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold shadow-sm cursor-pointer"
                >
                  Confirm Adjustment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* User-Defined Threshold Configuration Modal */}
      {thresholdModalOpen && selectedProductForThreshold && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
          onClick={e => { if (e.target === e.currentTarget) setThresholdModalOpen(false); }}
        >
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden border border-slate-200">
            <div className="px-5 py-4 bg-amber-600 text-white flex items-center justify-between">
              <h3 className="font-bold text-sm flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-200" />
                <span>Configure Low-Stock Threshold</span>
              </h3>
              <button onClick={() => setThresholdModalOpen(false)} className="text-amber-200 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveThreshold} className="p-5 space-y-4 text-xs">
              <div>
                <div className="font-bold text-slate-900 text-sm">{selectedProductForThreshold.name}</div>
                <div className="text-[11px] font-mono text-slate-400 mt-0.5">SKU: {selectedProductForThreshold.sku}</div>
              </div>

              <div className="bg-amber-50 p-3 rounded-xl border border-amber-200 text-amber-900 text-[11px] leading-relaxed">
                Set the minimum stock quantity. When available inventory falls at or below this value, an automated low-stock alert is triggered on the dashboard and inventory audit.
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Minimum Alert Threshold ({selectedProductForThreshold.unit})</label>
                <input
                  type="number"
                  min="0"
                  required
                  value={newMinStockThreshold}
                  onChange={e => setNewMinStockThreshold(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold text-sm focus:outline-none focus:border-amber-600"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setThresholdModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold shadow-sm cursor-pointer"
                >
                  Save Threshold
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Product QR Code Modal */}
      <ProductQrModal
        product={selectedProductForQr}
        isOpen={Boolean(selectedProductForQr)}
        onClose={() => setSelectedProductForQr(null)}
        onAdjustStock={(p) => {
          handleOpenAdjust(p.id);
        }}
      />

      {/* Quick Scanner Modal */}
      <QuickScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        mode="inventory"
        onProductScanned={(p) => {
          setSearch(p.sku);
          handleOpenAdjust(p.id);
        }}
      />
    </div>
  );
};
