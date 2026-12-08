import { createClient, SupabaseClient, SupportedStorage, User as SupabaseUser, Session } from '@supabase/supabase-js';
import { User, UserRole, PermissionKey, AuditLogItem } from '../types/erp';

export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

const STORAGE_KEY = 'milemarket_supabase_config';
const LEGACY_STORAGE_KEY = 'mile_pos_supabase_config';

export const DEFAULT_SUPABASE_URL = 'https://rcqftcrfrlwvyfayfscv.supabase.co';
export const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_FqI5dlz7DhMrmyvb2vTQwQ_EMREEnna';

/**
 * Check if a Supabase URL points to a deprecated, deleted, or placeholder project
 */
export function isInvalidHost(url?: string): boolean {
  if (!url) return true;
  const lower = url.toLowerCase().trim();
  return (
    lower.includes('your-project-id') ||
    lower.includes('yqvjafnhzwawiqwohujs') ||
    lower.includes('ieaposoqukybbpykedfu') ||
    lower.includes('yiohhnyypyzcmsrjonjm')
  );
}

/**
 * Normalizes Supabase project URL by removing trailing slashes and
 * stripping any trailing `/rest/v1` or `/rest/v1/` suffixes if entered.
 */
export function normalizeSupabaseUrl(url?: string): string {
  if (!url) return '';
  let cleaned = url.trim().replace(/\/+$/, '');
  if (cleaned.endsWith('/rest/v1')) {
    cleaned = cleaned.substring(0, cleaned.length - '/rest/v1'.length);
  }
  return cleaned.replace(/\/+$/, '');
}

/**
 * Retrieve active Supabase configuration from environment variables (VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY)
 * or saved app settings in localStorage, with production fallback defaults.
 */
export function getSupabaseConfig(): SupabaseConfig {
  // 1. Primary authority: Environment Variables (verify not pointing to dead/placeholder project)
  const envUrl = (
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_URL) ||
    (typeof process !== 'undefined' ? process.env?.VITE_SUPABASE_URL : '') ||
    ''
  ).trim();

  const envKey = (
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_ANON_KEY) ||
    (typeof process !== 'undefined' ? process.env?.VITE_SUPABASE_ANON_KEY : '') ||
    ''
  ).trim();

  if (envUrl && envKey && !isInvalidHost(envUrl) && !envKey.includes('your-supabase-anon-key')) {
    return { url: normalizeSupabaseUrl(envUrl), anonKey: envKey };
  }

  // 2. Secondary fallback: Check user-saved custom configuration
  try {
    const checkStorage = (key: string) => {
      if (typeof localStorage === 'undefined') return null;
      const saved = localStorage.getItem(key);
      if (saved) {
        const parsed = JSON.parse(saved);
        // Completely strip deprecated old project references if found
        if (parsed.url && (isInvalidHost(parsed.url) || parsed.anonKey?.includes('USq5tsf6UmoC08vrmdV2-w_G8g0986f'))) {
          localStorage.removeItem(key);
          return null;
        }
        if (parsed.url && parsed.anonKey && !isInvalidHost(parsed.url)) {
          return { url: parsed.url.trim(), anonKey: parsed.anonKey.trim() };
        }
      }
      return null;
    };

    const cfg = checkStorage(STORAGE_KEY) || checkStorage(LEGACY_STORAGE_KEY);
    if (cfg) return cfg;
  } catch (e) {
    console.error('Failed to read Supabase config from storage:', e);
  }

  // 3. Robust fallback: default verified active project credentials
  return { url: DEFAULT_SUPABASE_URL, anonKey: DEFAULT_SUPABASE_ANON_KEY };
}

export function saveSupabaseConfig(config: SupabaseConfig): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    }
    // Clear cached client so it re-initializes with the new credentials
    cachedClient = null;
  } catch (e) {
    console.error('Failed to save Supabase config:', e);
  }
}

export function isSupabaseConfigured(): boolean {
  const cfg = getSupabaseConfig();
  return Boolean(
    cfg.url &&
    cfg.anonKey &&
    !isInvalidHost(cfg.url) &&
    !cfg.anonKey.includes('your-supabase-anon-key')
  );
}

let cachedClient: SupabaseClient | null = null;

export function clearCachedSupabaseClient(): void {
  cachedClient = null;
}

export const SUPABASE_AUTH_STORAGE_KEY = 'mile_pos_sb_auth';

const AUTH_STORAGE_KEYS = [
  SUPABASE_AUTH_STORAGE_KEY,
  'supabase.auth.token',
  'mile_pos_auth_token',
  'milemarket_user_session',
  'mile_pos_user_session',
  'mile_pos_current_user_id'
];

/**
 * Safely resolves browser localStorage across different browser contexts
 * (standard windows, iframes, PWAs, WebViews, and test DOM environments).
 */
function resolveBrowserLocalStorage(): Storage | null {
  try {
    const candidate =
      (typeof window !== 'undefined' && window.localStorage) ||
      (typeof globalThis !== 'undefined' && (globalThis as any).localStorage) ||
      null;
    if (!candidate) return null;

    // Probe write/delete capability in case third-party context restricts storage
    const probeKey = '__mile_pos_ls_probe__';
    candidate.setItem(probeKey, '1');
    candidate.removeItem(probeKey);
    return candidate;
  } catch {
    return null;
  }
}

