import {
  applyCors,
  getQueryParam,
  getVercelFirebaseAdmin,
  isValidFirestoreId,
  sanitizeForFirestore,
  sendJson,
  verifyCallerIdentity,
  type VercelRequest,
  type VercelResponse
} from '../_lib/firebaseAdmin.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyCors(req, res, 'GET, OPTIONS')) return;

  if (req.method !== 'GET') {
    sendJson(res, 405, { success: false, error: 'Method Not Allowed' });
    return;
  }

  let admin;
  try {
    admin = getVercelFirebaseAdmin();
  } catch (err: any) {
    sendJson(res, 500, {
      success: false,
      errorCode: 'FIREBASE_ADMIN_INIT_FAILED',
      error: err?.message || 'Failed to initialize Firebase Admin SDK.'
    });
    return;
  }

  const authCheck = await verifyCallerIdentity(req, admin);
  if (!authCheck.caller) {
    sendJson(res, authCheck.status, {
      success: false,
      errorCode: authCheck.errorCode || 'UNAUTHENTICATED',
      error: authCheck.error || 'Authentication required.'
    });
    return;
  }

  if (!admin.hasServiceAccountCredentials && !process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    sendJson(res, 501, {
      success: false,
      errorCode: 'FIREBASE_ADMIN_UNAVAILABLE',
      error: 'Firebase Admin service account credentials are not configured in Vercel Environment Variables.'
    });
    return;
  }

  const requestedBizId =
    getQueryParam(req, 'businessId') ||
    String(req.headers['x-business-id'] || '').trim() ||
    authCheck.caller.businessId ||
    'biz-default';

  if (
    !authCheck.caller.isSuperAdmin &&
    authCheck.caller.businessId &&
    authCheck.caller.businessId !== 'biz-default' &&
    requestedBizId !== authCheck.caller.businessId
  ) {
    sendJson(res, 403, {
      success: false,
      errorCode: 'CROSS_ORG_FORBIDDEN',
      error: 'Access Denied: Cross-tenant state read blocked.'
    });
    return;
  }

  if (!isValidFirestoreId(requestedBizId)) {
    sendJson(res, 400, { success: false, error: 'Invalid businessId.' });
    return;
  }

  try {
    const bizRef = admin.db.collection('businesses').doc(requestedBizId);
    const [bizSnap, branchesSnap, productsSnap, ordersSnap, expensesSnap, invSnap, orgStaffSnap] =
      await Promise.all([
        bizRef.get(),
        bizRef.collection('branches').get(),
        bizRef.collection('products').get(),
        bizRef.collection('orders').get(),
        bizRef.collection('expenses').get(),
        bizRef.collection('inventoryTransactions').get(),
        admin.db.collection('organizations').doc(requestedBizId).collection('staff').get()
      ]);

    const baseData = bizSnap.exists ? (bizSnap.data() || {}) : {};
    const restrictedBranchId =
      !authCheck.caller.isSuperAdmin && authCheck.caller.branchId ? authCheck.caller.branchId : undefined;

    const filterByBranch = (items: any[]) =>
      restrictedBranchId ? items.filter(i => !i.branchId || i.branchId === restrictedBranchId) : items;

    const branches = branchesSnap.docs.map(d => sanitizeForFirestore({ id: d.id, ...d.data() }));
    const products = filterByBranch(productsSnap.docs.map(d => sanitizeForFirestore({ id: d.id, ...d.data() })));
    const orders = filterByBranch(ordersSnap.docs.map(d => sanitizeForFirestore({ id: d.id, ...d.data() })));
    const expenses = filterByBranch(expensesSnap.docs.map(d => sanitizeForFirestore({ id: d.id, ...d.data() })));
    const inventoryTransactions = filterByBranch(
      invSnap.docs.map(d => sanitizeForFirestore({ id: d.id, ...d.data() }))
    );
    const users = orgStaffSnap.docs.map(d => sanitizeForFirestore({ id: d.id, ...d.data() }));

    const mergedDb = sanitizeForFirestore({
      ...baseData,
      branches: branches.length > 0 ? branches : baseData.branches || [],
      products: products.length > 0 ? products : filterByBranch(baseData.products || []),
      orders: orders.length > 0 ? orders : filterByBranch(baseData.orders || []),
      expenses: expenses.length > 0 ? expenses : filterByBranch(baseData.expenses || []),
      inventoryTransactions:
        inventoryTransactions.length > 0
          ? inventoryTransactions
          : filterByBranch(baseData.inventoryTransactions || []),
      users: users.length > 0 ? users : baseData.users || []
    });

    sendJson(res, 200, { success: true, db: mergedDb });
  } catch (err: any) {
    sendJson(res, 500, {
      success: false,
      error: err?.message || 'Failed to hydrate workspace state from Firestore.'
    });
  }
}
