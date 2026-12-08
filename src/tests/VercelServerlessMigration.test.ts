import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const {
  verifyIdTokenMock,
  getUserByEmailMock,
  createUserMock,
  deleteUserMock,
  setCustomUserClaimsMock,
  batchSetMock,
  batchCommitMock,
  docGetMock,
  firestoreCollectionMock
} = vi.hoisted(() => ({
  verifyIdTokenMock: vi.fn(),
  getUserByEmailMock: vi.fn(),
  createUserMock: vi.fn(),
  deleteUserMock: vi.fn(),
  setCustomUserClaimsMock: vi.fn(),
  batchSetMock: vi.fn(),
  batchCommitMock: vi.fn(),
  docGetMock: vi.fn(),
  firestoreCollectionMock: vi.fn()
}));

vi.mock('firebase-admin/app', () => ({
  getApps: vi.fn(() => []),
  getApp: vi.fn(() => ({ name: 'vercel-firebase-admin' })),
  initializeApp: vi.fn(() => ({ name: 'vercel-firebase-admin' })),
  cert: vi.fn((sa: any) => sa)
}));

vi.mock('firebase-admin/auth', () => ({
  getAuth: vi.fn(() => ({
    verifyIdToken: verifyIdTokenMock,
    getUserByEmail: getUserByEmailMock,
    createUser: createUserMock,
    deleteUser: deleteUserMock,
    setCustomUserClaims: setCustomUserClaimsMock
  }))
}));

vi.mock('firebase-admin/firestore', () => {
  const makeDocRef = (colPath: string, docId: string): any => ({
    path: `${colPath}/${docId}`,
    id: docId,
    get: () => docGetMock(`${colPath}/${docId}`),
    set: vi.fn(async () => undefined),
    collection: (subCol: string) => makeColRef(`${colPath}/${docId}/${subCol}`)
  });

  const makeColRef = (colPath: string): any => ({
    path: colPath,
    doc: (docId: string) => makeDocRef(colPath, docId),
    limit: () => ({
      get: vi.fn(async () => ({ docs: [] }))
    }),
    get: vi.fn(async () => ({ docs: [], size: 0, forEach: () => {} }))
  });

  return {
    FieldValue: {
      serverTimestamp: () => '__SERVER_TIMESTAMP__'
    },
    getFirestore: vi.fn((_app: any, dbId?: string) => {
      firestoreCollectionMock(dbId);
      return {
        collection: (colPath: string) => makeColRef(colPath),
        batch: () => {
          const ops: Array<{ path: string; data: any; opts?: any }> = [];
          return {
            set: (docRef: any, data: any, opts?: any) => {
              batchSetMock(docRef.path, data, opts);
              ops.push({ path: docRef.path, data, opts });
            },
            delete: vi.fn(),
            commit: async () => batchCommitMock(ops)
          };
        }
      };
    })
  };
});

import healthHandler from '../../api/health';
import createStaffHandler from '../../api/auth/create-staff';
import registerStaffHandler from '../../api/auth/register-staff';
import branchesHandler from '../../api/branches/index';

function createMockVercelReq(opts: {
  method?: string;
  url?: string;
  headers?: Record<string, string>;
  body?: any;
}): any {
  const raw = opts.body !== undefined ? JSON.stringify(opts.body) : '';
  const stream = Readable.from(raw ? [Buffer.from(raw)] : []) as any;
  stream.method = opts.method || 'GET';
  stream.url = opts.url || '/';
  stream.headers = opts.headers || {};
  stream.body = opts.body;
  return stream;
}

function createMockVercelRes(): {
  res: any;
  getStatus: () => number;
  getBody: () => any;
  getHeaders: () => Record<string, string>;
} {
  let statusCode = 200;
  let bodyText = '';
  const headers: Record<string, string> = {};

  const res: any = {
    set statusCode(val: number) {
      statusCode = val;
    },
    get statusCode() {
      return statusCode;
    },
    setHeader: (k: string, v: string) => {
      headers[k.toLowerCase()] = String(v);
    },
    getHeader: (k: string) => headers[k.toLowerCase()],
    end: (chunk?: string | Buffer) => {
      if (chunk !== undefined) {
        bodyText += Buffer.isBuffer(chunk) ? chunk.toString('utf-8') : String(chunk);
      }
    }
  };

  return {
    res,
    getStatus: () => statusCode,
    getBody: () => (bodyText ? JSON.parse(bodyText) : null),
    getHeaders: () => headers
  };
}

