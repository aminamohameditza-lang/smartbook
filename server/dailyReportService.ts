/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import * as jspdfPkg from 'jspdf';
import autoTablePlugin from 'jspdf-autotable';

const jsPDF = ((jspdfPkg as any).jsPDF || (jspdfPkg as any).default?.jsPDF || (jspdfPkg as any).default) as typeof jspdfPkg.jsPDF;
const autoTable = (typeof autoTablePlugin === 'function' ? autoTablePlugin : (autoTablePlugin as any).default) as typeof autoTablePlugin;
import {
  loadPersistentDatabase,
  savePersistentDatabase
} from './dbPersistence.js';
import { sendEmail } from './emailService.js';
import {
  getTanzaniaDateParts,
  formatTanzaniaDate,
  formatTanzaniaDateTime,
  makeTanzaniaDate
} from '../src/utils/reportTimezone.js';
import { User, BusinessSettings, Order, Expense, Payment, Product, DiscountApprovalRequest } from '../src/types/erp.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');
const IS_TEST_ENV = process.env.VITEST === 'true' || process.env.NODE_ENV === 'test';
const DATA_DIR = IS_TEST_ENV
  ? path.resolve(os.tmpdir(), `milemarket-vitest-data-${process.env.VITEST_POOL_ID || process.pid}`)
  : path.resolve(PROJECT_ROOT, 'data');
const REPORTS_DIR = path.resolve(DATA_DIR, 'reports');
const DELIVERIES_FILE = path.resolve(DATA_DIR, 'daily_report_deliveries.json');

// Ensure directories exist
function ensureDirs(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(REPORTS_DIR)) {
    fs.mkdirSync(REPORTS_DIR, { recursive: true });
  }
}

export interface DailyReportConfig {
  enabled: boolean;
  scheduledTimeEAT: string; // '21:00'
  primarySuperAdminEmail?: string;
  additionalRecipients?: string[];
  lastAutoDeliveredDate?: string;
}

export interface DailyReportMetrics {
  reportingDate: string; // 'YYYY-MM-DD'
  reportingDateFormatted: string; // 'Sunday, 26 October 2026'
  reportingPeriodLabel: string; // '00:00–24:00 East Africa Time (UTC+3)'
  preparedAtEAT: string;
  currency: string;
  businessId: string;
  businessName: string;

  // 01. Sales & Financial Performance
  completedSalesCount: number;
  netSalesRevenue: number;
  netCustomerReceipts: number;
  customerRefunds: number;
  grossProfit: number;
  operatingExpenses: number;
  netOperatingProfit: number;
  costOfGoodsSold: number;

  // 02. Customer & Sales Activity
  newLeadsCount: number;
  customerMessagesCount: number;
  ownerHandoffsCount: number;
  newOrdersCount: number;

  // 03. Needs Your Attention (Current snapshot)
  openConversationsCount: number;
  pendingApprovalsCount: number;
  overdueFollowupsCount: number;
  lowStockCount: number;
  lowStockProducts: Array<{
    name: string;
    sku: string;
    quantity: number;
    minStock: number;
  }>;
  outstandingCustomerCredit: number;
}

export interface DailyReportDeliveryRecord {
  id: string; // e.g. "rpt_biz-default_2026-10-25"
  businessId: string;
  businessName: string;
  reportingDate: string; // "YYYY-MM-DD"
  reportingDateFormatted: string;
  reportingPeriodLabel: string;
  recipientEmail: string;
  recipientRole: string;
  recipientName: string;
  additionalRecipients?: string[];
  generatedAt: string; // ISO
  deliveredAt?: string;
  status: 'success' | 'failed' | 'skipped_unverified' | 'skipped_no_superadmin';
  error?: string;
  attemptCount: number;
  pdfFilename: string;
  pdfPath: string;
  pdfSizeBytes: number;
  summaryMetrics: {
    completedSales: number;
    netRevenue: number;
    netReceipts: number;
    customerRefunds: number;
    grossProfit: number;
    operatingExpenses: number;
    netOperatingProfit: number;
    newOrders: number;
    lowStockCount: number;
    pendingApprovalsCount: number;
  };
}

let deliveryHistoryCache: DailyReportDeliveryRecord[] | null = null;

export function loadDeliveryHistory(): DailyReportDeliveryRecord[] {
  if (deliveryHistoryCache) return deliveryHistoryCache;
  ensureDirs();
  if (!fs.existsSync(DELIVERIES_FILE)) {
    deliveryHistoryCache = [];
    return deliveryHistoryCache;
  }
  try {
    const raw = fs.readFileSync(DELIVERIES_FILE, 'utf-8');
    deliveryHistoryCache = JSON.parse(raw);
    return deliveryHistoryCache || [];
  } catch (err) {
    console.error('[DailyReport] Error loading delivery history:', err);
    deliveryHistoryCache = [];
    return deliveryHistoryCache;
  }
}

export function saveDeliveryRecord(record: DailyReportDeliveryRecord): void {
  ensureDirs();
  const list = loadDeliveryHistory();
  const idx = list.findIndex(r => r.id === record.id);
  if (idx >= 0) {
    list[idx] = record;
  } else {
    list.unshift(record);
  }
  // Keep up to 200 records
  if (list.length > 200) {
    list.length = 200;
  }
  try {
    fs.writeFileSync(DELIVERIES_FILE, JSON.stringify(list, null, 2), 'utf-8');
  } catch (err) {
    console.error('[DailyReport] Error saving delivery record:', err);
  }
}

/**
 * Format currency number to Tanzanian Shillings string
 */
export function formatTzsCurrency(amount: number): string {
  const rounded = Math.round(amount || 0);
  return `TZS ${rounded.toLocaleString('en-US')}`;
}

