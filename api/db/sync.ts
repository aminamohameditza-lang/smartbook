import {
  applyCors,
  getVercelFirebaseAdmin,
  isValidFirestoreId,
  readJsonBody,
  sanitizeForFirestore,
  sendJson,
  verifyCallerIdentity,
  type VercelRequest,
  type VercelResponse
} from '../_lib/firebaseAdmin.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyCors(req, res, 'POST, OPTIONS')) return;

  if (req.method !== 'POST') {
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

  let body: Record<string, any>;
  try {
    body = await readJsonBody<Record<string, any>>(req);
  } catch (parseErr: any) {
    sendJson(res, 400, { success: false, error: parseErr?.message || 'Invalid JSON body.' });
    return;
  }

  const incomingDb = body.db && typeof body.db === 'object' ? body.db : body;
  if (!incomingDb || typeof incomingDb !== 'object') {
    sendJson(res, 400, { success: false, error: 'Database payload is required.' });
    return;
  }

  const targetBizId = String(
    body.businessId ||
      req.headers['x-business-id'] ||
      incomingDb?.settings?.businessId ||
      authCheck.caller.businessId ||
      'biz-default'
  ).trim();

  if (
    !authCheck.caller.isSuperAdmin &&
    authCheck.caller.businessId &&
    authCheck.caller.businessId !== 'biz-default' &&
    targetBizId !== authCheck.caller.businessId
  ) {
    sendJson(res, 403, {
      success: false,
      errorCode: 'CROSS_ORG_FORBIDDEN',
      error: 'Access Denied: Cross-tenant sync blocked.'
    });
    return;
  }

  if (!isValidFirestoreId(targetBizId)) {
    sendJson(res, 400, { success: false, error: 'Invalid businessId.' });
    return;
  }

  try {
    const nowIso = new Date().toISOString();
    const sanitizedState = sanitizeForFirestore({
      ...incomingDb,
      businessId: targetBizId,
      updatedAt: nowIso,
      updatedByUid: authCheck.caller.uid
    });

    const bizRef = admin.db.collection('businesses').doc(targetBizId);
    await bizRef.set(sanitizedState, { merge: true });

    // Also keep branch subcollection documents synchronized when Super Admin sends branches
    if (authCheck.caller.isSuperAdmin && Array.isArray(sanitizedState.branches)) {
      const batch = admin.db.batch();
      let ops = 0;
      for (const b of sanitizedState.branches) {
        if (b?.id && isValidFirestoreId(String(b.id)) && ops < 400) {
          batch.set(
            bizRef.collection('branches').doc(String(b.id)),
            sanitizeForFirestore({ ...b, businessId: targetBizId, updatedAt: nowIso }),
            { merge: true }
          );
          ops++;
        }
      }
      if (ops > 0) {
        await batch.commit();
      }
    }

    sendJson(res, 200, { success: true, db: sanitizedState });
  } catch (err: any) {
    sendJson(res, 500, {
      success: false,
      error: err?.message || 'Failed to sync workspace state to Firestore.'
    });
  }
}
