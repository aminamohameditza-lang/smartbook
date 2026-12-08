import {
  applyCors,
  getDefaultActionPermissionsForRole,
  getDefaultPermissionsForRole,
  getVercelFirebaseAdmin,
  sanitizeForFirestore,
  sendJson,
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

  const authHeader = String(req.headers.authorization || '').trim();
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    sendJson(res, 401, {
      success: false,
      errorCode: 'UNAUTHENTICATED',
      error: 'Authentication required. Missing Firebase ID Bearer token.'
    });
    return;
  }

  let decoded;
  try {
    decoded = await admin.auth.verifyIdToken(token);
  } catch (err: any) {
    sendJson(res, 401, {
      success: false,
      errorCode: err?.code || 'INVALID_TOKEN',
      error:
        err?.code === 'auth/id-token-expired'
          ? 'Your session has expired. Please sign in again.'
          : 'Invalid Firebase authentication token.'
    });
    return;
  }

  const uid = decoded.uid;
  const email = String(decoded.email || '').trim().toLowerCase();
  const isBootstrapAdmin = email === 'aminamohameditza@gmail.com';
  const nowIso = new Date().toISOString();

  if (!admin.hasServiceAccountCredentials && !process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    if (isBootstrapAdmin) {
      const fullName = String(decoded.name || 'Amina Mohamed').trim().slice(0, 160);
      sendJson(res, 200, {
        success: true,
        userCategory: {
          uid,
          fullName,
          email,
          role: 'Super Administrator',
          category: 'Super Administrator',
          department: 'Executive Management',
          branchId: '',
          accountStatus: 'Active',
          createdAt: nowIso,
          updatedAt: nowIso,
          createdBy: uid,
          isActive: true
        },
        profile: {
          uid,
          id: uid,
          email,
          name: fullName,
          role: 'Super Administrator',
          permissions: getDefaultPermissionsForRole('Super Administrator'),
          actionPermissions: getDefaultActionPermissionsForRole('Super Administrator'),
          status: 'Active',
          active: true
        }
      });
      return;
    }

    sendJson(res, 501, {
      success: false,
      errorCode: 'FIREBASE_ADMIN_UNAVAILABLE',
      error: 'Firebase Admin service account credentials are not configured.'
    });
    return;
  }

  try {
    const [catSnap, staffSnap, userSnap] = await Promise.all([
      admin.db.collection('user_categories').doc(uid).get().catch(() => null),
      admin.db.collection('staff').doc(uid).get().catch(() => null),
      admin.db.collection('users').doc(uid).get().catch(() => null)
    ]);

    let catData = catSnap?.exists ? (catSnap.data() || null) : null;
    let staffData = staffSnap?.exists ? (staffSnap.data() || null) : null;
    let userData = userSnap?.exists ? (userSnap.data() || null) : null;

    // Fallback email lookup in staff/users when account was created before UID parity
    if (!catData && !staffData && !userData && email) {
      const [staffByEmail, usersByEmail] = await Promise.all([
        admin.db.collection('staff').where('email', '==', email).limit(1).get().catch(() => null),
        admin.db.collection('users').where('email', '==', email).limit(1).get().catch(() => null)
      ]);
      if (staffByEmail && !staffByEmail.empty) {
        staffData = staffByEmail.docs[0].data() || null;
      }
      if (usersByEmail && !usersByEmail.empty) {
        userData = usersByEmail.docs[0].data() || null;
      }
    }

    const merged = { ...(userData || {}), ...(staffData || {}), ...(catData || {}) };
    const hasProvisionedRecord = Boolean(catData || staffData || (userData && userData.role) || isBootstrapAdmin);

    if (!hasProvisionedRecord) {
      sendJson(res, 404, {
        success: false,
        errorCode: 'MISSING_USER_CATEGORY',
        error: 'Your staff account profile is missing from user_categories. Please contact your Super Administrator.'
      });
      return;
    }

    const effectiveStatus = String(catData?.accountStatus || merged.status || 'Active');
    const isActive =
      catData?.isActive !== undefined
        ? Boolean(catData.isActive)
        : merged.active !== undefined
        ? Boolean(merged.active)
        : effectiveStatus === 'Active';

    if (
      !isActive ||
      effectiveStatus === 'Suspended' ||
      effectiveStatus === 'Disabled' ||
      effectiveStatus === 'Terminated' ||
      effectiveStatus === 'Inactive'
    ) {
      sendJson(res, 403, {
        success: false,
        errorCode: `ACCOUNT_${effectiveStatus.toUpperCase()}`,
        error: 'Your account is inactive or suspended. Please contact your Super Administrator.'
      });
      return;
    }

    const resolvedRole = String(
      catData?.role ||
        catData?.category ||
        merged.role ||
        (isBootstrapAdmin ? 'Super Administrator' : 'Cashier / Sales Staff')
    ).trim();
    const resolvedOrgId = String(
      catData?.organizationId ||
        catData?.businessId ||
        merged.organizationId ||
        merged.businessId ||
        `biz-${uid.slice(0, 8)}`
    ).trim();
    const resolvedBranchId = String(catData?.branchId || merged.branchId || '').trim();
    const resolvedFullName = String(
      catData?.fullName || merged.fullName || merged.name || decoded.name || (email ? email.split('@')[0] : 'Staff Member')
    )
      .trim()
      .slice(0, 160);
    const resolvedDepartment = String(
      catData?.department ||
        merged.department ||
        (resolvedRole === 'Super Administrator' ? 'Executive Management' : 'Operations')
    )
      .trim()
      .slice(0, 120);
    const resolvedCreatedAt = String(catData?.createdAt || merged.createdAt || nowIso);

    if (!catData) {
      catData = sanitizeForFirestore({
        uid,
        fullName: resolvedFullName || 'Staff Member',
        email,
        role: resolvedRole,
        category: resolvedRole,
        department: resolvedDepartment,
        branchId: resolvedBranchId,
        organizationId: resolvedOrgId,
        businessId: resolvedOrgId,
        accountStatus: 'Active',
        createdAt: resolvedCreatedAt,
        updatedAt: nowIso,
        createdBy: String(merged.createdBy || uid),
        isActive: true
      });
      await admin.db.collection('user_categories').doc(uid).set(catData, { merge: true }).catch(() => {});
    }

    sendJson(res, 200, {
      success: true,
      userCategory: catData,
      profile: sanitizeForFirestore({
        id: merged.id || uid,
        uid,
        firebaseUid: uid,
        email,
        name: resolvedFullName,
        fullName: resolvedFullName,
        role: resolvedRole,
        department: resolvedDepartment,
        branchId: resolvedBranchId,
        organizationId: resolvedOrgId,
        businessId: resolvedOrgId,
        permissions: Array.isArray(merged.permissions) && merged.permissions.length > 0
          ? merged.permissions
          : getDefaultPermissionsForRole(resolvedRole),
        actionPermissions:
          merged.actionPermissions && Object.keys(merged.actionPermissions).length > 0
            ? merged.actionPermissions
            : getDefaultActionPermissionsForRole(resolvedRole),
        status: 'Active',
        active: true,
        createdAt: resolvedCreatedAt
      })
    });
  } catch (err: any) {
    sendJson(res, 500, {
      success: false,
      errorCode: 'ENSURE_USER_CATEGORY_FAILED',
      error: err?.message || 'Unable to verify or provision user_categories profile.'
    });
  }
}