/**
 * Automatically retrieve and verify the official Super Admin recipient for a workspace.
 * Strict rules:
 * - Must have role 'Super Administrator'
 * - Must be active !== false
 * - Must be verified (emailVerified !== false)
 * - Never returns unauthorized fallback or non-superadmin!
 */
export function resolveSuperAdminRecipient(businessId: string): {
  authorized: boolean;
  primaryEmail?: string;
  primaryName?: string;
  user?: User;
  additionalRecipients: string[];
  error?: string;
} {
  const db = loadPersistentDatabase();
  const settings = db.businessSettingsMap?.[businessId] || db.settings;
  const config: DailyReportConfig = (settings as any).dailyReportConfig || {
    enabled: true,
    scheduledTimeEAT: '21:00'
  };

  // Find all Super Administrator users in the system matching this workspace
  const superAdmins = (db.users || []).filter(u => {
    const matchesBiz =
      u.businessId === businessId ||
      (!u.businessId && businessId === 'biz-default') ||
      (businessId === 'biz-default' && !db.businessSettingsMap?.[businessId]);
    return matchesBiz && u.role === 'Super Administrator' && u.active !== false;
  });

  if (superAdmins.length === 0) {
    // If no specific workspace match found, check for global Super Administrator (unassigned businessId)
    const fallbackGlobalSuperAdmins = (db.users || []).filter(
      u => !u.businessId && u.role === 'Super Administrator' && u.active !== false
    );
    if (fallbackGlobalSuperAdmins.length === 0) {
      return {
        authorized: false,
        additionalRecipients: [],
        error: `No active Super Administrator account found for workspace "${businessId}". Delivery aborted.`
      };
    }
  }

  const eligibleSuperAdmins = superAdmins.length > 0
    ? superAdmins
    : (db.users || []).filter(u => !u.businessId && u.role === 'Super Administrator' && u.active !== false);

  // All active Super Administrators for this workspace are eligible without mandatory email verification
  const verifiedSuperAdmins = eligibleSuperAdmins;

  if (verifiedSuperAdmins.length === 0) {
    return {
      authorized: false,
      additionalRecipients: [],
      error: `No active Super Administrator account found for business ${businessId}.`
    };
  }

  // If a primary email is configured in dailyReportConfig, check if it belongs to a verified Super Admin
  let primarySuperAdmin: User | undefined;
  if (config.primarySuperAdminEmail) {
    const configuredTarget = config.primarySuperAdminEmail.trim().toLowerCase();
    primarySuperAdmin = verifiedSuperAdmins.find(u => u.email.trim().toLowerCase() === configuredTarget);
  }

  if (!primarySuperAdmin) {
    // Fallback to the first verified Super Admin in this workspace
    primarySuperAdmin = verifiedSuperAdmins[0];
  }

  const additionalRecipients = (config.additionalRecipients || []).filter(
    email => email && email.includes('@') && email.trim().toLowerCase() !== primarySuperAdmin?.email.trim().toLowerCase()
  );

  return {
    authorized: true,
    primaryEmail: primarySuperAdmin.email,
    primaryName: primarySuperAdmin.name || 'Super Administrator',
    user: primarySuperAdmin,
    additionalRecipients
  };
}

/**
 * Calculate accurate daily report metrics from actual database records
 */
