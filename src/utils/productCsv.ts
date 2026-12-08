import { Product, Category, Supplier, Branch } from '../types/erp';

export interface CsvProductRow {
  name: string;
  sku: string;
  barcode?: string;
  category?: string;
  supplier?: string;
  branch?: string;
  purchasePrice?: number;
  sellingPrice: number;
  quantity?: number;
  minStock?: number;
  unit?: string;
  status?: 'Active' | 'Inactive';
  description?: string;
}

export interface ParsedProductPreview {
  rowIndex: number;
  raw: Record<string, string>;
  productData: Partial<Product>;
  isUpdate: boolean;
  existingProduct?: Product;
  errors: string[];
  warnings: string[];
  categoryName: string;
  supplierName: string;
  branchName: string;
}

export interface CsvValidationResult {
  totalRows: number;
  validRows: ParsedProductPreview[];
  invalidRows: ParsedProductPreview[];
  newCount: number;
  updateCount: number;
  errorCount: number;
}

/**
 * Robust RFC 4180 CSV string parser.
 * Handles quoted cells with escaped quotes (""), embedded commas, newlines, and strips UTF-8 BOM.
 */
export function parseCsvString(csvText: string): string[][] {
  if (!csvText) return [];

  // Strip UTF-8 Byte Order Mark (BOM) if present
  let cleanText = csvText.replace(/^\uFEFF/, '').trim();
  if (!cleanText) return [];

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let insideQuotes = false;
  let i = 0;
  const len = cleanText.length;

  while (i < len) {
    const char = cleanText[i];
    const nextChar = i + 1 < len ? cleanText[i + 1] : '';

    if (char === '"') {
      if (insideQuotes && nextChar === '"') {
        // Escaped quote: "" inside quotes becomes "
        currentCell += '"';
        i += 2;
        continue;
      } else {
        // Toggle quote state
        insideQuotes = !insideQuotes;
        i++;
        continue;
      }
    } else if (char === ',' && !insideQuotes) {
      currentRow.push(currentCell.trim());
      currentCell = '';
      i++;
      continue;
    } else if ((char === '\r' || char === '\n') && !insideQuotes) {
      // End of line
      currentRow.push(currentCell.trim());
      currentCell = '';

      // Check if row has any non-empty cells
      if (currentRow.some(cell => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];

      // Skip \r\n pair
      if (char === '\r' && nextChar === '\n') {
        i += 2;
      } else {
        i++;
      }
      continue;
    } else {
      currentCell += char;
      i++;
    }
  }

  // Flush remaining cell/row
  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    if (currentRow.some(cell => cell.length > 0)) {
      rows.push(currentRow);
    }
  }

  return rows;
}

/**
 * Normalizes header string for fuzzy matching (lowercased, punctuation removed).
 */
function normalizeHeaderKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Maps CSV column names to standardized Product field names.
 */
function mapHeaderToField(header: string): string | null {
  const norm = normalizeHeaderKey(header);

  // Name
  if (['name', 'productname', 'title', 'itemname', 'product', 'jinanabidhaa', 'jina'].includes(norm)) {
    return 'name';
  }
  // SKU
  if (['sku', 'itemcode', 'productsku', 'skunumber', 'skucode'].includes(norm)) {
    return 'sku';
  }
  // Barcode
  if (['barcode', 'barcode7digit', 'upc', 'ean', 'barcodenumber', 'code128'].includes(norm)) {
    return 'barcode';
  }
  // Code / Internal ID
  if (['code', 'productcode', 'id'].includes(norm)) {
    return 'code';
  }
  // Category
  if (['category', 'categoryname', 'categoryid', 'kategoria', 'dept', 'department'].includes(norm)) {
    return 'category';
  }
  // Supplier
  if (['supplier', 'suppliername', 'supplierid', 'vendor', 'muuzaji', 'distributor'].includes(norm)) {
    return 'supplier';
  }
  // Branch
  if (['branch', 'branchname', 'branchid', 'location', 'tawi', 'store'].includes(norm)) {
    return 'branch';
  }
  // Selling Price
  if (['sellingprice', 'price', 'retailprice', 'saleprice', 'beiyakuuza', 'bei'].includes(norm)) {
    return 'sellingPrice';
  }
  // Purchase Price / Cost
  if (['purchaseprice', 'costprice', 'cost', 'buyingprice', 'beiyakununua', 'gharama'].includes(norm)) {
    return 'purchasePrice';
  }
  // Quantity / Stock
  if (['quantity', 'qty', 'stock', 'stockquantity', 'inventory', 'idadi', 'currentstock'].includes(norm)) {
    return 'quantity';
  }
  // Min Stock / Reorder Point
  if (['minstock', 'minimumstock', 'reorderlevel', 'reorderpoint', 'alertstock', 'minquantity'].includes(norm)) {
    return 'minStock';
  }
  // Unit
  if (['unit', 'uom', 'measurementunit', 'kipimo', 'unittype'].includes(norm)) {
    return 'unit';
  }
  // Status
  if (['status', 'hali', 'active', 'state'].includes(norm)) {
    return 'status';
  }
  // Description
  if (['description', 'desc', 'details', 'notes', 'maelezo'].includes(norm)) {
    return 'description';
  }

  return null;
}

