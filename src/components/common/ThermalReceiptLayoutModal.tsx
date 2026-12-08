import React, { useState, useEffect, useRef, useMemo } from 'react';
import QRCode from 'qrcode';
import { useErp } from '../../context/ErpContext';
import { Order } from '../../types/erp';
import { exportInvoicePdf } from '../../utils/pdfExport';
import { sendSingleSms } from '../../services/smsService';
import { getWhatsAppShareUrl, getEmailShareData } from '../../utils/receiptSharing';
import {
  Printer,
  X,
  CheckCircle2,
  Share2,
  FileText,
  Mail,
  MessageSquare,
  Sparkles,
  Receipt,
  Smartphone,
  CreditCard,
  Building2,
  QrCode,
  Image as ImageIcon,
  Check,
  RotateCcw,
  Sliders,
  Eye,
  RefreshCw
} from 'lucide-react';

export type ThermalReceiptLayout = 'standard' | 'detailed_logo' | 'compact_58mm' | 'bank_slip';

export interface ReceiptCustomizationOptions {
  showLogo: boolean;
  showTraInfo: boolean;
  showCustomerInfo: boolean;
  showQrCode: boolean;
  showCashierInfo: boolean;
  showDiscounts: boolean;
  paperWidth: '80mm' | '58mm';
}

export interface ThermalReceiptLayoutModalProps {
  order: Order | null;
  isOpen: boolean;
  onClose: () => void;
  onPrint?: (layout: ThermalReceiptLayout, options: ReceiptCustomizationOptions) => void;
  initialLayout?: ThermalReceiptLayout;
  autoPrint?: boolean;
}

const DEFAULT_OPTIONS_BY_LAYOUT: Record<ThermalReceiptLayout, ReceiptCustomizationOptions> = {
  standard: {
    showLogo: false,
    showTraInfo: false,
    showCustomerInfo: true,
    showQrCode: false,
    showCashierInfo: true,
    showDiscounts: true,
    paperWidth: '80mm'
  },
  detailed_logo: {
    showLogo: true,
    showTraInfo: true,
    showCustomerInfo: true,
    showQrCode: true,
    showCashierInfo: true,
    showDiscounts: true,
    paperWidth: '80mm'
  },
  compact_58mm: {
    showLogo: false,
    showTraInfo: false,
    showCustomerInfo: false,
    showQrCode: true,
    showCashierInfo: true,
    showDiscounts: true,
    paperWidth: '58mm'
  },
  bank_slip: {
    showLogo: true,
    showTraInfo: true,
    showCustomerInfo: true,
    showQrCode: true,
    showCashierInfo: true,
    showDiscounts: false,
    paperWidth: '80mm'
  }
};