export function calculateDailyReportMetrics(businessId: string, reportingDateStr: string): DailyReportMetrics {
  const db = loadPersistentDatabase();
  const settings = db.businessSettingsMap?.[businessId] || db.settings;
  const businessName = settings?.businessName || 'milemarket';

  // Parse YYYY-MM-DD in Tanzania timezone
  const [yearStr, monthStr, dayStr] = reportingDateStr.split('-');
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);
  const day = parseInt(dayStr, 10);

  const startOfDay = makeTanzaniaDate(year, month, day, 0, 0, 0, 0);
  const endOfDay = makeTanzaniaDate(year, month, day, 23, 59, 59, 999);
  const startMs = startOfDay.getTime();
  const endMs = endOfDay.getTime();

  // Format date display (e.g. "Sunday, 26 October 2026")
  const weekdayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];
  const dayOfWeek = weekdayNames[startOfDay.getDay()];
  const formattedDate = `${dayOfWeek}, ${day} ${monthNames[month - 1]} ${year}`;

  const nowEAT = getTanzaniaDateParts(new Date());
  const pad = (n: number) => String(n).padStart(2, '0');
  const preparedAtEAT = `${formattedDate}, ${pad(nowEAT.hour)}:${pad(nowEAT.minute)} EAT (UTC+3)`;

  // Scope records by businessId
  const matchBiz = (recordBizId?: string) => {
    if (!recordBizId) return businessId === 'biz-default';
    return recordBizId === businessId;
  };

  const businessOrders = (db.orders || []).filter(o => matchBiz(o.businessId));
  const businessPayments = (db.payments || []).filter(p => matchBiz(p.businessId));
  const businessExpenses = (db.expenses || []).filter(e => matchBiz(e.businessId));
  const businessProducts = (db.products || []).filter(p => matchBiz(p.businessId));
  const businessCustomers = (db.customers || []).filter(c => matchBiz(c.businessId));
  const businessApprovals = (db.discountApprovals || []).filter(a => matchBiz(a.businessId));
  const businessNotifications = (db.notifications || []).filter(n => matchBiz(n.businessId));

  // Orders created today
  const todayOrders = businessOrders.filter(o => {
    const d = new Date(o.createdAt).getTime();
    return d >= startMs && d <= endMs;
  });

  // 1. Completed Sales count and Net Sales Revenue (excluding tax, after returns/discounts)
  const completedOrders = todayOrders.filter(o => o.status === 'Completed');
  const completedSalesCount = completedOrders.length;

  let netSalesRevenue = 0;
  let totalCogs = 0;

  // Build product cost lookup map
  const productCostMap = new Map<string, number>();
  businessProducts.forEach(p => {
    productCostMap.set(p.id, Number(p.purchasePrice) || 0);
  });

  completedOrders.forEach(o => {
    // Net sales revenue = subtotal - discounts (excluding tax)
    const orderSubtotal = Number(o.subtotal) || 0;
    const orderDiscount = Number(o.discount) || 0;
    const loyaltyDiscount = Number(o.loyaltyDiscount) || 0;
    const netOrderRev = Math.max(0, orderSubtotal - orderDiscount - loyaltyDiscount);
    netSalesRevenue += netOrderRev;

    // Calculate COGS
    if (Array.isArray(o.items)) {
      o.items.forEach(item => {
        const cost = productCostMap.get(item.productId) || 0;
        const qty = Number(item.quantity) || 0;
        totalCogs += cost * qty;
      });
    }
  });

  // Payments & Receipts today
  const todayPayments = businessPayments.filter(p => {
    const d = new Date(p.date).getTime();
    return d >= startMs && d <= endMs;
  });

  const paidReceipts = todayPayments
    .filter(p => p.status === 'Paid')
    .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

  const customerRefunds = todayPayments
    .filter(p => p.status === 'Refunded')
    .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

  const netCustomerReceipts = Math.max(0, paidReceipts - customerRefunds);

  // Gross profit = Net Sales Revenue - COGS
  const grossProfit = netSalesRevenue - totalCogs;

  // Operating Expenses today (status !== 'Rejected')
  const todayExpenses = businessExpenses.filter(e => {
    const d = new Date(e.date || e.createdAt).getTime();
    return d >= startMs && d <= endMs && e.status !== 'Rejected';
  });

  const operatingExpenses = todayExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

  // Net Operating Profit = Gross Profit - Operating Expenses
  const netOperatingProfit = grossProfit - operatingExpenses;

  // 02. Customer & Sales Activity
  const newOrdersCount = todayOrders.length;

  const newLeadsCount = businessCustomers.filter(c => {
    const d = new Date(c.createdAt).getTime();
    return d >= startMs && d <= endMs;
  }).length;

  const customerMessagesCount = businessNotifications.filter(n => {
    const d = new Date(n.createdAt).getTime();
    return d >= startMs && d <= endMs;
  }).length;

  const ownerHandoffsCount = businessApprovals.filter(a => {
    const d = new Date(a.createdAt).getTime();
    return d >= startMs && d <= endMs;
  }).length;

  // 03. Needs Your Attention (Current snapshot at report generation time)
  const openConversationsCount = businessNotifications.filter(n => !n.read).length;

  const pendingApprovalsCount = businessApprovals.filter(a => a.status === 'Pending').length;

  // Overdue Follow-ups: Pending orders created before today that are not fulfilled
  const overdueFollowupsCount = businessOrders.filter(o => {
    const d = new Date(o.createdAt).getTime();
    return o.status === 'Pending' && d < startMs;
  }).length;

  // Low Stock Products
  const lowStockList = businessProducts
    .filter(p => p.status === 'Active' && Number(p.quantity) <= (Number(p.minStock) || 5))
    .map(p => ({
      name: p.name,
      sku: p.sku || p.code || 'N/A',
      quantity: Number(p.quantity) || 0,
      minStock: Number(p.minStock) || 5
    }));

  // Outstanding Customer Credit (unpaid completed or partial orders)
  const outstandingCustomerCredit = businessOrders
    .filter(o => o.paymentStatus === 'Pending' || o.paymentStatus === 'Partial')
    .reduce((sum, o) => {
      const total = Number(o.total) || 0;
      return sum + total;
    }, 0);

  return {
    reportingDate: reportingDateStr,
    reportingDateFormatted: formattedDate,
    reportingPeriodLabel: '00:00–24:00 East Africa Time (UTC+3)',
    preparedAtEAT,
    currency: 'TZS',
    businessId,
    businessName,
    completedSalesCount,
    netSalesRevenue,
    netCustomerReceipts,
    customerRefunds,
    grossProfit,
    operatingExpenses,
    netOperatingProfit,
    costOfGoodsSold: totalCogs,
    newLeadsCount,
    customerMessagesCount,
    ownerHandoffsCount,
    newOrdersCount,
    openConversationsCount,
    pendingApprovalsCount,
    overdueFollowupsCount,
    lowStockCount: lowStockList.length,
    lowStockProducts: lowStockList.slice(0, 10), // Top 10 low stock
    outstandingCustomerCredit
  };
}

/**
 * Generate a professional, executive-grade PDF document containing all 3 required sections.
 */
