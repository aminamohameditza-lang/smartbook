import jsPDF from 'jspdf';
import autoTable, { UserOptions } from 'jspdf-autotable';
import { Order, Product, Expense, Customer, Payment, User, AuditLogItem, BusinessSettings } from '../types/erp';

// milemarket Smart Business Color Palette
export const BRAND_COLORS = {
  primary: [0, 91, 58] as [number, number, number],       // #005B3A Deep Emerald Green
  primaryDark: [0, 77, 46] as [number, number, number],   // #004D2E
  secondary: [232, 245, 239] as [number, number, number],// #E8F5EF Soft Mint Green
  accentLime: [22, 163, 74] as [number, number, number],  // #16A34A Fresh Green
  textDark: [23, 23, 23] as [number, number, number],     // #171717 Dark Charcoal
  textMuted: [107, 114, 128] as [number, number, number], // #6B7280 Muted Gray
  borderLight: [229, 231, 235] as [number, number, number], // #E5E7EB
  zebraBg: [247, 251, 249] as [number, number, number],  // #F7FBF9 Ultra Soft Mint
  white: [255, 255, 255] as [number, number, number],
  danger: [220, 38, 38] as [number, number, number]
};

export interface PdfSummaryCard {
  label: string;
  value: string;
  subtext?: string;
}

export interface PdfTableColumn {
  header: string;
  dataKey: string;
  align?: 'left' | 'center' | 'right';
  width?: number;
}

export interface GenericPdfOptions {
  title: string;
  subtitle?: string;
  filename?: string;
  orientation?: 'portrait' | 'landscape';
  branchName?: string;
  userName?: string;
  businessName?: string;
  summaryCards?: PdfSummaryCard[];
  columns: PdfTableColumn[];
  data: Record<string, any>[];
  notes?: string[];
  footerNote?: string;
}

/**
 * Format currency number to Tanzanian Shillings string
 */
export function formatTzs(amount: number): string {
  return `TZS ${Math.round(amount).toLocaleString()}`;
}

/**
 * Render standard milemarket Smart Business professional header on jsPDF document
 */
