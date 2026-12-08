import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { initializeApp, getApps, getApp, cert, type App, type ServiceAccount } from 'firebase-admin/app';
import { getAuth, type Auth, type DecodedIdToken } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

export type VercelRequest = IncomingMessage & {
  body?: any;
  query?: Record<string, string | string[] | undefined>;
};

export type VercelResponse = ServerResponse & {
  status?: (code: number) => VercelResponse;
  json?: (payload: any) => void;
};

interface AppletFirebaseConfig {
  projectId?: string;
  firestoreDatabaseId?: string;
}

const ADMIN_APP_NAME = 'vercel-firebase-admin';

function loadAppletConfig(): AppletFirebaseConfig {
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(process.cwd(), '..', 'firebase-applet-config.json')
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        return JSON.parse(fs.readFileSync(p, 'utf-8')) as AppletFirebaseConfig;
      }
    } catch {
      // Ignore malformed candidate and fall back to env vars
    }
  }
  return {};
}

function parseServiceAccountFromEnv(): ServiceAccount | null {
  const rawJson = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (rawJson) {
    const parsed = JSON.parse(rawJson) as Record<string, any>;
    if (parsed.private_key && typeof parsed.private_key === 'string') {
      parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
    }
    return parsed as ServiceAccount;
  }

  const projectId = (process.env.FIREBASE_PROJECT_ID || '').trim();
  const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL || '').trim();
  const privateKey = (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n').trim();

  if (projectId && clientEmail && privateKey) {
    return {
      projectId,
      clientEmail,
      privateKey
    };
  }

  return null;
}

export interface VercelFirebaseAdminContext {
  app: App;
  auth: Auth;
  db: Firestore;
  projectId: string;
  databaseId: string;
  hasServiceAccountCredentials: boolean;
}

export function getVercelFirebaseAdmin(): VercelFirebaseAdminContext {
  const appletConfig = loadAppletConfig();
  const projectId =
    (process.env.FIREBASE_PROJECT_ID || '').trim() ||
    (process.env.VITE_FIREBASE_PROJECT_ID || '').trim() ||
    (appletConfig.projectId || '').trim() ||
    'gen-lang-client-0122960366';

  const databaseId =
    (process.env.FIREBASE_DATABASE_ID || '').trim() ||
    (process.env.VITE_FIREBASE_DATABASE_ID || '').trim() ||
    (appletConfig.firestoreDatabaseId || '').trim() ||
    'ai-studio-nexuserptanzania-51b09b5c-997c-4ccc-b3c4-541d56911fe6';

  let serviceAccount: ServiceAccount | null = null;
  try {
    serviceAccount = parseServiceAccountFromEnv();
  } catch (err: any) {
    throw new Error(`Invalid FIREBASE_SERVICE_ACCOUNT_JSON format: ${err?.message || err}`);
  }

  const existingApp = getApps().length > 0 ? getApps()[0] : null;
  const app = existingApp
    ? existingApp
    : serviceAccount
    ? initializeApp({ credential: cert(serviceAccount), projectId })
    : initializeApp({ projectId });

  const auth = getAuth(app);
  const db =
    databaseId && databaseId !== '(default)'
      ? getFirestore(app, databaseId)
      : getFirestore(app);

  return {
    app,
    auth,
    db,
    projectId,
    databaseId,
    hasServiceAccountCredentials: Boolean(serviceAccount)
  };
}

export function getAllowedOrigins(req: VercelRequest): Set<string> {
  const allowed = new Set<string>([
    'https://milemarket-milemarket.vercel.app',
    'https://milemarket-j4mb12jbl-milemarket.vercel.app',
    'https://milemarket.vercel.app',
    'http://localhost:3000',
    'http://localhost:5173',
    'http://127.0.0.1:3000'
  ]);

  const envOrigins = [
    process.env.APP_URL,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '',
    process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '',
    ...(process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',') : [])
  ];

  for (const origin of envOrigins) {
    const clean = (origin || '').trim().replace(/\/+$/, '');
    if (clean && clean !== 'MY_APP_URL') {
      allowed.add(clean);
    }
  }

  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').trim();
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  if (host) {
    allowed.add(`${proto}://${host}`);
  }

  return allowed;
}

export function applyCors(
  req: VercelRequest,
  res: VercelResponse,
  methods: string = 'GET, POST, PUT, DELETE, OPTIONS'
): boolean {
  const origin = String(req.headers.origin || '').trim().replace(/\/+$/, '');
  const allowedOrigins = getAllowedOrigins(req);
  const isVercelPreview = /^https:\/\/[a-z0-9-]+-[a-z0-9-]+\.vercel\.app$/i.test(origin);

  if (origin && (allowedOrigins.has(origin) || isVercelPreview)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', methods);
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, authorization, x-user-id, x-user-email, x-business-id, x-admin-user-id, x-admin-email');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return true;
  }
  return false;
}

