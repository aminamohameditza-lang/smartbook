import { getSupabaseClient, getSupabaseConfig, isSupabaseConfigured } from '../lib/supabaseClient';
import type { ErpDatabase, User } from '../types/erp';

export interface AuthDiagnosticState {
  timestamp: string;
  context: string;
  supabaseConfigured: boolean;
  projectUrl: string;
  hasClient: boolean;
  sessionFound: boolean;
  user: {
    id?: string;
    email?: string;
    role?: string;
  } | null;
  sessionExpiresAt?: number | null;
  isExpired?: boolean;
  browserStorage: {
    localStorageKeysFound: string[];
    cookies: {
      hasSupabaseAuthToken: boolean;
      allCookieNames: string[];
    };
  };
  mismatchDetected: boolean;
  summary: string;
}

/**
 * Diagnostic utility that inspects and logs the current Supabase session,
 * checks document.cookie for 'supabase-auth-token' and other auth cookies,
 * and compares client state with browser storage state.
 */
export async function logAuthState(context: string = 'General'): Promise<AuthDiagnosticState> {
  const timestamp = new Date().toISOString();
  const cfg = getSupabaseConfig();
  const configured = isSupabaseConfigured();
  const supabase = getSupabaseClient();

  // 1. Inspect Browser Cookies
  const cookieHeader = typeof document !== 'undefined' ? document.cookie : '';
  const cookiePairs = cookieHeader ? cookieHeader.split(';').map(c => c.trim()) : [];
  const cookieNames = cookiePairs.map(c => c.split('=')[0].trim()).filter(Boolean);
  const hasSupabaseAuthToken = cookieNames.includes('supabase-auth-token') ||
    cookieNames.some(name => name.includes('supabase') || name.includes('sb-'));

  // 2. Inspect LocalStorage
  const localStorageKeys: string[] = [];
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const keysToCheck = [
        'mile_pos_sb_auth',
        'supabase.auth.token',
        'mile_pos_auth_token',
        'milemarket_user_session',
        'mile_pos_user_session',
        'mile_pos_current_user_id',
        'sb-rcqftcrfrlwvyfayfscv-auth-token',
        'sb-yiohhnyypyzcmsrjonjm-auth-token'
      ];
      for (const k of keysToCheck) {
        if (localStorage.getItem(k) !== null) {
          localStorageKeys.push(k);
        }
      }
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && (key.startsWith('sb-') || key.includes('supabase')) && !localStorageKeys.includes(key)) {
          localStorageKeys.push(key);
        }
      }
    } catch {}
  }

  // 3. Inspect Active Supabase Client Session
  let sessionFound = false;
  let user: { id?: string; email?: string; role?: string } | null = null;
  let expiresAt: number | null = null;
  let isExpired = false;

  if (supabase && configured) {
    try {
      const { data, error } = await supabase.auth.getSession();
      if (!error && data?.session) {
        sessionFound = true;
        const s = data.session;
        expiresAt = s.expires_at || null;
        if (expiresAt && expiresAt < Math.floor(Date.now() / 1000)) {
          isExpired = true;
        }
        if (s.user) {
          user = {
            id: s.user.id,
            email: s.user.email,
            role: s.user.user_metadata?.role || s.user.role
          };
        }
      }
    } catch (e: any) {
      console.warn(`[AuthDiagnostic:${context}] Error retrieving session from client:`, e?.message);
    }
  }

  // 4. Compare Client State with Browser Storage
  const storageHasSession = localStorageKeys.length > 0 || hasSupabaseAuthToken;
  const mismatchDetected = (sessionFound && !storageHasSession) || (!sessionFound && storageHasSession);

  let summary = '';
  if (sessionFound && !isExpired) {
    summary = `Authenticated as ${user?.email || user?.id} (session valid until ${expiresAt ? new Date(expiresAt * 1000).toLocaleTimeString() : 'N/A'})`;
  } else if (sessionFound && isExpired) {
    summary = `Session exists for ${user?.email} but is EXPIRED; refresh required`;
  } else if (storageHasSession) {
    summary = `Browser storage contains auth tokens but active Supabase client has no session (possible token mismatch or corruption)`;
  } else {
    summary = `No active session or storage credentials (clean unauthenticated state)`;
  }

  const diagnosticResult: AuthDiagnosticState = {
    timestamp,
    context,
    supabaseConfigured: configured,
    projectUrl: cfg.url || 'Not configured',
    hasClient: Boolean(supabase),
    sessionFound,
    user,
    sessionExpiresAt: expiresAt,
    isExpired,
    browserStorage: {
      localStorageKeysFound: localStorageKeys,
      cookies: {
        hasSupabaseAuthToken,
        allCookieNames: cookieNames
      }
    },
    mismatchDetected,
    summary
  };

  // Log in structured, readable format
  console.info(`[AuthDiagnostic:${context}] State check:`, {
    context,
    summary,
    projectUrl: cfg.url,
    sessionFound,
    isExpired,
    user: user ? `${user.email} (${user.id})` : null,
    hasCookieToken: hasSupabaseAuthToken,
    storageKeys: localStorageKeys,
    mismatchDetected
  });

  return diagnosticResult;
}

export type ClassifiedAuthErrorCategory =
  | 'INVALID_REFRESH_TOKEN'
  | 'REFRESH_TOKEN_NOT_FOUND'
  | 'AUTH_SESSION_MISSING'
  | 'INVALID_LOGIN_CREDENTIALS'
  | 'USER_NOT_FOUND'
  | 'EMAIL_NOT_CONFIRMED'
  | 'SESSION_EXPIRED'
  | 'RATE_LIMIT_EXCEEDED'
  | 'NETWORK_ERROR'
  | 'ACCOUNT_INACTIVE'
  | 'OTHER_SUPABASE_ERROR';

export interface ClassifiedSupabaseAuthError {
  category: ClassifiedAuthErrorCategory;
  exactMessage: string;
  errorCode?: string;
  statusCode?: number;
  userFriendlyMessage: string;
  isRefreshOrSessionError: boolean;
}

export interface SupabaseAuthDiagnosticLog {
  timestamp: string;
  operation: string;
  category: ClassifiedAuthErrorCategory;
  exactMessage: string;
  errorCode?: string;
  statusCode?: number;
  hadSessionBeforeAttempt: boolean;
  userFriendlyMessage: string;
  identifierMasked?: string;
}

