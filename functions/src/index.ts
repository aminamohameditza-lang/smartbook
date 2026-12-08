import { onCall, onRequest, HttpsError } from 'firebase-functions/v2/https';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth, UserRecord } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

// Initialize Firebase Admin SDK if not already initialized
if (!getApps().length) {
  initializeApp();
}

const FIRESTORE_DATABASE_ID =
  (process.env.FIREBASE_DATABASE_ID || '').trim() ||
  'ai-studio-nexuserptanzania-51b09b5c-997c-4ccc-b3c4-541d56911fe6';

const auth = getAuth();
const db =
  FIRESTORE_DATABASE_ID && FIRESTORE_DATABASE_ID !== '(default)'
    ? getFirestore(FIRESTORE_DATABASE_ID)
    : getFirestore();

export type PermissionKey =
  | 'dashboard'
  | 'sales'
  | 'orders'
  | 'payments'
  | 'expenses'
  | 'products'
  | 'inventory'
  | 'customers'
  | 'suppliers'
  | 'reports'
  | 'scanner'
  | 'staff'
  | 'branches'
  | 'audit'
  | 'settings'
  | 'discounts'
  | 'sms'
  | 'tasks';

export type PermissionAction =
  | 'view'
  | 'create'
  | 'edit'
  | 'delete'
  | 'approve'
  | 'export'
  | 'print'
  | 'manage';

export function getDefaultPermissionsForRole(role: string): PermissionKey[] {
  switch (role) {
    case 'Super Administrator':
      return [
        'dashboard', 'sales', 'orders', 'payments', 'expenses',
        'products', 'inventory', 'customers', 'suppliers', 'reports',
        'scanner', 'staff', 'branches', 'audit', 'sms', 'tasks', 'settings', 'discounts'
      ];
    case 'General Manager':
      return [
        'dashboard', 'sales', 'orders', 'payments', 'expenses',
        'products', 'inventory', 'customers', 'suppliers', 'reports',
        'scanner', 'staff', 'branches', 'audit', 'sms', 'tasks', 'discounts'
      ];
    case 'Accountant':
      return ['dashboard', 'orders', 'payments', 'expenses', 'reports', 'audit', 'tasks'];
    case 'Sales Manager':
      return ['dashboard', 'sales', 'orders', 'payments', 'customers', 'reports', 'scanner', 'discounts', 'tasks'];
    case 'Cashier / Sales Staff':
      return ['dashboard', 'sales', 'orders', 'payments', 'customers', 'scanner', 'tasks'];
    case 'Inventory Manager':
      return ['dashboard', 'inventory', 'products', 'suppliers', 'reports', 'scanner', 'tasks'];
    case 'Storekeeper':
    case 'Stock Keeper':
      return ['dashboard', 'inventory', 'products', 'suppliers', 'scanner', 'tasks'];
    case 'Human Resource Manager':
      return ['dashboard', 'staff', 'audit', 'tasks', 'sms'];
    case 'HR Staff':
      return ['dashboard', 'staff', 'tasks'];
    case 'Customer Support':
      return ['dashboard', 'customers', 'orders', 'sms', 'tasks'];
    case 'Operations Manager':
      return ['dashboard', 'branches', 'inventory', 'suppliers', 'reports', 'tasks'];
    case 'Receptionist':
      return ['dashboard', 'customers', 'tasks'];
    default:
      return ['dashboard', 'sales', 'orders', 'tasks'];
  }
}

export function getDefaultActionPermissionsForRole(role: string): Record<string, PermissionAction[]> {
  const mods = getDefaultPermissionsForRole(role);
  const actionsByRole: PermissionAction[] =
    role === 'Super Administrator' || role === 'General Manager'
      ? ['view', 'create', 'edit', 'delete', 'approve', 'export', 'print', 'manage']
      : role === 'Sales Manager' || role === 'Accountant'
      ? ['view', 'create', 'edit', 'approve', 'export', 'print']
      : role === 'Operations Manager' || role === 'Inventory Manager'
      ? ['view', 'create', 'edit', 'export', 'print']
      : role === 'Human Resource Manager'
      ? ['view', 'create', 'edit', 'approve', 'export']
      : ['view', 'create', 'print'];
  const result: Record<string, PermissionAction[]> = {};
  for (const m of mods) {
    result[m] = [...actionsByRole];
  }
  return result;
}

export interface CreateStaffRequestData {
  email: string;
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
  permissions?: PermissionKey[];
  actionPermissions?: Record<string, PermissionAction[]>;
  status?: 'Active' | 'Suspended' | 'Disabled' | 'Inactive';
}

