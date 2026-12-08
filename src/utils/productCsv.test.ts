import { describe, it, expect } from 'vitest';
import {
  parseCsvString,
  validateAndParseProductCsv,
  generateProductCsvTemplate
} from './productCsv';
import { Category, Supplier, Branch, Product } from '../types/erp';

describe('productCsv utilities', () => {
  const mockCategories: Category[] = [
    { id: 'cat1', name: 'Beverages', description: 'Drinks' },
    { id: 'cat2', name: 'Food & Grain', description: 'Dry foods' }
  ];

  const mockSuppliers: Supplier[] = [
    {
      id: 's1',
      number: 'SUP-0001',
      company: 'Tanzania Breweries',
      contact: 'TBL Rep',
      phone: '0712345678',
      email: 'tbl@example.com',
      address: 'Dar',
      status: 'Active',
      createdAt: '2026-01-01'
    }
  ];

  const mockBranches: Branch[] = [
    {
      id: 'br1',
      code: 'BR-001',
      name: 'Kariakoo Branch',
      city: 'Dar es Salaam',
      address: 'Kariakoo Market',
      phone: '0712345678',
      isHeadquarters: true,
      status: 'Active'
    }
  ];

  const mockExistingProducts: Product[] = [
    {
      id: 'prod-001',
      code: 'PRD-0001',
      name: 'Safari Lager 500ml',
      sku: 'BEV-SAF-500',
      barcode: '6161001',
      categoryId: 'cat1',
      branchId: 'br1',
      supplierId: 's1',
      purchasePrice: 2800,
      sellingPrice: 3500,
      quantity: 50,
      minStock: 10,
      unit: 'bottle',
      status: 'Active',
      createdAt: '2026-01-01'
    }
  ];

  it('correctly parses RFC 4180 CSV strings with quotes, commas, and newlines', () => {
    const csv = `Name,SKU,SellingPrice\n"Special, Premium Coffee",COF-01,5000\n"Bread ""Special""",BRD-02,2000`;
    const rows = parseCsvString(csv);

    expect(rows.length).toBe(3);
    expect(rows[1][0]).toBe('Special, Premium Coffee');
    expect(rows[1][1]).toBe('COF-01');
    expect(rows[1][2]).toBe('5000');
    expect(rows[2][0]).toBe('Bread "Special"');
  });

  it('validates required fields and detects updates vs new products', () => {
    const csv = `Name,SKU,Selling Price,Cost,Stock,Category
Safari Lager 500ml,BEV-SAF-500,3800,2900,100,Beverages
Azam Energy Drink,EN-AZAM-01,1500,1000,50,Beverages
Invalid No Price,INV-01,,500,10,Beverages
,MISSING-NAME,2000,1000,5,Beverages`;

    const result = validateAndParseProductCsv(
      csv,
      mockCategories,
      mockSuppliers,
      mockBranches,
      mockExistingProducts,
      'br1'
    );

    expect(result.totalRows).toBe(4);
    expect(result.validRows.length).toBe(2);
    expect(result.invalidRows.length).toBe(2);

    // First item is an existing product (update)
    expect(result.validRows[0].isUpdate).toBe(true);
    expect(result.validRows[0].productData.id).toBe('prod-001');
    expect(result.validRows[0].productData.sellingPrice).toBe(3800);
    expect(result.validRows[0].productData.quantity).toBe(100);

    // Second item is a new product
    expect(result.validRows[1].isUpdate).toBe(false);
    expect(result.validRows[1].productData.name).toBe('Azam Energy Drink');
    expect(result.validRows[1].productData.sellingPrice).toBe(1500);

    // Invalid rows have proper errors
    expect(result.invalidRows[0].errors[0]).toContain('Selling price is required');
    expect(result.invalidRows[1].errors[0]).toContain('Product name is required');
  });

  it('generates a CSV template containing headers and sample data', () => {
    const template = generateProductCsvTemplate(mockCategories, mockSuppliers, mockBranches);
    expect(template).toContain('Name');
    expect(template).toContain('SKU');
    expect(template).toContain('SellingPrice');
    expect(template).toContain('Safari Lager');
  });
});