const DIAGNOSTIC_STORAGE_KEY = 'auth_diagnostic_log';
type DiagnosticListener = (log: SupabaseAuthDiagnosticLog) => void;
const diagnosticListeners = new Set<DiagnosticListener>();

/**
 * Returns true ONLY in development or automated test environments.
 * Ensures temporary developer diagnostic toasts are completely disabled in production builds.
 */
export function isDevDiagnosticEnabled(): boolean {
  try {
    if (typeof import.meta !== 'undefined' && (import.meta as any).env) {
      const env = (import.meta as any).env;
      if (env.MODE === 'production' || (env.PROD === true && env.DEV !== true && env.MODE !== 'test')) {
        return false;
      }
      if (env.DEV === true || env.MODE === 'development' || env.MODE === 'test') {
        return true;
      }
    }
    if (typeof process !== 'undefined' && process.env) {
      if (process.env.NODE_ENV === 'production') return false;
      return process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test';
    }
  } catch {
    // Safe fallback
  }
  return false;
}

/**
 * Redacts passwords, JWTs, access tokens, refresh tokens, and API keys from any diagnostic text.
 */
export function redactSensitiveAuthText(input: string): string {
  if (!input) return '';
  return String(input)
    // Redact JWTs (eyJ...)
    .replace(/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/g, '[REDACTED_JWT]')
    // Redact Bearer tokens
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED_TOKEN]')
    // Redact key/value assignments containing secret fields
    .replace(/(password|access_token|refresh_token|apikey|api_key|secret|token)\s*[:=]\s*["']?[^"'\s,}]+["']?/gi, '$1=[REDACTED]');
}

/**
 * Masks an identifier (email or phone) for safe developer logs without exposing raw PII.
 */
export function maskIdentifierForLog(identifier?: string): string | undefined {
  if (!identifier) return undefined;
  const clean = identifier.trim();
  if (!clean) return undefined;
  if (clean.includes('@')) {
    const [local, domain] = clean.split('@');
    const maskedLocal = local.length <= 2 ? `${local[0] || '*'}*` : `${local.slice(0, 2)}***`;
    return `${maskedLocal}@${domain}`;
  }
  if (clean.length > 4) {
    return `${clean.slice(0, 2)}***${clean.slice(-2)}`;
  }
  return '***';
}

/**
 * Classifies Supabase Auth and network errors into exact categories and clean user-friendly messages.
 */
export function classifySupabaseAuthError(rawError: any): ClassifiedSupabaseAuthError {
  const rawMessage = typeof rawError === 'string'
    ? rawError
    : rawError?.message || rawError?.error_description || rawError?.msg || 'Unknown authentication error';

  const exactMessage = redactSensitiveAuthText(rawMessage);
  const lower = exactMessage.toLowerCase();
  const errorCode = rawError?.code || rawError?.errorCode || rawError?.error || undefined;
  const statusCode = typeof rawError?.status === 'number'
    ? rawError.status
    : typeof rawError?.statusCode === 'number'
      ? rawError.statusCode
      : undefined;

  if (lower.includes('invalid refresh token') || errorCode === 'refresh_token_not_found' && lower.includes('invalid')) {
    return {
      category: 'INVALID_REFRESH_TOKEN',
      exactMessage,
      errorCode: errorCode || 'INVALID_REFRESH_TOKEN',
      statusCode,
      userFriendlyMessage: 'Your session has expired. Please log in again.',
      isRefreshOrSessionError: true
    };
  }

  if (lower.includes('refresh token not found') || errorCode === 'refresh_token_not_found') {
    return {
      category: 'REFRESH_TOKEN_NOT_FOUND',
      exactMessage,
      errorCode: errorCode || 'REFRESH_TOKEN_NOT_FOUND',
      statusCode,
      userFriendlyMessage: 'Your session has expired. Please log in again.',
      isRefreshOrSessionError: true
    };
  }

  if (lower.includes('auth session missing') || lower.includes('session missing') || errorCode === 'session_not_found') {
    return {
      category: 'AUTH_SESSION_MISSING',
      exactMessage,
      errorCode: errorCode || 'AUTH_SESSION_MISSING',
      statusCode,
      userFriendlyMessage: 'Your authentication session is missing. Please sign in again.',
      isRefreshOrSessionError: true
    };
  }

  if (lower.includes('jwt expired') || lower.includes('session expired') || lower.includes('token is expired') || lower.includes('invalid claim')) {
    return {
      category: 'SESSION_EXPIRED',
      exactMessage,
      errorCode: errorCode || 'SESSION_EXPIRED',
      statusCode,
      userFriendlyMessage: 'Your session has expired. Please log in again.',
      isRefreshOrSessionError: true
    };
  }

  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed') ||
    lower.includes('fetch failed') ||
    lower.includes('econnrefused') ||
    lower.includes('etimedout') ||
    lower.includes('err_internet_disconnected') ||
    lower.includes('load failed') ||
    statusCode === 0 ||
    statusCode === 502 ||
    statusCode === 503 ||
    statusCode === 504
  ) {
    return {
      category: 'NETWORK_ERROR',
      exactMessage,
      errorCode: errorCode || 'NETWORK_ERROR',
      statusCode,
      userFriendlyMessage: 'Unable to connect. Please check your internet connection.',
      isRefreshOrSessionError: false
    };
  }

  if (lower.includes('email not confirmed') || errorCode === 'email_not_confirmed') {
    return {
      category: 'EMAIL_NOT_CONFIRMED',
      exactMessage,
      errorCode: errorCode || 'EMAIL_NOT_CONFIRMED',
      statusCode,
      userFriendlyMessage: 'Email confirmation is pending for this account. Please contact your administrator.',
      isRefreshOrSessionError: false
    };
  }

  if (lower.includes('too many') || lower.includes('rate limit') || statusCode === 429 || errorCode === 'over_request_rate_limit') {
    return {
      category: 'RATE_LIMIT_EXCEEDED',
      exactMessage,
      errorCode: errorCode || 'RATE_LIMIT_EXCEEDED',
      statusCode,
      userFriendlyMessage: 'Too many failed login attempts. Please try again later.',
      isRefreshOrSessionError: false
    };
  }

  if (lower.includes('user not found') || errorCode === 'user_not_found') {
    return {
      category: 'USER_NOT_FOUND',
      exactMessage,
      errorCode: errorCode || 'USER_NOT_FOUND',
      statusCode,
      userFriendlyMessage: 'Invalid email or password.',
      isRefreshOrSessionError: false
    };
  }

  if (
    lower.includes('invalid login credentials') ||
    lower.includes('invalid grant') ||
    lower.includes('invalid_credentials') ||
    errorCode === 'invalid_credentials'
  ) {
    return {
      category: 'INVALID_LOGIN_CREDENTIALS',
      exactMessage,
      errorCode: errorCode || 'INVALID_LOGIN_CREDENTIALS',
      statusCode,
      userFriendlyMessage: 'Invalid email or password.',
      isRefreshOrSessionError: false
    };
  }

  return {
    category: 'OTHER_SUPABASE_ERROR',
    exactMessage,
    errorCode: errorCode || 'SUPABASE_AUTH_ERROR',
    statusCode,
    userFriendlyMessage: 'Authentication could not be completed. Please try again.',
    isRefreshOrSessionError: false
  };
}

