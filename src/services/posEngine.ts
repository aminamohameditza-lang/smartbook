import {
  Customer,
  ErpDatabase,
  InventoryTransaction,
  Order,
  OrderPaymentSplit,
  Payment,
  PaymentStatus,
  PaymentVerificationStatus,
  Product,
  SaleSource,
  User
} from '../types/erp';

export interface CheckoutPosItemInput {
  productId: string;
  quantity: number;
  price: number;
  originalPrice?: number;
  name: string;
  discountType?: 'percent' | 'fixed' | 'none';
  discountValue?: number;
  itemDiscount?: number;
  finalPrice?: number;
}

export interface CheckoutPosOptions {
  saleSource?: SaleSource;
  idempotencyKey?: string;
  cashTendered?: number;
  changeDue?: number;
  paymentsBreakdown?: OrderPaymentSplit[];
  transactionReference?: string;
  provider?: string;
  confirmMobileMoneyNow?: boolean;
  notes?: string;
  createdAt?: string;
}

export interface AtomicCheckoutResult {
  replayed: boolean;
  order: Order;
  payments: Payment[];
  transactions: InventoryTransaction[];
  nextState: ErpDatabase;
}

export interface AtomicRefundResult {
  order: Order;
  returnTransactions: InventoryTransaction[];
  nextState: ErpDatabase;
}

export interface VerifyPaymentResult {
  payment: Payment;
  order?: Order;
  nextState: ErpDatabase;
}

const generateId = () =>
  Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export function isMobileMoneyMethod(method: string | undefined | null): boolean {
  if (!method) return false;
  return /m-pesa|mpesa|tigo|mixx|airtel|halopesa|mobile/i.test(method);
}