/**
 * Helper to verify that the calling user is authenticated and has Super Administrator role.
 */
async function verifySuperAdminCaller(callerUid: string, tokenClaims?: Record<string, any>): Promise<{
  isSuperAdmin: boolean;
  callerName: string;
  callerEmail: string;
  callerOrgId: string;
}> {
  const claimEmail = String(tokenClaims?.email || '').trim().toLowerCase();
  if (
    tokenClaims?.role === 'Super Administrator' ||
    (claimEmail === 'aminamohameditza@gmail.com' && tokenClaims?.email_verified === true)
  ) {
    return {
      isSuperAdmin: true,
      callerName: tokenClaims?.name || claimEmail || 'Super Administrator',
      callerEmail: claimEmail || 'aminamohameditza@gmail.com',
      callerOrgId: tokenClaims?.organizationId || tokenClaims?.businessId || 'biz-default'
    };
  }

  // Check /user_categories/{callerUid} in Firestore
  try {
    const catDoc = await db.collection('user_categories').doc(callerUid).get();
    if (catDoc.exists) {
      const data = catDoc.data() || {};
      const role = String(data.role || data.category || '');
      if (
        (role === 'Super Administrator' || role === 'Super Admin' || role === 'super_admin') &&
        data.isActive !== false &&
        data.accountStatus !== 'Suspended' &&
        data.accountStatus !== 'Disabled'
      ) {
        return {
          isSuperAdmin: true,
          callerName: data.fullName || data.name || data.email || 'Super Administrator',
          callerEmail: String(data.email || claimEmail || '').toLowerCase(),
          callerOrgId: data.organizationId || data.businessId || 'biz-default'
        };
      }
    }
  } catch (e) {
    console.warn('[CloudFunction] user_categories check warning:', e);
  }

  // Check /users/{callerUid} in Firestore
  try {
    const userDoc = await db.collection('users').doc(callerUid).get();
    if (userDoc.exists) {
      const data = userDoc.data() || {};
      if (data.role === 'Super Administrator' && data.active !== false && data.status !== 'Suspended' && data.status !== 'Disabled') {
        return {
          isSuperAdmin: true,
          callerName: data.name || data.fullName || data.email || 'Super Administrator',
          callerEmail: String(data.email || claimEmail || '').toLowerCase(),
          callerOrgId: data.organizationId || data.businessId || 'biz-default'
        };
      }
    }
  } catch (e) {
    console.warn('[CloudFunction] users check warning:', e);
  }

  // Check /staff/{callerUid} in Firestore
  try {
    const staffDoc = await db.collection('staff').doc(callerUid).get();
    if (staffDoc.exists) {
      const data = staffDoc.data() || {};
      if (data.role === 'Super Administrator' && data.active !== false) {
        return {
          isSuperAdmin: true,
          callerName: data.name || data.fullName || data.email || 'Super Administrator',
          callerEmail: String(data.email || claimEmail || '').toLowerCase(),
          callerOrgId: data.organizationId || data.businessId || 'biz-default'
        };
      }
    }
  } catch (e) {
    console.warn('[CloudFunction] staff check warning:', e);
  }

  return {
    isSuperAdmin: false,
    callerName: '',
    callerEmail: '',
    callerOrgId: ''
  };
}

/**
 * Core business logic to create a new staff account in Firebase Authentication
 * and concurrently create their initial document in the 'staff' collection with default permissions.
 *
 * CRITICAL GUARANTEE:
 * Because this executes server-side in a Cloud Function / Admin SDK context,
 * the Super Administrator's client-side session is NEVER replaced or logged out.
 */
