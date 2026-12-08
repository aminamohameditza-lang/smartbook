import { describe, it, expect } from 'vitest';
import {
  executeAtomicCheckout,
  executeAtomicRefund,
  executeVerifyMobileMoneyPayment,
  canUserProcessRefund
} from './posEngine';
import { ErpDatabase, User } from '../types/erp';

function createFixtureDb(): ErpDatabase {
  return {
    branches: [
      {
        id: 'br-hq',
        businessId: 'biz-1',
        name: 'Dar HQ',
        code: 'HQ',
        city: 'Dar es Salaam',
        address: 'Kariakoo',
        phone: '+255700000001',
        managerName: 'Amina Hassan',
        isHeadquarters: true,
        status: 'Active'
      }
    ],
    users: [],
    customers: [
      {
        id: 'cus-1',
        businessId: 'biz-1',
        number: 'CUS-0001',
        name: 'Juma Mwamba',
        phone: '+255712345678',
        status: 'Active',
        loyaltyPoints: 20,
        creditBalance: 0,
        totalSpent: 10000,
        createdAt: '2026-11-01T08:00:00.000Z'
      }
    ],
    suppliers: [],
    categories: [{ id: 'cat-1', name: 'Groceries' }],
    products: [
      {
        id: 'prd-1',
        businessId: 'biz-1',
        code: 'PRD-0001',
        name: 'Cooking Oil 5L',
        sku: 'OIL-5L',
        barcode: '2001000000017',
        categoryId: 'cat-1',
        branchId: 'br-hq',
        purchasePrice: 18000,
        sellingPrice: 25000,
        quantity: 10,
        minStock: 2,
        supplierId: 'sup-1',
        unit: 'btl',
        status: 'Active',
        createdAt: '2026-11-01T08:00:00.000Z'
      },
      {
        id: 'prd-2',
        businessId: 'biz-1',
        code: 'PRD-0002',
        name: 'Maize Flour 10kg',
        sku: 'FLR-10',
        barcode: '2001000000024',
        categoryId: 'cat-1',
        branchId: 'br-hq',
        purchasePrice: 9000,
        sellingPrice: 12000,
        quantity: 5,
        minStock: 1,
        supplierId: 'sup-1',
        unit: 'bag',
        status: 'Active',
        createdAt: '2026-11-01T08:00:00.000Z'
      }
    ],
    inventoryTransactions: [],
    orders: [],
    payments: [],
    expenses: [],
    notifications: [],
    auditLogs: [],
    settings: {
      businessId: 'biz-1',
      businessName: 'MileMarket Retail',
      businessEmail: 'sales@milemarket.co.tz',
      businessPhone: '+255700000001',
      businessAddress: 'Kariakoo, Dar es Salaam',
      city: 'Dar es Salaam',
      country: 'Tanzania',
      traTin: '100-200-300',
      traVrn: 'VRN-100',
      efdSerial: 'EFD-01',
      currency: 'TZS',
      currencySymbol: 'TZS',
      taxRate: 18,
      taxLabel: 'VAT',
      vatEnabled: false,
      timezone: 'Africa/Dar_es_Salaam',
      dateFormat: 'YYYY-MM-DD'
    }
  };
}

const cashierUser: User = {
  id: 'usr-cashier',
  businessId: 'biz-1',
  email: 'cashier@milemarket.co.tz',
  name: 'Neema Cashier',
  role: 'Cashier / Sales Staff',
  active: true,
  branchId: 'br-hq',
  permissions: ['sales', 'orders'],
  createdAt: '2026-11-01T08:00:00.000Z'
};

const managerUser: User = {
  id: 'usr-mgr',
  businessId: 'biz-1',
  email: 'manager@milemarket.co.tz',
  name: 'Amina Manager',
  role: 'Sales Manager',
  active: true,
  branchId: 'br-hq',
  permissions: ['sales', 'orders', 'reports'],
  createdAt: '2026-11-01T08:00:00.000Z'
};