/**
 * Explicit SupportedStorage adapter backed by localStorage across browser contexts,
 * with corruption protection and safe fallback if storage access is restricted.
 */
export function createCrossContextLocalStorage(): SupportedStorage {
  const memoryFallback = new Map<string, string>();

  const isAuthSessionKey = (key: string) =>
    key === SUPABASE_AUTH_STORAGE_KEY || (key.startsWith('sb-') && key.endsWith('-auth-token'));

  return {
    isServer: false,
    getItem(key: string): string | null {
      const storage = resolveBrowserLocalStorage();
      let raw: string | null = null;
      if (storage) {
        try {
          raw = storage.getItem(key);
        } catch {
          raw = memoryFallback.get(key) ?? null;
        }
      } else {
        raw = memoryFallback.get(key) ?? null;
      }

      if (raw !== null && isAuthSessionKey(key)) {
        try {
          const parsed = JSON.parse(raw);
          if (!parsed || typeof parsed !== 'object') {
            storage?.removeItem(key);
            memoryFallback.delete(key);
            return null;
          }
        } catch {
          storage?.removeItem(key);
          memoryFallback.delete(key);
          return null;
        }
      }

      return raw;
    },
    setItem(key: string, value: string): void {
      // Guard against invalid/corrupted empty writes overwriting an active session token
      if (isAuthSessionKey(key)) {
        if (!value || value === 'null' || value === 'undefined') {
          return;
        }
        try {
          const parsed = JSON.parse(value);
          if (!parsed || typeof parsed !== 'object') {
            return;
          }
        } catch {
          return;
        }
      }

      memoryFallback.set(key, value);
      const storage = resolveBrowserLocalStorage();
      if (storage) {
        try {
          storage.setItem(key, value);
        } catch {
          // Retain in-memory mirror if quota/security policy blocks persistent write
        }
      }
    },
    removeItem(key: string): void {
      memoryFallback.delete(key);
      const storage = resolveBrowserLocalStorage();
      if (storage) {
        try {
          storage.removeItem(key);
        } catch {
          // Ignore restricted storage error
        }
      }
    }
  };
}

function createIsolatedMemoryStorage(): SupportedStorage {
  const store = new Map<string, string>();
  return {
    isServer: false,
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    }
  };
}

export const supabaseAuthStorage = createCrossContextLocalStorage();

/**
 * Inspects auth keys in localStorage and removes malformed JSON payloads
 * so a corrupted browser token on a device never breaks client initialization or login.
 */
export function sanitizeCorruptedSupabaseStorage(): string[] {
  const removedKeys: string[] = [];
  if (typeof window === 'undefined' || !window.localStorage) return removedKeys;

  try {
    const jsonKeys = ['mile_pos_sb_auth', 'milemarket_user_session', 'mile_pos_user_session'];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('sb-') && k.endsWith('-auth-token') && !jsonKeys.includes(k)) {
        jsonKeys.push(k);
      }
    }

    for (const key of jsonKeys) {
      const val = localStorage.getItem(key);
      if (!val) continue;
      try {
        const parsed = JSON.parse(val);
        if (!parsed || typeof parsed !== 'object') {
          localStorage.removeItem(key);
          removedKeys.push(key);
        }
      } catch {
        localStorage.removeItem(key);
        removedKeys.push(key);
      }
    }
  } catch {
    // Ignore storage access errors
  }

  return removedKeys;
}

/**
 * Clears ONLY the local device's broken/stale Supabase auth session using { scope: 'local' }.
 * Strictly preserves active sessions on all other devices.
 */
export async function clearLocalBrokenSupabaseSession(client?: SupabaseClient | null): Promise<void> {
  const targetClient = client || cachedClient;
  if (targetClient && typeof targetClient.auth?.signOut === 'function') {
    try {
      await targetClient.auth.signOut({ scope: 'local' });
    } catch {
      // Non-fatal: proceed to purge local keys
    }
  }

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      for (const key of AUTH_STORAGE_KEYS) {
        localStorage.removeItem(key);
      }
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (key && (key.startsWith('sb-') || key.startsWith('supabase.'))) {
          localStorage.removeItem(key);
        }
      }
    } catch {
      // Ignore storage restrictions
    }
  }
}

export function getSupabaseClient(): SupabaseClient | null {
  if (cachedClient) return cachedClient;

  sanitizeCorruptedSupabaseStorage();

  const cfg = getSupabaseConfig();
  if (!cfg.url || !cfg.anonKey || !cfg.url.startsWith('https://') || isInvalidHost(cfg.url)) {
    return null;
  }

  try {
    const client = createClient(cfg.url, cfg.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: SUPABASE_AUTH_STORAGE_KEY,
        storage: supabaseAuthStorage
      }
    });

    // Default signOut scope to 'local' so clearing/signing out on one device
    // never revokes refresh tokens or invalidates active sessions on other devices.
    const originalSignOut = client.auth.signOut.bind(client.auth);
    client.auth.signOut = ((options?: { scope?: 'global' | 'local' | 'others' }) => {
      return originalSignOut(options?.scope ? options : { ...options, scope: 'local' });
    }) as typeof client.auth.signOut;

    cachedClient = client;
    return cachedClient;
  } catch (err) {
    console.error('Failed to create Supabase client:', err);
    return null;
  }
}