/**
 * Validates and parses a raw CSV string into previewable product items.
 */
export function validateAndParseProductCsv(
  csvText: string,
  categories: Category[],
  suppliers: Supplier[],
  branches: Branch[],
  existingProducts: Product[],
  defaultBranchId?: string
): CsvValidationResult {
  const parsedRows = parseCsvString(csvText);

  if (parsedRows.length < 2) {
    return {
      totalRows: 0,
      validRows: [],
      invalidRows: [],
      newCount: 0,
      updateCount: 0,
      errorCount: 0
    };
  }

  const rawHeaders = parsedRows[0];
  const headerMap: { [colIndex: number]: string } = {};

  rawHeaders.forEach((h, idx) => {
    const field = mapHeaderToField(h);
    if (field) {
      headerMap[idx] = field;
    }
  });

  const validRows: ParsedProductPreview[] = [];
  const invalidRows: ParsedProductPreview[] = [];

  for (let r = 1; r < parsedRows.length; r++) {
    const row = parsedRows[r];
    const rawRecord: Record<string, string> = {};
    const fieldValues: Record<string, string> = {};

    rawHeaders.forEach((h, idx) => {
      const val = row[idx] !== undefined ? row[idx].trim() : '';
      rawRecord[h] = val;
      const field = headerMap[idx];
      if (field) {
        fieldValues[field] = val;
      }
    });

    const errors: string[] = [];
    const warnings: string[] = [];

    // 1. Name validation
    const name = fieldValues.name || '';
    if (!name) {
      errors.push('Product name is required.');
    }

    // 2. Selling Price validation
    const rawSellingPrice = fieldValues.sellingPrice || '';
    const cleanSellingPriceStr = rawSellingPrice.replace(/[^0-9.-]/g, '');
    const sellingPrice = parseFloat(cleanSellingPriceStr);

    if (isNaN(sellingPrice) || sellingPrice <= 0) {
      errors.push('Selling price is required and must be greater than 0.');
    }

    // 3. Purchase Price validation
    const rawPurchasePrice = fieldValues.purchasePrice || '0';
    const cleanPurchasePriceStr = rawPurchasePrice.replace(/[^0-9.-]/g, '');
    const purchasePrice = parseFloat(cleanPurchasePriceStr) || 0;
    if (purchasePrice < 0) {
      warnings.push('Purchase price was negative; set to 0.');
    }

    // 4. Quantity validation
    const rawQuantity = fieldValues.quantity || '0';
    const cleanQuantityStr = rawQuantity.replace(/[^0-9.-]/g, '');
    const quantity = Math.max(0, parseInt(cleanQuantityStr, 10) || 0);

    // 5. Min Stock validation
    const rawMinStock = fieldValues.minStock || '5';
    const cleanMinStockStr = rawMinStock.replace(/[^0-9.-]/g, '');
    const minStock = Math.max(0, parseInt(cleanMinStockStr, 10) || 5);

    // 6. SKU validation and matching
    let sku = fieldValues.sku || '';
    if (!sku) {
      // Auto-generate preview SKU
      sku = `SKU-IMP-${Math.floor(1000 + Math.random() * 9000)}`;
      warnings.push(`SKU was blank; will auto-generate ${sku}.`);
    }

    // Match existing product by SKU or Code
    const cleanSkuLower = sku.toLowerCase();
    const existingProduct = existingProducts.find(
      p => p.sku?.toLowerCase() === cleanSkuLower || (fieldValues.code && p.code?.toLowerCase() === fieldValues.code.toLowerCase())
    );

    const isUpdate = Boolean(existingProduct);
    if (isUpdate && existingProduct) {
      warnings.push(`Matches existing product (${existingProduct.code} - ${existingProduct.name}); will update stock/details.`);
    }

    // 7. Category Resolution
    const rawCategory = fieldValues.category || '';
    let categoryId = categories[0]?.id || 'cat1';
    let resolvedCategoryName = categories[0]?.name || 'General';

    if (rawCategory) {
      const match = categories.find(
        c => c.name.toLowerCase() === rawCategory.toLowerCase() || c.id.toLowerCase() === rawCategory.toLowerCase()
      );
      if (match) {
        categoryId = match.id;
        resolvedCategoryName = match.name;
      } else {
        warnings.push(`Category "${rawCategory}" not found; assigned to default "${resolvedCategoryName}".`);
      }
    }

    // 8. Supplier Resolution
    const rawSupplier = fieldValues.supplier || '';
    let supplierId = suppliers[0]?.id || 's1';
    let resolvedSupplierName = suppliers[0]?.company || suppliers[0]?.contact || 'Primary Supplier';

    if (rawSupplier) {
      const match = suppliers.find(
        s => s.company.toLowerCase() === rawSupplier.toLowerCase() ||
             (s.contact && s.contact.toLowerCase() === rawSupplier.toLowerCase()) ||
             s.id.toLowerCase() === rawSupplier.toLowerCase()
      );
      if (match) {
        supplierId = match.id;
        resolvedSupplierName = match.company || match.contact || '';
      } else {
        warnings.push(`Supplier "${rawSupplier}" not found; assigned to default "${resolvedSupplierName}".`);
      }
    }

    // 9. Branch Resolution
    const rawBranch = fieldValues.branch || '';
    let branchId = defaultBranchId || branches[0]?.id || 'br-hq-primary';
    let resolvedBranchName = branches.find(b => b.id === branchId)?.name || 'Main Branch';

    if (rawBranch) {
      const match = branches.find(
        b => b.name.toLowerCase() === rawBranch.toLowerCase() || b.id.toLowerCase() === rawBranch.toLowerCase()
      );
      if (match) {
        branchId = match.id;
        resolvedBranchName = match.name;
      } else if (defaultBranchId) {
        const def = branches.find(b => b.id === defaultBranchId);
        if (def) {
          branchId = def.id;
          resolvedBranchName = def.name;
        }
      }
    }

    // 10. Barcode Handling
    let barcode = fieldValues.barcode || '';
    if (barcode && (!/^\d+$/.test(barcode) || barcode.length < 4)) {
      warnings.push(`Barcode "${barcode}" may be non-standard; unique 7-digit code will be maintained or generated if needed.`);
    }

    // 11. Unit & Status
    const unit = fieldValues.unit || (existingProduct?.unit || 'pcs');
    let status: 'Active' | 'Inactive' = 'Active';
    if (fieldValues.status) {
      const stNorm = fieldValues.status.toLowerCase();
      if (stNorm === 'inactive' || stNorm === 'archived' || stNorm === 'false' || stNorm === '0') {
        status = 'Inactive';
      }
    }

    const description = fieldValues.description || (existingProduct?.description || '');

    const productData: Partial<Product> = {
      ...(existingProduct ? { id: existingProduct.id, code: existingProduct.code } : {}),
      name,
      sku,
      barcode: barcode || existingProduct?.barcode,
      categoryId,
      supplierId,
      branchId,
      purchasePrice: Math.max(0, purchasePrice),
      sellingPrice: Math.max(0, sellingPrice),
      quantity,
      minStock,
      unit,
      status,
      description
    };

    const previewItem: ParsedProductPreview = {
      rowIndex: r + 1,
      raw: rawRecord,
      productData,
      isUpdate,
      existingProduct,
      errors,
      warnings,
      categoryName: resolvedCategoryName,
      supplierName: resolvedSupplierName,
      branchName: resolvedBranchName
    };

    if (errors.length > 0) {
      invalidRows.push(previewItem);
    } else {
      validRows.push(previewItem);
    }
  }

  const newCount = validRows.filter(v => !v.isUpdate).length;
  const updateCount = validRows.filter(v => v.isUpdate).length;

  return {
    totalRows: validRows.length + invalidRows.length,
    validRows,
    invalidRows,
    newCount,
    updateCount,
    errorCount: invalidRows.length
  };
}