/**
 * Subscribe to live sanitized Supabase auth diagnostic logs (used for dev-only toasts on LoginScreen).
 */
export function subscribeToAuthDiagnostics(listener: DiagnosticListener): () => void {
  diagnosticListeners.add(listener);
  return () => {
    diagnosticListeners.delete(listener);
  };
}

/**
 * Records a sanitized Supabase authentication diagnostic log entry.
 * Captures exact message, errorCode, statusCode, operation, timestamp, and pre-existing session state.
 * Never logs passwords, access tokens, or refresh tokens.
 */
export function recordSupabaseAuthDiagnostic(params: {
  operation: string;
  rawError: any;
  hadSessionBeforeAttempt: boolean;
  identifier?: string;
}): SupabaseAuthDiagnosticLog {
  const classified = classifySupabaseAuthError(params.rawError);
  const logEntry: SupabaseAuthDiagnosticLog = {
    timestamp: new Date().toISOString(),
    operation: params.operation,
    category: classified.category,
    exactMessage: classified.exactMessage,
    errorCode: classified.errorCode,
    statusCode: classified.statusCode,
    hadSessionBeforeAttempt: Boolean(params.hadSessionBeforeAttempt),
    userFriendlyMessage: classified.userFriendlyMessage,
    identifierMasked: maskIdentifierForLog(params.identifier)
  };

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const existingRaw = localStorage.getItem(DIAGNOSTIC_STORAGE_KEY);
      const existing: SupabaseAuthDiagnosticLog[] = existingRaw ? JSON.parse(existingRaw) : [];
      existing.unshift(logEntry);
      if (existing.length > 50) existing.length = 50;
      localStorage.setItem(DIAGNOSTIC_STORAGE_KEY, JSON.stringify(existing));
    } catch {
      // Ignore storage quota errors
    }
  }

  if (isDevDiagnosticEnabled()) {
    console.warn(`[SupabaseAuthDiagnostic:${logEntry.operation}]`, {
      category: logEntry.category,
      exactMessage: logEntry.exactMessage,
      errorCode: logEntry.errorCode,
      statusCode: logEntry.statusCode,
      hadSessionBeforeAttempt: logEntry.hadSessionBeforeAttempt,
      timestamp: logEntry.timestamp
    });

    for (const listener of diagnosticListeners) {
      try {
        listener(logEntry);
      } catch {
        // Ignore subscriber error
      }
    }
  }

  return logEntry;
}

export function getAuthDiagnosticLogs(): SupabaseAuthDiagnosticLog[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = localStorage.getItem(DIAGNOSTIC_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function clearAuthDiagnosticLogs(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    localStorage.removeItem(DIAGNOSTIC_STORAGE_KEY);
  } catch {}
}

export type StaffRegistrationStep =
  | 'validation'
  | 'server_api'
  | 'supabase_auth_signup'
  | 'supabase_staff_upsert'
  | 'supabase_staff_update'
  | 'local_persistence'
  | 'rls_verification';

export interface PostgresStaffErrorAnalysis {
  postgresCode?: string;
  rlsBlocked: boolean;
  recursionDetected: boolean;
  fkBranchViolation: boolean;
  uniqueEmailViolation: boolean;
  roleCheckViolation: boolean;
  schemaCacheColumnMissing?: string;
  remediationHint: string;
}

export interface StaffRegistrationLogEntry {
  timestamp: string;
  step: StaffRegistrationStep;
  level: 'info' | 'warn' | 'error';
  staffEmailMasked?: string;
  staffId?: string;
  businessId?: string;
  branchId?: string | null;
  role?: string;
  httpStatus?: number;
  postgresCode?: string;
  rlsBlocked?: boolean;
  hasSupabaseSession?: boolean;
  authUid?: string;
  clientMode?: 'isolated_signup' | 'authenticated_session' | 'service_role' | 'server_api' | 'local_fallback';
  errorMessage: string;
  errorDetails?: string;
  errorHint?: string;
  remediationHint?: string;
}

const STAFF_REG_STORAGE_KEY = 'staff_registration_log';

/**
 * Classifies PostgreSQL / PostgREST errors on public.staff (RLS, recursion, FK, unique, check constraints, schema cache)
 * and provides exact remediation guidance.
 */
export function classifyPostgresStaffError(rawError: any): PostgresStaffErrorAnalysis {
  const code = rawError?.code ? String(rawError.code) : undefined;
  const msg = redactSensitiveAuthText(
    rawError?.message || rawError?.error_description || (typeof rawError === 'string' ? rawError : '')
  );
  const lower = msg.toLowerCase();

  const recursionDetected = code === '42P17' || lower.includes('infinite recursion');
  const rlsBlocked =
    code === '42501' ||
    lower.includes('row-level security') ||
    lower.includes('violates row-level security') ||
    lower.includes('permission denied');
  const fkBranchViolation =
    code === '23503' ||
    (lower.includes('foreign key') && lower.includes('branch'));
  const uniqueEmailViolation =
    code === '23505' ||
    lower.includes('duplicate key') ||
    lower.includes('already registered');
  const roleCheckViolation =
    code === '23514' ||
    lower.includes('staff_role_check') ||
    lower.includes('check constraint');
  const missingColMatch = msg.match(/Could not find the '([^']+)' column of 'staff'/i);
  const schemaCacheColumnMissing =
    code === 'PGRST204' && missingColMatch?.[1]
      ? missingColMatch[1]
      : code === 'PGRST204'
        ? 'unknown_column'
        : undefined;

  let remediationHint = 'Inspect errorDetails and errorHint for database failure context.';
  if (schemaCacheColumnMissing) {
    remediationHint =
      `Schema mismatch (PGRST204): public.staff is missing column '${schemaCacheColumnMissing}' in Supabase schema cache. Run migration 20261113000000_fix_staff_rls_policies_and_recursion.sql and reload schema cache (NOTIFY pgrst, 'reload schema').`;
  } else if (recursionDetected) {
    remediationHint =
      'Infinite recursion detected in public.staff RLS policies (42P17). Apply migration 20261113000000_fix_staff_rls_policies_and_recursion.sql using SECURITY DEFINER helpers.';
  } else if (rlsBlocked) {
    remediationHint =
      'RLS policy denied insert/update on public.staff (42501). Verify the registering user has an active authenticated Supabase session, matching business_id, and an admin/manager role (or server SUPABASE_SERVICE_ROLE_KEY).';
  } else if (fkBranchViolation) {
    remediationHint =
      'Foreign key violation on branch_id (23503): the selected branch ID does not exist in public.branches. Ensure branches are synced to Supabase or retry with branch_id = null.';
  } else if (uniqueEmailViolation) {
    remediationHint =
      'Unique email constraint violation (23505): a staff record with this email already exists in public.staff.';
  } else if (roleCheckViolation) {
    remediationHint =
      'Role CHECK constraint violation (23514): ensure staff_role_check in public.staff allows all enterprise roles (migration 20261111000000).';
  }

  return {
    postgresCode: code,
    rlsBlocked,
    recursionDetected,
    fkBranchViolation,
    uniqueEmailViolation,
    roleCheckViolation,
    schemaCacheColumnMissing,
    remediationHint
  };
}