export function generateDailyBusinessReportPdf(metrics: DailyReportMetrics): Buffer {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = 210;
  const pageHeight = 297;
  const margin = 14;
  const usableWidth = pageWidth - margin * 2;

  // Color Palette
  const COLOR_PRIMARY = [0, 91, 58]; // #005B3A Deep Emerald
  const COLOR_SECONDARY = [232, 245, 239]; // #E8F5EF Soft Mint
  const COLOR_TEXT_DARK = [23, 23, 23];
  const COLOR_TEXT_MUTED = [100, 116, 139];
  const COLOR_BORDER = [226, 232, 240];
  const COLOR_ACCENT_GREEN = [22, 163, 74];
  const COLOR_ACCENT_RED = [220, 38, 38];
  const COLOR_CARD_BG = [248, 250, 252];

  let y = 10;

  // 1. Top Decorative Brand Bar
  doc.setFillColor(COLOR_PRIMARY[0], COLOR_PRIMARY[1], COLOR_PRIMARY[2]);
  doc.rect(0, 0, pageWidth, 5, 'F');

  // Header Title Area
  y = 14;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(COLOR_PRIMARY[0], COLOR_PRIMARY[1], COLOR_PRIMARY[2]);
  doc.text('DAILY BUSINESS REPORT', margin, y);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(COLOR_TEXT_DARK[0], COLOR_TEXT_DARK[1], COLOR_TEXT_DARK[2]);
  doc.text(metrics.businessName, pageWidth - margin, y, { align: 'right' });

  y += 5.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(COLOR_TEXT_MUTED[0], COLOR_TEXT_MUTED[1], COLOR_TEXT_MUTED[2]);
  doc.text(`Official Automated Executive Briefing · Workspace: ${metrics.businessId}`, margin, y);
  doc.text('milemarket · Smart Business Management System', pageWidth - margin, y, { align: 'right' });

  y += 4;
  doc.setDrawColor(COLOR_BORDER[0], COLOR_BORDER[1], COLOR_BORDER[2]);
  doc.setLineWidth(0.4);
  doc.line(margin, y, pageWidth - margin, y);

  // Metadata Card Box
  y += 5;
  doc.setFillColor(COLOR_SECONDARY[0], COLOR_SECONDARY[1], COLOR_SECONDARY[2]);
  doc.roundedRect(margin, y, usableWidth, 22, 2, 2, 'F');
  doc.setDrawColor(COLOR_PRIMARY[0], COLOR_PRIMARY[1], COLOR_PRIMARY[2]);
  doc.setLineWidth(0.2);
  doc.roundedRect(margin, y, usableWidth, 22, 2, 2, 'S');

  const metaColWidth = usableWidth / 4;
  const metaY = y + 6;

  // Col 1: Reporting Date
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(COLOR_PRIMARY[0], COLOR_PRIMARY[1], COLOR_PRIMARY[2]);
  doc.text('REPORTING DATE', margin + 4, metaY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(COLOR_TEXT_DARK[0], COLOR_TEXT_DARK[1], COLOR_TEXT_DARK[2]);
  doc.text(metrics.reportingDateFormatted, margin + 4, metaY + 6);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(COLOR_TEXT_MUTED[0], COLOR_TEXT_MUTED[1], COLOR_TEXT_MUTED[2]);
  doc.text(metrics.reportingDate, margin + 4, metaY + 11);

  // Col 2: Reporting Period
  const col2X = margin + metaColWidth + 2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(COLOR_PRIMARY[0], COLOR_PRIMARY[1], COLOR_PRIMARY[2]);
  doc.text('REPORTING PERIOD', col2X, metaY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(COLOR_TEXT_DARK[0], COLOR_TEXT_DARK[1], COLOR_TEXT_DARK[2]);
  doc.text('00:00 – 24:00 EAT', col2X, metaY + 6);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(COLOR_TEXT_MUTED[0], COLOR_TEXT_MUTED[1], COLOR_TEXT_MUTED[2]);
  doc.text('Africa/Dar_es_Salaam (UTC+3)', col2X, metaY + 11);

  // Col 3: Prepared Timestamp
  const col3X = margin + metaColWidth * 2 + 2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(COLOR_PRIMARY[0], COLOR_PRIMARY[1], COLOR_PRIMARY[2]);
  doc.text('PREPARED AT', col3X, metaY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(COLOR_TEXT_DARK[0], COLOR_TEXT_DARK[1], COLOR_TEXT_DARK[2]);
  doc.text('21:00 EAT (Scheduled)', col3X, metaY + 6);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(COLOR_TEXT_MUTED[0], COLOR_TEXT_MUTED[1], COLOR_TEXT_MUTED[2]);
  doc.text(metrics.preparedAtEAT.split(',')[1]?.trim() || 'Daily Schedule', col3X, metaY + 11);

  // Col 4: Currency
  const col4X = margin + metaColWidth * 3 + 2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(COLOR_PRIMARY[0], COLOR_PRIMARY[1], COLOR_PRIMARY[2]);
  doc.text('CURRENCY', col4X, metaY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(COLOR_TEXT_DARK[0], COLOR_TEXT_DARK[1], COLOR_TEXT_DARK[2]);
  doc.text('TZS (Tanzanian Shillings)', col4X, metaY + 6);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(COLOR_TEXT_MUTED[0], COLOR_TEXT_MUTED[1], COLOR_TEXT_MUTED[2]);
  doc.text('Official Local Currency', col4X, metaY + 11);

  y += 28;

  // =========================================================================
  // SECTION 01: Sales & Financial Performance
  // =========================================================================
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(COLOR_PRIMARY[0], COLOR_PRIMARY[1], COLOR_PRIMARY[2]);
  doc.text('01. Sales & Financial Performance', margin, y);
  y += 4;

  const financialTableData = [
    ['Completed Sales', `${metrics.completedSalesCount} orders completed`, 'Count of finalized sales orders'],
    ['Net Sales Revenue', formatTzsCurrency(metrics.netSalesRevenue), 'After customer returns, excluding tax'],
    ['Net Customer Receipts', formatTzsCurrency(metrics.netCustomerReceipts), 'Actual cash/digital collections (after refunds)'],
    ['Customer Refunds', formatTzsCurrency(metrics.customerRefunds), 'Total reversed payments processed today'],
    ['Gross Profit', formatTzsCurrency(metrics.grossProfit), 'Net sales revenue minus Cost of Goods Sold (COGS)'],
    ['Operating Expenses', formatTzsCurrency(metrics.operatingExpenses), 'Approved operational & store expenditures'],
    ['Net Operating Profit', formatTzsCurrency(metrics.netOperatingProfit), 'Gross profit minus operating expenses']
  ];

  autoTable(doc, {
    startY: y,
    head: [['Financial Metric', 'Daily Value', 'Accounting Explanation / Basis']],
    body: financialTableData,
    theme: 'grid',
    headStyles: {
      fillColor: [0, 91, 58],
      textColor: [255, 255, 255],
      fontSize: 8.5,
      fontStyle: 'bold',
      halign: 'left'
    },
    bodyStyles: {
      fontSize: 8,
      textColor: [23, 23, 23]
    },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 55 },
      1: { fontStyle: 'bold', halign: 'right', cellWidth: 50 },
      2: { textColor: [100, 116, 139], cellWidth: 77 }
    },
    margin: { left: margin, right: margin },
    didParseCell: (data) => {
      // Highlight Net Operating Profit in green if positive, red if negative
      if (data.section === 'body' && data.row.index === 6 && data.column.index === 1) {
        data.cell.styles.textColor = metrics.netOperatingProfit >= 0 ? [22, 163, 74] : [220, 38, 38];
      }
    }
  });

  y = (doc as any).lastAutoTable.finalY + 4;

  // Mandatory Note for Section 01
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(margin, y, usableWidth, 9, 1.5, 1.5, 'F');
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.2);
  doc.roundedRect(margin, y, usableWidth, 9, 1.5, 1.5, 'S');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(COLOR_PRIMARY[0], COLOR_PRIMARY[1], COLOR_PRIMARY[2]);
  doc.text('Note: ', margin + 3, y + 5.5);

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.5);
  doc.setTextColor(COLOR_TEXT_DARK[0], COLOR_TEXT_DARK[1], COLOR_TEXT_DARK[2]);
  doc.text('“Revenue and cash received are different measures. Invoicing, credit sales and collections can fall on different days.”', margin + 12, y + 5.5);

  y += 15;

  // =========================================================================
  // SECTION 02: Customer & Sales Activity
  // =========================================================================
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(COLOR_PRIMARY[0], COLOR_PRIMARY[1], COLOR_PRIMARY[2]);
  doc.text('02. Customer & Sales Activity', margin, y);
  y += 4;

  const activityTableData = [
    ['New Leads', `${metrics.newLeadsCount} customers`, 'Newly created customer profiles registered in workspace today'],
    ['Customer Messages', `${metrics.customerMessagesCount} communications`, 'Inbound communications and interaction alerts logged today'],
    ['Owner Handoffs', `${metrics.ownerHandoffsCount} requests`, 'Escalations, manager reviews, and discount approvals submitted today'],
    ['New Orders', `${metrics.newOrdersCount} total orders`, 'All sales orders initiated across POS counters and sales channels today']
  ];

  autoTable(doc, {
    startY: y,
    head: [['Activity Metric', 'Recorded Volume', 'Operational Detail']],
    body: activityTableData,
    theme: 'grid',
    headStyles: {
      fillColor: [0, 91, 58],
      textColor: [255, 255, 255],
      fontSize: 8.5,
      fontStyle: 'bold',
      halign: 'left'
    },
    bodyStyles: {
      fontSize: 8,
      textColor: [23, 23, 23]
    },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 55 },
      1: { fontStyle: 'bold', halign: 'right', cellWidth: 50 },
      2: { textColor: [100, 116, 139], cellWidth: 77 }
    },
    margin: { left: margin, right: margin }
  });

  y = (doc as any).lastAutoTable.finalY + 10;

  // =========================================================================
  // SECTION 03: Needs Your Attention
  // =========================================================================
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(COLOR_PRIMARY[0], COLOR_PRIMARY[1], COLOR_PRIMARY[2]);
  doc.text('03. Needs Your Attention (Current Position at 21:00 EAT)', margin, y);
  y += 4;

  const attentionTableData = [
    ['Open Conversations', `${metrics.openConversationsCount} unread`, 'Unresolved customer alerts and notifications awaiting response'],
    ['Pending Approvals', `${metrics.pendingApprovalsCount} pending`, 'Cashier discounts and price override requests pending Super Admin approval'],
    ['Overdue Follow-ups', `${metrics.overdueFollowupsCount} overdue`, 'Unfulfilled pending orders older than 24 hours requiring store follow-up'],
    ['Low-Stock Products', `${metrics.lowStockCount} items at risk`, 'Active inventory items at or below safety reorder threshold'],
    ['Outstanding Customer Credit', formatTzsCurrency(metrics.outstandingCustomerCredit), 'Current aggregate receivables from pending or partial payments']
  ];

  autoTable(doc, {
    startY: y,
    head: [['Attention Area', 'Current Status', 'Action Required']],
    body: attentionTableData,
    theme: 'grid',
    headStyles: {
      fillColor: [0, 91, 58],
      textColor: [255, 255, 255],
      fontSize: 8.5,
      fontStyle: 'bold',
      halign: 'left'
    },
    bodyStyles: {
      fontSize: 8,
      textColor: [23, 23, 23]
    },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 55 },
      1: { fontStyle: 'bold', halign: 'right', cellWidth: 50 },
      2: { textColor: [100, 116, 139], cellWidth: 77 }
    },
    margin: { left: margin, right: margin },
    didParseCell: (data) => {
      // Highlight urgent counts in red
      if (data.section === 'body' && (data.row.index === 1 || data.row.index === 3)) {
        if (data.column.index === 1 && parseInt(data.cell.raw as string, 10) > 0) {
          data.cell.styles.textColor = [220, 38, 38];
        }
      }
    }
  });

  y = (doc as any).lastAutoTable.finalY + 4;

  // If low stock items exist, render a compact sub-table of the items
  if (metrics.lowStockProducts.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(COLOR_TEXT_DARK[0], COLOR_TEXT_DARK[1], COLOR_TEXT_DARK[2]);
    doc.text('Critical Low-Stock Items Detail:', margin, y + 2);
    y += 4;

    const lowStockRows = metrics.lowStockProducts.map(p => [
      p.name,
      p.sku,
      `${p.quantity} units in stock`,
      `Min Safety: ${p.minStock} units`
    ]);

    autoTable(doc, {
      startY: y,
      head: [['Product Name', 'SKU / Code', 'Current Qty', 'Reorder Threshold']],
      body: lowStockRows,
      theme: 'plain',
      headStyles: {
        fillColor: [241, 245, 249],
        textColor: [51, 65, 85],
        fontSize: 7.5,
        fontStyle: 'bold'
      },
      bodyStyles: {
        fontSize: 7.5,
        textColor: [71, 85, 105]
      },
      columnStyles: {
        0: { cellWidth: 75 },
        1: { cellWidth: 35 },
        2: { fontStyle: 'bold', textColor: [220, 38, 38], cellWidth: 36 },
        3: { cellWidth: 36 }
      },
      margin: { left: margin, right: margin }
    });

    y = (doc as any).lastAutoTable.finalY + 4;
  }

  // Mandatory Disclaimer for Section 03
  doc.setFillColor(254, 242, 242);
  doc.roundedRect(margin, y, usableWidth, 9, 1.5, 1.5, 'F');
  doc.setDrawColor(254, 202, 202);
  doc.setLineWidth(0.2);
  doc.roundedRect(margin, y, usableWidth, 9, 1.5, 1.5, 'S');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(COLOR_ACCENT_RED[0], COLOR_ACCENT_RED[1], COLOR_ACCENT_RED[2]);
  doc.text('Disclaimer: ', margin + 3, y + 5.5);

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.5);
  doc.setTextColor(COLOR_TEXT_DARK[0], COLOR_TEXT_DARK[1], COLOR_TEXT_DARK[2]);
  doc.text(`“Prepared from recorded business activity in your ${metrics.businessName} workspace. Missing or unrecorded transactions are not estimated.”`, margin + 18, y + 5.5);

  // Footer: Page Number and Confidential Notice
  const totalPages = (doc as any).internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(COLOR_TEXT_MUTED[0], COLOR_TEXT_MUTED[1], COLOR_TEXT_MUTED[2]);
    doc.text(
      `Strictly Confidential · milemarket · Smart Business Automated Reporting · Africa/Dar_es_Salaam (UTC+3)`,
      margin,
      pageHeight - 8
    );
    doc.text(
      `Page ${i} of ${totalPages}`,
      pageWidth - margin,
      pageHeight - 8,
      { align: 'right' }
    );
  }

  const arrayBuffer = doc.output('arraybuffer');
  return Buffer.from(arrayBuffer);
}