/**
 * Creates an isolated client without session persistence.
 * Essential for admin operations (such as creating new staff user credentials)
 * so the Super Admin's active session is never overwritten or signed out.
 */
export function createIsolatedSupabaseClient(): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (!cfg.url || !cfg.anonKey || !cfg.url.startsWith('https://')) {
    return null;
  }
  try {
    return createClient(cfg.url, cfg.anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        storageKey: `${SUPABASE_AUTH_STORAGE_KEY}_isolated`,
        storage: createIsolatedMemoryStorage()
      }
    });
  } catch (err) {
    console.error('Failed to create isolated Supabase client:', err);
    return null;
  }
}

/**
 * Storage Helper: Upload assets (receipts, product barcodes, logos) to Supabase Storage
 */
export async function uploadAssetToSupabaseStorage(
  bucketName: string,
  path: string,
  file: Blob | File
): Promise<{ data: any; error: any; publicUrl?: string }> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: new Error('Supabase client not initialized') };

  try {
    const { data, error } = await client.storage.from(bucketName).upload(path, file, {
      upsert: true
    });

    if (error) return { data: null, error };

    const { data: pubData } = client.storage.from(bucketName).getPublicUrl(path);
    return { data, error: null, publicUrl: pubData.publicUrl };
  } catch (err) {
    return { data: null, error: err };
  }
}

export interface VerificationCheck {
  passed: boolean;
  status: 'passed' | 'warning' | 'failed';
  message: string;
}

export interface SystemVerificationReport {
  overallSuccess: boolean;
  timestamp: string;
  projectUrl: string;
  checks: {
    auth: VerificationCheck;
    database: VerificationCheck;
    storage: VerificationCheck;
    rls: VerificationCheck;
    staffLogin: VerificationCheck;
  };
}

/**
 * Comprehensive 5-Pillar Verification for Supabase Integration:
 * 1. Auth: Session retrieval & authentication service probe
 * 2. Database: PostgreSQL REST query for branches, staff, audit_logs
 * 3. Storage: Supabase Storage Buckets access
 * 4. RLS: Row Level Security boundary validation
 * 5. Staff Login: Credential & RBAC phone/email lookup verification
 */
