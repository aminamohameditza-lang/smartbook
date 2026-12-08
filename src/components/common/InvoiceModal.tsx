import React, { useState, useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import { useErp } from '../../context/ErpContext';
import { Order } from '../../types/erp';
import { exportInvoicePdf } from '../../utils/pdfExport';
import { sendSingleSms } from '../../services/smsService';
import { Printer, X, CheckCircle2, FileText, Receipt, Download, MessageSquare, RefreshCw, Copy, Check, Share2, Sparkles, Mail } from 'lucide-react';
import { CrdbStyleReceipt, ReceiptBrandType } from './CrdbStyleReceipt';
import { toPng } from 'html-to-image';
import { generateReceiptSummaryText, getWhatsAppShareUrl, getEmailShareData } from '../../utils/receiptSharing';

interface InvoiceModalProps {
  order: Order | null;
  onClose: () => void;
  autoPrint?: boolean;
}

export const InvoiceModal: React.FC<InvoiceModalProps> = ({ order, onClose, autoPrint = false }) => {
  const { db, formatCurrency, formatDateTime, language, activeBranchId, addToast } = useErp();
  const [printFormat, setPrintFormat] = useState<'thermal80mm' | 'a4' | 'crdb'>('crdb');
  const [crdbBrand, setCrdbBrand] = useState<ReceiptBrandType>('crdb');
  const [crdbCopied, setCrdbCopied] = useState(false);
  const [crdbDownloading, setCrdbDownloading] = useState(false);
  const crdbCardRef = useRef<HTMLDivElement>(null);
  const [smsSending, setSmsSending] = useState(false);
  const [autoPrinted, setAutoPrinted] = useState(false);
  const qrCanvasRef = useRef<HTMLCanvasElement>(null);

  // Auto-trigger browser print dialog for 80mm thermal receipt when requested
  useEffect(() => {
    if (order && (autoPrint || printFormat === 'thermal80mm') && !autoPrinted) {
      const timer = setTimeout(() => {
        try {
          window.print();
          setAutoPrinted(true);
        } catch (e) {
          console.warn('Auto print trigger notice:', e);
        }
      }, 450); // Allow QR canvas & fonts 450ms to render cleanly

      return () => clearTimeout(timer);
    }
  }, [order, autoPrint, autoPrinted, printFormat]);

  useEffect(() => {
    if (order) {
      setAutoPrinted(false);
    }
  }, [order?.id, autoPrint]);

  useEffect(() => {
    if (order && qrCanvasRef.current) {
      const verifyData = `INVOICE|RECEIPT:${order.number}|TOTAL:${order.total}|TAX:${order.tax}|DATE:${order.createdAt}`;

      QRCode.toCanvas(
        qrCanvasRef.current,
        verifyData,
        {
          width: printFormat === 'thermal80mm' ? 104 : 130,
          margin: 1,
          color: {
            dark: '#000000',
            light: '#ffffff'
          }
        },
        error => {
          if (error) console.error('Error generating receipt QR:', error);
        }
      );
    }
  }, [order, db.settings, printFormat]);

  if (!order) return null;

  const customer = db.customers.find(c => c.id === order.customerId);
  const branch = db.branches.find(b => b.id === order.branchId) || db.branches[0];

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPdf = () => {
    try {
      const branchObj = db.branches.find(b => b.id === (order.branchId || activeBranchId));
      exportInvoicePdf(order, db.settings, branchObj ? branchObj.name : 'Dar es Salaam Flagship - HQ');
      addToast(
        language === 'sw' ? 'Risiti ya PDF imepakuliwa!' : `Invoice ${order.number} PDF downloaded!`,
        'success'
      );
    } catch (e) {
      console.error('PDF generation error:', e);
      addToast('Failed to generate PDF', 'error');
    }
  };

  const handleShareWhatsApp = () => {
    const branchObj = db.branches.find(b => b.id === (order.branchId || activeBranchId));
    const waUrl = getWhatsAppShareUrl(order, {
      businessName: db.settings.businessName,
      branchName: branchObj ? branchObj.name : 'Dar es Salaam Flagship - HQ',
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
      branchName: branchObj ? branchObj.name : 'Dar es Salaam Flagship - HQ',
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
      className="receipt-modal-backdrop fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fade-in"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`receipt-modal-card bg-white rounded-2xl shadow-2xl w-full overflow-hidden border border-slate-200 flex flex-col my-auto max-h-[94vh] ${
        printFormat === 'thermal80mm' ? 'max-w-lg' : 'max-w-2xl'
      }`}>
        {/* Top Control Bar (Hidden during print) */}
        <div className="no-print px-4 sm:px-5 py-3.5 bg-emerald-950 text-white flex flex-wrap items-center justify-between gap-2 flex-shrink-0 border-b border-emerald-900">
          <div className="flex items-center gap-2">
            <span className="font-bold text-xs sm:text-sm">
              {language === 'sw' ? 'Hakiki Risiti ya Mauzo' : 'Official Sales Receipt'}
            </span>
            <span className="text-[11px] bg-emerald-900/90 text-emerald-200 font-mono px-2 py-0.5 rounded">
              {order.number}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {/* Format Toggle Pill */}
            <div className="flex items-center bg-emerald-900 p-0.5 rounded-xl border border-emerald-800 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setPrintFormat('crdb')}
                className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer flex items-center gap-1 ${
                  printFormat === 'crdb' ? 'bg-emerald-600 text-white shadow-2xs' : 'text-emerald-300 hover:text-white'
                }`}
                title="CRDB Bank Ticket Style Receipt"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>CRDB Style</span>
              </button>
              <button
                type="button"
                onClick={() => setPrintFormat('thermal80mm')}
                className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer flex items-center gap-1 ${
                  printFormat === 'thermal80mm' ? 'bg-emerald-600 text-white shadow-2xs' : 'text-emerald-300 hover:text-white'
                }`}
                title="80mm Thermal Receipt Printer Mode"
              >
                <Receipt className="w-3.5 h-3.5" />
                <span>80mm POS</span>
              </button>
              <button
                type="button"
                onClick={() => setPrintFormat('a4')}
                className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer flex items-center gap-1 ${
                  printFormat === 'a4' ? 'bg-emerald-600 text-white shadow-2xs' : 'text-emerald-300 hover:text-white'
                }`}
                title="A4 Standard Invoice Mode"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>A4 Invoice</span>
              </button>
            </div>

            
            {/* WhatsApp Share Button */}
            <button
              onClick={handleShareWhatsApp}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-[#25D366] hover:bg-[#20BD5A] text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer"
              title="Share formatted receipt summary to WhatsApp"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>WhatsApp</span>
            </button>

            {/* Email Share Button */}
            <button
              onClick={handleShareEmail}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer"
              title="Open default email application with prefilled receipt"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>Email</span>
            </button>

            {/* SMS Dispatch Button */}
            <button
              disabled={smsSending}
              onClick={async () => {
                const targetPhone = customer?.phone;
                if (!targetPhone) {
                  addToast(
                    language === 'sw'
                      ? 'Mteja huyu hana namba ya simu iliyosajiliwa.'
                      : 'This customer has no phone number on record.',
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
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-900 hover:bg-emerald-800 text-emerald-200 hover:text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
              title="Send Receipt SMS to customer"
            >
              {smsSending ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <MessageSquare className="w-3.5 h-3.5" />}
              <span>{smsSending ? 'SMS...' : 'SMS'}</span>
            </button>

            {/* PDF Download Button */}
            <button
              onClick={handleDownloadPdf}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-800 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer"
              title="Download vector PDF file"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>PDF</span>
            </button>

            {/* Print Button */}
            <button
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer"
              title="Print receipt on connected printer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{language === 'sw' ? 'Chapa' : 'Print'}</span>
            </button>
            <button
              onClick={onClose}
              className="text-emerald-300 hover:text-white p-1 rounded-lg hover:bg-emerald-900 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Receipt Body */}
        <div className={`printable-area flex-1 overflow-y-auto ${
          printFormat === 'crdb' ? 'bg-[#E5ECE8] p-3 sm:p-5' : (printFormat === 'thermal80mm' ? 'bg-slate-100/60 p-3 sm:p-5' : 'bg-white p-6 sm:p-8 text-sm')
        } scrollbar-thin`}>
          {printFormat === 'crdb' ? (
            /* ================= OFFICIAL CRDB / BANK TICKET FORMAT ================= */
            <div className="space-y-4 max-w-md mx-auto">
              {/* Brand Selector Toolbar */}
              <div className="no-print flex flex-wrap items-center justify-between gap-1.5 pb-1">
                <span className="text-[11px] font-bold text-slate-600">
                  {language === 'sw' ? 'Mtindo wa Benki / Mtoa Huduma:' : 'Bank / Operator Style:'}
                </span>
                <div className="flex flex-wrap gap-1">
                  {(['crdb', 'nmb', 'mpesa', 'halotel', 'tigo', 'airtel', 'store'] as ReceiptBrandType[]).map(b => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => setCrdbBrand(b)}
                      className={`text-[10px] font-bold px-2 py-0.5 rounded transition-all cursor-pointer ${
                        crdbBrand === b
                          ? 'bg-emerald-800 text-white shadow-2xs'
                          : 'bg-white/80 text-slate-700 hover:bg-white border border-slate-200'
                      }`}
                    >
                      {b.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>

              {/* The Receipt */}
              <CrdbStyleReceipt
                order={order}
                customer={customer}
                branch={branch}
                businessName={db.settings.businessName}
                brand={crdbBrand}
                language={language}
                receiptContainerRef={crdbCardRef}
              />

              {/* Quick Copy Action Bar */}
              <div className="no-print space-y-2 pt-2">
                <button
                  type="button"
                  onClick={async () => {
                    const text = generateReceiptSummaryText(order, {
                      businessName: db.settings.businessName,
                      branchName: branch?.name,
                      customerName: customer?.name || (order as any).customerName,
                      customerPhone: customer?.phone || (order as any).customerPhone,
                      customerEmail: customer?.email || (order as any).customerEmail,
                      referenceCode: order.id && order.id.length >= 16 ? order.id.replace(/-/g, '').slice(0, 16).toLowerCase() : order.number,
                      language,
                      brandTitle: crdbBrand.toUpperCase()
                    });
                    await navigator.clipboard.writeText(text);
                    setCrdbCopied(true);
                    addToast('Receipt text copied! Ready to paste into WhatsApp/Email', 'success');
                    setTimeout(() => setCrdbCopied(false), 2000);
                  }}
                  className="w-full py-2.5 px-3 bg-[#005B3A] hover:bg-[#00472D] text-white rounded-xl font-bold text-xs flex items-center justify-center gap-2 cursor-pointer shadow-xs transition-colors"
                >
                  {crdbCopied ? <Check className="w-4 h-4 text-emerald-300" /> : <Copy className="w-4 h-4" />}
                  <span>{crdbCopied ? 'IMENAKILIWA! (Ready to Paste)' : 'NAKILI MAANDISHI YA RISITI (Copy Text)'}</span>
                </button>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={handleShareWhatsApp}
                    className="py-2 px-3 bg-[#25D366] hover:bg-[#20BD5A] text-white rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                    title="Share receipt via WhatsApp"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>WhatsApp</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleShareEmail}
                    className="py-2 px-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                    title="Share receipt via Email"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>Email</span>
                  </button>

                  <button
                    type="button"
                    disabled={crdbDownloading}
                    onClick={async () => {
                      if (!crdbCardRef.current) return;
                      try {
                        setCrdbDownloading(true);
                        const url = await toPng(crdbCardRef.current, { cacheBust: true, pixelRatio: 2, backgroundColor: '#ffffff' });
                        const link = document.createElement('a');
                        link.download = `Receipt_${crdbBrand.toUpperCase()}_${order.number}.png`;
                        link.href = url;
                        link.click();
                        addToast('Receipt PNG downloaded!', 'success');
                      } catch {
                        addToast('Failed to export image', 'error');
                      } finally {
                        setCrdbDownloading(false);
                      }
                    }}
                    className="py-2 px-3 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs"
                    title="Download PNG Image"
                  >
                    {crdbDownloading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                    <span>PNG</span>
                  </button>
                </div>
              </div>
            </div>
          ) : printFormat === 'thermal80mm' ? (
            /* ================= 80MM THERMAL POS FORMAT ================= */
            <div className="thermal-receipt-paper thermal-receipt-print p-3 sm:p-4 mx-auto select-text text-black">
              {/* Header with Official Information */}
              <div className="text-center border-b-2 border-dashed border-black pb-3 space-y-1">
                <div className="font-black text-[12px] uppercase tracking-wider text-black">
                  OFFICIAL SALES RECEIPT
                </div>
                <h2 className="text-base font-black text-black pt-0.5 tracking-tight">
                  {db.settings.businessName}
                </h2>
                <div className="text-[10px] text-black">
                  {branch ? `${branch.name} · ${branch.address}, ${branch.city}` : db.settings.businessAddress}
                </div>
                <div className="text-[10px] text-black">
                  Tel: {branch?.phone || db.settings.businessPhone}
                </div>
              </div>

              {/* Transaction Metadata */}
              <div className="border-b-2 border-dashed border-black pb-2.5 text-[10px] space-y-0.5 text-black">
                <div className="flex justify-between">
                  <span className="font-medium">Receipt No:</span>
                  <span className="font-bold">{order.number}</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-medium">Date/Time:</span>
                  <span className="font-bold">{formatDateTime(order.createdAt)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-medium">Cashier / Staff:</span>
                  <span className="font-bold">{branch?.managerName || 'POS Terminal 01'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-medium">Payment Method:</span>
                  <span className="font-bold uppercase">{order.paymentMethod || 'Cash'} ({order.paymentStatus})</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-medium">Customer:</span>
                  <span className="font-bold truncate max-w-[170px]">{customer ? customer.name : 'Walk-in Customer'}</span>
                </div>
                {customer?.phone && (
                  <div className="flex justify-between">
                    <span className="font-medium">Customer Tel:</span>
                    <span className="font-bold">{customer.phone}</span>
                  </div>
                )}
                {customer?.tinNumber && (
                  <div className="flex justify-between">
                    <span className="font-medium">Customer TIN:</span>
                    <span className="font-bold">{customer.tinNumber}</span>
                  </div>
                )}
              </div>

              {/* Items List */}
              <div className="border-b-2 border-dashed border-black pb-3">
                <div className="font-bold text-[10px] uppercase text-black grid grid-cols-12 pb-1 border-b border-black">
                  <span className="col-span-6">ITEM / QTY</span>
                  <span className="col-span-3 text-right">PRICE</span>
                  <span className="col-span-3 text-right">TOTAL</span>
                </div>
                <div className="divide-y divide-dotted divide-slate-400 pt-1 space-y-1.5">
                  {order.items.map((item, idx) => (
                    <div key={idx} className="grid grid-cols-12 items-start text-[10px] text-black pt-1">
                      <div className="col-span-6 pr-1">
                        <div className="font-bold text-black truncate">{item.name}</div>
                        <div className="text-[9px] text-black">
                          {item.quantity} x {formatCurrency(item.price)}
                          {item.itemDiscount && item.itemDiscount > 0 ? (
                            <span className="text-black font-bold ml-1"> (Disc: -{formatCurrency(item.itemDiscount)})</span>
                          ) : null}
                        </div>
                      </div>
                      <div className="col-span-3 text-right text-black">{formatCurrency(item.price)}</div>
                      <div className="col-span-3 text-right font-bold text-black">{formatCurrency(item.price * item.quantity)}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Totals & Taxes Breakdown */}
              <div className="space-y-1 text-[11px] border-b-2 border-dashed border-black pb-3 text-black">
                <div className="flex justify-between text-black">
                  <span>Subtotal (Net):</span>
                  <span>{formatCurrency(order.subtotal)}</span>
                </div>
                {order.discount > 0 && (
                  <div className="flex justify-between text-black">
                    <span>Discount (Punguzo):</span>
                    <span>-{formatCurrency(order.discount)}</span>
                  </div>
                )}
                {order.tax > 0 && (
                  <div className="flex justify-between text-black">
                    <span>VAT:</span>
                    <span>{formatCurrency(order.tax)}</span>
                  </div>
                )}
                <div className="flex justify-between text-[13px] font-black text-black pt-1.5 border-t-2 border-black">
                  <span>TOTAL (TZS):</span>
                  <span>{formatCurrency(order.total)}</span>
                </div>
              </div>

              {/* QR Code Verification Stamp */}
              <div className="text-center pt-2 space-y-1.5">
                <div className="inline-block bg-white p-1 border border-black rounded">
                  <canvas ref={qrCanvasRef}></canvas>
                </div>
                <div className="text-[9px] text-black leading-tight">
                  Receipt Verification<br/>
                  Order ID: {order.number}
                </div>
              </div>

              {/* Footer Blessing & Receipt Cut Line */}
              <div className="text-center pt-3 border-t-2 border-dashed border-black space-y-1 text-[10px] text-black">
                <div className="font-black uppercase tracking-wide">
                  ASANTE KWA KUNUNUA NASI - KARIBU TENA!
                </div>
                <div className="text-[9px] text-black">
                  Smart Business POS · milemarket
                </div>
                <div className="text-[8px] text-black tracking-widest pt-1">
                  - - - - - - - - CUT HERE - - - - - - - -
                </div>
              </div>
            </div>
          ) : (
            /* ================= STANDARD A4 TAX INVOICE FORMAT ================= */
            <div>
              {/* Official Header */}
              <div className="text-center border-b-2 border-dashed border-slate-300 pb-5 mb-5 space-y-1">
                <div className="text-xs font-black tracking-widest text-emerald-900 uppercase">
                  OFFICIAL SALES INVOICE
                </div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  RISITI YA MAUZO
                </div>
                <h2 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight pt-1">
                  {db.settings.businessName}
                </h2>
                <div className="text-xs text-slate-600">
                  {branch ? `${branch.name} · ${branch.address}, ${branch.city}` : db.settings.businessAddress}
                </div>
                <div className="text-xs text-slate-500">
                  Tel: {branch?.phone || db.settings.businessPhone} · Email: {db.settings.businessEmail}
                </div>
              </div>

              {/* Receipt Identifiers */}
              <div className="grid grid-cols-2 gap-3 text-xs mb-5 font-mono">
                <div>
                  <div className="text-slate-400 text-[10px] uppercase font-bold">Invoice Reference:</div>
                  <div className="font-bold text-slate-900">{order.number}</div>
                </div>

                <div className="text-right">
                  <div className="text-slate-400 text-[10px] uppercase font-bold">Date & Time:</div>
                  <div className="font-bold text-slate-900">{formatDateTime(order.createdAt)}</div>
                  <div className="mt-1">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                      <CheckCircle2 className="w-3 h-3" />
                      {order.paymentStatus} via {order.paymentMethod || 'Cash'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Billed To / Client section */}
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200/80 mb-5 text-xs">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Customer Details / Mteja:
                </div>
                {customer ? (
                  <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-1">
                    <div>
                      <span className="font-bold text-slate-900 text-sm">{customer.name}</span>
                      <span className="text-slate-500 text-xs ml-2">({customer.phone})</span>
                    </div>
                    {customer.tinNumber && (
                      <span className="font-mono text-[11px] bg-white px-2 py-0.5 rounded border border-slate-200 font-semibold text-slate-700">
                        Customer TIN: {customer.tinNumber}
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="font-bold text-slate-900">Walk-in Retail Cashier Customer / Mteja wa Kawaida</div>
                )}
              </div>

              {/* Items Table */}
              <div className="border border-slate-200 rounded-xl overflow-hidden mb-5">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200">
                    <tr>
                      <th className="py-2 px-3">#</th>
                      <th className="py-2 px-3">Description / Bidhaa</th>
                      <th className="py-2 px-3 text-right">Qty</th>
                      <th className="py-2 px-3 text-right">Price (TZS)</th>
                      <th className="py-2 px-3 text-right">Total (TZS)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {order.items.map((item, idx) => {
                      const product = db.products.find(p => p.id === item.productId);
                      return (
                        <tr key={idx} className="hover:bg-slate-50/50">
                          <td className="py-2 px-3 text-slate-400 font-mono text-[11px]">{idx + 1}</td>
                          <td className="py-2 px-3">
                            <div className="font-bold text-slate-900">{item.name}</div>
                            {product && (
                              <div className="text-[10px] font-mono text-slate-400">
                                {product.code} · SKU: {product.sku}
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-bold text-slate-800">
                            {item.quantity}
                          </td>
                          <td className="py-2 px-3 text-right font-mono text-slate-600">
                            {formatCurrency(item.price)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">
                            {formatCurrency(item.price * item.quantity)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Tax Breakdown & Totals */}
              <div className="flex flex-col sm:flex-row justify-between items-start gap-4 border-t-2 border-dashed border-slate-300 pt-4">
                {/* QR verification stamp */}
                <div className="flex items-center gap-3">
                  <div className="bg-white p-1 rounded-xl border border-slate-300 shadow-2xs">
                    <canvas ref={qrCanvasRef}></canvas>
                  </div>
                  <div className="text-[11px] text-slate-500 max-w-xs space-y-0.5">
                    <div className="font-bold text-emerald-900 uppercase">Receipt Verification</div>
                    <p className="text-[10px] leading-tight">
                      Scan code to verify transaction authenticity.
                    </p>
                    <div className="font-mono text-[10px] text-slate-400 pt-1">
                      Ref: {order.number}
                    </div>
                  </div>
                </div>

                {/* Calculations right */}
                <div className="w-full sm:w-64 space-y-1.5 text-xs text-right font-mono">
                  <div className="flex justify-between text-slate-600">
                    <span>Subtotal (Net):</span>
                    <span className="font-bold">{formatCurrency(order.subtotal)}</span>
                  </div>

                  {order.discount > 0 && (
                    <div className="flex justify-between text-red-600">
                      <span>Punguzo (Discount):</span>
                      <span className="font-bold">-{formatCurrency(order.discount)}</span>
                    </div>
                  )}

                  <div className="flex justify-between text-slate-700">
                    <span>VAT (18%):</span>
                    <span className="font-bold">{formatCurrency(order.tax)}</span>
                  </div>

                  <div className="border-t-2 border-slate-900 pt-2 flex justify-between text-sm sm:text-base font-black text-slate-900">
                    <span>TOTAL (TZS):</span>
                    <span className="text-emerald-800">{formatCurrency(order.total)}</span>
                  </div>
                </div>
              </div>

              {/* Footer Swahili Blessing */}
              <div className="text-center pt-8 mt-6 border-t border-slate-200 space-y-1">
                <div className="text-xs font-black tracking-wider text-emerald-950 uppercase">
                  ASANTE KWA KUNUNUA NASI - KARIBU TENA!
                </div>
                <div className="text-[10px] text-slate-400">
                  Receipt generated by milemarket · Smart Business
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