describe('posEngine - Smart POS atomic checkout, payments, idempotency & refunds', () => {
  it('blocks checkout cleanly when stock is insufficient without mutating state', () => {
    const db = createFixtureDb();
    expect(() =>
      executeAtomicCheckout(db, {
        items: [{ productId: 'prd-2', name: 'Maize Flour 10kg', price: 12000, quantity: 99 }],
        customerId: null,
        discount: 0,
        paymentMethod: 'Cash',
        currentUser: cashierUser,
        activeBranchId: 'br-hq'
      })
    ).toThrow(/Insufficient stock/);

    expect(db.orders).toHaveLength(0);
    expect(db.products[1].quantity).toBe(5);
  });

  it('completes Cash POS checkout with change due, stock deduction, SALE_OUT movement, and customer sync', () => {
    const db = createFixtureDb();
    const res = executeAtomicCheckout(db, {
      items: [{ productId: 'prd-1', name: 'Cooking Oil 5L', price: 25000, quantity: 2 }],
      customerId: 'cus-1',
      discount: 0,
      paymentMethod: 'Cash',
      options: {
        saleSource: 'POS',
        cashTendered: 60000
      },
      currentUser: cashierUser,
      activeBranchId: 'br-hq'
    });

    expect(res.replayed).toBe(false);
    expect(res.order.total).toBe(50000);
    expect(res.order.cashTendered).toBe(60000);
    expect(res.order.changeDue).toBe(10000);
    expect(res.order.paymentStatus).toBe('Paid');
    expect(res.order.saleSource).toBe('POS');
    expect(res.order.cashierName).toBe('Neema Cashier');

    const updatedProd = res.nextState.products.find(p => p.id === 'prd-1')!;
    expect(updatedProd.quantity).toBe(8);
    expect(res.transactions).toHaveLength(1);
    expect(res.transactions[0].type).toBe('SALE_OUT');
    expect(res.transactions[0].previousQty).toBe(10);
    expect(res.transactions[0].newQty).toBe(8);

    const updatedCus = res.nextState.customers.find(c => c.id === 'cus-1')!;
    expect(updatedCus.totalSpent).toBe(60000);
    expect(updatedCus.loyaltyPoints).toBe(20 + 50);
  });

  it('validates split payment sums and creates linked split payment records', () => {
    const db = createFixtureDb();

    expect(() =>
      executeAtomicCheckout(db, {
        items: [{ productId: 'prd-1', name: 'Cooking Oil 5L', price: 25000, quantity: 2 }],
        customerId: null,
        discount: 0,
        paymentMethod: 'Split',
        options: {
          paymentsBreakdown: [
            { method: 'Cash', amount: 20000 },
            { method: 'M-Pesa', amount: 15000, reference: 'MP-111' }
          ]
        },
        currentUser: cashierUser,
        activeBranchId: 'br-hq'
      })
    ).toThrow(/Split payment total/);

    const ok = executeAtomicCheckout(db, {
      items: [{ productId: 'prd-1', name: 'Cooking Oil 5L', price: 25000, quantity: 2 }],
      customerId: null,
      discount: 0,
      paymentMethod: 'Split',
      options: {
        paymentsBreakdown: [
          { method: 'Cash', amount: 30000 },
          { method: 'M-Pesa', amount: 20000, reference: 'MP-9988' }
        ],
        confirmMobileMoneyNow: false
      },
      currentUser: cashierUser,
      activeBranchId: 'br-hq'
    });

    expect(ok.order.paymentMethod).toBe('Split (Cash + M-Pesa)');
    expect(ok.order.paymentStatus).toBe('Partial');
    expect(ok.payments).toHaveLength(2);
    expect(ok.payments[0].splitGroupId).toBe(ok.order.id);
    expect(ok.payments[1].splitGroupId).toBe(ok.order.id);
    expect(ok.payments[0].status).toBe('Paid');
    expect(ok.payments[1].verificationStatus).toBe('Pending Verification');
    expect(ok.payments[1].status).toBe('Pending');
  });

  it('creates Pending Verification for unconfirmed Mobile Money and updates Order on verification', () => {
    const db = createFixtureDb();
    const res = executeAtomicCheckout(db, {
      items: [{ productId: 'prd-2', name: 'Maize Flour 10kg', price: 12000, quantity: 1 }],
      customerId: null,
      discount: 0,
      paymentMethod: 'M-Pesa',
      options: {
        transactionReference: 'RL89001122',
        confirmMobileMoneyNow: false
      },
      currentUser: cashierUser,
      activeBranchId: 'br-hq'
    });

    expect(res.order.paymentStatus).toBe('Pending Verification');
    expect(res.payments[0].status).toBe('Pending');
    expect(res.payments[0].verificationStatus).toBe('Pending Verification');

    const verified = executeVerifyMobileMoneyPayment(res.nextState, {
      paymentId: res.payments[0].id,
      status: 'Confirmed',
      reference: 'RL89001122',
      verifierName: 'Amina Manager'
    });

    expect(verified.payment.status).toBe('Paid');
    expect(verified.payment.verificationStatus).toBe('Confirmed');
    expect(verified.order?.paymentStatus).toBe('Paid');
  });

  it('prevents duplicate order creation and double stock deduction via idempotencyKey', () => {
    const db = createFixtureDb();
    const first = executeAtomicCheckout(db, {
      items: [{ productId: 'prd-1', name: 'Cooking Oil 5L', price: 25000, quantity: 1 }],
      customerId: null,
      discount: 0,
      paymentMethod: 'Cash',
      options: { idempotencyKey: 'idem-pos-001' },
      currentUser: cashierUser,
      activeBranchId: 'br-hq'
    });

    const retry = executeAtomicCheckout(first.nextState, {
      items: [{ productId: 'prd-1', name: 'Cooking Oil 5L', price: 25000, quantity: 1 }],
      customerId: null,
      discount: 0,
      paymentMethod: 'Cash',
      options: { idempotencyKey: 'idem-pos-001' },
      currentUser: cashierUser,
      activeBranchId: 'br-hq'
    });

    expect(retry.replayed).toBe(true);
    expect(retry.order.id).toBe(first.order.id);
    expect(retry.nextState.orders).toHaveLength(1);
    expect(retry.nextState.products.find(p => p.id === 'prd-1')?.quantity).toBe(9);
  });

  it('requires customer for Credit sale and updates customer creditBalance', () => {
    const db = createFixtureDb();
    expect(() =>
      executeAtomicCheckout(db, {
        items: [{ productId: 'prd-2', name: 'Maize Flour 10kg', price: 12000, quantity: 1 }],
        customerId: null,
        discount: 0,
        paymentMethod: 'Credit',
        currentUser: cashierUser,
        activeBranchId: 'br-hq'
      })
    ).toThrow(/Customer/);

    const creditSale = executeAtomicCheckout(db, {
      items: [{ productId: 'prd-2', name: 'Maize Flour 10kg', price: 12000, quantity: 2 }],
      customerId: 'cus-1',
      discount: 0,
      paymentMethod: 'Credit',
      options: { saleSource: 'Manual Sale' },
      currentUser: managerUser,
      activeBranchId: 'br-hq'
    });

    expect(creditSale.order.paymentStatus).toBe('Pending');
    expect(creditSale.order.saleSource).toBe('Manual Sale');
    expect(creditSale.nextState.customers.find(c => c.id === 'cus-1')?.creditBalance).toBe(24000);
  });

  it('enforces RBAC on refunds and restores stock + logs RETURN_IN for authorized manager', () => {
    const db = createFixtureDb();
    const sale = executeAtomicCheckout(db, {
      items: [{ productId: 'prd-1', name: 'Cooking Oil 5L', price: 25000, quantity: 3 }],
      customerId: 'cus-1',
      discount: 0,
      paymentMethod: 'Cash',
      currentUser: cashierUser,
      activeBranchId: 'br-hq'
    });

    expect(canUserProcessRefund(cashierUser)).toBe(false);
    expect(canUserProcessRefund(managerUser)).toBe(true);

    expect(() =>
      executeAtomicRefund(sale.nextState, sale.order.id, 'Customer return', cashierUser)
    ).toThrow(/Permission denied/);

    const refund = executeAtomicRefund(
      sale.nextState,
      sale.order.id,
      'Damaged seal',
      managerUser
    );

    expect(refund.order.status).toBe('Refunded');
    expect(refund.order.paymentStatus).toBe('Refunded');
    expect(refund.nextState.products.find(p => p.id === 'prd-1')?.quantity).toBe(10);
    expect(refund.returnTransactions).toHaveLength(1);
    expect(refund.returnTransactions[0].type).toBe('RETURN_IN');
    expect(refund.nextState.payments.every(p => p.status === 'Refunded')).toBe(true);
    expect(refund.nextState.customers.find(c => c.id === 'cus-1')?.totalSpent).toBe(10000);
  });
});
