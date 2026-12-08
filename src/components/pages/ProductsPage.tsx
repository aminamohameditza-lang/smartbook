import React, { useState, useMemo, useRef, useEffect } from 'react';
import QRCode from 'qrcode';
import { useErp } from '../../context/ErpContext';
import { Product, Category } from '../../types/erp';
import { exportToCsv } from '../../utils/export';
import { exportProductsToCsv, downloadProductCsvTemplate } from '../../utils/productCsv';
import { exportInventoryReportToPdf } from '../../utils/pdfExport';
import { ProductQrModal } from '../common/ProductQrModal';
import { ProductBarcodeModal } from '../common/ProductBarcodeModal';
import { BulkLabelPrintModal } from '../common/BulkLabelPrintModal';
import { QuickScannerModal } from '../common/QuickScannerModal';
import { ProductCsvImportModal } from '../common/ProductCsvImportModal';
import { generateUniqueEan13Barcode, isBarcodeUnique, isValidEan13 } from '../../utils/barcodeValidator';
import { userHasActionPermission } from '../../services/staffAuthService';
import { fetchPaginatedProducts } from '../../services/firestorePaginationService';
import {
  Package,
  Search,
  Plus,
  Download,
  Upload,
  FileSpreadsheet,
  ChevronDown,
  Eye,
  Edit2,
  Trash2,
  X,
  AlertTriangle,
  QrCode,
  Barcode,
  Layers,
  ArrowRight,
  TrendingUp,
  History,
  Building,
  CheckCircle,
  Tag,
  Camera,
  FileText,
  Printer
} from 'lucide-react';

