import React, { useState, useRef, useMemo } from 'react';
import { useErp } from '../../context/ErpContext';
import {
  validateAndParseProductCsv,
  downloadProductCsvTemplate,
  ParsedProductPreview,
  CsvValidationResult
} from '../../utils/productCsv';
import {
  Upload,
  Download,
  FileSpreadsheet,
  CheckCircle,
  AlertTriangle,
  AlertCircle,
  X,
  FileText,
  Building,
  ArrowRight,
  Info,
  RefreshCw,
  Sparkles,
  Layers,
  ChevronLeft
} from 'lucide-react';

interface ProductCsvImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportSuccess?: (count: number) => void;
}

export const ProductCsvImportModal: React.FC<ProductCsvImportModalProps> = ({
  isOpen,
  onClose,
  onImportSuccess
}) => {
  const { db, bulkImportProducts, activeBranchId, formatCurrency, addToast, language } = useErp();

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<'upload' | 'preview' | 'success'>('upload');
  const [csvContent, setCsvContent] = useState<string>('');
  const [fileName, setFileName] = useState<string>('');
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [useTextInput, setUseTextInput] = useState<boolean>(false);
  const [updateExisting, setUpdateExisting] = useState<boolean>(true);
  const [targetBranchId, setTargetBranchId] = useState<string>(
    activeBranchId !== 'all' ? activeBranchId : (db.branches[0]?.id || '')
  );
  const [previewFilter, setPreviewFilter] = useState<'all' | 'new' | 'update' | 'error'>('all');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [importSummary, setImportSummary] = useState<{
    newCount: number;
    updatedCount: number;
    totalImported: number;
  }>({ newCount: 0, updatedCount: 0, totalImported: 0 });

  // Parse and validate whenever csvContent changes
  const validationResult: CsvValidationResult = useMemo(() => {
    if (!csvContent.trim()) {
      return {
        totalRows: 0,
        validRows: [],
        invalidRows: [],
        newCount: 0,
        updateCount: 0,
        errorCount: 0
      };
    }

    return validateAndParseProductCsv(
      csvContent,
      db.categories,
      db.suppliers,
      db.branches,
      db.products,
      targetBranchId
    );
  }, [csvContent, db.categories, db.suppliers, db.branches, db.products, targetBranchId]);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      processFile(file);
    }
  };

  const processFile = (file: File) => {
    if (!file.name.toLowerCase().endsWith('.csv') && file.type !== 'text/csv') {
      addToast('Please upload a valid .csv file', 'error');
      return;
    }

    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = event => {
      const text = event.target?.result as string;
      setCsvContent(text || '');
      setStep('preview');
    };
    reader.onerror = () => {
      addToast('Failed to read the file', 'error');
    };
    reader.readAsText(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      processFile(file);
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDownloadTemplate = () => {
    downloadProductCsvTemplate(db.categories, db.suppliers, db.branches);
    addToast('Sample CSV template downloaded with standard Tanzanian product examples', 'success');
  };

  const handleConfirmImport = async () => {
    if (validationResult.validRows.length === 0) {
      addToast('No valid product rows to import', 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      const itemsToImport = validationResult.validRows.map(v => v.productData);

      const result = bulkImportProducts(itemsToImport, {
        updateExisting,
        defaultBranchId: targetBranchId
      });

      setImportSummary({
        newCount: result.newCount,
        updatedCount: result.updatedCount,
        totalImported: result.importedCount
      });

      setStep('success');
      if (onImportSuccess) {
        onImportSuccess(result.importedCount);
      }
    } catch (err) {
      console.error('Import error:', err);
      addToast('Failed to complete CSV import', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetModal = () => {
    setStep('upload');
    setCsvContent('');
    setFileName('');
    setPreviewFilter('all');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleClose = () => {
    resetModal();
    onClose();
  };

  // Filter preview rows
  const allPreviewRows = [...validationResult.validRows, ...validationResult.invalidRows];
  const filteredPreviewRows = allPreviewRows.filter(row => {
    if (previewFilter === 'all') return true;
    if (previewFilter === 'error') return row.errors.length > 0;
    if (previewFilter === 'new') return row.errors.length === 0 && !row.isUpdate;
    if (previewFilter === 'update') return row.errors.length === 0 && row.isUpdate;
    return true;
  });

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fade-in">
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden animate-scale-up">
        {/* Modal Header */}
        <div className="px-5 sm:px-6 py-4.5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-100 text-[#005B3A] flex items-center justify-center shadow-xs">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-black text-lg text-slate-900 flex items-center gap-2">
                <span>{language === 'sw' ? 'Ingiza Bidhaa kwa CSV' : 'Bulk Product CSV Import'}</span>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                  Inventory
                </span>
              </h3>
              <p className="text-xs text-slate-500">
                {language === 'sw'
                  ? 'Pakia faili la CSV kusasisha au kuongeza bidhaa kwa wingi haraka'
                  : 'Import product catalog records, stock quantities, and prices in bulk'}
              </p>
            </div>
          </div>
          <button
            onClick={handleClose}
            className="w-8 h-8 rounded-full hover:bg-slate-200/70 text-slate-400 hover:text-slate-600 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Content */}
        <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-5">
          {step === 'upload' && (
            <div className="space-y-6">
              {/* Quick Actions & Template banner */}
              <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <Info className="w-5 h-5 text-emerald-700 flex-shrink-0 mt-0.5" />
                  <div className="text-xs text-emerald-900 leading-relaxed">
                    <span className="font-bold">Need a template to get started?</span> Download our standard CSV template with
                    pre-formatted column headers (<code className="font-mono bg-emerald-100/80 px-1 py-0.5 rounded">Name, SKU, SellingPrice, Quantity</code>) and sample inventory rows.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="px-3.5 py-2 rounded-xl bg-white hover:bg-emerald-100/70 text-[#005B3A] border border-emerald-300 font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer flex-shrink-0"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Sample Template</span>
                </button>
              </div>

              {/* Destination Branch & Options */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-2xl bg-slate-50 border border-slate-200/80">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                    <Building className="w-3.5 h-3.5 text-slate-500" />
                    <span>Target Branch for New Products</span>
                  </label>
                  <select
                    value={targetBranchId}
                    onChange={e => setTargetBranchId(e.target.value)}
                    className="w-full text-xs sm:text-sm bg-white border border-slate-300 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:border-emerald-600 font-medium"
                  >
                    {db.branches.map(b => (
                      <option key={b.id} value={b.id}>
                        {b.name} {b.isHeadquarters ? '(Main HQ)' : ''}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Used if CSV row doesn't specify a branch name.
                  </p>
                </div>

                <div className="flex flex-col justify-center space-y-2">
                  <label className="text-xs font-bold text-slate-700">Import Behavior</label>
                  <label className="flex items-center gap-2.5 text-xs text-slate-700 font-medium cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={updateExisting}
                      onChange={e => setUpdateExisting(e.target.checked)}
                      className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300"
                    />
                    <span>Update existing products when SKU or Code matches</span>
                  </label>
                  <p className="text-[11px] text-slate-400">
                    If checked, existing products will have their stock, price, and details refreshed.
                  </p>
                </div>
              </div>

              {/* Upload Drop Zone or Text Area */}
              {!useTextInput ? (
                <div
                  onDrop={handleDrop}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onClick={() => fileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-3xl p-8 sm:p-10 text-center transition-all cursor-pointer ${
                    isDragging
                      ? 'border-emerald-600 bg-emerald-50/50 scale-[1.01]'
                      : 'border-slate-300 hover:border-emerald-500 hover:bg-slate-50/70 bg-white'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={handleFileChange}
                  />
                  <div className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-emerald-50 border border-emerald-200/80 text-[#005B3A] flex items-center justify-center">
                    <Upload className="w-7 h-7" />
                  </div>
                  <h4 className="font-black text-slate-800 text-base">
                    Click to browse or drag & drop CSV file
                  </h4>
                  <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                    Supported file format: standard <span className="font-semibold text-slate-700">.csv</span> with headers.
                  </p>
                  <div className="mt-4 flex items-center justify-center gap-2">
                    <span className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold border border-slate-200">
                      Select CSV File
                    </span>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-700">Paste Raw CSV Content:</label>
                    <button
                      type="button"
                      onClick={() => setCsvContent('')}
                      className="text-xs text-slate-400 hover:text-slate-600"
                    >
                      Clear
                    </button>
                  </div>
                  <textarea
                    rows={8}
                    value={csvContent}
                    onChange={e => setCsvContent(e.target.value)}
                    placeholder="Name,SKU,SellingPrice,Quantity,Category&#10;Safari Lager 500ml,BEV-001,3500,48,Beverages&#10;Kilimanjaro Water 1.5L,WAT-002,1500,100,Beverages"
                    className="w-full p-3 font-mono text-xs bg-slate-50 border border-slate-200 rounded-2xl focus:outline-none focus:border-emerald-600 focus:bg-white transition-all"
                  />
                </div>
              )}

              {/* Toggle Input Mode */}
              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => setUseTextInput(!useTextInput)}
                  className="text-xs font-bold text-emerald-800 hover:text-emerald-900 underline cursor-pointer"
                >
                  {useTextInput ? '← Switch to File Upload' : 'Or paste CSV text directly'}
                </button>

                {useTextInput && csvContent.trim() && (
                  <button
                    type="button"
                    onClick={() => setStep('preview')}
                    className="px-4 py-2 rounded-xl bg-[#005B3A] hover:bg-[#00472D] text-white font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer transition-colors"
                  >
                    <span>Proceed to Preview</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          )}

          {step === 'preview' && (
            <div className="space-y-4">
              {/* Back to upload bar & Summary metrics */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setStep('upload')}
                    className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
                    title="Back to file upload"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <div>
                    <h4 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                      <span>Data Validation & Preview</span>
                      {fileName && (
                        <span className="text-xs font-mono font-normal text-slate-500 truncate max-w-[200px]">
                          ({fileName})
                        </span>
                      )}
                    </h4>
                    <p className="text-xs text-slate-500">
                      Review parsed records and resolved categories before committing to inventory.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="text-xs text-emerald-700 hover:text-emerald-800 font-bold flex items-center gap-1 self-start sm:self-auto cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Template</span>
                </button>
              </div>

              {/* Stat Chips */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <button
                  type="button"
                  onClick={() => setPreviewFilter('all')}
                  className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                    previewFilter === 'all'
                      ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                >
                  <div className="text-[10px] font-bold uppercase tracking-wider opacity-80">Total Parsed</div>
                  <div className="text-xl font-black mt-0.5">{validationResult.totalRows}</div>
                </button>

                <button
                  type="button"
                  onClick={() => setPreviewFilter('new')}
                  className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                    previewFilter === 'new'
                      ? 'bg-emerald-700 text-white border-emerald-700 shadow-sm'
                      : 'bg-emerald-50 hover:bg-emerald-100/80 text-emerald-900 border-emerald-200'
                  }`}
                >
                  <div className="text-[10px] font-bold uppercase tracking-wider opacity-80">New Items</div>
                  <div className="text-xl font-black mt-0.5">{validationResult.newCount}</div>
                </button>

                <button
                  type="button"
                  onClick={() => setPreviewFilter('update')}
                  className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                    previewFilter === 'update'
                      ? 'bg-amber-600 text-white border-amber-600 shadow-sm'
                      : 'bg-amber-50 hover:bg-amber-100/80 text-amber-900 border-amber-200'
                  }`}
                >
                  <div className="text-[10px] font-bold uppercase tracking-wider opacity-80">Updates</div>
                  <div className="text-xl font-black mt-0.5">{validationResult.updateCount}</div>
                </button>

                <button
                  type="button"
                  onClick={() => setPreviewFilter('error')}
                  className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                    previewFilter === 'error'
                      ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                      : 'bg-rose-50 hover:bg-rose-100/80 text-rose-900 border-rose-200'
                  }`}
                >
                  <div className="text-[10px] font-bold uppercase tracking-wider opacity-80">Issues / Errors</div>
                  <div className="text-xl font-black mt-0.5">{validationResult.errorCount}</div>
                </button>
              </div>

              {/* Preview Table */}
              <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-xs">
                <div className="max-h-72 overflow-y-auto overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-100/80 sticky top-0 z-10 text-slate-700 font-bold border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-3">Row</th>
                        <th className="py-2.5 px-3">Action</th>
                        <th className="py-2.5 px-3">Product Name</th>
                        <th className="py-2.5 px-3">SKU</th>
                        <th className="py-2.5 px-3">Category</th>
                        <th className="py-2.5 px-3 text-right">Selling Price</th>
                        <th className="py-2.5 px-3 text-right">Cost Price</th>
                        <th className="py-2.5 px-3 text-right">Stock</th>
                        <th className="py-2.5 px-3">Unit</th>
                        <th className="py-2.5 px-3">Branch</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredPreviewRows.length === 0 ? (
                        <tr>
                          <td colSpan={10} className="py-8 text-center text-slate-400">
                            No rows matching the current filter.
                          </td>
                        </tr>
                      ) : (
                        filteredPreviewRows.map((item, idx) => {
                          const hasError = item.errors.length > 0;
                          return (
                            <tr
                              key={idx}
                              className={`hover:bg-slate-50 transition-colors ${
                                hasError ? 'bg-rose-50/50' : item.isUpdate ? 'bg-amber-50/20' : ''
                              }`}
                            >
                              <td className="py-2 px-3 font-mono text-[11px] text-slate-500">
                                #{item.rowIndex}
                              </td>
                              <td className="py-2 px-3">
                                {hasError ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 text-[10px] font-bold">
                                    <AlertCircle className="w-3 h-3 text-rose-600" />
                                    Error
                                  </span>
                                ) : item.isUpdate ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-bold">
                                    <RefreshCw className="w-3 h-3 text-amber-600" />
                                    Update
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                    <CheckCircle className="w-3 h-3 text-emerald-600" />
                                    New
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-3 font-medium text-slate-900 max-w-[180px] truncate">
                                <div>{item.productData.name || <span className="text-rose-500 italic">Missing</span>}</div>
                                {hasError && (
                                  <div className="text-[10px] text-rose-600 font-normal mt-0.5">
                                    {item.errors.join('; ')}
                                  </div>
                                )}
                                {!hasError && item.warnings.length > 0 && (
                                  <div className="text-[10px] text-amber-600 font-normal mt-0.5 truncate">
                                    {item.warnings[0]}
                                  </div>
                                )}
                              </td>
                              <td className="py-2 px-3 font-mono text-slate-600 font-bold text-[11px]">
                                {item.productData.sku}
                              </td>
                              <td className="py-2 px-3 text-slate-600 truncate max-w-[120px]">
                                <span className="bg-slate-100 px-1.5 py-0.5 rounded text-[10px] font-semibold text-slate-700">
                                  {item.categoryName}
                                </span>
                              </td>
                              <td className="py-2 px-3 text-right font-bold text-[#005B3A] font-mono">
                                {item.productData.sellingPrice
                                  ? formatCurrency(item.productData.sellingPrice)
                                  : '-'}
                              </td>
                              <td className="py-2 px-3 text-right font-mono text-slate-500">
                                {item.productData.purchasePrice
                                  ? formatCurrency(item.productData.purchasePrice)
                                  : '-'}
                              </td>
                              <td className="py-2 px-3 text-right font-bold font-mono text-slate-900">
                                {item.productData.quantity ?? 0}
                              </td>
                              <td className="py-2 px-3 text-slate-500 text-[11px]">
                                {item.productData.unit || 'pcs'}
                              </td>
                              <td className="py-2 px-3 text-slate-600 text-[11px] truncate max-w-[110px]">
                                {item.branchName}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Informative note */}
              {validationResult.invalidRows.length > 0 && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-2.5 text-xs text-amber-900">
                  <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">{validationResult.invalidRows.length} rows have validation issues.</span> They will be skipped automatically during import, while the remaining{' '}
                    <span className="font-bold">{validationResult.validRows.length} valid rows</span> will be imported.
                  </div>
                </div>
              )}
            </div>
          )}

          {step === 'success' && (
            <div className="py-8 text-center space-y-4">
              <div className="w-16 h-16 rounded-full bg-emerald-100 text-[#005B3A] flex items-center justify-center mx-auto shadow-inner">
                <CheckCircle className="w-10 h-10" />
              </div>

              <div>
                <h4 className="text-xl font-black text-slate-900">Products Imported Successfully!</h4>
                <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                  Your inventory database has been updated with the imported CSV data, barcodes generated, and initial stock recorded.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-3 max-w-md mx-auto p-4 rounded-2xl bg-slate-50 border border-slate-200">
                <div>
                  <div className="text-[10px] font-bold text-slate-400 uppercase">Total Imported</div>
                  <div className="text-xl font-black text-slate-900">{importSummary.totalImported}</div>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-emerald-600 uppercase">New Items</div>
                  <div className="text-xl font-black text-emerald-700">{importSummary.newCount}</div>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-amber-600 uppercase">Updated</div>
                  <div className="text-xl font-black text-amber-700">{importSummary.updatedCount}</div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-5 sm:px-6 py-4 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between">
          {step === 'upload' && (
            <>
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-200/70 text-xs font-bold transition-colors cursor-pointer"
              >
                Cancel
              </button>
              {csvContent.trim() && (
                <button
                  type="button"
                  onClick={() => setStep('preview')}
                  className="px-4.5 py-2.5 rounded-xl bg-[#005B3A] hover:bg-[#00472D] text-white font-bold text-xs flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                >
                  <span>Preview CSV Data</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </>
          )}

          {step === 'preview' && (
            <>
              <button
                type="button"
                onClick={() => setStep('upload')}
                className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-200/70 text-xs font-bold transition-colors cursor-pointer flex items-center gap-1"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Upload Different File</span>
              </button>

              <button
                type="button"
                onClick={handleConfirmImport}
                disabled={isSubmitting || validationResult.validRows.length === 0}
                className="px-5 py-2.5 rounded-xl bg-[#005B3A] hover:bg-[#00472D] active:bg-[#003822] disabled:opacity-50 text-white font-black text-xs flex items-center gap-2 shadow-md transition-all cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Importing Items...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 text-emerald-200" />
                    <span>
                      Import {validationResult.validRows.length} Product{validationResult.validRows.length === 1 ? '' : 's'}
                    </span>
                  </>
                )}
              </button>
            </>
          )}

          {step === 'success' && (
            <div className="w-full flex justify-end">
              <button
                type="button"
                onClick={handleClose}
                className="px-6 py-2.5 rounded-xl bg-[#005B3A] hover:bg-[#00472D] text-white font-bold text-xs shadow-md transition-colors cursor-pointer"
              >
                Done & View Catalog
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