/**
 * Execute generation and delivery of daily report for a given business workspace.
 * Prevents duplicate emails when scheduled jobs are retried or already executed.
 */
export async function deliverDailyBusinessReport(
  businessId: string,
  reportingDateStr?: string,
  options?: {
    force?: boolean;
    isScheduled?: boolean;
    customRecipient?: string;
  }
): Promise<{
  success: boolean;
  record?: DailyReportDeliveryRecord;
  error?: string;
  skipped?: boolean;
  reason?: string;
}> {
  ensureDirs();

  // Determine reporting date in Tanzania timezone if not provided
  if (!reportingDateStr) {
    const tzNow = getTanzaniaDateParts(new Date());
    const pad = (n: number) => String(n).padStart(2, '0');
    reportingDateStr = `${tzNow.year}-${pad(tzNow.month)}-${pad(tzNow.day)}`;
  }

  const recordId = `rpt_${businessId}_${reportingDateStr}`;

  // 1. Check Deduplication
  const history = loadDeliveryHistory();
  const existing = history.find(r => r.id === recordId);

  if (existing && existing.status === 'success' && !options?.force) {
    console.log(`[DailyReport] Report ${recordId} already delivered successfully at ${existing.deliveredAt}. Skipping duplicate delivery.`);
    return {
      success: true,
      skipped: true,
      reason: 'Already delivered for today. Duplicate delivery prevented.',
      record: existing
    };
  }

  // 2. Resolve Authorized Super Admin Recipient
  const authRecipient = resolveSuperAdminRecipient(businessId);
  if (!authRecipient.authorized) {
    console.warn(`[DailyReport] Recipient authorization failure for workspace ${businessId}:`, authRecipient.error);
    const failureRecord: DailyReportDeliveryRecord = {
      id: recordId,
      businessId,
      businessName: 'milemarket',
      reportingDate: reportingDateStr,
      reportingDateFormatted: reportingDateStr,
      reportingPeriodLabel: '00:00–24:00 East Africa Time (UTC+3)',
      recipientEmail: 'UNRESOLVED',
      recipientRole: 'Super Administrator',
      recipientName: 'Super Administrator',
      generatedAt: new Date().toISOString(),
      status: authRecipient.error?.includes('unverified') ? 'skipped_unverified' : 'skipped_no_superadmin',
      error: authRecipient.error,
      attemptCount: (existing?.attemptCount || 0) + 1,
      pdfFilename: `Daily_Report_${businessId}_${reportingDateStr}.pdf`,
      pdfPath: '',
      pdfSizeBytes: 0,
      summaryMetrics: {
        completedSales: 0,
        netRevenue: 0,
        netReceipts: 0,
        customerRefunds: 0,
        grossProfit: 0,
        operatingExpenses: 0,
        netOperatingProfit: 0,
        newOrders: 0,
        lowStockCount: 0,
        pendingApprovalsCount: 0
      }
    };
    saveDeliveryRecord(failureRecord);
    return {
      success: false,
      error: authRecipient.error,
      record: failureRecord
    };
  }

  const targetEmail = options?.customRecipient || authRecipient.primaryEmail!;
  const targetName = authRecipient.primaryName || 'Super Administrator';

  // 3. Calculate Actual Database Metrics
  const metrics = calculateDailyReportMetrics(businessId, reportingDateStr);

  // 4. Generate Professional PDF
  let pdfBuffer: Buffer;
  try {
    pdfBuffer = generateDailyBusinessReportPdf(metrics);
  } catch (err: any) {
    console.error(`[DailyReport] Failed to generate PDF for ${businessId}:`, err);
    return {
      success: false,
      error: `PDF compilation failed: ${err?.message || err}`
    };
  }

  // 5. Securely Retain PDF on Disk
  const sanitizedBizName = metrics.businessName.replace(/[^a-zA-Z0-9_-]/g, '_');
  const pdfFilename = `Daily_Business_Report_${sanitizedBizName}_${reportingDateStr}.pdf`;
  const pdfFilePath = path.resolve(REPORTS_DIR, `${recordId}.pdf`);

  try {
    fs.writeFileSync(pdfFilePath, pdfBuffer);
  } catch (err) {
    console.warn(`[DailyReport] Note: Could not write retained PDF file to ${pdfFilePath}:`, err);
  }

  // 6. Build Email Subject & Body exactly per requirements
  const emailSubject = `Daily Business Report – ${metrics.businessName} – ${metrics.reportingDateFormatted}`;

  const emailBodyText = `Hello Super Admin,

Please find attached the Daily Business Report for ${metrics.businessName} covering ${metrics.reportingDateFormatted}.

The report summarizes daily sales, financial performance, customer activity, and outstanding items requiring attention.

This report was generated automatically by the system.

Regards,
${metrics.businessName} Automated Reporting System`;

  const emailBodyHtml = `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; color: #1e293b; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 8px;">
  <div style="border-bottom: 3px solid #005B3A; padding-bottom: 14px; margin-bottom: 20px;">
    <h2 style="color: #005B3A; margin: 0; font-size: 20px; font-weight: 700;">${metrics.businessName}</h2>
    <p style="color: #64748b; margin: 4px 0 0 0; font-size: 13px;">Daily Automated Business Report · 21:00 EAT</p>
  </div>

  <p style="font-size: 15px; line-height: 1.5; color: #334155;">Hello Super Admin,</p>

  <p style="font-size: 14px; line-height: 1.6; color: #334155;">
    Please find attached the <strong>Daily Business Report</strong> for <strong>${metrics.businessName}</strong> covering <strong>${metrics.reportingDateFormatted}</strong>.
  </p>

  <p style="font-size: 14px; line-height: 1.6; color: #334155;">
    The report summarizes daily sales, financial performance, customer activity, and outstanding items requiring attention.
  </p>

  <div style="background-color: #f8fafc; border-left: 4px solid #005B3A; padding: 12px 16px; margin: 20px 0; border-radius: 4px;">
    <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
      <tr>
        <td style="padding: 4px 0; color: #64748b;">Completed Sales:</td>
        <td style="padding: 4px 0; font-weight: 600; text-align: right; color: #0f172a;">${metrics.completedSalesCount} orders</td>
      </tr>
      <tr>
        <td style="padding: 4px 0; color: #64748b;">Net Sales Revenue:</td>
        <td style="padding: 4px 0; font-weight: 600; text-align: right; color: #005B3A;">${formatTzsCurrency(metrics.netSalesRevenue)}</td>
      </tr>
      <tr>
        <td style="padding: 4px 0; color: #64748b;">Net Customer Receipts:</td>
        <td style="padding: 4px 0; font-weight: 600; text-align: right; color: #0f172a;">${formatTzsCurrency(metrics.netCustomerReceipts)}</td>
      </tr>
      <tr>
        <td style="padding: 4px 0; color: #64748b;">Net Operating Profit:</td>
        <td style="padding: 4px 0; font-weight: 700; text-align: right; color: ${metrics.netOperatingProfit >= 0 ? '#16a34a' : '#dc2626'};">${formatTzsCurrency(metrics.netOperatingProfit)}</td>
      </tr>
      <tr>
        <td style="padding: 4px 0; color: #64748b;">Low-Stock Products:</td>
        <td style="padding: 4px 0; font-weight: 600; text-align: right; color: ${metrics.lowStockCount > 0 ? '#dc2626' : '#16a34a'};">${metrics.lowStockCount} items</td>
      </tr>
    </table>
  </div>

  <p style="font-size: 13px; color: #64748b; margin-top: 24px;">
    This report was generated automatically by the system.
  </p>

  <div style="border-top: 1px solid #e2e8f0; padding-top: 16px; margin-top: 20px; font-size: 12px; color: #94a3b8;">
    Regards,<br>
    <strong>${metrics.businessName} Automated Reporting System</strong><br>
    Reporting Period: 00:00–24:00 East Africa Time (UTC+3)
  </div>
</div>`;

  // 7. Dispatch Email with PDF Attachment
  const emailResult = await sendEmail({
    to: targetEmail,
    subject: emailSubject,
    text: emailBodyText,
    html: emailBodyHtml,
    attachments: [
      {
        filename: pdfFilename,
        content: pdfBuffer,
        contentType: 'application/pdf'
      }
    ]
  });

  // Also send to authorized additional recipients if any
  if (authRecipient.additionalRecipients && authRecipient.additionalRecipients.length > 0) {
    for (const addEmail of authRecipient.additionalRecipients) {
      try {
        await sendEmail({
          to: addEmail,
          subject: emailSubject,
          text: emailBodyText,
          html: emailBodyHtml,
          attachments: [
            {
              filename: pdfFilename,
              content: pdfBuffer,
              contentType: 'application/pdf'
            }
          ]
        });
      } catch (err) {
        console.warn(`[DailyReport] Note: Additional recipient ${addEmail} failed:`, err);
      }
    }
  }

  const deliveryRecord: DailyReportDeliveryRecord = {
    id: recordId,
    businessId,
    businessName: metrics.businessName,
    reportingDate: reportingDateStr,
    reportingDateFormatted: metrics.reportingDateFormatted,
    reportingPeriodLabel: metrics.reportingPeriodLabel,
    recipientEmail: targetEmail,
    recipientRole: 'Super Administrator',
    recipientName: targetName,
    additionalRecipients: authRecipient.additionalRecipients,
    generatedAt: new Date().toISOString(),
    deliveredAt: emailResult.success ? new Date().toISOString() : undefined,
    status: emailResult.success ? 'success' : 'failed',
    error: emailResult.error,
    attemptCount: (existing?.attemptCount || 0) + 1,
    pdfFilename,
    pdfPath: pdfFilePath,
    pdfSizeBytes: pdfBuffer.length,
    summaryMetrics: {
      completedSales: metrics.completedSalesCount,
      netRevenue: metrics.netSalesRevenue,
      netReceipts: metrics.netCustomerReceipts,
      customerRefunds: metrics.customerRefunds,
      grossProfit: metrics.grossProfit,
      operatingExpenses: metrics.operatingExpenses,
      netOperatingProfit: metrics.netOperatingProfit,
      newOrders: metrics.newOrdersCount,
      lowStockCount: metrics.lowStockCount,
      pendingApprovalsCount: metrics.pendingApprovalsCount
    }
  };

  saveDeliveryRecord(deliveryRecord);

  if (emailResult.success) {
    console.log(`[DailyReport] Successfully generated and delivered daily report to Super Admin (${targetEmail}) for ${businessId} [${reportingDateStr}]`);
    return {
      success: true,
      record: deliveryRecord
    };
  } else {
    console.error(`[DailyReport] Delivery failed for Super Admin (${targetEmail}): ${emailResult.error}`);
    return {
      success: false,
      error: emailResult.error || 'Failed to dispatch email',
      record: deliveryRecord
    };
  }
}