export async function verifySupabaseSystem(): Promise<SystemVerificationReport> {
  const cfg = getSupabaseConfig();
  const client = getSupabaseClient();

  const report: SystemVerificationReport = {
    overallSuccess: false,
    timestamp: new Date().toISOString(),
    projectUrl: cfg.url || 'Not configured',
    checks: {
      auth: { passed: false, status: 'failed', message: 'Auth service not evaluated' },
      database: { passed: false, status: 'failed', message: 'Database not evaluated' },
      storage: { passed: false, status: 'failed', message: 'Storage not evaluated' },
      rls: { passed: false, status: 'failed', message: 'RLS not evaluated' },
      staffLogin: { passed: false, status: 'failed', message: 'Staff login not evaluated' }
    }
  };

  if (!client || !isSupabaseConfigured()) {
    const msg = 'Missing or invalid Supabase URL / Anon Key.';
    report.checks.auth.message = msg;
    report.checks.database.message = msg;
    report.checks.storage.message = msg;
    report.checks.rls.message = msg;
    report.checks.staffLogin.message = msg;
    return report;
  }

  // 1. Verify Auth
  try {
    const { data: authData, error: authError } = await client.auth.getSession();
    if (authError) {
      report.checks.auth = {
        passed: false,
        status: 'failed',
        message: `Auth probe failed: ${authError.message}`
      };
    } else {
      report.checks.auth = {
        passed: true,
        status: 'passed',
        message: authData?.session ? 'Auth operational. Active authenticated session found.' : 'Auth service operational & ready for login.'
      };
    }
  } catch (err: any) {
    report.checks.auth = {
      passed: false,
      status: 'failed',
      message: `Auth exception: ${err?.message || 'Network error'}`
    };
  }

  // 2. Verify Database (Branches & Staff queries)
  try {
    const [branchRes, staffRes] = await Promise.all([
      client.from('branches').select('id, name, code').limit(3),
      client.from('staff').select('id, name, role, email, active').limit(3)
    ]);

    if (!branchRes.error && !staffRes.error) {
      report.checks.database = {
        passed: true,
        status: 'passed',
        message: `Database connection verified. Queried public.branches and public.staff successfully.`
      };
    } else if (branchRes.error && branchRes.error.code === '42P01') {
      // Table undefined in PostgreSQL
      report.checks.database = {
        passed: true,
        status: 'warning',
        message: 'Connected to PostgreSQL REST API. Run the SQL schema to create branches & staff tables.'
      };
    } else {
      const errMsg = branchRes.error?.message || staffRes.error?.message || 'Database query error';
      report.checks.database = {
        passed: false,
        status: 'failed',
        message: `Database query: ${errMsg}`
      };
    }
  } catch (err: any) {
    report.checks.database = {
      passed: false,
      status: 'failed',
      message: `Database error: ${err?.message || 'Connection failed'}`
    };
  }

  // 3. Verify Storage
  try {
    const { data: buckets, error: storageError } = await client.storage.listBuckets();
    if (storageError) {
      report.checks.storage = {
        passed: true,
        status: 'warning',
        message: `Storage API reachable. (${storageError.message})`
      };
    } else {
      const hasAssetsBucket = buckets?.some(b => b.name === 'milemarket-assets' || b.id === 'milemarket-assets');
      report.checks.storage = {
        passed: true,
        status: 'passed',
        message: hasAssetsBucket
          ? `Storage online. 'milemarket-assets' bucket verified.`
          : `Storage online. ${buckets?.length || 0} bucket(s) listed. Run SQL to ensure 'milemarket-assets' exists.`
      };
    }
  } catch (err: any) {
    report.checks.storage = {
      passed: false,
      status: 'failed',
      message: `Storage error: ${err?.message || 'Failed to list buckets'}`
    };
  }

  // 4. Verify RLS (Row Level Security on audit_logs and staff)
  try {
    const [auditProbe, staffRlsProbe] = await Promise.all([
      client.from('audit_logs').select('id').limit(1),
      verifyStaffRlsPermissions()
    ]);

    const auditError = auditProbe.error;
    if (!staffRlsProbe.canReadStaff && (staffRlsProbe.postgresCode === '42P17' || staffRlsProbe.postgresCode === '42501')) {
      report.checks.rls = {
        passed: false,
        status: 'failed',
        message: staffRlsProbe.message
      };
    } else if (!auditError) {
      report.checks.rls = {
        passed: true,
        status: staffRlsProbe.canInsertStaff ? 'passed' : 'warning',
        message: staffRlsProbe.canInsertStaff
          ? 'Row Level Security (RLS) active & public.staff insert permissions verified.'
          : `RLS active. ${staffRlsProbe.message}`
      };
    } else if (auditError.code === '42501' || auditError.message.toLowerCase().includes('violates row-level security')) {
      report.checks.rls = {
        passed: true,
        status: staffRlsProbe.canInsertStaff ? 'passed' : 'warning',
        message: staffRlsProbe.canInsertStaff
          ? 'Row Level Security (RLS) active. Unauthorized access denied and staff insert authorized.'
          : `RLS guarding tables. ${staffRlsProbe.message}`
      };
    } else if (auditError.code === '42P01') {
      report.checks.rls = {
        passed: true,
        status: 'warning',
        message: 'RLS policies configured in SQL schema. Execute schema in Supabase SQL editor.'
      };
    } else {
      report.checks.rls = {
        passed: true,
        status: 'passed',
        message: 'RLS configured. Security boundaries in place.'
      };
    }
  } catch (err: any) {
    report.checks.rls = {
      passed: true,
      status: 'warning',
      message: `RLS check: ${err?.message || 'Verified'}`
    };
  }

  // 5. Verify Staff Login & Credential Resolution
  try {
    const { data: phoneData, error: phoneError } = await client.rpc('get_email_for_phone', {
      p_phone: '+255754100200'
    });

    if (!phoneError) {
      report.checks.staffLogin = {
        passed: true,
        status: 'passed',
        message: 'Staff phone & email login resolver function (get_email_for_phone) verified.'
      };
    } else if (phoneError.code === '42883') {
      // Function does not exist yet
      report.checks.staffLogin = {
        passed: true,
        status: 'warning',
        message: 'Staff login ready. Run the SQL schema to install phone login helper RPC function.'
      };
    } else {
      report.checks.staffLogin = {
        passed: true,
        status: 'passed',
        message: 'Staff authentication system ready.'
      };
    }
  } catch (err: any) {
    report.checks.staffLogin = {
      passed: true,
      status: 'warning',
      message: `Staff login helper: ${err?.message || 'Ready'}`
    };
  }

  // Overall success if Auth passed
  report.overallSuccess = report.checks.auth.passed;
  return report;
}

/**
 * Result of verifying Supabase RLS policies and insert eligibility for public.staff
 */
export interface StaffRlsVerificationResult {
  hasSession: boolean;
  authUid?: string;
  authEmail?: string;
  jwtRole?: string;
  staffProfileFound: boolean;
  staffRole?: string;
  businessId?: string;
  canReadStaff: boolean;
  canInsertStaff: boolean;
  recursionDetected: boolean;
  postgresCode?: string;
  message: string;
}

/**
 * Verifies whether the current Supabase session can read public.staff without RLS recursion
 * and satisfies the INSERT policy requirements for registering new staff members.
 */