/**
 * Records a sanitized, structured diagnostic entry for staff registration operations.
 * Persists recent entries to localStorage ('staff_registration_log') and emits structured console logs.
 * Never records plaintext passwords, JWTs, or secret keys.
 */
export function recordStaffRegistrationLog(entry: {
  step: StaffRegistrationStep;
  level: 'info' | 'warn' | 'error';
  staffEmail?: string;
  staffId?: string;
  businessId?: string;
  branchId?: string | null;
  role?: string;
  httpStatus?: number;
  postgresCode?: string;
  rawError?: any;
  errorMessage?: string;
  hasSupabaseSession?: boolean;
  authUid?: string;
  clientMode?: StaffRegistrationLogEntry['clientMode'];
  remediationHint?: string;
}): StaffRegistrationLogEntry {
  const analysis = entry.rawError ? classifyPostgresStaffError(entry.rawError) : undefined;
  const rawMessage =
    entry.errorMessage ||
    (typeof entry.rawError === 'string'
      ? entry.rawError
      : entry.rawError?.message || entry.rawError?.error_description || 'Staff registration diagnostic event');

  const logEntry: StaffRegistrationLogEntry = {
    timestamp: new Date().toISOString(),
    step: entry.step,
    level: entry.level,
    staffEmailMasked: maskIdentifierForLog(entry.staffEmail),
    staffId: entry.staffId,
    businessId: entry.businessId,
    branchId: entry.branchId,
    role: entry.role,
    httpStatus: entry.httpStatus ?? (typeof entry.rawError?.status === 'number' ? entry.rawError.status : undefined),
    postgresCode: entry.postgresCode || analysis?.postgresCode,
    rlsBlocked: analysis?.rlsBlocked,
    hasSupabaseSession: entry.hasSupabaseSession,
    authUid: entry.authUid,
    clientMode: entry.clientMode,
    errorMessage: redactSensitiveAuthText(rawMessage),
    errorDetails: entry.rawError?.details ? redactSensitiveAuthText(String(entry.rawError.details)) : undefined,
    errorHint: entry.rawError?.hint ? redactSensitiveAuthText(String(entry.rawError.hint)) : undefined,
    remediationHint: entry.remediationHint || analysis?.remediationHint
  };

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const existingRaw = localStorage.getItem(STAFF_REG_STORAGE_KEY);
      const existing: StaffRegistrationLogEntry[] = existingRaw ? JSON.parse(existingRaw) : [];
      existing.unshift(logEntry);
      if (existing.length > 100) existing.length = 100;
      localStorage.setItem(STAFF_REG_STORAGE_KEY, JSON.stringify(existing));
    } catch {
      // Ignore storage quota errors
    }
  }

  const logPrefix = `[StaffRegistration:${logEntry.step}]`;
  if (logEntry.level === 'error') {
    console.error(logPrefix, logEntry);
  } else if (logEntry.level === 'warn') {
    console.warn(logPrefix, logEntry);
  } else {
    console.info(logPrefix, logEntry);
  }

  return logEntry;
}

