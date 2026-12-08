import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import { getAnalytics, type Analytics } from "firebase/analytics";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendSignInLinkToEmail,
  isSignInWithEmailLink,
  signInWithEmailLink,
  getAdditionalUserInfo,
  type Auth
} from "firebase/auth";
import type { User as FirebaseUser, AdditionalUserInfo } from "firebase/auth";
import {
  initializeFirestore,
  getFirestore,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  orderBy,
  limit,
  writeBatch,
  onSnapshot,
  getDocs,
  getDocFromServer,
  startAfter,
  type Firestore
} from 'firebase/firestore';
import defaultFirebaseConfig from '../firebase-applet-config.json';

const viteEnv = ((import.meta as any)?.env || {}) as Record<string, string | undefined>;
export const firebaseConfig = {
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

// Lazily initialized singletons — zero Firebase SDK work occurs at module evaluation time
let _appInstance: FirebaseApp | null = null;
let _authInstance: Auth | null = null;
let _dbInstance: Firestore | null = null;
let _analyticsInstance: Analytics | null | undefined = undefined;
let _connectionTestScheduled = false;

export function getFirebaseApp(): FirebaseApp {
  if (!_appInstance) {
    _appInstance = getApps().length ? getApp() : initializeApp(firebaseConfig);
  }
  return _appInstance;
}

export function getFirebaseAuth(): Auth {
  if (!_authInstance) {
    _authInstance = getAuth(getFirebaseApp());
  }
  return _authInstance;
}

export function getFirebaseDb(): Firestore {
  if (!_dbInstance) {
    const app = getFirebaseApp();
    const isBrowser = typeof window !== 'undefined' && typeof document !== 'undefined';
    if (isBrowser) {
      try {
        _dbInstance = initializeFirestore(
          app,
          {
            experimentalForceLongPolling: true,
            ignoreUndefinedProperties: true
          },
          firebaseConfig.firestoreDatabaseId
        );
        return _dbInstance;
      } catch {
        // Fallback if Firestore was already initialized during HMR
      }
    }
    _dbInstance = getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
  return _dbInstance;
}

export function getFirebaseAnalytics(): Analytics | null {
  if (_analyticsInstance !== undefined) {
    return _analyticsInstance;
  }
  if (typeof window !== 'undefined' && firebaseConfig.measurementId) {
    try {
      _analyticsInstance = getAnalytics(getFirebaseApp());
    } catch {
      _analyticsInstance = null;
    }
  } else {
    _analyticsInstance = null;
  }
  return _analyticsInstance;
}

/**
 * Non-blocking auth persistence waiter. Resolves with currentUser as soon as Firebase Auth
 * finishes restoring persistence or once `timeoutMs` elapses, never throwing or blocking UI render.
 */
export async function ensureFirebaseAuthReady(timeoutMs: number = 350): Promise<FirebaseUser | null> {
  const auth = getFirebaseAuth();
  if (auth.currentUser) {
    return auth.currentUser;
  }

  const readyFn = (auth as any).authStateReady;
  if (typeof readyFn === 'function') {
    try {
      await Promise.race([
        readyFn.call(auth).catch(() => {}),
        new Promise<void>(resolve => setTimeout(resolve, timeoutMs))
      ]);
    } catch {
      // Non-blocking fallback
    }
    return auth.currentUser || null;
  }

  return await new Promise<FirebaseUser | null>(resolve => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try { unsub(); } catch {}
        resolve(auth.currentUser || null);
      }
    }, timeoutMs);

    const unsub = onAuthStateChanged(
      auth,
      user => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          try { unsub(); } catch {}
          resolve(user || null);
        }
      },
      () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          try { unsub(); } catch {}
          resolve(auth.currentUser || null);
        }
      }
    );
  });
}

export {
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendSignInLinkToEmail,
  isSignInWithEmailLink,
  signInWithEmailLink,
  getAdditionalUserInfo,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  orderBy,
  limit,
  writeBatch,
  onSnapshot,
  getDocs,
  getDocFromServer,
  startAfter
};
export type { FirebaseUser, AdditionalUserInfo };