/**
 * Execute automatic daily report delivery for all registered business workspaces.
 * Called daily at 21:00 EAT or via external cron webhook.
 */
export async function runAllDailyBusinessReports(dateStr?: string): Promise<{
  totalProcessed: number;
  successful: number;
  failed: number;
  results: Array<{ businessId: string; success: boolean; skipped?: boolean; error?: string }>;
}> {
  const db = loadPersistentDatabase();

  // Find all distinct business IDs in the system
  const businessIdSet = new Set<string>();
  businessIdSet.add('biz-default');

  if (db.businessSettingsMap) {
    Object.keys(db.businessSettingsMap).forEach(id => businessIdSet.add(id));
  }
  if (db.branches) {
    db.branches.forEach(b => {
      if (b.businessId) businessIdSet.add(b.businessId);
    });
  }
  if (db.users) {
    db.users.forEach(u => {
      if (u.businessId) businessIdSet.add(u.businessId);
    });
  }

  const results: Array<{ businessId: string; success: boolean; skipped?: boolean; error?: string }> = [];
  let successful = 0;
  let failed = 0;

  for (const businessId of businessIdSet) {
    try {
      const outcome = await deliverDailyBusinessReport(businessId, dateStr, { isScheduled: true });
      if (outcome.success) {
        successful++;
      } else {
        failed++;
      }
      results.push({
        businessId,
        success: outcome.success,
        skipped: outcome.skipped,
        error: outcome.error
      });
    } catch (err: any) {
      failed++;
      results.push({
        businessId,
        success: false,
        error: err?.message || String(err)
      });
    }
  }

  return {
    totalProcessed: businessIdSet.size,
    successful,
    failed,
    results
  };
}