export async function executeCreateStaffAccount(
  data: CreateStaffRequestData,
  callerUid: string,
  callerName: string,
  callerOrgId: string,
  callerEmail: string = ''
) {
  const cleanEmail = (data.email || '').trim().toLowerCase();
  const rawPassword = data.password || '';
  const fullName = (data.fullName || data.name || '').trim();
  const phone = (data.phone || '').trim();
  const role = data.role || 'Cashier / Sales Staff';
  const orgId = data.organizationId || data.businessId || callerOrgId || 'biz-default';
  const branchId = data.branchId || '';
  const department = data.department || 'Operations';
  const jobTitle = data.jobTitle || role;
  const status = data.status || 'Active';
  const isActive = status === 'Active';

  // 1. Validation
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new HttpsError(
      'invalid-argument',
      'A valid email address is required for the staff account.'
    );
  }
  if (!rawPassword || rawPassword.length < 6) {
    throw new HttpsError(
      'invalid-argument',
      'A password of at least 6 characters is required for the staff account.'
    );
  }
  if (!fullName) {
    throw new HttpsError(
      'invalid-argument',
      'Full Name is required for the staff account.'
    );
  }

  // 2. Check for duplicate email in Firebase Auth
  try {
    const existing = await auth.getUserByEmail(cleanEmail);
    if (existing) {
      throw new HttpsError(
        'already-exists',
        'This email address is already registered in Firebase Authentication.'
      );
    }
  } catch (err: any) {
    if (err.code !== 'auth/user-not-found') {
      if (err instanceof HttpsError) throw err;
    }
  }

  // 3. Create user in Firebase Authentication using Firebase Admin SDK
  let userRecord: UserRecord;
  try {
    userRecord = await auth.createUser({
      email: cleanEmail,
      password: rawPassword,
      displayName: fullName,
      phoneNumber: phone.startsWith('+') ? phone : undefined,
      emailVerified: true,
      disabled: !isActive
    });
  } catch (authErr: any) {
    console.error('[CloudFunction] auth.createUser error:', authErr);
    if (authErr.code === 'auth/email-already-exists') {
      throw new HttpsError(
        'already-exists',
        'This email address is already registered in Firebase Authentication.'
      );
    }
    throw new HttpsError(
      'internal',
      authErr.message || 'Failed to create staff user in Firebase Authentication.'
    );
  }

  const staffUid = userRecord.uid;
  const nowIso = new Date().toISOString();

  // Set authoritative RBAC custom claims on the Firebase Auth user
  try {
    await auth.setCustomUserClaims(staffUid, {
      role,
      organizationId: orgId,
      businessId: orgId,
      branchId,
      accountStatus: status
    });
  } catch (claimsErr: any) {
    console.warn('[CloudFunction] setCustomUserClaims warning:', claimsErr?.message || claimsErr);
  }

  // 4. Resolve Default Permissions and Action Permissions
  const assignedPermissions: PermissionKey[] =
    Array.isArray(data.permissions) && data.permissions.length > 0
      ? data.permissions
      : getDefaultPermissionsForRole(role);

  const assignedActionPermissions: Record<string, PermissionAction[]> =
    data.actionPermissions && Object.keys(data.actionPermissions).length > 0
      ? data.actionPermissions
      : getDefaultActionPermissionsForRole(role);

  // 5. Initial document in 'staff' collection (NO plaintext passwords or hashes!)
  const initialStaffDoc = {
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
    createdBy: callerUid,
    createdByName: callerName || 'Super Administrator',
    createdAt: nowIso,
    updatedAt: nowIso
  };

  const userCategoryDoc = {
    uid: staffUid,
    fullName,
    email: cleanEmail,
    role,
    category: role,
    department,
    branchId,
    accountStatus: status,
    createdAt: nowIso,
    updatedAt: nowIso,
    createdBy: callerUid,
    isActive
  };

  // 6. Atomically write initial documents across all Firestore identity & audit collections
  const batch = db.batch();

  // 6a. Primary /staff/{staffUid}
  batch.set(db.collection('staff').doc(staffUid), initialStaffDoc, { merge: true });

  // 6b. /organizations/{orgId}/staff/{staffUid}
  batch.set(
    db.collection('organizations').doc(orgId).collection('staff').doc(staffUid),
    initialStaffDoc,
    { merge: true }
  );

  // 6c. /users/{staffUid}
  batch.set(
    db.collection('users').doc(staffUid),
    {
      id: staffUid,
      uid: staffUid,
      firebaseUid: staffUid,
      email: cleanEmail,
      name: fullName,
      role,
      branchId,
      department,
      jobTitle,
      organizationId: orgId,
      businessId: orgId,
      phone,
      permissions: assignedPermissions,
      actionPermissions: assignedActionPermissions,
      status,
      active: isActive,
      authProvider: 'firebase',
      createdBy: callerUid,
      createdAt: nowIso,
      updatedAt: nowIso
    },
    { merge: true }
  );

  // 6d. /user_categories/{staffUid} (CRITICAL for staff login & role hydration)
  batch.set(db.collection('user_categories').doc(staffUid), userCategoryDoc, { merge: true });

  // 6e. Immutable Audit Log in /organizations/{orgId}/auditLogs
  const auditLogId = `aud-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  batch.set(
    db.collection('organizations').doc(orgId).collection('auditLogs').doc(auditLogId),
    {
      id: auditLogId,
      organizationId: orgId,
      businessId: orgId,
      branchId,
      action: 'STAFF_REGISTERED',
      module: 'Staff Management',
      recordId: staffUid,
      user: callerName || 'Super Administrator',
      performedBy: callerName || 'Super Administrator',
      performedByUid: callerUid,
      targetUser: `${fullName} (${cleanEmail})`,
      targetUserUid: staffUid,
      description: `Super Admin ${callerName || 'Super Admin'} registered new staff account ${fullName} (${cleanEmail}) with role "${role}" and ${assignedPermissions.length} permissions via Cloud Function.`,
      timestamp: nowIso
    }
  );

  // 6f. System-wide immutable audit log in /system_audit_logs
  const sysAuditId = `sys-aud-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  batch.set(db.collection('system_audit_logs').doc(sysAuditId), {
    id: sysAuditId,
    action: 'STAFF_REGISTERED',
    targetUid: staffUid,
    actorUid: callerUid,
    actorEmail: callerEmail || callerName || 'Super Administrator',
    description: `Registered staff account ${fullName} (${cleanEmail}) with role "${role}" in branch "${branchId || 'HQ'}"`,
    details: { role, branchId, organizationId: orgId },
    timestamp: nowIso
  });

  await batch.commit();

  console.info('[CloudFunction] Successfully registered staff user:', {
    uid: staffUid,
    email: cleanEmail,
    role,
    organizationId: orgId
  });

  return {
    success: true,
    uid: staffUid,
    staff: initialStaffDoc,
    userCategory: userCategoryDoc,
    message: `Staff account ${fullName} (${cleanEmail}) successfully created with role "${role}".`
  };
}

