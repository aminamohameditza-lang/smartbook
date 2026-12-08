import React, { useState, useMemo } from 'react';
import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';
import jsPDF from 'jspdf';
import { useErp } from '../../context/ErpContext';
import { Product } from '../../types/erp';
import { isValidEan13 } from '../../utils/barcodeValidator';
import { Printer, Download, X, CheckSquare, Square, Tag } from 'lucide-react';

interface BulkLabelPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
}

export const BulkLabelPrintModal: React.FC<BulkLabelPrintModalProps> = ({
  isOpen,
  onClose,
  products
}) => {
  const { db, formatCurrency, addToast } = useErp();
  const [selectedIds, setSelectedIds] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    products.slice(0, 12).forEach(p => {
      initial[p.id] = 1;
    });
    return initial;
  });
  const [paperMode, setPaperMode] = useState<'A4_SHEET' | 'THERMAL_80'>('A4_SHEET');
  const [includeQr, setIncludeQr] = useState(true);
  const [isExporting, setIsExporting] = useState(false);

  const selectedEntries = useMemo(
    () =>
      products
        .filter(p => (selectedIds[p.id] || 0) > 0)
        .map(p => ({ product: p, copies: selectedIds[p.id] })),
    [products, selectedIds]
  );

  const totalLabels = useMemo(
    () => selectedEntries.reduce((s, e) => s + e.copies, 0),
    [selectedEntries]
  );

  if (!isOpen) return null;

  const toggleProduct = (id: string) => {
    setSelectedIds(prev => {
      const next = { ...prev };
      if (next[id]) delete next[id];
      else next[id] = 1;
      return next;
    });
  };

  const setCopies = (id: string, qty: number) => {
    setSelectedIds(prev => ({
      ...prev,
      [id]: Math.max(0, Math.min(50, qty))
    }));
  };

  const selectAllFiltered = () => {
    const next: Record<string, number> = {};
    products.forEach(p => {
      next[p.id] = selectedIds[p.id] || 1;
    });
    setSelectedIds(next);
  };

  const clearSelection = () => setSelectedIds({});

  const renderBarcodeDataUrl = (product: Product): string => {
    const value = product.barcode || product.sku || product.code || '2000000000017';
    const fmt = isValidEan13(value) ? 'EAN13' : 'CODE128';
    const canvas = document.createElement('canvas');
    try {
      JsBarcode(canvas, value, {
        format: fmt,
        width: 1.8,
        height: 52,
        displayValue: true,
        font: 'monospace',
        fontSize: 12,
        margin: 6,
        background: '#ffffff',
        lineColor: '#0f172a'
      });
    } catch {
      JsBarcode(canvas, value, {
        format: 'CODE128',
        width: 1.8,
        height: 52,
        displayValue: true,
        font: 'monospace',
        fontSize: 12,
        margin: 6,
        background: '#ffffff',
        lineColor: '#0f172a'
      });
    }
    return canvas.toDataURL('image/png');
  };

  const renderQrDataUrl = async (product: Product): Promise<string> => {
    const barcode = product.barcode || product.sku || product.code;
    const payload =
      product.qr_code_data ||
      `MILE_PRODUCT|ID:${product.id}|SKU:${product.sku}|BARCODE:${barcode}`;
    return QRCode.toDataURL(payload, { width: 160, margin: 1 });
  };

  const handlePrintLabels = async () => {
    if (selectedEntries.length === 0) {
      addToast('Select at least one product to print labels.', 'warning');
      return;
    }

    setIsExporting(true);
    try {
      const rendered = await Promise.all(
        selectedEntries.map(async entry => ({
          ...entry,
          barcodeUrl: renderBarcodeDataUrl(entry.product),
          qrUrl: includeQr ? await renderQrDataUrl(entry.product) : ''
        }))
      );

      const labelsHtml = rendered
        .flatMap(item =>
          Array.from({ length: item.copies }).map(
            () => `
            <div class="label">
              <div class="biz">${db.settings.businessName}</div>
              <div class="pname">${item.product.name}</div>
              <div class="codes">
                <img class="bc" src="${item.barcodeUrl}" />
                ${item.qrUrl ? `<img class="qr" src="${item.qrUrl}" />` : ''}
              </div>
              <div class="meta">
                <span>SKU: ${item.product.sku}</span>
                <span class="price">${formatCurrency(item.product.sellingPrice)}</span>
              </div>
            </div>
          `
          )
        )
        .join('');

      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      document.body.appendChild(iframe);

      const doc = iframe.contentWindow?.document;
      if (!doc) return;

      doc.open();
      doc.write(`
        <!DOCTYPE html>
        <html>
          <head>
            <title>Bulk Barcode & QR Labels</title>
            <style>
              @page {
                size: ${paperMode === 'THERMAL_80' ? '80mm auto' : 'A4'};
                margin: ${paperMode === 'THERMAL_80' ? '2mm' : '8mm'};
              }
              body {
                font-family: system-ui, -apple-system, sans-serif;
                margin: 0;
                padding: 0;
                background: #fff;
                color: #0f172a;
              }
              .grid {
                display: grid;
                grid-template-columns: ${paperMode === 'THERMAL_80' ? '1fr' : 'repeat(3, 1fr)'};
                gap: ${paperMode === 'THERMAL_80' ? '6px' : '8px'};
              }
              .label {
                border: 1px dashed #cbd5e1;
                border-radius: 6px;
                padding: 6px 8px;
                text-align: center;
                page-break-inside: avoid;
              }
              .biz { font-size: 9px; font-weight: 800; color: #005B3A; text-transform: uppercase; }
              .pname { font-size: 11px; font-weight: 800; margin: 2px 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
              .codes { display: flex; align-items: center; justify-content: center; gap: 6px; margin: 3px 0; }
              .bc { max-width: ${includeQr ? '130px' : '170px'}; height: 42px; object-fit: contain; }
              .qr { width: 42px; height: 42px; object-fit: contain; }
              .meta { display: flex; justify-content: space-between; align-items: center; font-size: 9px; font-family: monospace; margin-top: 2px; }
              .price { font-size: 11px; font-weight: 900; color: #0b3b24; font-family: system-ui, sans-serif; }
            </style>
          </head>
          <body>
            <div class="grid">${labelsHtml}</div>
          </body>
        </html>
      `);
      doc.close();

      setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => {
          document.body.removeChild(iframe);
        }, 1200);
      }, 250);
    } catch (err) {
      console.error(err);
      addToast('Failed to generate bulk print sheet.', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const handleDownloadPdfSheet = async () => {
    if (selectedEntries.length === 0) {
      addToast('Select at least one product to export label PDF.', 'warning');
      return;
    }

    setIsExporting(true);
    try {
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const cols = 3;
      const colWidth = 60;
      const rowHeight = 38;
      const marginX = 12;
      const marginY = 12;
      const gapX = 3;
      const gapY = 3;

      const expanded: { product: Product; barcodeUrl: string; qrUrl: string }[] = [];
      for (const entry of selectedEntries) {
        const barcodeUrl = renderBarcodeDataUrl(entry.product);
        const qrUrl = includeQr ? await renderQrDataUrl(entry.product) : '';
        for (let i = 0; i < entry.copies; i++) {
          expanded.push({ product: entry.product, barcodeUrl, qrUrl });
        }
      }

      expanded.forEach((item, idx) => {
        const perPage = cols * 6;
        if (idx > 0 && idx % perPage === 0) {
          pdf.addPage();
        }
        const pos = idx % perPage;
        const col = pos % cols;
        const row = Math.floor(pos / cols);
        const x = marginX + col * (colWidth + gapX);
        const y = marginY + row * (rowHeight + gapY);

        pdf.setDrawColor(203, 213, 225);
        pdf.roundedRect(x, y, colWidth, rowHeight, 2, 2);

        pdf.setFontSize(7);
        pdf.setTextColor(0, 91, 58);
        pdf.text(db.settings.businessName.slice(0, 28).toUpperCase(), x + colWidth / 2, y + 4.5, { align: 'center' });

        pdf.setFontSize(8.5);
        pdf.setTextColor(15, 23, 42);
        pdf.text(item.product.name.slice(0, 28), x + colWidth / 2, y + 9, { align: 'center' });

        pdf.addImage(item.barcodeUrl, 'PNG', x + 3, y + 11, includeQr ? 38 : 54, 16);
        if (includeQr && item.qrUrl) {
          pdf.addImage(item.qrUrl, 'PNG', x + 42, y + 11.5, 15, 15);
        }

        pdf.setFontSize(7);
        pdf.setTextColor(100, 116, 139);
        pdf.text(`SKU: ${item.product.sku}`, x + 3, y + 34);

        pdf.setFontSize(9);
        pdf.setTextColor(11, 59, 36);
        pdf.text(formatCurrency(item.product.sellingPrice), x + colWidth - 3, y + 34, { align: 'right' });
      });

      pdf.save(`milemarket_Barcode_Labels_${new Date().toISOString().slice(0, 10)}.pdf`);
      addToast(`Exported ${expanded.length} barcode labels to A4 PDF sheet.`, 'success');
    } catch (err) {
      console.error(err);
      addToast('Failed to export label PDF sheet.', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
      <div className="bg-white rounded-3xl max-w-3xl w-full shadow-2xl border border-slate-200 flex flex-col max-h-[90vh] overflow-hidden">
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-700/60 flex items-center justify-center text-emerald-200">
              <Tag className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base">Bulk Product Label & Barcode Printing</h3>
              <p className="text-xs text-slate-300">
                Select products and label quantities for 80mm thermal rolls or A4 sticker sheets
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={selectAllFiltered}
              className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 font-bold text-slate-700 cursor-pointer"
            >
              Select All ({products.length})
            </button>
            <button
              type="button"
              onClick={clearSelection}
              className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 font-semibold text-slate-600 cursor-pointer"
            >
              Clear
            </button>
            <label className="flex items-center gap-1.5 ml-2 font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={includeQr}
                onChange={e => setIncludeQr(e.target.checked)}
                className="accent-[#005B3A]"
              />
              <span>Include QR Code</span>
            </label>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPaperMode('A4_SHEET')}
              className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
                paperMode === 'A4_SHEET'
                  ? 'bg-[#005B3A] text-white'
                  : 'bg-white border border-slate-200 text-slate-600'
              }`}
            >
              A4 Grid Sheet (3×6)
            </button>
            <button
              type="button"
              onClick={() => setPaperMode('THERMAL_80')}
              className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
                paperMode === 'THERMAL_80'
                  ? 'bg-[#005B3A] text-white'
                  : 'bg-white border border-slate-200 text-slate-600'
              }`}
            >
              80mm Thermal Roll
            </button>
          </div>
        </div>

        <div className="p-4 overflow-y-auto divide-y divide-slate-100 flex-1">
          {products.map(p => {
            const count = selectedIds[p.id] || 0;
            const checked = count > 0;
            return (
              <div key={p.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <button
                  type="button"
                  onClick={() => toggleProduct(p.id)}
                  className="flex items-center gap-3 text-left flex-1 min-w-0 cursor-pointer"
                >
                  {checked ? (
                    <CheckSquare className="w-4 h-4 text-[#005B3A] flex-shrink-0" />
                  ) : (
                    <Square className="w-4 h-4 text-slate-300 flex-shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 truncate">{p.name}</div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {p.barcode || p.code} · SKU: {p.sku} · {formatCurrency(p.sellingPrice)}
                    </div>
                  </div>
                </button>

                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-slate-500 font-semibold">Copies:</span>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={count}
                    onChange={e => setCopies(p.id, Number(e.target.value) || 0)}
                    className="w-16 px-2 py-1 rounded-lg border border-slate-200 font-mono font-bold text-right text-slate-900"
                  />
                </div>
              </div>
            );
          })}
        </div>

        <div className="p-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-semibold text-slate-600 tabular-nums">
            Selected <span className="font-black text-slate-900">{selectedEntries.length}</span> products ·{' '}
            <span className="font-black text-[#005B3A]">{totalLabels}</span> total labels
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadPdfSheet}
              disabled={isExporting || totalLabels === 0}
              className="px-4 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <Download className="w-4 h-4 text-emerald-700" />
              <span>Download A4 PDF Sheet</span>
            </button>
            <button
              type="button"
              onClick={handlePrintLabels}
              disabled={isExporting || totalLabels === 0}
              className="px-4 py-2 rounded-xl bg-[#005B3A] hover:bg-[#00472D] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <Printer className="w-4 h-4" />
              <span>Print {totalLabels} Labels</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