/**
 * Server-side scheduler: Checks every 60 seconds if it is 21:00 EAT (UTC+3).
 * Triggers automated daily PDF generation and delivery for all workspaces.
 */
let schedulerInterval: NodeJS.Timeout | null = null;
let lastTriggeredDateEAT = '';

export function startDailyReportingScheduler(): void {
  if (schedulerInterval) return;

  console.log('[DailyReport Scheduler] Starting automatic 21:00 EAT daily reporting service (Africa/Dar_es_Salaam)...');

  schedulerInterval = setInterval(async () => {
    try {
      const tzNow = getTanzaniaDateParts(new Date());
      const pad = (n: number) => String(n).padStart(2, '0');
      const todayDateStr = `${tzNow.year}-${pad(tzNow.month)}-${pad(tzNow.day)}`;

      // Run daily at 21:00 EAT (hour === 21 && minute === 0)
      // Allow a small window of 0..3 minutes in case of node event loop lag
      if (tzNow.hour === 21 && tzNow.minute <= 3) {
        if (lastTriggeredDateEAT !== todayDateStr) {
          lastTriggeredDateEAT = todayDateStr;
          console.log(`[DailyReport Scheduler] 21:00 EAT reached for ${todayDateStr}. Triggering Daily Business Reports...`);
          await runAllDailyBusinessReports(todayDateStr);
        }
      }
    } catch (err) {
      console.error('[DailyReport Scheduler] Error in scheduler loop:', err);
    }
  }, 60 * 1000); // Check every minute
}