/**
 * Reconciles Firebase Authentication users against Firestore user_categories/{uid} and users/{uid}.
 */
export async function executeReconcileUserIdentities(
  callerUid: string,
  callerEmail: string,
  orgId: string
) {
  const authUsers: UserRecord[] = [];
  let pageToken: string | undefined;
  do {
    const page = await auth.listUsers(1000, pageToken);
    authUsers.push(...page.users);
    pageToken = page.pageToken;
  } while (pageToken);

  const [catSnap, usersSnap] = await Promise.all([
    db.collection('user_categories').get(),
    db.collection('users').get()
  ]);

  const catMap = new Map<string, Record<string, any>>();
  catSnap.forEach(d => catMap.set(d.id, d.data()));

  const usersMap = new Map<string, Record<string, any>>();
  usersSnap.forEach(d => usersMap.set(d.id, d.data()));

  const authUidSet = new Set(authUsers.map(u => u.uid));
  const missingUserCategories: Array<{ uid: string; email: string }> = [];
  const uidMismatches: Array<{ docId: string; storedUid?: string; email?: string }> = [];
  const orphanUserCategories: Array<{ docId: string; email?: string }> = [];
  let backfilledCount = 0;

  const nowIso = new Date().toISOString();
  const batch = db.batch();
  let batchOps = 0;

  for (const authUser of authUsers) {
    const existingCat = catMap.get(authUser.uid);
    const existingUser = usersMap.get(authUser.uid);
    const email = (authUser.email || '').trim().toLowerCase();

    if (existingCat) {
      if (existingCat.uid && existingCat.uid !== authUser.uid) {
        uidMismatches.push({ docId: authUser.uid, storedUid: existingCat.uid, email });
      }
      continue;
    }

    missingUserCategories.push({ uid: authUser.uid, email });
    // Safely backfill non-privileged user_categories record (or existing verified profile role)
    const candidateRole =
      existingUser?.role && existingUser.role !== 'Super Administrator'
        ? existingUser.role
        : email === 'aminamohameditza@gmail.com' && authUser.emailVerified
        ? 'Super Administrator'
        : 'Cashier / Sales Staff';

    if (batchOps < 450) {
      batch.set(
        db.collection('user_categories').doc(authUser.uid),
        {
          uid: authUser.uid,
          fullName: existingUser?.name || authUser.displayName || email.split('@')[0] || 'Staff Member',
          email,
          role: candidateRole,
          category: candidateRole,
          department: existingUser?.department || 'Operations',
          branchId: existingUser?.branchId || '',
          accountStatus: authUser.disabled ? 'Disabled' : (existingUser?.status || 'Active'),
          createdAt: existingUser?.createdAt || nowIso,
          updatedAt: nowIso,
          createdBy: callerUid,
          isActive: !authUser.disabled && existingUser?.active !== false
        },
        { merge: true }
      );
      batchOps++;
      backfilledCount++;
    }
  }

  for (const [docId, data] of catMap.entries()) {
    if (!authUidSet.has(docId)) {
      orphanUserCategories.push({ docId, email: data.email });
    } else if (data.uid !== docId) {
      uidMismatches.push({ docId, storedUid: data.uid, email: data.email });
    }
  }

  const sysAuditId = `sys-aud-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  batch.set(db.collection('system_audit_logs').doc(sysAuditId), {
    id: sysAuditId,
    action: 'RECONCILE_USER_IDENTITIES',
    targetUid: callerUid,
    actorUid: callerUid,
    actorEmail: callerEmail || 'Super Administrator',
    description: `Admin SDK identity audit: ${authUsers.length} Auth users, ${backfilledCount} missing user_categories backfilled, ${uidMismatches.length} UID mismatches, ${orphanUserCategories.length} orphan docs.`,
    details: { organizationId: orgId, authCount: authUsers.length, backfilledCount, uidMismatchesCount: uidMismatches.length },
    timestamp: nowIso
  });

  await batch.commit();

  return {
    success: true,
    authCount: authUsers.length,
    userCategoriesCount: catSnap.size,
    backfilledCount,
    missingUserCategories,
    uidMismatches,
    orphanUserCategories
  };
}

/**
 * Callable Firebase Cloud Function: createStaffAccount
 */
export const createStaffAccount = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError(
      'unauthenticated',
      'Authentication required. You must be signed in as a Super Administrator to create staff accounts.'
    );
  }

  const callerUid = request.auth.uid;
  const { isSuperAdmin, callerName, callerEmail, callerOrgId } = await verifySuperAdminCaller(
    callerUid,
    request.auth.token
  );

  if (!isSuperAdmin) {
    throw new HttpsError(
      'permission-denied',
      'Access Denied: Only Super Administrators can create staff accounts.'
    );
  }

  return await executeCreateStaffAccount(
    request.data || {},
    callerUid,
    callerName,
    callerOrgId,
    callerEmail
  );
});

/**
 * Standard HTTP Firebase Cloud Function endpoint: createStaffAccountHttp
 */
export const createStaffAccountHttp = onRequest(async (req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-user-id');
  res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');

  if (req.method === 'OPTIONS') {
    res.status(204).send('');
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ success: false, error: 'Method Not Allowed' });
    return;
  }

  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';

    if (!token) {
      res.status(401).json({
        success: false,
        error: 'Authentication required. Missing Bearer ID token.'
      });
      return;
    }

    const decodedToken = await auth.verifyIdToken(token);
    const callerUid = decodedToken.uid;

    const { isSuperAdmin, callerName, callerEmail, callerOrgId } = await verifySuperAdminCaller(
      callerUid,
      decodedToken
    );

    if (!isSuperAdmin) {
      res.status(403).json({
        success: false,
        error: 'Access Denied: Only Super Administrators can create staff accounts.'
      });
      return;
    }

    const result = await executeCreateStaffAccount(
      req.body || {},
      callerUid,
      callerName,
      callerOrgId,
      callerEmail
    );

    res.status(201).json(result);
  } catch (err: any) {
    console.error('[CloudFunction:HTTP] Error:', err);
    const status = err instanceof HttpsError
      ? err.httpErrorCode.status
      : 500;
    res.status(status).json({
      success: false,
      error: err.message || 'Server error creating staff account'
    });
  }
});

/**
 * Callable Firebase Cloud Function: reconcileUserIdentities
 */
export const reconcileUserIdentities = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Authentication required.');
  }

  const callerUid = request.auth.uid;
  const { isSuperAdmin, callerEmail, callerOrgId } = await verifySuperAdminCaller(
    callerUid,
    request.auth.token
  );

  if (!isSuperAdmin) {
    throw new HttpsError('permission-denied', 'Only Super Administrators can reconcile user identities.');
  }

  return await executeReconcileUserIdentities(callerUid, callerEmail, callerOrgId);
});

/**
 * HTTP Cloud Function: reconcileUserIdentitiesHttp
 */
export const reconcileUserIdentitiesHttp = onRequest(async (req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-user-id');
  res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');

  if (req.method === 'OPTIONS') {
    res.status(204).send('');
    return;
  }
  if (req.method !== 'POST') {
    res.status(405).json({ success: false, error: 'Method Not Allowed' });
    return;
  }

  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    if (!token) {
      res.status(401).json({ success: false, error: 'Missing Bearer ID token.' });
      return;
    }
    const decoded = await auth.verifyIdToken(token);
    const { isSuperAdmin, callerEmail, callerOrgId } = await verifySuperAdminCaller(decoded.uid, decoded);
    if (!isSuperAdmin) {
      res.status(403).json({ success: false, error: 'Access Denied.' });
      return;
    }
    const result = await executeReconcileUserIdentities(decoded.uid, callerEmail, callerOrgId);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Reconciliation failed' });
  }
});
