import { FieldValue } from 'firebase-admin/firestore';
import {
  applyCors,
  getVercelFirebaseAdmin,
  readJsonBody,
  sanitizeForFirestore,
  sendJson,
  verifyCallerIdentity,
  type VercelRequest,
  type VercelResponse
} from '../../_lib/firebaseAdmin.js';

interface StaffStatusBody {
  staffId?: string;
  staffUid?: string;
  status?: string;
  organizationId?: string;
}

const VALID_STATUSES = new Set(['Active', 'Suspended', 'Disabled', 'Terminated', 'Inactive']);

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

  if (!authCheck.caller.isSuperAdmin) {
    sendJson(res, 403, {
      success: false,
      errorCode: 'PERMISSION_DENIED',
      error: 'Access Denied: Only Super Administrators can alter staff account status.'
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

  let body: StaffStatusBody;
  try {
    body = await readJsonBody<StaffStatusBody>(req);
  } catch (parseErr: any) {
    sendJson(res, 400, {
      success: false,
      errorCode: 'INVALID_JSON',
      error: parseErr?.message || 'Invalid JSON request body.'
    });
    return;
  }

  const staffUid = String(body.staffUid || body.staffId || '').trim();
  const status = String(body.status || '').trim();
  const orgId = String(body.organizationId || authCheck.caller.organizationId || 'biz-default').trim();

  if (!staffUid || !status) {
    sendJson(res, 400, { success: false, error: 'staffId and status are required.' });
    return;
  }

  if (!VALID_STATUSES.has(status)) {
    sendJson(res, 400, { success: false, error: 'Invalid staff account status.' });
    return;
  }

  if (staffUid === authCheck.caller.uid && status !== 'Active') {
    sendJson(res, 400, {
      success: false,
      error: 'Super Administrator cannot suspend, disable, or terminate their own account.'
    });
    return;
  }

  const isActive = status === 'Active';
  const nowIso = new Date().toISOString();

  try {
    // Check cross-org boundary before mutating
    const existingSnap = await admin.db.collection('users').doc(staffUid).get().catch(() => null);
    const existingData = existingSnap?.exists ? existingSnap.data() : null;
    const targetOrgId = String(existingData?.organizationId || existingData?.businessId || orgId);

    if (
      authCheck.caller.organizationId &&
      authCheck.caller.organizationId !== 'biz-default' &&
      targetOrgId !== authCheck.caller.organizationId
    ) {
      sendJson(res, 403, {
        success: false,
        errorCode: 'CROSS_ORG_FORBIDDEN',
        error: 'Access Denied: Cannot alter staff status across workspaces.'
      });
      return;
    }

    await admin.auth.updateUser(staffUid, { disabled: !isActive }).catch(() => {});

    const batch = admin.db.batch();
    const statusPatch = { status, active: isActive, updatedAt: nowIso };
    batch.set(admin.db.collection('user_categories').doc(staffUid), { accountStatus: status, isActive, updatedAt: nowIso }, { merge: true });
    batch.set(admin.db.collection('users').doc(staffUid), statusPatch, { merge: true });
    batch.set(admin.db.collection('staff').doc(staffUid), statusPatch, { merge: true });
    batch.set(admin.db.collection('organizations').doc(targetOrgId).collection('staff').doc(staffUid), statusPatch, { merge: true });

    const sysAuditId = `sys-aud-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    batch.set(admin.db.collection('system_audit_logs').doc(sysAuditId), {
      id: sysAuditId,
      action:
        status === 'Suspended'
          ? 'STAFF_SUSPENDED'
          : status === 'Disabled'
          ? 'STAFF_DISABLED'
          : status === 'Active'
          ? 'STAFF_REACTIVATED'
          : 'STAFF_STATUS_UPDATE',
      targetUid: staffUid,
      actorUid: authCheck.caller.uid,
      actorEmail: authCheck.caller.email,
      description: `Super Admin ${authCheck.caller.name} updated status of ${staffUid} to ${status}`,
      details: { status, organizationId: targetOrgId, source: 'vercel-serverless' },
      timestamp: nowIso,
      serverTimestamp: FieldValue.serverTimestamp()
    });

    await batch.commit();

    sendJson(res, 200, {
      success: true,
      message: `Account status updated to ${status}`,
      staff: sanitizeForFirestore({ ...(existingData || {}), uid: staffUid, id: staffUid, status, active: isActive, updatedAt: nowIso })
    });
  } catch (err: any) {
    sendJson(res, 500, {
      success: false,
      error: err?.message || 'Failed to update staff account status.'
    });
  }
}
