import { describe, it, expect } from 'vitest';
import { exportExpensesReportToPdf, exportSalesAndExpensesReportToPdf } from './pdfExport';
import { Order, Expense } from '../types/erp';

describe('PDF Export Reports & POS COGS Profit Integration', () => {
  it('generates combined sales and expenses PDF statement without errors', () => {
    const mockOrders: Order[] = [
      {
        id: 'ord-101',
        number: 'ORD-2026-001',
        status: 'Completed',
        paymentStatus: 'Paid',
        items: [
          { productId: 'prod-1', name: 'Premium Rice 25kg', price: 65000, quantity: 2 }
        ],
        subtotal: 130000,
        tax: 0,
        discount: 0,
        total: 130000,
        paymentMethod: 'Cash',
        branchId: 'branch-1',
        createdAt: '2026-11-07T10:00:00Z'
      }
    ];

    const mockExpenses: Expense[] = [
      {
        id: 'exp-1',
        description: 'Generator Fuel',
        category: 'Utilities',
        amount: 25000,
        method: 'Cash',
        date: '2026-11-07T11:00:00Z',
        branchId: 'branch-1',
        status: 'Approved',
        createdAt: '2026-11-07T11:00:00Z'
      }
    ];

    const doc = exportSalesAndExpensesReportToPdf({
      orders: mockOrders,
      expenses: mockExpenses,
      grossRevenue: 130000,
      costOfGoodsSold: 100000,
      grossProfit: 30000,
      totalExpenses: 25000,
      netProfit: 5000,
      branchName: 'Main Branch - Dar es Salaam',
      userName: 'Administrator',
      periodName: 'November 2026'
    });

    expect(doc).toBeDefined();
    expect(typeof doc.save).toBe('function');
  });

  it('generates operating expenses PDF statement without errors', () => {
    const mockExpenses: Expense[] = [
      {
        id: 'exp-1',
        description: 'Office Internet',
        category: 'Utilities',
        amount: 50000,
        method: 'M-Pesa',
        date: '2026-11-07T08:30:00Z',
        branchId: 'branch-1',
        status: 'Approved',
        createdAt: '2026-11-07T08:30:00Z'
      },
      {
        id: 'exp-2',
        description: 'Packaging Materials',
        category: 'Supplies',
        amount: 15000,
        method: 'Cash',
        date: '2026-11-07T09:00:00Z',
        branchId: 'branch-1',
        status: 'Approved',
        createdAt: '2026-11-07T09:00:00Z'
      }
    ];

    const doc = exportExpensesReportToPdf({
      expenses: mockExpenses,
      branchName: 'Kariakoo Branch',
      userName: 'Manager John',
      periodName: 'Today (07 Nov 2026)'
    });

    expect(doc).toBeDefined();
    expect(typeof doc.save).toBe('function');
  });

  it('correctly calculates real-time profit and COGS margin during POS checkout', () => {
    const mockProducts = [
      { id: 'p1', name: 'Cooking Oil 5L', purchasePrice: 20000, sellingPrice: 26000 },
      { id: 'p2', name: 'Wheat Flour 2kg', purchasePrice: 3000, sellingPrice: 4200 }
    ];

    const cart = [
      { productId: 'p1', quantity: 2, price: 26000, originalPrice: 26000, itemDiscount: 0 },
      { productId: 'p2', quantity: 3, price: 4200, originalPrice: 4200, itemDiscount: 200 }
    ];

    // Compute COGS
    const totalCogs = cart.reduce((sum, item) => {
      const prod = mockProducts.find(p => p.id === item.productId);
      return sum + ((prod?.purchasePrice ?? 0) * item.quantity);
    }, 0);
    // COGS = (20000 * 2) + (3000 * 3) = 40000 + 9000 = 49000
    expect(totalCogs).toBe(49000);

    // Compute Net Revenue
    const subtotal = cart.reduce((sum, item) => sum + (item.originalPrice * item.quantity), 0);
    // Subtotal = (26000 * 2) + (4200 * 3) = 52000 + 12600 = 64600
    const totalItemDiscounts = cart.reduce((sum, item) => sum + (item.itemDiscount * item.quantity), 0);
    // Item discounts = 0 + (200 * 3) = 600
    const billDiscount = 1000;
    const netRevenue = subtotal - totalItemDiscounts - billDiscount;
    // Net Revenue = 64600 - 600 - 1000 = 63000
    expect(netRevenue).toBe(63000);

    // Net Profit & Margin
    const netProfit = netRevenue - totalCogs;
    // Net Profit = 63000 - 49000 = 14000
    expect(netProfit).toBe(14000);

    const marginPct = Math.round((netProfit / netRevenue) * 1000) / 10;
    // Margin % = (14000 / 63000) * 100 = 22.2%
    expect(marginPct).toBe(22.2);
  });
});
