import React, { useRef, useState, useEffect } from 'react';
import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';
import { useErp } from '../../context/ErpContext';
import { Product } from '../../types/erp';
import { isValidEan13 } from '../../utils/barcodeValidator';
import {
  Barcode as BarcodeIcon,
  Printer,
  Download,
  X,
  RefreshCw
} from 'lucide-react';

interface ProductBarcodeModalProps {
  product: Product | null;
  isOpen: boolean;
  onClose: () => void;
}

export const ProductBarcodeModal: React.FC<ProductBarcodeModalProps> = ({
  product,
  isOpen,
  onClose
}) => {
  const { db, formatCurrency, language, addToast, generateProductBarcode } = useErp();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const qrCanvasRef = useRef<HTMLCanvasElement>(null);
  const [formatMode, setFormatMode] = useState<'AUTO' | 'EAN13' | 'CODE128'>('AUTO');
  const [copies, setCopies] = useState<number>(1);

  const barcodeValue = product?.barcode || product?.sku || product?.code || '2000000000017';
  const isEan13Capable = isValidEan13(barcodeValue);
  const resolvedFormat: 'EAN13' | 'CODE128' =
    formatMode === 'EAN13' && isEan13Capable
      ? 'EAN13'
      : formatMode === 'AUTO' && isEan13Capable
      ? 'EAN13'
      : 'CODE128';

  const qrPayload = product
    ? `MILE_PRODUCT|ID:${product.id}|SKU:${product.sku}|BARCODE:${barcodeValue}|CODE:${product.code}|PRICE:${product.sellingPrice}`
    : '';

  useEffect(() => {
    if (isOpen && product) {
      if (canvasRef.current) {
        try {
          JsBarcode(canvasRef.current, barcodeValue, {
            format: resolvedFormat,
            width: 2.1,
            height: 75,
            displayValue: true,
            font: 'monospace',
            fontSize: 14,
            margin: 10,
            background: '#ffffff',
            lineColor: '#0f172a'
          });
        } catch {
          // Fallback to CODE128 if value is non-EAN13
          try {
            JsBarcode(canvasRef.current, barcodeValue, {
              format: 'CODE128',
              width: 2.1,
              height: 75,
              displayValue: true,
              font: 'monospace',
              fontSize: 14,
              margin: 10,
              background: '#ffffff',
              lineColor: '#0f172a'
            });
          } catch (e) {
            console.error('JsBarcode error:', e);
          }
        }
      }

      if (qrCanvasRef.current) {
        QRCode.toCanvas(
          qrCanvasRef.current,
          qrPayload,
          {
            width: 140,
            margin: 1,
            color: { dark: '#0b3b24', light: '#ffffff' }
          },
          err => {
            if (err) console.error('QR render error:', err);
          }
        );
      }
    }
  }, [isOpen, product, barcodeValue, qrPayload, resolvedFormat]);

  if (!isOpen || !product) return null;

  const handleDownloadBarcodePng = () => {
    if (!canvasRef.current) return;
    const dataUrl = canvasRef.current.toDataURL('image/png');
    const link = document.createElement('a');
    link.download = `Barcode_${product.sku || product.code}.png`;
    link.href = dataUrl;
    link.click();
    addToast(language === 'sw' ? 'Msimbo wa Barcode umepakuliwa!' : 'Barcode PNG downloaded successfully!', 'success');
  };

  const handleDownloadQrPng = async () => {
    try {
      const dataUrl = await QRCode.toDataURL(qrPayload, {
        width: 500,
        margin: 2,
        color: { dark: '#0b3b24', light: '#ffffff' }
      });
      const link = document.createElement('a');
      link.download = `QR_${product.sku || product.code}.png`;
      link.href = dataUrl;
      link.click();
      addToast(language === 'sw' ? 'Msimbo wa QR umepakuliwa!' : 'QR Code PNG downloaded successfully!', 'success');
    } catch (err) {
      console.error(err);
      addToast('Failed to download QR code', 'error');
    }
  };

  const handleDownloadBoth = () => {
    handleDownloadBarcodePng();
    setTimeout(() => {
      handleDownloadQrPng();
    }, 400);
  };

  const handlePrintLabel = async () => {
    try {
      const barcodeDataUrl = canvasRef.current ? canvasRef.current.toDataURL('image/png') : '';
      const qrDataUrl = await QRCode.toDataURL(qrPayload, { width: 250, margin: 1 });
      const labelCount = Math.max(1, Math.min(50, copies || 1));

      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      document.body.appendChild(iframe);

      const frameDoc = iframe.contentWindow?.document;
      if (!frameDoc) {
        window.print();
        return;
      }

      const singleLabelHtml = `
        <div class="label-card">
          <div class="store">${db.settings.businessName}</div>
          <div class="name">${product.name}</div>
          <div class="codes-row">
            ${barcodeDataUrl ? `<img class="barcode-img" src="${barcodeDataUrl}" />` : ''}
            ${qrDataUrl ? `<img class="qr-img" src="${qrDataUrl}" />` : ''}
          </div>
          <div class="price-row">
            <span class="sku">SKU: ${product.sku} · ${resolvedFormat}</span>
            <span class="price">${formatCurrency(product.sellingPrice)}</span>
          </div>
        </div>
      `;

      frameDoc.open();
      frameDoc.write(`
        <!DOCTYPE html>
        <html>
          <head>
            <title>Product Label - ${product.name}</title>
            <style>
              @page { size: 80mm 60mm; margin: 2mm; }
              body {
                font-family: system-ui, -apple-system, sans-serif;
                margin: 0;
                padding: 4px;
                background: #fff;
                color: #0f172a;
              }
              .label-card {
                text-align: center;
                padding: 6px;
                page-break-after: always;
              }
              .label-card:last-child { page-break-after: auto; }
              .store { font-size: 10px; font-weight: 800; text-transform: uppercase; color: #0b3b24; letter-spacing: 0.4px; }
              .name { font-size: 12px; font-weight: 800; margin: 3px 0; }
              .codes-row { display: flex; align-items: center; justify-content: center; gap: 8px; margin: 4px 0; }
              .barcode-img { width: 155px; height: 55px; object-fit: contain; }
              .qr-img { width: 55px; height: 55px; object-fit: contain; }
              .price-row { display: flex; justify-content: space-between; align-items: center; margin-top: 4px; padding: 0 4px; font-weight: 800; }
              .sku { font-size: 9px; font-family: monospace; color: #64748b; }
              .price { color: #0b3b24; font-size: 13px; font-variant-numeric: tabular-nums; }
            </style>
          </head>
          <body>
            ${Array.from({ length: labelCount }).map(() => singleLabelHtml).join('')}
          </body>
        </html>
      `);
      frameDoc.close();

      setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => {
          document.body.removeChild(iframe);
        }, 1000);
      }, 250);
    } catch (e) {
      console.error(e);
      addToast('Failed to print product label', 'error');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
      <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 relative max-h-[90vh] overflow-y-auto">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 cursor-pointer p-1 rounded-full hover:bg-slate-100"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-4">
          <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-800 flex items-center justify-center border border-emerald-100">
            <BarcodeIcon className="w-6 h-6 text-emerald-700" />
          </div>
          <div>
            <h3 className="font-black text-slate-900 text-lg leading-tight">
              {language === 'sw' ? 'Msimbo wa Barcode & QR Code' : 'Barcode & QR Label Manager'}
            </h3>
            <p className="text-xs text-slate-500 font-mono mt-0.5">
              {product.name} · SKU: {product.sku}
            </p>
          </div>
        </div>

        {/* Format & Regenerate Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="font-bold text-slate-600">Symbology:</span>
            <button
              type="button"
              onClick={() => setFormatMode('AUTO')}
              className={`px-2 py-1 rounded-lg font-bold cursor-pointer ${
                formatMode === 'AUTO' ? 'bg-[#005B3A] text-white' : 'bg-white border border-slate-200 text-slate-600'
              }`}
            >
              Auto ({isEan13Capable ? 'EAN-13' : 'CODE-128'})
            </button>
            <button
              type="button"
              onClick={() => setFormatMode('CODE128')}
              className={`px-2 py-1 rounded-lg font-bold cursor-pointer ${
                formatMode === 'CODE128' ? 'bg-[#005B3A] text-white' : 'bg-white border border-slate-200 text-slate-600'
              }`}
            >
              CODE-128
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => generateProductBarcode(product.id, 'EAN13')}
              className="px-2.5 py-1 rounded-lg bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold flex items-center gap-1 cursor-pointer"
              title="Generate unique GS1 EAN-13 barcode"
            >
              <RefreshCw className="w-3 h-3" />
              <span>New EAN-13</span>
            </button>
            <button
              type="button"
              onClick={() => generateProductBarcode(product.id, 'CODE128')}
              className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 font-bold cursor-pointer"
              title="Generate unique CODE-128 alphanumeric code"
            >
              New CODE-128
            </button>
          </div>
        </div>

        {/* Previews Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
          <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80 text-center flex flex-col items-center justify-center">
            <span className="text-[10px] font-black uppercase text-slate-500 tracking-wider mb-2">
              Barcode ({resolvedFormat})
            </span>
            <div className="bg-white p-2.5 rounded-xl border border-slate-200 w-full flex items-center justify-center overflow-hidden">
              <canvas ref={canvasRef} className="max-w-full h-auto" />
            </div>
            <span className="text-xs font-mono font-bold text-slate-700 mt-2">{barcodeValue}</span>
          </div>

          <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80 text-center flex flex-col items-center justify-center">
            <span className="text-[10px] font-black uppercase text-slate-500 tracking-wider mb-2">
              QR Code (Smart POS)
            </span>
            <div className="bg-white p-2.5 rounded-xl border border-slate-200 inline-block">
              <canvas ref={qrCanvasRef} className="max-w-full h-auto" />
            </div>
            <span className="text-xs font-mono font-bold text-slate-700 mt-2 truncate max-w-[180px]">
              {formatCurrency(product.sellingPrice)}
            </span>
          </div>
        </div>

        {/* Print Copies */}
        <div className="flex items-center justify-between gap-3 mb-4 px-3 py-2 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs">
          <span className="font-bold text-emerald-950">Label Copies to Print:</span>
          <input
            type="number"
            min={1}
            max={50}
            value={copies}
            onChange={e => setCopies(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
            className="w-20 px-2.5 py-1 bg-white border border-emerald-300 rounded-lg font-mono font-bold text-right text-slate-900"
          />
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <button
            type="button"
            onClick={handleDownloadBarcodePng}
            className="py-2.5 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4 text-slate-500" />
            <span>Barcode PNG</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadQrPng}
            className="py-2.5 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4 text-slate-500" />
            <span>QR PNG</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadBoth}
            className="py-2.5 px-3 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4 text-emerald-700" />
            <span>Both PNG</span>
          </button>

          <button
            type="button"
            onClick={handlePrintLabel}
            className="py-2.5 px-3 bg-[#0B3B24] hover:bg-[#082d1c] text-white rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs"
          >
            <Printer className="w-4 h-4" />
            <span>Print ({copies})</span>
          </button>
        </div>
      </div>
    </div>
  );
};
