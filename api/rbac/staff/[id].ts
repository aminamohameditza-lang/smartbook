import { FieldValue } from 'firebase-admin/firestore';
import {
  applyCors,
  getQueryParam,
  getVercelFirebaseAdmin,
  sendJson,
  verifyCallerIdentity,
  type VercelRequest,
  type VercelResponse
} from '../../_lib/firebaseAdmin.js';

function extractId(req: VercelRequest): string {
  const fromQuery = getQueryParam(req, 'id');
  if (fromQuery) return fromQuery;
  const urlPath = (req.url || '').split('?')[0];
  const segments = urlPath.split('/').filter(Boolean);
  return decodeURIComponent(segments[segments.length - 1] || '').trim();
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyCors(req, res, 'DELETE, OPTIONS')) return;

  if (req.method !== 'DELETE') {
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
      error: 'Access Denied: Only Super Administrators can delete staff accounts.'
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

  const staffUid = extractId(req);
  if (!staffUid) {
    sendJson(res, 400, { success: false, error: 'Staff ID is required.' });
    return;
  }

  if (staffUid === authCheck.caller.uid) {
    sendJson(res, 400, {
      success: false,
      error: 'Super Administrator cannot delete their own account.'
    });
    return;
  }

  try {
    const existingSnap = await admin.db.collection('users').doc(staffUid).get().catch(() => null);
    const existingData = existingSnap?.exists ? existingSnap.data() : null;
    const orgId = String(
      getQueryParam(req, 'organizationId') ||
        existingData?.organizationId ||
        existingData?.businessId ||
        authCheck.caller.organizationId ||
        'biz-default'
    ).trim();

    if (
      authCheck.caller.organizationId &&
      authCheck.caller.organizationId !== 'biz-default' &&
      orgId !== authCheck.caller.organizationId
    ) {
      sendJson(res, 403, {
        success: false,
        errorCode: 'CROSS_ORG_FORBIDDEN',
        error: 'Access Denied: Cannot delete staff belonging to another organization.'
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const batch = admin.db.batch();
    batch.delete(admin.db.collection('user_categories').doc(staffUid));
    batch.delete(admin.db.collection('users').doc(staffUid));
    batch.delete(admin.db.collection('staff').doc(staffUid));
    batch.delete(admin.db.collection('organizations').doc(orgId).collection('staff').doc(staffUid));

    const sysAuditId = `sys-aud-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    batch.set(admin.db.collection('system_audit_logs').doc(sysAuditId), {
      id: sysAuditId,
      action: 'STAFF_DELETED',
      targetUid: staffUid,
      actorUid: authCheck.caller.uid,
      actorEmail: authCheck.caller.email,
      description: `Super Admin ${authCheck.caller.name} deleted staff account ${existingData?.email || staffUid}`,
      details: { organizationId: orgId, deletedEmail: existingData?.email || '', source: 'vercel-serverless' },
      timestamp: nowIso,
      serverTimestamp: FieldValue.serverTimestamp()
    });

    await batch.commit();
    await admin.auth.deleteUser(staffUid).catch(() => {});

    sendJson(res, 200, {
      success: true,
      message: `Staff account ${existingData?.name || staffUid} removed.`
    });
  } catch (err: any) {
    sendJson(res, 500, {
      success: false,
      error: err?.message || 'Failed to delete staff account.'
    });
  }
}