/**
 * Generates sample CSV template content with standard headers and realistic Tanzanian inventory rows.
 */
export function generateProductCsvTemplate(categories: Category[], suppliers: Supplier[], branches: Branch[]): string {
  const cat1 = categories[0]?.name || 'Beverages';
  const cat2 = categories[1]?.name || 'Food & Grain';
  const sup1 = suppliers[0]?.company || 'Tanzania Breweries Ltd';
  const sup2 = suppliers[1]?.company || 'Bakhresa Group';
  const br1 = branches[0]?.name || 'Main Branch';

  const rows = [
    [
      'Name',
      'SKU',
      'Barcode',
      'Category',
      'Supplier',
      'Branch',
      'SellingPrice',
      'PurchasePrice',
      'Quantity',
      'MinStock',
      'Unit',
      'Status',
      'Description'
    ],
    [
      'Safari Lager 500ml',
      'BEV-SAF-500',
      '6161001',
      cat1,
      sup1,
      br1,
      '3500',
      '2800',
      '48',
      '12',
      'bottle',
      'Active',
      'Chilled local lager beer'
    ],
    [
      'Kilimanjaro Pure Water 1.5L',
      'WAT-KIL-150',
      '6161002',
      cat1,
      sup1,
      br1,
      '1500',
      '1000',
      '120',
      '24',
      'bottle',
      'Active',
      'Natural mineral spring water'
    ],
    [
      'Azam Wheat Flour 2kg',
      'GRO-AZM-002',
      '6161003',
      cat2,
      sup2,
      br1,
      '4200',
      '3500',
      '60',
      '10',
      'pack',
      'Active',
      'Premium fortified home baking flour'
    ]
  ];

  return rows
    .map(row => row.map(cell => `"${cell.replace(/"/g, '""')}"`).join(','))
    .join('\n');
}

