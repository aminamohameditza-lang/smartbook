import { FieldValue } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import {
  applyCors,
  getDefaultActionPermissionsForRole,
  getDefaultPermissionsForRole,
  getVercelFirebaseAdmin,
  readJsonBody,
  sanitizeForFirestore,
  sendJson,
  verifyCallerIdentity,
  type VercelRequest,
  type VercelResponse
} from '../_lib/firebaseAdmin.js';

interface CreateStaffBody {
  email?: string;
  password?: string;
  fullName?: string;
  name?: string;
  phone?: string;
  role?: string;
  branchId?: string;
  department?: string;
  jobTitle?: string;
  organizationId?: string;
  businessId?: string;
  permissions?: string[];
  actionPermissions?: Record<string, string[]>;
  status?: 'Active' | 'Suspended' | 'Disabled' | 'Inactive';
}

export async function registerStaff(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyCors(req, res, 'POST, OPTIONS')) return;

  if (req.method !== 'POST') {
    sendJson(res, 405, { success: false, message: 'Method Not Allowed' });
    return;
  }

  try {
    // Verify the currently authenticated Super Admin.
    const authHeader = String(req.headers.authorization || '').trim();
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();

    if (!token || token.startsWith('tok_') || token.split('.').length !== 3) {
      sendJson(res, 401, {
        success: false,
        message: "Authentication required. Valid Firebase ID Bearer token must be provided."
      });
      return;
    }

    let admin;
    try {
      admin = getVercelFirebaseAdmin();
    } catch (err: any) {
      sendJson(res, 500, {
        success: false,
        errorCode: 'FIREBASE_ADMIN_INIT_FAILED',
        message: err?.message || 'Failed to initialize Firebase Admin SDK.'
      });
      return;
    }

    let decoded;
    try {
      decoded = await getAuth().verifyIdToken(token);
    } catch (tokenErr: any) {
      const isExpired = tokenErr?.code === 'auth/id-token-expired' || String(tokenErr?.message || '').includes('expired');
      sendJson(res, 401, {
        success: false,
        errorCode: isExpired ? 'auth/id-token-expired' : 'auth/invalid-id-token',
        message: isExpired
          ? 'Firebase session expired. Please sign in again as Super Administrator.'
          : `Invalid Firebase authentication token: ${tokenErr?.message || 'Verification failed.'}`
      });
      return;
    }

    // Verify Super Admin authorization across email, custom claims, and Firestore collections
    const adminEmail = (decoded.email || '').trim().toLowerCase();
    const isBootstrapAdmin = adminEmail === 'aminamohameditza@gmail.com';
    const hasAdminClaim = decoded.role === 'super_admin' || decoded.role === 'Super Administrator' || decoded.role === 'Super Admin';

    let isAuthorizedAdmin = isBootstrapAdmin || hasAdminClaim;

    if (!isAuthorizedAdmin) {
      const [adminDoc, catDoc] = await Promise.all([
        getFirestore().collection("users").doc(decoded.uid).get().catch(() => null),
        getFirestore().collection("user_categories").doc(decoded.uid).get().catch(() => null)
      ]);

      const adminData = adminDoc?.data();
      const catData = catDoc?.data();

      const userRole = adminData?.role || catData?.role || catData?.category;
      const isActive =
        adminData?.active !== false &&
        adminData?.status !== 'Suspended' &&
        adminData?.status !== 'Disabled' &&
        catData?.isActive !== false &&
        catData?.accountStatus !== 'Suspended' &&
        catData?.accountStatus !== 'Disabled';

      if (
        (userRole === "super_admin" || userRole === "Super Administrator" || userRole === "Super Admin") &&
        isActive
      ) {
        isAuthorizedAdmin = true;
      }
    }

    if (!isAuthorizedAdmin) {
      sendJson(res, 403, {
        success: false,
        message: "Active Super Admin access required."
      });
      return;
    }

    if (!admin.hasServiceAccountCredentials && !process.env.GOOGLE_APPLICATION_CREDENTIALS) {
      sendJson(res, 501, {
        success: false,
        errorCode: 'FIREBASE_ADMIN_UNAVAILABLE',
        message: 'Firebase Admin service account credentials are not configured on this server; client must provision via Firebase Auth.'
      });
      return;
    }

    const body = typeof req.body === 'object' && req.body !== null ? req.body : await readJsonBody<any>(req).catch(() => ({}));
    const { name, email, password, department } = body || {};

    if (!name || !email || !password) {
      sendJson(res, 400, {
        success: false,
        message: "Required staff details are missing."
      });
      return;
    }

    const cleanEmail = String(email).trim().toLowerCase();

    // Create staff account without signing out the Super Admin.
    const staffUser = await getAuth().createUser({
      email: cleanEmail,
      password,
      displayName: name,
      disabled: false,
      emailVerified: true
    });

    // Assign staff role.
    await getAuth().setCustomUserClaims(staffUser.uid, {
      role: "staff"
    });

    const nowIso = new Date().toISOString();
    const staffProfile = {
      uid: staffUser.uid,
      id: staffUser.uid,
      firebaseUid: staffUser.uid,
      name,
      fullName: name,
      email: cleanEmail,
      department: department || "",
      role: "staff",
      status: "active",
      active: true,
      disabled: false,
      createdBy: decoded.uid,
      createdAt: nowIso,
      updatedAt: nowIso
    };

    const dbInstance = getFirestore();
    const batch = dbInstance.batch();
    batch.set(dbInstance.collection("users").doc(staffUser.uid), staffProfile, { merge: true });
    batch.set(dbInstance.collection("staff").doc(staffUser.uid), staffProfile, { merge: true });
    batch.set(dbInstance.collection("user_categories").doc(staffUser.uid), {
      uid: staffUser.uid,
      fullName: name,
      email: cleanEmail,
      role: "staff",
      category: "staff",
      department: department || "",
      accountStatus: "active",
      isActive: true,
      createdAt: nowIso,
      updatedAt: nowIso,
      createdBy: decoded.uid
    }, { merge: true });

    await batch.commit();

    sendJson(res, 201, {
      success: true,
      message: "Staff account successfully registered and activated.",
      uid: staffUser.uid,
      status: "active",
      staff: staffProfile
    });

  } catch (error: any) {
    console.error("Staff registration error:", error);

    sendJson(res, 500, {
      success: false,
      message: error?.message || "Unable to register staff account."
    });
  }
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
      error: 'Access Denied: Only Super Administrators can create staff accounts.'
    });
    return;
  }

  if (!admin.hasServiceAccountCredentials && !process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    sendJson(res, 501, {
      success: false,
      errorCode: 'FIREBASE_ADMIN_UNAVAILABLE',
      error:
        'Firebase Admin service account credentials are not configured in Vercel Environment Variables (FIREBASE_SERVICE_ACCOUNT_JSON or FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY).'
    });
    return;
  }

  let body: CreateStaffBody;
  try {
    body = await readJsonBody<CreateStaffBody>(req);
  } catch (parseErr: any) {
    sendJson(res, 400, {
      success: false,
      errorCode: 'INVALID_JSON',
      error: parseErr?.message || 'Invalid JSON request body.'
    });
    return;
  }

  const cleanEmail = String(body.email || '').trim().toLowerCase();
  const rawPassword = String(body.password || '');
  const fullName = String(body.fullName || body.name || '').trim();
  const phone = String(body.phone || '').trim();
  const role = String(body.role || 'Cashier / Sales Staff').trim();
  const orgId = String(body.organizationId || body.businessId || authCheck.caller.organizationId || 'biz-default').trim();
  const branchId = String(body.branchId || '').trim();
  const department = String(body.department || 'Operations').trim();
  const jobTitle = String(body.jobTitle || role).trim();
  const status = body.status || 'Active';
  const isActive = status === 'Active';

  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    sendJson(res, 400, {
      success: false,
      errorCode: 'auth/invalid-email',
      error: 'A valid staff email address is required.'
    });
    return;
  }

  if (!rawPassword || rawPassword.length < 6) {
    sendJson(res, 400, {
      success: false,
      errorCode: 'auth/weak-password',
      error: 'Password must be at least 6 characters.'
    });
    return;
  }

  if (!fullName) {
    sendJson(res, 400, {
      success: false,
      errorCode: 'MISSING_NAME',
      error: 'Staff full name is required.'
    });
    return;
  }

  // Prevent duplicate Firebase Authentication users
  try {
    const existingAuthUser = await admin.auth.getUserByEmail(cleanEmail);
    if (existingAuthUser) {
      sendJson(res, 409, {
        success: false,
        errorCode: 'auth/email-already-exists',
        error: 'This email address is already registered in Firebase Authentication.'
      });
      return;
    }
  } catch (lookupErr: any) {
    if (lookupErr?.code && lookupErr.code !== 'auth/user-not-found') {
      sendJson(res, 500, {
        success: false,
        errorCode: lookupErr.code,
        error: lookupErr.message || 'Unable to verify email availability in Firebase Authentication.'
      });
      return;
    }
  }

  let createdAuthUser;
  try {
    createdAuthUser = await admin.auth.createUser({
      email: cleanEmail,
      password: rawPassword,
      displayName: fullName,
      emailVerified: true,
      disabled: !isActive
    });
  } catch (authErr: any) {
    const code = authErr?.code || 'FIREBASE_ADMIN_AUTH_ERROR';
    const httpStatus =
      code === 'auth/email-already-exists'
        ? 409
        : code === 'auth/invalid-email' || code === 'auth/weak-password'
        ? 400
        : 500;
    sendJson(res, httpStatus, {
      success: false,
      errorCode: code,
      error: authErr?.message || 'Failed to create staff user in Firebase Authentication.'
    });
    return;
  }

  const staffUid = createdAuthUser.uid;
  const nowIso = new Date().toISOString();
  const assignedPermissions =
    Array.isArray(body.permissions) && body.permissions.length > 0
      ? body.permissions
      : getDefaultPermissionsForRole(role);
  const assignedActionPermissions =
    body.actionPermissions && Object.keys(body.actionPermissions).length > 0
      ? body.actionPermissions
      : getDefaultActionPermissionsForRole(role);

  try {
    await admin.auth.setCustomUserClaims(staffUid, {
      role,
      organizationId: orgId,
      businessId: orgId,
      branchId,
      accountStatus: status
    });
  } catch {
    // Non-fatal custom claims warning; Firestore user_categories remains authoritative
  }

  const cleanStaffProfile = sanitizeForFirestore({
    uid: staffUid,
    id: staffUid,
    firebaseUid: staffUid,
    fullName,
    name: fullName,
    email: cleanEmail,
    phone,
    role,
    branchId,
    department,
    jobTitle,
    organizationId: orgId,
    businessId: orgId,
    permissions: assignedPermissions,
    actionPermissions: assignedActionPermissions,
    status,
    active: isActive,
    authProvider: 'firebase',
    createdBy: authCheck.caller.uid,
    createdByName: authCheck.caller.name,
    createdAt: nowIso,
    updatedAt: nowIso
  });

  const userCategoryDoc = sanitizeForFirestore({
    uid: staffUid,
    fullName,
    email: cleanEmail,
    role,
    category: role,
    department,
    branchId,
    accountStatus: status,
    isActive,
    createdBy: authCheck.caller.uid,
    createdAt: nowIso,
    updatedAt: nowIso
  });

  try {
    const batch = admin.db.batch();
    batch.set(admin.db.collection('user_categories').doc(staffUid), userCategoryDoc, { merge: true });
    batch.set(admin.db.collection('users').doc(staffUid), cleanStaffProfile, { merge: true });
    batch.set(admin.db.collection('staff').doc(staffUid), cleanStaffProfile, { merge: true });
    batch.set(
      admin.db.collection('organizations').doc(orgId).collection('staff').doc(staffUid),
      cleanStaffProfile,
      { merge: true }
    );

    const auditLogId = `aud-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    batch.set(admin.db.collection('organizations').doc(orgId).collection('auditLogs').doc(auditLogId), {
      id: auditLogId,
      organizationId: orgId,
      businessId: orgId,
      branchId,
      action: 'STAFF_REGISTERED',
      module: 'Staff Management',
      recordId: staffUid,
      user: authCheck.caller.name,
      performedBy: authCheck.caller.name,
      performedByUid: authCheck.caller.uid,
      targetUser: `${fullName} (${cleanEmail})`,
      targetUserUid: staffUid,
      description: `Super Admin ${authCheck.caller.name} registered staff ${fullName} (${cleanEmail}) with role "${role}".`,
      timestamp: nowIso
    });

    const sysAuditId = `sys-aud-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    batch.set(admin.db.collection('system_audit_logs').doc(sysAuditId), {
      id: sysAuditId,
      action: 'STAFF_REGISTERED',
      targetUid: staffUid,
      actorUid: authCheck.caller.uid,
      actorEmail: authCheck.caller.email || authCheck.caller.name,
      description: `Registered staff account ${fullName} (${cleanEmail}) with role "${role}" in branch "${branchId || 'HQ'}"`,
      details: { role, branchId, organizationId: orgId, source: 'vercel-serverless' },
      timestamp: nowIso,
      serverTimestamp: FieldValue.serverTimestamp()
    });

    await batch.commit();

    sendJson(res, 201, {
      success: true,
      uid: staffUid,
      staff: cleanStaffProfile,
      userCategory: userCategoryDoc,
      message: `Staff account ${fullName} (${cleanEmail}) created in Firebase Authentication and synced to Firestore.`
    });
  } catch (fsErr: any) {
    // Attempt rollback so partial failures never leave orphaned Auth users without Firestore profile
    let rolledBack = false;
    try {
      await admin.auth.deleteUser(staffUid);
      rolledBack = true;
    } catch {
      rolledBack = false;
    }

    sendJson(res, 500, {
      success: false,
      uid: rolledBack ? undefined : staffUid,
      rolledBack,
      errorCode: 'FIRESTORE_SYNC_FAILED',
      error: rolledBack
        ? `Firestore profile sync failed (${fsErr?.message || 'write error'}). Firebase Authentication user creation was rolled back cleanly.`
        : `Firebase Auth account created (UID: ${staffUid}), but Firestore user_categories sync failed: ${fsErr?.message || 'write error'}. Run Reconciliation to repair.`
    });
  }
}
