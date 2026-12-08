import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { useErp } from '../../context/ErpContext';
import { Product } from '../../types/erp';
import {
  QrCode,
  Printer,
  Download,
  X,
  ShoppingCart,
  Warehouse,
  CheckCircle2,
  Tag,
  Copy,
  Check
} from 'lucide-react';

interface ProductQrModalProps {
  product: Product | null;
  isOpen: boolean;
  onClose: () => void;
  onAddToCart?: (product: Product) => void;
  onAdjustStock?: (product: Product) => void;
}

export const ProductQrModal: React.FC<ProductQrModalProps> = ({
  product,
  isOpen,
  onClose,
  onAddToCart,
  onAdjustStock
}) => {
  const { db, formatCurrency, language, addToast, setCurrentPage } = useErp();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [copiedPayload, setCopiedPayload] = useState(false);

  // Generate structured QR Payload for the product
  const qrPayload = product
    ? `MILE_PRODUCT|ID:${product.id}|SKU:${product.sku}|CODE:${product.code}|PRICE:${product.sellingPrice}|NAME:${product.name}`
    : '';

  useEffect(() => {
    if (isOpen && product && canvasRef.current) {
      QRCode.toCanvas(
        canvasRef.current,
        qrPayload,
        {
          width: 220,
          margin: 1.5,
          color: {
            dark: '#022c22', // deep emerald
            light: '#ffffff'
          }
        },
        err => {
          if (err) console.error('Error generating product QR:', err);
        }
      );
    }
  }, [isOpen, product, qrPayload]);

  if (!isOpen || !product) return null;

  const category = db.categories.find(c => c.id === product.categoryId);
  const branch = db.branches.find(b => b.id === product.branchId);

  const handleDownloadPng = async () => {
    try {
      const dataUrl = await QRCode.toDataURL(qrPayload, {
        width: 600,
        margin: 2,
        color: { dark: '#022c22', light: '#ffffff' }
      });
      const link = document.createElement('a');
      link.download = `QR_${product.sku || product.code}_${product.name.replace(/[^a-zA-Z0-9]/g, '_')}.png`;
      link.href = dataUrl;
      link.click();
      addToast(
        language === 'sw' ? 'Msimbo wa QR umepakuliwa!' : 'Product QR code PNG downloaded!',
        'success'
      );
    } catch (err) {
      console.error('Download error:', err);
    }
  };

  const handlePrintLabel = () => {
    QRCode.toDataURL(qrPayload, { width: 280, margin: 1 }, (err, url) => {
      if (err) return;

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

      frameDoc.open();
      frameDoc.write(`
        <!DOCTYPE html>
        <html>
          <head>
            <title>Price Tag Label - ${product.name}</title>
            <style>
              @page { size: 58mm 40mm; margin: 2mm; }
              body {
                font-family: system-ui, -apple-system, sans-serif;
                margin: 0;
                padding: 4px;
                color: #0f172a;
                text-align: center;
              }
              .store-name {
                font-size: 11px;
                font-weight: 900;
                text-transform: uppercase;
                letter-spacing: 0.5px;
                color: #064e3b;
              }
              .product-name {
                font-size: 12px;
                font-weight: 800;
                margin: 2px 0;
                line-height: 1.1;
                display: -webkit-box;
                -webkit-line-clamp: 2;
                -webkit-box-orient: vertical;
                overflow: hidden;
              }
              .qr-container {
                display: flex;
                align-items: center;
                justify-content: center;
                gap: 8px;
                margin: 4px 0;
              }
              .qr-img {
                width: 75px;
                height: 75px;
              }
              .price-block {
                text-align: left;
              }
              .sku {
                font-size: 9px;
                font-family: monospace;
                color: #64748b;
              }
              .price {
                font-size: 15px;
                font-weight: 900;
                color: #022c22;
              }
              .currency {
                font-size: 9px;
                font-weight: bold;
              }
              .footer {
                font-size: 8px;
                color: #94a3b8;
                border-top: 1px dashed #cbd5e1;
                padding-top: 2px;
                margin-top: 2px;
              }
            </style>
          </head>
          <body>
            <div class="store-name">${db.settings.businessName}</div>
            <div class="product-name">${product.name}</div>
            <div class="qr-container">
              <img class="qr-img" src="${url}" alt="Product QR" />
              <div class="price-block">
                <div class="sku">${product.code} · ${product.sku}</div>
                <div class="price"><span class="currency">TZS </span>${product.sellingPrice.toLocaleString()}</div>
                <div class="sku">${category?.name || 'General'}</div>
              </div>
            </div>
            <div class="footer">Scan to Add to POS · milemarket · Smart Business</div>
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
    });
  };

  const handleCopyPayload = () => {
    navigator.clipboard.writeText(qrPayload);
    setCopiedPayload(true);
    addToast(language === 'sw' ? 'Data za QR zimenakiliwa!' : 'QR Code payload copied!', 'info');
    setTimeout(() => setCopiedPayload(false), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fade-in"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200 flex flex-col my-auto">
        {/* Header */}
        <div className="px-6 py-4 bg-emerald-950 text-white flex items-center justify-between border-b border-emerald-900">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-700/60 border border-emerald-500/40 flex items-center justify-center text-emerald-300">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-black text-sm sm:text-base">
                {language === 'sw' ? 'Msimbo wa QR wa Bidhaa' : 'Product Quick QR Code'}
              </h3>
              <p className="text-xs text-emerald-200/80 font-mono">
                {product.code} · {product.sku}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-emerald-300 hover:text-white rounded-xl hover:bg-emerald-900/60 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 text-center">
          {/* QR Code Container */}
          <div className="inline-block p-3 bg-white border-2 border-emerald-900/20 rounded-3xl shadow-lg shadow-emerald-950/5 relative group">
            <canvas ref={canvasRef} className="rounded-xl mx-auto block max-w-full" />
            <div className="absolute inset-0 bg-emerald-950/5 rounded-2xl pointer-events-none" />
          </div>

          {/* Product Details Card */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-left space-y-2">
            <div className="font-extrabold text-slate-900 text-sm leading-snug">
              {product.name}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Selling Price</span>
                <span className="font-black text-emerald-900 text-sm font-mono">
                  {formatCurrency(product.sellingPrice)}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Stock Available</span>
                <span className={`font-bold ${
                  product.quantity <= 0
                    ? 'text-red-600'
                    : product.quantity <= product.minStock
                    ? 'text-amber-600'
                    : 'text-slate-800'
                }`}>
                  {product.quantity} {product.unit}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Category</span>
                <span className="text-slate-700 font-semibold">{category?.name || 'Standard'}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Location</span>
                <span className="text-slate-700 font-semibold">{branch?.name || 'All Branches'}</span>
              </div>
            </div>
          </div>

          {/* Quick Action Buttons for POS and Inventory */}
          <div className="grid grid-cols-2 gap-2 text-xs">
            <button
              type="button"
              onClick={() => {
                if (onAddToCart) {
                  onAddToCart(product);
                  onClose();
                } else {
                  setCurrentPage('sales');
                  onClose();
                  addToast(`Navigate to POS to sell ${product.name}`, 'info');
                }
              }}
              className="p-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs"
            >
              <ShoppingCart className="w-3.5 h-3.5" />
              <span>Add to POS Cart</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (onAdjustStock) {
                  onAdjustStock(product);
                  onClose();
                } else {
                  setCurrentPage('inventory');
                  onClose();
                  addToast(`Navigate to Inventory to adjust stock for ${product.name}`, 'info');
                }
              }}
              className="p-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Warehouse className="w-3.5 h-3.5" />
              <span>Adjust Inventory</span>
            </button>
          </div>

          {/* Utility Buttons: Print Label & Download PNG */}
          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleCopyPayload}
              className="text-[11px] text-slate-500 hover:text-slate-800 font-semibold flex items-center gap-1 cursor-pointer"
            >
              {copiedPayload ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedPayload ? 'Copied' : 'Copy Payload'}</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadPng}
                className="px-3 py-1.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>PNG</span>
              </button>

              <button
                type="button"
                onClick={handlePrintLabel}
                className="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Tag Label</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