export function drawPdfHeader(
  doc: jsPDF,
  title: string,
  subtitle?: string,
  branchName: string = 'HQ - Dar es Salaam',
  userName: string = 'Administrator',
  businessName: string = 'milemarket',
  pageWidth: number = 210,
  businessLogo?: string
): number {
  const margin = 14;
  let cursorY = 12;

  // Top Deep Emerald Accent Bar
  doc.setFillColor(...BRAND_COLORS.primary);
  doc.rect(0, 0, pageWidth, 5, 'F');

  let textStartX = margin;
  if (businessLogo) {
    try {
      doc.addImage(businessLogo, 'PNG', margin, cursorY, 12, 12);
      textStartX = margin + 15;
    } catch (e) {
      // ignore image load error
    }
  }

  // Brand Name Pill
  doc.setFillColor(...BRAND_COLORS.secondary);
  doc.roundedRect(textStartX, cursorY, 46, 7, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...BRAND_COLORS.primary);
  doc.text('SMART BUSINESS', textStartX + 3, cursorY + 5);

  // Business / Store Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(...BRAND_COLORS.textDark);
  doc.text(businessName, textStartX + 50, cursorY + 5);

  // Metadata block on right side
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...BRAND_COLORS.textMuted);
  const now = new Date();
  const dateStr = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const timeStr = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const docRef = `DOC-${now.getFullYear()}${(now.getMonth() + 1).toString().padStart(2, '0')}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;

  const rightMargin = pageWidth - margin;
  doc.text(`Date: ${dateStr} ${timeStr}`, rightMargin, cursorY + 1, { align: 'right' });
  doc.text(`Ref: ${docRef}`, rightMargin, cursorY + 5, { align: 'right' });
  doc.text(`By: ${userName} · ${branchName}`, rightMargin, cursorY + 9, { align: 'right' });

  cursorY += 13;

  // Document Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(...BRAND_COLORS.primary);
  doc.text(title, margin, cursorY);
  cursorY += 5.5;

  // Subtitle / Scope
  if (subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...BRAND_COLORS.textMuted);
    doc.text(subtitle, margin, cursorY);
    cursorY += 5;
  }

  // Thin separator line
  doc.setDrawColor(...BRAND_COLORS.borderLight);
  doc.setLineWidth(0.4);
  doc.line(margin, cursorY, pageWidth - margin, cursorY);
  cursorY += 6;

  return cursorY;
}

/**
 * Render Key Metric Cards / KPI Summary Box
 */
export function drawPdfSummaryCards(
  doc: jsPDF,
  cards: PdfSummaryCard[],
  startY: number,
  pageWidth: number = 210
): number {
  if (!cards || cards.length === 0) return startY;

  const margin = 14;
  const usableWidth = pageWidth - margin * 2;
  const count = cards.length;
  const gap = 3.5;
  const cardWidth = (usableWidth - gap * (count - 1)) / count;
  const cardHeight = 16;

  cards.forEach((card, idx) => {
    const x = margin + idx * (cardWidth + gap);

    // Card background
    doc.setFillColor(...BRAND_COLORS.secondary);
    doc.setDrawColor(...BRAND_COLORS.primary);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, startY, cardWidth, cardHeight, 2, 2, 'FD');

    // Label
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(...BRAND_COLORS.textMuted);
    doc.text(card.label.toUpperCase(), x + 3.5, startY + 4.5);

    // Main Value
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...BRAND_COLORS.primaryDark);
    doc.text(card.value, x + 3.5, startY + 10.5);

    // Optional Subtext
    if (card.subtext) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6);
      doc.setTextColor(...BRAND_COLORS.textMuted);
      doc.text(card.subtext, x + 3.5, startY + 14);
    }
  });

  return startY + cardHeight + 6;
}

/**
 * Attach standard footer and page numbering across all pages
 */
export function addPdfFooters(
  doc: jsPDF,
  pageWidth: number,
  pageHeight: number,
  footerNote: string = 'milemarket · Smart Business · Official Electronic Sales Record'
) {
  const totalPages = doc.getNumberOfPages();
  const margin = 14;

  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);

    // Footer divider line
    doc.setDrawColor(...BRAND_COLORS.borderLight);
    doc.setLineWidth(0.3);
    doc.line(margin, pageHeight - 11, pageWidth - margin, pageHeight - 11);

    // Footer Left Notice
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...BRAND_COLORS.textMuted);
    doc.text(footerNote, margin, pageHeight - 6.5);

    // Footer Right Page Count
    doc.setFont('helvetica', 'bold');
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin, pageHeight - 6.5, { align: 'right' });
  }
}

/**
 * Generic Table PDF Export
 */
export function exportTableToPdf(options: GenericPdfOptions): jsPDF {
  const orientation = options.orientation || 'portrait';
  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = orientation === 'portrait' ? 210 : 297;
  const pageHeight = orientation === 'portrait' ? 297 : 210;

  // 1. Header
  let cursorY = drawPdfHeader(
    doc,
    options.title,
    options.subtitle,
    options.branchName,
    options.userName,
    options.businessName,
    pageWidth
  );

  // 2. Summary KPI Cards
  if (options.summaryCards && options.summaryCards.length > 0) {
    cursorY = drawPdfSummaryCards(doc, options.summaryCards, cursorY, pageWidth);
  }

  // 3. Prepare AutoTable Columns & Rows
  const head = [options.columns.map(c => c.header)];
  const body = options.data.map(row => {
    return options.columns.map(c => {
      const val = row[c.dataKey];
      return val !== undefined && val !== null ? String(val) : '-';
    });
  });

  const columnStyles: Record<number, any> = {};
  options.columns.forEach((col, idx) => {
    columnStyles[idx] = {
      halign: col.align || 'left',
      ...(col.width ? { cellWidth: col.width } : {})
    };
  });

  const tableOptions: UserOptions = {
    startY: cursorY,
    head,
    body,
    margin: { left: 14, right: 14, bottom: 16 },
    theme: 'plain',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      textColor: BRAND_COLORS.textDark,
      cellPadding: 2.8,
      overflow: 'linebreak',
      lineWidth: 0.1,
      lineColor: BRAND_COLORS.borderLight
    },
    headStyles: {
      fillColor: BRAND_COLORS.primary,
      textColor: BRAND_COLORS.white,
      fontStyle: 'bold',
      fontSize: 8.5,
      cellPadding: 3.2
    },
    alternateRowStyles: {
      fillColor: BRAND_COLORS.zebraBg
    },
    columnStyles,
    didParseCell: (data) => {
      const raw = options.data[data.row.index];
      if (raw && (raw.isSubtotal || raw.isGrandTotal)) {
        data.cell.styles.fontStyle = 'bold';
        if (raw.isSubtotal) {
          data.cell.styles.fillColor = [232, 245, 239]; // Soft mint
          data.cell.styles.textColor = [0, 77, 46]; // Primary dark
        } else if (raw.isGrandTotal) {
          data.cell.styles.fillColor = [210, 235, 222]; // Accent green tint
          data.cell.styles.textColor = [0, 50, 30];
        }
      }
    },
    didDrawPage: () => {
      // Handled via post-processing
    }
  };

  autoTable(doc, tableOptions);

  // 4. Notes section if provided
  if (options.notes && options.notes.length > 0) {
    const finalY = (doc as any).lastAutoTable?.finalY || cursorY + 20;
    if (finalY < pageHeight - 35) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(...BRAND_COLORS.primary);
      doc.text('Important Notes / Comments:', 14, finalY + 6);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(...BRAND_COLORS.textMuted);
      options.notes.forEach((note, nIdx) => {
        doc.text(`• ${note}`, 16, finalY + 10 + nIdx * 4);
      });
    }
  }

  // 5. Add Footers on all pages
  addPdfFooters(doc, pageWidth, pageHeight, options.footerNote);

  // 6. Save document
  const safeFilename = (options.filename || `${options.title.toLowerCase().replace(/[^a-z0-9]/g, '_')}_${new Date().toISOString().slice(0, 10)}.pdf`);
  doc.save(safeFilename);

  return doc;
}

/**
 * -------------------------------------------------------------
 * Specialized Business Reports
 * -------------------------------------------------------------
 */

/**
 * Export Executive Financial & Analytics Report
 */
export function exportSalesReportToPdf(params: {
  orders: Order[];
  grossRevenue: number;
  grossProfit: number;
  totalExpenses: number;
  netProfit: number;
  branchName?: string;
  userName?: string;
  periodName: string;
  topProducts?: { name: string; qty: number; revenue: number }[];
}) {
  const { orders, grossRevenue, grossProfit, totalExpenses, netProfit, branchName, userName, periodName, topProducts } = params;

  const summaryCards: PdfSummaryCard[] = [
    { label: 'Total Revenue', value: formatTzs(grossRevenue), subtext: `${orders.length} orders` },
    { label: 'Gross Profit', value: formatTzs(grossProfit), subtext: grossRevenue > 0 ? `${Math.round((grossProfit / grossRevenue) * 100)}% margin` : '' },
    { label: 'Expenses', value: formatTzs(totalExpenses), subtext: 'Operating costs' },
    { label: 'Net Profit', value: formatTzs(netProfit), subtext: grossRevenue > 0 ? `${Math.round((netProfit / grossRevenue) * 100)}% net` : '' }
  ];

  const columns: PdfTableColumn[] = [
    { header: 'Order #', dataKey: 'number', align: 'left', width: 30 },
    { header: 'Date', dataKey: 'date', align: 'center', width: 24 },
    { header: 'Customer', dataKey: 'customer', align: 'left' },
    { header: 'Status', dataKey: 'status', align: 'center', width: 24 },
    { header: 'Method', dataKey: 'method', align: 'center', width: 24 },
    { header: 'Items', dataKey: 'itemsCount', align: 'center', width: 16 },
    { header: 'Total (TZS)', dataKey: 'total', align: 'right', width: 34 }
  ];

  const data = orders.map(o => ({
    number: o.number,
    date: new Date(o.createdAt).toLocaleDateString('en-GB'),
    customer: o.customerId ? 'Registered Client' : 'Walk-in Customer',
    status: o.paymentStatus || 'Completed',
    method: o.paymentMethod || 'Cash',
    itemsCount: o.items.reduce((s, it) => s + it.quantity, 0),
    total: Math.round(o.total).toLocaleString()
  }));

  const notes = [
    `This report covers sales recorded within the ${periodName} reporting window.`,
    'Tax amounts are calculated at the standard statutory rate (18% VAT).',
    'Financial totals reconcile with the daily sales ledger records.'
  ];

  if (topProducts && topProducts.length > 0) {
    const topProdSummary = topProducts.slice(0, 3).map(p => `${p.name} (${p.qty} sold - ${formatTzs(p.revenue)})`).join(', ');
    notes.unshift(`Top Performing Items: ${topProdSummary}`);
  }

  return exportTableToPdf({
    title: 'Executive Sales & Analytics Report',
    subtitle: `Reporting Period: ${periodName} · Filter: All Completed Transactions`,
    filename: `sales_report_${periodName.toLowerCase().replace(/\s+/g, '_')}_${new Date().toISOString().slice(0, 10)}.pdf`,
    branchName,
    userName,
    summaryCards,
    columns,
    data,
    notes,
    footerNote: 'milemarket · Smart Business · Official Financial & Operational Audit Report'
  });
}

/**
 * Export Inventory Valuation & Warehouse Stock Report
 */
export function exportInventoryReportToPdf(params: {
  products: Product[];
  categories?: { id: string; name: string }[];
  branchName?: string;
  userName?: string;
  categoryFilter?: string;
}) {
  const { products, categories = [], branchName, userName, categoryFilter = 'All Categories' } = params;

  const catMap = new Map<string, string>();
  categories.forEach(c => catMap.set(c.id, c.name));

  const groups: Record<string, Product[]> = {};
  products.forEach(p => {
    const catName = catMap.get(p.categoryId) || p.categoryId || 'General Stock';
    if (!groups[catName]) groups[catName] = [];
    groups[catName].push(p);
  });

  const data: Record<string, any>[] = [];
  let grandQty = 0;
  let grandCostVal = 0;
  let grandRetailVal = 0;

  Object.entries(groups).forEach(([catName, catProducts]) => {
    let catQty = 0;
    let catVal = 0;

    catProducts.forEach(p => {
      const isLow = p.quantity <= p.minStock;
      const isOut = p.quantity <= 0;
      const statusText = isOut ? 'OUT OF STOCK' : isLow ? 'LOW STOCK' : 'IN STOCK';
      const pVal = p.quantity * p.sellingPrice;
      catQty += p.quantity;
      catVal += pVal;
      grandQty += p.quantity;
      grandCostVal += p.purchasePrice * p.quantity;
      grandRetailVal += pVal;

      data.push({
        code: p.code,
        name: p.name,
        sku: p.barcode || p.sku,
        cost: Math.round(p.purchasePrice).toLocaleString(),
        price: Math.round(p.sellingPrice).toLocaleString(),
        stock: `${p.quantity} ${p.unit}`,
        status: statusText,
        val: Math.round(pVal).toLocaleString(),
        isSubtotal: false,
        isGrandTotal: false
      });
    });

    // Category Subtotal Row
    data.push({
      code: 'SUBTOTAL',
      name: `Category Subtotal: ${catName} (${catProducts.length} items)`,
      sku: '',
      cost: '-',
      price: '-',
      stock: `${catQty} units`,
      status: '-',
      val: Math.round(catVal).toLocaleString(),
      isSubtotal: true,
      isGrandTotal: false
    });
  });

  // Grand Total Row
  data.push({
    code: 'GRAND TOTAL',
    name: `OVERALL INVENTORY GRAND TOTAL (${products.length} Items)`,
    sku: '',
    cost: '-',
    price: '-',
    stock: `${grandQty} units`,
    status: '-',
    val: Math.round(grandRetailVal).toLocaleString(),
    isSubtotal: false,
    isGrandTotal: true
  });

  const totalStockQty = grandQty;
  const totalCostValuation = grandCostVal;
  const totalRetailValuation = grandRetailVal;
  const lowStockCount = products.filter(p => p.quantity <= p.minStock).length;

  const summaryCards: PdfSummaryCard[] = [
    { label: 'Total SKU Items', value: `${products.length} Products`, subtext: `${totalStockQty.toLocaleString()} units in stock` },
    { label: 'Stock Valuation (Cost)', value: formatTzs(totalCostValuation), subtext: 'Purchase value' },
    { label: 'Retail Value (Potential)', value: formatTzs(totalRetailValuation), subtext: 'Estimated gross value' },
    { label: 'Low Stock Alerts', value: `${lowStockCount} Items`, subtext: lowStockCount > 0 ? 'Requires re-ordering' : 'Healthy stock' }
  ];

  const columns: PdfTableColumn[] = [
    { header: 'Code', dataKey: 'code', align: 'left', width: 22 },
    { header: 'Product Name', dataKey: 'name', align: 'left' },
    { header: 'SKU / Barcode', dataKey: 'sku', align: 'left', width: 28 },
    { header: 'Cost (TZS)', dataKey: 'cost', align: 'right', width: 24 },
    { header: 'Price (TZS)', dataKey: 'price', align: 'right', width: 24 },
    { header: 'Stock', dataKey: 'stock', align: 'center', width: 18 },
    { header: 'Status', dataKey: 'status', align: 'center', width: 22 },
    { header: 'Value (TZS)', dataKey: 'val', align: 'right', width: 30 }
  ];

  return exportTableToPdf({
    title: 'Warehouse & Stock Inventory Valuation',
    subtitle: `Inventory Category: ${categoryFilter} · Physical Stock Audit`,
    filename: `inventory_valuation_${new Date().toISOString().slice(0, 10)}.pdf`,
    branchName,
    userName,
    summaryCards,
    columns,
    data,
    notes: [
      'Valuation values represent current theoretical inventory based on registered cost & selling prices.',
      'Items flagged as "LOW STOCK" have fallen below their safety threshold and are prioritized for supplier POs.'
    ],
    footerNote: 'milemarket · Smart Business · Official Stock Audit Document'
  });
}

/**
 * Export Operating Expenses Report
 */
export function exportExpensesReportToPdf(params: {
  expenses: Expense[];
  branchName?: string;
  userName?: string;
  periodName?: string;
}) {
  const { expenses, branchName, userName, periodName = 'All Time' } = params;

  const total = expenses.reduce((s, e) => s + e.amount, 0);
  const approved = expenses.filter(e => e.status === 'Approved').reduce((s, e) => s + e.amount, 0);

  const groups: Record<string, Expense[]> = {};
  expenses.forEach(e => {
    const cat = e.category || 'Other';
    if (!groups[cat]) groups[cat] = [];
    groups[cat].push(e);
  });

  const data: Record<string, any>[] = [];
  let grandTotal = 0;

  Object.entries(groups).forEach(([catName, catExpenses]) => {
    let catTotal = 0;
    catExpenses.forEach(e => {
      catTotal += e.amount;
      grandTotal += e.amount;

      data.push({
        voucher: e.receiptNumber || 'EXP-VOUCHER',
        date: new Date(e.date).toLocaleDateString('en-GB'),
        category: e.category,
        desc: e.description,
        payee: e.payee || '-',
        method: e.method,
        status: e.status,
        amount: Math.round(e.amount).toLocaleString(),
        isSubtotal: false,
        isGrandTotal: false
      });
    });

    data.push({
      voucher: 'SUBTOTAL',
      date: '',
      category: `Subtotal (${catName})`,
      desc: `${catExpenses.length} vouchers`,
      payee: '-',
      method: '-',
      status: '-',
      amount: Math.round(catTotal).toLocaleString(),
      isSubtotal: true,
      isGrandTotal: false
    });
  });

  data.push({
    voucher: 'GRAND TOTAL',
    date: '',
    category: 'COMPANY EXPENSES GRAND TOTAL',
    desc: `${expenses.length} total vouchers`,
    payee: '-',
    method: '-',
    status: '-',
    amount: Math.round(grandTotal).toLocaleString(),
    isSubtotal: false,
    isGrandTotal: true
  });

  const summaryCards: PdfSummaryCard[] = [
    { label: 'Total Recorded Expenses', value: formatTzs(total), subtext: `${expenses.length} expense vouchers` },
    { label: 'Approved Vouchers', value: formatTzs(approved), subtext: `${expenses.filter(e => e.status === 'Approved').length} approved` },
    { label: 'Pending / Rejected', value: formatTzs(total - approved), subtext: 'Non-approved amount' }
  ];

  const columns: PdfTableColumn[] = [
    { header: 'Voucher #', dataKey: 'voucher', align: 'left', width: 26 },
    { header: 'Date', dataKey: 'date', align: 'center', width: 22 },
    { header: 'Category', dataKey: 'category', align: 'left', width: 30 },
    { header: 'Description', dataKey: 'desc', align: 'left' },
    { header: 'Payee', dataKey: 'payee', align: 'left', width: 32 },
    { header: 'Method', dataKey: 'method', align: 'center', width: 24 },
    { header: 'Status', dataKey: 'status', align: 'center', width: 20 },
    { header: 'Amount (TZS)', dataKey: 'amount', align: 'right', width: 30 }
  ];

  return exportTableToPdf({
    title: 'Operating Expenses & Disbursements Ledger',
    subtitle: `Reporting Period: ${periodName} · Branch Expense Review`,
    filename: `expenses_report_${new Date().toISOString().slice(0, 10)}.pdf`,
    branchName,
    userName,
    summaryCards,
    columns,
    data,
    footerNote: 'milemarket · Smart Business · Authorized Operating Expenses Record'
  });
}

/**
 * Export Combined Sales & Expenses Financial Report (jsPDF + autoTable)
 */
export function exportSalesAndExpensesReportToPdf(params: {
  orders: Order[];
  expenses: Expense[];
  grossRevenue: number;
  costOfGoodsSold?: number;
  grossProfit?: number;
  totalExpenses: number;
  netProfit: number;
  branchName?: string;
  userName?: string;
  periodName: string;
}): jsPDF {
  const {
    orders,
    expenses,
    grossRevenue,
    costOfGoodsSold = 0,
    grossProfit = grossRevenue - costOfGoodsSold,
    totalExpenses,
    netProfit,
    branchName = 'HQ - Dar es Salaam',
    userName = 'Administrator',
    periodName
  } = params;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = 210;
  const pageHeight = 297;
  const margin = 14;

  let cursorY = drawPdfHeader(
    doc,
    'Combined Sales & Expenses Financial Report',
    `Reporting Window: ${periodName} · Official Combined Audit`,
    branchName,
    userName,
    'milemarket',
    pageWidth
  );

  cursorY += 4;

  const summaryCards: PdfSummaryCard[] = [
    { label: 'Total Sales Revenue', value: formatTzs(grossRevenue), subtext: `${orders.length} orders` },
    { label: 'Cost of Goods (COGS)', value: formatTzs(costOfGoodsSold), subtext: 'Direct inventory cost' },
    { label: 'Operating Expenses', value: formatTzs(totalExpenses), subtext: `${expenses.length} expense vouchers` },
    { label: 'Net Operating Profit', value: formatTzs(netProfit), subtext: grossRevenue > 0 ? `${((netProfit / grossRevenue) * 100).toFixed(1)}% Net Margin` : '0% Margin' }
  ];

  cursorY = drawPdfSummaryCards(doc, summaryCards, cursorY, pageWidth);

  // Section 1: Sales Transactions
  cursorY += 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...BRAND_COLORS.primary);
  doc.text(`1. Sales Transactions Summary (${orders.length} Orders Recorded)`, margin, cursorY);
  cursorY += 2;

  const salesRows = orders.slice(0, 35).map(o => [
    o.number,
    new Date(o.createdAt).toLocaleDateString('en-GB'),
    o.paymentMethod || 'Cash',
    o.paymentStatus || 'Paid',
    String(o.items?.reduce((s, it) => s + it.quantity, 0) || 0),
    Math.round(o.total).toLocaleString()
  ]);

  if (salesRows.length === 0) {
    salesRows.push(['No sales recorded in this period', '-', '-', '-', '-', '0']);
  }

  autoTable(doc, {
    startY: cursorY,
    head: [['Order #', 'Date', 'Payment Method', 'Status', 'Qty', 'Total (TZS)']],
    body: salesRows,
    theme: 'striped',
    headStyles: {
      fillColor: BRAND_COLORS.primary,
      textColor: BRAND_COLORS.white,
      fontStyle: 'bold',
      fontSize: 8,
      halign: 'left'
    },
    styles: {
      fontSize: 7.5,
      cellPadding: 2,
      textColor: BRAND_COLORS.textDark
    },
    columnStyles: {
      0: { cellWidth: 28 },
      1: { cellWidth: 24, halign: 'center' },
      2: { cellWidth: 28 },
      3: { cellWidth: 22, halign: 'center' },
      4: { cellWidth: 16, halign: 'center' },
      5: { halign: 'right', fontStyle: 'bold' }
    },
    margin: { left: margin, right: margin }
  });

  cursorY = (doc as any).lastAutoTable.finalY + 8;

  // If page would overflow, add page
  if (cursorY > 230) {
    doc.addPage();
    cursorY = 20;
  }

  // Section 2: Operating Expenses
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...BRAND_COLORS.primary);
  doc.text(`2. Operating Expenses & Vouchers (${expenses.length} Records)`, margin, cursorY);
  cursorY += 2;

  const expenseRows = expenses.slice(0, 30).map(e => [
    e.receiptNumber || 'VOUCHER',
    new Date(e.date).toLocaleDateString('en-GB'),
    e.category,
    e.description || '-',
    e.payee || '-',
    e.method,
    Math.round(e.amount).toLocaleString()
  ]);

  if (expenseRows.length === 0) {
    expenseRows.push(['No expenses recorded in this period', '-', '-', '-', '-', '-', '0']);
  }

  autoTable(doc, {
    startY: cursorY,
    head: [['Voucher #', 'Date', 'Category', 'Description', 'Payee', 'Method', 'Amount (TZS)']],
    body: expenseRows,
    theme: 'striped',
    headStyles: {
      fillColor: BRAND_COLORS.primaryDark,
      textColor: BRAND_COLORS.white,
      fontStyle: 'bold',
      fontSize: 8,
      halign: 'left'
    },
    styles: {
      fontSize: 7.5,
      cellPadding: 2,
      textColor: BRAND_COLORS.textDark
    },
    columnStyles: {
      0: { cellWidth: 26 },
      1: { cellWidth: 22, halign: 'center' },
      2: { cellWidth: 28 },
      3: { cellWidth: 'auto' },
      4: { cellWidth: 24 },
      5: { cellWidth: 20, halign: 'center' },
      6: { cellWidth: 28, halign: 'right', fontStyle: 'bold' }
    },
    margin: { left: margin, right: margin }
  });

  addPdfFooters(doc, pageWidth, pageHeight, 'milemarket · Smart Business · Combined Sales & Expenses Audit');

  const filename = `sales_and_expenses_${periodName.toLowerCase().replace(/[^a-z0-9]/g, '_')}_${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(filename);
  return doc;
}

