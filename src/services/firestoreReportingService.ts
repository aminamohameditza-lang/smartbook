import {
  getFirebaseAuth,
  getFirebaseDb,
  doc,
  getDoc,
  collection,
  query,
  where,
  writeBatch,
  onSnapshot,
  getDocs,
  OperationType,
  handleFirestoreError
} from '../firebase';
import {
  Branch,
  ErpDatabase,
  Expense,
  InventoryTransaction,
  Order,
  Product
} from '../types/erp';
import { isDateWithinBounds } from '../utils/reportTimezone';

export interface FirestoreBranchSnapshot {
  businessId: string;
  branchFilter: string;
  branches: Branch[];
  orders: Order[];
  expenses: Expense[];
  products: Product[];
  inventoryTransactions: InventoryTransaction[];
  isFirestoreLive: boolean;
  lastSyncedAt: string | null;
  queriedBranchIds: string[];
  error: string | null;
}

export interface ConsolidatedBranchRow {
  branchId: string;
  branchName: string;
  branchCode: string;
  city: string;
  managerName: string;
  isHeadquarters: boolean;
  status: 'Active' | 'Inactive';
  ordersCount: number;
  refundedCount: number;
  unitsSold: number;
  sales: number;
  cogs: number;
  grossProfit: number;
  grossMarginPct: number;
  expenses: number;
  netProfit: number;
  netMarginPct: number;
  atv: number;
  stockValuation: number;
  stockUnits: number;
  lowStockCount: number;
  revenueSharePct: number;
}

export interface ConsolidatedReportAggregation {
  branchFilter: string;
  activeBranchIds: string[];
  rows: ConsolidatedBranchRow[];
  totals: {
    branchCount: number;
    ordersCount: number;
    refundedCount: number;
    unitsSold: number;
    sales: number;
    cogs: number;
    grossProfit: number;
    grossMarginPct: number;
    expenses: number;
    netProfit: number;
    netMarginPct: number;
    atv: number;
    stockValuation: number;
    stockUnits: number;
  };
}

export function isValidFirestoreId(id?: string | null): id is string {
  return Boolean(
    id &&
      typeof id === 'string' &&
      id.length > 0 &&
      id.length <= 128 &&
      /^[a-zA-Z0-9_-]+$/.test(id)
  );
}

/**
 * Recursively strip undefined values so Firestore writes never fail on optional TS properties.
 */
export function sanitizeForFirestore<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value
      .filter(item => item !== undefined)
      .map(item => sanitizeForFirestore(item)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value as Record<string, any>)) {
      if (v !== undefined) {
        out[k] = sanitizeForFirestore(v);
      }
    }
    return out as T;
  }
  return value;
}

function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of items) {
    if (item && item.id) {
      map.set(item.id, item);
    }
  }
  return Array.from(map.values());
}

/**
 * Syncs branch-scoped collections under businesses/{businessId}/...
 * ensuring every branch, order, expense, product, and inventory transaction
 * carries an explicit branchId for Firestore filtered and consolidated queries.
 */
export async function syncBusinessBranchCollectionsToFirestore(
  dbState: ErpDatabase,
  businessId: string
): Promise<boolean> {
  if (!getFirebaseAuth().currentUser) return false;
  const cleanBizId = (businessId || '').trim();
  if (!isValidFirestoreId(cleanBizId)) return false;

  const branches = (dbState.branches || []).filter(b => b && isValidFirestoreId(b.id));
  const fallbackBranchId = branches.find(b => b.isHeadquarters)?.id || branches[0]?.id || 'br-hq-primary';
  const nowIso = new Date().toISOString();

  type BatchOp = { path: string[]; data: Record<string, any> };
  const ops: BatchOp[] = [];

  for (const branch of branches) {
    ops.push({
      path: ['businesses', cleanBizId, 'branches', branch.id],
      data: sanitizeForFirestore({
        ...branch,
        businessId: branch.businessId || cleanBizId,
        updatedAt: nowIso
      })
    });
  }

  for (const order of dbState.orders || []) {
    if (!order || !isValidFirestoreId(order.id)) continue;
    ops.push({
      path: ['businesses', cleanBizId, 'orders', order.id],
      data: sanitizeForFirestore({
        ...order,
        businessId: order.businessId || cleanBizId,
        branchId: order.branchId || fallbackBranchId,
        updatedAt: nowIso
      })
    });
  }

  for (const expense of dbState.expenses || []) {
    if (!expense || !isValidFirestoreId(expense.id)) continue;
    ops.push({
      path: ['businesses', cleanBizId, 'expenses', expense.id],
      data: sanitizeForFirestore({
        ...expense,
        businessId: expense.businessId || cleanBizId,
        branchId: expense.branchId || fallbackBranchId,
        updatedAt: nowIso
      })
    });
  }

  for (const product of dbState.products || []) {
    if (!product || !isValidFirestoreId(product.id)) continue;
    ops.push({
      path: ['businesses', cleanBizId, 'products', product.id],
      data: sanitizeForFirestore({
        ...product,
        businessId: product.businessId || cleanBizId,
        branchId: product.branchId || fallbackBranchId,
        updatedAt: nowIso
      })
    });
  }

  for (const tx of dbState.inventoryTransactions || []) {
    if (!tx || !isValidFirestoreId(tx.id)) continue;
    ops.push({
      path: ['businesses', cleanBizId, 'inventoryTransactions', tx.id],
      data: sanitizeForFirestore({
        ...tx,
        businessId: tx.businessId || cleanBizId,
        branchId: tx.branchId || fallbackBranchId,
        updatedAt: nowIso
      })
    });
  }

  if (ops.length === 0) return true;

  const fsDb = getFirebaseDb();
  const CHUNK_SIZE = 400;
  try {
    for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
      const chunk = ops.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(fsDb);
      for (const op of chunk) {
        const ref = doc(fsDb, op.path[0], ...op.path.slice(1));
        batch.set(ref, op.data, { merge: true });
      }
      await batch.commit();
    }
    return true;
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.WRITE, `businesses/${cleanBizId}`);
    } catch {
      // Structured Firestore error already logged via handleFirestoreError
    }
    return false;
  }
}