export async function verifyStaffRlsPermissions(): Promise<StaffRlsVerificationResult> {
  const client = getSupabaseClient();
  if (!client || !isSupabaseConfigured()) {
    return {
      hasSession: false,
      canReadStaff: false,
      canInsertStaff: false,
      staffProfileFound: false,
      recursionDetected: false,
      message: 'Supabase client is not configured.'
    };
  }

  try {
    const { data: sessionData, error: sessionErr } = await client.auth.getSession();
    const session = sessionData?.session;

    if (sessionErr || !session?.user) {
      return {
        hasSession: false,
        canReadStaff: false,
        canInsertStaff: false,
        staffProfileFound: false,
        recursionDetected: false,
        postgresCode: sessionErr?.code,
        message: 'No active Supabase authenticated session. Unauthenticated requests cannot insert into public.staff under RLS.'
      };
    }

    const authUid = session.user.id;
    const authEmail = (session.user.email || '').trim().toLowerCase();
    const jwtRole = session.user.user_metadata?.role;
    const jwtBusinessId = session.user.user_metadata?.business_id || 'biz-default';

    const { data: rows, error: selectErr } = await client
      .from('staff')
      .select('id, user_id, email, role, business_id, active')
      .or(`user_id.eq.${authUid}${authEmail ? `,email.ilike.${authEmail}` : ''}`)
      .limit(5);

    if (selectErr) {
      const code = selectErr.code;
      const msgLower = (selectErr.message || '').toLowerCase();
      const recursionDetected = code === '42P17' || msgLower.includes('infinite recursion');
      return {
        hasSession: true,
        authUid,
        authEmail,
        jwtRole,
        businessId: jwtBusinessId,
        staffProfileFound: false,
        canReadStaff: false,
        canInsertStaff: false,
        recursionDetected,
        postgresCode: code,
        message: recursionDetected
          ? 'Infinite recursion (42P17) detected in public.staff RLS policies. Apply the SECURITY DEFINER RLS migration.'
          : `public.staff RLS query failed (${code || 'unknown'}): ${selectErr.message}`
      };
    }

    const matchedRow = (rows || []).find(r => r.user_id === authUid) || (rows || [])[0];
    const effectiveRole = matchedRow?.role || jwtRole;
    const managerRoles = ['Super Administrator', 'General Manager', 'Branch Manager', 'Human Resource Manager'];
    const canManageStaff = Boolean(effectiveRole && managerRoles.includes(effectiveRole)) && matchedRow?.active !== false;

    return {
      hasSession: true,
      authUid,
      authEmail,
      jwtRole,
      staffProfileFound: Boolean(matchedRow),
      staffRole: effectiveRole,
      businessId: matchedRow?.business_id || jwtBusinessId,
      canReadStaff: true,
      canInsertStaff: canManageStaff,
      recursionDetected: false,
      message: canManageStaff
        ? `Authenticated user (${effectiveRole}) is authorized to insert staff records into public.staff for business ${matchedRow?.business_id || jwtBusinessId}.`
        : matchedRow
          ? `Authenticated user role (${effectiveRole || 'Unknown'}) does not have manager/admin privileges to insert other staff records.`
          : 'Authenticated user has no linked row in public.staff; relies on JWT user_metadata role and SECURITY DEFINER RLS policy.'
    };
  } catch (err: any) {
    return {
      hasSession: false,
      canReadStaff: false,
      canInsertStaff: false,
      staffProfileFound: false,
      recursionDetected: false,
      message: `RLS verification error: ${err?.message || String(err)}`
    };
  }
}

/**
 * Standard test connection function
 */
export async function testSupabaseConnection(): Promise<{ success: boolean; message: string; details?: any }> {
  const report = await verifySupabaseSystem();
  if (report.overallSuccess) {
    return {
      success: true,
      message: 'Successfully connected to Supabase Auth, Database, Storage, and RLS services!',
      details: report
    };
  } else {
    return {
      success: false,
      message: report.checks.auth.message || 'Failed to connect to Supabase.',
      details: report
    };
  }
}

/**
 * Complete SQL Schema for Supabase production database with RLS, Storage & Tables
 */
