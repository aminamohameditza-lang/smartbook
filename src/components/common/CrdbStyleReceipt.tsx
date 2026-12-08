import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Order, Customer, Branch } from '../../types/erp';
import { Check, Copy, ExternalLink, QrCode as QrCodeIcon } from 'lucide-react';

export type ReceiptBrandType = 'crdb' | 'nmb' | 'mpesa' | 'halotel' | 'tigo' | 'airtel' | 'store';

interface CrdbStyleReceiptProps {
  order: Order;
  customer?: Customer | null;
  branch?: Branch | null;
  businessName?: string;
  cashTendered?: number;
  cashChange?: number;
  brand?: ReceiptBrandType;
  language?: 'sw' | 'en';
  receiptContainerRef?: React.RefObject<HTMLDivElement | null>;
  onCopyReference?: () => void;
}

export const CrdbStyleReceipt: React.FC<CrdbStyleReceiptProps> = ({
  order,
  customer,
  branch,
  businessName = 'milemarket',
  cashTendered,
  cashChange,
  brand = 'crdb',
  language = 'sw',
  receiptContainerRef,
  onCopyReference
}) => {
  const qrCanvasRef = useRef<HTMLCanvasElement>(null);
  const [refCopied, setRefCopied] = useState(false);

  // Derive reference code (e.g. 1a1260e80fb13b75 like screenshot)
  const referenceCode = React.useMemo(() => {
    if (order.id && order.id.length >= 16) {
      return order.id.replace(/-/g, '').slice(0, 16).toLowerCase();
    }
    // Deterministic 16-hex code from order number and date
    let hash = 0;
    const str = `${order.number}-${order.createdAt}-${order.total}`;
    for (let i = 0; i < str.length; i++) {
      hash = (hash << 5) - hash + str.charCodeAt(i);
      hash |= 0;
    }
    const hex1 = Math.abs(hash).toString(16).padStart(8, '0');
    const hex2 = (Math.abs(hash * 31 + 7919) % 0xffffffff).toString(16).padStart(8, '0');
    return `${hex1}${hex2}`.slice(0, 16);
  }, [order.id, order.number, order.createdAt, order.total]);

  // Format date and time matching the image: "10/10/2026, 04:44 Pm"
  const formattedDateTime = React.useMemo(() => {
    try {
      const d = new Date(order.createdAt || Date.now());
      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const year = d.getFullYear();
      let hours = d.getHours();
      const minutes = String(d.getMinutes()).padStart(2, '0');
      const ampm = hours >= 12 ? 'Pm' : 'Am';
      hours = hours % 12;
      hours = hours ? hours : 12;
      const strHours = String(hours).padStart(2, '0');
      return `${day}/${month}/${year}, ${strHours}:${minutes} ${ampm}`;
    } catch {
      return new Date().toLocaleString();
    }
  }, [order.createdAt]);

  // Format Amount in TZS 15,000.00 style
  const formattedAmount = React.useMemo(() => {
    const total = Number(order.total) || 0;
    return `TZS ${total.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }, [order.total]);

  // Derive items description string
  const itemsDescription = React.useMemo(() => {
    if (order.notes && order.notes.trim()) {
      return order.notes.trim();
    }
    if (!order.items || order.items.length === 0) {
      return language === 'sw' ? 'Mauzo ya Rejareja' : 'Retail Sales Transaction';
    }
    if (order.items.length === 1) {
      return `${order.items[0].name} (${order.items[0].quantity}x)`;
    }
    const firstTwo = order.items.slice(0, 2).map(i => `${i.quantity}x ${i.name}`).join(', ');
    if (order.items.length > 2) {
      return `${firstTwo} +${order.items.length - 2} ${language === 'sw' ? 'nyingine' : 'more'}`;
    }
    return firstTwo;
  }, [order.items, order.notes, language]);

  // Payer / Customer Name
  const payerName = customer?.name || (order as any).customerName || (language === 'sw' ? 'Mteja wa Pesa Taslimu' : 'Walk-in Customer');

  // Recipient / Business details
  const recipientName = branch?.name || businessName;
  const recipientPhone = branch?.phone || '+255 754 000 000';

  // Transaction method label
  const transactionMethodLabel = React.useMemo(() => {
    const pm = (order.paymentMethod || 'Cash').toLowerCase();
    if (pm.includes('m-pesa') || pm.includes('mpesa') || pm.includes('vodacom')) return 'M-Pesa';
    if (pm.includes('halotel') || pm.includes('halo')) return 'Halotel';
    if (pm.includes('tigo')) return 'Tigo Pesa';
    if (pm.includes('airtel')) return 'Airtel Money';
    if (pm.includes('crdb')) return 'CRDB Bank';
    if (pm.includes('nmb')) return 'NMB Bank';
    if (pm.includes('card') || pm.includes('kadi')) return 'Visa / Mastercard';
    if (brand === 'halotel') return 'Halotel';
    if (brand === 'crdb') return 'CRDB Bank';
    if (brand === 'nmb') return 'NMB Bank';
    if (brand === 'mpesa') return 'M-Pesa';
    return order.paymentMethod || 'Cash';
  }, [order.paymentMethod, brand]);

  // Generate crisp QR code
  useEffect(() => {
    if (qrCanvasRef.current) {
      const qrData = `https://milepos.co.tz/verify?ref=${referenceCode}&amt=${order.total}&date=${encodeURIComponent(order.createdAt)}&num=${order.number}`;
      QRCode.toCanvas(
        qrCanvasRef.current,
        qrData,
        {
          width: 110,
          margin: 1,
          color: {
            dark: '#111827',
            light: '#ffffff'
          }
        },
        err => {
          if (err) console.error('Failed to generate receipt QR:', err);
        }
      );
    }
  }, [referenceCode, order.total, order.createdAt, order.number]);

  const handleCopyRef = () => {
    navigator.clipboard?.writeText(referenceCode);
    setRefCopied(true);
    if (onCopyReference) onCopyReference();
    setTimeout(() => setRefCopied(false), 2000);
  };

  return (
    <div className="flex justify-center w-full select-text py-2">
      {/* Outer Card with Ticket Curvature & Drop Shadow */}
      <div
        ref={receiptContainerRef as any}
        data-receipt-card="true"
        className="relative w-full max-w-[390px] bg-white rounded-[32px] shadow-2xl border border-slate-200/90 overflow-hidden text-slate-800 transition-all font-sans"
        style={{
          boxShadow: '0 20px 45px -10px rgba(15, 23, 42, 0.18), 0 8px 16px -6px rgba(15, 23, 42, 0.08)'
        }}
      >
        {/* ================================================================= */}
        {/* Subtle Bank Watermark / Security Texture Background Pattern */}
        {/* Matches the vertical hatched security pattern on the reference receipt */}
        {/* ================================================================= */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none z-0 opacity-[0.055]"
          style={{
            backgroundImage: `url("data:image/svg+xml,%3Csvg width='40' height='48' viewBox='0 0 40 48' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' stroke='%23005B3A' stroke-width='0.8'%3E%3Crect x='4' y='4' width='14' height='18' rx='2' /%3E%3Cline x1='6' y1='8' x2='16' y2='8' /%3E%3Cline x1='6' y1='12' x2='16' y2='12' /%3E%3Cline x1='6' y1='16' x2='16' y2='16' /%3E%3Crect x='22' y='26' width='14' height='18' rx='2' /%3E%3Cline x1='24' y1='30' x2='34' y2='30' /%3E%3Cline x1='24' y1='34' x2='34' y2='34' /%3E%3Cline x1='24' y1='38' x2='34' y2='38' /%3E%3C/g%3E%3C/svg%3E")`,
            backgroundRepeat: 'repeat'
          }}
        />

        {/* ================================================================= */}
        {/* 1. TOP HEADER BRAND BANNER (Above Notches) */}
        {/* ================================================================= */}
        <div className="relative z-10 pt-6 pb-4 px-6 flex flex-col items-center justify-center">
          {brand === 'crdb' && (
            <div className="flex flex-col items-center select-none">
              {/* Official CRDB Logo Reproduction */}
              <div className="flex items-center gap-1">
                <span className="text-[#008744] font-black text-2xl tracking-tighter leading-none">
                  CR<span className="inline-block scale-y-110">D</span>B
                </span>
              </div>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="text-[#008744] font-bold text-xs tracking-widest">≡</span>
                <span className="bg-[#008744] text-white px-2 py-0.5 rounded-[3px] text-xs font-black tracking-widest uppercase shadow-2xs">
                  BANK
                </span>
                <span className="text-[#008744] font-bold text-xs tracking-widest">≡</span>
              </div>
              <p className="text-[#008744] text-[10.5px] italic font-serif font-medium mt-1 tracking-tight">
                The bank that listens
              </p>
            </div>
          )}

          {brand === 'nmb' && (
            <div className="flex flex-col items-center select-none">
              <div className="flex items-center gap-1">
                <span className="text-[#003B70] font-black text-2xl tracking-tight leading-none">
                  NMB
                </span>
                <span className="bg-[#F68B1F] text-white px-2 py-0.5 rounded-[4px] text-xs font-black uppercase">
                  BANK
                </span>
              </div>
              <p className="text-[#003B70] text-[10.5px] font-sans font-semibold mt-1 tracking-tight">
                Close to you
              </p>
            </div>
          )}

          {brand === 'mpesa' && (
            <div className="flex flex-col items-center select-none">
              <div className="flex items-center gap-1.5">
                <div className="w-5 h-5 rounded-full bg-[#E60000] flex items-center justify-center text-white text-[11px] font-black">
                  M
                </div>
                <span className="text-[#E60000] font-black text-xl tracking-tight">
                  M-PESA
                </span>
              </div>
              <p className="text-slate-600 text-[10px] font-sans font-medium mt-0.5">
                Vodacom Tanzania
              </p>
            </div>
          )}

          {brand === 'halotel' && (
            <div className="flex flex-col items-center select-none">
              <span className="text-[#F37021] font-black text-2xl tracking-tight leading-none">
                halotel
              </span>
              <p className="text-slate-600 text-[10px] font-sans font-medium mt-0.5">
                HaloPesa Financial Services
              </p>
            </div>
          )}

          {brand === 'tigo' && (
            <div className="flex flex-col items-center select-none">
              <span className="text-[#002B49] font-black text-2xl tracking-tight leading-none">
                tigo <span className="text-[#0092D0]">pesa</span>
              </span>
              <p className="text-slate-600 text-[10px] font-sans font-medium mt-0.5">
                Rahisi, Salama, Haraka
              </p>
            </div>
          )}

          {brand === 'airtel' && (
            <div className="flex flex-col items-center select-none">
              <span className="text-[#E30613] font-black text-xl tracking-tight leading-none">
                airtel <span className="font-bold text-slate-800">money</span>
              </span>
              <p className="text-slate-600 text-[10px] font-sans font-medium mt-0.5">
                Airtel Tanzania
              </p>
            </div>
          )}

          {brand === 'store' && (
            <div className="flex flex-col items-center select-none text-center">
              <span className="text-[#005B3A] font-black text-xl tracking-tight leading-none">
                {businessName}
              </span>
              <p className="text-slate-500 text-[10px] font-sans font-medium mt-0.5">
                {branch?.name || 'milemarket · Smart Business Official Receipt'}
              </p>
            </div>
          )}
        </div>

        {/* ================================================================= */}
        {/* 2. TICKET PERFORATION & NOTCHES (Left & Right Cutouts) */}
        {/* ================================================================= */}
        <div className="relative w-full flex items-center justify-center my-0 z-10">
          {/* Left Cutout Punch Hole */}
          <div
            aria-hidden="true"
            className="absolute -left-3.5 w-7 h-7 rounded-full bg-[#E5ECE8] border-r border-slate-300/80 shadow-[inset_-3px_0_4px_rgba(0,0,0,0.06)]"
          />
          {/* Dashed Horizontal Perforation Fold Line */}
          <div className="w-[88%] border-t-[1.5px] border-dashed border-slate-300" />
          {/* Right Cutout Punch Hole */}
          <div
            aria-hidden="true"
            className="absolute -right-3.5 w-7 h-7 rounded-full bg-[#E5ECE8] border-l border-slate-300/80 shadow-[inset_3px_0_4px_rgba(0,0,0,0.06)]"
          />
        </div>

        {/* ================================================================= */}
        {/* 3. RECEIPT TITLE & CIRCULAR SUCCESS BADGE */}
        {/* ================================================================= */}
        <div className="relative z-10 px-7 pt-4 pb-2 text-center">
          <h2 className="text-slate-800 text-[13px] font-black tracking-[0.25em] uppercase">
            {language === 'sw' ? 'RISITI' : 'RECEIPT'}
          </h2>

          {/* Circular Success Checkmark Emblem */}
          <div className="my-3 flex justify-center">
            <div className="w-[52px] h-[52px] rounded-full border-[1.75px] border-[#66BB6A] bg-white flex items-center justify-center shadow-xs">
              <svg
                className="w-7 h-7 text-[#2E7D32]"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </div>
          </div>

          {/* Massive Amount Highlight */}
          <div className="font-black text-[27px] sm:text-[30px] text-slate-900 tracking-tight leading-none mb-5">
            {formattedAmount}
          </div>
        </div>

        {/* ================================================================= */}
        {/* 4. KEY-VALUE TRANSACTION DETAILS TABLE */}
        {/* Matches exactly the two-column alignment in the screenshot */}
        {/* ================================================================= */}
        <div className="relative z-10 px-7 space-y-3.5 text-[13px]">
          {/* Row 1: Aina ya muamala */}
          <div className="flex items-start justify-between gap-4">
            <span className="text-slate-400 font-normal shrink-0">
              {language === 'sw' ? 'Aina ya muamala' : 'Transaction Type'}
            </span>
            <span className="text-slate-900 font-semibold text-right">
              {transactionMethodLabel}
            </span>
          </div>

          {/* Row 2: Akaunti ya Kutoa */}
          <div className="flex items-start justify-between gap-4">
            <span className="text-slate-400 font-normal shrink-0">
              {language === 'sw' ? 'Akaunti ya Kutoa' : 'Sender / Payer'}
            </span>
            <span className="text-slate-900 font-semibold text-right max-w-[200px] truncate">
              {payerName}
            </span>
          </div>

          {/* Row 3: Mpokeaji */}
          <div className="flex items-start justify-between gap-4">
            <span className="text-slate-400 font-normal shrink-0">
              {language === 'sw' ? 'Mpokeaji' : 'Recipient'}
            </span>
            <div className="text-right">
              <div className="text-slate-900 font-semibold max-w-[210px] leading-tight">
                {recipientName}
              </div>
              <div className="text-slate-700 font-medium text-[12px] font-mono mt-0.5">
                {recipientPhone}
              </div>
            </div>
          </div>

          {/* Row 4: Maelezo */}
          <div className="flex items-start justify-between gap-4">
            <span className="text-slate-400 font-normal shrink-0">
              {language === 'sw' ? 'Maelezo' : 'Description'}
            </span>
            <span className="text-slate-900 font-semibold text-right max-w-[210px] leading-snug">
              {itemsDescription}
            </span>
          </div>

          {/* Row 5: Namba ya kumbukumbu ya malipo */}
          <div className="flex items-start justify-between gap-4">
            <span className="text-slate-400 font-normal shrink-0 max-w-[125px] leading-tight">
              {language === 'sw' ? 'Namba ya kumbukumbu ya malipo' : 'Payment Reference Number'}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-slate-900 font-mono font-bold text-[12.5px] select-all">
                {referenceCode}
              </span>
              <button
                type="button"
                onClick={handleCopyRef}
                title={language === 'sw' ? 'Nakili namba ya kumbukumbu' : 'Copy reference code'}
                className="p-1 text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 rounded transition-colors cursor-pointer"
              >
                {refCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          {/* Row 6: Tarehe ya muamala */}
          <div className="flex items-start justify-between gap-4">
            <span className="text-slate-400 font-normal shrink-0">
              {language === 'sw' ? 'Tarehe ya muamala' : 'Transaction Date'}
            </span>
            <span className="text-slate-900 font-semibold text-right text-[12.5px]">
              {formattedDateTime}
            </span>
          </div>

          {/* Row 7: Hali ya muamala */}
          <div className="flex items-start justify-between gap-4 pt-0.5">
            <span className="text-slate-400 font-normal shrink-0">
              {language === 'sw' ? 'Hali ya muamala' : 'Transaction Status'}
            </span>
            <span className="text-[#2E7D32] font-bold text-right text-[13px]">
              {language === 'sw' ? 'Imekamilika Kwa Mafanikio' : 'Completed Successfully'}
            </span>
          </div>

          {/* Optional Tendered / Change breakdown if available */}
          {cashChange !== undefined && cashChange > 0 && (
            <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[12px]">
              <span className="text-slate-500 font-medium">
                {language === 'sw' ? 'Chenji Iliyorudishwa' : 'Change Returned'}:
              </span>
              <span className="text-slate-900 font-mono font-bold">
                TZS {cashChange.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </span>
            </div>
          )}
        </div>

        {/* ================================================================= */}
        {/* 5. VERIFICATION QR CODE & CAPTION */}
        {/* ================================================================= */}
        <div className="relative z-10 pt-6 pb-6 px-7 flex flex-col items-center justify-center">
          <div className="bg-white p-1 rounded-xl border border-slate-200/80 shadow-2xs">
            <canvas ref={qrCanvasRef} className="block w-[104px] h-[104px]" />
          </div>
          <p className="text-slate-500 text-[11px] font-medium text-center mt-2.5 tracking-tight">
            {language === 'sw' ? 'Skani kuthibitisha uhalisia wa risiti' : 'Scan to verify receipt authenticity'}
          </p>
        </div>
      </div>
    </div>
  );
};
