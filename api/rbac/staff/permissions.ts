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

interface StaffPermissionsBody {
  staffId?: string;
  staffUid?: string;
  role?: string;
  branchId?: string;
  organizationId?: string;
  permissions?: string[];
  actionPermissions?: Record<string, string[]>;
}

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
      error: 'Access Denied: Only Super Administrators can modify staff permissions.'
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

  let body: StaffPermissionsBody;
  try {
    body = await readJsonBody<StaffPermissionsBody>(req);
  } catch (parseErr: any) {
    sendJson(res, 400, {
      success: false,
      errorCode: 'INVALID_JSON',
      error: parseErr?.message || 'Invalid JSON request body.'
    });
    return;
  }

  const staffUid = String(body.staffUid || body.staffId || '').trim();
  if (!staffUid) {
    sendJson(res, 400, { success: false, error: 'staffId is required.' });
    return;
  }

  const nowIso = new Date().toISOString();

  try {
    const existingSnap = await admin.db.collection('users').doc(staffUid).get().catch(() => null);
    const existingData = existingSnap?.exists ? existingSnap.data() : null;
    const orgId = String(body.organizationId || existingData?.organizationId || existingData?.businessId || authCheck.caller.organizationId || 'biz-default').trim();

    if (
      authCheck.caller.organizationId &&
      authCheck.caller.organizationId !== 'biz-default' &&
      orgId !== authCheck.caller.organizationId
    ) {
      sendJson(res, 403, {
        success: false,
        errorCode: 'CROSS_ORG_FORBIDDEN',
        error: 'Access Denied: Cannot alter permissions across organizations.'
      });
      return;
    }

    const patch: Record<string, any> = { updatedAt: nowIso };
    if (Array.isArray(body.permissions)) patch.permissions = body.permissions;
    if (body.actionPermissions && typeof body.actionPermissions === 'object') patch.actionPermissions = body.actionPermissions;
    if (body.role) patch.role = body.role;
    if (body.branchId !== undefined) patch.branchId = body.branchId;

    const existingAuthUser = await admin.auth.getUser(staffUid).catch(() => null);
    if (existingAuthUser) {
      const prevClaims = existingAuthUser.customClaims || {};
      await admin.auth.setCustomUserClaims(staffUid, {
        ...prevClaims,
        ...(body.role ? { role: body.role } : {}),
        ...(body.branchId !== undefined ? { branchId: body.branchId } : {}),
        organizationId: orgId,
        businessId: orgId
      }).catch(() => {});
    }

    const batch = admin.db.batch();
    batch.set(admin.db.collection('users').doc(staffUid), patch, { merge: true });
    batch.set(admin.db.collection('staff').doc(staffUid), patch, { merge: true });
    batch.set(admin.db.collection('organizations').doc(orgId).collection('staff').doc(staffUid), patch, { merge: true });

    if (body.role || body.branchId !== undefined) {
      batch.set(
        admin.db.collection('user_categories').doc(staffUid),
        sanitizeForFirestore({
          ...(body.role ? { role: body.role, category: body.role } : {}),
          ...(body.branchId !== undefined ? { branchId: body.branchId } : {}),
          updatedAt: nowIso
        }),
        { merge: true }
      );
    }

    const sysAuditId = `sys-aud-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    batch.set(admin.db.collection('system_audit_logs').doc(sysAuditId), {
      id: sysAuditId,
      action: 'PERMISSIONS_UPDATED',
      targetUid: staffUid,
      actorUid: authCheck.caller.uid,
      actorEmail: authCheck.caller.email,
      description: `Super Admin ${authCheck.caller.name} updated RBAC permissions for ${staffUid}`,
      details: { role: body.role, branchId: body.branchId, organizationId: orgId, source: 'vercel-serverless' },
      timestamp: nowIso,
      serverTimestamp: FieldValue.serverTimestamp()
    });

    await batch.commit();

    sendJson(res, 200, {
      success: true,
      staff: sanitizeForFirestore({ ...(existingData || {}), uid: staffUid, id: staffUid, ...patch })
    });
  } catch (err: any) {
    sendJson(res, 500, {
      success: false,
      error: err?.message || 'Failed to update staff permissions.'
    });
  }
}
