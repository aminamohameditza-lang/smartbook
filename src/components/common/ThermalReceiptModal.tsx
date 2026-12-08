import React, { useState, useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import { useErp } from '../../context/ErpContext';
import { Order } from '../../types/erp';
import { exportInvoicePdf } from '../../utils/pdfExport';
import { sendSingleSms } from '../../services/smsService';
import {
  Printer,
  X,
  CheckCircle2,
  Download,
  MessageSquare,
  RefreshCw,
  ShoppingBag,
  Share2,
  FileText,
  Mail,
  Sliders
} from 'lucide-react';
import { getWhatsAppShareUrl, getEmailShareData } from '../../utils/receiptSharing';

interface ThermalReceiptModalProps {
  order: Order | null;
  isOpen: boolean;
  onClose: () => void;
  autoPrint?: boolean;
  onOpenLayoutSelector?: () => void;
}

export const ThermalReceiptModal: React.FC<ThermalReceiptModalProps> = ({
  order,
  isOpen,
  onClose,
  autoPrint = true,
  onOpenLayoutSelector
}) => {
  const { db, formatCurrency, formatDateTime, language, activeBranchId, addToast } = useErp();
  const [smsSending, setSmsSending] = useState(false);
  const [printTriggered, setPrintTriggered] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [paperWidth, setPaperWidth] = useState<'80mm' | '58mm'>('80mm');
  const qrCanvasRef = useRef<HTMLCanvasElement>(null);

  // Reset print status whenever order changes or modal opens
  useEffect(() => {
    if (isOpen && order) {
      setPrintTriggered(false);
      setIsReady(false);
    }
  }, [isOpen, order?.id]);

  // Generate crisp Verification QR Code
  useEffect(() => {
    if (isOpen && order && qrCanvasRef.current) {
      const verifyData = `INVOICE|RECEIPT:${order.number}|TOTAL:${order.total}|TAX:${order.tax}|DATE:${order.createdAt}`;

      QRCode.toCanvas(
        qrCanvasRef.current,
        verifyData,
        {
          width: 104,
          margin: 1,
          color: {
            dark: '#000000',
            light: '#ffffff'
          }
        },
        error => {
          if (error) {
            console.error('Error generating receipt QR on thermal receipt:', error);
          } else {
            setIsReady(true);
          }
        }
      );
    }
  }, [isOpen, order, db.settings]);

  // Automatically trigger the browser print dialog specifically for 80mm thermal printers
  useEffect(() => {
    if (isOpen && order && autoPrint && !printTriggered && isReady) {
      const timer = setTimeout(() => {
        try {
          window.print();
          setPrintTriggered(true);
        } catch (e) {
          console.warn('Auto print trigger notice:', e);
        }
      }, 350);

      return () => clearTimeout(timer);
    }
  }, [isOpen, order, autoPrint, printTriggered, isReady]);

  if (!isOpen || !order) return null;

  const customer = db.customers.find(c => c.id === order.customerId);
  const branch = db.branches.find(b => b.id === order.branchId) || db.branches[0];

  const handleManualPrint = () => {
    setPrintTriggered(true);
    window.print();
  };

  const handleSendSms = async () => {
    const targetPhone = customer?.phone;
    if (!targetPhone) {
      addToast(
        language === 'sw'
          ? 'Mteja huyu hana nambari ya simu iliyosajiliwa.'
          : 'This customer has no registered phone number.',
        'warning'
      );
      return;
    }

    setSmsSending(true);
    try {
      const smsText = `${db.settings.businessName}: Asante kwa kununua! Risiti #${order.number}, Jumla: ${formatCurrency(order.total)}. Karibu tena!`;
      const res = await sendSingleSms(targetPhone, smsText);
      if (res.success) {
        addToast(
          language === 'sw'
            ? `Risiti ya SMS imetumwa kwa ${targetPhone}!`
            : `Receipt SMS sent to ${targetPhone}!`,
          'success'
        );
      } else {
        addToast(res.error || 'Failed to dispatch receipt SMS', 'error');
      }
    } catch (e: any) {
      addToast(e?.message || 'Error sending SMS', 'error');
    } finally {
      setSmsSending(false);
    }
  };

  const handleDownloadPdf = () => {
    const branchObj = db.branches.find(b => b.id === (order.branchId || activeBranchId));
    exportInvoicePdf(order, db.settings, branchObj ? branchObj.name : 'Main Store');
    addToast(
      language === 'sw' ? 'Risiti ya PDF imepakuliwa!' : `Receipt ${order.number} PDF downloaded!`,
      'success'
    );
  };

  const handleShareWhatsApp = () => {
    const branchObj = db.branches.find(b => b.id === (order.branchId || activeBranchId));
    const waUrl = getWhatsAppShareUrl(order, {
      businessName: db.settings.businessName,
      branchName: branchObj ? branchObj.name : 'Main Store',
      customerName: customer?.name || (order as any).customerName,
      customerPhone: customer?.phone || (order as any).customerPhone,
      customerEmail: customer?.email || (order as any).customerEmail,
      language
    });
    window.open(waUrl, '_blank');
  };

  const handleShareEmail = () => {
    const branchObj = db.branches.find(b => b.id === (order.branchId || activeBranchId));
    const emailData = getEmailShareData(order, {
      businessName: db.settings.businessName,
      branchName: branchObj ? branchObj.name : 'Main Store',
      customerName: customer?.name || (order as any).customerName,
      customerPhone: customer?.phone || (order as any).customerPhone,
      customerEmail: customer?.email || (order as any).customerEmail,
      language
    });
    window.location.href = emailData.mailtoUrl;
    addToast(
      language === 'sw'
        ? (emailData.isValidEmail
            ? `Barua pepe inafunguliwa kwa ${emailData.recipient}...`
            : 'Programu ya barua pepe inafunguliwa na risiti iliyoandaliwa...')
        : (emailData.isValidEmail
            ? `Opening email draft for ${emailData.recipient}...`
            : 'Opening default email application with receipt...'),
      'info'
    );
  };

  return (
    <div
      className="receipt-modal-backdrop fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto animate-fade-in"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="receipt-modal-card bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200 flex flex-col my-auto max-h-[96vh]">
        {/* Top Control Bar (Hidden during print) */}
        <div className="no-print px-4 sm:px-5 py-3 bg-[#00472D] text-white flex items-center justify-between gap-2 flex-shrink-0 border-b border-emerald-900 shadow-xs">
          <div className="flex items-center gap-2 min-w-0">
            <div className="min-w-0">
              <div className="font-bold text-xs sm:text-sm tracking-tight flex items-center gap-1.5 whitespace-nowrap">
                <span>{paperWidth} Thermal POS Receipt</span>
              </div>
              <div className="text-[10px] text-emerald-200 font-mono truncate">
                {order.number} · {order.saleSource || 'POS'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-shrink-0">
            <div className="flex items-center bg-emerald-950/60 p-0.5 rounded-lg border border-emerald-800">
              <button
                type="button"
                onClick={() => setPaperWidth('80mm')}
                className={`px-2 py-1 text-[10px] font-bold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  paperWidth === '80mm' ? 'bg-emerald-500 text-white' : 'text-emerald-200 hover:text-white'
                }`}
              >
                80mm
              </button>
              <button
                type="button"
                onClick={() => setPaperWidth('58mm')}
                className={`px-2 py-1 text-[10px] font-bold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  paperWidth === '58mm' ? 'bg-emerald-500 text-white' : 'text-emerald-200 hover:text-white'
                }`}
              >
                58mm
              </button>
            </div>

            {onOpenLayoutSelector && (
              <button
                type="button"
                onClick={onOpenLayoutSelector}
                className="flex items-center gap-1 px-2.5 py-1.5 bg-emerald-700 hover:bg-emerald-600 active:scale-95 text-white rounded-xl text-xs font-bold shadow-xs transition-all cursor-pointer"
                title={language === 'sw' ? 'Badili Muundo wa Risiti' : 'Select Layout / Customize'}
              >
                <Sliders className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{language === 'sw' ? 'Muundo' : 'Layout'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleManualPrint}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 active:scale-95 text-white rounded-xl text-xs font-black shadow-sm transition-all cursor-pointer whitespace-nowrap"
              title={`Print to ${paperWidth} Thermal Receipt Printer`}
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{language === 'sw' ? 'Chapa' : 'Print'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="text-emerald-300 hover:text-white p-1.5 rounded-xl hover:bg-emerald-900/80 transition-colors cursor-pointer"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Quick Action Ribbon (Hidden during print) */}
        <div className="no-print px-3 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-1.5 text-xs">
          <span className="text-[11px] font-semibold text-slate-600 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 inline" />
            {printTriggered
              ? (language === 'sw' ? 'Amri ya chapa imetumwa' : 'Print dialog triggered')
              : (language === 'sw' ? `Tayari kwa chapa ya ${paperWidth}` : `Ready for ${paperWidth} thermal print`)}
          </span>

          <div className="flex items-center gap-1">
            {/* Share WhatsApp */}
            <button
              type="button"
              onClick={handleShareWhatsApp}
              className="px-2 py-1 text-[11px] font-bold text-white bg-[#25D366] hover:bg-[#20BD5A] rounded-lg flex items-center gap-1 transition-colors cursor-pointer shadow-2xs"
              title="Share receipt via WhatsApp"
            >
              <Share2 className="w-3 h-3" />
              <span>WhatsApp</span>
            </button>

            {/* Share Email */}
            <button
              type="button"
              onClick={handleShareEmail}
              className="px-2 py-1 text-[11px] font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg flex items-center gap-1 transition-colors cursor-pointer shadow-2xs"
              title="Share receipt via Email"
            >
              <Mail className="w-3 h-3" />
              <span>Email</span>
            </button>

            {/* Send SMS */}
            <button
              type="button"
              onClick={handleSendSms}
              disabled={smsSending}
              className="px-2 py-1 text-[11px] font-bold text-emerald-800 bg-emerald-100 hover:bg-emerald-200 rounded-lg flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
              title="Send SMS receipt to customer"
            >
              {smsSending ? <RefreshCw className="w-3 h-3 animate-spin" /> : <MessageSquare className="w-3 h-3" />}
              <span>SMS</span>
            </button>

            {/* Download PDF */}
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="px-2 py-1 text-[11px] font-bold text-slate-700 bg-slate-200/80 hover:bg-slate-200 rounded-lg flex items-center gap-1 transition-colors cursor-pointer"
              title="Download vector PDF"
            >
              <FileText className="w-3 h-3 text-emerald-700" />
              <span>PDF</span>
            </button>
          </div>
        </div>

        {/* ============================================================== */}
        {/* PRINTABLE AREA: Adheres strictly to .thermal-receipt-print     */}
        {/* ============================================================== */}
        <div className="printable-area flex-1 overflow-y-auto bg-slate-100/60 p-3 sm:p-5 scrollbar-thin">
          <div
            className={`thermal-receipt-paper p-3 sm:p-4 mx-auto select-text ${
              paperWidth === '58mm'
                ? 'thermal-receipt-print-58mm max-w-[235px] text-[8.5px]'
                : 'thermal-receipt-print max-w-[330px] text-[10px]'
            }`}
          >
            {/* Header with Official Information */}
            <div className="text-center border-b-2 border-dashed border-black pb-2.5 space-y-0.5">
              {db.settings.businessLogo && (
                <div className="flex justify-center mb-1.5">
                  <img src={db.settings.businessLogo} alt="Company Logo" className="max-h-12 max-w-[100px] object-contain" />
                </div>
              )}
              <div className="font-black text-[11px] uppercase tracking-wider text-black">
                {order.status === 'Refunded' ? 'CREDIT NOTE / REFUND RECEIPT' : 'OFFICIAL SALES RECEIPT'}
              </div>
              <h2 className="text-sm sm:text-base font-black text-black pt-0.5 tracking-tight uppercase">
                {db.settings.businessName}
              </h2>
              <div className="text-[9px] text-black leading-tight">
                {branch ? `${branch.name} · ${branch.address}, ${branch.city}` : db.settings.businessAddress}
              </div>
              <div className="text-[9px] text-black">
                Tel: {branch?.phone || db.settings.businessPhone}
              </div>
            </div>

            {/* Transaction Metadata */}
            <div className="border-b-2 border-dashed border-black py-2 text-[9px] space-y-0.5 text-black">
              <div className="flex justify-between">
                <span className="font-medium">RECEIPT NO:</span>
                <span className="font-bold font-mono tabular-nums">{order.number}</span>
              </div>
              <div className="flex justify-between">
                <span className="font-medium">CHANNEL:</span>
                <span className="font-bold uppercase">{order.saleSource || 'POS'}</span>
              </div>
              <div className="flex justify-between">
                <span className="font-medium">DATE / TIME:</span>
                <span className="font-bold tabular-nums">{formatDateTime(order.createdAt)}</span>
              </div>
              <div className="flex justify-between">
                <span className="font-medium">CASHIER / STAFF:</span>
                <span className="font-bold truncate max-w-[150px]">{order.cashierName || branch?.managerName || 'POS Terminal'}</span>
              </div>
              <div className="flex justify-between">
                <span className="font-medium">PAYMENT:</span>
                <span className="font-bold uppercase">
                  {order.paymentMethod || 'Cash'} ({(order.status === 'Refunded' ? 'REFUNDED' : order.paymentStatus || 'PAID').toUpperCase()})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="font-medium">CUSTOMER:</span>
                <span className="font-bold truncate max-w-[150px]">{customer ? customer.name : 'Walk-in Customer'}</span>
              </div>
              {customer?.phone && (
                <div className="flex justify-between">
                  <span className="font-medium">CUSTOMER TEL:</span>
                  <span className="font-bold tabular-nums">{customer.phone}</span>
                </div>
              )}
              {customer?.tinNumber && (
                <div className="flex justify-between">
                  <span className="font-medium">CUSTOMER TIN:</span>
                  <span className="font-bold tabular-nums">{customer.tinNumber}</span>
                </div>
              )}
            </div>

            {/* Items List */}
            <div className="border-b-2 border-dashed border-black py-2">
              <div className="font-bold text-[9px] uppercase text-black grid grid-cols-12 pb-1 border-b border-black">
                <span className="col-span-6">ITEM / QTY</span>
                <span className="col-span-3 text-right">PRICE</span>
                <span className="col-span-3 text-right">TOTAL</span>
              </div>
              <div className="divide-y divide-dotted divide-slate-400 pt-1 space-y-1">
                {order.items.map((item, idx) => (
                  <div key={idx} className="grid grid-cols-12 items-start text-[9px] text-black pt-1">
                    <div className="col-span-6 pr-1">
                      <div className="font-bold text-black truncate">{item.name}</div>
                      <div className="text-[8px] text-black tabular-nums">
                        {item.quantity} x {formatCurrency(item.price)}
                        {item.itemDiscount && item.itemDiscount > 0 ? (
                          <span className="text-black font-bold ml-1"> (Disc: -{formatCurrency(item.itemDiscount)})</span>
                        ) : null}
                      </div>
                    </div>
                    <div className="col-span-3 text-right text-black tabular-nums">{formatCurrency(item.price)}</div>
                    <div className="col-span-3 text-right font-bold text-black tabular-nums">{formatCurrency(item.price * item.quantity)}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Totals & Payment Breakdown */}
            <div className="space-y-1 text-[10px] border-b-2 border-dashed border-black py-2 text-black tabular-nums">
              <div className="flex justify-between text-black">
                <span>SUBTOTAL (Net):</span>
                <span>{formatCurrency(order.subtotal)}</span>
              </div>
              {order.discount > 0 && (
                <div className="flex justify-between text-black">
                  <span>DISCOUNT (Punguzo):</span>
                  <span>-{formatCurrency(order.discount)}</span>
                </div>
              )}
              {order.tax > 0 && (
                <div className="flex justify-between text-black">
                  <span>VAT:</span>
                  <span>{formatCurrency(order.tax)}</span>
                </div>
              )}
              <div className="flex justify-between text-[12px] font-black text-black pt-1 border-t-2 border-black">
                <span>TOTAL (TZS):</span>
                <span>{formatCurrency(order.total)}</span>
              </div>

              {order.paymentsBreakdown && order.paymentsBreakdown.length > 0 && (
                <div className="pt-1.5 mt-1 border-t border-dotted border-black space-y-0.5 text-[8.5px]">
                  <div className="font-bold uppercase">PAYMENT DETAILS:</div>
                  {order.paymentsBreakdown.map((split, sIdx) => (
                    <div key={sIdx} className="flex justify-between gap-2">
                      <span className="truncate">
                        {split.method}
                        {split.reference ? ` (${split.reference})` : ''}
                        {split.verificationStatus === 'Pending Verification' ? ' [PENDING]' : ''}
                      </span>
                      <span className="font-bold flex-shrink-0">{formatCurrency(split.amount)}</span>
                    </div>
                  ))}
                </div>
              )}

              {order.cashTendered !== undefined && order.cashTendered > 0 && (
                <div className="pt-1 border-t border-dotted border-black space-y-0.5 text-[9px]">
                  <div className="flex justify-between">
                    <span>CASH TENDERED:</span>
                    <span className="font-bold">{formatCurrency(order.cashTendered)}</span>
                  </div>
                  <div className="flex justify-between font-black">
                    <span>CHANGE DUE:</span>
                    <span>{formatCurrency(order.changeDue || 0)}</span>
                  </div>
                </div>
              )}
            </div>

            {/* QR Code Verification Stamp */}
            <div className="text-center pt-2 space-y-1">
              <div className="inline-block bg-white p-1 border border-black rounded-xs">
                <canvas ref={qrCanvasRef}></canvas>
              </div>
              <div className="text-[8px] text-black leading-tight">
                Receipt Verification<br />
                Order ID: {order.number}
              </div>
            </div>

            {/* Footer Blessing & Receipt Cut Line */}
            <div className="text-center pt-2.5 border-t-2 border-dashed border-black space-y-0.5 text-[9px] text-black">
              <div className="font-black uppercase tracking-wide">
                ASANTE KWA KUNUNUA NASI - KARIBU TENA!
              </div>
              <div className="text-[8px] text-black">
                Smart Business POS · milemarket
              </div>
              <div className="text-[7.5px] text-black tracking-widest pt-1 font-mono">
                - - - - - - - - CUT HERE - - - - - - - -
              </div>
            </div>
          </div>
        </div>

        {/* Modal Bottom Footer Actions (Hidden during print) */}
        <div className="no-print p-3 bg-white border-t border-slate-200 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl transition-colors cursor-pointer text-center"
          >
            {language === 'sw' ? 'Funga / Mauzo Mapya' : 'Close / New Sale'}
          </button>

          <button
            type="button"
            onClick={handleManualPrint}
            className="flex-1 px-4 py-2 bg-[#005B3A] hover:bg-[#00472D] text-white font-black text-xs rounded-xl shadow-md transition-all cursor-pointer flex items-center justify-center gap-1.5"
          >
            <Printer className="w-4 h-4" />
            <span>{language === 'sw' ? `Chapa Tena (${paperWidth})` : `Print Receipt (${paperWidth})`}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