describe('Vercel Hosting & Serverless Firebase Admin Migration', () => {
  const prevEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...prevEnv };
    delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    delete process.env.FIREBASE_CLIENT_EMAIL;
    delete process.env.FIREBASE_PRIVATE_KEY;
    delete process.env.GOOGLE_APPLICATION_CREDENTIALS;

    batchCommitMock.mockResolvedValue(undefined);
    deleteUserMock.mockResolvedValue(undefined);
    setCustomUserClaimsMock.mockResolvedValue(undefined);
    docGetMock.mockResolvedValue({ exists: false, data: () => undefined });
    getUserByEmailMock.mockRejectedValue({ code: 'auth/user-not-found' });
  });

  afterEach(() => {
    process.env = prevEnv;
  });

  it('1. vercel.json and vite.config.ts are configured cleanly for Vite SPA + /api/* Vercel functions', () => {
    const rootDir = path.resolve(__dirname, '../..');
    const vercelJson = JSON.parse(fs.readFileSync(path.join(rootDir, 'vercel.json'), 'utf-8'));
    const viteCfg = fs.readFileSync(path.join(rootDir, 'vite.config.ts'), 'utf-8');

    expect(vercelJson.framework).toBe('vite');
    expect(vercelJson.buildCommand).toBe('npm run build');
    expect(vercelJson.outputDirectory).toBe('dist');

    const rewrites = vercelJson.rewrites || [];
    expect(rewrites.some((r: any) => r.source === '/api/(.*)' && r.destination === '/api')).toBe(false);
    expect(rewrites.some((r: any) => r.source === '/api/functions/createStaffAccount' && r.destination === '/api/auth/create-staff')).toBe(true);
    expect(rewrites.some((r: any) => r.source === '/api/admin/reconcile-users' && r.destination === '/api/auth/reconcile-staff')).toBe(true);
    expect(rewrites.some((r: any) => r.source === '/((?!api/).*)' && r.destination === '/index.html')).toBe(true);

    expect(viteCfg).toContain("base: '/'");
    expect(viteCfg).toContain('navigateFallbackDenylist: [/^\\/api/]');
  });

  it('2. /api/health returns Vercel serverless metadata and named Firestore database ID', async () => {
    const req = createMockVercelReq({ method: 'GET', url: '/api/health' });
    const mockRes = createMockVercelRes();

    await healthHandler(req, mockRes.res);

    expect(mockRes.getStatus()).toBe(200);
    const body = mockRes.getBody();
    expect(body.status).toBe('healthy');
    expect(body.hosting).toBe('vercel-serverless');
    expect(body.projectId).toBe('gen-lang-client-0122960366');
    expect(body.firestoreDatabaseId).toBe('ai-studio-nexuserptanzania-51b09b5c-997c-4ccc-b3c4-541d56911fe6');
    expect(mockRes.getHeaders()['cache-control']).toBe('no-store');
  });

  it('3. /api/auth/create-staff enforces 401 unauthenticated, 403 non-SuperAdmin, and 501 when Admin credentials missing', async () => {
    // 3a. Missing token -> 401
    const reqNoAuth = createMockVercelReq({
      method: 'POST',
      url: '/api/auth/create-staff',
      body: { email: 'staff@milemarket.co.tz', password: 'Password123!', fullName: 'Staff User' }
    });
    const resNoAuth = createMockVercelRes();
    await createStaffHandler(reqNoAuth, resNoAuth.res);
    expect(resNoAuth.getStatus()).toBe(401);
    expect(resNoAuth.getBody().errorCode).toBe('UNAUTHENTICATED');

    // 3b. Cashier caller -> 403
    verifyIdTokenMock.mockResolvedValueOnce({
      uid: 'cashier-uid-1',
      email: 'cashier@milemarket.co.tz',
      email_verified: true,
      role: 'Cashier / Sales Staff'
    });
    const reqCashier = createMockVercelReq({
      method: 'POST',
      url: '/api/auth/create-staff',
      headers: { authorization: 'Bearer mock-cashier-token' },
      body: { email: 'new@milemarket.co.tz', password: 'Password123!', fullName: 'New Staff' }
    });
    const resCashier = createMockVercelRes();
    await createStaffHandler(reqCashier, resCashier.res);
    expect(resCashier.getStatus()).toBe(403);
    expect(resCashier.getBody().errorCode).toBe('PERMISSION_DENIED');

    // 3c. Super Admin caller without Admin Service Account credentials -> 501
    verifyIdTokenMock.mockResolvedValueOnce({
      uid: 'super-admin-uid',
      email: 'aminamohameditza@gmail.com',
      email_verified: true
    });
    const reqNoCreds = createMockVercelReq({
      method: 'POST',
      url: '/api/auth/create-staff',
      headers: { authorization: 'Bearer mock-admin-token' },
      body: { email: 'new@milemarket.co.tz', password: 'Password123!', fullName: 'New Staff' }
    });
    const resNoCreds = createMockVercelRes();
    await createStaffHandler(reqNoCreds, resNoCreds.res);
    expect(resNoCreds.getStatus()).toBe(501);
    expect(resNoCreds.getBody().errorCode).toBe('FIREBASE_ADMIN_UNAVAILABLE');
  });

  it('4. /api/auth/create-staff creates Firebase Auth user + syncs user_categories/{uid} atomically and rolls back on Firestore failure', async () => {
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
      type: 'service_account',
      project_id: 'gen-lang-client-0122960366',
      client_email: 'firebase-adminsdk@gen-lang-client-0122960366.iam.gserviceaccount.com',
      private_key: '-----BEGIN PRIVATE KEY-----\\nMOCK\\n-----END PRIVATE KEY-----\\n'
    });

    verifyIdTokenMock.mockResolvedValue({
      uid: 'super-admin-uid',
      email: 'aminamohameditza@gmail.com',
      email_verified: true
    });
    createUserMock.mockResolvedValue({
      uid: 'vercel-staff-uid-900',
      email: 'neema@milemarket.co.tz'
    });

    const req = createMockVercelReq({
      method: 'POST',
      url: '/api/auth/create-staff',
      headers: { authorization: 'Bearer valid-super-admin-token' },
      body: {
        email: 'neema@milemarket.co.tz',
        password: 'StaffPassword2026!',
        fullName: 'Neema Juma',
        role: 'Accountant',
        branchId: 'br-hq-01',
        organizationId: 'biz-mile-01'
      }
    });
    const res = createMockVercelRes();

    await createStaffHandler(req, res.res);

    expect(res.getStatus()).toBe(201);
    const body = res.getBody();
    expect(body.success).toBe(true);
    expect(body.uid).toBe('vercel-staff-uid-900');
    expect(body.userCategory.uid).toBe('vercel-staff-uid-900');
    expect(body.userCategory.role).toBe('Accountant');
    expect(body.staff.password).toBeUndefined();
    expect(body.staff.passwordHash).toBeUndefined();

    // Verify all collections in batch write + named database passed
    expect(firestoreCollectionMock).toHaveBeenCalledWith(
      'ai-studio-nexuserptanzania-51b09b5c-997c-4ccc-b3c4-541d56911fe6'
    );
    const writtenPaths = batchSetMock.mock.calls.map(c => c[0]);
    expect(writtenPaths).toContain('user_categories/vercel-staff-uid-900');
    expect(writtenPaths).toContain('users/vercel-staff-uid-900');
    expect(writtenPaths).toContain('staff/vercel-staff-uid-900');
    expect(writtenPaths).toContain('organizations/biz-mile-01/staff/vercel-staff-uid-900');

    // Rollback test when Firestore batch fails
    batchCommitMock.mockRejectedValueOnce(new Error('Firestore transient write failure'));
    const failReq = createMockVercelReq({
      method: 'POST',
      url: '/api/auth/create-staff',
      headers: { authorization: 'Bearer valid-super-admin-token' },
      body: {
        email: 'rollback@milemarket.co.tz',
        password: 'StaffPassword2026!',
        fullName: 'Rollback User',
        role: 'Cashier / Sales Staff',
        organizationId: 'biz-mile-01'
      }
    });
    const failRes = createMockVercelRes();
    await createStaffHandler(failReq, failRes.res);

    expect(failRes.getStatus()).toBe(500);
    expect(failRes.getBody().rolledBack).toBe(true);
    expect(deleteUserMock).toHaveBeenCalledWith('vercel-staff-uid-900');
  });

  it('5. /api/branches requires authenticated Super Admin for writes and enforces org boundaries', async () => {
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
      type: 'service_account',
      project_id: 'gen-lang-client-0122960366',
      client_email: 'firebase-adminsdk@gen-lang-client-0122960366.iam.gserviceaccount.com',
      private_key: '-----BEGIN PRIVATE KEY-----\\nMOCK\\n-----END PRIVATE KEY-----\\n'
    });

    verifyIdTokenMock.mockResolvedValueOnce({
      uid: 'cashier-uid-1',
      email: 'cashier@milemarket.co.tz',
      email_verified: true,
      role: 'Cashier / Sales Staff'
    });

    const req = createMockVercelReq({
      method: 'POST',
      url: '/api/branches',
      headers: { authorization: 'Bearer cashier-token' },
      body: { branch: { name: 'Unauthorized Branch' }, businessId: 'biz-mile-01' }
    });
    const res = createMockVercelRes();

    await branchesHandler(req, res.res);
    expect(res.getStatus()).toBe(403);
    expect(res.getBody().errorCode).toBe('PERMISSION_DENIED');
  });

  it('6. /api/health permits CORS requests from https://milemarket-j4mb12jbl-milemarket.vercel.app', async () => {
    const req = createMockVercelReq({
      method: 'GET',
      url: '/api/health',
      headers: { origin: 'https://milemarket-j4mb12jbl-milemarket.vercel.app' }
    });
    const res = createMockVercelRes();

    await healthHandler(req, res.res);

    expect(res.getStatus()).toBe(200);
    expect(res.getHeaders()['access-control-allow-origin']).toBe('https://milemarket-j4mb12jbl-milemarket.vercel.app');
  });
});
