import type { UserRecord } from 'firebase-admin/auth';
import {
  applyCors,
  getVercelFirebaseAdmin,
  readJsonBody,
  sendJson,
  verifyCallerIdentity,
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
      error: 'Access Denied: Only Super Administrators can reconcile staff identities.'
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

  const body = await readJsonBody<{ organizationId?: string }>(req).catch(() => ({} as { organizationId?: string }));
  const orgId = String(body?.organizationId || authCheck.caller.organizationId || 'biz-default').trim();

  try {
    const authUsers: UserRecord[] = [];
    let pageToken: string | undefined;
    do {
      const page = await admin.auth.listUsers(1000, pageToken);
      authUsers.push(...page.users);
      pageToken = page.pageToken;
    } while (pageToken);

    const [catSnap, usersSnap, orgStaffSnap] = await Promise.all([
      admin.db.collection('user_categories').get(),
      admin.db.collection('users').get(),
      admin.db.collection('organizations').doc(orgId).collection('staff').get()
    ]);

    const catMap = new Map<string, Record<string, any>>();
    catSnap.forEach(d => catMap.set(d.id, d.data()));

    const usersMap = new Map<string, Record<string, any>>();
    usersSnap.forEach(d => usersMap.set(d.id, d.data()));

    const orgStaffMap = new Map<string, Record<string, any>>();
    orgStaffSnap.forEach(d => orgStaffMap.set(d.id, d.data()));

    const authUidSet = new Set(authUsers.map(u => u.uid));
    const authEmailMap = new Map<string, UserRecord>();
    for (const u of authUsers) {
      if (u.email) authEmailMap.set(u.email.trim().toLowerCase(), u);
    }

    const missingUserCategories: Array<{ uid: string; email: string }> = [];
    const uidMismatches: Array<{ docId: string; storedUid?: string; email?: string }> = [];
    const orphanDocsMissingAuth: Array<{ collection: string; docId: string; email?: string }> = [];
    let backfilledCount = 0;

    const nowIso = new Date().toISOString();
    const batch = admin.db.batch();
    let batchOps = 0;

    for (const authUser of authUsers) {
      const existingCat = catMap.get(authUser.uid);
      const existingUser = orgStaffMap.get(authUser.uid) || usersMap.get(authUser.uid);
      const email = (authUser.email || '').trim().toLowerCase();

      if (existingCat) {
        if (existingCat.uid && existingCat.uid !== authUser.uid) {
          uidMismatches.push({ docId: authUser.uid, storedUid: existingCat.uid, email });
        }
        continue;
      }

      missingUserCategories.push({ uid: authUser.uid, email });

      // Never auto-escalate unknown accounts to Super Administrator
      const candidateRole =
        existingUser?.role && existingUser.role !== 'Super Administrator'
          ? existingUser.role
          : email === 'aminamohameditza@gmail.com' && authUser.emailVerified
          ? 'Super Administrator'
          : 'Cashier / Sales Staff';

      if (batchOps < 450) {
        batch.set(
          admin.db.collection('user_categories').doc(authUser.uid),
          {
            uid: authUser.uid,
            fullName: existingUser?.name || existingUser?.fullName || authUser.displayName || email.split('@')[0] || 'Staff Member',
            email,
            role: candidateRole,
            category: candidateRole,
            department: existingUser?.department || 'Operations',
            branchId: existingUser?.branchId || '',
            accountStatus: authUser.disabled ? 'Disabled' : (existingUser?.status || 'Active'),
            isActive: !authUser.disabled && existingUser?.active !== false,
            createdBy: authCheck.caller.uid,
            createdAt: existingUser?.createdAt || nowIso,
            updatedAt: nowIso
          },
          { merge: true }
        );
        batchOps++;
        backfilledCount++;
      }
    }

    for (const [docId, data] of catMap.entries()) {
      if (!authUidSet.has(docId)) {
        orphanDocsMissingAuth.push({ collection: 'user_categories', docId, email: data.email });
      } else if (data.uid && data.uid !== docId) {
        uidMismatches.push({ docId, storedUid: data.uid, email: data.email });
      }
    }

    for (const [docId, data] of orgStaffMap.entries()) {
      const email = String(data.email || '').trim().toLowerCase();
      if (!authUidSet.has(docId) && (!email || !authEmailMap.has(email))) {
        orphanDocsMissingAuth.push({ collection: `organizations/${orgId}/staff`, docId, email });
      }
    }

    const sysAuditId = `sys-aud-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    batch.set(admin.db.collection('system_audit_logs').doc(sysAuditId), {
      id: sysAuditId,
      action: 'RECONCILE_USER_IDENTITIES',
      targetUid: authCheck.caller.uid,
      actorUid: authCheck.caller.uid,
      actorEmail: authCheck.caller.email,
      description: `Vercel Admin reconciliation: ${authUsers.length} Auth users, ${backfilledCount} user_categories backfilled, ${uidMismatches.length} UID mismatches, ${orphanDocsMissingAuth.length} docs missing Auth UID.`,
      details: { organizationId: orgId, authCount: authUsers.length, backfilledCount },
      timestamp: nowIso
    });

    await batch.commit();

    sendJson(res, 200, {
      success: true,
      auditedCount: authUsers.length,
      normalizedCount: backfilledCount,
      authCount: authUsers.length,
      userCategoriesCount: catSnap.size,
      backfilledCount,
      missingUserCategories,
      uidMismatches: uidMismatches.map(m => ({ id: m.docId, uid: m.storedUid, firebaseUid: m.docId, email: m.email || '' })),
      missingFirebaseUid: orphanDocsMissingAuth.map(o => ({
        id: o.docId,
        email: o.email || '',
        name: o.email || o.docId,
        role: 'Unprovisioned'
      }))
    });
  } catch (err: any) {
    sendJson(res, 500, {
      success: false,
      errorCode: 'RECONCILIATION_ERROR',
      error: err?.message || 'Failed to reconcile staff identities.'
    });
  }
}