/**
 * Queries Firestore for branch-scoped reporting records.
 * When branchFilter === 'all', aggregates across all branches under businesses/{businessId}.
 * When branchFilter is a specific branchId, filters Firestore queries using where('branchId', '==', branchFilter).
 */
export async function fetchFirestoreBranchReportData(
  businessId: string,
  branchFilter: string = 'all'
): Promise<FirestoreBranchSnapshot> {
  const cleanBizId = (businessId || '').trim();
  const emptySnapshot: FirestoreBranchSnapshot = {
    businessId: cleanBizId,
    branchFilter,
    branches: [],
    orders: [],
    expenses: [],
    products: [],
    inventoryTransactions: [],
    isFirestoreLive: false,
    lastSyncedAt: null,
    queriedBranchIds: [],
    error: null
  };

  if (!getFirebaseAuth().currentUser || !isValidFirestoreId(cleanBizId)) {
    return emptySnapshot;
  }

  const isSingleBranch = Boolean(branchFilter && branchFilter !== 'all');

  try {
    const fsDb = getFirebaseDb();
    const branchesRef = collection(fsDb, 'businesses', cleanBizId, 'branches');
    const ordersCol = collection(fsDb, 'businesses', cleanBizId, 'orders');
    const expensesCol = collection(fsDb, 'businesses', cleanBizId, 'expenses');
    const productsCol = collection(fsDb, 'businesses', cleanBizId, 'products');
    const inventoryCol = collection(fsDb, 'businesses', cleanBizId, 'inventoryTransactions');

    const ordersQuery = isSingleBranch ? query(ordersCol, where('branchId', '==', branchFilter)) : ordersCol;
    const expensesQuery = isSingleBranch ? query(expensesCol, where('branchId', '==', branchFilter)) : expensesCol;
    const productsQuery = isSingleBranch ? query(productsCol, where('branchId', '==', branchFilter)) : productsCol;
    const inventoryQuery = isSingleBranch ? query(inventoryCol, where('branchId', '==', branchFilter)) : inventoryCol;

    const [branchesSnap, ordersSnap, expensesSnap, productsSnap, inventorySnap, parentDocSnap] = await Promise.all([
      getDocs(branchesRef),
      getDocs(ordersQuery),
      getDocs(expensesQuery),
      getDocs(productsQuery),
      getDocs(inventoryQuery),
      getDoc(doc(fsDb, 'businesses', cleanBizId))
    ]);

    const parentData = parentDocSnap.exists() ? (parentDocSnap.data() as Partial<ErpDatabase>) : null;
    const filterParentByBranch = <T extends { branchId?: string }>(items?: T[]): T[] => {
      if (!Array.isArray(items)) return [];
      if (!isSingleBranch) return items;
      return items.filter(item => item && item.branchId === branchFilter);
    };

    const subBranches = branchesSnap.docs.map(d => d.data() as Branch);
    const subOrders = ordersSnap.docs.map(d => d.data() as Order);
    const subExpenses = expensesSnap.docs.map(d => d.data() as Expense);
    const subProducts = productsSnap.docs.map(d => d.data() as Product);
    const subInventory = inventorySnap.docs.map(d => d.data() as InventoryTransaction);

    const branches = dedupeById([...(parentData?.branches || []), ...subBranches]);
    const orders = dedupeById([...filterParentByBranch(parentData?.orders), ...subOrders]);
    const expenses = dedupeById([...filterParentByBranch(parentData?.expenses), ...subExpenses]);
    const products = dedupeById([...filterParentByBranch(parentData?.products), ...subProducts]);
    const inventoryTransactions = dedupeById([
      ...filterParentByBranch(parentData?.inventoryTransactions),
      ...subInventory
    ]);

    const queriedBranchIds = isSingleBranch
      ? [branchFilter]
      : Array.from(
          new Set([
            ...branches.map(b => b.id),
            ...orders.map(o => o.branchId).filter((id): id is string => Boolean(id)),
            ...expenses.map(e => e.branchId).filter((id): id is string => Boolean(id))
          ])
        );

    return {
      businessId: cleanBizId,
      branchFilter,
      branches,
      orders,
      expenses,
      products,
      inventoryTransactions,
      isFirestoreLive: true,
      lastSyncedAt: new Date().toISOString(),
      queriedBranchIds,
      error: null
    };
  } catch (err: any) {
    let message = err?.message || 'Firestore query failed';
    try {
      handleFirestoreError(err, OperationType.LIST, `businesses/${cleanBizId}`);
    } catch (wrappedErr: any) {
      message = wrappedErr?.message || message;
    }
    return {
      ...emptySnapshot,
      error: message
    };
  }
}

