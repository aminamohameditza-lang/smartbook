import {
  applyCors,
  getVercelFirebaseAdmin,
  sendJson,
  type VercelRequest,
  type VercelResponse
} from './_lib/firebaseAdmin.js';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (applyCors(req, res, 'GET, OPTIONS')) return;

  if (req.method !== 'GET') {
    sendJson(res, 405, { success: false, error: 'Method Not Allowed' });
    return;
  }

  try {
    const admin = getVercelFirebaseAdmin();
    let firestoreConnected = false;
    let firestoreNote: string | undefined;

    if (admin.hasServiceAccountCredentials) {
      try {
        await admin.db.collection('businesses').limit(1).get();
        firestoreConnected = true;
      } catch (fsErr: any) {
        firestoreNote = fsErr?.message || 'Firestore check failed';
      }
    }

    let supabaseConnected = false;
    let supabaseNote: string | undefined;
    const supabaseUrl =
      (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || 'https://rcqftcrfrlwvyfayfscv.supabase.co').trim();
    const supabaseKey =
      (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_FqI5dlz7DhMrmyvb2vTQwQ_EMREEnna').trim();

    try {
      const sbResp = await fetch(`${supabaseUrl.replace(/\/+$/, '')}/auth/v1/settings`, {
        headers: { apikey: supabaseKey }
      });
      supabaseConnected = sbResp.ok;
      if (!sbResp.ok) {
        supabaseNote = `Supabase Auth returned HTTP ${sbResp.status}`;
      }
    } catch (sbErr: any) {
      supabaseNote = sbErr?.message || 'Supabase health check failed';
    }

    sendJson(res, 200, {
      status: 'healthy',
      success: true,
      hosting: 'vercel-serverless',
      persistence: 'supabase-and-firestore',
      projectId: admin.projectId,
      firestoreDatabaseId: admin.databaseId,
      adminCredentialsConfigured: admin.hasServiceAccountCredentials,
      firestoreConnected,
      supabaseProjectId: 'rcqftcrfrlwvyfayfscv',
      supabaseUrl,
      supabaseConnected,
      ...(firestoreNote ? { firestoreNote } : {}),
      ...(supabaseNote ? { supabaseNote } : {}),
      timestamp: new Date().toISOString()
    });
  } catch (err: any) {
    sendJson(res, 500, {
      status: 'error',
      success: false,
      error: err?.message || 'Vercel health check error'
    });
  }
}
