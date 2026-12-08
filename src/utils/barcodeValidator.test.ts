import { describe, it, expect } from 'vitest';
import {
  sanitizeScannedInput,
  parseStructuredCode,
  computeEan13CheckDigit,
  isValidEan13,
  isBarcodeUnique,
  generateUniqueEan13Barcode,
  generateUniqueCode128Barcode
} from './barcodeValidator';
import { Product } from '../types/erp';

const makeProduct = (overrides: Partial<Product> = {}): Product => ({
  id: 'prd-1',
  businessId: 'biz-1',
  code: 'PRD-0001',
  name: 'Kilombero Rice 5kg',
  sku: 'RICE-5KG',
  barcode: '2001234567893',
  categoryId: 'cat-1',
  branchId: 'br-1',
  purchasePrice: 12000,
  sellingPrice: 15000,
  quantity: 25,
  minStock: 5,
  supplierId: 'sup-1',
  unit: 'bag',
  status: 'Active',
  createdAt: '2026-11-18T00:00:00.000Z',
  ...overrides
});

describe('barcodeValidator - sanitization, parsing & barcode generation', () => {
  it('sanitizes valid whitespace and control characters safely', () => {
    const res = sanitizeScannedInput('  2001234567893\r\n ');
    expect(res.valid).toBe(true);
    expect(res.value).toBe('2001234567893');
  });

  it('rejects empty, XSS, script URI, and oversized inputs', () => {
    expect(sanitizeScannedInput('   ').valid).toBe(false);
    expect(sanitizeScannedInput('<script>alert(1)</script>').valid).toBe(false);
    expect(sanitizeScannedInput('javascript:alert(1)').valid).toBe(false);
    expect(sanitizeScannedInput('img onerror=alert(1)').valid).toBe(false);
    expect(sanitizeScannedInput('X'.repeat(300)).valid).toBe(false);
  });

  it('parses structured MileMarket QR payloads with BARCODE:, CODE:, NEXUS:, and invoices', () => {
    const qrBarcode = parseStructuredCode(
      'MILE_PRODUCT|ID:prd-9|SKU:SUG-1|BARCODE:2009998887771|PRICE:3500'
    );
    expect(qrBarcode.kind).toBe('product');
    expect(qrBarcode.productId).toBe('prd-9');
    expect(qrBarcode.sku).toBe('SUG-1');
    expect(qrBarcode.barcode).toBe('2009998887771');
    expect(qrBarcode.primaryLookup).toBe('2009998887771');

    const qrCodeLegacy = parseStructuredCode(
      'MILE_PRODUCT|ID:prd-10|SKU:MILK-1|CODE:MM-10020030'
    );
    expect(qrCodeLegacy.kind).toBe('product');
    expect(qrCodeLegacy.code).toBe('MM-10020030');
    expect(qrCodeLegacy.primaryLookup).toBe('MM-10020030');

    const nexus = parseStructuredCode('NEXUS:prd-11:6201001001005:TEA-500');
    expect(nexus.kind).toBe('product');
    expect(nexus.productId).toBe('prd-11');
    expect(nexus.code).toBe('6201001001005');
    expect(nexus.sku).toBe('TEA-500');
    expect(nexus.primaryLookup).toBe('6201001001005');

    const inv = parseStructuredCode('MILE_INVOICE|ORDER:ORD-0042|RECEIPT:EFD-TZ-55432');
    expect(inv.kind).toBe('invoice');
    expect(inv.orderNumber).toBe('ORD-0042');
    expect(inv.receiptNumber).toBe('EFD-TZ-55432');

    const efd = parseStructuredCode('TRA_EFD|RECEIPT:EFD-TZ-99110');
    expect(efd.kind).toBe('invoice');
    expect(efd.receiptNumber).toBe('EFD-TZ-99110');
  });

  it('computes and validates GS1 Mod-10 EAN-13 check digits accurately', () => {
    // Known valid EAN-13: 400638133393 -> check digit 1
    expect(computeEan13CheckDigit('400638133393')).toBe('1');
    expect(isValidEan13('4006381333931')).toBe(true);
    expect(isValidEan13('4006381333939')).toBe(false);
    expect(isValidEan13('12345')).toBe(false);
    expect(() => computeEan13CheckDigit('12345')).toThrow();
  });

  it('enforces catalog uniqueness case-insensitively with exclusion support', () => {
    const catalog = [
      makeProduct({ id: 'p-1', barcode: 'MM-ALPHA01' }),
      makeProduct({ id: 'p-2', barcode: '2005556667772' })
    ];

    expect(isBarcodeUnique('mm-alpha01', catalog)).toBe(false);
    expect(isBarcodeUnique('mm-alpha01', catalog, 'p-1')).toBe(true);
    expect(isBarcodeUnique('MM-BETA02', catalog)).toBe(true);
    expect(isBarcodeUnique('', catalog)).toBe(true);
  });

  it('generates valid unique EAN-13 and CODE-128 barcodes not colliding with catalog', () => {
    const catalog = [makeProduct({ id: 'p-1', barcode: '2001112223334' })];
    const generatedEan = generateUniqueEan13Barcode(catalog, '200');
    expect(isValidEan13(generatedEan)).toBe(true);
    expect(generatedEan.startsWith('200')).toBe(true);
    expect(isBarcodeUnique(generatedEan, catalog)).toBe(true);

    const generatedCode128 = generateUniqueCode128Barcode(catalog, 'MM');
    expect(generatedCode128.startsWith('MM-')).toBe(true);
    expect(isBarcodeUnique(generatedCode128, catalog)).toBe(true);
  });
});
