import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import {
  applyCors,
  getVercelFirebaseAdmin,
  readJsonBody,
  sendJson,
  type VercelRequest,
  type VercelResponse
} from '../_lib/firebaseAdmin.js';
import handler, { registerStaff } from './create-staff.js';

export { registerStaff };

/**
 * Serverless function handler for staff registration: POST /api/auth/register-staff
 * Verifies Authorization: Bearer <ID_TOKEN> against Firebase Admin SDK via getAuth().verifyIdToken(token).
 */
export default async function registerStaffHandler(req: VercelRequest, res: VercelResponse): Promise<void> {
  // 1. CORS Preflight & Headers: ensure Authorization and custom headers are never stripped
  if (applyCors(req, res, 'POST, OPTIONS')) return;

  if (req.method !== 'POST') {
    sendJson(res, 405, { success: false, message: 'Method Not Allowed' });
    return;
  }

  // 2. Initialize default Firebase Admin app so getAuth() and getFirestore() are ready
  try {
    getVercelFirebaseAdmin();
  } catch (initErr: any) {
    sendJson(res, 500, {
      success: false,
      errorCode: 'FIREBASE_ADMIN_INIT_FAILED',
      message: initErr?.message || 'Failed to initialize Firebase Admin SDK.'
    });
    return;
  }

  // 3. Extract Bearer token from Authorization header (case-insensitive, whitespace-tolerant)
  const authHeader = String(req.headers.authorization || '').trim();
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();

  if (!token || token.startsWith('tok_') || token.split('.').length !== 3) {
    sendJson(res, 401, {
      success: false,
      errorCode: 'UNAUTHENTICATED',
      message: 'Authentication required. Valid Firebase ID Bearer token must be provided.'
    });
    return;
  }

  // 4. Cryptographically verify the token against the Firebase project using getAuth().verifyIdToken(token)
  try {
    const decoded = await getAuth().verifyIdToken(token);
    if (!decoded || !decoded.uid) {
      sendJson(res, 401, {
        success: false,
        errorCode: 'auth/invalid-id-token',
        message: 'Invalid Firebase authentication token.'
      });
      return;
    }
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

  // 5. Delegate to complete registration logic
  return handler(req, res);
}
