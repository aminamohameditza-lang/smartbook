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

function extractBranchId(req: VercelRequest): string {
  const fromQuery = getQueryParam(req, 'id');
  if (fromQuery) return fromQuery;
  const urlPath = (req.url || '').split('?')[0];
  const segments = urlPath.split('/').filter(Boolean);
  return decodeURIComponent(segments[segments.length - 1] || '').trim();
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyCors(req, res, 'PUT, DELETE, OPTIONS')) return;

  if (req.method !== 'PUT' && req.method !== 'DELETE') {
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

  if (!authCheck.caller.isSuperAdmin) {
    sendJson(res, 403, {
      success: false,
      errorCode: 'PERMISSION_DENIED',
      error: 'Access Denied: Only Super Administrators can modify or delete branches.'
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

  const branchId = extractBranchId(req);
  if (!isValidFirestoreId(branchId)) {
    sendJson(res, 400, { success: false, error: 'Valid branch ID is required.' });
    return;
  }

  let body: Record<string, any> = {};
  if (req.method === 'PUT') {
    try {
      body = await readJsonBody<Record<string, any>>(req);
    } catch (parseErr: any) {
      sendJson(res, 400, { success: false, error: parseErr?.message || 'Invalid JSON body.' });
      return;
    }
  }

  const branchInput = body.branch || body || {};
  const targetBizId = String(
    branchInput.businessId ||
      body.businessId ||
      getQueryParam(req, 'businessId') ||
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
      error: 'Access Denied: Cross-organization branch operation forbidden.'
    });
    return;
  }

  if (!isValidFirestoreId(targetBizId)) {
    sendJson(res, 400, { success: false, error: 'Invalid businessId.' });
    return;
  }

  const docRef = admin.db.collection('businesses').doc(targetBizId).collection('branches').doc(branchId);
  const nowIso = new Date().toISOString();

  try {
    const snap = await docRef.get();
    if (!snap.exists) {
      sendJson(res, 404, { success: false, error: 'Branch not found.' });
      return;
    }

    if (req.method === 'PUT') {
      const updated = sanitizeForFirestore({
        ...snap.data(),
        ...branchInput,
        id: branchId,
        businessId: targetBizId,
        updatedAt: nowIso
      });
      await docRef.set(updated, { merge: true });
      sendJson(res, 200, { success: true, branch: updated });
      return;
    }

    // DELETE
    const existingName = snap.data()?.name || branchId;
    await docRef.delete();

    const sysAuditId = `sys-aud-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    await admin.db.collection('system_audit_logs').doc(sysAuditId).set({
      id: sysAuditId,
      action: 'BRANCH_DELETED',
      targetUid: branchId,
      actorUid: authCheck.caller.uid,
      actorEmail: authCheck.caller.email,
      description: `Super Admin ${authCheck.caller.name} deleted branch ${existingName}`,
      details: { businessId: targetBizId, branchId, source: 'vercel-serverless' },
      timestamp: nowIso,
      serverTimestamp: FieldValue.serverTimestamp()
    });

    sendJson(res, 200, {
      success: true,
      message: `Branch ${existingName} deleted.`
    });
  } catch (err: any) {
    sendJson(res, 500, {
      success: false,
      error: err?.message || 'Failed to update or delete branch in Firestore.'
    });
  }
}