export const EMAIL_FOR_SIGN_IN_KEY = 'emailForSignIn';

export async function register(email: string, password: string): Promise<FirebaseUser> {
  try {
    const result = await createUserWithEmailAndPassword(
      getFirebaseAuth(),
      email,
      password
    );
    return result.user;
  } catch (error: any) {
    console.error("REGISTER ERROR:", error?.code, error?.message);
    throw error;
  }
}

export async function login(email: string, password: string): Promise<FirebaseUser> {
  try {
    const result = await signInWithEmailAndPassword(
      getFirebaseAuth(),
      email,
      password
    );
    return result.user;
  } catch (error: any) {
    console.error("LOGIN ERROR:", error?.code, error?.message);
    throw error;
  }
}

export async function signInWithGoogle(): Promise<{ user: FirebaseUser; isNewUser: boolean }> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const result = await signInWithPopup(getFirebaseAuth(), provider);
  const additional = getAdditionalUserInfo(result);
  return {
    user: result.user,
    isNewUser: Boolean(additional?.isNewUser)
  };
}

export async function sendEmailSignInLink(email: string, redirectUrl?: string): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  const targetUrl = redirectUrl || (typeof window !== 'undefined' ? window.location.origin + window.location.pathname : 'http://localhost:3000/');
  await sendSignInLinkToEmail(getFirebaseAuth(), cleanEmail, {
    url: targetUrl,
    handleCodeInApp: true
  });
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(EMAIL_FOR_SIGN_IN_KEY, cleanEmail);
  }
}

export interface EmailLinkSignInResult {
  status: 'success' | 'needs-email' | 'not-email-link';
  user?: FirebaseUser;
  additionalUserInfo?: AdditionalUserInfo | null;
  isNewUser?: boolean;
  email?: string;
}

export async function completeEmailLinkSignIn(
  providedEmail?: string,
  linkHref?: string
): Promise<EmailLinkSignInResult> {
  const href = linkHref || (typeof window !== 'undefined' ? window.location.href : '');
  const auth = getFirebaseAuth();
  if (!href || !isSignInWithEmailLink(auth, href)) {
    return { status: 'not-email-link' };
  }

  let email = (providedEmail || '').trim().toLowerCase();
  if (!email && typeof window !== 'undefined' && window.localStorage) {
    email = (window.localStorage.getItem(EMAIL_FOR_SIGN_IN_KEY) || '').trim().toLowerCase();
  }

  if (!email) {
    return { status: 'needs-email' };
  }

  const result = await signInWithEmailLink(auth, email, href);
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.removeItem(EMAIL_FOR_SIGN_IN_KEY);
  }
  const additionalInfo = getAdditionalUserInfo(result);
  return {
    status: 'success',
    user: result.user,
    additionalUserInfo: additionalInfo,
    isNewUser: Boolean(additionalInfo?.isNewUser),
    email: result.user.email || email
  };
}

// Deferred non-blocking connection check in browser idle time
export async function testConnection(): Promise<void> {
  if (typeof window === 'undefined' || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return;
  }
  try {
    await getDocFromServer(doc(getFirebaseDb(), 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firestore connection check: client appears offline or backend unreachable.');
    }
  }
}

export function scheduleConnectionTest(): void {
  if (_connectionTestScheduled) return;
  if (typeof window === 'undefined') return;
  if (typeof process !== 'undefined' && (process.env?.VITEST || process.env?.NODE_ENV === 'test')) return;
  _connectionTestScheduled = true;

  const run = () => {
    void testConnection();
    getFirebaseAnalytics();
  };

  if (typeof (window as any).requestIdleCallback === 'function') {
    (window as any).requestIdleCallback(run, { timeout: 3000 });
  } else {
    setTimeout(run, 1500);
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const currentUser = _authInstance?.currentUser ?? null;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo: currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}