/**
 * Real-time Firestore listener for consolidated or branch-filtered reporting data.
 * Automatically re-aggregates whenever orders, expenses, products, or branches update across devices.
 */
export function subscribeFirestoreBranchReportData(
  businessId: string,
  branchFilter: string = 'all',
  onUpdate: (snapshot: FirestoreBranchSnapshot) => void
): () => void {
  const cleanBizId = (businessId || '').trim();
  if (!getFirebaseAuth().currentUser || !isValidFirestoreId(cleanBizId)) {
    return () => {};
  }

  const isSingleBranch = Boolean(branchFilter && branchFilter !== 'all');
  const state = {
    branches: [] as Branch[],
    orders: [] as Order[],
    expenses: [] as Expense[],
    products: [] as Product[],
    inventoryTransactions: [] as InventoryTransaction[],
    parentDoc: null as Partial<ErpDatabase> | null,
    error: null as string | null
  };

  const emit = () => {
    const filterParentByBranch = <T extends { branchId?: string }>(items?: T[]): T[] => {
      if (!Array.isArray(items)) return [];
      if (!isSingleBranch) return items;
      return items.filter(item => item && item.branchId === branchFilter);
    };

    const branches = dedupeById([...(state.parentDoc?.branches || []), ...state.branches]);
    const orders = dedupeById([...filterParentByBranch(state.parentDoc?.orders), ...state.orders]);
    const expenses = dedupeById([...filterParentByBranch(state.parentDoc?.expenses), ...state.expenses]);
    const products = dedupeById([...filterParentByBranch(state.parentDoc?.products), ...state.products]);
    const inventoryTransactions = dedupeById([
      ...filterParentByBranch(state.parentDoc?.inventoryTransactions),
      ...state.inventoryTransactions
    ]);

    const queriedBranchIds = isSingleBranch
      ? [branchFilter]
      : Array.from(
          new Set([
            ...branches.map(b => b.id),
            ...orders.map(o => o.branchId).filter((id): id is string => Boolean(id)),
            ...expenses.map(e => e.branchId).filter((id): id is string => Boolean(id))
          ])
        );

    onUpdate({
      businessId: cleanBizId,
      branchFilter,
      branches,
      orders,
      expenses,
      products,
      inventoryTransactions,
      isFirestoreLive: true,
      lastSyncedAt: new Date().toISOString(),
      queriedBranchIds,
      error: state.error
    });
  };

  const handleListenerErr = (path: string) => (err: any) => {
    try {
      handleFirestoreError(err, OperationType.LIST, path);
    } catch (wrapped: any) {
      state.error = wrapped?.message || err?.message || 'Firestore subscription error';
      emit();
    }
  };

  const fsDb = getFirebaseDb();
  const branchesRef = collection(fsDb, 'businesses', cleanBizId, 'branches');
  const ordersCol = collection(fsDb, 'businesses', cleanBizId, 'orders');
  const expensesCol = collection(fsDb, 'businesses', cleanBizId, 'expenses');
  const productsCol = collection(fsDb, 'businesses', cleanBizId, 'products');
  const inventoryCol = collection(fsDb, 'businesses', cleanBizId, 'inventoryTransactions');

  const ordersTarget = isSingleBranch ? query(ordersCol, where('branchId', '==', branchFilter)) : ordersCol;
  const expensesTarget = isSingleBranch ? query(expensesCol, where('branchId', '==', branchFilter)) : expensesCol;
  const productsTarget = isSingleBranch ? query(productsCol, where('branchId', '==', branchFilter)) : productsCol;
  const inventoryTarget = isSingleBranch ? query(inventoryCol, where('branchId', '==', branchFilter)) : inventoryCol;

  const unsubs = [
    onSnapshot(
      doc(fsDb, 'businesses', cleanBizId),
      snap => {
        state.parentDoc = snap.exists() ? (snap.data() as Partial<ErpDatabase>) : null;
        state.error = null;
        emit();
      },
      handleListenerErr(`businesses/${cleanBizId}`)
    ),
    onSnapshot(
      branchesRef,
      snap => {
        state.branches = snap.docs.map(d => d.data() as Branch);
        state.error = null;
        emit();
      },
      handleListenerErr(`businesses/${cleanBizId}/branches`)
    ),
    onSnapshot(
      ordersTarget,
      snap => {
        state.orders = snap.docs.map(d => d.data() as Order);
        state.error = null;
        emit();
      },
      handleListenerErr(`businesses/${cleanBizId}/orders`)
    ),
    onSnapshot(
      expensesTarget,
      snap => {
        state.expenses = snap.docs.map(d => d.data() as Expense);
        state.error = null;
        emit();
      },
      handleListenerErr(`businesses/${cleanBizId}/expenses`)
    ),
    onSnapshot(
      productsTarget,
      snap => {
        state.products = snap.docs.map(d => d.data() as Product);
        state.error = null;
        emit();
      },
      handleListenerErr(`businesses/${cleanBizId}/products`)
    ),
    onSnapshot(
      inventoryTarget,
      snap => {
        state.inventoryTransactions = snap.docs.map(d => d.data() as InventoryTransaction);
        state.error = null;
        emit();
      },
      handleListenerErr(`businesses/${cleanBizId}/inventoryTransactions`)
    )
  ];

  return () => {
    unsubs.forEach(unsub => {
      try {
        unsub();
      } catch {}
    });
  };
}