export function getNextSequentialNumber(
  existingNumbers: (string | undefined)[],
  prefix: string,
  minPad: number = 4
): string {
  let maxNum = 0;
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rx = new RegExp(`^${escaped}(\\d+)$`, 'i');
  for (const raw of existingNumbers) {
    if (!raw) continue;
    const match = raw.trim().match(rx);
    if (match) {
      const parsed = Number(match[1]);
      if (Number.isFinite(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  }
  return `${prefix}${String(maxNum + 1).padStart(minPad, '0')}`;
}

export function canUserProcessRefund(user: User | null): boolean {
  if (!user) return false;
  const privilegedRoles = new Set([
    'Super Administrator',
    'General Manager',
    'Sales Manager',
    'Accountant',
    'Operations Manager'
  ]);
  if (privilegedRoles.has(user.role)) return true;
  const orderActions = user.actionPermissions?.orders || [];
  return orderActions.includes('approve') || orderActions.includes('manage');
}

export function executeAtomicCheckout(
  state: ErpDatabase,
  params: {
    items: CheckoutPosItemInput[];
    customerId: string | null;
    discount: number;
    paymentMethod: string;
    pointsToRedeem?: number;
    options?: CheckoutPosOptions;
    currentUser: User | null;
    activeBranchId: string;
  }
): AtomicCheckoutResult {
  const {
    items,
    customerId,
    discount,
    paymentMethod,
    pointsToRedeem = 0,
    options = {},
    currentUser,
    activeBranchId
  } = params;

  const currentBizId = currentUser?.businessId || state.settings?.businessId || 'biz-default';
  const idempotencyKey = options.idempotencyKey?.trim() || undefined;

  // 1. Idempotency check prevents duplicate orders/stock deduction on retries or double clicks
  if (idempotencyKey) {
    const existingOrder = state.orders.find(
      o =>
        o.idempotencyKey === idempotencyKey &&
        (o.businessId || 'biz-default') === currentBizId
    );
    if (existingOrder) {
      const existingPayments = state.payments.filter(p => p.orderId === existingOrder.id);
      return {
        replayed: true,
        order: existingOrder,
        payments: existingPayments,
        transactions: [],
        nextState: state
      };
    }
  }

  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Cannot complete checkout with an empty cart.');
  }

  // 2. Strict stock validation before mutating any state
  const productMap = new Map<string, Product>();
  for (const prod of state.products) {
    productMap.set(prod.id, prod);
  }

  for (const item of items) {
    const qty = Number(item.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new Error(`Invalid quantity requested for "${item.name}".`);
    }
    const prod = productMap.get(item.productId);
    if (!prod) {
      throw new Error(`Product "${item.name}" no longer exists in inventory.`);
    }
    if (prod.quantity < qty) {
      throw new Error(
        `Insufficient stock for "${prod.name}". Available: ${prod.quantity} ${prod.unit}, Requested: ${qty}.`
      );
    }
  }

  // 3. Server-style authoritative calculation
  const subtotal = items.reduce(
    (s, it) => s + (it.originalPrice ?? it.price) * it.quantity,
    0
  );
  const totalItemDiscounts = items.reduce(
    (s, it) => s + (it.itemDiscount || 0) * it.quantity,
    0
  );
  const subtotalAfterItemDiscounts = Math.max(0, subtotal - totalItemDiscounts);
  const validDiscount = Math.min(Math.max(0, discount || 0), subtotalAfterItemDiscounts);

  const targetCustomer = customerId
    ? state.customers.find(c => c.id === customerId) || null
    : null;
  const availablePoints = targetCustomer?.loyaltyPoints || 0;
  const validPointsToRedeem = customerId
    ? Math.min(Math.max(0, pointsToRedeem), availablePoints)
    : 0;
  const loyaltyDiscountValue = validPointsToRedeem * 50;
  const validLoyaltyDiscount = Math.min(
    loyaltyDiscountValue,
    Math.max(0, subtotalAfterItemDiscounts - validDiscount)
  );
  const actualPointsRedeemed = Math.round(validLoyaltyDiscount / 50);

  const afterDiscount = Math.max(
    0,
    subtotalAfterItemDiscounts - validDiscount - validLoyaltyDiscount
  );
  const isVatActive = state.settings?.vatEnabled !== false;
  const taxRate = isVatActive ? state.settings?.taxRate || 18 : 0;
  const tax = isVatActive ? Math.round(afterDiscount * (taxRate / 100)) : 0;
  const total = Math.max(0, afterDiscount + tax);

  // 4. Normalize Single or Split Payments
  const rawSplits: OrderPaymentSplit[] =
    options.paymentsBreakdown && options.paymentsBreakdown.length > 0
      ? options.paymentsBreakdown.map(sp => ({
          ...sp,
          amount: Math.max(0, Number(sp.amount) || 0)
        }))
      : [
          {
            method: paymentMethod || 'Cash',
            amount: total,
            provider: options.provider,
            reference: options.transactionReference
          }
        ];

  const nonZeroSplits = rawSplits.filter(sp => sp.amount > 0 || total === 0);
  const splitSum = nonZeroSplits.reduce((sum, sp) => sum + sp.amount, 0);
  if (Math.abs(splitSum - total) > 1) {
    throw new Error(
      `Split payment total (${splitSum.toLocaleString()} TZS) must equal order total (${total.toLocaleString()} TZS).`
    );
  }

  // Enforce Customer selection when paying via Credit
  const creditAmount = nonZeroSplits
    .filter(sp => sp.method.toLowerCase() === 'credit')
    .reduce((sum, sp) => sum + sp.amount, 0);
  if (creditAmount > 0 && !targetCustomer) {
    throw new Error('Please select or register a Customer before completing a Credit sale.');
  }

  const normalizedSplits: OrderPaymentSplit[] = nonZeroSplits.map(sp => {
    const isMob = isMobileMoneyMethod(sp.method);
    const isCredit = sp.method.toLowerCase() === 'credit';
    let verificationStatus: PaymentVerificationStatus =
      sp.verificationStatus || 'Confirmed';

    if (isMob && !sp.verificationStatus) {
      verificationStatus = options.confirmMobileMoneyNow
        ? 'Confirmed'
        : 'Pending Verification';
    } else if (isCredit) {
      verificationStatus = 'Pending Verification';
    }

    return {
      ...sp,
      provider: sp.provider || (isMob ? sp.method : undefined),
      verificationStatus
    };
  });

  if (
    paymentMethod === 'Cash' &&
    options.cashTendered !== undefined &&
    options.cashTendered < total
  ) {
    throw new Error(
      `Cash tendered (${options.cashTendered.toLocaleString()}) is less than total (${total.toLocaleString()}).`
    );
  }

  const hasPendingVerification = normalizedSplits.some(
    sp => sp.verificationStatus === 'Pending Verification' && !sp.method.toLowerCase().includes('credit')
  );
  const hasPaidSplit = normalizedSplits.some(
    sp => sp.verificationStatus === 'Confirmed' || sp.verificationStatus === 'Reconciled'
  );
  const hasCredit = creditAmount > 0;

  let orderPaymentStatus: PaymentStatus = 'Paid';
  if (hasCredit && !hasPaidSplit && !hasPendingVerification) {
    orderPaymentStatus = 'Pending';
  } else if (hasPendingVerification && !hasPaidSplit) {
    orderPaymentStatus = 'Pending Verification';
  } else if ((hasPendingVerification || hasCredit) && hasPaidSplit) {
    orderPaymentStatus = 'Partial';
  }

  const summaryMethod =
    normalizedSplits.length > 1
      ? `Split (${normalizedSplits.map(s => s.method).join(' + ')})`
      : normalizedSplits[0]?.method || paymentMethod;

  const orderNum = getNextSequentialNumber(
    state.orders.map(o => o.number),
    'ORD-',
    4
  );
  const basePaySeq = Number(
    getNextSequentialNumber(
      state.payments.map(p => p.reference),
      'PAY-',
      4
    ).replace('PAY-', '')
  );

  const createdAt = options.createdAt || new Date().toISOString();
  const saleSource: SaleSource = options.saleSource || 'POS';
  const efdNum = 'EFD-TZ-' + String(Math.floor(10000 + Math.random() * 90000));
  const efdZ =
    'Z-' +
    createdAt.slice(0, 10).replace(/-/g, '') +
    '-' +
    orderNum.replace('ORD-', '');
  const currentBranch =
    activeBranchId !== 'all'
      ? activeBranchId
      : currentUser?.branchId || state.branches[0]?.id || 'br-main-hq';

  const cashTotal = normalizedSplits
    .filter(sp => sp.method.toLowerCase() === 'cash')
    .reduce((s, sp) => s + sp.amount, 0);
  const computedChange =
    options.changeDue !== undefined
      ? Math.max(0, options.changeDue)
      : options.cashTendered !== undefined && cashTotal > 0
      ? Math.max(0, options.cashTendered - cashTotal)
      : undefined;

  const orderId = generateId();
  const pointsEarned = customerId ? Math.floor(total / 1000) : 0;

  const newOrder: Order = {
    id: orderId,
    businessId: currentBizId,
    number: orderNum,
    branchId: currentBranch,
    customerId: customerId || null,
    status: 'Completed',
    saleSource,
    idempotencyKey,
    items: items.map(i => ({
      productId: i.productId,
      name: i.name,
      price: i.price,
      quantity: i.quantity,
      originalPrice: i.originalPrice ?? i.price,
      discountType: i.discountType || 'none',
      discountValue: i.discountValue || 0,
      itemDiscount: i.itemDiscount || 0,
      finalPrice: i.price
    })),
    subtotal,
    discount: validDiscount + totalItemDiscounts,
    loyaltyDiscount: validLoyaltyDiscount,
    loyaltyPointsEarned: pointsEarned,
    loyaltyPointsRedeemed: actualPointsRedeemed,
    tax,
    total,
    paymentMethod: summaryMethod,
    paymentStatus: orderPaymentStatus,
    cashTendered: options.cashTendered,
    changeDue: computedChange,
    paymentsBreakdown: normalizedSplits,
    efdReceiptNumber: efdNum,
    efdZNumber: efdZ,
    createdAt,
    cashierId: currentUser?.id,
    cashierName: currentUser?.name || 'Cashier',
    notes:
      options.notes ||
      `${saleSource} checkout via ${summaryMethod}${
        totalItemDiscounts > 0 ? ' (Item discounts applied)' : ''
      }${validDiscount > 0 ? ` (Order disc: ${validDiscount} TZS)` : ''}${
        actualPointsRedeemed > 0
          ? ` (Redeemed ${actualPointsRedeemed} loyalty pts)`
          : ''
      }`
  };

  const newPayments: Payment[] = normalizedSplits.map((sp, idx) => {
    const payRef = `PAY-${String(basePaySeq + idx).padStart(4, '0')}`;
    const isPending =
      sp.verificationStatus === 'Pending Verification' ||
      sp.method.toLowerCase() === 'credit';
    return {
      id: generateId(),
      businessId: currentBizId,
      reference: payRef,
      branchId: currentBranch,
      amount: sp.amount,
      method: sp.method,
      provider: sp.provider,
      transactionReference: sp.reference,
      customerId: customerId || null,
      orderId,
      status: isPending ? 'Pending' : 'Paid',
      verificationStatus: sp.verificationStatus,
      verifiedBy:
        sp.verificationStatus === 'Confirmed'
          ? currentUser?.name || 'Cashier'
          : undefined,
      verifiedAt:
        sp.verificationStatus === 'Confirmed' ? createdAt : undefined,
      cashierName: currentUser?.name || 'Cashier',
      splitGroupId: normalizedSplits.length > 1 ? orderId : undefined,
      date: createdAt,
      notes: `${saleSource} payment for ${orderNum}${
        sp.reference ? ` (Ref: ${sp.reference})` : ''
      }`
    };
  });

  // 5. Deduct product stock and generate inventory_movements
  const qtyDeductions = new Map<string, number>();
  for (const item of items) {
    qtyDeductions.set(
      item.productId,
      (qtyDeductions.get(item.productId) || 0) + item.quantity
    );
  }

  const newTransactions: InventoryTransaction[] = [];
  const updatedProducts = state.products.map(p => {
    const ded = qtyDeductions.get(p.id);
    if (!ded) return p;
    const prevQ = p.quantity;
    const nextQ = Math.max(0, prevQ - ded);
    newTransactions.push({
      id: generateId(),
      businessId: currentBizId,
      productId: p.id,
      branchId: currentBranch,
      type: 'SALE_OUT',
      previousQty: prevQ,
      newQty: nextQ,
      user: currentUser?.name || 'Cashier',
      date: createdAt,
      notes: `${saleSource} Sale ${orderNum}`
    });
    return { ...p, quantity: nextQ };
  });

  const updatedCustomers: Customer[] = state.customers.map(c => {
    if (customerId && c.id === customerId) {
      const currentPoints = c.loyaltyPoints || 0;
      const nextPoints = Math.max(
        0,
        currentPoints - actualPointsRedeemed + pointsEarned
      );
      return {
        ...c,
        loyaltyPoints: nextPoints,
        totalSpent: (c.totalSpent || 0) + total,
        lastPurchaseAt: createdAt,
        creditBalance: (c.creditBalance || 0) + creditAmount
      };
    }
    return c;
  });

  const nextState: ErpDatabase = {
    ...state,
    products: updatedProducts,
    customers: updatedCustomers,
    orders: [newOrder, ...state.orders],
    payments: [...newPayments, ...state.payments],
    inventoryTransactions: [...newTransactions, ...state.inventoryTransactions]
  };

  return {
    replayed: false,
    order: newOrder,
    payments: newPayments,
    transactions: newTransactions,
    nextState
  };
}

export function executeAtomicRefund(
  state: ErpDatabase,
  orderId: string,
  reason: string,
  user: User | null
): AtomicRefundResult {
  if (!canUserProcessRefund(user)) {
    throw new Error(
      'Permission denied: Only managers, accountants, or administrators can issue refunds or void completed orders.'
    );
  }

  const target = state.orders.find(o => o.id === orderId);
  if (!target) {
    throw new Error('Order not found.');
  }
  if (target.status === 'Refunded' || target.status === 'Cancelled') {
    throw new Error(`Order ${target.number} has already been marked as ${target.status}.`);
  }

  const qtyRestores = new Map<string, number>();
  for (const item of target.items || []) {
    if (item.productId && item.quantity > 0) {
      qtyRestores.set(
        item.productId,
        (qtyRestores.get(item.productId) || 0) + item.quantity
      );
    }
  }

  const nowIso = new Date().toISOString();
  const actorName = user?.name || 'Authorized Manager';
  const returnTransactions: InventoryTransaction[] = [];

  const updatedProducts = state.products.map(p => {
    const restoreQty = qtyRestores.get(p.id);
    if (!restoreQty) return p;
    const prevQ = p.quantity;
    const nextQ = prevQ + restoreQty;
    returnTransactions.push({
      id: generateId(),
      businessId: target.businessId || user?.businessId || 'biz-default',
      productId: p.id,
      branchId: target.branchId,
      type: 'RETURN_IN',
      previousQty: prevQ,
      newQty: nextQ,
      user: actorName,
      date: nowIso,
      notes: `Refund return for ${target.number}: ${reason || 'Order refunded'}`
    });
    return { ...p, quantity: nextQ };
  });

  const refundedOrder: Order = {
    ...target,
    status: 'Refunded',
    paymentStatus: 'Refunded',
    refundedAt: nowIso,
    refundReason: reason || 'Refunded by authorized staff',
    refundedBy: actorName
  };

  const updatedOrders = state.orders.map(o =>
    o.id === orderId ? refundedOrder : o
  );
  const updatedPayments = state.payments.map(p =>
    p.orderId === orderId ? { ...p, status: 'Refunded' as const } : p
  );

  // Reverse customer credit balance & spent metrics safely
  const creditRefunded = (target.paymentsBreakdown || [])
    .filter(sp => sp.method.toLowerCase() === 'credit')
    .reduce((sum, sp) => sum + sp.amount, 0);

  const updatedCustomers = state.customers.map(c => {
    if (target.customerId && c.id === target.customerId) {
      return {
        ...c,
        totalSpent: Math.max(0, (c.totalSpent || 0) - target.total),
        creditBalance: Math.max(0, (c.creditBalance || 0) - creditRefunded),
        loyaltyPoints: Math.max(
          0,
          (c.loyaltyPoints || 0) - (target.loyaltyPointsEarned || 0)
        )
      };
    }
    return c;
  });

  const nextState: ErpDatabase = {
    ...state,
    products: updatedProducts,
    orders: updatedOrders,
    payments: updatedPayments,
    customers: updatedCustomers,
    inventoryTransactions: [
      ...returnTransactions,
      ...state.inventoryTransactions
    ]
  };

  return {
    order: refundedOrder,
    returnTransactions,
    nextState
  };
}

export function executeVerifyMobileMoneyPayment(
  state: ErpDatabase,
  params: {
    paymentId: string;
    status: 'Confirmed' | 'Reconciled' | 'Failed';
    reference?: string;
    notes?: string;
    verifierName: string;
  }
): VerifyPaymentResult {
  const { paymentId, status, reference, notes, verifierName } = params;
  const targetPayment = state.payments.find(p => p.id === paymentId);
  if (!targetPayment) {
    throw new Error('Payment record not found.');
  }

  const nowIso = new Date().toISOString();
  const updatedPayment: Payment = {
    ...targetPayment,
    status: status === 'Failed' ? 'Failed' : 'Paid',
    verificationStatus: status,
    transactionReference: reference?.trim() || targetPayment.transactionReference,
    verifiedBy: verifierName,
    verifiedAt: nowIso,
    notes: notes?.trim()
      ? `${targetPayment.notes ? `${targetPayment.notes} | ` : ''}${notes.trim()}`
      : targetPayment.notes
  };

  const updatedPayments = state.payments.map(p =>
    p.id === paymentId ? updatedPayment : p
  );

  let updatedOrder: Order | undefined;
  const updatedOrders = state.orders.map(o => {
    if (targetPayment.orderId && o.id === targetPayment.orderId) {
      const orderPayments = updatedPayments.filter(p => p.orderId === o.id);
      const anyPendingMob = orderPayments.some(
        p => p.verificationStatus === 'Pending Verification' && !p.method.toLowerCase().includes('credit')
      );
      const anyPaid = orderPayments.some(p => p.status === 'Paid');
      const anyCredit = orderPayments.some(p => p.method.toLowerCase().includes('credit'));
      const nextPayStatus: PaymentStatus =
        status === 'Failed'
          ? anyPaid
            ? 'Partial'
            : 'Pending'
          : anyPendingMob
          ? anyPaid
            ? 'Partial'
            : 'Pending Verification'
          : anyCredit
          ? anyPaid
            ? 'Partial'
            : 'Pending'
          : 'Paid';

      const nextBreakdown = (o.paymentsBreakdown || []).map(sp => {
        if (
          sp.method === targetPayment.method &&
          Math.abs(sp.amount - targetPayment.amount) < 1
        ) {
          return {
            ...sp,
            reference: updatedPayment.transactionReference || sp.reference,
            verificationStatus: status
          };
        }
        return sp;
      });

      updatedOrder = {
        ...o,
        paymentStatus: nextPayStatus,
        paymentsBreakdown: nextBreakdown.length > 0 ? nextBreakdown : o.paymentsBreakdown
      };
      return updatedOrder;
    }
    return o;
  });

  const nextState: ErpDatabase = {
    ...state,
    payments: updatedPayments,
    orders: updatedOrders
  };

  return {
    payment: updatedPayment,
    order: updatedOrder,
    nextState
  };
}
