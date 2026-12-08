import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { ErpProvider, useErp } from './ErpContext';
import * as supabaseLib from '../lib/supabaseClient';
import { staffLogin } from '../services/staffAuthService';
import { User } from '../types/erp';

describe('Supabase Multi-Device Staff Authentication & Session Hydration Tests', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('Device B successfully authenticates using same credentials and retrieves staff profile from Supabase', async () => {
    const mockStaffProfile = {
      id: 'staff-dev-01',
      user_id: 'auth-uid-device-b',
      business_id: 'biz-kariakoo',
      name: 'Salma Juma',
      email: 'salma@milepos.co.tz',
      phone: '+255 754 111 222',
      role: 'Branch Manager',
      branch_id: 'br-kariakoo-01',
      permissions: ['dashboard', 'sales', 'orders', 'inventory', 'reports'],
      active: true,
      created_at: new Date().toISOString()
    };

    const mockSupabase = {
      auth: {
        signInWithPassword: vi.fn().mockResolvedValue({
          data: {
            user: {
              id: 'auth-uid-device-b',
              email: 'salma@milepos.co.tz',
              user_metadata: { name: 'Salma Juma', role: 'Branch Manager' }
            },
            session: {
              access_token: 'valid-jwt-token-device-b',
              user: { id: 'auth-uid-device-b', email: 'salma@milepos.co.tz' }
            }
          },
          error: null
        }),
        getUser: vi.fn().mockResolvedValue({
          data: {
            user: {
              id: 'auth-uid-device-b',
              email: 'salma@milepos.co.tz',
              user_metadata: { name: 'Salma Juma' }
            }
          },
          error: null
        }),
        getSession: vi.fn().mockResolvedValue({
          data: {
            session: {
              access_token: 'valid-jwt-token-device-b',
              user: { id: 'auth-uid-device-b', email: 'salma@milepos.co.tz' }
            }
          },
          error: null
        }),
        onAuthStateChange: vi.fn().mockReturnValue({
          data: { subscription: { unsubscribe: vi.fn() } }
        })
      },
      from: vi.fn().mockImplementation((table: string) => {
        if (table === 'staff') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            ilike: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({ data: mockStaffProfile, error: null }),
            upsert: vi.fn().mockResolvedValue({ data: null, error: null })
          };
        }
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          insert: vi.fn().mockResolvedValue({ data: null, error: null }),
          maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null })
        };
      })
    };

    vi.spyOn(supabaseLib, 'getSupabaseClient').mockReturnValue(mockSupabase as any);
    vi.spyOn(supabaseLib, 'isSupabaseConfigured').mockReturnValue(true);

    // Simulate Device B: Fresh client with no cached credentials in localStorage
    expect(localStorage.getItem('mile_pos_user_session')).toBeNull();

    const result = await staffLogin('  Salma@milepos.co.tz  ', 'P@ssw0rd!#$2026', []);

    expect(result.success).toBe(true);
    expect(result.user).toBeDefined();
    expect(result.user?.id).toBe('staff-dev-01');
    expect(result.user?.email).toBe('salma@milepos.co.tz');
    expect(result.user?.role).toBe('Branch Manager');
    expect(result.user?.permissions).toContain('sales');
    expect(result.user?.supabaseUid).toBe('auth-uid-device-b');
  });

  it('blocks inactive staff accounts and returns ACCOUNT_INACTIVE error code', async () => {
    const mockInactiveStaff = {
      id: 'staff-inactive-01',
      user_id: 'auth-uid-inactive',
      business_id: 'biz-kariakoo',
      name: 'Godfrey Mwamba',
      email: 'godfrey@milepos.co.tz',
      role: 'Cashier / Sales Staff',
      active: false
    };

    const mockSupabase = {
      auth: {
        signInWithPassword: vi.fn().mockResolvedValue({
          data: {
            user: { id: 'auth-uid-inactive', email: 'godfrey@milepos.co.tz' },
            session: { access_token: 'tok-inactive' }
          },
          error: null
        })
      },
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({ data: mockInactiveStaff, error: null })
      })
    };

    vi.spyOn(supabaseLib, 'getSupabaseClient').mockReturnValue(mockSupabase as any);
    vi.spyOn(supabaseLib, 'isSupabaseConfigured').mockReturnValue(true);

    const result = await staffLogin('godfrey@milepos.co.tz', 'securePass123', []);

    expect(result.success).toBe(false);
    expect(result.errorCode).toBe('ACCOUNT_INACTIVE');
    expect(result.error).toContain('inactive');
  });

  it('normalizes email input with spaces and case-insensitivity while keeping special character passwords intact', async () => {
    const signInWithPasswordMock = vi.fn().mockResolvedValue({
      data: {
        user: { id: 'uid-test', email: 'test.special@milepos.co.tz' },
        session: { access_token: 'tok-special' }
      },
      error: null
    });

    const mockSupabase = {
      auth: { signInWithPassword: signInWithPasswordMock },
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        insert: vi.fn().mockResolvedValue({ data: null, error: null }),
        maybeSingle: vi.fn().mockResolvedValue({
          data: {
            id: 'staff-special',
            user_id: 'uid-test',
            email: 'test.special@milepos.co.tz',
            name: 'Special User',
            role: 'Accountant',
            active: true
          },
          error: null
        })
      })
    };

    vi.spyOn(supabaseLib, 'getSupabaseClient').mockReturnValue(mockSupabase as any);
    vi.spyOn(supabaseLib, 'isSupabaseConfigured').mockReturnValue(true);

    const specialPass = '  Special$P@ss#123!*&^~`  ';
    const result = await staffLogin('   Test.Special@Milepos.co.tz   ', specialPass, []);

    expect(result.success).toBe(true);
    expect(signInWithPasswordMock).toHaveBeenCalledWith({
      email: 'test.special@milepos.co.tz',
      password: specialPass // Verified: password preserves internal/surrounding special characters
    });
  });

  it('onAuthStateChange listener re-fetches profile on SIGNED_IN event preventing stale or empty profile state', async () => {
    let authStateCallback: ((event: string, session: any) => Promise<void>) | null = null;

    const mockStaffRow = {
      id: 'staff-refetch-77',
      user_id: 'user-77',
      business_id: 'biz-default',
      name: 'Fatma Kassim',
      email: 'fatma@milepos.co.tz',
      role: 'Cashier / Sales Staff',
      permissions: ['sales', 'orders'],
      active: true
    };

    const mockSupabase = {
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }),
        getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
        onAuthStateChange: vi.fn().mockImplementation((cb: any) => {
          authStateCallback = cb;
          return { data: { subscription: { unsubscribe: vi.fn() } } };
        })
      },
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({ data: mockStaffRow, error: null })
      })
    };

    vi.spyOn(supabaseLib, 'getSupabaseClient').mockReturnValue(mockSupabase as any);
    vi.spyOn(supabaseLib, 'isSupabaseConfigured').mockReturnValue(true);

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <ErpProvider>{children}</ErpProvider>
    );

    const { result } = renderHook(() => useErp(), { wrapper });

    // Initially no user
    expect(result.current.currentUser).toBeNull();
    expect(authStateCallback).toBeDefined();

    // Trigger SIGNED_IN event from Supabase auth listener
    await act(async () => {
      await authStateCallback!('SIGNED_IN', {
        user: { id: 'user-77', email: 'fatma@milepos.co.tz', user_metadata: {} },
        access_token: 'valid-jwt-77'
      });
    });

    // Profile should now be hydrated and set in application state
    expect(result.current.currentUser).not.toBeNull();
    expect(result.current.currentUser?.id).toBe('staff-refetch-77');
    expect(result.current.currentUser?.email).toBe('fatma@milepos.co.tz');
    expect(result.current.currentUser?.role).toBe('Cashier / Sales Staff');
    expect(result.current.currentUser?.permissions).toContain('sales');
  });
});
