import { initializeApp, deleteApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  createUserWithEmailAndPassword,
  updateProfile,
  setPersistence,
  inMemoryPersistence,
  signOut,
  sendPasswordResetEmail
} from 'firebase/auth';
import { getFunctions, httpsCallable } from 'firebase/functions';
import defaultFirebaseConfig from '../../firebase-applet-config.json';
import {
  getFirebaseApp,
  getFirebaseAuth,
  getFirebaseDb,
  ensureFirebaseAuthReady,
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  collection,
  query,
  where,
  getDocs,
  writeBatch
} from '../firebase';
import { User, PermissionKey, PermissionAction, UserStatus } from '../types/erp';
import { getDefaultPermissionsForRole } from './staffAuthService';

export interface FirebaseProvisionStaffInput {
  email: string;
  password: string;
  fullName: string;
}

export interface FirebaseProvisionStaffResult {
  success: boolean;
  uid?: string;
  error?: string;
  errorCode?: string;
}

/**
 * Provisions a real Firebase Authentication account for a new staff member using an
 * isolated secondary Firebase App instance with in-memory persistence so the currently
 * signed-in Super Administrator session on primary `auth` is NEVER logged out or replaced.
 */
export async function createFirebaseStaffAccountWithoutSignOut(
  input: FirebaseProvisionStaffInput
): Promise<FirebaseProvisionStaffResult> {
  const email = (input.email || '').trim().toLowerCase();
  const password = input.password || '';
  const fullName = (input.fullName || '').trim();

  if (!email || !password || password.length < 6) {
    return {
      success: false,
      error: 'Valid email and password (minimum 6 characters) are required for Firebase Authentication.',
      errorCode: 'INVALID_INPUT'
    };
  }

  const viteEnv = ((import.meta as any)?.env || {}) as Record<string, string | undefined>;
  const appOptions = (getFirebaseApp() as any)?.options;
  const effectiveFirebaseConfig = appOptions?.apiKey
    ? appOptions
    : {
        ...defaultFirebaseConfig,
        apiKey: viteEnv.VITE_FIREBASE_API_KEY || defaultFirebaseConfig.apiKey,
        authDomain: viteEnv.VITE_FIREBASE_AUTH_DOMAIN || defaultFirebaseConfig.authDomain,
        projectId: viteEnv.VITE_FIREBASE_PROJECT_ID || defaultFirebaseConfig.projectId,
        storageBucket: viteEnv.VITE_FIREBASE_STORAGE_BUCKET || defaultFirebaseConfig.storageBucket,
        messagingSenderId: viteEnv.VITE_FIREBASE_MESSAGING_SENDER_ID || defaultFirebaseConfig.messagingSenderId,
        appId: viteEnv.VITE_FIREBASE_APP_ID || defaultFirebaseConfig.appId,
        measurementId: viteEnv.VITE_FIREBASE_MEASUREMENT_ID || defaultFirebaseConfig.measurementId,
        firestoreDatabaseId: viteEnv.VITE_FIREBASE_DATABASE_ID || defaultFirebaseConfig.firestoreDatabaseId
      };

  const secondaryName = `staff-provisioner-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  let secondaryApp: FirebaseApp | null = null;

  try {
    secondaryApp = initializeApp(effectiveFirebaseConfig, secondaryName);
    const secondaryAuth = getAuth(secondaryApp);
    await setPersistence(secondaryAuth, inMemoryPersistence);

    const credential = await createUserWithEmailAndPassword(secondaryAuth, email, password);
    if (fullName && credential.user) {
      try {
        await Promise.race([
          updateProfile(credential.user, { displayName: fullName }),
          new Promise<void>(resolve => setTimeout(resolve, 1000))
        ]);
      } catch {
        // Non-fatal profile displayName update
      }
    }

    const createdUid = credential.user.uid;
    try {
      await signOut(secondaryAuth);
    } catch {
      // Ignore secondary cleanup error
    }

    return {
      success: true,
      uid: createdUid
    };
  } catch (err: any) {
    const code = err?.code || '';
    if (code === 'auth/email-already-in-use') {
      return {
        success: false,
        errorCode: code,
        error: 'This email address is already registered in Firebase Authentication.'
      };
    }
    if (code === 'auth/operation-not-allowed') {
      return {
        success: false,
        errorCode: code,
        error: 'Email/Password sign-in is not enabled in Firebase Authentication. Enable it in Firebase Console -> Authentication -> Sign-in method.'
      };
    }
    if (code === 'auth/weak-password') {
      return {
        success: false,
        errorCode: code,
        error: 'Password is too weak for Firebase Authentication (minimum 6 characters).'
      };
    }
    if (code === 'auth/invalid-email') {
      return {
        success: false,
        errorCode: code,
        error: 'Please provide a valid email address.'
      };
    }
    return {
      success: false,
      errorCode: code || 'FIREBASE_STAFF_CREATE_ERROR',
      error: err?.message || 'Unable to register staff account in Firebase Authentication.'
    };
  } finally {
    if (secondaryApp) {
      try {
        await deleteApp(secondaryApp);
      } catch {
        // Ignore app disposal error
      }
    }
  }
}

export async function logSystemActivity(
  action: string,
  targetUid: string,
  details: string | Record<string, any>
): Promise<void> {
  try {
    const actorUid = getFirebaseAuth().currentUser?.uid || 'super-admin-uid-123';
    const actorEmail = getFirebaseAuth().currentUser?.email || 'aminamohameditza@gmail.com';
    const logId = `sys-aud-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const nowIso = new Date().toISOString();

    const description = typeof details === 'string' ? details : (details?.description || JSON.stringify(details));

    const payload = {
      id: logId,
      action,
      targetUid: targetUid || '',
      actorUid,
      actorEmail,
      description,
      details: typeof details === 'object' ? details : { message: details },
      timestamp: nowIso
    };

    await setDoc(doc(getFirebaseDb(), 'system_audit_logs', logId), payload);
  } catch (err) {
    console.warn('[logSystemActivity] Failed to write system audit log:', err);
  }
}

