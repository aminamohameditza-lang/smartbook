import { Product } from '../types/erp';

export interface SanitizedScanResult {
  valid: boolean;
  value: string;
  reason?: string;
}

export interface ParsedStructuredScan {
  kind: 'product' | 'invoice' | 'raw';
  primaryLookup: string;
  productId?: string;
  sku?: string;
  code?: string;
  barcode?: string;
  orderNumber?: string;
  receiptNumber?: string;
  raw: string;
}

const MAX_SCAN_LENGTH = 256;

/**
 * Sanitizes & validates barcode / QR input from camera decoders, USB/BT HID scanners, or manual entry.
 * Rejects control chars, HTML/script tags, javascript: URIs, and oversized payloads.
 */
export function sanitizeScannedInput(raw: string): SanitizedScanResult {
  if (typeof raw !== 'string') {
    return { valid: false, value: '', reason: 'Invalid barcode payload type.' };
  }

  // Strip ASCII control characters (except safe trimming whitespace)
  const withoutControl = raw.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!withoutControl) {
    return { valid: false, value: '', reason: 'Empty barcode input.' };
  }

  if (withoutControl.length > MAX_SCAN_LENGTH) {
    return {
      valid: false,
      value: '',
      reason: `Scanned code exceeds maximum allowed length (${MAX_SCAN_LENGTH} characters).`
    };
  }

  // Block HTML/XSS/Script URI payloads
  const lower = withoutControl.toLowerCase();
  if (
    /<|>|<script|javascript:|data:text\/html|onerror\s*=|onload\s*=/i.test(lower)
  ) {
    return {
      valid: false,
      value: '',
      reason: 'Rejected unsafe characters or script payload in barcode/QR input.'
    };
  }

  return { valid: true, value: withoutControl };
}

/**
 * Parses MileMarket structured QR payloads (MILE_PRODUCT|..., NEXUS:..., MILE_INVOICE|..., TRA_EFD|...)
 * Handles both `BARCODE:` (written by ErpContext) and `CODE:` (legacy QR format), plus SKU & ID.
 */
export function parseStructuredCode(rawInput: string): ParsedStructuredScan {
  const sanitized = sanitizeScannedInput(rawInput);
  if (!sanitized.valid) {
    return { kind: 'raw', primaryLookup: '', raw: '' };
  }
  const trimmed = sanitized.value;

  if (trimmed.startsWith('MILE_PRODUCT|')) {
    const segments = trimmed.slice('MILE_PRODUCT|'.length).split('|');
    let productId = '';
    let sku = '';
    let code = '';
    let barcode = '';
    for (const seg of segments) {
      if (seg.startsWith('ID:')) productId = seg.slice(3).trim();
      else if (seg.startsWith('SKU:')) sku = seg.slice(4).trim();
      else if (seg.startsWith('BARCODE:')) barcode = seg.slice(8).trim();
      else if (seg.startsWith('CODE:')) code = seg.slice(5).trim();
    }
    const primaryLookup = barcode || code || sku || productId || trimmed;
    return {
      kind: 'product',
      primaryLookup,
      productId: productId || undefined,
      sku: sku || undefined,
      code: code || undefined,
      barcode: barcode || undefined,
      raw: trimmed
    };
  }

  if (trimmed.startsWith('NEXUS:')) {
    const parts = trimmed.split(':');
    const productId = (parts[1] || '').trim();
    const code = (parts[2] || '').trim();
    const sku = (parts[3] || '').trim();
    const primaryLookup = code || sku || productId || trimmed;
    return {
      kind: 'product',
      primaryLookup,
      productId: productId || undefined,
      code: code || undefined,
      sku: sku || undefined,
      raw: trimmed
    };
  }

  if (trimmed.startsWith('MILE_INVOICE|') || trimmed.startsWith('TRA_EFD|')) {
    const segments = trimmed.split('|');
    let orderNumber = '';
    let receiptNumber = '';
    for (const seg of segments) {
      if (seg.startsWith('ORDER:')) orderNumber = seg.slice(6).trim();
      else if (seg.startsWith('RECEIPT:')) receiptNumber = seg.slice(8).trim();
    }
    return {
      kind: 'invoice',
      primaryLookup: orderNumber || receiptNumber || trimmed,
      orderNumber: orderNumber || undefined,
      receiptNumber: receiptNumber || undefined,
      raw: trimmed
    };
  }

  return {
    kind: 'raw',
    primaryLookup: trimmed,
    raw: trimmed
  };
}