/**
 * Pure aggregator that consolidates sales, COGS, approved OPEX expenses,
 * net profit, transaction counts, and inventory valuation across respective branchIds.
 */
export function aggregateConsolidatedBranchReport(params: {
  branches: Branch[];
  orders: Order[];
  expenses: Expense[];
  products: Product[];
  branchFilter: string;
  periodStart: Date;
  periodEnd: Date;
}): ConsolidatedReportAggregation {
  const { branches, orders, expenses, products, branchFilter, periodStart, periodEnd } = params;
  const isAll = !branchFilter || branchFilter === 'all';

  const branchById = new Map<string, Branch>();
  for (const b of branches) {
    if (b && b.id) branchById.set(b.id, b);
  }

  const productCostMap = new Map<string, number>();
  for (const p of products) {
    if (p && p.id) productCostMap.set(p.id, Number(p.purchasePrice || 0));
  }

  const periodOrders = orders.filter(
    o => o && isDateWithinBounds(o.createdAt, periodStart, periodEnd)
  );
  const periodApprovedExpenses = expenses.filter(
    e => e && e.status === 'Approved' && isDateWithinBounds(e.date, periodStart, periodEnd)
  );

  // Discover all branchIds present either in branch catalog or tagged on transactions
  const discoveredIds = new Set<string>();
  if (isAll) {
    branches.forEach(b => b?.id && discoveredIds.add(b.id));
    periodOrders.forEach(o => discoveredIds.add(o.branchId || branches[0]?.id || 'unassigned'));
    periodApprovedExpenses.forEach(e => discoveredIds.add(e.branchId || branches[0]?.id || 'unassigned'));
  } else {
    discoveredIds.add(branchFilter);
  }

  const activeBranchIds = Array.from(discoveredIds);

  const rawRows: Omit<ConsolidatedBranchRow, 'revenueSharePct'>[] = activeBranchIds.map(bid => {
    const branchMeta = branchById.get(bid);
    const matchesBranch = (recordBranchId?: string) => {
      if (recordBranchId) return recordBranchId === bid;
      return bid === (branches[0]?.id || 'unassigned');
    };

    const branchAllOrders = periodOrders.filter(o => matchesBranch(o.branchId));
    const completedOrders = branchAllOrders.filter(o => o.status === 'Completed');
    const refundedOrders = branchAllOrders.filter(o => o.status === 'Refunded');
    const branchExpenses = periodApprovedExpenses.filter(e => matchesBranch(e.branchId));
    const branchProducts = products.filter(p => (p.branchId ? p.branchId === bid : bid === (branches[0]?.id || 'unassigned')));

    const sales = completedOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);
    const cogs = completedOrders.reduce((s, o) => {
      const orderCost = (o.items || []).reduce((cs, it) => {
        const unitCost = productCostMap.get(it.productId) ?? 0;
        return cs + unitCost * Number(it.quantity || 1);
      }, 0);
      return s + orderCost;
    }, 0);

    const grossProfit = sales - cogs;
    const grossMarginPct = sales > 0 ? Math.round((grossProfit / sales) * 100) : 0;
    const expTotal = branchExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const netProfit = grossProfit - expTotal;
    const netMarginPct = sales > 0 ? Math.round((netProfit / sales) * 100) : 0;

    const ordersCount = completedOrders.length;
    const refundedCount = refundedOrders.length;
    const unitsSold = completedOrders.reduce(
      (s, o) => s + (o.items || []).reduce((us, it) => us + Number(it.quantity || 0), 0),
      0
    );
    const atv = ordersCount > 0 ? Math.round(sales / ordersCount) : 0;

    const stockValuation = branchProducts.reduce(
      (s, p) => s + Number(p.quantity || 0) * Number(p.purchasePrice || 0),
      0
    );
    const stockUnits = branchProducts.reduce((s, p) => s + Number(p.quantity || 0), 0);
    const lowStockCount = branchProducts.filter(p => Number(p.quantity || 0) <= Number(p.minStock || 0)).length;

    return {
      branchId: bid,
      branchName: branchMeta?.name || (bid === 'unassigned' ? 'Head Office / Unassigned' : `Branch (${bid})`),
      branchCode: branchMeta?.code || bid.slice(0, 8).toUpperCase(),
      city: branchMeta?.city || 'Tanzania',
      managerName: branchMeta?.managerName || 'Branch Manager',
      isHeadquarters: Boolean(branchMeta?.isHeadquarters),
      status: branchMeta?.status || 'Active',
      ordersCount,
      refundedCount,
      unitsSold,
      sales,
      cogs,
      grossProfit,
      grossMarginPct,
      expenses: expTotal,
      netProfit,
      netMarginPct,
      atv,
      stockValuation,
      stockUnits,
      lowStockCount
    };
  });

  const totalSales = rawRows.reduce((s, r) => s + r.sales, 0);
  const rows: ConsolidatedBranchRow[] = rawRows
    .map(r => ({
      ...r,
      revenueSharePct: totalSales > 0 ? Math.round((r.sales / totalSales) * 100) : 0
    }))
    .sort((a, b) => b.sales - a.sales || Number(b.isHeadquarters) - Number(a.isHeadquarters));

  const totalCogs = rows.reduce((s, r) => s + r.cogs, 0);
  const totalGrossProfit = totalSales - totalCogs;
  const totalExpenses = rows.reduce((s, r) => s + r.expenses, 0);
  const totalNetProfit = totalGrossProfit - totalExpenses;
  const totalOrdersCount = rows.reduce((s, r) => s + r.ordersCount, 0);
  const totalRefundedCount = rows.reduce((s, r) => s + r.refundedCount, 0);
  const totalUnitsSold = rows.reduce((s, r) => s + r.unitsSold, 0);
  const totalStockValuation = rows.reduce((s, r) => s + r.stockValuation, 0);
  const totalStockUnits = rows.reduce((s, r) => s + r.stockUnits, 0);

  return {
    branchFilter,
    activeBranchIds,
    rows,
    totals: {
      branchCount: rows.length,
      ordersCount: totalOrdersCount,
      refundedCount: totalRefundedCount,
      unitsSold: totalUnitsSold,
      sales: totalSales,
      cogs: totalCogs,
      grossProfit: totalGrossProfit,
      grossMarginPct: totalSales > 0 ? Math.round((totalGrossProfit / totalSales) * 100) : 0,
      expenses: totalExpenses,
      netProfit: totalNetProfit,
      netMarginPct: totalSales > 0 ? Math.round((totalNetProfit / totalSales) * 100) : 0,
      atv: totalOrdersCount > 0 ? Math.round(totalSales / totalOrdersCount) : 0,
      stockValuation: totalStockValuation,
      stockUnits: totalStockUnits
    }
  };
}