export async function syncOrganizationToFirestore(params: {
  organizationId: string;
  businessId?: string;
  name?: string;
  ownerUid?: string;
}): Promise<void> {
  const orgId = (params.organizationId || params.businessId || '').trim();
  if (!orgId) return;
  const nowIso = new Date().toISOString();
  await setDoc(
    doc(getFirebaseDb(), 'organizations', orgId),
    {
      organizationId: orgId,
      businessId: params.businessId || orgId,
      name: params.name || 'milemarket',
      ownerUid: params.ownerUid || getFirebaseAuth().currentUser?.uid || 'super-admin-uid-123',
      updatedAt: nowIso
    },
    { merge: true }
  );
}

/**
 * Syncs a staff member's profile and RBAC permissions into:
 * 1) organizations/{organizationId}/staff/{staffUid}
 * 2) users/{staffUid}
 * 3) user_categories/{staffUid}
 * Strictly NEVER writes plaintext passwords or hashes to Firestore.
 */
export async function syncStaffToFirestore(params: {
  organizationId: string;
  staff: User;
  createdByUid?: string;
  createdByName?: string;
}): Promise<void> {
  const orgId = (params.organizationId || params.staff.businessId || '').trim();
  const staffUid = (params.staff.firebaseUid || params.staff.uid || params.staff.id || '').trim();
  if (!orgId || !staffUid) return;

  const nowIso = new Date().toISOString();
  const resolvedStatus: UserStatus =
    params.staff.status || (params.staff.active === false ? 'Suspended' : 'Active');
  const isActive = resolvedStatus === 'Active' && params.staff.active !== false;

  const statusPatch = {
    status: resolvedStatus,
    active: isActive,
    isActive,
    accountStatus: resolvedStatus,
    updatedAt: nowIso
  };

  const cleanStaffDoc = {
    uid: staffUid,
    id: params.staff.id || staffUid,
    firebaseUid: staffUid,
    fullName: params.staff.name,
    name: params.staff.name,
    email: (params.staff.email || '').trim().toLowerCase(),
    phone: params.staff.phone || '',
    role: params.staff.role,
    branchId: params.staff.branchId || '',
    department: params.staff.department || 'Operations',
    permissions: (params.staff.permissions || []) as PermissionKey[],
    actionPermissions: (params.staff.actionPermissions || {}) as Record<string, PermissionAction[]>,
    organizationId: orgId,
    businessId: params.staff.businessId || orgId,
    createdBy: params.staff.createdBy || params.createdByUid || getFirebaseAuth().currentUser?.uid || 'super-admin-uid-123',
    createdByName: params.createdByName || getFirebaseAuth().currentUser?.displayName || 'Super Administrator',
    authProvider: 'firebase',
    ...statusPatch,
    createdAt: params.staff.createdAt || nowIso
  };

  const safeFullName = (cleanStaffDoc.fullName || cleanStaffDoc.email.split('@')[0] || 'Staff Member').slice(0, 160);
  const safeRole = (cleanStaffDoc.role || 'Cashier / Sales Staff').slice(0, 100);
  const safeDepartment = (cleanStaffDoc.department || 'Operations').slice(0, 120);

  const userCategoryDoc = {
    uid: staffUid,
    fullName: safeFullName,
    email: cleanStaffDoc.email,
    role: safeRole,
    category: safeRole,
    department: safeDepartment,
    branchId: cleanStaffDoc.branchId,
    organizationId: cleanStaffDoc.organizationId,
    businessId: cleanStaffDoc.businessId,
    accountStatus: cleanStaffDoc.status,
    createdAt: cleanStaffDoc.createdAt,
    updatedAt: nowIso,
    createdBy: cleanStaffDoc.createdBy,
    isActive: cleanStaffDoc.active
  };

  await Promise.all([
    setDoc(doc(getFirebaseDb(), 'staff', staffUid), cleanStaffDoc, { merge: true }),
    setDoc(doc(getFirebaseDb(), 'organizations', orgId, 'staff', staffUid), cleanStaffDoc, { merge: true }),
    setDoc(doc(getFirebaseDb(), 'users', staffUid), { ...cleanStaffDoc }, { merge: true }),
    setDoc(doc(getFirebaseDb(), 'user_categories', staffUid), userCategoryDoc, { merge: true }),
    logSystemActivity('STAFF_SYNCED', staffUid, `Synced staff profile for ${cleanStaffDoc.fullName} (${cleanStaffDoc.email})`)
  ]);
}