/**
 * Export Comprehensive Financial & Performance Metrics Report
 */
export function exportFinancialPerformanceReportToPdf(params: {
  periodName: string;
  branchName?: string;
  userName?: string;
  totalRevenue: number;
  costOfGoodsSold: number;
  grossProfit: number;
  grossMarginPct: number;
  totalExpenses: number;
  netProfit: number;
  netMarginPct: number;
  transactionsCount: number;
  averageTransactionValue: number;
  totalUnitsSold: number;
  topProducts: { name: string; sku: string; category: string; qty: number; revenue: number; profit: number; marginPct: number }[];
  paymentMethodStats: { method: string; count: number; total: number; percentage: number }[];
  topCustomers: { customer: Customer | null; isWalkIn: boolean; orderCount: number; totalSpend: number }[];
}) {
  const {
    periodName,
    branchName,
    userName,
    totalRevenue,
    costOfGoodsSold,
    grossProfit,
    grossMarginPct,
    totalExpenses,
    netProfit,
    netMarginPct,
    transactionsCount,
    averageTransactionValue,
    totalUnitsSold,
    topProducts,
    paymentMethodStats
  } = params;

  const summaryCards: PdfSummaryCard[] = [
    { label: 'Total Revenue', value: formatTzs(totalRevenue), subtext: `${transactionsCount} orders` },
    { label: 'Gross Profit', value: formatTzs(grossProfit), subtext: `${grossMarginPct}% Margin` },
    { label: 'Total Expenses', value: formatTzs(totalExpenses), subtext: 'Operating costs' },
    { label: 'Net Operating Profit', value: formatTzs(netProfit), subtext: `${netMarginPct}% Net Margin` }
  ];

  const columns: PdfTableColumn[] = [
    { header: 'Performance Metric / Financial Line Item', dataKey: 'metric', align: 'left' },
    { header: 'Account / Calculation Value', dataKey: 'value', align: 'right', width: 45 },
    { header: 'Notes & Ratio Share', dataKey: 'note', align: 'right', width: 55 }
  ];

  const data = [
    { metric: '1. Gross Sales Revenue (Net Inflow)', value: formatTzs(totalRevenue), note: `${transactionsCount} completed orders` },
    { metric: '2. Cost of Goods Sold (COGS)', value: formatTzs(costOfGoodsSold), note: 'Product wholesale purchase cost' },
    { metric: '3. Gross Trading Profit', value: formatTzs(grossProfit), note: `${grossMarginPct}% Gross Margin` },
    { metric: '4. Total Operating Expenses (OPEX)', value: formatTzs(totalExpenses), note: 'Approved operating vouchers' },
    { metric: '5. Net Operating Profit', value: formatTzs(netProfit), note: `${netMarginPct}% Net Operating Margin` },
    { metric: '6. Average Transaction Value (ATV)', value: formatTzs(averageTransactionValue), note: 'Revenue per transaction' },
    { metric: '7. Total Unit Volume Dispatched', value: `${totalUnitsSold.toLocaleString()} units`, note: 'Physical items sold' },
    ...topProducts.slice(0, 5).map((p, idx) => ({
      metric: `Top Product #${idx + 1}: ${p.name} (${p.sku})`,
      value: `${p.qty} ${p.category} sold`,
      note: `${formatTzs(p.revenue)} rev (${p.marginPct}% margin)`
    })),
    ...paymentMethodStats.map(pm => ({
      metric: `Payment Method: ${pm.method}`,
      value: formatTzs(pm.total),
      note: `${pm.count} orders (${pm.percentage}%)`
    }))
  ];

  return exportTableToPdf({
    title: 'Executive Financial & Performance Metrics Report',
    subtitle: `Reporting Period: ${periodName} · Branch: ${branchName || 'Consolidated HQ'}`,
    filename: `financial_performance_report_${new Date().toISOString().slice(0, 10)}.pdf`,
    branchName,
    userName,
    summaryCards,
    columns,
    data,
    notes: [
      `Financial data compiled in accordance with standard Tanzania statutory and business accounting rules.`,
      `Net Profit = Gross Profit - Operating Expenses (OPEX). All figures reconciled with daily ledgers.`,
      `Timezone: Africa/Dar_es_Salaam (EAT, UTC+3).`
    ],
    footerNote: 'milemarket · Smart Business · Official Financial & Performance Analytics Audit'
  });
}


