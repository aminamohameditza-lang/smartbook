import { FieldValue } from 'firebase-admin/firestore';
import {
  applyCors,
  getQueryParam,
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
  if (applyCors(req, res, 'GET, POST, OPTIONS')) return;

  if (req.method !== 'GET' && req.method !== 'POST') {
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

  if (req.method === 'GET') {
    const requestedBizId =
      getQueryParam(req, 'businessId') ||
      String(req.headers['x-business-id'] || '').trim() ||
      authCheck.caller.businessId ||
      'biz-default';

    const targetBizId = authCheck.caller.isSuperAdmin
      ? requestedBizId
      : authCheck.caller.businessId || requestedBizId;

    if (!isValidFirestoreId(targetBizId)) {
      sendJson(res, 400, { success: false, error: 'Invalid businessId.' });
      return;
    }

    try {
      const snap = await admin.db
        .collection('businesses')
        .doc(targetBizId)
        .collection('branches')
        .get();

      let branches = snap.docs.map(d => sanitizeForFirestore({ id: d.id, ...d.data() }));
      if (!authCheck.caller.isSuperAdmin && authCheck.caller.branchId) {
        branches = branches.filter((b: any) => b.id === authCheck.caller!.branchId);
      }

      sendJson(res, 200, { success: true, branches });
    } catch (err: any) {
      sendJson(res, 500, {
        success: false,
        errorCode: 'FIRESTORE_READ_ERROR',
        error: err?.message || 'Failed to load branches from Firestore.'
      });
    }
    return;
  }

  // POST: Create or update branch (Super Admin only)
  if (!authCheck.caller.isSuperAdmin) {
    sendJson(res, 403, {
      success: false,
      errorCode: 'PERMISSION_DENIED',
      error: 'Access Denied: Only Super Administrators can manage branches.'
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

  const branchInput = body.branch || body || {};
  const targetBizId = String(
    branchInput.businessId ||
      body.businessId ||
      req.headers['x-business-id'] ||
      authCheck.caller.businessId ||
      'biz-default'
  ).trim();

  if (
    authCheck.caller.businessId &&
    authCheck.caller.businessId !== 'biz-default' &&
    targetBizId !== authCheck.caller.businessId
  ) {
    sendJson(res, 403, {
      success: false,
      errorCode: 'CROSS_ORG_FORBIDDEN',
      error: 'Access Denied: Cross-organization branch creation forbidden.'
    });
    return;
  }

  if (!isValidFirestoreId(targetBizId)) {
    sendJson(res, 400, { success: false, error: 'Invalid businessId.' });
    return;
  }

  if (!branchInput.name || !String(branchInput.name).trim()) {
    sendJson(res, 400, { success: false, error: 'Branch name is required.' });
    return;
  }

  const branchId = String(branchInput.id || `br-${Date.now()}`).trim();
  if (!isValidFirestoreId(branchId)) {
    sendJson(res, 400, { success: false, error: 'Invalid branchId format.' });
    return;
  }

  const nowIso = new Date().toISOString();
  const branchPayload = sanitizeForFirestore({
    id: branchId,
    businessId: targetBizId,
    name: String(branchInput.name).trim(),
    code: String(branchInput.code || `BR-${branchId.slice(-4).toUpperCase()}`).trim(),
    city: String(branchInput.city || 'Dar es Salaam').trim(),
    address: String(branchInput.address || '').trim(),
    phone: String(branchInput.phone || '').trim(),
    managerName: String(branchInput.managerName || '').trim(),
    isHeadquarters: Boolean(branchInput.isHeadquarters),
    status: (branchInput.status as 'Active' | 'Inactive') || 'Active',
    updatedAt: nowIso
  });

  try {
    const colRef = admin.db.collection('businesses').doc(targetBizId).collection('branches');
    const existing = await colRef.doc(branchId).get();
    await colRef.doc(branchId).set(branchPayload, { merge: true });

    const sysAuditId = `sys-aud-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    await admin.db.collection('system_audit_logs').doc(sysAuditId).set({
      id: sysAuditId,
      action: existing.exists ? 'BRANCH_UPDATED' : 'BRANCH_CREATED',
      targetUid: branchId,
      actorUid: authCheck.caller.uid,
      actorEmail: authCheck.caller.email,
      description: `Super Admin ${authCheck.caller.name} saved branch ${branchPayload.name}`,
      details: { businessId: targetBizId, branchId, source: 'vercel-serverless' },
      timestamp: nowIso,
      serverTimestamp: FieldValue.serverTimestamp()
    });

    sendJson(res, existing.exists ? 200 : 201, {
      success: true,
      branch: branchPayload
    });
  } catch (err: any) {
    sendJson(res, 500, {
      success: false,
      error: err?.message || 'Failed to save branch to Firestore.'
    });
  }
}
