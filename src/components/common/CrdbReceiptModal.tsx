import React, { useState, useRef, useEffect } from 'react';
import { toPng } from 'html-to-image';
import { Order, Customer, Branch } from '../../types/erp';
import { useErp } from '../../context/ErpContext';
import { CrdbStyleReceipt, ReceiptBrandType } from './CrdbStyleReceipt';
import { sendSingleSms } from '../../services/smsService';
import {
  Copy,
  Check,
  Share2,
  Download,
  Printer,
  MessageSquare,
  Plus,
  X,
  Sparkles,
  Building2,
  RefreshCw,
  Mail,
  FileText
} from 'lucide-react';
import {
  generateReceiptSummaryText,
  getWhatsAppShareUrl,
  getEmailShareData,
  shareReceiptViaNative,
  getInvoicePdfBlob
} from '../../utils/receiptSharing';
import { exportInvoicePdf } from '../../utils/pdfExport';

interface CrdbReceiptModalProps {
  order: Order | null;
  isOpen: boolean;
  onClose: () => void;
  cashTendered?: number;
  cashChange?: number;
  onStartNewSale?: () => void;
  isSaleCompletion?: boolean; // True when triggered immediately after sale completes
}

export const CrdbReceiptModal: React.FC<CrdbReceiptModalProps> = ({
  order,
  isOpen,
  onClose,
  cashTendered,
  cashChange,
  onStartNewSale,
  isSaleCompletion = false
}) => {
  const { db, formatCurrency, language, activeBranchId, addToast } = useErp();
  const [selectedBrand, setSelectedBrand] = useState<ReceiptBrandType>('crdb');
  const [copiedText, setCopiedText] = useState(false);
  const [downloadingImg, setDownloadingImg] = useState(false);
  const [smsSending, setSmsSending] = useState(false);
  const receiptCardRef = useRef<HTMLDivElement>(null);

  // Auto-detect brand based on order payment method or default to CRDB Bank
  useEffect(() => {
    if (order?.paymentMethod) {
      const pm = order.paymentMethod.toLowerCase();
      if (pm.includes('crdb')) setSelectedBrand('crdb');
      else if (pm.includes('nmb')) setSelectedBrand('nmb');
      else if (pm.includes('mpesa') || pm.includes('m-pesa') || pm.includes('vodacom')) setSelectedBrand('mpesa');
      else if (pm.includes('halotel') || pm.includes('halo')) setSelectedBrand('halotel');
      else if (pm.includes('tigo')) setSelectedBrand('tigo');
      else if (pm.includes('airtel')) setSelectedBrand('airtel');
      else setSelectedBrand('crdb');
    } else {
      setSelectedBrand('crdb');
    }
  }, [order?.paymentMethod, order?.id]);

  if (!isOpen || !order) return null;

  const customer = db.customers.find(c => c.id === order.customerId);
  const branch = db.branches.find(b => b.id === (order.branchId || activeBranchId)) || db.branches[0];
  const businessName = db.settings?.businessName || 'milemarket';

  // Derive reference code matching 1a1260e80fb13b75 style
  const referenceCode = order.id && order.id.length >= 16
    ? order.id.replace(/-/g, '').slice(0, 16).toLowerCase()
    : `${order.number.replace(/[^a-zA-Z0-9]/g, '')}75`.slice(0, 16).toLowerCase();

  const brandNames: Record<ReceiptBrandType, string> = {
    crdb: 'CRDB Bank',
    nmb: 'NMB Bank',
    mpesa: 'M-Pesa (Vodacom)',
    halotel: 'Halotel (HaloPesa)',
    tigo: 'Tigo Pesa',
    airtel: 'Airtel Money',
    store: businessName
  };

  // Generate structured formatted receipt text for instant Copy & Paste
  const generateReceiptCopyText = () => {
    return generateReceiptSummaryText(order, {
      businessName,
      branchName: branch?.name,
      customerName: customer?.name || (order as any).customerName,
      customerPhone: customer?.phone || (order as any).customerPhone,
      customerEmail: customer?.email || (order as any).customerEmail,
      referenceCode,
      language,
      brandTitle: brandNames[selectedBrand]
    });
  };

  // 1. Copy Receipt Text to Clipboard
  const handleCopyText = async () => {
    try {
      const text = generateReceiptCopyText();
      await navigator.clipboard.writeText(text);
      setCopiedText(true);
      addToast(
        language === 'sw'
          ? 'Maandishi ya risiti yamenakiliwa! Tayari kubandika WhatsApp/Barua pepe'
          : 'Receipt text copied! Ready to paste into WhatsApp/Email',
        'success'
      );
      setTimeout(() => setCopiedText(false), 2500);
    } catch (e) {
      console.error('Failed to copy text:', e);
      addToast('Could not access clipboard', 'error');
    }
  };

  // 2. Share via WhatsApp
  const handleShareWhatsApp = async () => {
    const waUrl = getWhatsAppShareUrl(order, {
      businessName,
      branchName: branch?.name,
      customerName: customer?.name || (order as any).customerName,
      customerPhone: customer?.phone || (order as any).customerPhone,
      customerEmail: customer?.email || (order as any).customerEmail,
      referenceCode,
      language,
      brandTitle: brandNames[selectedBrand]
    });

    window.open(waUrl, '_blank');
  };

  // 3. Share via Email
  const handleShareEmail = () => {
    const emailData = getEmailShareData(order, {
      businessName,
      branchName: branch?.name,
      customerName: customer?.name || (order as any).customerName,
      customerPhone: customer?.phone || (order as any).customerPhone,
      customerEmail: customer?.email || (order as any).customerEmail,
      referenceCode,
      language,
      brandTitle: brandNames[selectedBrand]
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

  // 4. Download Official Vector PDF
  const handleDownloadPdf = () => {
    try {
      exportInvoicePdf(order, db.settings, branch?.name || businessName);
      addToast(
        language === 'sw' ? 'Risiti ya PDF imepakuliwa kwa mafanikio!' : `Receipt ${order.number} PDF downloaded!`,
        'success'
      );
    } catch (err) {
      console.error('PDF export error:', err);
      addToast('Failed to generate PDF receipt', 'error');
    }
  };

  // 5. Download Receipt as Image (PNG)
  const handleDownloadImage = async () => {
    if (!receiptCardRef.current) return;
    try {
      setDownloadingImg(true);
      const dataUrl = await toPng(receiptCardRef.current, {
        cacheBust: true,
        pixelRatio: 2,
        backgroundColor: '#ffffff'
      });
      const link = document.createElement('a');
      link.download = `Receipt_${selectedBrand.toUpperCase()}_${referenceCode}.png`;
      link.href = dataUrl;
      link.click();
      addToast(
        language === 'sw' ? 'Picha ya risiti imepakuliwa kwa mafanikio!' : 'Receipt image downloaded successfully!',
        'success'
      );
    } catch (err) {
      console.error('Failed to export receipt image:', err);
      addToast('Failed to download image. Please try again.', 'error');
    } finally {
      setDownloadingImg(false);
    }
  };

  // 6. Print Receipt
  const handlePrint = () => {
    window.print();
  };

  // 7. Send via SMS
  const handleSendSms = async () => {
    const targetPhone = customer?.phone || (order as any).customerPhone || '';
    if (!targetPhone) {
      addToast(
        language === 'sw'
          ? 'Mteja hana namba ya simu iliyosajiliwa.'
          : 'Customer does not have a phone number.',
        'warning'
      );
      return;
    }

    try {
      setSmsSending(true);
      const totalStr = `TZS ${Number(order.total).toLocaleString('en-US')}`;
      const msg = `CRDB/milemarket Risiti: Kiasi: ${totalStr}. Kumbukumbu: ${referenceCode}. Mpokeaji: ${branch?.name || businessName}. Hali: Imekamilika.`;
      const res = await sendSingleSms(targetPhone, msg);
      if (res.success) {
        addToast(
          language === 'sw' ? 'SMS ya risiti imetumwa kwa mteja!' : 'Receipt SMS sent to customer!',
          'success'
        );
      } else {
        addToast(`SMS Error: ${res.error || 'Failed'}`, 'error');
      }
    } catch (e: any) {
      addToast(`SMS failed: ${e.message}`, 'error');
    } finally {
      setSmsSending(false);
    }
  };

  return (
    <div
      className="receipt-modal-backdrop fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fade-in"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="receipt-modal-card relative bg-[#EDF3F0] rounded-[28px] max-w-lg w-full p-4 sm:p-6 shadow-2xl border border-emerald-900/20 my-auto max-h-[96vh] overflow-y-auto space-y-4">
        {/* Top Modal Controls (Hidden during browser print) */}
        <div className="no-print flex items-center justify-between pb-1 border-b border-slate-300/70">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
            <h3 className="font-black text-slate-900 text-sm tracking-tight">
              {isSaleCompletion
                ? (language === 'sw' ? 'Mauzo Yamekamilika • Risiti ya Malipo' : 'Sale Completed • Payment Receipt')
                : (language === 'sw' ? 'Risiti Halisi ya Benki' : 'Official Bank Receipt')}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-200/80 rounded-full transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Brand Selector Toolbar (Allows cashier to choose bank/carrier header) */}
        <div className="no-print space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>{language === 'sw' ? 'Mtindo wa Risiti / Benki:' : 'Receipt / Bank Style:'}</span>
            <span className="text-emerald-800 font-medium">
              {brandNames[selectedBrand]}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'crdb' as ReceiptBrandType, label: 'CRDB Bank', color: 'bg-emerald-700 text-white' },
              { id: 'nmb' as ReceiptBrandType, label: 'NMB Bank', color: 'bg-[#003B70] text-white' },
              { id: 'mpesa' as ReceiptBrandType, label: 'M-Pesa', color: 'bg-[#E60000] text-white' },
              { id: 'halotel' as ReceiptBrandType, label: 'Halotel', color: 'bg-[#F37021] text-white' },
              { id: 'tigo' as ReceiptBrandType, label: 'Tigo Pesa', color: 'bg-[#002B49] text-white' },
              { id: 'airtel' as ReceiptBrandType, label: 'Airtel Money', color: 'bg-[#E30613] text-white' },
              { id: 'store' as ReceiptBrandType, label: 'Duka Lako', color: 'bg-slate-800 text-white' }
            ].map(b => (
              <button
                key={b.id}
                type="button"
                onClick={() => setSelectedBrand(b.id)}
                className={`text-[11px] font-bold px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                  selectedBrand === b.id
                    ? `${b.color} shadow-xs scale-102`
                    : 'bg-white/80 text-slate-700 hover:bg-white border border-slate-200/80'
                }`}
              >
                {b.label}
              </button>
            ))}
          </div>
        </div>

        {/* ================================================================= */}
        {/* THE RECEIPT CARD (Styled like the exact user uploaded image) */}
        {/* ================================================================= */}
        <div className="print-area">
          <CrdbStyleReceipt
            order={order}
            customer={customer}
            branch={branch}
            businessName={businessName}
            cashTendered={cashTendered}
            cashChange={cashChange}
            brand={selectedBrand}
            language={language}
            receiptContainerRef={receiptCardRef}
            onCopyReference={() => addToast('Reference copied to clipboard!', 'success')}
          />
        </div>

        {/* ================================================================= */}
        {/* "COPY AND PASTE STYLE" ACTION BAR */}
        {/* Rich features: 1-Click Copy Text, WhatsApp, PNG Download, Print */}
        {/* ================================================================= */}
        <div className="no-print space-y-2.5 pt-1">
          {/* Primary Quick Copy Banner */}
          <button
            type="button"
            onClick={handleCopyText}
            className="w-full py-3 px-4 bg-[#005B3A] hover:bg-[#00472D] active:scale-[0.99] text-white rounded-2xl font-bold text-sm flex items-center justify-center gap-2.5 cursor-pointer shadow-md transition-all"
          >
            {copiedText ? (
              <>
                <Check className="w-5 h-5 text-emerald-300 animate-bounce" />
                <span className="text-emerald-100 font-extrabold">
                  {language === 'sw' ? 'IMENAKILIWA! (Ready to Paste)' : 'COPIED TO CLIPBOARD!'}
                </span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                <span>
                  {language === 'sw'
                    ? 'NAKILI MAANDISHI YA RISITI (Copy & Paste Text)'
                    : 'COPY RECEIPT TEXT (Ready for WhatsApp / SMS)'}
                </span>
              </>
            )}
          </button>

          {/* Secondary Action Grid (WhatsApp, Email, Print, PDF, Save PNG, SMS) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {/* 1. Share via WhatsApp */}
            <button
              type="button"
              onClick={handleShareWhatsApp}
              className="py-2.5 px-3 bg-[#25D366] hover:bg-[#20BD5A] text-white rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs transition-colors"
              title="Share formatted receipt directly to WhatsApp"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>WhatsApp</span>
            </button>

            {/* 2. Share via Email */}
            <button
              type="button"
              onClick={handleShareEmail}
              className="py-2.5 px-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs transition-colors"
              title="Open default email application with prefilled receipt"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>Email</span>
            </button>

            {/* 3. Print Receipt */}
            <button
              type="button"
              onClick={handlePrint}
              className="py-2.5 px-3 bg-[#005B3A] hover:bg-[#00472D] text-white rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs transition-colors"
              title="Print receipt on thermal printer or standard printer"
            >
              <Printer className="w-3.5 h-3.5 text-white" />
              <span>{language === 'sw' ? 'Chapa' : 'Print Receipt'}</span>
            </button>

            {/* 4. Download Vector PDF */}
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="py-2.5 px-3 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300/80 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs transition-colors"
              title="Download vector PDF receipt file"
            >
              <FileText className="w-3.5 h-3.5 text-emerald-700" />
              <span>PDF</span>
            </button>

            {/* 5. Download PNG Image */}
            <button
              type="button"
              disabled={downloadingImg}
              onClick={handleDownloadImage}
              className="py-2.5 px-3 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300/80 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs transition-colors disabled:opacity-50"
              title="Download ticket as a PNG image"
            >
              {downloadingImg ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-emerald-600" />
              ) : (
                <Download className="w-3.5 h-3.5 text-slate-700" />
              )}
              <span>{language === 'sw' ? 'Picha PNG' : 'Save Image'}</span>
            </button>

            {/* 6. Send SMS */}
            <button
              type="button"
              disabled={smsSending}
              onClick={handleSendSms}
              className="py-2.5 px-3 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300/80 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs transition-colors disabled:opacity-50"
              title="Send transaction SMS to customer"
            >
              {smsSending ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-blue-600" />
              ) : (
                <MessageSquare className="w-3.5 h-3.5 text-blue-600" />
              )}
              <span>SMS</span>
            </button>
          </div>

          {/* POS Next Action Button: Start New Sale */}
          {isSaleCompletion && (
            <button
              type="button"
              onClick={() => {
                onClose();
                if (onStartNewSale) onStartNewSale();
              }}
              className="w-full py-3 px-4 bg-slate-900 hover:bg-black text-white rounded-2xl font-black text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-sm mt-1"
            >
              <Plus className="w-4 h-4" />
              <span>
                {language === 'sw' ? 'ANZA MAUZO MAPYA (Next Customer)' : 'START NEW SALE'}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