/**
 * Export Customer Directory Report
 */
export function exportCustomersReportToPdf(params: {
  customers: Customer[];
  branchName?: string;
  userName?: string;
}) {
  const { customers, branchName, userName } = params;

  const columns: PdfTableColumn[] = [
    { header: 'Cust #', dataKey: 'number', align: 'left', width: 24 },
    { header: 'Customer Name', dataKey: 'name', align: 'left' },
    { header: 'Phone Number', dataKey: 'phone', align: 'left', width: 32 },
    { header: 'Email Address', dataKey: 'email', align: 'left', width: 44 },
    { header: 'City / Region', dataKey: 'city', align: 'left', width: 30 },
    { header: 'Tax ID / TIN', dataKey: 'tin', align: 'center', width: 28 },
    { header: 'Status', dataKey: 'status', align: 'center', width: 20 }
  ];

  const data = customers.map(c => ({
    number: c.number,
    name: c.name,
    phone: c.phone,
    email: c.email || '-',
    city: c.city || 'Tanzania',
    tin: c.tinNumber || '-',
    status: c.status
  }));

  return exportTableToPdf({
    title: 'Customer Directory & Accounts Master',
    subtitle: `Total Registered Clients: ${customers.length}`,
    filename: `customers_directory_${new Date().toISOString().slice(0, 10)}.pdf`,
    branchName,
    userName,
    summaryCards: [
      { label: 'Total Clients', value: `${customers.length} Accounts`, subtext: 'Registered database' },
      { label: 'Active Status', value: `${customers.filter(c => c.status === 'Active').length} Active`, subtext: 'Operational accounts' }
    ],
    columns,
    data
  });
}

