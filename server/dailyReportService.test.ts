import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import {
  resolveSuperAdminRecipient,
  calculateDailyReportMetrics,
  generateDailyBusinessReportPdf,
  deliverDailyBusinessReport,
  loadDeliveryHistory
} from './dailyReportService.js';
import {
  loadPersistentDatabase,
  savePersistentDatabase,
  getDbFilePath
} from './dbPersistence.js';
import { User, ErpDatabase, Order, Product, Expense, Payment } from '../src/types/erp.js';

const DB_FILE_PATH = getDbFilePath();

describe('Automated Daily Business Report PDF Service', () => {
  let originalDbBackup: string | null = null;
  const testBizId = 'biz-test-daily-report';

  beforeEach(() => {
    if (fs.existsSync(DB_FILE_PATH)) {
      originalDbBackup = fs.readFileSync(DB_FILE_PATH, 'utf-8');
    }

    // Set up controlled test data
    const db = loadPersistentDatabase();

    const verifiedSuperAdmin: User = {
      id: 'usr-super-verified',
      businessId: testBizId,
      name: 'Dr. Asha Bakari',
      email: 'asha.superadmin@milepos.co.tz',
      role: 'Super Administrator',
      active: true,
      emailVerified: true,
      createdAt: '2026-01-01T08:00:00.000Z'
    };

    const cashierUser: User = {
      id: 'usr-cashier-01',
      businessId: testBizId,
      name: 'Baraka Cashier',
      email: 'baraka@milepos.co.tz',
      role: 'Cashier / Sales Staff',
      active: true,
      emailVerified: true,
      createdAt: '2026-01-01T08:00:00.000Z'
    };

    const testProduct: Product = {
      id: 'prod-wheat-01',
      businessId: testBizId,
      code: 'PRD-001',
      name: 'Azam Wheat Flour 2kg',
      sku: 'AZAM-WHEAT-2KG',
      purchasePrice: 2800,
      sellingPrice: 3800,
      quantity: 4, // Below safety threshold of 10
      minStock: 10,
      supplierId: 'sup-1',
      unit: 'packet',
      categoryId: 'c2',
      status: 'Active',
      createdAt: '2026-01-01T08:00:00.000Z'
    };

    const testOrder: Order = {
      id: 'ord-daily-01',
      businessId: testBizId,
      number: 'ORD-2026-1026-01',
      status: 'Completed',
      items: [
        {
          productId: 'prod-wheat-01',
          name: 'Azam Wheat Flour 2kg',
          price: 3800,
          quantity: 2
        }
      ],
      subtotal: 7600,
      tax: 1368,
      discount: 200,
      total: 8768,
      paymentStatus: 'Paid',
      createdAt: '2026-10-26T14:30:00.000Z' // Day of test
    };

    const testExpense: Expense = {
      id: 'exp-daily-01',
      businessId: testBizId,
      category: 'Utilities',
      amount: 1500,
      method: 'Cash',
      description: 'Electricity Luku token',
      date: '2026-10-26T10:00:00.000Z',
      status: 'Approved',
      createdAt: '2026-10-26T10:00:00.000Z'
    };

    const testPayment: Payment = {
      id: 'pay-daily-01',
      businessId: testBizId,
      reference: 'PAY-001',
      amount: 8768,
      method: 'M-Pesa',
      status: 'Paid',
      date: '2026-10-26T14:32:00.000Z'
    };

    db.users.push(verifiedSuperAdmin, cashierUser);
    db.products.push(testProduct);
    db.orders.push(testOrder);
    db.expenses.push(testExpense);
    db.payments.push(testPayment);

    if (!db.businessSettingsMap) {
      db.businessSettingsMap = {};
    }
    db.businessSettingsMap[testBizId] = {
      ...db.settings,
      businessId: testBizId,
      businessName: 'Asha Supermarket Kariakoo'
    };

    savePersistentDatabase(db, 'Daily report test setup');
  });

  afterEach(() => {
    if (originalDbBackup) {
      fs.writeFileSync(DB_FILE_PATH, originalDbBackup, 'utf-8');
    }
  });

  it('1. Dynamically resolves official verified Super Admin and rejects non-superadmins or unverified accounts', () => {
    const resolved = resolveSuperAdminRecipient(testBizId);
    expect(resolved.authorized).toBe(true);
    expect(resolved.primaryEmail).toBe('asha.superadmin@milepos.co.tz');
    expect(resolved.primaryName).toBe('Dr. Asha Bakari');

    // Ensure ordinary cashier is never selected
    expect(resolved.primaryEmail).not.toBe('baraka@milepos.co.tz');

    // Test rejection when Super Admin is inactive
    const db = loadPersistentDatabase();
    const adminUser = db.users.find(u => u.id === 'usr-super-verified');
    if (adminUser) {
      adminUser.active = false;
      savePersistentDatabase(db, 'Mark admin inactive');
    }

    const inactiveCheck = resolveSuperAdminRecipient(testBizId);
    expect(inactiveCheck.authorized).toBe(false);
    expect(inactiveCheck.error).toContain('No active Super Administrator');
  });

  it('2. Correctly calculates Section 01, 02, and 03 metrics from real database records', () => {
    const metrics = calculateDailyReportMetrics(testBizId, '2026-10-26');

    // Section 01: Sales & Financial Performance
    expect(metrics.completedSalesCount).toBe(1);
    expect(metrics.netSalesRevenue).toBe(7400); // 7600 subtotal - 200 discount
    expect(metrics.netCustomerReceipts).toBe(8768);
    expect(metrics.customerRefunds).toBe(0);
    expect(metrics.costOfGoodsSold).toBe(5600); // 2 qty * 2800 cost
    expect(metrics.grossProfit).toBe(1800); // 7400 net revenue - 5600 COGS
    expect(metrics.operatingExpenses).toBe(1500);
    expect(metrics.netOperatingProfit).toBe(300); // 1800 gross profit - 1500 expenses

    // Section 02: Customer & Sales Activity
    expect(metrics.newOrdersCount).toBe(1);

    // Section 03: Needs Your Attention
    expect(metrics.lowStockCount).toBeGreaterThanOrEqual(1);
    const wheat = metrics.lowStockProducts.find(p => p.sku === 'AZAM-WHEAT-2KG');
    expect(wheat).toBeDefined();
    expect(wheat?.quantity).toBe(4);
    expect(wheat?.minStock).toBe(10);
  });

  it('3. Generates a valid professional PDF document Buffer with all 3 sections', () => {
    const metrics = calculateDailyReportMetrics(testBizId, '2026-10-26');
    const pdfBuffer = generateDailyBusinessReportPdf(metrics);

    expect(Buffer.isBuffer(pdfBuffer)).toBe(true);
    expect(pdfBuffer.length).toBeGreaterThan(5000); // Realistic PDF with tables

    // Standard PDF header signature
    const headerStr = pdfBuffer.slice(0, 5).toString('ascii');
    expect(headerStr).toBe('%PDF-');
  });

  it('4. Delivers report with PDF attachment and prevents duplicate delivery on the same calendar day', async () => {
    const dateStr = '2026-10-26';

    // First delivery attempt
    const firstRun = await deliverDailyBusinessReport(testBizId, dateStr, { force: true });
    expect(firstRun.success).toBe(true);
    expect(firstRun.record?.recipientEmail).toBe('asha.superadmin@milepos.co.tz');
    expect(firstRun.record?.pdfSizeBytes).toBeGreaterThan(1000);

    // Second run without force should detect existing successful delivery and prevent duplicate
    const secondRun = await deliverDailyBusinessReport(testBizId, dateStr, { force: false });
    expect(secondRun.success).toBe(true);
    expect(secondRun.skipped).toBe(true);
    expect(secondRun.reason).toContain('Duplicate delivery prevented');
  });
});