export function getStaffRegistrationLogs(): StaffRegistrationLogEntry[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = localStorage.getItem(STAFF_REG_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function clearStaffRegistrationLogs(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    localStorage.removeItem(STAFF_REG_STORAGE_KEY);
  } catch {}
}

// ==============================================================================
// SUPER ADMIN LOGIN: SUPABASE QUERY TRACER, RLS & CONTEXT FILTER DIAGNOSTIC
// ==============================================================================

export type SupabaseQueryPhase =
  | 'auth'
  | 'profile_lookup'
  | 'profile_sync'
  | 'workspace_hydration'
  | 'audit'
  | 'rls_inspection';

export type SupabaseQuerySource =
  | 'staffAuthService'
  | 'ErpContext'
  | 'reportsDataService'
  | 'diagnosticProbe';

export type SupabaseQueryMethod =
  | 'auth.getSession'
  | 'auth.getUser'
  | 'auth.signInWithPassword'
  | 'rpc'
  | 'select'
  | 'insert'
  | 'update'
  | 'upsert';

export interface SupabaseQueryTraceEntry {
  id: string;
  timestamp: string;
  phase: SupabaseQueryPhase;
  source: SupabaseQuerySource;
  tableOrOp: string;
  method: SupabaseQueryMethod;
  filters: string[];
  executionRole: 'authenticated' | 'anon' | 'unconfigured';
  authUid?: string;
  jwtBusinessId?: string;
  rawRowCount: number | null;
  postFilterRowCount: number | null;
  durationMs: number;
  status: 'success' | 'empty_possible_rls' | 'error';
  errorCode?: string;
  httpStatus?: number;
  errorMessage?: string;
  rlsRestricted: boolean;
  contextFilterRestricted: boolean;
  restrictionReason?: string;
}

export interface ContextFilterMismatch {
  entity: string;
  totalInDb: number;
  visibleInScopedDb: number;
  droppedByBusinessId: number;
  droppedByBranchId: number;
}

export interface SuperAdminQueryTraceReport {
  traceId: string;
  timestamp: string;
  userEmail?: string;
  userRole?: string;
  expectedBusinessId: string;
  activeBranchId: string;
  supabaseSessionActive: boolean;
  executionRole: 'authenticated' | 'anon' | 'unconfigured';
  jwtMetadata: {
    role?: string;
    business_id?: string;
    branch_id?: string;
  };
  queries: SupabaseQueryTraceEntry[];
  rlsInspection: {
    restricted: boolean;
    unauthenticatedFallback: boolean;
    emptyTablesUnderRls: string[];
    schemaMismatches: string[];
    errors: Array<{ table: string; code?: string; message: string }>;
    summary: string;
  };
  contextFilterInspection: {
    restricted: boolean;
    activeBranchId: string;
    expectedBusinessId: string;
    branchLockedToSingleBranch: boolean;
    mismatches: ContextFilterMismatch[];
    summary: string;
  };
  overallVerdict: string;
}

const QUERY_TRACE_STORAGE_KEY = 'super_admin_query_trace_log';
const LAST_TRACE_REPORT_STORAGE_KEY = 'super_admin_last_trace_report';

type QueryTraceListener = (entry: SupabaseQueryTraceEntry) => void;
const queryTraceListeners = new Set<QueryTraceListener>();

export function subscribeToSupabaseQueryTraces(listener: QueryTraceListener): () => void {
  queryTraceListeners.add(listener);
  return () => {
    queryTraceListeners.delete(listener);
  };
}

/**
 * Evaluates whether a PostgREST/Supabase error or empty result indicates an RLS policy block,
 * recursion, or SQL schema/column mismatch.
 */
export function analyzeSupabaseQueryRestriction(params: {
  tableOrOp: string;
  method: SupabaseQueryMethod;
  executionRole: 'authenticated' | 'anon' | 'unconfigured';
  rawError?: any;
  rawRowCount: number | null;
  postFilterRowCount: number | null;
}): {
  status: 'success' | 'empty_possible_rls' | 'error';
  errorCode?: string;
  httpStatus?: number;
  errorMessage?: string;
  rlsRestricted: boolean;
  contextFilterRestricted: boolean;
  restrictionReason?: string;
} {
  const { tableOrOp, method, executionRole, rawError, rawRowCount, postFilterRowCount } = params;

  if (rawError) {
    const code = rawError?.code ? String(rawError.code) : undefined;
    const httpStatus = typeof rawError?.status === 'number'
      ? rawError.status
      : typeof rawError?.statusCode === 'number'
        ? rawError.statusCode
        : undefined;
    const msg = redactSensitiveAuthText(
      rawError?.message || rawError?.error_description || (typeof rawError === 'string' ? rawError : 'Supabase query error')
    );
    const lower = msg.toLowerCase();

    const isRlsDenied =
      code === '42501' ||
      code === '42P17' ||
      lower.includes('row-level security') ||
      lower.includes('permission denied') ||
      lower.includes('infinite recursion');
    const isColumnOrSchemaErr =
      code === '42703' ||
      code === '42P01' ||
      code === 'PGRST204' ||
      lower.includes('does not exist') ||
      lower.includes('schema cache');

    let reason = msg;
    if (code === '42P17' || lower.includes('infinite recursion')) {
      reason = `RLS infinite recursion (42P17) on '${tableOrOp}'. Apply SECURITY DEFINER RLS migrations.`;
    } else if (isRlsDenied) {
      reason = `RLS policy denied ${method} on '${tableOrOp}' (${code || httpStatus || '42501'}) while running as '${executionRole}'.`;
    } else if (isColumnOrSchemaErr) {
      reason = `Schema/column mismatch (${code || 'SQL'}) on '${tableOrOp}': ${msg}`;
    }

    return {
      status: 'error',
      errorCode: code,
      httpStatus,
      errorMessage: msg,
      rlsRestricted: isRlsDenied,
      contextFilterRestricted: false,
      restrictionReason: reason
    };
  }

  const isSelectQuery = method === 'select';
  const contextFilterRestricted =
    typeof rawRowCount === 'number' &&
    typeof postFilterRowCount === 'number' &&
    rawRowCount > 0 &&
    postFilterRowCount < rawRowCount;

  if (isSelectQuery && executionRole === 'anon' && (rawRowCount === 0 || rawRowCount === null)) {
    return {
      status: 'empty_possible_rls',
      rlsRestricted: true,
      contextFilterRestricted,
      restrictionReason: `Query on '${tableOrOp}' executed without an active Supabase JWT ('anon' role); RLS 'TO authenticated' policies restrict access and return 0 rows.`
    };
  }

  if (isSelectQuery && rawRowCount === 0) {
    return {
      status: 'empty_possible_rls',
      rlsRestricted: false,
      contextFilterRestricted: false,
      restrictionReason: `Query on '${tableOrOp}' returned 0 rows (either table is empty for this business_id or RLS filtered out unlinked/mismatched business_id rows).`
    };
  }

  if (contextFilterRestricted) {
    return {
      status: 'success',
      rlsRestricted: false,
      contextFilterRestricted: true,
      restrictionReason: `Client businessId filter kept ${postFilterRowCount} of ${rawRowCount} rows returned by Supabase on '${tableOrOp}'.`
    };
  }

  return {
    status: 'success',
    rlsRestricted: false,
    contextFilterRestricted: false
  };
}

/**
 * Records a single sanitized Supabase query trace entry executed during authentication or Super Admin hydration.
 */
export function recordSupabaseQueryTrace(params: {
  phase: SupabaseQueryPhase;
  source: SupabaseQuerySource;
  tableOrOp: string;
  method: SupabaseQueryMethod;
  filters?: string[];
  executionRole?: 'authenticated' | 'anon' | 'unconfigured';
  authUid?: string;
  jwtBusinessId?: string;
  rawRowCount?: number | null;
  postFilterRowCount?: number | null;
  durationMs?: number;
  rawError?: any;
  forceLog?: boolean;
}): SupabaseQueryTraceEntry {
  const executionRole = params.executionRole || 'unconfigured';
  const rawRowCount = params.rawRowCount ?? null;
  const postFilterRowCount = params.postFilterRowCount ?? rawRowCount;

  const analysis = analyzeSupabaseQueryRestriction({
    tableOrOp: params.tableOrOp,
    method: params.method,
    executionRole,
    rawError: params.rawError,
    rawRowCount,
    postFilterRowCount
  });

  const entry: SupabaseQueryTraceEntry = {
    id: `qt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    phase: params.phase,
    source: params.source,
    tableOrOp: params.tableOrOp,
    method: params.method,
    filters: (params.filters || []).map(f => redactSensitiveAuthText(f)),
    executionRole,
    authUid: params.authUid,
    jwtBusinessId: params.jwtBusinessId,
    rawRowCount,
    postFilterRowCount,
    durationMs: Math.max(0, Math.round(params.durationMs ?? 0)),
    status: analysis.status,
    errorCode: analysis.errorCode,
    httpStatus: analysis.httpStatus,
    errorMessage: analysis.errorMessage,
    rlsRestricted: analysis.rlsRestricted,
    contextFilterRestricted: analysis.contextFilterRestricted,
    restrictionReason: analysis.restrictionReason
  };

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const existingRaw = localStorage.getItem(QUERY_TRACE_STORAGE_KEY);
      const existing: SupabaseQueryTraceEntry[] = existingRaw ? JSON.parse(existingRaw) : [];
      existing.unshift(entry);
      if (existing.length > 100) existing.length = 100;
      localStorage.setItem(QUERY_TRACE_STORAGE_KEY, JSON.stringify(existing));
    } catch {
      // Ignore storage quota errors
    }
  }

  for (const listener of queryTraceListeners) {
    try {
      listener(entry);
    } catch {
      // Ignore listener failure
    }
  }

  if (params.forceLog || isDevDiagnosticEnabled()) {
    const prefix = `[SupabaseQueryTrace:${entry.phase}:${entry.tableOrOp}]`;
    if (entry.status === 'error' || entry.rlsRestricted) {
      console.warn(prefix, entry);
    } else {
      console.info(prefix, {
        method: entry.method,
        source: entry.source,
        role: entry.executionRole,
        filters: entry.filters,
        rawRowCount: entry.rawRowCount,
        postFilterRowCount: entry.postFilterRowCount,
        durationMs: entry.durationMs,
        status: entry.status,
        restrictionReason: entry.restrictionReason
      });
    }
  }

  return entry;
}

export function getSupabaseQueryTraces(): SupabaseQueryTraceEntry[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = localStorage.getItem(QUERY_TRACE_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function clearSupabaseQueryTraces(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    localStorage.removeItem(QUERY_TRACE_STORAGE_KEY);
    localStorage.removeItem(LAST_TRACE_REPORT_STORAGE_KEY);
  } catch {}
}

export function getLastSuperAdminTraceReport(): SuperAdminQueryTraceReport | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = localStorage.getItem(LAST_TRACE_REPORT_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/**
 * Inspects ErpContext's scopedDb filtering rules (activeBusinessId + activeBranchId)
 * against a database snapshot to verify whether any records are hidden from a Super Administrator.
 */
export function inspectContextProviderFilters(params: {
  user?: User | null;
  dbSnapshot?: Partial<ErpDatabase> | null;
  activeBranchId?: string;
}): SuperAdminQueryTraceReport['contextFilterInspection'] {
  const { user, dbSnapshot, activeBranchId = 'all' } = params;
  const expectedBusinessId = (user?.businessId || 'biz-default').trim();
  const isSuperAdmin = user?.role === 'Super Administrator';
  const branchLockedToSingleBranch = Boolean(isSuperAdmin && activeBranchId !== 'all');

  if (!dbSnapshot) {
    return {
      restricted: branchLockedToSingleBranch,
      activeBranchId,
      expectedBusinessId,
      branchLockedToSingleBranch,
      mismatches: [],
      summary: branchLockedToSingleBranch
        ? `Context activeBranchId is '${activeBranchId}' instead of 'all' for Super Administrator.`
        : 'No database snapshot supplied to compare Context Provider filters.'
    };
  }

  const checkEntity = <T extends { businessId?: string; branchId?: string }>(
    entity: string,
    list: T[] = [],
    branchScoped: boolean,
    allowUndefinedBusinessId = false
  ): ContextFilterMismatch => {
    const totalInDb = list.length;
    const afterBiz = list.filter(item =>
      allowUndefinedBusinessId
        ? !item.businessId || item.businessId === expectedBusinessId
        : (item.businessId || 'biz-default') === expectedBusinessId
    );
    const droppedByBusinessId = totalInDb - afterBiz.length;

    const afterBranch = branchScoped && activeBranchId !== 'all'
      ? afterBiz.filter(item => item.branchId === activeBranchId)
      : afterBiz;
    const droppedByBranchId = afterBiz.length - afterBranch.length;

    return {
      entity,
      totalInDb,
      visibleInScopedDb: afterBranch.length,
      droppedByBusinessId,
      droppedByBranchId
    };
  };

  const mismatches = [
    checkEntity('branches', dbSnapshot.branches, false),
    checkEntity('users', dbSnapshot.users, false),
    checkEntity('products', dbSnapshot.products, true),
    checkEntity('inventoryTransactions', dbSnapshot.inventoryTransactions, true),
    checkEntity('orders', dbSnapshot.orders, true),
    checkEntity('payments', dbSnapshot.payments, true),
    checkEntity('expenses', dbSnapshot.expenses, true),
    checkEntity('customers', dbSnapshot.customers, false),
    checkEntity('suppliers', dbSnapshot.suppliers, false),
    checkEntity('auditLogs', dbSnapshot.auditLogs, false, true),
    checkEntity('notifications', dbSnapshot.notifications as any, false, true)
  ].filter(m => m.droppedByBusinessId > 0 || m.droppedByBranchId > 0);

  const anyDroppedByBranch = mismatches.some(m => m.droppedByBranchId > 0);
  const anyDroppedByBiz = mismatches.some(m => m.droppedByBusinessId > 0);
  const restricted = branchLockedToSingleBranch || (Boolean(isSuperAdmin) && (anyDroppedByBranch || anyDroppedByBiz));

  let summary = 'Context Provider filters (scopedDb) grant full multi-branch visibility across the Super Admin business.';
  if (branchLockedToSingleBranch && anyDroppedByBranch) {
    summary = `RESTRICTED: activeBranchId='${activeBranchId}' is hiding multi-branch records from Super Administrator (${mismatches.filter(m => m.droppedByBranchId > 0).map(m => `${m.entity}: -${m.droppedByBranchId}`).join(', ')}).`;
  } else if (anyDroppedByBiz) {
    summary = `FILTERED BY BUSINESS_ID: currentUser.businessId='${expectedBusinessId}' excluded records with mismatched businessId (${mismatches.filter(m => m.droppedByBusinessId > 0).map(m => `${m.entity}: -${m.droppedByBusinessId}`).join(', ')}).`;
  } else if (branchLockedToSingleBranch) {
    summary = `WARNING: activeBranchId is '${activeBranchId}' (expected 'all' for Super Administrator).`;
  }

  return {
    restricted,
    activeBranchId,
    expectedBusinessId,
    branchLockedToSingleBranch,
    mismatches,
    summary
  };
}

/**
 * Diagnostic log function to trace all Supabase queries executed upon Super Admin login
 * and inspect whether Supabase RLS policies or ErpContext query filters restrict data access.
 */
export async function traceSuperAdminLoginQueries(options?: {
  user?: User | null;
  dbSnapshot?: Partial<ErpDatabase> | null;
  activeBranchId?: string;
  runLiveProbes?: boolean;
  sinceTimestamp?: string;
}): Promise<SuperAdminQueryTraceReport> {
  const traceId = `sa-trace-${Date.now().toString(36)}`;
  const timestamp = new Date().toISOString();
  const user = options?.user || null;
  const expectedBusinessId = (user?.businessId || 'biz-default').trim();
  const activeBranchId = options?.activeBranchId ?? (user?.role === 'Super Administrator' ? 'all' : (user?.branchId || 'all'));
  const runLiveProbes = options?.runLiveProbes !== false;

  const client = getSupabaseClient();
  const configured = isSupabaseConfigured();

  let supabaseSessionActive = false;
  let executionRole: 'authenticated' | 'anon' | 'unconfigured' = !client || !configured ? 'unconfigured' : 'anon';
  let authUid: string | undefined;
  let jwtMetadata: { role?: string; business_id?: string; branch_id?: string } = {};

  if (client && configured && typeof client.auth?.getSession === 'function') {
    const t0 = Date.now();
    try {
      const { data, error } = await client.auth.getSession();
      if (data?.session?.user) {
        supabaseSessionActive = true;
        executionRole = 'authenticated';
        authUid = data.session.user.id;
        const meta = data.session.user.user_metadata || {};
        jwtMetadata = {
          role: meta.role,
          business_id: meta.business_id,
          branch_id: meta.branch_id
        };
      }
      recordSupabaseQueryTrace({
        phase: 'rls_inspection',
        source: 'diagnosticProbe',
        tableOrOp: 'auth.session',
        method: 'auth.getSession',
        filters: [],
        executionRole,
        authUid,
        jwtBusinessId: jwtMetadata.business_id,
        rawRowCount: supabaseSessionActive ? 1 : 0,
        durationMs: Date.now() - t0,
        rawError: error
      });
    } catch (err: any) {
      recordSupabaseQueryTrace({
        phase: 'rls_inspection',
        source: 'diagnosticProbe',
        tableOrOp: 'auth.session',
        method: 'auth.getSession',
        filters: [],
        executionRole,
        durationMs: Date.now() - t0,
        rawError: err
      });
    }
  }

  const probeTraces: SupabaseQueryTraceEntry[] = [];

  if (runLiveProbes && client && configured) {
    const matchesBiz = (rowBizId: string | null | undefined) => {
      if (!rowBizId) return expectedBusinessId === 'biz-default';
      return rowBizId === expectedBusinessId;
    };

    const runSelectProbe = async (
      table: string,
      filtersDesc: string[],
      exec: () => PromiseLike<{ data: any[] | null; error: any }>
    ) => {
      const started = Date.now();
      try {
        const res = await exec();
        const rawCount = Array.isArray(res.data) ? res.data.length : res.error ? null : 0;
        const postCount = Array.isArray(res.data)
          ? res.data.filter((r: any) => matchesBiz(r?.business_id)).length
          : res.error
            ? null
            : 0;
        probeTraces.push(
          recordSupabaseQueryTrace({
            phase: 'rls_inspection',
            source: 'diagnosticProbe',
            tableOrOp: table,
            method: 'select',
            filters: filtersDesc,
            executionRole,
            authUid,
            jwtBusinessId: jwtMetadata.business_id,
            rawRowCount: rawCount,
            postFilterRowCount: postCount,
            durationMs: Date.now() - started,
            rawError: res.error
          })
        );
      } catch (err: any) {
        probeTraces.push(
          recordSupabaseQueryTrace({
            phase: 'rls_inspection',
            source: 'diagnosticProbe',
            tableOrOp: table,
            method: 'select',
            filters: filtersDesc,
            executionRole,
            authUid,
            jwtBusinessId: jwtMetadata.business_id,
            rawRowCount: null,
            postFilterRowCount: null,
            durationMs: Date.now() - started,
            rawError: err
          })
        );
      }
    };

    await Promise.all([
      runSelectProbe('staff', [`select(*)`, `limit(500)`, `clientFilter(business_id=${expectedBusinessId})`], () =>
        client.from('staff').select('*').limit(500)
      ),
      runSelectProbe('branches', [`select(*)`, `limit(500)`, `clientFilter(business_id=${expectedBusinessId})`], () =>
        client.from('branches').select('*').limit(500)
      ),
      runSelectProbe('products', [`select(*)`, `limit(2000)`, `clientFilter(business_id=${expectedBusinessId})`], () =>
        client.from('products').select('*').limit(2000)
      ),
      runSelectProbe('sales_orders', [`select(*)`, `order(created_at.desc)`, `limit(1000)`, `clientFilter(business_id=${expectedBusinessId})`], () =>
        client.from('sales_orders').select('*').order('created_at', { ascending: false }).limit(1000)
      ),
      runSelectProbe('audit_logs', [`select(*)`, `order(created_at.desc)`, `limit(500)`, `clientFilter(business_id=${expectedBusinessId})`], () =>
        client.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(500)
      )
    ]);
  }

  const allTraces = getSupabaseQueryTraces();
  const relevantTraces = runLiveProbes
    ? probeTraces
    : options?.sinceTimestamp
      ? allTraces.filter(t => t.timestamp >= options.sinceTimestamp!)
      : allTraces.slice(0, 25);

  const errorEntries = relevantTraces
    .filter(t => t.status === 'error')
    .map(t => ({ table: t.tableOrOp, code: t.errorCode, message: t.errorMessage || t.restrictionReason || 'Query error' }));

  const rlsErrorEntries = relevantTraces.filter(t => t.rlsRestricted);
  const emptyTablesUnderRls = Array.from(
    new Set(
      relevantTraces
        .filter(t => t.status === 'empty_possible_rls' && t.method === 'select')
        .map(t => t.tableOrOp)
    )
  );
  const schemaMismatches = relevantTraces
    .filter(t => t.errorCode === '42703' || t.errorCode === '42P01' || t.errorCode === 'PGRST204')
    .map(t => `${t.tableOrOp}: ${t.errorMessage || t.errorCode}`);

  const unauthenticatedFallback = executionRole === 'anon';
  const rlsRestricted = rlsErrorEntries.length > 0 || (unauthenticatedFallback && emptyTablesUnderRls.length > 0);

  let rlsSummary = 'Supabase RLS policies permit Super Administrator queries without restriction.';
  if (executionRole === 'unconfigured') {
    rlsSummary = 'Supabase client is not configured or unreachable in this context.';
  } else if (unauthenticatedFallback) {
    rlsSummary =
      'RESTRICTED BY RLS SESSION STATE: Super Admin logged in without an active Supabase JWT session (running as anon). RLS "TO authenticated" policies on branches, staff, products, and audit_logs reject/return 0 remote rows.';
  } else if (rlsErrorEntries.length > 0) {
    rlsSummary = `RESTRICTED BY RLS: ${rlsErrorEntries.map(e => e.restrictionReason || `${e.tableOrOp} (${e.errorCode})`).join(' | ')}`;
  } else if (schemaMismatches.length > 0) {
    rlsSummary = `QUERY SCHEMA MISMATCH: ${schemaMismatches.join(' | ')}`;
  } else if (emptyTablesUnderRls.length > 0) {
    rlsSummary = `Supabase returned 0 rows on [${emptyTablesUnderRls.join(', ')}]. Verify public.get_auth_business_id() matches business_id='${expectedBusinessId}' and public.staff.user_id is linked to auth.uid().`;
  }

  const contextFilterInspection = inspectContextProviderFilters({
    user,
    dbSnapshot: options?.dbSnapshot,
    activeBranchId
  });

  let overallVerdict = 'PASS: Neither Supabase RLS nor ErpContext filters are restricting Super Administrator data access.';
  if (rlsRestricted && contextFilterInspection.restricted) {
    overallVerdict = 'RESTRICTED (BOTH RLS & CONTEXT): Supabase RLS session/policies AND ErpContext filters are restricting Super Admin visibility.';
  } else if (rlsRestricted) {
    overallVerdict = `RESTRICTED (SUPABASE RLS): ${rlsSummary}`;
  } else if (contextFilterInspection.restricted) {
    overallVerdict = `RESTRICTED (CONTEXT FILTER): ${contextFilterInspection.summary}`;
  } else if (schemaMismatches.length > 0) {
    overallVerdict = `QUERY ERROR (SCHEMA): ${schemaMismatches.join('; ')}`;
  }

  const report: SuperAdminQueryTraceReport = {
    traceId,
    timestamp,
    userEmail: maskIdentifierForLog(user?.email),
    userRole: user?.role,
    expectedBusinessId,
    activeBranchId,
    supabaseSessionActive,
    executionRole,
    jwtMetadata,
    queries: relevantTraces,
    rlsInspection: {
      restricted: rlsRestricted,
      unauthenticatedFallback,
      emptyTablesUnderRls,
      schemaMismatches,
      errors: errorEntries,
      summary: rlsSummary
    },
    contextFilterInspection,
    overallVerdict
  };

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      localStorage.setItem(LAST_TRACE_REPORT_STORAGE_KEY, JSON.stringify(report));
    } catch {}
  }

  if (isDevDiagnosticEnabled() || options?.runLiveProbes) {
    console.info('[SuperAdminQueryTraceReport]', {
      traceId: report.traceId,
      userRole: report.userRole,
      expectedBusinessId: report.expectedBusinessId,
      activeBranchId: report.activeBranchId,
      executionRole: report.executionRole,
      supabaseSessionActive: report.supabaseSessionActive,
      queryCount: report.queries.length,
      rlsRestricted: report.rlsInspection.restricted,
      contextRestricted: report.contextFilterInspection.restricted,
      overallVerdict: report.overallVerdict
    });
  }

  return report;
}

if (typeof window !== 'undefined') {
  try {
    (window as any).__milemarketTraceSuperAdminQueries = traceSuperAdminLoginQueries;
  } catch {}
}



