import { FieldValue } from 'firebase-admin/firestore';
import {
  applyCors,
  getDefaultActionPermissionsForRole,
  getDefaultPermissionsForRole,
  getQueryParam,
  getVercelFirebaseAdmin,
  readJsonBody,
  sanitizeForFirestore,
  sendJson,
  verifyCallerIdentity,
  type VercelRequest,
  type VercelResponse
} from '../_lib/firebaseAdmin.js';

interface RbacStaffPostBody {
  organizationId?: string;
  adminBusinessId?: string;
  staff?: Record<string, any>;
  branch?: Record<string, any>;
}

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
    const requestedOrgId =
      getQueryParam(req, 'organizationId') ||
      getQueryParam(req, 'businessId') ||
      String(req.headers['x-business-id'] || '').trim() ||
      authCheck.caller.organizationId ||
      'biz-default';

    if (
      !authCheck.caller.isSuperAdmin &&
      authCheck.caller.organizationId &&
      authCheck.caller.organizationId !== 'biz-default' &&
      requestedOrgId !== authCheck.caller.organizationId
    ) {
      sendJson(res, 403, {
        success: false,
        errorCode: 'CROSS_ORG_FORBIDDEN',
        error: 'Access Denied: Cross-organization staff lookup forbidden.'
      });
      return;
    }

    try {
      const snap = await admin.db
        .collection('organizations')
        .doc(requestedOrgId)
        .collection('staff')
        .get();

      let staffList = snap.docs.map(d => sanitizeForFirestore({ id: d.id, ...d.data() }));
      if (!authCheck.caller.isSuperAdmin && authCheck.caller.branchId) {
        staffList = staffList.filter(
          (s: any) => !s.branchId || s.branchId === authCheck.caller!.branchId
        );
      }

      sendJson(res, 200, { success: true, staff: staffList });
    } catch (err: any) {
      sendJson(res, 500, {
        success: false,
        errorCode: 'FIRESTORE_READ_ERROR',
        error: err?.message || 'Failed to load staff roster.'
      });
    }
    return;
  }

  // POST: Upsert / sync staff profile & RBAC metadata (Super Admin only)
  if (!authCheck.caller.isSuperAdmin) {
    sendJson(res, 403, {
      success: false,
      errorCode: 'PERMISSION_DENIED',
      error: 'Access Denied: Only Super Administrators can manage staff accounts.'
    });
    return;
  }

  let body: RbacStaffPostBody;
  try {
    body = await readJsonBody<RbacStaffPostBody>(req);
  } catch (parseErr: any) {
    sendJson(res, 400, {
      success: false,
      errorCode: 'INVALID_JSON',
      error: parseErr?.message || 'Invalid JSON request body.'
    });
    return;
  }

  const staffInput = body.staff || (body as Record<string, any>);
  if (!staffInput || typeof staffInput !== 'object') {
    sendJson(res, 400, {
      success: false,
      errorCode: 'MISSING_STAFF',
      error: 'staff payload is required.'
    });
    return;
  }

  const cleanEmail = String(staffInput.email || '').trim().toLowerCase();
  const fullName = String(staffInput.fullName || staffInput.name || '').trim();
  const orgId = String(
    staffInput.organizationId ||
      staffInput.businessId ||
      body.organizationId ||
      body.adminBusinessId ||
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
      error: 'Access Denied: Cannot manage staff records for another organization.'
    });
    return;
  }

  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    sendJson(res, 400, {
      success: false,
      errorCode: 'INVALID_EMAIL',
      error: 'A valid staff email address is required.'
    });
    return;
  }

  // Resolve real Firebase Auth UID — NEVER fabricate synthetic Auth UIDs
  let targetUid = String(staffInput.firebaseUid || staffInput.uid || staffInput.id || '').trim();
  const isSynthetic =
    !targetUid ||
    targetUid.startsWith('usr-') ||
    targetUid.startsWith('staff-') ||
    targetUid.startsWith('u_');

  if (isSynthetic) {
    try {
      const authUser = await admin.auth.getUserByEmail(cleanEmail);
      targetUid = authUser.uid;
    } catch {
      sendJson(res, 400, {
        success: false,
        errorCode: 'FIREBASE_AUTH_UID_REQUIRED',
        error: 'Staff member must be provisioned in Firebase Authentication (/api/auth/create-staff) before saving profile.'
      });
      return;
    }
  }

  const role = String(staffInput.role || 'Cashier / Sales Staff').trim();
  const branchId = String(staffInput.branchId || body.branch?.id || '').trim();
  const department = String(staffInput.department || 'Operations').trim();
  const jobTitle = String(staffInput.jobTitle || role).trim();
  const status = String(staffInput.status || (staffInput.active === false ? 'Inactive' : 'Active')).trim();
  const isActive = status === 'Active' && staffInput.active !== false;
  const nowIso = new Date().toISOString();

  const permissions =
    Array.isArray(staffInput.permissions) && staffInput.permissions.length > 0
      ? staffInput.permissions
      : getDefaultPermissionsForRole(role);

  const actionPermissions =
    staffInput.actionPermissions && Object.keys(staffInput.actionPermissions).length > 0
      ? staffInput.actionPermissions
      : getDefaultActionPermissionsForRole(role);

  try {
    await admin.auth.setCustomUserClaims(targetUid, {
      role,
      organizationId: orgId,
      businessId: orgId,
      branchId,
      accountStatus: status
    });
  } catch {
    // Non-fatal custom claims sync warning
  }

  const cleanProfile = sanitizeForFirestore({
    ...staffInput,
    uid: targetUid,
    id: targetUid,
    firebaseUid: targetUid,
    fullName: fullName || cleanEmail.split('@')[0],
    name: fullName || cleanEmail.split('@')[0],
    email: cleanEmail,
    role,
    branchId,
    department,
    jobTitle,
    organizationId: orgId,
    businessId: orgId,
    permissions,
    actionPermissions,
    status,
    active: isActive,
    authProvider: 'firebase',
    updatedAt: nowIso,
    createdAt: staffInput.createdAt || nowIso,
    createdBy: staffInput.createdBy || authCheck.caller.uid
  });

  const userCategoryDoc = sanitizeForFirestore({
    uid: targetUid,
    fullName: cleanProfile.fullName,
    email: cleanEmail,
    role,
    category: role,
    department,
    branchId,
    accountStatus: status,
    isActive,
    updatedAt: nowIso,
    createdAt: cleanProfile.createdAt,
    createdBy: cleanProfile.createdBy
  });

  try {
    const batch = admin.db.batch();
    batch.set(admin.db.collection('user_categories').doc(targetUid), userCategoryDoc, { merge: true });
    batch.set(admin.db.collection('users').doc(targetUid), cleanProfile, { merge: true });
    batch.set(admin.db.collection('staff').doc(targetUid), cleanProfile, { merge: true });
    batch.set(
      admin.db.collection('organizations').doc(orgId).collection('staff').doc(targetUid),
      cleanProfile,
      { merge: true }
    );

    const sysAuditId = `sys-aud-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    batch.set(admin.db.collection('system_audit_logs').doc(sysAuditId), {
      id: sysAuditId,
      action: 'STAFF_SYNCED',
      targetUid,
      actorUid: authCheck.caller.uid,
      actorEmail: authCheck.caller.email,
      description: `Synced staff profile for ${cleanProfile.fullName} (${cleanEmail}) with role "${role}"`,
      details: { role, branchId, organizationId: orgId, source: 'vercel-serverless' },
      timestamp: nowIso,
      serverTimestamp: FieldValue.serverTimestamp()
    });

    await batch.commit();

    sendJson(res, 200, {
      success: true,
      user: cleanProfile,
      staff: cleanProfile,
      userCategory: userCategoryDoc
    });
  } catch (err: any) {
    sendJson(res, 500, {
      success: false,
      errorCode: 'FIRESTORE_SYNC_FAILED',
      error: err?.message || 'Failed to sync staff profile to Firestore.'
    });
  }
}
