import { describe, it, expect } from 'vitest';
import { aggregateConsolidatedBranchReport } from '../services/firestoreReportingService';
import { Branch, Expense, Order, Product } from '../types/erp';

const mockBranches: Branch[] = [
  {
    id: 'br-hq-01',
    businessId: 'biz-test-1',
    name: 'Dar es Salaam HQ',
    code: 'BR-HQ-01',
    city: 'Dar es Salaam',
    address: 'Kariakoo',
    phone: '+255700000001',
    isHeadquarters: true,
    status: 'Active'
  },
  {
    id: 'br-arusha-02',
    businessId: 'biz-test-1',
    name: 'Arusha Outlet',
    code: 'BR-02',
    city: 'Arusha',
    address: 'Clock Tower',
    phone: '+255700000002',
    isHeadquarters: false,
    status: 'Active'
  }
];

const mockProducts: Product[] = [
  {
    id: 'p1',
    businessId: 'biz-test-1',
    branchId: 'br-hq-01',
    code: 'PRD-0001',
    name: 'Rice 5kg',
    sku: 'RIC-5',
    categoryId: 'cat-1',
    purchasePrice: 10000,
    sellingPrice: 15000,
    quantity: 10,
    minStock: 2,
    supplierId: 'sup-1',
    unit: 'bag',
    status: 'Active',
    createdAt: '2026-06-01T08:00:00.000Z'
  },
  {
    id: 'p2',
    businessId: 'biz-test-1',
    branchId: 'br-arusha-02',
    code: 'PRD-0002',
    name: 'Cooking Oil 5L',
    sku: 'OIL-5',
    categoryId: 'cat-1',
    purchasePrice: 20000,
    sellingPrice: 25000,
    quantity: 5,
    minStock: 2,
    supplierId: 'sup-1',
    unit: 'jerrycan',
    status: 'Active',
    createdAt: '2026-06-01T08:00:00.000Z'
  }
];

const mockOrders: Order[] = [
  {
    id: 'ord-1',
    businessId: 'biz-test-1',
    branchId: 'br-hq-01',
    number: 'ORD-001',
    customerId: null,
    status: 'Completed',
    items: [{ productId: 'p1', name: 'Rice 5kg', price: 15000, quantity: 2 }],
    subtotal: 30000,
    tax: 0,
    discount: 0,
    total: 30000,
    paymentMethod: 'Cash',
    paymentStatus: 'Paid',
    createdAt: '2026-06-15T10:00:00.000Z'
  },
  {
    id: 'ord-2',
    businessId: 'biz-test-1',
    branchId: 'br-arusha-02',
    number: 'ORD-002',
    customerId: null,
    status: 'Completed',
    items: [{ productId: 'p2', name: 'Cooking Oil 5L', price: 25000, quantity: 4 }],
    subtotal: 100000,
    tax: 0,
    discount: 0,
    total: 100000,
    paymentMethod: 'M-Pesa',
    paymentStatus: 'Paid',
    createdAt: '2026-06-15T11:00:00.000Z'
  }
];

const mockExpenses: Expense[] = [
  {
    id: 'exp-1',
    businessId: 'biz-test-1',
    branchId: 'br-hq-01',
    category: 'Utilities',
    amount: 5000,
    method: 'Cash',
    description: 'Electricity',
    date: '2026-06-15T12:00:00.000Z',
    status: 'Approved',
    createdAt: '2026-06-15T12:00:00.000Z'
  },
  {
    id: 'exp-2',
    businessId: 'biz-test-1',
    branchId: 'br-arusha-02',
    category: 'Logistics',
    amount: 12000,
    method: 'M-Pesa',
    description: 'Delivery',
    date: '2026-06-15T12:00:00.000Z',
    status: 'Approved',
    createdAt: '2026-06-15T12:00:00.000Z'
  }
];

describe('Consolidated Firestore Branch Reporting', () => {
  const periodStart = new Date('2026-06-01T00:00:00.000Z');
  const periodEnd = new Date('2026-06-30T23:59:59.999Z');

  it('aggregates metrics across all branch IDs when branchFilter is "all"', () => {
    const result = aggregateConsolidatedBranchReport({
      branches: mockBranches,
      orders: mockOrders,
      expenses: mockExpenses,
      products: mockProducts,
      branchFilter: 'all',
      periodStart,
      periodEnd
    });

    expect(result.rows).toHaveLength(2);
    expect(result.totals.branchCount).toBe(2);
    expect(result.totals.ordersCount).toBe(2);
    expect(result.totals.sales).toBe(130000);
    expect(result.totals.cogs).toBe(100000);
    expect(result.totals.grossProfit).toBe(30000);
    expect(result.totals.expenses).toBe(17000);
    expect(result.totals.netProfit).toBe(13000);
    expect(result.totals.stockValuation).toBe(200000);
  });

  it('filters metrics accurately to a single branchId when selected', () => {
    const result = aggregateConsolidatedBranchReport({
      branches: mockBranches,
      orders: mockOrders,
      expenses: mockExpenses,
      products: mockProducts,
      branchFilter: 'br-hq-01',
      periodStart,
      periodEnd
    });

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].branchId).toBe('br-hq-01');
    expect(result.totals.sales).toBe(30000);
    expect(result.totals.cogs).toBe(20000);
    expect(result.totals.expenses).toBe(5000);
    expect(result.totals.netProfit).toBe(5000);
    expect(result.totals.stockValuation).toBe(100000);
  });
});
