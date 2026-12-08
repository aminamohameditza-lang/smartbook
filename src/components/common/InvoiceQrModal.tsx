import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { useErp } from '../../context/ErpContext';
import { Order } from '../../types/erp';
import {
  QrCode,
  Printer,
  Download,
  X,
  FileText,
  CheckCircle2,
  Copy,
  Check,
  Receipt,
  Building,
  User
} from 'lucide-react';

interface InvoiceQrModalProps {
  order: Order | null;
  isOpen: boolean;
  onClose: () => void;
  onViewFullInvoice?: (order: Order) => void;
}

export const InvoiceQrModal: React.FC<InvoiceQrModalProps> = ({
  order,
  isOpen,
  onClose,
  onViewFullInvoice
}) => {
  const { db, formatCurrency, formatDateTime, language, addToast, setSelectedOrderForInvoice } = useErp();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [copiedPayload, setCopiedPayload] = useState(false);

  const qrPayload = order
    ? `INVOICE|ORDER:${order.number}|TOTAL:${order.total}|DATE:${order.createdAt}|STATUS:${order.status}`
    : '';

  useEffect(() => {
    if (isOpen && order && canvasRef.current) {
      QRCode.toCanvas(
        canvasRef.current,
        qrPayload,
        {
          width: 220,
          margin: 1.5,
          color: {
            dark: '#022c22',
            light: '#ffffff'
          }
        },
        err => {
          if (err) console.error('Error generating invoice QR:', err);
        }
      );
    }
  }, [isOpen, order, qrPayload]);

  if (!isOpen || !order) return null;

  const customer = db.customers.find(c => c.id === order.customerId);
  const branch = db.branches.find(b => b.id === order.branchId);

  const handleDownloadPng = async () => {
    try {
      const dataUrl = await QRCode.toDataURL(qrPayload, {
        width: 600,
        margin: 2,
        color: { dark: '#022c22', light: '#ffffff' }
      });
      const link = document.createElement('a');
      link.download = `Invoice_QR_${order.number}.png`;
      link.href = dataUrl;
      link.click();
      addToast(
        language === 'sw' ? 'Msimbo wa QR wa risiti umepakuliwa!' : 'Invoice QR code downloaded!',
        'success'
      );
    } catch (err) {
      console.error('Download error:', err);
    }
  };

  const handleCopyPayload = () => {
    navigator.clipboard.writeText(qrPayload);
    setCopiedPayload(true);
    addToast(language === 'sw' ? 'Data za risiti zimenakiliwa!' : 'Invoice verification data copied!', 'info');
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
              <Receipt className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-black text-sm sm:text-base">
                {language === 'sw' ? 'Msimbo wa QR wa Risiti / Ankara' : 'Customer Invoice QR Code'}
              </h3>
              <p className="text-xs text-emerald-200/80 font-mono">
                {order.number}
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

          {/* Invoice Summary Card */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-left space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-bold text-slate-800">{order.number}</span>
              <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase ${
                order.paymentStatus === 'Paid' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
              }`}>
                {order.paymentStatus || 'Paid'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Total Amount</span>
                <span className="font-black text-emerald-900 text-sm font-mono">
                  {formatCurrency(order.total)}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Customer</span>
                <span className="font-bold text-slate-800 truncate block">
                  {customer?.name || 'Walk-in Customer'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Payment Method</span>
                <span className="text-slate-700 font-semibold">{order.paymentMethod || 'Cash'}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Branch</span>
                <span className="text-slate-700 font-semibold">{branch?.name || 'Main Branch'}</span>
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="grid grid-cols-1 gap-2 text-xs">
            <button
              type="button"
              onClick={() => {
                if (onViewFullInvoice) {
                  onViewFullInvoice(order);
                } else {
                  setSelectedOrderForInvoice(order);
                }
                onClose();
              }}
              className="p-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>View Full Sales Invoice</span>
            </button>
          </div>

          {/* Utility Buttons: Copy & Download PNG */}
          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleCopyPayload}
              className="text-[11px] text-slate-500 hover:text-slate-800 font-semibold flex items-center gap-1 cursor-pointer"
            >
              {copiedPayload ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedPayload ? 'Copied' : 'Copy Verification'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPng}
              className="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download QR (PNG)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