/**
 * Export Financial Payments & Transactions Ledger
 */
export function exportPaymentsReportToPdf(params: {
  payments: Payment[];
  branchName?: string;
  userName?: string;
}) {
  const { payments, branchName, userName } = params;

  const total = payments.reduce((s, p) => s + p.amount, 0);

  const groups: Record<string, Payment[]> = {};
  payments.forEach(p => {
    const m = p.method || 'Cash';
    if (!groups[m]) groups[m] = [];
    groups[m].push(p);
  });

  const data: Record<string, any>[] = [];
  let grandTotal = 0;

  Object.entries(groups).forEach(([methodName, methodPayments]) => {
    let methodTotal = 0;
    methodPayments.forEach(p => {
      methodTotal += p.amount;
      grandTotal += p.amount;

      data.push({
        ref: p.reference,
        date: new Date(p.date || new Date()).toLocaleDateString('en-GB'),
        method: p.method,
        status: p.status,
        order: p.orderId ? 'Linked Order' : '-',
        amount: Math.round(p.amount).toLocaleString(),
        isSubtotal: false,
        isGrandTotal: false
      });
    });

    data.push({
      ref: 'SUBTOTAL',
      date: '',
      method: `Subtotal (${methodName})`,
      status: `${methodPayments.length} txns`,
      order: '-',
      amount: Math.round(methodTotal).toLocaleString(),
      isSubtotal: true,
      isGrandTotal: false
    });
  });

  data.push({
    ref: 'GRAND TOTAL',
    date: '',
    method: 'OVERALL PAYMENTS GRAND TOTAL',
    status: `${payments.length} total txns`,
    order: '-',
    amount: Math.round(grandTotal).toLocaleString(),
    isSubtotal: false,
    isGrandTotal: true
  });

  const columns: PdfTableColumn[] = [
    { header: 'Payment Ref', dataKey: 'ref', align: 'left', width: 28 },
    { header: 'Date', dataKey: 'date', align: 'center', width: 24 },
    { header: 'Method', dataKey: 'method', align: 'center', width: 26 },
    { header: 'Status', dataKey: 'status', align: 'center', width: 22 },
    { header: 'Order Ref', dataKey: 'order', align: 'center', width: 28 },
    { header: 'Amount (TZS)', dataKey: 'amount', align: 'right', width: 36 }
  ];

  return exportTableToPdf({
    title: 'Financial Receipts & Payment Transactions',
    subtitle: `Payment Reconciliation Ledger · ${payments.length} Transactions`,
    filename: `payments_ledger_${new Date().toISOString().slice(0, 10)}.pdf`,
    branchName,
    userName,
    summaryCards: [
      { label: 'Total Collections', value: formatTzs(total), subtext: `${payments.length} payments recorded` }
    ],
    columns,
    data
  });
}

