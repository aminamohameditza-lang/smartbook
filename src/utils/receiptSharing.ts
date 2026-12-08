import { Order, BusinessSettings } from '../types/erp';
import { createInvoicePdfDoc } from './pdfExport';

export interface ReceiptSummaryOptions {
  businessName?: string;
  branchName?: string;
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  referenceCode?: string;
  language?: 'en' | 'sw';
  brandTitle?: string;
}

/**
 * Format currency number in Tanzanian Shillings format
 */
function formatCurrencyTzs(amount: number): string {
  const rounded = Math.round(Number(amount) || 0);
  return `TZS ${rounded.toLocaleString('en-US')}`;
}

/**
 * Clean and standardize Tanzanian and international phone numbers for WhatsApp
 */
export function formatWhatsAppPhone(phone?: string | null): string {
  if (!phone) return '';
  const digits = phone.replace(/[^0-9]/g, '');
  if (!digits) return '';

  // Tanzanian local 07xx / 06xx -> 2557xx / 2556xx
  if (digits.startsWith('0') && digits.length === 10) {
    return `255${digits.slice(1)}`;
  }
  // Already starting with 255
  if (digits.startsWith('255')) {
    return digits;
  }
  return digits;
}

/**
 * Basic email validation
 */
export function isValidEmailAddress(email?: string | null): boolean {
  if (!email || typeof email !== 'string') return false;
  const trimmed = email.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

/**
 * Generates a comprehensive, professional plain-text receipt summary
 * containing all required details for WhatsApp, SMS, and Email bodies.
 */
export function generateReceiptSummaryText(
  order: Order,
  options: ReceiptSummaryOptions = {}
): string {
  const {
    businessName = 'milemarket',
    branchName = 'Flagship Store',
    customerName,
    customerPhone,
    customerEmail,
    referenceCode,
    language = 'en',
    brandTitle
  } = options;

  const isSw = language === 'sw';
  const effectiveRef =
    referenceCode ||
    (order.id && order.id.length >= 16
      ? order.id.replace(/-/g, '').slice(0, 16).toLowerCase()
      : order.number);

  const formattedDate = new Date(order.createdAt || Date.now()).toLocaleString('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short'
  });

  const payer = customerName || (order as any).customerName || (isSw ? 'Mteja wa Kawaida' : 'Walk-in Customer');

  // Build Itemized list
  const itemsLines =
    order.items && order.items.length > 0
      ? order.items.map((it, idx) => {
          const itemTotal = (it.price || 0) * (it.quantity || 1);
          return `${idx + 1}. ${it.name}\n   ${it.quantity}x @ ${formatCurrencyTzs(it.price)} = ${formatCurrencyTzs(itemTotal)}`;
        })
      : [`1. ${order.notes || (isSw ? 'Mauzo ya Rejareja' : 'Retail Sale')} (1x) = ${formatCurrencyTzs(order.total)}`];

  const lines: string[] = [
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
    `🧾 ${businessName.toUpperCase()}`,
    `${brandTitle ? `🏛️ ${brandTitle.toUpperCase()} • ` : ''}${isSw ? 'RISITI RASMI YA MAUZO' : 'OFFICIAL SALES RECEIPT'}`,
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
    `📄 ${isSw ? 'Nambari ya Risiti' : 'Receipt Number'}: ${order.number}`,
    `🔢 ${isSw ? 'Kumbukumbu ya Malipo' : 'Payment Reference'}: ${effectiveRef}`,
    `📅 ${isSw ? 'Tarehe & Saa' : 'Date & Time'}: ${formattedDate}`,
    `👤 ${isSw ? 'Mteja' : 'Customer'}: ${payer}${customerPhone ? ` (${customerPhone})` : ''}${customerEmail ? ` <${customerEmail}>` : ''}`,
    `🏪 ${isSw ? 'Tawi / Duka' : 'Branch / Store'}: ${branchName}`,
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
    `📦 ${isSw ? 'BIDHAA ZILIZONUNULIWA' : 'ITEMS PURCHASED'}:`,
    ...itemsLines,
    `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
    `📋 ${isSw ? 'Jumla Ndogo' : 'Subtotal'}: ${formatCurrencyTzs(order.subtotal || order.total)}`
  ];

  if (order.discount && order.discount > 0) {
    lines.push(`🏷️ ${isSw ? 'Punguzo' : 'Discount'}: -${formatCurrencyTzs(order.discount)}`);
  }

  if (order.tax && order.tax > 0) {
    lines.push(`🏛️ ${isSw ? 'Kodi (VAT 18%)' : 'Tax / VAT (18%)'}: ${formatCurrencyTzs(order.tax)}`);
  }

  lines.push(`💰 ${isSw ? 'JUMLA KUU' : 'TOTAL AMOUNT'}: ${formatCurrencyTzs(order.total)}`);
  lines.push(`💳 ${isSw ? 'Njia ya Malipo' : 'Payment Method'}: ${order.paymentMethod || 'Cash'}`);
  lines.push(`✅ ${isSw ? 'Hali ya Malipo' : 'Payment Status'}: ${order.paymentStatus || 'Paid'}`);

  if (order.status) {
    lines.push(`📦 ${isSw ? 'Hali ya Agizo' : 'Order Status'}: ${order.status}`);
  }

  lines.push(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
  lines.push(`✨ ${isSw ? 'Asante kwa kununua nasi! Karibu tena.' : 'Thank you for your business! Please visit us again.'}`);
  lines.push(`🔗 ${isSw ? 'Thibitisha Risiti' : 'Verify Receipt'}: https://milepos.co.tz/verify?ref=${effectiveRef}`);

  return lines.join('\n');
}

/**
 * Generates the WhatsApp share URL with properly encoded message
 */
export function getWhatsAppShareUrl(
  order: Order,
  options: ReceiptSummaryOptions = {}
): string {
  const summary = generateReceiptSummaryText(order, options);
  const encoded = encodeURIComponent(summary);
  const cleanPhone = formatWhatsAppPhone(options.customerPhone);

  if (cleanPhone) {
    return `https://wa.me/${cleanPhone}?text=${encoded}`;
  }
  return `https://wa.me/?text=${encoded}`;
}

/**
 * Generates email sharing parameters
 */
export function getEmailShareData(
  order: Order,
  options: ReceiptSummaryOptions & { recipientEmail?: string } = {}
): {
  mailtoUrl: string;
  subject: string;
  body: string;
  recipient: string;
  isValidEmail: boolean;
} {
  const targetEmail = (options.recipientEmail || options.customerEmail || '').trim();
  const isValid = isValidEmailAddress(targetEmail);
  const businessName = options.businessName || 'milemarket';
  const subject = `Receipt #${order.number} - ${businessName}`;
  const body = generateReceiptSummaryText(order, options);

  const recipientPart = isValid ? encodeURIComponent(targetEmail) : '';
  const mailtoUrl = `mailto:${recipientPart}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

  return {
    mailtoUrl,
    subject,
    body,
    recipient: targetEmail,
    isValidEmail: isValid
  };
}

/**
 * Generates a Blob representing the PDF invoice
 */
export function getInvoicePdfBlob(
  order: Order,
  settings?: BusinessSettings,
  branchName?: string
): { blob: Blob; filename: string } {
  const doc = createInvoicePdfDoc(order, settings, branchName);
  const blob = doc.output('blob');
  const filename = `receipt_${order.number}.pdf`;
  return { blob, filename };
}

/**
 * Attempts device-native sharing (e.g. on mobile with file attachments)
 */
export async function shareReceiptViaNative(
  order: Order,
  options: ReceiptSummaryOptions = {},
  pdfBlob?: Blob
): Promise<{ success: boolean; method: 'native_file' | 'native_text' | 'unsupported'; error?: string }> {
  if (typeof navigator === 'undefined' || !navigator.share) {
    return { success: false, method: 'unsupported' };
  }

  const title = `Receipt #${order.number} - ${options.businessName || 'milemarket'}`;
  const text = generateReceiptSummaryText(order, options);
  const filename = `receipt_${order.number}.pdf`;

  // 1. Try sharing with PDF file if supported by navigator.canShare
  if (pdfBlob && typeof File !== 'undefined' && navigator.canShare) {
    try {
      const file = new File([pdfBlob], filename, { type: 'application/pdf' });
      const shareData = {
        title,
        text,
        files: [file]
      };

      if (navigator.canShare(shareData)) {
        await navigator.share(shareData);
        return { success: true, method: 'native_file' };
      }
    } catch (err: any) {
      if (err.name === 'AbortError') {
        return { success: false, method: 'native_file', error: 'Share was cancelled by user' };
      }
      // Fallback to text sharing below
    }
  }

  // 2. Fallback to native text sharing
  try {
    await navigator.share({
      title,
      text
    });
    return { success: true, method: 'native_text' };
  } catch (err: any) {
    if (err.name === 'AbortError') {
      return { success: false, method: 'native_text', error: 'Share was cancelled by user' };
    }
    return { success: false, method: 'unsupported', error: err?.message };
  }
}