/**
 * Downloads the blank or sample CSV template for products.
 */
export function downloadProductCsvTemplate(categories: Category[], suppliers: Supplier[], branches: Branch[]) {
  const csvContent = generateProductCsvTemplate(categories, suppliers, branches);
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.setAttribute('href', url);
  link.setAttribute('download', `products-template-${new Date().toISOString().slice(0, 10)}.csv`);
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/**
 * Exports products list to CSV with resolved Category, Supplier, and Branch names.
 */
export function exportProductsToCsv(
  products: Product[],
  categories: Category[],
  suppliers: Supplier[],
  branches: Branch[],
  filename = 'products-inventory'
) {
  if (!products || !products.length) {
    return;
  }

  const groups: Record<string, Product[]> = {};
  products.forEach(p => {
    const cat = categories.find(c => c.id === p.categoryId)?.name || 'General Stock';
    if (!groups[cat]) groups[cat] = [];
    groups[cat].push(p);
  });

  const rows: Record<string, any>[] = [];
  let grandQty = 0;
  let grandPurchase = 0;
  let grandSelling = 0;

  Object.entries(groups).forEach(([catName, catProducts]) => {
    let catQty = 0;
    let catPurchase = 0;
    let catSelling = 0;

    catProducts.forEach(p => {
      const sup = suppliers.find(s => s.id === p.supplierId)?.company || suppliers.find(s => s.id === p.supplierId)?.contact || '';
      const br = branches.find(b => b.id === p.branchId)?.name || 'HQ Primary';
      catQty += p.quantity;
      catPurchase += p.purchasePrice * p.quantity;
      catSelling += p.sellingPrice * p.quantity;
      grandQty += p.quantity;
      grandPurchase += p.purchasePrice * p.quantity;
      grandSelling += p.sellingPrice * p.quantity;

      rows.push({
        Code: p.code,
        Name: p.name,
        SKU: p.sku,
        Barcode: p.barcode || '',
        Category: catName,
        Supplier: sup,
        Branch: br,
        SellingPrice: p.sellingPrice,
        PurchasePrice: p.purchasePrice,
        Quantity: p.quantity,
        MinStock: p.minStock,
        Unit: p.unit,
        Status: p.status,
        Description: p.description || '',
        CreatedAt: p.createdAt
      });
    });

    // Subtotal row
    rows.push({
      Code: 'SUBTOTAL',
      Name: `Category Subtotal: ${catName} (${catProducts.length} items)`,
      SKU: '',
      Barcode: '',
      Category: catName,
      Supplier: '',
      Branch: '',
      SellingPrice: catSelling,
      PurchasePrice: catPurchase,
      Quantity: catQty,
      MinStock: '',
      Unit: 'units',
      Status: '',
      Description: '',
      CreatedAt: ''
    });
  });

  // Grand Total row
  rows.push({
    Code: 'GRAND TOTAL',
    Name: `OVERALL INVENTORY GRAND TOTAL (${products.length} Items)`,
    SKU: '',
    Barcode: '',
    Category: 'GRAND TOTAL',
    Supplier: '',
    Branch: '',
    SellingPrice: grandSelling,
    PurchasePrice: grandPurchase,
    Quantity: grandQty,
    MinStock: '',
    Unit: 'units',
    Status: '',
    Description: '',
    CreatedAt: ''
  });

  const keys = Object.keys(rows[0]);
  const separator = ',';
  const csvContent =
    keys.join(separator) +
    '\n' +
    rows
      .map(row => {
        return keys
          .map(k => {
            let cell = (row as any)[k] === null || (row as any)[k] === undefined ? '' : (row as any)[k];
            cell = cell instanceof Date ? cell.toLocaleString() : cell.toString();
            cell = cell.replace(/"/g, '""');
            if (cell.search(/("|,|\n)/g) >= 0) {
              cell = `"${cell}"`;
            }
            return cell;
          })
          .join(separator);
      })
      .join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.setAttribute('href', url);
  link.setAttribute('download', `${filename}-${new Date().toISOString().slice(0, 10)}.csv`);
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