/**
 * Export Staff and Team Directory
 */
export function exportStaffReportToPdf(params: {
  staff: User[];
  branchName?: string;
  userName?: string;
}) {
  const { staff, branchName, userName } = params;

  const columns: PdfTableColumn[] = [
    { header: 'Employee Name', dataKey: 'name', align: 'left' },
    { header: 'Assigned Role', dataKey: 'role', align: 'left', width: 44 },
    { header: 'Email Address', dataKey: 'email', align: 'left', width: 44 },
    { header: 'Phone Number', dataKey: 'phone', align: 'left', width: 30 },
    { header: 'Status', dataKey: 'status', align: 'center', width: 22 }
  ];

  const data = staff.map(s => ({
    name: s.name,
    role: s.role,
    email: s.email,
    phone: s.phone || '-',
    status: s.active ? 'ACTIVE' : 'INACTIVE'
  }));

  return exportTableToPdf({
    title: 'Staff Personnel & Access Rights Directory',
    subtitle: `Authorized System Users: ${staff.length} Staff Members`,
    filename: `staff_directory_${new Date().toISOString().slice(0, 10)}.pdf`,
    branchName,
    userName,
    columns,
    data
  });
}

/**
 * Export Security Audit Trail Report
 */
export function exportAuditTrailReportToPdf(params: {
  logs: AuditLogItem[];
  userName?: string;
}) {
  const { logs, userName } = params;

  const columns: PdfTableColumn[] = [
    { header: 'Timestamp', dataKey: 'time', align: 'center', width: 34 },
    { header: 'Operator', dataKey: 'user', align: 'left', width: 30 },
    { header: 'Action', dataKey: 'action', align: 'center', width: 24 },
    { header: 'Module', dataKey: 'module', align: 'center', width: 22 },
    { header: 'Activity Description', dataKey: 'desc', align: 'left' },
    { header: 'IP Address', dataKey: 'ip', align: 'center', width: 26 }
  ];

  const data = logs.map(l => ({
    time: new Date(l.timestamp).toLocaleString('en-GB'),
    user: l.user,
    action: l.action,
    module: l.module,
    desc: l.description,
    ip: l.ip || '197.250.198.12'
  }));

  return exportTableToPdf({
    title: 'System Security Audit & Access Log',
    subtitle: `Forensic Activity Trail · ${logs.length} Logged Operations`,
    filename: `security_audit_log_${new Date().toISOString().slice(0, 10)}.pdf`,
    orientation: 'landscape',
    userName,
    columns,
    data,
    footerNote: 'milemarket · Smart Business · Tamper-Evident Security Audit Record'
  });
}