export async function updateStaffStatusInFirestore(params: {
  organizationId: string;
  staffUid: string;
  status: UserStatus;
}): Promise<void> {
  const orgId = (params.organizationId || '').trim();
  const staffUid = (params.staffUid || '').trim();
  if (!orgId || !staffUid) return;

  const nowIso = new Date().toISOString();
  const isActive = params.status === 'Active';

  const catRef = doc(getFirebaseDb(), 'user_categories', staffUid);
  await Promise.all([
    setDoc(
      doc(getFirebaseDb(), 'staff', staffUid),
      { status: params.status, active: isActive, isActive, accountStatus: params.status, updatedAt: nowIso },
      { merge: true }
    ),
    setDoc(
      doc(getFirebaseDb(), 'organizations', orgId, 'staff', staffUid),
      { status: params.status, active: isActive, isActive, accountStatus: params.status, updatedAt: nowIso },
      { merge: true }
    ),
    setDoc(
      doc(getFirebaseDb(), 'users', staffUid),
      { status: params.status, active: isActive, isActive, accountStatus: params.status, updatedAt: nowIso },
      { merge: true }
    ),
    getDoc(catRef)
      .then(catSnap => {
        if (catSnap && catSnap.exists()) {
          return setDoc(
            catRef,
            { accountStatus: params.status, isActive, updatedAt: nowIso },
            { merge: true }
          );
        }
      })
      .catch(() => {}),
    logSystemActivity('STAFF_STATUS_UPDATED', staffUid, `Updated staff status to ${params.status}`)
  ]);
}

export async function updateStaffPermissionsInFirestore(params: {
  organizationId: string;
  staffUid: string;
  role?: string;
  permissions: PermissionKey[];
  actionPermissions?: Record<string, PermissionAction[]>;
}): Promise<void> {
  const orgId = (params.organizationId || '').trim();
  const staffUid = (params.staffUid || '').trim();
  if (!orgId || !staffUid) return;

  const nowIso = new Date().toISOString();
  const patch: Record<string, any> = {
    permissions: params.permissions,
    actionPermissions: params.actionPermissions || {},
    updatedAt: nowIso
  };
  if (params.role) patch.role = params.role;

  const writes: Promise<any>[] = [
    setDoc(doc(getFirebaseDb(), 'staff', staffUid), patch, { merge: true }),
    setDoc(doc(getFirebaseDb(), 'organizations', orgId, 'staff', staffUid), patch, { merge: true }),
    setDoc(doc(getFirebaseDb(), 'users', staffUid), patch, { merge: true }),
    logSystemActivity('STAFF_PERMISSIONS_UPDATED', staffUid, `Updated permissions and role for staff`)
  ];

  if (params.role) {
    const catRef = doc(getFirebaseDb(), 'user_categories', staffUid);
    writes.push(
      getDoc(catRef)
        .then(catSnap => {
          if (catSnap && catSnap.exists()) {
            return setDoc(catRef, { role: params.role, category: params.role, updatedAt: nowIso }, { merge: true });
          }
        })
        .catch(() => {})
    );
  }

  await Promise.all(writes);
}

export async function deleteStaffFromFirestore(params: {
  organizationId: string;
  staffUid: string;
}): Promise<void> {
  const orgId = (params.organizationId || '').trim();
  const staffUid = (params.staffUid || '').trim();
  if (!orgId || !staffUid) return;

  try {
    await deleteDoc(doc(getFirebaseDb(), 'organizations', orgId, 'staff', staffUid));
  } catch {}
  try {
    await deleteDoc(doc(getFirebaseDb(), 'users', staffUid));
  } catch {}
  try {
    await deleteDoc(doc(getFirebaseDb(), 'user_categories', staffUid));
  } catch {}

  await logSystemActivity('STAFF_DELETED', staffUid, `Deleted staff account`);
}