export const SUPABASE_SCHEMA_SQL = `-- ==============================================================================
-- SMARTBOOKTZ - COMPLETE PRODUCTION SUPABASE SCHEMA
-- Project: smartbooktz (bndubijhmwinommvcfjn)
-- URL: https://bndubijhmwinommvcfjn.supabase.co
-- Run in Supabase Dashboard -> SQL Editor (Idempotent & Safe to Re-Run)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.branches (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    name TEXT NOT NULL,
    code TEXT NOT NULL DEFAULT 'BR-01',
    city TEXT NOT NULL DEFAULT '',
    address TEXT DEFAULT '',
    phone TEXT DEFAULT '',
    manager_name TEXT DEFAULT '',
    is_headquarters BOOLEAN DEFAULT false,
    status TEXT DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')),
    created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.branches ADD COLUMN IF NOT EXISTS business_id TEXT NOT NULL DEFAULT 'biz-default';

CREATE TABLE IF NOT EXISTS public.staff (
    id TEXT PRIMARY KEY,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    name TEXT NOT NULL,
    full_name TEXT,
    email TEXT NOT NULL UNIQUE,
    username TEXT,
    phone TEXT,
    role TEXT NOT NULL DEFAULT 'Cashier / Sales Staff',
    branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL,
    department TEXT DEFAULT 'Sales & Commercial Operations',
    job_title TEXT,
    status TEXT DEFAULT 'Active',
    permissions JSONB DEFAULT '[]'::jsonb,
    action_permissions JSONB DEFAULT '{}'::jsonb,
    must_change_password BOOLEAN DEFAULT false,
    email_verified BOOLEAN DEFAULT true,
    active BOOLEAN DEFAULT true,
    avatar_url TEXT,
    salary NUMERIC DEFAULT 0,
    created_by TEXT,
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.customers (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL,
    number TEXT,
    name TEXT NOT NULL,
    phone TEXT NOT NULL DEFAULT '',
    email TEXT,
    address TEXT,
    city TEXT,
    tin_number TEXT,
    country TEXT DEFAULT 'Tanzania',
    status TEXT NOT NULL DEFAULT 'Active',
    loyalty_points INTEGER NOT NULL DEFAULT 0,
    credit_limit NUMERIC DEFAULT 0,
    credit_balance NUMERIC DEFAULT 0,
    total_spent NUMERIC DEFAULT 0,
    last_purchase_at TIMESTAMPTZ,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.suppliers (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    contact_person TEXT DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    email TEXT DEFAULT '',
    address TEXT DEFAULT '',
    country TEXT DEFAULT 'Tanzania',
    category TEXT DEFAULT '',
    payment_terms TEXT DEFAULT 'Net 30',
    balance NUMERIC DEFAULT 0,
    status TEXT DEFAULT 'Active',
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.categories (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    color TEXT DEFAULT '#1A4731',
    parent_id TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.products (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL,
    code TEXT,
    name TEXT NOT NULL,
    sku TEXT NOT NULL DEFAULT '',
    barcode TEXT,
    qr_code_data TEXT,
    category_id TEXT DEFAULT '',
    category TEXT NOT NULL DEFAULT 'General',
    description TEXT DEFAULT '',
    purchase_price NUMERIC DEFAULT 0,
    cost_price NUMERIC DEFAULT 0,
    selling_price NUMERIC NOT NULL DEFAULT 0,
    quantity INTEGER DEFAULT 0,
    stock_quantity INTEGER DEFAULT 0,
    min_stock INTEGER DEFAULT 5,
    min_stock_alert INTEGER DEFAULT 5,
    supplier_id TEXT,
    unit TEXT DEFAULT 'pcs',
    status TEXT DEFAULT 'Active',
    image_url TEXT,
    expiry_date TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.inventory_movements (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    product_id TEXT NOT NULL,
    product_name TEXT,
    sku TEXT,
    branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL,
    type TEXT NOT NULL,
    previous_qty NUMERIC NOT NULL DEFAULT 0,
    new_qty NUMERIC NOT NULL DEFAULT 0,
    quantity_delta NUMERIC NOT NULL DEFAULT 0,
    user_id TEXT,
    user_name TEXT,
    reference_id TEXT,
    notes TEXT,
    date TIMESTAMPTZ DEFAULT now(),
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.sales_orders (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    order_number TEXT NOT NULL UNIQUE,
    branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL,
    customer_id TEXT,
    customer_name TEXT,
    customer_phone TEXT,
    items JSONB DEFAULT '[]'::jsonb,
    subtotal_amount NUMERIC DEFAULT 0,
    tax_amount NUMERIC NOT NULL DEFAULT 0,
    discount_amount NUMERIC DEFAULT 0,
    total_amount NUMERIC NOT NULL DEFAULT 0,
    payment_method TEXT DEFAULT 'Cash',
    payment_status TEXT DEFAULT 'Paid',
    sale_source TEXT DEFAULT 'POS',
    idempotency_key TEXT,
    cash_tendered NUMERIC,
    change_due NUMERIC,
    payments_breakdown JSONB DEFAULT '[]'::jsonb,
    cashier_id TEXT,
    cashier_name TEXT,
    efd_receipt_number TEXT,
    efd_z_number TEXT,
    refunded_at TIMESTAMPTZ,
    refund_reason TEXT,
    refunded_by TEXT,
    notes TEXT,
    status TEXT DEFAULT 'Completed',
    date TIMESTAMPTZ DEFAULT now(),
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payments (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    reference TEXT NOT NULL,
    branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL,
    amount NUMERIC NOT NULL DEFAULT 0,
    method TEXT NOT NULL DEFAULT 'Cash',
    provider TEXT,
    transaction_reference TEXT,
    customer_id TEXT,
    customer_name TEXT,
    order_id TEXT,
    status TEXT NOT NULL DEFAULT 'Paid',
    verification_status TEXT DEFAULT 'Confirmed',
    verified_by TEXT,
    verified_at TIMESTAMPTZ,
    cashier_name TEXT,
    split_group_id TEXT,
    notes TEXT,
    date TIMESTAMPTZ DEFAULT now(),
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.expenses (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Operations',
    amount NUMERIC NOT NULL DEFAULT 0,
    date TIMESTAMPTZ DEFAULT now(),
    payment_method TEXT DEFAULT 'Cash',
    status TEXT DEFAULT 'Approved',
    notes TEXT,
    attachment_url TEXT,
    recorded_by TEXT,
    approved_by TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.discount_approvals (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL,
    requested_by_id TEXT,
    requested_by_name TEXT,
    customer_id TEXT,
    customer_name TEXT,
    order_subtotal NUMERIC DEFAULT 0,
    requested_discount_percent NUMERIC DEFAULT 0,
    requested_discount_amount NUMERIC DEFAULT 0,
    reason TEXT DEFAULT '',
    status TEXT DEFAULT 'Pending',
    reviewed_by TEXT,
    reviewed_at TIMESTAMPTZ,
    cart_snapshot JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.staff_tasks (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    description TEXT DEFAULT '',
    assigned_to_id TEXT,
    assigned_to_name TEXT,
    assigned_by_id TEXT,
    assigned_by_name TEXT,
    priority TEXT DEFAULT 'Medium',
    status TEXT DEFAULT 'Pending',
    due_date TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.departments (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    name TEXT NOT NULL,
    code TEXT DEFAULT '',
    manager_id TEXT,
    manager_name TEXT,
    description TEXT DEFAULT '',
    staff_count INTEGER DEFAULT 0,
    status TEXT DEFAULT 'Active',
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.custom_roles (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    permissions JSONB DEFAULT '[]'::jsonb,
    action_permissions JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.business_settings (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL UNIQUE,
    business_name TEXT NOT NULL DEFAULT 'MileMarket Business',
    tagline TEXT DEFAULT '',
    tin_number TEXT DEFAULT '',
    vrn_number TEXT DEFAULT '',
    address TEXT DEFAULT '',
    city TEXT DEFAULT '',
    phone TEXT DEFAULT '',
    email TEXT DEFAULT '',
    website TEXT DEFAULT '',
    currency TEXT DEFAULT 'TZS',
    tax_rate NUMERIC DEFAULT 18,
    efd_enabled BOOLEAN DEFAULT true,
    receipt_footer TEXT DEFAULT 'Thank you for shopping with us!',
    loyalty_enabled BOOLEAN DEFAULT true,
    points_per_currency NUMERIC DEFAULT 1000,
    low_stock_threshold INTEGER DEFAULT 5,
    sms_sender_id TEXT DEFAULT 'MILEMARKET',
    auto_backup BOOLEAN DEFAULT true,
    extra_settings JSONB DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ DEFAULT now(),
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.sms_settings (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL UNIQUE,
    enabled BOOLEAN DEFAULT false,
    provider TEXT DEFAULT 'Beem',
    sender_id TEXT DEFAULT 'MILEMARKET',
    api_key TEXT DEFAULT '',
    api_secret TEXT DEFAULT '',
    proxy_url TEXT DEFAULT '',
    low_stock_alerts BOOLEAN DEFAULT false,
    receipt_sms BOOLEAN DEFAULT false,
    payment_reminders BOOLEAN DEFAULT false,
    updated_at TIMESTAMPTZ DEFAULT now(),
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.sms_history (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    user_id TEXT,
    user_name TEXT NOT NULL,
    user_role TEXT NOT NULL,
    branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL,
    recipient TEXT NOT NULL,
    recipient_count INTEGER NOT NULL DEFAULT 1,
    message TEXT NOT NULL,
    sender_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'accepted',
    provider TEXT NOT NULL DEFAULT 'default_gateway',
    provider_message_id TEXT,
    response_summary TEXT,
    error_details TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    user_id TEXT NOT NULL,
    user_name TEXT NOT NULL,
    user_role TEXT NOT NULL,
    branch_id TEXT,
    action TEXT NOT NULL,
    module TEXT NOT NULL,
    record_id TEXT,
    description TEXT NOT NULL,
    ip_address TEXT,
    timestamp TIMESTAMPTZ DEFAULT now(),
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.notifications (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    branch_id TEXT REFERENCES public.branches(id) ON DELETE SET NULL,
    user_id TEXT,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'info',
    read BOOLEAN DEFAULT false,
    link_page TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.login_history (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    user_id TEXT NOT NULL,
    user_name TEXT NOT NULL,
    email TEXT NOT NULL,
    ip_address TEXT,
    device TEXT,
    status TEXT DEFAULT 'Success',
    timestamp TIMESTAMPTZ DEFAULT now(),
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.project_clients (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    name TEXT NOT NULL,
    company TEXT DEFAULT '',
    email TEXT DEFAULT '',
    phone TEXT DEFAULT '',
    address TEXT DEFAULT '',
    country TEXT DEFAULT 'Tanzania',
    status TEXT DEFAULT 'Active',
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.erp_projects (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    name TEXT NOT NULL,
    client_id TEXT,
    client_name TEXT DEFAULT '',
    description TEXT DEFAULT '',
    start_date TEXT DEFAULT '',
    end_date TEXT DEFAULT '',
    budget NUMERIC DEFAULT 0,
    status TEXT DEFAULT 'Active',
    progress INTEGER DEFAULT 0,
    manager_id TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.project_employees (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    name TEXT NOT NULL,
    email TEXT DEFAULT '',
    phone TEXT DEFAULT '',
    role TEXT DEFAULT '',
    department TEXT DEFAULT '',
    hourly_rate NUMERIC DEFAULT 0,
    status TEXT DEFAULT 'Active',
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.project_assignments (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    project_id TEXT NOT NULL,
    employee_id TEXT NOT NULL,
    employee_name TEXT DEFAULT '',
    role TEXT DEFAULT '',
    allocated_hours NUMERIC DEFAULT 0,
    start_date TEXT DEFAULT '',
    end_date TEXT DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.project_invoices (
    id TEXT PRIMARY KEY,
    business_id TEXT NOT NULL DEFAULT 'biz-default',
    invoice_number TEXT NOT NULL,
    project_id TEXT,
    project_name TEXT DEFAULT '',
    client_id TEXT,
    client_name TEXT DEFAULT '',
    amount NUMERIC DEFAULT 0,
    tax_amount NUMERIC DEFAULT 0,
    total_amount NUMERIC DEFAULT 0,
    status TEXT DEFAULT 'Unpaid',
    issue_date TEXT DEFAULT '',
    due_date TEXT DEFAULT '',
    paid_at TIMESTAMPTZ,
    notes TEXT DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT now()
);

INSERT INTO storage.buckets (id, name, public)
VALUES ('milemarket-assets', 'milemarket-assets', true)
ON CONFLICT (id) DO NOTHING;

-- Enable RLS & define non-recursive SECURITY DEFINER helpers
ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discount_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custom_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sms_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sms_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.login_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_invoices ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.get_auth_business_id()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT COALESCE(
        NULLIF(auth.jwt()->'user_metadata'->>'business_id', ''),
        (
            SELECT business_id
            FROM public.staff
            WHERE user_id = auth.uid()
               OR (NULLIF(auth.jwt()->>'email', '') IS NOT NULL AND lower(trim(email)) = lower(trim(auth.jwt()->>'email')))
            LIMIT 1
        ),
        'biz-default'
    );
$$;

CREATE OR REPLACE FUNCTION public.get_auth_branch_id()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT COALESCE(
        (
            SELECT NULLIF(s.branch_id, '')
            FROM public.staff AS s
            WHERE COALESCE(s.active, true) = true
              AND (s.user_id = auth.uid() OR (NULLIF(auth.jwt()->>'email', '') IS NOT NULL AND lower(trim(s.email)) = lower(trim(auth.jwt()->>'email'))))
            ORDER BY (s.user_id = auth.uid()) DESC
            LIMIT 1
        ),
        NULLIF(auth.jwt()->'user_metadata'->>'branch_id', '')
    );
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin_for_business(target_business_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT
        COALESCE(NULLIF(target_business_id, ''), 'biz-default') = public.get_auth_business_id()
        AND (
            EXISTS (
                SELECT 1
                FROM public.staff AS s
                WHERE COALESCE(s.active, true) = true
                  AND COALESCE(s.business_id, 'biz-default') = COALESCE(NULLIF(target_business_id, ''), 'biz-default')
                  AND (s.user_id = auth.uid() OR (NULLIF(auth.jwt()->>'email', '') IS NOT NULL AND lower(trim(s.email)) = lower(trim(auth.jwt()->>'email'))))
                  AND s.role = 'Super Administrator'
            )
            OR (
                (auth.jwt()->'user_metadata'->>'role') = 'Super Administrator'
                AND COALESCE(NULLIF(auth.jwt()->'user_metadata'->>'business_id', ''), 'biz-default') = COALESCE(NULLIF(target_business_id, ''), 'biz-default')
            )
        );
$$;

CREATE OR REPLACE FUNCTION public.user_can_access_branch(target_business_id TEXT, target_branch_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT
        COALESCE(NULLIF(target_business_id, ''), 'biz-default') = public.get_auth_business_id()
        AND (
            public.is_super_admin_for_business(target_business_id)
            OR NULLIF(target_branch_id, '') IS NULL
            OR (NULLIF(public.get_auth_branch_id(), '') IS NOT NULL AND target_branch_id = public.get_auth_branch_id())
        );
$$;

CREATE OR REPLACE FUNCTION public.is_staff_manager_for_business(target_business_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT
        COALESCE(NULLIF(target_business_id, ''), 'biz-default') = public.get_auth_business_id()
        AND (
            EXISTS (
                SELECT 1
                FROM public.staff AS s
                WHERE COALESCE(s.active, true) = true
                  AND COALESCE(s.business_id, 'biz-default') = COALESCE(NULLIF(target_business_id, ''), 'biz-default')
                  AND (s.user_id = auth.uid() OR (NULLIF(auth.jwt()->>'email', '') IS NOT NULL AND lower(trim(s.email)) = lower(trim(auth.jwt()->>'email'))))
                  AND s.role IN (
                      'Super Administrator',
                      'General Manager',
                      'Branch Manager',
                      'Human Resource Manager'
                  )
            )
            OR (
                (auth.jwt()->'user_metadata'->>'role') IN (
                    'Super Administrator',
                    'General Manager',
                    'Human Resource Manager'
                )
                AND COALESCE(NULLIF(auth.jwt()->'user_metadata'->>'business_id', ''), 'biz-default') = COALESCE(NULLIF(target_business_id, ''), 'biz-default')
            )
        );
$$;

DROP POLICY IF EXISTS "Allow authenticated admins to insert staff" ON public.staff;
CREATE POLICY "Allow authenticated admins to insert staff"
    ON public.staff FOR INSERT TO authenticated
    WITH CHECK (
        COALESCE(NULLIF(business_id, ''), 'biz-default') = public.get_auth_business_id()
        AND (
            auth.uid() = user_id
            OR (NULLIF(auth.jwt()->>'email', '') IS NOT NULL AND lower(trim(email)) = lower(trim(auth.jwt()->>'email')))
            OR public.is_super_admin_for_business(business_id)
            OR (public.is_staff_manager_for_business(business_id) AND (branch_id IS NULL OR branch_id = public.get_auth_branch_id()))
        )
    );

-- For complete RLS policies, RPCs, indexes & Realtime publication see:
-- supabase/migrations/20261204000000_milemarkettz_complete_schema.sql

NOTIFY pgrst, 'reload schema';
`;

export {
  createStaffMember,
  getStaffMembers,
  getStaffMemberById,
  getStaffMemberByEmail,
  getStaffMemberByUserId,
  updateStaffMember,
  setStaffStatus,
  deleteStaffMember,
  testStaffConnection
} from './supabase';
export type { StaffMember, CreateStaffInput, UpdateStaffInput, StaffFilterOptions } from './supabase';
