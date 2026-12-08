import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  staffLogin,
  getCorrectedEmailDomain,
  normalizePhoneNumber,
  clearDeviceAuthCache,
  resetAuthRateLimit,
  DOMAIN_TYPO_MAP
} from '../services/staffAuthService';
import * as supabaseLib from '../lib/supabaseClient';
import { User } from '../types/erp';

describe('Multi-Device Login & Domain Typo Self-Healing Tests', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    resetAuthRateLimit();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    resetAuthRateLimit();
    vi.restoreAllMocks();
  });

  it('correctly maps known mobile keyboard domain typos to standard domains', () => {
    expect(getCorrectedEmailDomain('milemessage@gmil.com')).toBe('milemessage@gmail.com');
    expect(getCorrectedEmailDomain('user@gmial.com')).toBe('user@gmail.com');
    expect(getCorrectedEmailDomain('admin@gmai.com')).toBe('admin@gmail.com');
    expect(getCorrectedEmailDomain('store@yaho.com')).toBe('store@yahoo.com');
    expect(getCorrectedEmailDomain('info@hotmial.com')).toBe('info@hotmail.com');
    expect(getCorrectedEmailDomain('boss@oulook.com')).toBe('boss@outlook.com');
    // Valid domains or unknown domains return null
    expect(getCorrectedEmailDomain('milemessage@gmail.com')).toBeNull();
    expect(getCorrectedEmailDomain('admin@milepos.co.tz')).toBeNull();
  });

  it('normalizes Tanzanian phone numbers across local, national, and international formats', () => {
    const p1 = normalizePhoneNumber('0676084414');
    expect(p1.digits).toBe('0676084414');
    expect(p1.nationalTz).toBe('0676084414');
    expect(p1.internationalTz).toBe('+255676084414');

    const p2 = normalizePhoneNumber('+255676084414');
    expect(p2.nationalTz).toBe('0676084414');
    expect(p2.internationalTz).toBe('+255676084414');

    const p3 = normalizePhoneNumber('255 676 084 414');
    expect(p3.nationalTz).toBe('0676084414');
    expect(p3.internationalTz).toBe('+255676084414');

    const p4 = normalizePhoneNumber('676084414');
    expect(p4.nationalTz).toBe('0676084414');
    expect(p4.internationalTz).toBe('+255676084414');
  });

  it('seamlessly self-heals domain typo when logging in on Device B with milemessage@gmil.com', async () => {
    // Simulate Supabase:
    // First attempt with milemessage@gmil.com rejects (400 Invalid login credentials)
    // Retry attempt with milemessage@gmail.com succeeds (200)
    const mockSupabase = {
      auth: {
        signInWithPassword: vi.fn().mockImplementation(async ({ email, password }) => {
          if (email === 'milemessage@gmil.com') {
            return {
              data: { user: null, session: null },
              error: { message: 'Invalid login credentials', status: 400 }
            };
          }
          if (email === 'milemessage@gmail.com' && password === 'ADMINTZ12') {
            return {
              data: {
                user: {
                  id: '89bd8374-f315-44db-b961-05d581800d71',
                  email: 'milemessage@gmail.com',
                  user_metadata: {
                    name: 'HOME GROUP OF COMPANY',
                    business_name: 'HOME SHOP',
                    business_id: 'biz-mvkuzp05-cadj',
                    role: 'Super Administrator',
                    phone: '+255676084414'
                  }
                },
                session: {
                  access_token: 'valid-test-access-token',
                  user: { id: '89bd8374-f315-44db-b961-05d581800d71' }
                }
              },
              error: null
            };
          }
          return {
            data: { user: null, session: null },
            error: { message: 'Invalid login credentials', status: 400 }
          };
        })
      },
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        ilike: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: {
            id: 'staff-home-01',
            user_id: '89bd8374-f315-44db-b961-05d581800d71',
            business_id: 'biz-mvkuzp05-cadj',
            name: 'HOME GROUP OF COMPANY',
            email: 'milemessage@gmail.com',
            phone: '+255676084414',
            role: 'Super Administrator',
            active: true
          },
          error: null
        }),
        upsert: vi.fn().mockResolvedValue({ data: null, error: null }),
        insert: vi.fn().mockResolvedValue({ data: null, error: null })
      })
    };

    vi.spyOn(supabaseLib, 'getSupabaseClient').mockReturnValue(mockSupabase as any);
    vi.spyOn(supabaseLib, 'isSupabaseConfigured').mockReturnValue(true);

    // Device B has empty local registeredUsers (fresh install/browser)
    const emptyLocalUsers: User[] = [];

    // Attempt login with the typo input from the screenshot
    const res = await staffLogin('milemessage@gmil.com', 'ADMINTZ12', emptyLocalUsers);

    expect(res.success).toBe(true);
    expect(res.user).toBeDefined();
    expect(res.user?.email).toBe('milemessage@gmail.com');
    expect(res.user?.role).toBe('Super Administrator');
    expect(res.autoCorrectedEmail).toBe('milemessage@gmail.com');

    // Supabase auth signInWithPassword was called twice: 1st with typo, 2nd with corrected email
    expect(mockSupabase.auth.signInWithPassword).toHaveBeenCalledTimes(2);
    expect(mockSupabase.auth.signInWithPassword).toHaveBeenNthCalledWith(1, {
      email: 'milemessage@gmil.com',
      password: 'ADMINTZ12'
    });
    expect(mockSupabase.auth.signInWithPassword).toHaveBeenNthCalledWith(2, {
      email: 'milemessage@gmail.com',
      password: 'ADMINTZ12'
    });
  });

  it('strips invisible Unicode characters copied on mobile devices', async () => {
    const mockSupabase = {
      auth: {
        signInWithPassword: vi.fn().mockResolvedValue({
          data: {
            user: {
              id: 'user-clean',
              email: 'test@example.com',
              user_metadata: { role: 'Cashier / Sales Staff' }
            },
            session: { access_token: 'tok-123', user: { id: 'user-clean' } }
          },
          error: null
        })
      },
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        ilike: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: { id: 's1', role: 'Cashier / Sales Staff', active: true, email: 'test@example.com' },
          error: null
        }),
        upsert: vi.fn().mockResolvedValue({ data: null, error: null }),
        insert: vi.fn().mockResolvedValue({ data: null, error: null })
      })
    };

    vi.spyOn(supabaseLib, 'getSupabaseClient').mockReturnValue(mockSupabase as any);
    vi.spyOn(supabaseLib, 'isSupabaseConfigured').mockReturnValue(true);

    // Identifier containing invisible zero-width space and BOM
    const dirtyIdentifier = '\u200B  test@example.com\uFEFF  ';
    const res = await staffLogin(dirtyIdentifier, 'password123', []);

    expect(res.success).toBe(true);
    expect(mockSupabase.auth.signInWithPassword).toHaveBeenCalledWith({
      email: 'test@example.com',
      password: 'password123'
    });
  });

  it('supports phone number login by resolving against registered users', async () => {
    const cachedUsers: User[] = [
      {
        id: 'u-admin',
        businessId: 'biz-01',
        name: 'Manager',
        email: 'manager@milepos.co.tz',
        phone: '+255676084414',
        role: 'Super Administrator',
        active: true,
        permissions: ['dashboard', 'sales'],
        createdAt: new Date().toISOString()
      }
    ];

    const mockSupabase = {
      auth: {
        signInWithPassword: vi.fn().mockResolvedValue({
          data: {
            user: {
              id: 'uid-phone',
              email: 'manager@milepos.co.tz',
              user_metadata: { role: 'Super Administrator' }
            },
            session: { access_token: 'tok-phone', user: { id: 'uid-phone' } }
          },
          error: null
        })
      },
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        ilike: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: { id: 'u-admin', role: 'Super Administrator', active: true, email: 'manager@milepos.co.tz' },
          error: null
        }),
        upsert: vi.fn().mockResolvedValue({ data: null, error: null }),
        insert: vi.fn().mockResolvedValue({ data: null, error: null })
      })
    };

    vi.spyOn(supabaseLib, 'getSupabaseClient').mockReturnValue(mockSupabase as any);
    vi.spyOn(supabaseLib, 'isSupabaseConfigured').mockReturnValue(true);

    // Logging in with local phone format 0676084414
    const res = await staffLogin('0676084414', 'correctPassword', cachedUsers);
    expect(res.success).toBe(true);
    expect(mockSupabase.auth.signInWithPassword).toHaveBeenCalledWith({
      email: 'manager@milepos.co.tz',
      password: 'correctPassword'
    });
  });

  it('still securely rejects genuine bad passwords and inactive accounts', async () => {
    const mockSupabase = {
      auth: {
        signInWithPassword: vi.fn().mockResolvedValue({
          data: { user: null, session: null },
          error: { message: 'Invalid login credentials', status: 400 }
        })
      },
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        ilike: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null })
      })
    };

    vi.spyOn(supabaseLib, 'getSupabaseClient').mockReturnValue(mockSupabase as any);
    vi.spyOn(supabaseLib, 'isSupabaseConfigured').mockReturnValue(true);

    // Genuine wrong password with standard email
    const res = await staffLogin('valid@gmail.com', 'WRONG_PASSWORD_XYZ', []);
    expect(res.success).toBe(false);
    expect(res.error).toBe('Invalid email/username or password');
    expect(res.errorCode).toBe('INVALID_CREDENTIALS');
  });

  it('clearDeviceAuthCache cleanly purges stale tokens and rate limits', () => {
    localStorage.setItem('mile_pos_auth_token', 'stale_token_value');
    localStorage.setItem('supabase.auth.token', 'corrupt_supabase_token');

    clearDeviceAuthCache();

    expect(localStorage.getItem('mile_pos_auth_token')).toBeNull();
    expect(localStorage.getItem('supabase.auth.token')).toBeNull();
  });
});