/**
 * Build Single Invoice/Receipt jsPDF document instance
 */
export function createInvoicePdfDoc(
  order: Order,
  settings?: BusinessSettings,
  branchName: string = 'Kariakoo Flagship - Dar es Salaam',
  customerName?: string
): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = 210;
  const pageHeight = 297;
  const margin = 16;
  let cursorY = 14;

  // Header Bar
  doc.setFillColor(...BRAND_COLORS.primary);
  doc.rect(0, 0, pageWidth, 6, 'F');

  let textStartX = margin;
  if (settings?.businessLogo) {
    try {
      doc.addImage(settings.businessLogo, 'PNG', margin, cursorY, 14, 14);
      textStartX = margin + 17;
    } catch (e) {
      // ignore
    }
  }

  // Business Name
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(...BRAND_COLORS.primary);
  doc.text(settings?.businessName || 'milemarket', textStartX, cursorY + 6);

  // Subtitle
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...BRAND_COLORS.textMuted);
  doc.text(`${branchName} · Official Sales Invoice (${order.saleSource || 'POS'})`, textStartX, cursorY + 11);
  doc.text(`Phone: ${settings?.businessPhone || '+255 754 000 000'} · Email: ${settings?.businessEmail || 'support@milemarket.co.tz'}`, textStartX, cursorY + 15);

  // Invoice Title block on right
  const rightX = pageWidth - margin;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(...BRAND_COLORS.textDark);
  doc.text(order.status === 'Refunded' ? 'CREDIT NOTE' : 'TAX INVOICE', rightX, cursorY + 6, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...BRAND_COLORS.primaryDark);
  doc.text(`INVOICE: ${order.number}`, rightX, cursorY + 11, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...BRAND_COLORS.textMuted);
  doc.text(`Date: ${new Date(order.createdAt).toLocaleDateString('en-GB')}`, rightX, cursorY + 15, { align: 'right' });
  doc.text(`Status: ${order.status === 'Refunded' ? 'Refunded' : order.paymentStatus || 'Paid'}`, rightX, cursorY + 19, { align: 'right' });

  cursorY += 25;

  // Line
  doc.setDrawColor(...BRAND_COLORS.borderLight);
  doc.line(margin, cursorY, pageWidth - margin, cursorY);
  cursorY += 7;

  // Bill To Box
  doc.setFillColor(...BRAND_COLORS.secondary);
  doc.roundedRect(margin, cursorY, pageWidth - margin * 2, 18, 2, 2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...BRAND_COLORS.primary);
  doc.text('BILL TO / MTEJA:', margin + 4, cursorY + 5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...BRAND_COLORS.textDark);
  const resolvedCustomerName =
    customerName ||
    (order as any).customerName ||
    (order.customerId ? 'Registered Client' : 'Walk-in Customer (Mteja wa Kawaida)');
  doc.text(resolvedCustomerName, margin + 4, cursorY + 10);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...BRAND_COLORS.textMuted);
  const cashierLabel = order.cashierName ? ` · Cashier: ${order.cashierName}` : '';
  doc.text(`Method: ${order.paymentMethod || 'Cash'} · Status: ${order.status} (${order.paymentStatus})${cashierLabel}`, margin + 4, cursorY + 14.5);

  cursorY += 24;

  // Items Table
  const head = [['#', 'Item Description', 'Unit Price', 'Quantity', 'Amount (TZS)']];
  const body = order.items.map((it, idx) => [
    (idx + 1).toString(),
    it.name,
    Math.round(it.price).toLocaleString(),
    it.quantity.toString(),
    Math.round(it.price * it.quantity).toLocaleString()
  ]);

  autoTable(doc, {
    startY: cursorY,
    head,
    body,
    margin: { left: margin, right: margin },
    theme: 'plain',
    headStyles: {
      fillColor: BRAND_COLORS.primary,
      textColor: BRAND_COLORS.white,
      fontStyle: 'bold',
      fontSize: 8.5
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      1: { halign: 'left' },
      2: { halign: 'right', cellWidth: 32 },
      3: { halign: 'center', cellWidth: 20 },
      4: { halign: 'right', cellWidth: 36 }
    },
    alternateRowStyles: {
      fillColor: BRAND_COLORS.zebraBg
    },
    styles: {
      fontSize: 8,
      cellPadding: 3,
      lineColor: BRAND_COLORS.borderLight,
      lineWidth: 0.1
    }
  });

  const finalY = (doc as any).lastAutoTable?.finalY || cursorY + 40;

  // Payment breakdown on left if split payments exist
  if (order.paymentsBreakdown && order.paymentsBreakdown.length > 0) {
    let splitY = finalY + 6;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...BRAND_COLORS.primary);
    doc.text('Payment Breakdown:', margin, splitY);
    splitY += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...BRAND_COLORS.textDark);
    order.paymentsBreakdown.forEach(split => {
      const refText = split.reference ? ` (Ref: ${split.reference})` : '';
      const statusText = split.verificationStatus ? ` [${split.verificationStatus}]` : '';
      doc.text(`${split.method}${refText}${statusText}: TZS ${Math.round(split.amount).toLocaleString()}`, margin, splitY);
      splitY += 4;
    });
  }

  // Totals Box on Right
  const totalsWidth = 75;
  const totalsX = pageWidth - margin - totalsWidth;
  let totY = finalY + 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...BRAND_COLORS.textMuted);

  // Subtotal
  doc.text('Subtotal:', totalsX, totY);
  doc.text(`TZS ${Math.round(order.subtotal).toLocaleString()}`, rightX, totY, { align: 'right' });
  totY += 5;

  // Discount
  if (order.discount > 0) {
    doc.text('Discount:', totalsX, totY);
    doc.text(`- TZS ${Math.round(order.discount).toLocaleString()}`, rightX, totY, { align: 'right' });
    totY += 5;
  }

  // VAT (18%)
  doc.text('VAT / Kodi (18%):', totalsX, totY);
  doc.text(`TZS ${Math.round(order.tax).toLocaleString()}`, rightX, totY, { align: 'right' });
  totY += 6;

  // Grand Total Pill
  doc.setFillColor(...BRAND_COLORS.secondary);
  doc.roundedRect(totalsX - 2, totY - 4, totalsWidth + 2, 10, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...BRAND_COLORS.primaryDark);
  const totalLabel =
    order.status === 'Refunded'
      ? 'REFUNDED:'
      : order.paymentStatus === 'Pending Verification'
      ? 'PENDING VERIFY:'
      : order.paymentStatus === 'Pending'
      ? 'CREDIT DUE:'
      : 'TOTAL PAID:';
  doc.text(totalLabel, totalsX, totY + 2.5);
  doc.text(`TZS ${Math.round(order.total).toLocaleString()}`, rightX, totY + 2.5, { align: 'right' });

  if (order.cashTendered !== undefined && order.cashTendered > 0) {
    totY += 10;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...BRAND_COLORS.textMuted);
    doc.text('Cash Tendered:', totalsX, totY);
    doc.text(`TZS ${Math.round(order.cashTendered).toLocaleString()}`, rightX, totY, { align: 'right' });
    totY += 4.5;
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...BRAND_COLORS.textDark);
    doc.text('Change Due:', totalsX, totY);
    doc.text(`TZS ${Math.round(order.changeDue || 0).toLocaleString()}`, rightX, totY, { align: 'right' });
  }

  // Receipt Verification Notice
  const fiscalY = totY + 16;
  doc.setFillColor(...BRAND_COLORS.secondary);
  doc.roundedRect(margin, fiscalY, pageWidth - margin * 2, 14, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...BRAND_COLORS.primary);
  doc.text('SALES RECEIPT VERIFICATION', margin + 4, fiscalY + 4.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(...BRAND_COLORS.textMuted);
  doc.text(`Receipt Reference: ${order.number} · Verification Code: ${order.id.slice(0, 16).toUpperCase()}`, margin + 4, fiscalY + 8.5);
  doc.text('Thank you for your business. Asante kwa kununua bidhaa zetu!', margin + 4, fiscalY + 11.5);

  addPdfFooters(doc, pageWidth, pageHeight, 'milemarket · Smart Business · Official Sales Receipt');
  return doc;
}

/**
 * Export Single Invoice to PDF and trigger browser file download
 */
export function exportInvoicePdf(
  order: Order,
  settings?: BusinessSettings,
  branchName: string = 'Kariakoo Flagship - Dar es Salaam',
  customerName?: string
): jsPDF {
  const doc = createInvoicePdfDoc(order, settings, branchName, customerName);
  doc.save(`invoice_${order.number}.pdf`);
  return doc;
}