/**
 * Computes GS1 Mod-10 check digit for a 12-digit EAN-13 payload.
 */
export function computeEan13CheckDigit(twelveDigits: string): string {
  const digits = twelveDigits.replace(/\D/g, '');
  if (digits.length !== 12) {
    throw new Error('EAN-13 check digit calculation requires exactly 12 numeric digits.');
  }
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const d = Number(digits[i]);
    sum += i % 2 === 0 ? d : d * 3;
  }
  const mod = sum % 10;
  return String(mod === 0 ? 0 : 10 - mod);
}

/**
 * Validates whether a string is a valid 13-digit EAN-13 barcode with a matching Mod-10 check digit.
 */
export function isValidEan13(code: string | undefined | null): boolean {
  if (!code) return false;
  const clean = code.trim();
  if (!/^\d{13}$/.test(clean)) return false;
  const expected = computeEan13CheckDigit(clean.slice(0, 12));
  return clean[12] === expected;
}

/**
 * Checks whether a barcode is unique within a product catalog (case-insensitive, trimmed).
 */
export function isBarcodeUnique(
  candidate: string | undefined | null,
  products: Product[],
  excludeProductId?: string
): boolean {
  const clean = (candidate || '').trim().toLowerCase();
  if (!clean) return true;
  return !products.some(p => {
    if (excludeProductId && p.id === excludeProductId) return false;
    return (p.barcode || '').trim().toLowerCase() === clean;
  });
}

/**
 * Generates a unique, valid 13-digit EAN-13 barcode using GS1 in-store prefix '200' by default.
 */
export function generateUniqueEan13Barcode(
  existingProducts: Product[],
  prefix: string = '200'
): string {
  const cleanPrefix = prefix.replace(/\D/g, '').slice(0, 3).padEnd(3, '2');
  const existing = new Set(
    existingProducts
      .map(p => (p.barcode || '').trim().toLowerCase())
      .filter(Boolean)
  );

  for (let attempt = 0; attempt < 200; attempt++) {
    const rand9 = String(Math.floor(100000000 + Math.random() * 900000000));
    const base12 = `${cleanPrefix}${rand9}`.slice(0, 12);
    const full13 = `${base12}${computeEan13CheckDigit(base12)}`;
    if (!existing.has(full13.toLowerCase())) {
      return full13;
    }
  }

  // Deterministic fallback with timestamp tail
  const tsTail = String(Date.now()).slice(-9).padStart(9, '0');
  const base12 = `${cleanPrefix}${tsTail}`.slice(0, 12);
  return `${base12}${computeEan13CheckDigit(base12)}`;
}

/**
 * Generates a unique CODE-128 compatible alphanumeric barcode string.
 */
export function generateUniqueCode128Barcode(
  existingProducts: Product[],
  prefix: string = 'MM'
): string {
  const cleanPrefix = prefix.replace(/[^A-Za-z0-9]/g, '').toUpperCase() || 'MM';
  const existing = new Set(
    existingProducts
      .map(p => (p.barcode || '').trim().toLowerCase())
      .filter(Boolean)
  );

  for (let attempt = 0; attempt < 200; attempt++) {
    const num = Math.floor(10000000 + Math.random() * 90000000);
    const candidate = `${cleanPrefix}-${num}`;
    if (!existing.has(candidate.toLowerCase())) {
      return candidate;
    }
  }

  return `${cleanPrefix}-${Date.now().toString().slice(-8)}`;
}