export const ProductsPage: React.FC = () => {
  const { db, saveProduct, deleteProduct, saveCategory, deleteCategory, generateProductBarcode, formatCurrency, formatDate, formatDateTime, activeBranchId, currentUser, language, addToast } = useErp();

  const canCreateProduct = userHasActionPermission(currentUser, 'products', 'create');
  const canEditProduct = userHasActionPermission(currentUser, 'products', 'edit');
  const canDeleteProduct = userHasActionPermission(currentUser, 'products', 'delete');
  const canExportProduct = userHasActionPermission(currentUser, 'products', 'export');

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 8;
  const [activeView, setActiveView] = useState<'catalog' | 'generator'>('catalog');

  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Partial<Product> | null>(null);
  const [viewProduct, setViewProduct] = useState<Product | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [qrModalProduct, setQrModalProduct] = useState<Product | null>(null);
  const [barcodeModalProduct, setBarcodeModalProduct] = useState<Product | null>(null);
  const [bulkLabelsOpen, setBulkLabelsOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [csvImportModalOpen, setCsvImportModalOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  // Category Management Modal State
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Partial<Category> | null>(null);
  const [categoryForm, setCategoryForm] = useState({ name: '', description: '' });

  // QR Canvas Ref for View Modal
  const qrCanvasRef = useRef<HTMLCanvasElement>(null);

  const [formData, setFormData] = useState({
    name: '',
    sku: '',
    barcode: '',
    categoryId: '',
    supplierId: '',
    branchId: db.branches[0]?.id || '',
    purchasePrice: '' as number | '',
    sellingPrice: '' as number | '',
    quantity: 10,
    minStock: 5,
    unit: 'pcs',
    status: 'Active' as 'Active' | 'Inactive',
    description: '',
    imageUrl: ''
  });

  const [dbProducts, setDbProducts] = useState<Product[]>([]);
  const [lastProductDoc, setLastProductDoc] = useState<any>(null);

  useEffect(() => {
    let isMounted = true;
    fetchPaginatedProducts(currentUser?.businessId || 'biz-default', 8, null, categoryFilter || undefined, activeBranchId !== 'all' ? activeBranchId : undefined)
      .then(res => {
        if (isMounted) {
          setDbProducts(res.items.length > 0 ? res.items : db.products);
          setLastProductDoc(res.lastDoc);
        }
      })
      .catch(() => {
        if (isMounted) setDbProducts(db.products);
      });
    return () => { isMounted = false; };
  }, [currentUser?.businessId, categoryFilter, activeBranchId, db.products]);

  const filtered = useMemo(() => {
    const sourceProducts = dbProducts.length > 0 ? dbProducts : db.products;
    return sourceProducts.filter(p => {
      if (
        search &&
        !`${p.name} ${p.sku} ${p.code} ${p.barcode || ''} ${p.description || ''}`
          .toLowerCase()
          .includes(search.toLowerCase())
      ) {
        return false;
      }
      if (categoryFilter && p.categoryId !== categoryFilter) {
        return false;
      }
      return true;
    });
  }, [dbProducts, db.products, search, categoryFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPageSafe = Math.min(page, totalPages);
  const pagedProducts = filtered.slice((currentPageSafe - 1) * pageSize, currentPageSafe * pageSize);

  // Render QR Code in modal whenever viewProduct is open
  useEffect(() => {
    if (viewProduct && qrCanvasRef.current) {
      QRCode.toCanvas(
        qrCanvasRef.current,
        `NEXUS:${viewProduct.id}:${viewProduct.code}:${viewProduct.sku}`,
        {
          width: 140,
          margin: 1,
          color: {
            dark: '#0f172a',
            light: '#ffffff'
          }
        },
        err => {
          if (err) console.error('Error creating QR:', err);
        }
      );
    }
  }, [viewProduct]);

  const handleDownloadQr = (product: Product) => {
    const canvas = document.createElement('canvas');
    QRCode.toCanvas(
      canvas,
      `NEXUS:${product.id}:${product.code}:${product.sku}`,
      { width: 350, margin: 2 },
      err => {
        if (err) {
          addToast('Failed to generate QR download', 'error');
          return;
        }
        const url = canvas.toDataURL('image/png');
        const link = document.createElement('a');
        link.href = url;
        link.download = `QR-${product.code}-${product.sku}.png`;
        link.click();
        addToast(`Downloaded QR code for ${product.name}`, 'success');
      }
    );
  };

  const handleOpenAdd = () => {
    setEditingProduct(null);
    const defaultBranchId =
      activeBranchId !== 'all'
        ? activeBranchId
        : (currentUser?.branchId || db.branches[0]?.id || '');
    setFormData({
      name: '',
      sku: `SKU-${Math.floor(100 + Math.random() * 900)}`,
      barcode: generateUniqueEan13Barcode(db.products),
      categoryId: db.categories[0]?.id || '',
      supplierId: db.suppliers[0]?.id || '',
      branchId: defaultBranchId,
      purchasePrice: '',
      sellingPrice: '',
      quantity: 10,
      minStock: 5,
      unit: 'pcs',
      status: 'Active',
      description: '',
      imageUrl: ''
    });
    setFormModalOpen(true);
  };

  const handleOpenEdit = (p: Product) => {
    setEditingProduct(p);
    setFormData({
      name: p.name,
      sku: p.sku,
      barcode: p.barcode || '',
      categoryId: p.categoryId,
      supplierId: p.supplierId,
      branchId: p.branchId || db.branches[0]?.id || '',
      purchasePrice: p.purchasePrice,
      sellingPrice: p.sellingPrice,
      quantity: p.quantity,
      minStock: p.minStock,
      unit: p.unit,
      status: p.status,
      description: p.description || '',
      imageUrl: p.imageUrl || ''
    });
    setFormModalOpen(true);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingProduct?.id && !canEditProduct) {
      addToast(language === 'sw' ? 'Huna idhini ya kuhariri bidhaa' : 'Permission denied: Cannot edit product', 'error');
      return;
    }
    if (!editingProduct?.id && !canCreateProduct) {
      addToast(language === 'sw' ? 'Huna idhini ya kuongeza bidhaa' : 'Permission denied: Cannot create product', 'error');
      return;
    }
    if (!formData.name.trim() || !formData.sku.trim() || formData.sellingPrice === '' || Number(formData.sellingPrice) <= 0) {
      addToast('Product Name, SKU and valid Selling Retail Price are required', 'error');
      return;
    }
    const cleanBarcode = formData.barcode.trim();
    if (cleanBarcode && !isBarcodeUnique(cleanBarcode, db.products, editingProduct?.id)) {
      addToast(`Barcode "${cleanBarcode}" is already assigned to another product. Please enter or generate a unique barcode.`, 'error');
      return;
    }
    saveProduct({
      ...(editingProduct?.id ? { id: editingProduct.id } : {}),
      ...formData,
      barcode: cleanBarcode || undefined,
      purchasePrice: formData.purchasePrice === '' ? 0 : Number(formData.purchasePrice),
      sellingPrice: Number(formData.sellingPrice),
      quantity: Number(formData.quantity),
      minStock: Number(formData.minStock)
    });
    setFormModalOpen(false);
  };

  // Close export menu on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleExport = (exportAll = false) => {
    const itemsToExport = exportAll ? db.products : filtered;
    if (itemsToExport.length === 0) {
      addToast('No products available to export', 'warning');
      return;
    }

    exportProductsToCsv(
      itemsToExport,
      db.categories,
      db.suppliers,
      db.branches,
      exportAll ? 'all-products-inventory' : 'products-inventory'
    );

    addToast(
      language === 'sw'
        ? `Bidhaa ${itemsToExport.length} zimepakuliwa kwenye CSV`
        : `Exported ${itemsToExport.length} products to CSV`,
      'success'
    );
    setExportMenuOpen(false);
  };

  const handleDownloadTemplate = () => {
    downloadProductCsvTemplate(db.categories, db.suppliers, db.branches);
    addToast('Standard product CSV template downloaded', 'success');
    setExportMenuOpen(false);
  };

  const handleExportPdf = () => {
    try {
      const activeBranch = db.branches.find(b => b.id === activeBranchId);
      const catObj = db.categories.find(c => c.id === categoryFilter);
      exportInventoryReportToPdf({
        products: filtered,
        branchName: activeBranch ? activeBranch.name : 'All Branches (HQ)',
        userName: currentUser?.name || 'Administrator',
        categoryFilter: catObj ? catObj.name : 'All Categories'
      });
      addToast(
        language === 'sw' ? 'Katalogi ya PDF imepakuliwa!' : 'Product Catalog PDF downloaded successfully!',
        'success'
      );
    } catch (e) {
      console.error(e);
      addToast('Failed to export Products PDF', 'error');
    }
  };

  return (
    <div className="space-y-4">
      {/* View Switcher Tabs */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveView('catalog')}
          className={`px-4 py-2 rounded-xl font-black text-xs sm:text-sm transition-all cursor-pointer flex items-center gap-2 ${
            activeView === 'catalog'
              ? 'bg-[#005B3A] text-white shadow-md'
              : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <Package className="w-4 h-4" />
          <span>Product Catalog</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveView('generator')}
          className={`px-4 py-2 rounded-xl font-black text-xs sm:text-sm transition-all cursor-pointer flex items-center gap-2 ${
            activeView === 'generator'
              ? 'bg-amber-600 text-white shadow-md'
              : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <Barcode className="w-4 h-4" />
          <span>🏷️ Barcode Generator & Printing</span>
        </button>
      </div>

      {activeView === 'generator' ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-2xs space-y-6 animate-fade-in">
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h3 className="font-black text-xl text-slate-900">EAN-13 & CODE-128 Barcode Generator & Label Printing</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Automatically generates valid GS1 EAN-13 or CODE-128 barcodes with synchronized QR labels for scanning and bulk sheet printing.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setBulkLabelsOpen(true)}
                className="px-4 py-2.5 rounded-xl bg-[#005B3A] hover:bg-[#00472D] text-white font-bold text-xs flex items-center gap-2 shadow-sm cursor-pointer transition-all"
              >
                <Printer className="w-4 h-4" />
                <span>Bulk Print Label Sheet</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  let generatedCount = 0;
                  db.products.forEach(p => {
                    if (!p.barcode || (!isValidEan13(p.barcode) && p.barcode.length < 6)) {
                      generateProductBarcode(p.id, 'EAN13');
                      generatedCount++;
                    }
                  });
                  addToast(
                    generatedCount > 0
                      ? `Generated unique EAN-13 barcodes for ${generatedCount} products!`
                      : 'All products already have valid barcodes assigned.',
                    'success'
                  );
                }}
                className="px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs flex items-center gap-2 shadow-sm cursor-pointer transition-all"
              >
                <Barcode className="w-4 h-4" />
                <span>Auto-Generate EAN-13 for Missing</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.length === 0 ? (
              <div className="col-span-full py-16 text-center text-slate-400">
                <Barcode className="w-12 h-12 mx-auto mb-2 opacity-30 text-amber-500" />
                <div className="font-bold text-slate-700 text-base">No products found</div>
              </div>
            ) : (
              filtered.map(p => (
                <div key={p.id} className="bg-slate-50/70 border border-slate-200/90 rounded-2xl p-4 flex flex-col justify-between space-y-3">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-black text-slate-900 text-sm truncate">{p.name}</div>
                      <span className="bg-emerald-100 text-emerald-800 text-[10px] font-mono font-black px-2 py-0.5 rounded-md flex-shrink-0">
                        {p.code}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 font-mono mt-1 flex items-center gap-2">
                      <span>SKU: {p.sku}</span>
                      <span>·</span>
                      <span className="font-bold text-[#005B3A]">{formatCurrency(p.sellingPrice)}</span>
                    </div>
                  </div>

                  <div className="p-3 bg-white border border-slate-200 rounded-xl text-center space-y-1.5">
                    <div className="text-[10px] font-black uppercase text-slate-400">
                      {p.barcode && isValidEan13(p.barcode) ? 'EAN-13 Barcode' : 'Product Barcode'}
                    </div>
                    <div className="font-mono font-black text-lg text-slate-900 tracking-wider">
                      {p.barcode || 'PENDING'}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => generateProductBarcode(p.id, 'EAN13')}
                      className="py-2 px-3 bg-white hover:bg-amber-50 text-amber-800 border border-amber-300 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Barcode className="w-3.5 h-3.5 text-amber-600" />
                      <span>New EAN-13</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setBarcodeModalProduct(p)}
                      className="py-2 px-3 bg-[#005B3A] hover:bg-[#00472D] text-white rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Preview / Print</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Top Filter and Actions */}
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
              placeholder="Search products by title, SKU, code..."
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
            {db.categories.map(c => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setScannerOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold transition-colors cursor-pointer"
            title="Scan Product QR / Barcode"
          >
            <Camera className="w-4 h-4 text-emerald-700" />
            <span>Scan QR</span>
          </button>

          {/* Bulk Import CSV */}
          <button
            type="button"
            onClick={() => setCsvImportModalOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-[#005B3A] border border-emerald-300 rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-2xs"
            title="Bulk Import Products from CSV"
          >
            <Upload className="w-4 h-4 text-[#005B3A]" />
            <span>{language === 'sw' ? 'Ingiza CSV' : 'Import CSV'}</span>
          </button>

          {/* Manage Categories */}
          <button
            type="button"
            onClick={() => {
              setEditingCategory(null);
              setCategoryForm({ name: '', description: '' });
              setCategoryModalOpen(true);
            }}
            className="flex items-center gap-1.5 px-3 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-200 rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-2xs"
            title="Manage Product Categories"
          >
            <Tag className="w-4 h-4 text-indigo-700" />
            <span>{language === 'sw' ? 'Makundi' : 'Categories'}</span>
          </button>

          {/* Export CSV with Options Dropdown */}
          <div className="relative inline-block" ref={exportMenuRef}>
            <button
              type="button"
              onClick={() => setExportMenuOpen(!exportMenuOpen)}
              className="flex items-center gap-1 px-3 py-2 bg-slate-100 hover:bg-slate-200/80 text-slate-700 border border-slate-200 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              title="Export Products CSV or Download Template"
            >
              <Download className="w-4 h-4 text-slate-500" />
              <span>CSV</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </button>

            {exportMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-60 rounded-2xl bg-white border border-slate-200 shadow-xl py-1.5 z-40 animate-fade-in text-xs font-medium">
                <button
                  type="button"
                  onClick={() => handleExport(false)}
                  className="w-full px-3.5 py-2 text-left hover:bg-slate-50 text-slate-700 flex items-center gap-2.5 cursor-pointer transition-colors"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Export Filtered ({filtered.length} items)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExport(true)}
                  className="w-full px-3.5 py-2 text-left hover:bg-slate-50 text-slate-700 flex items-center gap-2.5 cursor-pointer transition-colors"
                >
                  <Download className="w-3.5 h-3.5 text-[#005B3A]" />
                  <span>Export All ({db.products.length} items)</span>
                </button>
                <div className="my-1 border-t border-slate-100" />
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="w-full px-3.5 py-2 text-left hover:bg-emerald-50 text-emerald-800 flex items-center gap-2.5 cursor-pointer transition-colors font-bold"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Download Sample Template</span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setBulkLabelsOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-xl text-xs font-bold transition-colors cursor-pointer"
            title="Print A4 or Thermal Barcode & QR Labels for Multiple Products"
          >
            <Tag className="w-4 h-4 text-amber-700" />
            <span>Bulk Labels</span>
          </button>

          <button
            onClick={handleExportPdf}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-[#005B3A] hover:bg-[#004D2E] active:bg-[#003D24] text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            <span>{language === 'sw' ? 'Pakua PDF' : 'Export PDF'}</span>
          </button>

          <button
            onClick={handleOpenAdd}
            className="flex items-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 active:bg-emerald-900 text-white rounded-xl text-xs font-bold shadow-md shadow-emerald-700/20 transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Product</span>
          </button>
        </div>
      </div>

      {/* Mobile-First Products Cards (< md) */}
      <div className="md:hidden space-y-3.5">
        {pagedProducts.length === 0 ? (
          <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center text-slate-400">
            <Package className="w-12 h-12 mx-auto mb-2 opacity-30 text-emerald-600" />
            <div className="text-base font-bold text-slate-700">No products found</div>
            <div className="text-xs text-slate-400 mt-1">Add products to your catalog to begin sales</div>
            <div className="flex items-center justify-center gap-2 mt-4 flex-wrap">
              <button
                onClick={handleOpenAdd}
                className="px-4 py-2.5 bg-[#005B3A] text-white text-xs sm:text-sm font-black rounded-2xl hover:bg-[#00472D] transition-colors cursor-pointer inline-flex items-center gap-2 min-h-[44px]"
              >
                <Plus className="w-4 h-4" />
                <span>Add Product</span>
              </button>
              <button
                onClick={() => setCsvImportModalOpen(true)}
                className="px-4 py-2.5 bg-emerald-50 text-[#005B3A] border border-emerald-300 text-xs sm:text-sm font-bold rounded-2xl hover:bg-emerald-100 transition-colors cursor-pointer inline-flex items-center gap-2 min-h-[44px]"
              >
                <Upload className="w-4 h-4" />
                <span>Import CSV</span>
              </button>
            </div>
          </div>
        ) : (
          pagedProducts.map(p => {
            const cat = db.categories.find(c => c.id === p.categoryId);
            const isLow = p.quantity <= p.minStock;

            return (
              <div
                key={p.id}
                className="bg-white rounded-3xl border-2 border-slate-200/90 p-4.5 shadow-sm space-y-3.5"
              >
                {/* Header: Name, SKU, Status */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <h4 className="font-black text-slate-900 text-lg leading-tight truncate">
                      {p.name}
                    </h4>
                    <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-slate-500 font-mono">
                      <span className="bg-slate-100 px-2 py-0.5 rounded-md font-bold">
                        {p.code}
                      </span>
                      <span>·</span>
                      <span>SKU: {p.sku}</span>
                      {cat && (
                        <span className="bg-emerald-50 text-emerald-800 px-2 py-0.5 rounded-md font-sans font-bold">
                          {cat.name}
                        </span>
                      )}
                    </div>
                  </div>

                  <span
                    className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-black flex-shrink-0 ${
                      p.status === 'Active'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {p.status}
                  </span>
                </div>

                {/* Price and Stock Stats */}
                <div className="grid grid-cols-2 gap-3 p-3 rounded-2xl bg-slate-50/90 border border-slate-100">
                  <div>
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

                  <div className="text-right">
                    <span className="text-[11px] font-black uppercase text-slate-400 block tracking-wider">
                      Stock Level
                    </span>
                    <div
                      className={`text-xl font-black font-mono mt-0.5 ${
                        isLow ? 'text-red-600' : 'text-slate-900'
                      }`}
                    >
                      {p.quantity} <span className="text-sm font-sans font-bold">{p.unit}</span>
                    </div>
                    {isLow && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-red-600 mt-0.5">
                        <AlertTriangle className="w-3 h-3" />
                        <span>Low Stock</span>
                      </span>
                    )}
                  </div>
                </div>

                {/* Actions: Barcode, View, Edit, QR, Delete (Min 44px Touch Targets) */}
                <div className="grid grid-cols-5 gap-1.5 pt-1 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setBarcodeModalProduct(p)}
                    className="py-2.5 px-1 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 text-slate-700 rounded-xl font-bold text-xs flex items-center justify-center gap-0.5 transition-colors cursor-pointer min-h-[44px]"
                    title="Bar code generator and Print Barcode"
                  >
                    <Barcode className="w-4 h-4 text-emerald-700" />
                    <span className="text-[10px]">Bar</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setQrModalProduct(p)}
                    className="py-2.5 px-1 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 text-slate-700 rounded-xl font-bold text-xs flex items-center justify-center gap-0.5 transition-colors cursor-pointer min-h-[44px]"
                    title="QR Code"
                  >
                    <QrCode className="w-4 h-4 text-emerald-700" />
                    <span className="text-[10px]">QR</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setViewProduct(p)}
                    className="py-2.5 px-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-xs flex items-center justify-center gap-0.5 transition-colors cursor-pointer min-h-[44px]"
                    title="View"
                  >
                    <Eye className="w-4 h-4 text-slate-600" />
                    <span className="text-[10px]">View</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenEdit(p)}
                    className="py-2.5 px-1 bg-[#E8F5EF] hover:bg-emerald-100 text-[#005B3A] rounded-xl font-black text-xs flex items-center justify-center gap-0.5 transition-colors cursor-pointer min-h-[44px]"
                    title="Edit"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    <span className="text-[10px]">Edit</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDeleteConfirmId(p.id)}
                    className="py-2.5 px-1 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-xl font-bold text-xs flex items-center justify-center gap-0.5 transition-colors cursor-pointer min-h-[44px]"
                    title="Delete"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span className="text-[10px]">Del</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Table (Hidden on mobile < md) */}
      <div className="hidden md:block bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto scrollbar-thin">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Code / SKU</th>
                <th className="py-3 px-4">Product Name</th>
                <th className="py-3 px-4 hidden md:table-cell">Category</th>
                <th className="py-3 px-4 text-right hidden sm:table-cell">Cost</th>
                <th className="py-3 px-4 text-right">Retail Price</th>
                <th className="py-3 px-4 text-right">In Stock</th>
                <th className="py-3 px-4 hidden lg:table-cell">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagedProducts.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    <Package className="w-10 h-10 mx-auto mb-2 opacity-30 text-emerald-600" />
                    <div className="text-sm font-semibold text-slate-700">No products found</div>
                    <div className="text-xs text-slate-400 mt-0.5">Add products to your catalog to begin sales</div>
                    <div className="flex items-center justify-center gap-2 mt-4">
                      <button
                        onClick={handleOpenAdd}
                        className="px-4 py-2 bg-[#005B3A] text-white text-xs font-bold rounded-xl hover:bg-[#00472D] transition-colors cursor-pointer inline-flex items-center gap-1.5"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Add Product</span>
                      </button>
                      <button
                        onClick={() => setCsvImportModalOpen(true)}
                        className="px-4 py-2 bg-emerald-50 text-[#005B3A] border border-emerald-300 text-xs font-bold rounded-xl hover:bg-emerald-100 transition-colors cursor-pointer inline-flex items-center gap-1.5"
                      >
                        <Upload className="w-4 h-4" />
                        <span>Import CSV</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                pagedProducts.map(p => {
                  const cat = db.categories.find(c => c.id === p.categoryId);
                  const isLow = p.quantity <= p.minStock;
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-mono font-bold text-slate-700">{p.code}</div>
                        <div className="text-[10px] font-mono text-slate-400">SKU: {p.sku}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center flex-shrink-0 text-slate-400">
                            {p.imageUrl ? (
                              <img src={p.imageUrl} alt={p.name} className="w-full h-full object-cover" />
                            ) : (
                              <Package className="w-4 h-4" />
                            )}
                          </div>
                          <div>
                            <div className="font-bold text-slate-900">{p.name}</div>
                            {p.description && (
                              <div className="text-[11px] text-slate-400 line-clamp-1">{p.description}</div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 hidden md:table-cell text-slate-600">
                        <span className="inline-flex items-center gap-1 bg-slate-100 px-2 py-0.5 rounded-md text-[11px] font-medium text-slate-700">
                          {cat?.name || 'General'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right hidden sm:table-cell text-slate-500 font-mono">
                        {formatCurrency(p.purchasePrice)}
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-slate-900 font-mono">
                        {formatCurrency(p.sellingPrice)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5 font-mono">
                          <span className={`font-bold ${isLow ? 'text-red-600' : 'text-slate-800'}`}>
                            {p.quantity} {p.unit}
                          </span>
                          {isLow && (
                            <span title="Below minimum stock level" className="text-red-500">
                              <AlertTriangle className="w-3.5 h-3.5" />
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 hidden lg:table-cell">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            p.status === 'Active'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {p.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => setBarcodeModalProduct(p)}
                            className="p-1.5 text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                            title="Bar code generator and Print Barcode"
                          >
                            <Barcode className="w-4 h-4 text-emerald-700" />
                          </button>
                          <button
                            onClick={() => setQrModalProduct(p)}
                            className="p-1.5 text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                            title="Generate & View QR Code / Print Label"
                          >
                            <QrCode className="w-4 h-4 text-emerald-700" />
                          </button>
                          <button
                            onClick={() => setViewProduct(p)}
                            className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors cursor-pointer"
                            title="Product Details & Barcode"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleOpenEdit(p)}
                            className="p-1.5 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                            title="Edit Product"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => setDeleteConfirmId(p.id)}
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                            title="Delete Product"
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
            of <span className="font-semibold text-slate-800">{filtered.length}</span> catalog items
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

      {/* Add / Edit Product Modal */}
      {formModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
          onClick={e => {
            if (e.target === e.currentTarget) setFormModalOpen(false);
          }}
        >
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden border border-slate-200 flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/50">
              <h3 className="font-bold text-slate-900 text-base">
                {editingProduct?.id ? 'Edit Product Details' : 'Add New Inventory Product'}
              </h3>
              <button
                onClick={() => setFormModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="p-6 space-y-4 text-xs overflow-y-auto scrollbar-thin">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Product Name *</label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={e => setFormData({ ...formData, name: e.target.value })}
                    placeholder="e.g. Wireless Ergonomic Mouse"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-indigo-600 outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">SKU Code *</label>
                  <input
                    type="text"
                    required
                    value={formData.sku}
                    onChange={e => setFormData({ ...formData, sku: e.target.value })}
                    placeholder="WM-001"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-indigo-600 outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Barcode (EAN-13 / CODE-128)</label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={formData.barcode}
                      onChange={e => setFormData({ ...formData, barcode: e.target.value })}
                      placeholder="Auto EAN-13 or scan gun"
                      className="flex-1 min-w-0 px-3 py-2 border border-slate-200 rounded-xl focus:border-emerald-600 outline-none font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, barcode: generateUniqueEan13Barcode(db.products) })}
                      className="px-2.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-[#005B3A] border border-emerald-200 rounded-xl font-bold whitespace-nowrap cursor-pointer"
                      title="Generate Unique EAN-13 Barcode"
                    >
                      Auto
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Category</label>
                  <select
                    value={formData.categoryId}
                    onChange={e => setFormData({ ...formData, categoryId: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-indigo-600 outline-none"
                  >
                    {db.categories.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Supplier / Vendor</label>
                  <select
                    value={formData.supplierId}
                    onChange={e => setFormData({ ...formData, supplierId: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-emerald-600 outline-none"
                  >
                    {db.suppliers.map(s => (
                      <option key={s.id} value={s.id}>
                        {s.company}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Store / Warehouse Branch</label>
                  <select
                    value={formData.branchId}
                    onChange={e => setFormData({ ...formData, branchId: e.target.value })}
                    disabled={Boolean(currentUser && currentUser.role !== 'Super Administrator')}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-emerald-600 outline-none disabled:bg-slate-50 disabled:opacity-70 disabled:cursor-not-allowed"
                  >
                    {db.branches.map(b => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.city})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Unit of Measure</label>
                  <input
                    type="text"
                    value={formData.unit}
                    onChange={e => setFormData({ ...formData, unit: e.target.value })}
                    placeholder="pcs, box, reams, kg"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-indigo-600 outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Purchase Cost</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={formData.purchasePrice}
                    onChange={e => setFormData({ ...formData, purchasePrice: e.target.value === '' ? '' : parseFloat(e.target.value) || 0 })}
                    placeholder="0.00"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-indigo-600 outline-none font-bold"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Selling Retail Price *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={formData.sellingPrice}
                    onChange={e => setFormData({ ...formData, sellingPrice: e.target.value === '' ? '' : parseFloat(e.target.value) || 0 })}
                    placeholder="0.00"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-indigo-600 outline-none font-bold"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Current Stock Quantity</label>
                  <input
                    type="number"
                    min="0"
                    value={formData.quantity}
                    onChange={e => setFormData({ ...formData, quantity: parseInt(e.target.value, 10) || 0 })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-indigo-600 outline-none font-bold"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Min Stock Alert Level</label>
                  <input
                    type="number"
                    min="0"
                    value={formData.minStock}
                    onChange={e => setFormData({ ...formData, minStock: parseInt(e.target.value, 10) || 0 })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-indigo-600 outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Status</label>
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
                  <label className="block font-semibold text-slate-700 mb-1">Product Description</label>
                  <textarea
                    rows={2}
                    value={formData.description}
                    onChange={e => setFormData({ ...formData, description: e.target.value })}
                    placeholder="Key specifications, warranty details, physical dimensions..."
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-indigo-600 outline-none"
                  />
                </div>

                <div className="sm:col-span-2 pt-2 border-t border-slate-100">
                  <label className="block font-semibold text-slate-700 mb-1">Product Photo / Image</label>
                  <div className="flex items-center gap-4">
                    {formData.imageUrl ? (
                      <div className="relative w-16 h-16 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden flex-shrink-0">
                        <img src={formData.imageUrl} alt="Product Preview" className="w-full h-full object-cover" />
                        <button
                          type="button"
                          onClick={() => setFormData({ ...formData, imageUrl: '' })}
                          className="absolute top-0.5 right-0.5 bg-red-600 text-white rounded-full p-0.5 hover:bg-red-700 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ) : (
                      <div className="w-16 h-16 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 flex items-center justify-center text-slate-400 flex-shrink-0">
                        <Package className="w-6 h-6" />
                      </div>
                    )}
                    <div className="flex-1 space-y-1">
                      <input
                        type="file"
                        accept="image/*"
                        onChange={e => {
                          const file = e.target.files?.[0];
                          if (file) {
                            const reader = new FileReader();
                            reader.onload = event => {
                              setFormData({ ...formData, imageUrl: event.target?.result as string });
                            };
                            reader.readAsDataURL(file);
                          }
                        }}
                        className="block w-full text-xs text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 cursor-pointer"
                      />
                      <p className="text-[10px] text-slate-400">Upload product photo for POS catalog & receipts</p>
                    </div>
                  </div>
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
                  className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold shadow-md shadow-emerald-700/20 cursor-pointer"
                >
                  {editingProduct?.id ? 'Update Product' : 'Add to Catalog'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Product Modal (with live QR Code & Barcode) */}
      {viewProduct && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
          onClick={e => {
            if (e.target === e.currentTarget) setViewProduct(null);
          }}
        >
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden border border-slate-200 flex flex-col max-h-[85vh]">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/50">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-800 text-white font-bold flex items-center justify-center shadow-md">
                  <Package className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">{viewProduct.name}</h3>
                  <div className="flex items-center gap-2 font-mono text-xs text-slate-400">
                    <span>{viewProduct.code}</span>
                    <span>·</span>
                    <span>SKU: {viewProduct.sku}</span>
                  </div>
                </div>
              </div>
              <button
                onClick={() => setViewProduct(null)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6 scrollbar-thin">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {/* Details left column */}
                <div className="md:col-span-2 space-y-4 text-xs">
                  <div className="grid grid-cols-2 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-100">
                    <div>
                      <span className="text-slate-400 font-semibold">Retail Price:</span>
                      <div className="text-base font-bold text-emerald-700 mt-0.5">
                        {formatCurrency(viewProduct.sellingPrice)}
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-400 font-semibold">Unit Purchase Cost:</span>
                      <div className="text-base font-bold text-slate-700 mt-0.5">
                        {formatCurrency(viewProduct.purchasePrice)}
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-400 font-semibold">Stock on Hand:</span>
                      <div className="text-sm font-bold text-slate-900 mt-0.5">
                        {viewProduct.quantity} {viewProduct.unit}
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-400 font-semibold">Gross Profit Margin:</span>
                      <div className="text-sm font-bold text-indigo-600 mt-0.5">
                        {viewProduct.sellingPrice > 0
                          ? Math.round(
                              ((viewProduct.sellingPrice - viewProduct.purchasePrice) /
                                viewProduct.sellingPrice) *
                                100
                            )
                          : 0}
                        %
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-400">Category:</span>
                      <span className="font-semibold text-slate-800">
                        {db.categories.find(c => c.id === viewProduct.categoryId)?.name || 'General'}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-400">Supplier:</span>
                      <span className="font-semibold text-slate-800">
                        {db.suppliers.find(s => s.id === viewProduct.supplierId)?.company || 'Unknown'}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-400">Min Alert Threshold:</span>
                      <span className="font-semibold text-slate-800">
                        {viewProduct.minStock} {viewProduct.unit}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-400">Inventory Status:</span>
                      <span className="font-semibold text-slate-800">{viewProduct.status}</span>
                    </div>
                  </div>

                  {viewProduct.description && (
                    <div className="text-slate-600 bg-slate-50/70 p-3 rounded-xl border border-slate-100 leading-relaxed">
                      {viewProduct.description}
                    </div>
                  )}
                </div>

                {/* QR Code & Barcode right column */}
                <div className="flex flex-col items-center justify-center p-4 bg-slate-50 rounded-2xl border border-slate-200/80 text-center">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                    Product QR Code
                  </div>
                  <div className="bg-white p-2 rounded-xl border border-slate-200 shadow-2xs mb-3">
                    <canvas ref={qrCanvasRef}></canvas>
                  </div>
                  <span className="font-mono text-[11px] font-bold text-slate-700">
                    {viewProduct.code}
                  </span>
                  <p className="text-[10px] text-slate-400 mt-1 mb-3">
                    Scan with optical scanner or POS camera to instantly add to cart
                  </p>

                  <button
                    onClick={() => handleDownloadQr(viewProduct)}
                    className="w-full flex items-center justify-center gap-1.5 px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold shadow-sm transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download QR PNG</span>
                  </button>
                </div>
              </div>

              {/* Movement History for this product */}
              <div className="border-t border-slate-100 pt-4">
                <h4 className="font-bold text-xs uppercase tracking-wider text-slate-500 mb-3 flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5 text-indigo-500" /> Recent Inventory Movements
                </h4>

                {db.inventoryTransactions.filter(t => t.productId === viewProduct.id).length === 0 ? (
                  <div className="text-center py-4 text-slate-400 text-xs bg-slate-50 rounded-xl">
                    No movements recorded yet for this product.
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto text-xs">
                    {db.inventoryTransactions
                      .filter(t => t.productId === viewProduct.id)
                      .slice(0, 6)
                      .map(t => (
                        <div
                          key={t.id}
                          className="flex items-center justify-between p-2 rounded-lg bg-slate-50 border border-slate-100"
                        >
                          <div className="flex items-center gap-2">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                t.type === 'STOCK_IN'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : t.type === 'SALE_OUT'
                                  ? 'bg-red-100 text-red-800'
                                  : 'bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              {t.type}
                            </span>
                            <span className="font-mono text-slate-600">
                              {t.previousQty} → {t.newQty}
                            </span>
                          </div>
                          <div className="text-slate-400 text-[11px] font-mono">
                            {formatDateTime(t.date)}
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
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-base text-slate-900">Delete Product</h3>
            <p className="text-xs text-slate-500 mt-1">
              Are you sure you want to remove this product from the inventory catalog? Past sales records will retain their historical line item data.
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
                  deleteProduct(deleteConfirmId);
                  setDeleteConfirmId(null);
                }}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-xs font-bold text-white shadow-md shadow-red-600/20 cursor-pointer"
              >
                Delete Product
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Product QR Code Generator & Label Print Modal */}
      <ProductQrModal
        product={qrModalProduct}
        isOpen={Boolean(qrModalProduct)}
        onClose={() => setQrModalProduct(null)}
      />

      {/* Product Barcode Generator & Print Modal */}
      <ProductBarcodeModal
        product={barcodeModalProduct}
        isOpen={Boolean(barcodeModalProduct)}
        onClose={() => setBarcodeModalProduct(null)}
      />

      {/* Quick Scanner Modal */}
      <QuickScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        mode="general"
        onProductScanned={(p) => {
          setSearch(p.sku);
        }}
      />

      {/* Bulk Product Barcode & QR Sticker Sheet Print Modal */}
      <BulkLabelPrintModal
        isOpen={bulkLabelsOpen}
        onClose={() => setBulkLabelsOpen(false)}
        products={filtered}
      />

      {/* Bulk Product CSV Import Modal */}
      <ProductCsvImportModal
        isOpen={csvImportModalOpen}
        onClose={() => setCsvImportModalOpen(false)}
      />

      {/* Category Management Modal */}
      {categoryModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl overflow-hidden border border-slate-200 flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="text-base font-black text-slate-900">
                  {language === 'sw' ? 'Usimamizi wa Makundi ya Bidhaa' : 'Product Categories Management'}
                </h3>
                <p className="text-xs text-slate-500 font-semibold">
                  {language === 'sw' ? 'Ongeza, hariri au futa makundi ya bidhaa 10 za mfumo' : 'Manage all 10 standard inventory categories & departments'}
                </p>
              </div>
              <button
                onClick={() => setCategoryModalOpen(false)}
                className="w-9 h-9 rounded-xl bg-slate-200 text-slate-700 hover:bg-slate-300 flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 flex-1">
              {/* Add/Edit Category Form */}
              <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-3">
                <h4 className="text-xs font-black uppercase tracking-wider text-[#005B3A]">
                  {editingCategory ? (language === 'sw' ? 'Hariri Kundi' : 'Edit Category') : (language === 'sw' ? 'Ongeza Kundi Jipya' : 'Add New Category')}
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Category Name</label>
                    <input
                      type="text"
                      value={categoryForm.name}
                      onChange={e => setCategoryForm({ ...categoryForm, name: e.target.value })}
                      placeholder="e.g. Electrical Products"
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:border-indigo-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Description</label>
                    <input
                      type="text"
                      value={categoryForm.description}
                      onChange={e => setCategoryForm({ ...categoryForm, description: e.target.value })}
                      placeholder="Short description or department notes"
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:border-indigo-600"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2 pt-1">
                  {editingCategory && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCategory(null);
                        setCategoryForm({ name: '', description: '' });
                      }}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-white cursor-pointer"
                    >
                      Cancel
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (!categoryForm.name.trim()) {
                        addToast('Please enter a category name.', 'error');
                        return;
                      }
                      saveCategory({
                        id: editingCategory?.id,
                        name: categoryForm.name.trim(),
                        description: categoryForm.description.trim()
                      });
                      setEditingCategory(null);
                      setCategoryForm({ name: '', description: '' });
                    }}
                    className="px-4 py-1.5 rounded-xl bg-[#005B3A] hover:bg-[#00472D] text-xs font-bold text-white shadow-xs cursor-pointer"
                  >
                    {editingCategory ? 'Update Category' : 'Save Category'}
                  </button>
                </div>
              </div>

              {/* Categories List Table */}
              <div className="border border-slate-200 rounded-2xl overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-[11px] font-black uppercase text-slate-600 tracking-wider">
                      <th className="py-2.5 px-3">Category Name</th>
                      <th className="py-2.5 px-3 hidden sm:table-cell">Description</th>
                      <th className="py-2.5 px-3 text-center">Products Count</th>
                      <th className="py-2.5 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs font-medium text-slate-700">
                    {db.categories.map(cat => {
                      const count = db.products.filter(p => p.categoryId === cat.id).length;
                      return (
                        <tr key={cat.id} className="hover:bg-slate-50 transition-colors">
                          <td className="py-3 px-3 font-extrabold text-slate-900">
                            {cat.name}
                          </td>
                          <td className="py-3 px-3 text-slate-500 hidden sm:table-cell truncate max-w-[200px]" title={cat.description}>
                            {cat.description || '—'}
                          </td>
                          <td className="py-3 px-3 text-center">
                            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[11px]">
                              {count} items
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right space-x-2">
                            <button
                              onClick={() => {
                                setEditingCategory(cat);
                                setCategoryForm({ name: cat.name, description: cat.description || '' });
                              }}
                              className="text-indigo-600 hover:text-indigo-800 font-bold cursor-pointer"
                            >
                              Edit
                            </button>
                            <button
                              onClick={() => deleteCategory(cat.id)}
                              className="text-rose-600 hover:text-rose-800 font-bold cursor-pointer"
                            >
                              Delete
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="px-6 py-3 bg-slate-50 border-t border-slate-100 flex justify-end">
              <button
                onClick={() => setCategoryModalOpen(false)}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                Close Manager
              </button>
            </div>
          </div>
        </div>
      )}
      </>
      )}
    </div>
  );
};