export function sendJson(res: VercelResponse, statusCode: number, payload: Record<string, any>): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

export async function readJsonBody<T = Record<string, any>>(req: VercelRequest): Promise<T> {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      return (req.body.trim() ? JSON.parse(req.body) : {}) as T;
    }
    if (typeof req.body === 'object') {
      return req.body as T;
    }
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;
  const maxBytes = 2 * 1024 * 1024;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > maxBytes) {
      throw new Error('Request payload exceeds 2MB limit.');
    }
    chunks.push(buf);
  }

  const raw = Buffer.concat(chunks).toString('utf-8').trim();
  if (!raw) return {} as T;
  return JSON.parse(raw) as T;
}

export function getQueryParam(req: VercelRequest, key: string): string {
  const fromQuery = req.query?.[key];
  if (Array.isArray(fromQuery)) return String(fromQuery[0] || '').trim();
  if (typeof fromQuery === 'string') return fromQuery.trim();
  try {
    const parsedUrl = new URL(req.url || '/', 'https://localhost');
    return (parsedUrl.searchParams.get(key) || '').trim();
  } catch {
    return '';
  }
}

export function isValidFirestoreId(id?: string): boolean {
  return typeof id === 'string' && id.length > 0 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id);
}

export function sanitizeForFirestore<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map(item => sanitizeForFirestore(item)) as unknown as T;
  }
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value as Record<string, any>)) {
      if (v === undefined) continue;
      if (k === 'password' || k === 'passwordHash') continue;
      out[k] = sanitizeForFirestore(v);
    }
    return out as T;
  }
  return value;
}

export interface VerifiedCallerContext {
  uid: string;
  email: string;
  name: string;
  role: string;
  isSuperAdmin: boolean;
  organizationId: string;
  businessId: string;
  branchId: string;
  isActive: boolean;
  token: DecodedIdToken;
}

