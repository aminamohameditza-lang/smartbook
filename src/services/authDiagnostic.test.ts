import { describe, it, expect, vi, beforeEach } from 'vitest';
import { logAuthState } from './authDiagnostic';

describe('authDiagnostic utility - logAuthState', () => {
  beforeEach(() => {
    localStorage.clear();
    // Reset cookies
    Object.defineProperty(document, 'cookie', {
      writable: true,
      value: ''
    });
  });

  it('runs diagnostic check on clean state and detects no session or storage tokens', async () => {
    const result = await logAuthState('UnitTestClean');
    expect(result.context).toBe('UnitTestClean');
    expect(result.sessionFound).toBe(false);
    expect(result.browserStorage.cookies.hasSupabaseAuthToken).toBe(false);
    expect(result.browserStorage.localStorageKeysFound).toEqual([]);
    expect(result.summary).toContain('clean unauthenticated state');
  });

  it('detects cookie token when supabase-auth-token is present in document.cookie', async () => {
    document.cookie = 'supabase-auth-token=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9; path=/';
    const result = await logAuthState('UnitTestCookie');
    expect(result.browserStorage.cookies.hasSupabaseAuthToken).toBe(true);
    expect(result.browserStorage.cookies.allCookieNames).toContain('supabase-auth-token');
  });

  it('detects localStorage keys when auth tokens are stored in browser storage', async () => {
    localStorage.setItem('mile_pos_sb_auth', JSON.stringify({ access_token: 'fake-token' }));
    localStorage.setItem('milemarket_user_session', JSON.stringify({ id: 'u-1', email: 'test@milepos.co.tz' }));

    const result = await logAuthState('UnitTestStorage');
    expect(result.browserStorage.localStorageKeysFound).toContain('mile_pos_sb_auth');
    expect(result.browserStorage.localStorageKeysFound).toContain('milemarket_user_session');
    expect(result.mismatchDetected).toBe(true);
  });
});