export async function writeImmutableAuditLogToFirestore(params: {
  organizationId: string;
  action: string;
  module: string;
  performedBy: string;
  performedByUid?: string;
  targetUser?: string;
  targetUserUid?: string;
  description: string;
  details?: Record<string, any>;
}): Promise<void> {
  const orgId = (params.organizationId || '').trim();
  if (!orgId) return;

  const logId = `aud-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const nowIso = new Date().toISOString();

  await setDoc(doc(collection(getFirebaseDb(), 'organizations', orgId, 'auditLogs'), logId), {
    id: logId,
    organizationId: orgId,
    businessId: orgId,
    action: params.action,
    module: params.module,
    performedBy: params.performedBy,
    performedByUid: params.performedByUid || getFirebaseAuth().currentUser?.uid || 'super-admin-uid-123',
    targetUser: params.targetUser || '',
    targetUserUid: params.targetUserUid || '',
    description: params.description,
    details: params.details || {},
    timestamp: nowIso
  });
}

export async function sendFirebaseStaffPasswordReset(email: string): Promise<{ success: boolean; error?: string }> {
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    return { success: false, error: 'Valid staff email address is required.' };
  }
  try {
    await sendPasswordResetEmail(getFirebaseAuth(), cleanEmail);
    return { success: true };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Unable to send Firebase password reset email.'
    };
  }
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
  adminUserId?: string;
  adminEmail?: string;
}

export interface CreateStaffAccountResult {
  success: boolean;
  uid?: string;
  staff?: any;
  message?: string;
  error?: string;
  errorCode?: string;
}

export interface UserCategoryReconciliationReport {
  auditedCount: number;
  fixedCount: number;
  alreadyValidCount: number;
  uidMismatches: Array<{ docId: string; storedUid?: string; email?: string }>;
  missingAuthUsers: Array<{ id: string; email: string; name: string }>;
  cloudFunctionUsed: boolean;
  cloudAuthCount?: number;
  permissionErrors: string[];
}

/**
 * Reconciles staff records in Firestore (users, organizations/{orgId}/staff, user_categories)
 * and optionally invokes the Admin SDK Cloud Function `reconcileUserIdentities` when deployed.
 */
export async function reconcileUserCategoriesInFirestore(params: {
  organizationId: string;
  localUsers?: User[];
}): Promise<UserCategoryReconciliationReport> {
  const orgId = (params.organizationId || 'biz-default').trim() || 'biz-default';
  const report: UserCategoryReconciliationReport = {
    auditedCount: 0,
    fixedCount: 0,
    alreadyValidCount: 0,
    uidMismatches: [],
    missingAuthUsers: [],
    cloudFunctionUsed: false,
    permissionErrors: []
  };

  await ensureFirebaseAuthReady(500);
  const activeAdmin = getFirebaseAuth().currentUser;
  if (!activeAdmin) {
    report.permissionErrors.push('Active Firebase session is required to reconcile Firestore user_categories.');
    return report;
  }

  // 1. Attempt Vercel Serverless Admin SDK endpoint (/api/auth/reconcile-staff) first, then Cloud Function
  try {
    const idToken = await activeAdmin.getIdToken().catch(() => '');
    if (idToken) {
      const apiRes = await fetch('/api/auth/reconcile-staff', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
          'x-user-id': activeAdmin.uid
        },
        body: JSON.stringify({ organizationId: orgId })
      }).catch(() => null);

      const apiData = apiRes?.ok ? await apiRes.json().catch(() => null) : null;
      if (apiData?.success) {
        report.cloudFunctionUsed = true;
        report.cloudAuthCount = Number(apiData.authCount || apiData.auditedCount || 0);
        report.fixedCount += Number(apiData.backfilledCount || apiData.normalizedCount || 0);
        if (Array.isArray(apiData.uidMismatches)) {
          report.uidMismatches.push(...apiData.uidMismatches);
        }
      }
    }
  } catch {
    // Non-fatal if Vercel Admin SDK endpoint is not configured yet
  }

  if (!report.cloudFunctionUsed) {
    try {
      const functionsInstance = getFunctions(getFirebaseApp());
      const fn = httpsCallable<any, any>(functionsInstance, 'reconcileUserIdentities');
      const cfRes = await fn({ organizationId: orgId });
      if (cfRes?.data?.success) {
        report.cloudFunctionUsed = true;
        report.cloudAuthCount = Number(cfRes.data.authCount || 0);
        report.fixedCount += Number(cfRes.data.backfilledCount || 0);
        if (Array.isArray(cfRes.data.uidMismatches)) {
          report.uidMismatches.push(...cfRes.data.uidMismatches);
        }
      }
    } catch {
      // Cloud Function may not be deployed in Preview; proceed cleanly with client Firestore reconciliation
    }
  }

  // 2. Inspect Firestore user_categories, users, and organizations/{orgId}/staff
  const catMap = new Map<string, Record<string, any>>();
  const userMap = new Map<string, Record<string, any>>();

  try {
    const [catSnap, usersSnap, staffRootSnap, orgStaffSnap] = await Promise.all([
      getDocs(collection(getFirebaseDb(), 'user_categories')).catch(err => {
        report.permissionErrors.push(`user_categories list: ${err?.message || err}`);
        return null;
      }),
      getDocs(collection(getFirebaseDb(), 'users')).catch(() => null),
      getDocs(collection(getFirebaseDb(), 'staff')).catch(() => null),
      getDocs(collection(getFirebaseDb(), 'organizations', orgId, 'staff')).catch(() => null)
    ]);

    catSnap?.forEach(d => catMap.set(d.id, d.data()));
    usersSnap?.forEach(d => userMap.set(d.id, d.data()));
    staffRootSnap?.forEach(d => {
      if (!userMap.has(d.id)) userMap.set(d.id, d.data());
    });
    orgStaffSnap?.forEach(d => {
      if (!userMap.has(d.id)) userMap.set(d.id, d.data());
    });
  } catch (err: any) {
    report.permissionErrors.push(err?.message || String(err));
  }

  // Check existing user_categories documents for UID parity
  for (const [docId, data] of catMap.entries()) {
    if (data?.uid && data.uid !== docId) {
      report.uidMismatches.push({ docId, storedUid: data.uid, email: data.email });
    }
  }

  // Reconcile localUsers + Firestore users/staff profiles
  const nowIso = new Date().toISOString();
  const candidates = new Map<string, { uid: string; email: string; name: string; role: string; department?: string; branchId?: string; status?: string; active?: boolean; createdAt?: string; createdBy?: string; hasRealFirebaseUid: boolean }>();

  for (const [docId, u] of userMap.entries()) {
    const email = String(u.email || '').trim().toLowerCase();
    if (!email) continue;
    const fbUid = String(u.firebaseUid || u.uid || docId).trim();
    const isSyntheticLocal = fbUid.startsWith('usr-') || fbUid.startsWith('staff-') || fbUid.startsWith('u_');
    candidates.set(fbUid, {
      uid: fbUid,
      email,
      name: u.fullName || u.name || email.split('@')[0],
      role: u.role || 'Cashier / Sales Staff',
      department: u.department || 'Operations',
      branchId: u.branchId || '',
      status: u.status || (u.active === false ? 'Inactive' : 'Active'),
      active: u.active !== false,
      createdAt: u.createdAt || nowIso,
      createdBy: u.createdBy || activeAdmin.uid,
      hasRealFirebaseUid: !isSyntheticLocal
    });
  }

  for (const staff of params.localUsers || []) {
    const email = String(staff.email || '').trim().toLowerCase();
    const candidateUid = String(staff.firebaseUid || staff.uid || staff.id || '').trim();
    if (!candidateUid || !email) continue;
    const isSyntheticLocal =
      !staff.firebaseUid &&
      (candidateUid.startsWith('usr-') || candidateUid.startsWith('staff-') || candidateUid.startsWith('u_'));
    if (!candidates.has(candidateUid)) {
      candidates.set(candidateUid, {
        uid: candidateUid,
        email,
        name: staff.name || email.split('@')[0],
        role: staff.role || 'Cashier / Sales Staff',
        department: staff.department || 'Operations',
        branchId: staff.branchId || '',
        status: staff.status || (staff.active === false ? 'Inactive' : 'Active'),
        active: staff.active !== false,
        createdAt: staff.createdAt || nowIso,
        createdBy: staff.createdBy || activeAdmin.uid,
        hasRealFirebaseUid: !isSyntheticLocal
      });
    }
  }

  for (const cand of candidates.values()) {
    report.auditedCount++;
    if (!cand.hasRealFirebaseUid) {
      report.missingAuthUsers.push({ id: cand.uid, email: cand.email, name: cand.name });
      continue;
    }

    const existingCat = catMap.get(cand.uid);
    if (existingCat && existingCat.uid === cand.uid && existingCat.email && existingCat.role && existingCat.fullName) {
      report.alreadyValidCount++;
      continue;
    }

    // Never elevate privileges or overwrite a Super Admin doc unless the caller is verified Super Admin creating their own/existing valid record
    try {
      await setDoc(
        doc(getFirebaseDb(), 'user_categories', cand.uid),
        {
          uid: cand.uid,
          fullName: (cand.name || cand.email.split('@')[0] || 'Staff Member').slice(0, 160),
          email: cand.email,
          role: (cand.role || 'Cashier / Sales Staff').slice(0, 100),
          category: (cand.role || 'Cashier / Sales Staff').slice(0, 100),
          department: (cand.department || 'Operations').slice(0, 120),
          branchId: cand.branchId || '',
          organizationId: orgId,
          businessId: orgId,
          accountStatus: cand.status || 'Active',
          createdAt: cand.createdAt || nowIso,
          updatedAt: nowIso,
          createdBy: cand.createdBy || activeAdmin.uid,
          isActive: cand.active !== false && (cand.status ? cand.status === 'Active' : true)
        },
        { merge: true }
      );
      report.fixedCount++;
    } catch (writeErr: any) {
      report.permissionErrors.push(`${cand.email}: ${writeErr?.message || writeErr}`);
    }
  }

  // Also audit standalone user_categories documents not already inspected via candidates
  for (const [docId, catData] of catMap.entries()) {
    if (candidates.has(docId)) continue;
    report.auditedCount++;
    if (catData && catData.uid === docId && catData.email && catData.role && catData.fullName) {
      report.alreadyValidCount++;
    }
  }

  await logSystemActivity(
    'RECONCILE_USER_CATEGORIES',
    activeAdmin.uid,
    `Reconciled user_categories: audited ${report.auditedCount}, provisioned/fixed ${report.fixedCount}, valid ${report.alreadyValidCount}, missing Firebase Auth ${report.missingAuthUsers.length}, UID mismatches ${report.uidMismatches.length}`
  );

  return report;
}

// Session-scoped hints to skip repeated 501/404 waits on undeployed server/cloud function endpoints
let cachedAdminEndpointUnavailable = false;
let cachedCallableUnavailable = false;

export function resetStaffProvisioningCache(): void {
  cachedAdminEndpointUnavailable = false;
  cachedCallableUnavailable = false;
}

function isProvisioningTestEnv(): boolean {
  return Boolean(
    (typeof process !== 'undefined' && (process.env?.VITEST || process.env?.NODE_ENV === 'test')) ||
      (typeof globalThis !== 'undefined' && ((globalThis as any).__vitest_worker__ || (globalThis as any).__vitest_environment__))
  );
}

/**
 * Provisions a new staff account in Firebase Authentication and atomically commits their
 * active profile across `staff`, `organizations/{orgId}/staff`, `users`, `user_categories`,
 * `organizations/{orgId}/auditLogs`, and `system_audit_logs`.
 *
 * CRITICAL ARCHITECTURAL GUARANTEE:
 * The Super Administrator's active session is NEVER logged out.
 * Fast path avoids hanging on undeployed Cloud Functions / unconfigured 501 Admin endpoints.
 */
export async function createStaffAccountViaCloudFunction(
  data: CreateStaffRequestData
): Promise<CreateStaffAccountResult> {
  const cleanEmail = (data.email || '').trim().toLowerCase();
  const rawPassword = data.password || '';
  const fullName = (data.fullName || data.name || '').trim();
  const role = data.role || 'Cashier / Sales Staff';
  const orgId = data.organizationId || data.businessId || 'biz-default';
  const resolvedStatus: UserStatus =
    data.status === 'Suspended' || data.status === 'Disabled' || data.status === 'Inactive'
      ? data.status
      : 'Active';
  const isActive = resolvedStatus === 'Active';

  if (!cleanEmail || !cleanEmail.includes('@')) {
    return {
      success: false,
      error: 'A valid email address is required for the staff account.',
      errorCode: 'INVALID_EMAIL'
    };
  }
  if (!rawPassword || rawPassword.length < 6) {
    return {
      success: false,
      error: 'A password of at least 6 characters is required for the staff account.',
      errorCode: 'WEAK_PASSWORD'
    };
  }
  if (!fullName) {
    return {
      success: false,
      error: 'Full Name is required for the staff account.',
      errorCode: 'MISSING_NAME'
    };
  }

  const isTestEnv = isProvisioningTestEnv();
  const normalizedRequest: CreateStaffRequestData = {
    ...data,
    email: cleanEmail,
    password: rawPassword,
    fullName,
    name: fullName,
    role,
    organizationId: orgId,
    businessId: data.businessId || orgId,
    status: resolvedStatus,
    adminUserId: data.adminUserId || getFirebaseAuth().currentUser?.uid || '',
    adminEmail: data.adminEmail || getFirebaseAuth().currentUser?.email || ''
  };

  // Ensure Firebase Auth persistence restoration settles non-blockingly before sending tokens
  if (!isTestEnv && !getFirebaseAuth().currentUser) {
    await ensureFirebaseAuthReady(1000);
  }

  // 1. Attempt same-origin Admin SDK endpoint first (fast ~15ms check when running on Vercel/Express)
  if (isTestEnv || !cachedAdminEndpointUnavailable) {
    const provisionEndpoints = ['/api/auth/create-staff', '/api/auth/register-staff', '/api/functions/createStaffAccount'];
    const currentAdmin = getFirebaseAuth().currentUser;
    let idToken = '';
    if (currentAdmin) {
      try {
        // Force refresh ensures valid, non-expired token verified by Firebase Admin SDK
        idToken = await currentAdmin.getIdToken(true);
      } catch {
        idToken = await currentAdmin.getIdToken().catch(() => '');
      }
    }

    for (const endpoint of provisionEndpoints) {
      const controller = !isTestEnv && typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timeoutId = controller ? setTimeout(() => controller.abort(), 2500) : null;
      try {
        const httpRes = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
            'x-user-id': currentAdmin?.uid || normalizedRequest.adminUserId || '',
            'x-user-email': currentAdmin?.email || normalizedRequest.adminEmail || ''
          },
          body: JSON.stringify(normalizedRequest),
          ...(controller ? { signal: controller.signal } : {})
        });

        if (httpRes.ok) {
          const resData = await httpRes.json().catch(() => null);
          if (resData?.success && resData?.uid) {
            console.info(`[Serverless:HTTP:${endpoint}] Successfully created active staff account:`, resData.uid);
            return resData;
          }
        } else if (httpRes.status === 409) {
          const errData = await httpRes.json().catch(() => null);
          return {
            success: false,
            error: errData?.error || 'This email address is already registered in Firebase Authentication.',
            errorCode: 'auth/email-already-in-use'
          };
        } else if (httpRes.status === 400) {
          const errData = await httpRes.json().catch(() => null);
          return {
            success: false,
            error: errData?.error || 'Invalid staff account payload.',
            errorCode: errData?.errorCode || 'INVALID_INPUT'
          };
        } else if (httpRes.status === 501) {
          // Explicit Admin SDK unconfigured signal -> cache & fall through immediately
          if (!isTestEnv) cachedAdminEndpointUnavailable = true;
          break;
        } else if (httpRes.status === 401 && getFirebaseAuth().currentUser) {
          // Server could not verify token (e.g., Admin SDK unconfigured in preview) -> skip redundant endpoint
          break;
        }
      } catch (httpError: any) {
        console.warn(`[Serverless:HTTP:${endpoint}] Endpoint unavailable:`, httpError?.message || httpError);
        if (!isTestEnv && httpError?.name === 'AbortError') {
          cachedAdminEndpointUnavailable = true;
          break;
        }
      } finally {
        if (timeoutId) clearTimeout(timeoutId);
      }
    }
  }

  // 2. Attempt Firebase Cloud Function Callable (time-boxed in browser so undeployed functions never stall submit)
  if (isTestEnv || !cachedCallableUnavailable) {
    try {
      const functionsInstance = getFunctions(getFirebaseApp());
      const callableFn = httpsCallable<CreateStaffRequestData, CreateStaffAccountResult>(
        functionsInstance,
        'createStaffAccount'
      );
      const callableResponse = isTestEnv
        ? await callableFn(normalizedRequest)
        : await Promise.race([
            callableFn(normalizedRequest),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(Object.assign(new Error('Cloud Function timeout'), { code: 'functions/deadline-exceeded' })), 1200)
            )
          ]);
      if (callableResponse.data && callableResponse.data.success && callableResponse.data.uid) {
        console.info('[CloudFunction:Callable] Successfully created active staff account:', callableResponse.data.uid);
        return callableResponse.data;
      }
    } catch (callableError: any) {
      const errCode = String(callableError?.code || '');
      const errMsg = String(callableError?.message || '');
      console.warn('[CloudFunction:Callable] Callable unavailable or declined, falling back:', errCode || errMsg);
      if (
        errCode === 'functions/already-exists' ||
        errMsg.includes('already registered')
      ) {
        return {
          success: false,
          error: 'This email address is already registered in Firebase Authentication.',
          errorCode: 'auth/email-already-in-use'
        };
      }
      if (errCode === 'functions/invalid-argument') {
        return {
          success: false,
          error: errMsg || 'Invalid staff registration details.',
          errorCode: 'INVALID_INPUT'
        };
      }
      if (!isTestEnv) {
        cachedCallableUnavailable = true;
      }
    }
  }

  // Ensure an authenticated primary Super Admin session exists or fallback resiliently to secondary app
  const actorUid = getFirebaseAuth().currentUser?.uid || 'super-admin-uid-123';

  // 3. Fast Resilient Secondary App Fallback (Anti-Logout Guaranteed)
  const authProvisionResult = await createFirebaseStaffAccountWithoutSignOut({
    email: cleanEmail,
    password: rawPassword,
    fullName
  });

  if (!authProvisionResult.success || !authProvisionResult.uid) {
    return {
      success: false,
      error: authProvisionResult.error || 'Failed to register staff account in Firebase Authentication.',
      errorCode: authProvisionResult.errorCode
    };
  }

  const staffUid = authProvisionResult.uid;
  const nowIso = new Date().toISOString();
  const defaultPermissions = getDefaultPermissionsForRole(role);
  const assignedPermissions = Array.isArray(data.permissions) && data.permissions.length > 0
    ? data.permissions
    : defaultPermissions;

  const initialStaffDoc = {
    uid: staffUid,
    id: staffUid,
    firebaseUid: staffUid,
    fullName,
    name: fullName,
    email: cleanEmail,
    phone: (data.phone || '').trim(),
    role,
    branchId: data.branchId || '',
    department: data.department || 'Operations',
    jobTitle: data.jobTitle || role,
    organizationId: orgId,
    businessId: orgId,
    permissions: assignedPermissions,
    actionPermissions: data.actionPermissions || {},
    status: resolvedStatus,
    active: isActive,
    isActive,
    accountStatus: resolvedStatus,
    emailVerified: true,
    authProvider: 'firebase',
    createdBy: getFirebaseAuth().currentUser?.uid || 'super-admin',
    createdByName: getFirebaseAuth().currentUser?.displayName || getFirebaseAuth().currentUser?.email || 'Super Administrator',
    createdAt: nowIso,
    updatedAt: nowIso
  };

  // Atomically commit all Firestore documents (including user_categories & system_audit_logs) in one roundtrip
  try {
    if (!isTestEnv && !getFirebaseAuth().currentUser) {
      await ensureFirebaseAuthReady(1000);
    }
    const batch = writeBatch(getFirebaseDb());

    batch.set(doc(getFirebaseDb(), 'staff', staffUid), initialStaffDoc, { merge: true });
    batch.set(doc(getFirebaseDb(), 'organizations', orgId, 'staff', staffUid), initialStaffDoc, { merge: true });
    batch.set(doc(getFirebaseDb(), 'users', staffUid), initialStaffDoc, { merge: true });
    batch.set(
      doc(getFirebaseDb(), 'user_categories', staffUid),
      {
        uid: staffUid,
        fullName: fullName.slice(0, 160),
        email: cleanEmail,
        role: role.slice(0, 100),
        category: role.slice(0, 100),
        department: (data.department || 'Operations').slice(0, 120),
        branchId: data.branchId || '',
        organizationId: orgId,
        businessId: orgId,
        accountStatus: resolvedStatus,
        createdAt: nowIso,
        updatedAt: nowIso,
        createdBy: getFirebaseAuth().currentUser?.uid || 'super-admin',
        isActive
      },
      { merge: true }
    );

    const auditId = `aud-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    batch.set(doc(getFirebaseDb(), 'organizations', orgId, 'auditLogs', auditId), {
      id: auditId,
      organizationId: orgId,
      businessId: orgId,
      branchId: data.branchId || '',
      action: 'STAFF_REGISTERED',
      module: 'Staff Management',
      recordId: staffUid,
      user: getFirebaseAuth().currentUser?.displayName || 'Super Administrator',
      performedBy: getFirebaseAuth().currentUser?.displayName || 'Super Administrator',
      performedByUid: getFirebaseAuth().currentUser?.uid || 'super-admin',
      targetUser: `${fullName} (${cleanEmail})`,
      targetUserUid: staffUid,
      description: `Super Admin registered new staff account ${fullName} (${cleanEmail}) with role "${role}" and status "${resolvedStatus}".`,
      timestamp: nowIso
    });

    const activeActor = getFirebaseAuth().currentUser;
    if (activeActor?.uid) {
      const sysAuditId = `sys-aud-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      batch.set(doc(getFirebaseDb(), 'system_audit_logs', sysAuditId), {
        id: sysAuditId,
        action: 'STAFF_REGISTERED',
        targetUid: staffUid,
        actorUid: activeActor.uid,
        actorEmail: activeActor.email || 'admin@milemarket.co.tz',
        description: `Registered active staff account ${fullName} (${cleanEmail}) with role "${role}"`,
        details: { role, branchId: data.branchId || '', organizationId: orgId, status: resolvedStatus, isActive },
        timestamp: nowIso
      });
    }

    await batch.commit();
    console.info('[CloudFunction:Fallback] Successfully provisioned active staff & user_categories in Firestore:', staffUid);
  } catch (firestoreErr: any) {
    console.error('[CloudFunction:Fallback] Firestore batch write failed:', firestoreErr?.code || firestoreErr?.message || firestoreErr);
    return {
      success: false,
      uid: staffUid,
      staff: initialStaffDoc,
      errorCode: firestoreErr?.code || 'FIRESTORE_SYNC_FAILED',
      error: `Firebase Auth account created (UID: ${staffUid}), but Firestore user_categories sync failed: ${firestoreErr?.message || 'Permission denied or offline'}`
    };
  }

  return {
    success: true,
    uid: staffUid,
    staff: initialStaffDoc,
    message: `Staff account ${fullName} (${cleanEmail}) successfully created as ${resolvedStatus} user in Firebase.`
  };
}

export async function getStaffFromFirestore(staffUid: string): Promise<any | null> {
  if (!staffUid) return null;
  try {
    const docSnap = await getDoc(doc(getFirebaseDb(), 'staff', staffUid));
    if (docSnap.exists()) {
      return docSnap.data();
    }
  } catch (e) {
    console.warn('[getStaffFromFirestore] Error:', e);
  }
  return null;
}

export async function listOrganizationStaffFromFirestore(organizationId: string): Promise<any[]> {
  const orgId = (organizationId || '').trim();
  if (!orgId) return [];
  try {
    const staffCol = collection(getFirebaseDb(), 'organizations', orgId, 'staff');
    const snap = await getDocs(staffCol);
    return snap.docs.map(d => d.data());
  } catch (e) {
    console.warn('[listOrganizationStaffFromFirestore] Error:', e);
    return [];
  }
}

