import { describe, it, expect, vi, beforeEach } from 'vitest';

const initializeAppMock = vi.fn(() => ({ name: '[DEFAULT]' }));
const getAppsMock = vi.fn(() => []);
const getAppMock = vi.fn(() => ({ name: '[DEFAULT]' }));
const getAuthMock = vi.fn(() => ({
  currentUser: null as any,
  authStateReady: vi.fn(async () => {})
}));
const initializeFirestoreMock = vi.fn(() => ({ type: 'firestore' }));
const getFirestoreMock = vi.fn(() => ({ type: 'firestore' }));
const getDocsMock = vi.fn(async () => ({ docs: [] }));
const queryMock = vi.fn((colRef: any, ...constraints: any[]) => ({ colRef, constraints }));
const collectionMock = vi.fn((_db: any, ...segments: string[]) => ({ path: segments.join('/') }));
const whereMock = vi.fn((field: string, op: string, value: any) => ({ type: 'where', field, op, value }));
const orderByMock = vi.fn((field: string, dir: string) => ({ type: 'orderBy', field, dir }));
const limitMock = vi.fn((n: number) => ({ type: 'limit', n }));
const startAfterMock = vi.fn((doc: any) => ({ type: 'startAfter', doc }));

vi.mock('firebase/app', () => ({
  initializeApp: initializeAppMock,
  getApps: getAppsMock,
  getApp: getAppMock
}));

vi.mock('firebase/analytics', () => ({
  getAnalytics: vi.fn(() => ({ type: 'analytics' }))
}));

vi.mock('firebase/auth', () => ({
  getAuth: getAuthMock,
  GoogleAuthProvider: vi.fn(),
  signInWithPopup: vi.fn(),
  signInWithRedirect: vi.fn(),
  getRedirectResult: vi.fn(),
  signOut: vi.fn(),
  onAuthStateChanged: vi.fn(),
  createUserWithEmailAndPassword: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  sendSignInLinkToEmail: vi.fn(),
  isSignInWithEmailLink: vi.fn(),
  signInWithEmailLink: vi.fn(),
  getAdditionalUserInfo: vi.fn()
}));

vi.mock('firebase/firestore', () => ({
  initializeFirestore: initializeFirestoreMock,
  getFirestore: getFirestoreMock,
  doc: vi.fn(),
  getDoc: vi.fn(),
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  deleteDoc: vi.fn(),
  collection: collectionMock,
  query: queryMock,
  where: whereMock,
  orderBy: orderByMock,
  limit: limitMock,
  writeBatch: vi.fn(),
  onSnapshot: vi.fn(),
  getDocs: getDocsMock,
  getDocFromServer: vi.fn(),
  startAfter: startAfterMock
}));

describe('Lazy Firebase Singleton & Composite Pagination Queries', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it('does not initialize Firebase SDK on module import and returns strict singletons when accessed', async () => {
    const fb = await import('../firebase');

    expect(initializeAppMock).not.toHaveBeenCalled();
    expect(getAuthMock).not.toHaveBeenCalled();
    expect(initializeFirestoreMock).not.toHaveBeenCalled();
    expect(getFirestoreMock).not.toHaveBeenCalled();

    const app1 = fb.getFirebaseApp();
    const app2 = fb.getFirebaseApp();
    expect(app1).toBe(app2);
    expect(initializeAppMock).toHaveBeenCalledTimes(1);

    const auth1 = fb.getFirebaseAuth();
    const auth2 = fb.getFirebaseAuth();
    expect(auth1).toBe(auth2);
    expect(getAuthMock).toHaveBeenCalledTimes(1);

    const db1 = fb.getFirebaseDb();
    const db2 = fb.getFirebaseDb();
    expect(db1).toBe(db2);
  });

  it('ensureFirebaseAuthReady is non-blocking when authStateReady hangs past timeout', async () => {
    getAuthMock.mockReturnValueOnce({
      currentUser: null,
      authStateReady: vi.fn(() => new Promise<void>(() => {}))
    });

    const fb = await import('../firebase');
    const startedAt = Date.now();
    const user = await fb.ensureFirebaseAuthReady(25);
    const elapsed = Date.now() - startedAt;

    expect(user).toBeNull();
    expect(elapsed).toBeLessThan(250);
  });

  it('chains combined composite filters in firestorePaginationService without overwriting earlier where() clauses', async () => {
    const {
      fetchPaginatedStaff,
      fetchPaginatedProducts,
      fetchPaginatedOrders
    } = await import('../services/firestorePaginationService');

    await fetchPaginatedStaff('biz-01', 10, null, 'br-hq');
    expect(queryMock).toHaveBeenLastCalledWith(
      { path: 'users' },
      { type: 'where', field: 'businessId', op: '==', value: 'biz-01' },
      { type: 'where', field: 'branchId', op: '==', value: 'br-hq' },
      { type: 'orderBy', field: 'createdAt', dir: 'desc' },
      { type: 'limit', n: 11 }
    );

    await fetchPaginatedProducts('biz-01', 8, null, 'cat-drinks', 'br-hq');
    expect(queryMock).toHaveBeenLastCalledWith(
      { path: 'businesses/biz-01/products' },
      { type: 'where', field: 'categoryId', op: '==', value: 'cat-drinks' },
      { type: 'where', field: 'branchId', op: '==', value: 'br-hq' },
      { type: 'orderBy', field: 'name', dir: 'asc' },
      { type: 'limit', n: 9 }
    );

    await fetchPaginatedOrders('biz-01', 12, null, 'Completed', 'br-hq');
    expect(queryMock).toHaveBeenLastCalledWith(
      { path: 'businesses/biz-01/orders' },
      { type: 'where', field: 'status', op: '==', value: 'Completed' },
      { type: 'where', field: 'branchId', op: '==', value: 'br-hq' },
      { type: 'orderBy', field: 'createdAt', dir: 'desc' },
      { type: 'limit', n: 13 }
    );
  });
});