export async function verifyCallerIdentity(
  req: VercelRequest,
  admin: VercelFirebaseAdminContext
): Promise<{ caller?: VerifiedCallerContext; status: number; error?: string; errorCode?: string }> {
  const authHeader = String(req.headers.authorization || '').trim();
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();

  if (!token || token.startsWith('tok_')) {
    return {
      status: 401,
      error: 'Authentication required. Missing or malformed Firebase ID Bearer token.',
      errorCode: 'UNAUTHENTICATED'
    };
  }

  let decoded: DecodedIdToken | null = null;
  let supabaseUser: { id: string; email: string; user_metadata?: Record<string, any> } | null = null;

  try {
    decoded = await admin.auth.verifyIdToken(token);
  } catch (err: any) {
    // Fallback: verify Supabase access token against the configured milemarkettz Supabase project
    const sbUrl = (
      process.env.SUPABASE_URL ||
      process.env.VITE_SUPABASE_URL ||
      'https://rcqftcrfrlwvyfayfscv.supabase.co'
    )
      .trim()
      .replace(/\/+$/, '');
    const sbKey = (
      process.env.SUPABASE_ANON_KEY ||
      process.env.VITE_SUPABASE_ANON_KEY ||
      'sb_publishable_FqI5dlz7DhMrmyvb2vTQwQ_EMREEnna'
    ).trim();

    if (token.split('.').length === 3 && sbUrl && sbKey) {
      try {
        const sbRes = await fetch(`${sbUrl}/auth/v1/user`, {
          headers: {
            apikey: sbKey,
            Authorization: `Bearer ${token}`
          }
        });
        if (sbRes.ok) {
          const sbJson = (await sbRes.json()) as any;
          if (sbJson?.id) {
            supabaseUser = {
              id: String(sbJson.id),
              email: String(sbJson.email || '').trim().toLowerCase(),
              user_metadata: sbJson.user_metadata || {}
            };
          }
        }
      } catch {
        // Ignore network error and fall through to 401 below
      }
    }

    if (!supabaseUser) {
      return {
        status: 401,
        error:
          err?.code === 'auth/id-token-expired'
            ? 'Your session has expired. Please sign in again.'
            : 'Invalid Firebase or Supabase authentication token.',
        errorCode: err?.code || 'INVALID_TOKEN'
      };
    }
  }

  const uid = decoded?.uid || supabaseUser!.id;
  const email = String(decoded?.email || supabaseUser?.email || '').trim().toLowerCase();
  const isBootstrapOwner =
    email === 'aminamohameditza@gmail.com' && Boolean(decoded ? decoded.email_verified : true);

  let catData: Record<string, any> | null = null;
  let userData: Record<string, any> | null = null;
  let staffData: Record<string, any> | null = null;

  try {
    const [catSnap, userSnap, staffSnap] = await Promise.all([
      admin.db.collection('user_categories').doc(uid).get().catch(() => null),
      admin.db.collection('users').doc(uid).get().catch(() => null),
      admin.db.collection('staff').doc(uid).get().catch(() => null)
    ]);
    catData = catSnap?.exists ? (catSnap.data() || null) : null;
    userData = userSnap?.exists ? (userSnap.data() || null) : null;
    staffData = staffSnap?.exists ? (staffSnap.data() || null) : null;
  } catch {
    // Non-fatal if Firestore lookup lacks IAM during verifyIdToken-only checks; claims still inspected below
  }

  const merged = { ...(staffData || {}), ...(userData || {}), ...(catData || {}) };
  const resolvedRole = String(
    catData?.role ||
      catData?.category ||
      merged.role ||
      (decoded as any).role ||
      (isBootstrapOwner ? 'Super Administrator' : '')
  ).trim();

  const normalizedStatus = String(catData?.accountStatus || merged.status || 'Active');
  const isActive =
    catData?.isActive !== undefined
      ? Boolean(catData.isActive)
      : merged.active !== undefined
      ? Boolean(merged.active)
      : normalizedStatus === 'Active';

  if (
    !isActive ||
    normalizedStatus === 'Suspended' ||
    normalizedStatus === 'Disabled' ||
    normalizedStatus === 'Terminated' ||
    normalizedStatus === 'Inactive'
  ) {
    return {
      status: 403,
      error: 'Your account is inactive or suspended. Access denied.',
      errorCode: 'ACCOUNT_BLOCKED'
    };
  }

  const superAdminRoles = new Set([
    'Super Administrator',
    'Super Admin',
    'super_admin',
    'business_owner'
  ]);

  const isSuperAdmin = isBootstrapOwner || superAdminRoles.has(resolvedRole);
  const orgId = String(
    catData?.organizationId ||
      catData?.businessId ||
      merged.organizationId ||
      merged.businessId ||
      (decoded as any).organizationId ||
      (decoded as any).businessId ||
      'biz-default'
  ).trim();

  const tokenPayload: DecodedIdToken =
    decoded ||
    ({
      uid,
      email,
      email_verified: true,
      aud: 'milemarkettz',
      auth_time: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600,
      iat: Math.floor(Date.now() / 1000),
      iss: 'supabase',
      sub: uid,
      firebase: { identities: {}, sign_in_provider: 'custom' }
    } as unknown as DecodedIdToken);

  return {
    status: 200,
    caller: {
      uid,
      email,
      name: String(catData?.fullName || merged.fullName || merged.name || decoded?.name || supabaseUser?.user_metadata?.full_name || email || 'User'),
      role: resolvedRole || 'Cashier / Sales Staff',
      isSuperAdmin,
      organizationId: orgId,
      businessId: orgId,
      branchId: String(catData?.branchId || merged.branchId || (decoded as any)?.branchId || '').trim(),
      isActive,
      token: tokenPayload
    }
  };
}

export function getDefaultPermissionsForRole(role: string): string[] {
  switch (role) {
    case 'Super Administrator':
    case 'General Manager':
      return [
        'dashboard', 'sales', 'orders', 'payments', 'expenses',
        'products', 'inventory', 'customers', 'suppliers', 'reports',
        'scanner', 'staff', 'branches', 'audit', 'sms', 'tasks', 'settings', 'discounts'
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

export function getDefaultActionPermissionsForRole(role: string): Record<string, string[]> {
  const mods = getDefaultPermissionsForRole(role);
  const actionsByRole =
    role === 'Super Administrator' || role === 'General Manager'
      ? ['view', 'create', 'edit', 'delete', 'approve', 'export', 'print', 'manage']
      : role === 'Sales Manager' || role === 'Accountant'
      ? ['view', 'create', 'edit', 'approve', 'export', 'print']
      : role === 'Operations Manager' || role === 'Inventory Manager'
      ? ['view', 'create', 'edit', 'export', 'print']
      : role === 'Human Resource Manager'
      ? ['view', 'create', 'edit', 'approve', 'export']
      : ['view', 'create', 'print'];

  const out: Record<string, string[]> = {};
  for (const mod of mods) {
    out[mod] = [...actionsByRole];
  }
  return out;
}
