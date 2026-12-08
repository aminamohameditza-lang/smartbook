import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, renderHook } from '@testing-library/react';
import { screen, fireEvent, waitFor } from '@testing-library/dom';
import {
  staffLogin,
  resetAuthRateLimit
} from '../services/staffAuthService';
import * as supabaseLib from '../lib/supabaseClient';
import {
  classifySupabaseAuthError,
  recordSupabaseAuthDiagnostic,
  getAuthDiagnosticLogs,
  clearAuthDiagnosticLogs,
  redactSensitiveAuthText,
  subscribeToAuthDiagnostics,
  type SupabaseAuthDiagnosticLog
} from '../services/authDiagnostic';
import { ErpProvider, useErp } from '../context/ErpContext';
import { LoginScreen } from '../components/auth/LoginScreen';
import { apiClient, ApiError } from '../services/apiClient';

describe('Cross-Device Supabase Auth Diagnostic & Resolution Suite', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    clearAuthDiagnosticLogs();
    resetAuthRateLimit();
    supabaseLib.clearCachedSupabaseClient();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    clearAuthDiagnosticLogs();
    resetAuthRateLimit();
    supabaseLib.clearCachedSupabaseClient();
    vi.restoreAllMocks();
  });

  it('1 & 2. Device A and Device B (empty storage) authenticate independently without invalidating each other', async () => {
    const signOutCalls: any[] = [];

    const createDeviceSupabaseMock = (deviceToken: string) => ({
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
        signOut: vi.fn().mockImplementation(async (opts?: any) => {
          signOutCalls.push(opts);
          return { error: null };
        }),
        signInWithPassword: vi.fn().mockResolvedValue({
          data: {
            user: {
              id: 'uid-cross-device-01',
              email: 'staff.cross@milemarket.co.tz',
              user_metadata: {
                name: 'Asha Hassan',
                role: 'Branch Manager',
                business_id: 'biz-01',
                branch_id: 'br-01'
              }
            },
            session: {
              access_token: deviceToken,
              refresh_token: `refresh-${deviceToken}`,
              expires_at: Math.floor(Date.now() / 1000) + 3600,
              user: { id: 'uid-cross-device-01', email: 'staff.cross@milemarket.co.tz' }
            }
          },
          error: null
        })
      },
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        ilike: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: {
            id: 'staff-cross-01',
            user_id: 'uid-cross-device-01',
            business_id: 'biz-01',
            branch_id: 'br-01',
            name: 'Asha Hassan',
            email: 'staff.cross@milemarket.co.tz',
            role: 'Branch Manager',
            permissions: ['dashboard', 'sales', 'orders'],
            active: true
          },
          error: null
        }),
        insert: vi.fn().mockResolvedValue({ data: null, error: null }),
        upsert: vi.fn().mockResolvedValue({ data: null, error: null })
      })
    });

    // Device A logs in
    const deviceAMock = createDeviceSupabaseMock('jwt-device-a');
    vi.spyOn(supabaseLib, 'getSupabaseClient').mockReturnValue(deviceAMock as any);
    vi.spyOn(supabaseLib, 'isSupabaseConfigured').mockReturnValue(true);
    vi.spyOn(apiClient, 'post').mockResolvedValue({ data: { success: true }, status: 200, statusText: 'OK', headers: new Headers(), config: {} });

    const resA = await staffLogin('staff.cross@milemarket.co.tz', 'CrossPass2026!', []);
    expect(resA.success).toBe(true);
    expect(resA.user?.email).toBe('staff.cross@milemarket.co.tz');
    expect(localStorage.getItem('mile_pos_auth_token')).toBe('jwt-device-a');

    // Simulate switching to brand-new Device B (clean browser storage)
    localStorage.clear();
    sessionStorage.clear();
    const deviceBMock = createDeviceSupabaseMock('jwt-device-b');
    vi.spyOn(supabaseLib, 'getSupabaseClient').mockReturnValue(deviceBMock as any);

    const resB = await staffLogin('staff.cross@milemarket.co.tz', 'CrossPass2026!', []);
    expect(resB.success).toBe(true);
    expect(resB.user?.email).toBe('staff.cross@milemarket.co.tz');
    expect(localStorage.getItem('mile_pos_auth_token')).toBe('jwt-device-b');

    // Global signOut was NEVER called
    expect(signOutCalls.some(c => !c || c.scope === 'global')).toBe(false);
  });

  it('3. Restores authenticated session across browser refresh via ErpProvider startup check', async () => {
    const mockStaff = {
      id: 'staff-refresh-01',
      user_id: 'uid-refresh-01',
      business_id: 'biz-refresh',
      name: 'Neema Peter',
      email: 'neema@milemarket.co.tz',
      role: 'Cashier / Sales Staff',
      permissions: ['sales', 'orders'],
      active: true
    };

    const mockSupabase = {
      auth: {
        getSession: vi.fn().mockResolvedValue({
          data: {
            session: {
              access_token: 'valid-refresh-session-jwt',
              expires_at: Math.floor(Date.now() / 1000) + 3600,
              user: { id: 'uid-refresh-01', email: 'neema@milemarket.co.tz', user_metadata: {} }
            }
          },
          error: null
        }),
        getUser: vi.fn().mockResolvedValue({
          data: {
            user: { id: 'uid-refresh-01', email: 'neema@milemarket.co.tz', user_metadata: {} }
          },
          error: null
        }),
        onAuthStateChange: vi.fn().mockReturnValue({
          data: { subscription: { unsubscribe: vi.fn() } }
        })
      },
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        ilike: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({ data: mockStaff, error: null })
      })
    };

    vi.spyOn(supabaseLib, 'getSupabaseClient').mockReturnValue(mockSupabase as any);
    vi.spyOn(supabaseLib, 'isSupabaseConfigured').mockReturnValue(true);

    const wrapper = ({ children }: { children: React.ReactNode }) => <ErpProvider>{children}</ErpProvider>;
    const { result } = renderHook(() => useErp(), { wrapper });

    await waitFor(() => {
      expect(result.current.currentUser).not.toBeNull();
    });

    expect(result.current.currentUser?.email).toBe('neema@milemarket.co.tz');
    expect(result.current.currentUser?.id).toBe('staff-refresh-01');
  });

  it('4a. Handles Invalid Refresh Token / Refresh Token Not Found during login with local-only cleanup and retry', async () => {
    const signOutMock = vi.fn().mockResolvedValue({ error: null });
    localStorage.setItem('mile_pos_sb_auth', JSON.stringify({ refresh_token: 'stale-corrupt-refresh-tok' }));

    let attempt = 0;
    const mockSupabase = {
      auth: {
        getSession: vi.fn().mockResolvedValue({
          data: { session: { access_token: 'old', refresh_token: 'stale-corrupt-refresh-tok' } },
          error: null
        }),
        signOut: signOutMock,
        signInWithPassword: vi.fn().mockImplementation(async () => {
          attempt++;
          if (attempt === 1) {
            return {
              data: { user: null, session: null },
              error: { message: 'Invalid Refresh Token: Refresh Token Not Found', status: 400, code: 'refresh_token_not_found' }
            };
          }
          return {
            data: {
              user: { id: 'uid-retry', email: 'recovered@milemarket.co.tz', user_metadata: { role: 'Cashier / Sales Staff' } },
              session: { access_token: 'fresh-jwt', user: { id: 'uid-retry' } }
            },
            error: null
          };
        })
      },
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        ilike: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: { id: 's-rec', user_id: 'uid-retry', email: 'recovered@milemarket.co.tz', role: 'Cashier / Sales Staff', active: true },
          error: null
        }),
        insert: vi.fn().mockResolvedValue({ data: null, error: null })
      })
    };

    vi.spyOn(supabaseLib, 'getSupabaseClient').mockReturnValue(mockSupabase as any);
    vi.spyOn(supabaseLib, 'isSupabaseConfigured').mockReturnValue(true);
    vi.spyOn(apiClient, 'post').mockResolvedValue({ data: { success: true }, status: 200, statusText: 'OK', headers: new Headers(), config: {} });

    const res = await staffLogin('recovered@milemarket.co.tz', 'GoodPass123!', []);
    expect(res.success).toBe(true);
    expect(signOutMock).toHaveBeenCalledWith({ scope: 'local' });
    expect(attempt).toBe(2);

    const logs = getAuthDiagnosticLogs();
    expect(logs.some(l => l.category === 'INVALID_REFRESH_TOKEN' && l.hadSessionBeforeAttempt === true)).toBe(true);
  });

  it('4b. Clears local broken session on startup when Refresh Token Not Found occurs without invalidating other devices', async () => {
    const signOutMock = vi.fn().mockResolvedValue({ error: null });
    localStorage.setItem('mile_pos_sb_auth', JSON.stringify({ access_token: 'stale-jwt', refresh_token: 'bad-rt' }));
    localStorage.setItem('mile_pos_user_session', JSON.stringify({ id: 'u1', email: 'stale@milemarket.co.tz', authProvider: 'supabase' }));

    const mockSupabase = {
      auth: {
        getSession: vi.fn().mockResolvedValue({
          data: { session: { access_token: 'stale-jwt', user: { id: 'u1', email: 'stale@milemarket.co.tz' } } },
          error: null
        }),
        getUser: vi.fn().mockResolvedValue({
          data: { user: null },
          error: { message: 'Refresh Token Not Found', status: 400, code: 'refresh_token_not_found' }
        }),
        signOut: signOutMock,
        onAuthStateChange: vi.fn().mockReturnValue({
          data: { subscription: { unsubscribe: vi.fn() } }
        })
      },
      from: vi.fn()
    };

    vi.spyOn(supabaseLib, 'getSupabaseClient').mockReturnValue(mockSupabase as any);
    vi.spyOn(supabaseLib, 'isSupabaseConfigured').mockReturnValue(true);

    const wrapper = ({ children }: { children: React.ReactNode }) => <ErpProvider>{children}</ErpProvider>;
    const { result } = renderHook(() => useErp(), { wrapper });

    await waitFor(() => {
      expect(signOutMock).toHaveBeenCalledWith({ scope: 'local' });
    });

    expect(result.current.currentUser).toBeNull();
    expect(result.current.lastAuthError?.errorCode).toBe('SESSION_EXPIRED');
    expect(result.current.lastAuthError?.error).toBe('Your session has expired. Please log in again.');
    expect(localStorage.getItem('mile_pos_sb_auth')).toBeNull();

    const logs = getAuthDiagnosticLogs();
    expect(logs.some(l => l.operation === 'startup.getUser' && l.category === 'REFRESH_TOKEN_NOT_FOUND')).toBe(true);
  });

  it('5. Maps Auth Session Missing accurately instead of reporting wrong password', async () => {
    const mockSupabase = {
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
        signOut: vi.fn().mockResolvedValue({ error: null }),
        signInWithPassword: vi.fn().mockResolvedValue({
          data: { user: null, session: null },
          error: { message: 'Auth session missing!', status: 400, code: 'session_not_found' }
        })
      },
      from: vi.fn()
    };

    vi.spyOn(supabaseLib, 'getSupabaseClient').mockReturnValue(mockSupabase as any);
    vi.spyOn(supabaseLib, 'isSupabaseConfigured').mockReturnValue(true);
    // Simulate static Vercel deployment returning 401/404 from /api/auth/login
    vi.spyOn(apiClient.auth, 'login').mockRejectedValue(
      new ApiError({ message: 'Invalid email/username or password', status: 401, code: 'UNAUTHORIZED' })
    );

    const res = await staffLogin('user@milemarket.co.tz', 'CorrectPass123!', []);
    expect(res.success).toBe(false);
    expect(res.errorCode).toBe('AUTH_SESSION_MISSING');
    expect(res.error).toBe('Your authentication session is missing. Please sign in again.');

    const logs = getAuthDiagnosticLogs();
    expect(logs.some(l => l.category === 'AUTH_SESSION_MISSING')).toBe(true);
  });

  it('6. Handles User not found & Invalid login credentials with user-friendly message on LoginScreen', async () => {
    const mockSupabase = {
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
        signInWithPassword: vi.fn().mockResolvedValue({
          data: { user: null, session: null },
          error: { message: 'User not found', status: 400, code: 'user_not_found' }
        }),
        onAuthStateChange: vi.fn().mockReturnValue({
          data: { subscription: { unsubscribe: vi.fn() } }
        })
      },
      from: vi.fn()
    };

    vi.spyOn(supabaseLib, 'getSupabaseClient').mockReturnValue(mockSupabase as any);
    vi.spyOn(supabaseLib, 'isSupabaseConfigured').mockReturnValue(true);
    vi.spyOn(apiClient.auth, 'login').mockRejectedValue(
      new ApiError({ message: 'Invalid email/username or password', status: 401, code: 'UNAUTHORIZED' })
    );

    render(
      <ErpProvider>
        <LoginScreen />
      </ErpProvider>
    );

    const emailInput = screen.getByPlaceholderText(/e-mail, username or phone/i);
    const passwordInput = screen.getByPlaceholderText('Password');
    fireEvent.change(emailInput, { target: { value: 'missing@milemarket.co.tz' } });
    fireEvent.change(passwordInput, { target: { value: 'SomePass123!' } });

    const submitBtn = screen.getByRole('button', { name: /^(continue|endelea kwenye dashibodi)$/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getAllByText('Invalid email or password.').length).toBeGreaterThan(0);
    });

    const logs = getAuthDiagnosticLogs();
    expect(logs.some(l => l.category === 'USER_NOT_FOUND' && l.errorCode === 'user_not_found')).toBe(true);
  });

  it('7. Preserves network failure classification instead of converting Failed to fetch into wrong password', async () => {
    const mockSupabase = {
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
        signInWithPassword: vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
      },
      from: vi.fn()
    };

    vi.spyOn(supabaseLib, 'getSupabaseClient').mockReturnValue(mockSupabase as any);
    vi.spyOn(supabaseLib, 'isSupabaseConfigured').mockReturnValue(true);
    vi.spyOn(apiClient.auth, 'login').mockRejectedValue(
      new ApiError({ message: 'Failed to fetch', status: 0, code: 'NETWORK_ERROR', isNetworkError: true })
    );

    const res = await staffLogin('staff@milemarket.co.tz', 'RealPassword123!', []);
    expect(res.success).toBe(false);
    expect(res.errorCode).toBe('NETWORK_ERROR');
    expect(res.error).toBe('Unable to connect. Please check your internet connection.');

    const logs = getAuthDiagnosticLogs();
    expect(logs.some(l => l.category === 'NETWORK_ERROR')).toBe(true);
  });

  it('8. Sanitizes corrupted storage, redacts tokens/passwords from diagnostic logs, and notifies dev listeners safely', () => {
    // Corrupted JSON storage key should be cleaned automatically
    localStorage.setItem('mile_pos_sb_auth', '{broken-json');
    localStorage.setItem('sb-yiohhnyypyzcmsrjonjm-auth-token', 'not-valid-json');
    const removed = supabaseLib.sanitizeCorruptedSupabaseStorage();
    expect(removed).toContain('mile_pos_sb_auth');
    expect(removed).toContain('sb-yiohhnyypyzcmsrjonjm-auth-token');
    expect(localStorage.getItem('mile_pos_sb_auth')).toBeNull();

    // Redaction check: passwords, JWTs, access tokens, refresh tokens must never appear
    const rawMsg =
      'Auth error for access_token=secretAccessVal refresh_token="secretRefreshVal" Bearer eyJhbGciOiJIUzI1NiJ9.payload123.sig456 password=MySecretPassword!';
    const redacted = redactSensitiveAuthText(rawMsg);
    expect(redacted).not.toContain('secretAccessVal');
    expect(redacted).not.toContain('secretRefreshVal');
    expect(redacted).not.toContain('MySecretPassword!');
    expect(redacted).not.toContain('payload123');
    expect(redacted).toContain('[REDACTED]');

    // Diagnostic subscriber receives sanitized metadata only
    const received: any[] = [];
    const unsub = subscribeToAuthDiagnostics(log => received.push(log));
    recordSupabaseAuthDiagnostic({
      operation: 'signInWithPassword',
      rawError: {
        message: 'Invalid Refresh Token with refresh_token=superSecretRT123 and password=Pass!',
        status: 400,
        code: 'refresh_token_not_found'
      },
      hadSessionBeforeAttempt: true,
      identifier: 'cashier@milemarket.co.tz'
    });
    unsub();

    expect(received.length).toBe(1);
    expect(received[0].exactMessage).not.toContain('superSecretRT123');
    expect(received[0].exactMessage).not.toContain('Pass!');
    expect(received[0].hadSessionBeforeAttempt).toBe(true);
    expect(received[0].identifierMasked).toBe('ca***@milemarket.co.tz');

    // Classify error categories check
    expect(classifySupabaseAuthError({ message: 'Invalid Refresh Token' }).category).toBe('INVALID_REFRESH_TOKEN');
    expect(classifySupabaseAuthError({ message: 'Refresh Token Not Found' }).category).toBe('REFRESH_TOKEN_NOT_FOUND');
    expect(classifySupabaseAuthError({ message: 'Auth session missing!' }).category).toBe('AUTH_SESSION_MISSING');
    expect(classifySupabaseAuthError({ message: 'Invalid login credentials' }).category).toBe('INVALID_LOGIN_CREDENTIALS');
    expect(classifySupabaseAuthError({ message: 'User not found' }).category).toBe('USER_NOT_FOUND');
    expect(classifySupabaseAuthError({ message: 'Failed to fetch' }).category).toBe('NETWORK_ERROR');
  });

  it('9. Configures explicit localStorage persistence across browser contexts and prevents cross-device session invalidation', async () => {
    const adapter = supabaseLib.createCrossContextLocalStorage();
    const validPayload = JSON.stringify({ access_token: 'tok-valid', refresh_token: 'rt-valid', expires_at: 9999999999 });

    // Persists directly to localStorage
    await adapter.setItem(supabaseLib.SUPABASE_AUTH_STORAGE_KEY, validPayload);
    expect(localStorage.getItem(supabaseLib.SUPABASE_AUTH_STORAGE_KEY)).toBe(validPayload);
    expect(await adapter.getItem(supabaseLib.SUPABASE_AUTH_STORAGE_KEY)).toBe(validPayload);

    // Rejects malformed/empty writes from overwriting a valid active session
    await adapter.setItem(supabaseLib.SUPABASE_AUTH_STORAGE_KEY, '');
    await adapter.setItem(supabaseLib.SUPABASE_AUTH_STORAGE_KEY, '{corrupt-sync-json');
    expect(localStorage.getItem(supabaseLib.SUPABASE_AUTH_STORAGE_KEY)).toBe(validPayload);

    // Real client explicitly uses persistSession=true, storageKey='mile_pos_sb_auth', and localStorage adapter
    supabaseLib.clearCachedSupabaseClient();
    const client = supabaseLib.getSupabaseClient() as any;
    expect(client).not.toBeNull();
    expect(client.auth.persistSession).toBe(true);
    expect(client.auth.storageKey).toBe(supabaseLib.SUPABASE_AUTH_STORAGE_KEY);
    expect(client.auth.storage).toBe(supabaseLib.supabaseAuthStorage);

    // Isolated client never shares storageKey or overwrites localStorage session
    const isolated = supabaseLib.createIsolatedSupabaseClient() as any;
    expect(isolated).not.toBeNull();
    expect(isolated.auth.persistSession).toBe(false);
    expect(isolated.auth.storageKey).not.toBe(supabaseLib.SUPABASE_AUTH_STORAGE_KEY);
    expect(localStorage.getItem(supabaseLib.SUPABASE_AUTH_STORAGE_KEY)).toBe(validPayload);

    // Calling signOut() without scope defaults to 'local' so other devices remain valid
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 204,
      headers: new Headers(),
      text: async () => ''
    } as any);
    await client.auth.signOut();
    const logoutCall = fetchSpy.mock.calls.find(call => String(call[0]).includes('/logout'));
    if (logoutCall) {
      expect(String(logoutCall[0])).toContain('scope=local');
    }
    expect(localStorage.getItem(supabaseLib.SUPABASE_AUTH_STORAGE_KEY)).toBeNull();
  });

  it('10a. Does not emit false Invalid login credentials diagnostic when staff authenticates via backend/verified pool and self-heals Supabase Auth', async () => {
    const signInMock = vi.fn().mockResolvedValue({
      data: { user: null, session: null },
      error: { message: 'Invalid login credentials', status: 400, code: 'invalid_credentials' }
    });
    const mockSupabase = {
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
        signInWithPassword: signInMock
      },
      from: vi.fn()
    };
    const isolatedSignUpMock = vi.fn().mockResolvedValue({
      data: { user: { id: 'uid-healed-staff-01' } },
      error: null
    });
    const mockIsolatedSupabase = {
      auth: { signUp: isolatedSignUpMock }
    };

    vi.spyOn(supabaseLib, 'getSupabaseClient').mockReturnValue(mockSupabase as any);
    vi.spyOn(supabaseLib, 'createIsolatedSupabaseClient').mockReturnValue(mockIsolatedSupabase as any);
    vi.spyOn(supabaseLib, 'isSupabaseConfigured').mockReturnValue(true);
    vi.spyOn(apiClient.auth, 'login').mockResolvedValue({
      data: {
        success: true,
        token: 'srv-tok-staff-01',
        user: {
          id: 'staff-001',
          businessId: 'biz-default',
          name: 'Neema Cashier',
          email: 'neema.cashier@milemarket.co.tz',
          role: 'Cashier / Sales Staff',
          active: true
        }
      },
      status: 200,
      statusText: 'OK',
      headers: new Headers(),
      config: {}
    });

    const diagEvents: SupabaseAuthDiagnosticLog[] = [];
    const unsub = subscribeToAuthDiagnostics(d => diagEvents.push(d));

    const res = await staffLogin('neema.cashier@milemarket.co.tz', 'StaffPass2026!', []);
    unsub();

    expect(res.success).toBe(true);
    expect(res.user?.email).toBe('neema.cashier@milemarket.co.tz');
    // No false [DEV Auth Diagnostic] Invalid login credentials toast emitted
    expect(diagEvents.length).toBe(0);
    expect(getAuthDiagnosticLogs().length).toBe(0);

    // Self-healed missing Supabase Auth account via isolated signUp
    await waitFor(() => {
      expect(isolatedSignUpMock).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'neema.cashier@milemarket.co.tz',
          password: 'StaffPass2026!'
        })
      );
    });
  });

  it('10b. Still records Invalid login credentials diagnostic when both Supabase and backend/local verification fail', async () => {
    const mockSupabase = {
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
        signInWithPassword: vi.fn().mockResolvedValue({
          data: { user: null, session: null },
          error: { message: 'Invalid login credentials', status: 400, code: 'invalid_credentials' }
        })
      },
      from: vi.fn()
    };

    vi.spyOn(supabaseLib, 'getSupabaseClient').mockReturnValue(mockSupabase as any);
    vi.spyOn(supabaseLib, 'isSupabaseConfigured').mockReturnValue(true);
    vi.spyOn(apiClient.auth, 'login').mockRejectedValue(
      new ApiError({ message: 'Invalid email/username or password', status: 401, code: 'UNAUTHORIZED' })
    );

    const res = await staffLogin('neema.cashier@milemarket.co.tz', 'WrongPassword!', []);
    expect(res.success).toBe(false);
    expect(res.errorCode).toBe('INVALID_CREDENTIALS');

    const logs = getAuthDiagnosticLogs();
    expect(logs.some(l => l.operation === 'signInWithPassword' && l.errorCode === 'invalid_credentials' && l.statusCode === 400)).toBe(true);
  });
});