export const ThermalReceiptLayoutModal: React.FC<ThermalReceiptLayoutModalProps> = ({
  order,
  isOpen,
  onClose,
  onPrint,
  initialLayout,
  autoPrint = false
}) => {
  const { db, formatCurrency, formatDateTime, language, activeBranchId, addToast } = useErp();

  // Load preferred layout from localStorage
  const [selectedLayout, setSelectedLayout] = useState<ThermalReceiptLayout>(() => {
    if (initialLayout) return initialLayout;
    try {
      const saved = localStorage.getItem('pos_preferred_receipt_layout');
      if (saved && (saved === 'standard' || saved === 'detailed_logo' || saved === 'compact_58mm' || saved === 'bank_slip')) {
        return saved as ThermalReceiptLayout;
      }
    } catch {}
    return 'detailed_logo';
  });

  const [options, setOptions] = useState<ReceiptCustomizationOptions>(() => {
    const defaultOpt = DEFAULT_OPTIONS_BY_LAYOUT[selectedLayout];
    try {
      const savedCustom = localStorage.getItem('pos_receipt_customization_opts');
      if (savedCustom) {
        return { ...defaultOpt, ...JSON.parse(savedCustom) };
      }
    } catch {}
    return defaultOpt;
  });

  const [rememberPreference, setRememberPreference] = useState(true);
  const [smsSending, setSmsSending] = useState(false);
  const [printTriggered, setPrintTriggered] = useState(false);
  const [isQrReady, setIsQrReady] = useState(false);
  const qrCanvasRef = useRef<HTMLCanvasElement>(null);

  // Sync default options when layout changes
  const handleSelectLayout = (layout: ThermalReceiptLayout) => {
    setSelectedLayout(layout);
    const defaults = DEFAULT_OPTIONS_BY_LAYOUT[layout];
    setOptions(prev => ({
      ...defaults,
      // preserve paper width preference if layout is not strictly 58mm
      paperWidth: layout === 'compact_58mm' ? '58mm' : '80mm'
    }));

    if (rememberPreference) {
      try {
        localStorage.setItem('pos_preferred_receipt_layout', layout);
      } catch {}
    }
  };

  // Generate QR Code dynamically
  useEffect(() => {
    if (isOpen && order && qrCanvasRef.current && options.showQrCode) {
      const qrData = `TRA|RECEIPT:${order.number}|AMT:${order.total}|TAX:${order.tax}|DATE:${order.createdAt}|STORE:${db.settings.businessName}`;

      QRCode.toCanvas(
        qrCanvasRef.current,
        qrData,
        {
          width: options.paperWidth === '58mm' ? 84 : 100,
          margin: 1,
          color: {
            dark: '#000000',
            light: '#ffffff'
          }
        },
        error => {
          if (error) {
            console.error('Error generating receipt QR:', error);
          } else {
            setIsQrReady(true);
          }
        }
      );
    }
  }, [isOpen, order, options.showQrCode, options.paperWidth, selectedLayout, db.settings]);

  // Handle auto-print if requested
  useEffect(() => {
    if (isOpen && order && autoPrint && !printTriggered && (isQrReady || !options.showQrCode)) {
      const timer = setTimeout(() => {
        try {
          window.print();
          setPrintTriggered(true);
        } catch (e) {
          console.warn('Auto print trigger notice:', e);
        }
      }, 400);
      return () => clearTimeout(timer);
    }
  }, [isOpen, order, autoPrint, printTriggered, isQrReady, options.showQrCode]);

  if (!isOpen || !order) return null;

  const customer = db.customers.find(c => c.id === order.customerId);
  const branch = db.branches.find(b => b.id === (order.branchId || activeBranchId)) || db.branches[0];

  const handlePrint = () => {
    setPrintTriggered(true);
    if (rememberPreference) {
      try {
        localStorage.setItem('pos_preferred_receipt_layout', selectedLayout);
        localStorage.setItem('pos_receipt_customization_opts', JSON.stringify(options));
      } catch {}
    }
    if (onPrint) {
      onPrint(selectedLayout, options);
    }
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
    exportInvoicePdf(order, db.settings, branch ? branch.name : 'Main Store');
    addToast(
      language === 'sw' ? 'Risiti ya PDF imepakuliwa!' : `Receipt ${order.number} PDF downloaded!`,
      'success'
    );
  };

  const handleShareWhatsApp = () => {
    const waUrl = getWhatsAppShareUrl(order, {
      businessName: db.settings.businessName,
      branchName: branch ? branch.name : 'Main Store',
      customerName: customer?.name || (order as any).customerName,
      customerPhone: customer?.phone || (order as any).customerPhone,
      customerEmail: customer?.email || (order as any).customerEmail,
      language
    });
    window.open(waUrl, '_blank');
  };

  const handleShareEmail = () => {
    const emailData = getEmailShareData(order, {
      businessName: db.settings.businessName,
      branchName: branch ? branch.name : 'Main Store',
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

  const layoutCards: Array<{
    id: ThermalReceiptLayout;
    title: string;
    titleSw: string;
    description: string;
    descriptionSw: string;
    badge: string;
    icon: React.ReactNode;
    paperWidth: '80mm' | '58mm';
  }> = [
    {
      id: 'detailed_logo',
      title: 'Detailed with Logo & TRA EFD',
      titleSw: 'Ya Kina yenye Nembo & TRA EFD',
      description: 'Official corporate receipt with business logo, TIN/VRN compliance, customer info & verification QR code.',
      descriptionSw: 'Risiti rasmi ya kibiashara yenye nembo, TIN/VRN ya TRA, taarifa za mteja na msimbo wa QR.',
      badge: 'Popular & Recommended',
      icon: <Building2 className="w-4 h-4 text-emerald-600" />,
      paperWidth: '80mm'
    },
    {
      id: 'standard',
      title: 'Standard Paper-Saver (80mm)',
      titleSw: 'Kawaida ya Kubana Karatasi (80mm)',
      description: 'Minimalist header without large logo. Fast printing, saves thermal roll length, essential line items & totals.',
      descriptionSw: 'Kichwa chepesi bila nembo kubwa. Inachapa haraka, inabana karatasi na kuonyesha vitu muhimu.',
      badge: 'Paper-Saving ECO',
      icon: <Receipt className="w-4 h-4 text-indigo-600" />,
      paperWidth: '80mm'
    },
    {
      id: 'compact_58mm',
      title: 'Compact 58mm Handheld Mini',
      titleSw: 'Mini Ndogo 58mm (Handheld POS)',
      description: 'Optimized for portable 58mm (2-inch) Bluetooth & USB mobile receipt printers. Condensed formatting.',
      descriptionSw: 'Imeboreshwa kwa printa ndogo za mikononi za 58mm (Bluetooth/USB). Maandishi yaliyobanwa.',
      badge: 'Portable 58mm',
      icon: <Smartphone className="w-4 h-4 text-amber-600" />,
      paperWidth: '58mm'
    },
    {
      id: 'bank_slip',
      title: 'Payment Terminal Slip (POS Slip)',
      titleSw: 'Slipi ya Malipo ya Kibenki (POS Slip)',
      description: 'CRDB/NMB/M-Pesa authorization slip format with Terminal ID, RRN code, and customer signature footer.',
      descriptionSw: 'Muundo wa slipi ya POS ya benki au M-Pesa yenye Terminal ID, nambari ya kumbukumbu na saini.',
      badge: 'Banking & Cards',
      icon: <CreditCard className="w-4 h-4 text-emerald-700" />,
      paperWidth: '80mm'
    }
  ];

  const is58mm = options.paperWidth === '58mm' || selectedLayout === 'compact_58mm';

  return (
    <div
      className="receipt-modal-backdrop fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto animate-fade-in"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="receipt-modal-card bg-white rounded-3xl shadow-2xl w-full max-w-4xl overflow-hidden border border-slate-200 flex flex-col my-auto max-h-[96vh]">
        {/* Top Header Bar (No-Print) */}
        <div className="no-print px-5 py-3.5 bg-[#00472D] text-white flex items-center justify-between gap-3 flex-shrink-0 border-b border-emerald-900 shadow-xs">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-300">
              <Printer className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-black text-sm sm:text-base tracking-tight flex items-center gap-2">
                <span>{language === 'sw' ? 'Chagua Muundo wa Risiti ya POS' : 'Select Thermal Receipt Layout'}</span>
              </h2>
              <div className="text-[11px] text-emerald-200/80 font-mono">
                Order #{order.number} · {formatCurrency(order.total)}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-4 py-2 bg-emerald-500 hover:bg-emerald-400 active:scale-95 text-white rounded-xl text-xs font-black shadow-sm transition-all cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{language === 'sw' ? 'Chapa Sasa' : 'Print Now'}</span>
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

        {/* Quick Action Bar for WhatsApp / SMS / PDF Export (No-Print) */}
        <div className="no-print px-4 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-[11px] text-slate-600">
            <span className="font-semibold">{language === 'sw' ? 'Upana wa Karatasi:' : 'Paper Width:'}</span>
            <span className="px-2 py-0.5 rounded-md bg-slate-200 font-mono font-bold text-slate-800 text-[10px]">
              {is58mm ? '58mm (2-inch)' : '80mm (3-inch)'}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleShareWhatsApp}
              className="px-2.5 py-1 text-[11px] font-bold text-white bg-[#25D366] hover:bg-[#20BD5A] rounded-lg flex items-center gap-1 transition-colors cursor-pointer shadow-2xs"
              title="Share receipt via WhatsApp"
            >
              <Share2 className="w-3 h-3" />
              <span>WhatsApp</span>
            </button>

            <button
              type="button"
              onClick={handleShareEmail}
              className="px-2.5 py-1 text-[11px] font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg flex items-center gap-1 transition-colors cursor-pointer shadow-2xs"
              title="Share receipt via Email"
            >
              <Mail className="w-3 h-3" />
              <span>Email</span>
            </button>

            <button
              type="button"
              onClick={handleSendSms}
              disabled={smsSending}
              className="px-2.5 py-1 text-[11px] font-bold text-emerald-800 bg-emerald-100 hover:bg-emerald-200 rounded-lg flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
              title="Send SMS receipt to customer"
            >
              {smsSending ? <RefreshCw className="w-3 h-3 animate-spin" /> : <MessageSquare className="w-3 h-3" />}
              <span>SMS</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              className="px-2.5 py-1 text-[11px] font-bold text-slate-700 bg-slate-200/80 hover:bg-slate-200 rounded-lg flex items-center gap-1 transition-colors cursor-pointer"
              title="Download vector PDF"
            >
              <FileText className="w-3 h-3 text-emerald-700" />
              <span>PDF</span>
            </button>
          </div>
        </div>

        {/* Modal Main Body (Layout Options on Left, Live Preview on Right) */}
        <div className="flex-1 flex flex-col md:flex-row overflow-hidden bg-slate-100">
          {/* ============================================================== */}
          {/* LEFT COLUMN: Layout Selector & Customization Toggles (No-Print)*/}
          {/* ============================================================== */}
          <div className="no-print w-full md:w-[48%] border-b md:border-b-0 md:border-r border-slate-200 bg-white p-4 sm:p-5 overflow-y-auto space-y-4 flex-shrink-0">
            <div>
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 mb-2 flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-emerald-600" />
                <span>{language === 'sw' ? 'Miundo ya Risiti ya Thermal' : 'Thermal Receipt Layouts'}</span>
              </h3>

              <div className="grid grid-cols-1 gap-2.5">
                {layoutCards.map(card => {
                  const isSelected = selectedLayout === card.id;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => handleSelectLayout(card.id)}
                      className={`w-full text-left p-3 rounded-2xl border-2 transition-all cursor-pointer flex items-start gap-3 ${
                        isSelected
                          ? 'border-[#005B3A] bg-emerald-50/60 shadow-xs ring-2 ring-emerald-500/20'
                          : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <div className={`w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 mt-0.5 ${
                        isSelected ? 'bg-[#005B3A] text-white' : 'bg-slate-100 text-slate-600'
                      }`}>
                        {card.icon}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1 mb-0.5">
                          <span className="font-black text-xs text-slate-900 truncate">
                            {language === 'sw' ? card.titleSw : card.title}
                          </span>
                          <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full uppercase tracking-wider ${
                            isSelected
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-100 text-slate-600'
                          }`}>
                            {card.paperWidth}
                          </span>
                        </div>

                        <p className="text-[11px] text-slate-500 leading-snug line-clamp-2">
                          {language === 'sw' ? card.descriptionSw : card.description}
                        </p>
                      </div>

                      <div className="pt-1">
                        <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                          isSelected ? 'border-[#005B3A] bg-[#005B3A]' : 'border-slate-300'
                        }`}>
                          {isSelected && <Check className="w-2.5 h-2.5 text-white stroke-[3]" />}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Customization Details Accordion / Toggles */}
            <div className="pt-2 border-t border-slate-100">
              <h4 className="text-xs font-black uppercase tracking-wider text-slate-500 mb-2">
                {language === 'sw' ? 'Marekebisho ya Maandishi' : 'Layout Customizations'}
              </h4>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <label className="flex items-center gap-2 p-2 rounded-xl bg-slate-50 border border-slate-200/80 cursor-pointer hover:bg-slate-100/70 select-none">
                  <input
                    type="checkbox"
                    checked={options.showLogo}
                    onChange={e => setOptions(prev => ({ ...prev, showLogo: e.target.checked }))}
                    className="w-3.5 h-3.5 rounded text-emerald-600 accent-[#005B3A]"
                  />
                  <span className="font-semibold text-slate-700 text-[11px] flex items-center gap-1">
                    <ImageIcon className="w-3 h-3 text-slate-500" />
                    {language === 'sw' ? 'Nembo ya Duka' : 'Store Logo'}
                  </span>
                </label>

                <label className="flex items-center gap-2 p-2 rounded-xl bg-slate-50 border border-slate-200/80 cursor-pointer hover:bg-slate-100/70 select-none">
                  <input
                    type="checkbox"
                    checked={options.showTraInfo}
                    onChange={e => setOptions(prev => ({ ...prev, showTraInfo: e.target.checked }))}
                    className="w-3.5 h-3.5 rounded text-emerald-600 accent-[#005B3A]"
                  />
                  <span className="font-semibold text-slate-700 text-[11px] flex items-center gap-1">
                    <Building2 className="w-3 h-3 text-slate-500" />
                    {language === 'sw' ? 'TIN / VRN (TRA)' : 'TRA TIN / VRN'}
                  </span>
                </label>

                <label className="flex items-center gap-2 p-2 rounded-xl bg-slate-50 border border-slate-200/80 cursor-pointer hover:bg-slate-100/70 select-none">
                  <input
                    type="checkbox"
                    checked={options.showQrCode}
                    onChange={e => setOptions(prev => ({ ...prev, showQrCode: e.target.checked }))}
                    className="w-3.5 h-3.5 rounded text-emerald-600 accent-[#005B3A]"
                  />
                  <span className="font-semibold text-slate-700 text-[11px] flex items-center gap-1">
                    <QrCode className="w-3 h-3 text-slate-500" />
                    {language === 'sw' ? 'Msimbo wa QR' : 'QR Verification'}
                  </span>
                </label>

                <label className="flex items-center gap-2 p-2 rounded-xl bg-slate-50 border border-slate-200/80 cursor-pointer hover:bg-slate-100/70 select-none">
                  <input
                    type="checkbox"
                    checked={options.showCustomerInfo}
                    onChange={e => setOptions(prev => ({ ...prev, showCustomerInfo: e.target.checked }))}
                    className="w-3.5 h-3.5 rounded text-emerald-600 accent-[#005B3A]"
                  />
                  <span className="font-semibold text-slate-700 text-[11px]">
                    {language === 'sw' ? 'Taarifa za Mteja' : 'Customer Info'}
                  </span>
                </label>
              </div>

              {/* Remember Layout Preference */}
              <div className="pt-3">
                <label className="flex items-center gap-2 cursor-pointer text-slate-600 select-none">
                  <input
                    type="checkbox"
                    checked={rememberPreference}
                    onChange={e => setRememberPreference(e.target.checked)}
                    className="w-3.5 h-3.5 rounded text-emerald-600 accent-[#005B3A]"
                  />
                  <span className="text-[11px] font-bold text-slate-700">
                    {language === 'sw'
                      ? 'Kumbuka muundo huu kama chaguomsingi kwa printa hii'
                      : 'Remember this layout as terminal default'}
                  </span>
                </label>
              </div>
            </div>
          </div>

          {/* ============================================================== */}
          {/* RIGHT COLUMN: Printable Thermal Receipt Paper Canvas           */}
          {/* ============================================================== */}
          <div className="printable-area flex-1 overflow-y-auto p-4 sm:p-6 flex flex-col items-center justify-start scrollbar-thin">
            <div className="no-print text-center mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-500">
              <Eye className="w-3.5 h-3.5 text-emerald-600" />
              <span>
                {language === 'sw' ? 'Mwonekano Halisi wa Karatasi ya Thermal:' : 'Authentic Thermal Paper Preview:'}
              </span>
            </div>

            {/* Thermal Receipt Paper Sheet (This element prints cleanly) */}
            <div
              className={`thermal-receipt-paper select-text p-4 ${
                is58mm
                  ? 'thermal-receipt-print-58mm max-w-[270px] text-[8.5px]'
                  : 'thermal-receipt-print max-w-[340px] text-[10px]'
              }`}
            >
              {/* -------------------------------------------------------- */}
              {/* LAYOUT 1 & 2: STANDARD / DETAILED WITH LOGO              */}
              {/* -------------------------------------------------------- */}
              {(selectedLayout === 'detailed_logo' || selectedLayout === 'standard' || selectedLayout === 'compact_58mm') && (
                <>
                  {/* Header */}
                  <div className="text-center border-b-2 border-dashed border-black pb-2.5 space-y-0.5">
                    {options.showLogo && db.settings.businessLogo && (
                      <div className="flex justify-center mb-1.5">
                        <img
                          src={db.settings.businessLogo}
                          alt="Store Logo"
                          className="max-h-12 max-w-[120px] object-contain filter grayscale contrast-200"
                        />
                      </div>
                    )}

                    <div className="font-black uppercase tracking-wider text-black text-[10px]">
                      {selectedLayout === 'standard'
                        ? 'SALES RECEIPT'
                        : 'OFFICIAL TAX INVOICE / RECEIPT'}
                    </div>

                    <h2 className="text-xs sm:text-sm font-black text-black pt-0.5 tracking-tight uppercase">
                      {db.settings.businessName}
                    </h2>

                    <div className="text-[8.5px] text-black leading-tight">
                      {branch ? `${branch.name} · ${branch.address}, ${branch.city}` : db.settings.businessAddress}
                    </div>

                    <div className="text-[8.5px] text-black">
                      Tel: {branch?.phone || db.settings.businessPhone}
                    </div>

                    {/* TRA Information if detailed or enabled */}
                    {options.showTraInfo && (
                      <div className="text-[8px] font-mono text-black pt-1 border-t border-dotted border-black mt-1 space-y-0.5">
                        {db.settings.traTin && <div>TIN: {db.settings.traTin}</div>}
                        {db.settings.traVrn && <div>VRN: {db.settings.traVrn}</div>}
                        {db.settings.efdSerial && <div>EFD S/N: {db.settings.efdSerial}</div>}
                      </div>
                    )}
                  </div>

                  {/* Transaction Metadata */}
                  <div className="border-b-2 border-dashed border-black py-2 text-[8.5px] space-y-0.5 text-black">
                    <div className="flex justify-between">
                      <span className="font-medium">RECEIPT NO:</span>
                      <span className="font-black">{order.number}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-medium">DATE / TIME:</span>
                      <span className="font-bold">{formatDateTime(order.createdAt)}</span>
                    </div>

                    <div className="flex justify-between">
                      <span className="font-medium">CHANNEL:</span>
                      <span className="font-bold uppercase">{order.saleSource || 'POS'}</span>
                    </div>

                    {options.showCashierInfo && (
                      <div className="flex justify-between">
                        <span className="font-medium">CASHIER / OPERATOR:</span>
                        <span className="font-bold truncate max-w-[140px]">
                          {order.cashierName || branch?.managerName || 'Cashier 01'}
                        </span>
                      </div>
                    )}

                    <div className="flex justify-between">
                      <span className="font-medium">PAYMENT METHOD:</span>
                      <span className="font-black uppercase">
                        {order.paymentMethod || 'Cash'} ({(order.status === 'Refunded' ? 'REFUNDED' : order.paymentStatus || 'PAID').toUpperCase()})
                      </span>
                    </div>

                    {options.showCustomerInfo && (
                      <>
                        <div className="flex justify-between">
                          <span className="font-medium">CUSTOMER:</span>
                          <span className="font-bold truncate max-w-[140px]">{customer ? customer.name : 'Walk-in Customer'}</span>
                        </div>
                        {customer?.phone && (
                          <div className="flex justify-between">
                            <span className="font-medium">CUSTOMER TEL:</span>
                            <span className="font-bold">{customer.phone}</span>
                          </div>
                        )}
                        {customer?.tinNumber && (
                          <div className="flex justify-between">
                            <span className="font-medium">CUSTOMER TIN:</span>
                            <span className="font-bold">{customer.tinNumber}</span>
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  {/* Items List */}
                  <div className="border-b-2 border-dashed border-black py-2">
                    <div className="font-bold text-[8.5px] uppercase text-black grid grid-cols-12 pb-1 border-b border-black">
                      <span className="col-span-6">ITEM / QTY</span>
                      <span className="col-span-3 text-right">PRICE</span>
                      <span className="col-span-3 text-right">TOTAL</span>
                    </div>
                    <div className="divide-y divide-dotted divide-slate-400 pt-1 space-y-1">
                      {order.items.map((item, idx) => (
                        <div key={idx} className="grid grid-cols-12 items-start text-[8.5px] text-black pt-1">
                          <div className="col-span-6 pr-1">
                            <div className="font-bold text-black truncate">{item.name}</div>
                            <div className="text-[7.5px] text-black font-mono">
                              {item.quantity} x {formatCurrency(item.price)}
                              {options.showDiscounts && item.itemDiscount && item.itemDiscount > 0 ? (
                                <span className="font-bold ml-1"> (-{formatCurrency(item.itemDiscount)})</span>
                              ) : null}
                            </div>
                          </div>
                          <div className="col-span-3 text-right text-black font-mono">{formatCurrency(item.price)}</div>
                          <div className="col-span-3 text-right font-black text-black font-mono">
                            {formatCurrency(item.price * item.quantity)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Totals & Tax Breakdown */}
                  <div className="space-y-1 text-[9px] border-b-2 border-dashed border-black py-2 text-black">
                    <div className="flex justify-between text-black">
                      <span>SUBTOTAL (Net):</span>
                      <span className="font-mono">{formatCurrency(order.subtotal)}</span>
                    </div>
                    {order.discount > 0 && (
                      <div className="flex justify-between text-black">
                        <span>DISCOUNT (Punguzo):</span>
                        <span className="font-mono">-{formatCurrency(order.discount)}</span>
                      </div>
                    )}
                    {order.tax > 0 && (
                      <div className="flex justify-between text-black">
                        <span>VAT (18%):</span>
                        <span className="font-mono">{formatCurrency(order.tax)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-[11px] font-black text-black pt-1 border-t-2 border-black">
                      <span>TOTAL ({db.settings.currency || 'TZS'}):</span>
                      <span className="font-mono tabular-nums">{formatCurrency(order.total)}</span>
                    </div>

                    {order.paymentsBreakdown && order.paymentsBreakdown.length > 0 && (
                      <div className="pt-1.5 mt-1 border-t border-dotted border-black space-y-0.5 text-[8px]">
                        <div className="font-bold uppercase">PAYMENT SPLITS:</div>
                        {order.paymentsBreakdown.map((split, sIdx) => (
                          <div key={sIdx} className="flex justify-between gap-2">
                            <span className="truncate">
                              {split.method}
                              {split.reference ? ` (${split.reference})` : ''}
                              {split.verificationStatus === 'Pending Verification' ? ' [PENDING]' : ''}
                            </span>
                            <span className="font-mono font-bold flex-shrink-0">{formatCurrency(split.amount)}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {order.cashTendered !== undefined && order.cashTendered > 0 && (
                      <div className="pt-1 border-t border-dotted border-black space-y-0.5 text-[8.5px]">
                        <div className="flex justify-between">
                          <span>CASH TENDERED:</span>
                          <span className="font-mono font-bold">{formatCurrency(order.cashTendered)}</span>
                        </div>
                        <div className="flex justify-between font-black">
                          <span>CHANGE DUE:</span>
                          <span className="font-mono">{formatCurrency(order.changeDue || 0)}</span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* QR Code Verification Stamp */}
                  {options.showQrCode && (
                    <div className="text-center pt-2 space-y-1">
                      <div className="inline-block bg-white p-1 border border-black rounded-xs">
                        <canvas ref={qrCanvasRef}></canvas>
                      </div>
                      <div className="text-[7.5px] text-black leading-tight font-mono">
                        Verification Code: {order.number}
                        <br />
                        {db.settings.businessName}
                      </div>
                    </div>
                  )}

                  {/* Footer Blessing & Receipt Cut Line */}
                  <div className="text-center pt-2.5 border-t-2 border-dashed border-black space-y-0.5 text-[8.5px] text-black">
                    <div className="font-black uppercase tracking-wide">
                      ASANTE KWA KUNUNUA NASI - KARIBU TENA!
                    </div>
                    <div className="text-[7.5px] text-black">
                      Goods once sold are returnable within 48h with receipt
                    </div>
                    <div className="text-[7px] text-black tracking-widest pt-1 font-mono">
                      - - - - - - - - CUT HERE - - - - - - - -
                    </div>
                  </div>
                </>
              )}

              {/* -------------------------------------------------------- */}
              {/* LAYOUT 3: BANK / TERMINAL SLIP (CRDB / NMB / MPESA STYLE) */}
              {/* -------------------------------------------------------- */}
              {selectedLayout === 'bank_slip' && (
                <div className="space-y-2 text-black">
                  <div className="text-center border-b-2 border-black pb-2 space-y-0.5">
                    <div className="font-black text-xs uppercase tracking-wider">
                      ELECTRONIC TRANSACTION SLIP
                    </div>
                    <h2 className="text-sm font-black uppercase">{db.settings.businessName}</h2>
                    <div className="text-[8px]">{branch?.address || 'Kariakoo, Dar es Salaam'}</div>
                    <div className="text-[8px] font-mono">TID: 88204910 · MID: 9002102</div>
                  </div>

                  <div className="border-b border-black py-1.5 text-[8.5px] font-mono space-y-0.5">
                    <div className="flex justify-between">
                      <span>TXN TYPE:</span>
                      <span className="font-black uppercase">SALE / PURCHASE</span>
                    </div>
                    <div className="flex justify-between">
                      <span>PAYMENT:</span>
                      <span className="font-black uppercase">{order.paymentMethod || 'CRDB Bank / Mobile'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>ORDER REF:</span>
                      <span className="font-black">{order.number}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>AUTH CODE:</span>
                      <span className="font-black">APRV-{order.number.slice(-4)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>DATE / TIME:</span>
                      <span>{formatDateTime(order.createdAt)}</span>
                    </div>
                    {order.cashierName && (
                      <div className="flex justify-between">
                        <span>CASHIER:</span>
                        <span className="font-bold truncate max-w-[120px]">{order.cashierName}</span>
                      </div>
                    )}
                  </div>

                  <div className="py-2 text-center border-b-2 border-black">
                    <div className="text-[9px] uppercase font-bold">
                      {order.paymentStatus === 'Pending Verification'
                        ? 'AMOUNT PENDING VERIFICATION'
                        : order.status === 'Refunded'
                        ? 'REFUNDED AMOUNT'
                        : 'TOTAL AMOUNT PAID'}
                    </div>
                    <div className="text-base font-black font-mono tracking-tight pt-0.5 tabular-nums">
                      {formatCurrency(order.total)}
                    </div>
                    <div className="text-[8px] text-black font-semibold pt-0.5 uppercase">
                      {order.status === 'Refunded'
                        ? 'TRANSACTION REFUNDED'
                        : order.paymentStatus === 'Pending Verification'
                        ? 'AWAITING MOBILE MONEY CONFIRMATION'
                        : 'TRANSACTION SUCCESSFUL / APPROVED'}
                    </div>
                  </div>

                  {options.showQrCode && (
                    <div className="text-center pt-1">
                      <div className="inline-block bg-white p-1 border border-black">
                        <canvas ref={qrCanvasRef}></canvas>
                      </div>
                      <div className="text-[7.5px] font-mono pt-0.5">RRN: {order.number}</div>
                    </div>
                  )}

                  <div className="pt-3 border-t border-dashed border-black text-center text-[8px] space-y-1">
                    <div className="font-bold">CUSTOMER ACKNOWLEDGMENT</div>
                    <div className="pt-4 border-b border-black w-36 mx-auto"></div>
                    <div className="text-[7px]">Customer Signature</div>
                    <div className="font-black uppercase pt-1 tracking-widest text-[8px]">*** CUSTOMER COPY ***</div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Modal Bottom Footer (No-Print) */}
        <div className="no-print p-4 bg-white border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="text-xs text-slate-500 font-medium text-center sm:text-left">
            <span>{language === 'sw' ? 'Muundo Uliochaguliwa:' : 'Active Layout:'} </span>
            <strong className="text-slate-800">
              {layoutCards.find(c => c.id === selectedLayout)?.title || selectedLayout}
            </strong>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 sm:flex-none px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl transition-colors cursor-pointer"
            >
              {language === 'sw' ? 'Ghairi' : 'Cancel'}
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="flex-1 sm:flex-none px-5 py-2.5 bg-[#005B3A] hover:bg-[#00472D] text-white font-black text-xs rounded-xl shadow-md transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              <Printer className="w-4 h-4" />
              <span>{language === 'sw' ? 'Chapa Risiti (Thermal)' : 'Print Thermal Receipt'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
