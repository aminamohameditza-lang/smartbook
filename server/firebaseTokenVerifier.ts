import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let cachedProjectId: string | null = null;

function resolveFirebaseProjectId(): string {
  if (cachedProjectId) return cachedProjectId;
  const envProj = (process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '').trim();
  if (envProj) {
    cachedProjectId = envProj;
    return cachedProjectId;
  }
  try {
    const configPath = path.resolve(__dirname, '..', 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const raw = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
      if (raw?.projectId) {
        cachedProjectId = String(raw.projectId).trim();
        return cachedProjectId;
      }
    }
  } catch {
    // Fallback below
  }
  cachedProjectId = 'gen-lang-client-0122960366';
  return cachedProjectId;
}

function getFirebaseAdminApp() {
  const existing = getApps();
  if (existing.length > 0) {
    return existing[0];
  }
  // Initialize using ONLY projectId (no IAM-dependent Admin Firestore or credential calls)
  return initializeApp({
    projectId: resolveFirebaseProjectId()
  });
}

export interface VerifiedFirebaseToken {
  uid: string;
  email: string;
  emailVerified: boolean;
  decoded: DecodedIdToken;
}

/**
 * Cryptographically verifies a Firebase ID token passed via Authorization: Bearer <idToken>
 * using firebase-admin/auth without requiring IAM-privileged checkRevoked calls.
 */
export async function verifyFirebaseIdToken(rawToken?: string | null): Promise<VerifiedFirebaseToken | null> {
  const token = (rawToken || '').replace(/^Bearer\s+/i, '').trim();
  if (!token || token.startsWith('tok_')) {
    return null;
  }
  // Firebase ID tokens are standard 3-segment JWTs
  if (token.split('.').length !== 3) {
    return null;
  }
  try {
    const adminApp = getFirebaseAdminApp();
    const adminAuth = getAuth(adminApp);
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded || !decoded.uid) {
      return null;
    }
    return {
      uid: decoded.uid,
      email: (decoded.email || '').trim().toLowerCase(),
      emailVerified: Boolean(decoded.email_verified),
      decoded
    };
  } catch (err: any) {
    if (process.env.NODE_ENV !== 'production' || process.env.DEBUG_AUTH) {
      console.warn('[FirebaseTokenVerifier] verifyIdToken rejection:', err?.code || err?.message || err);
    }
    return null;
  }
}
