import React from 'react';
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ErpProvider, useErp } from './ErpContext';
import {
  scanAndMigrateAllLegacyKeys,
  PRIMARY_DB_KEY,
  LEGACY_DB_KEYS,
  SESSION_KEYS
} from '../services/dbPersistenceClient';
import { User, Branch, Product } from '../types/erp';
import * as supabaseLib from '../lib/supabaseClient';

describe('Persistent User Data, Authentication & Database Integrity Tests', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('preserves existing registered users across reloads without overwriting passwords with seed defaults', () => {
    // 1. Simulate an existing custom registered user in localStorage under PRIMARY_DB_KEY
    const customUser: User = {
      id: 'owner-custom-001',
      businessId: 'biz-kariakoo-traders',
      email: 'kariakoo.boss@tzretail.co.tz',
      password: 'sha256$customsaltedhash$1234567890abcdef',
      name: 'Salim Mwinyi',
      role: 'Super Administrator',
      branchId: 'br-kariakoo-01',
      phone: '+255 754 999 111',
      permissions: ['dashboard', 'sales', 'products', 'inventory', 'reports'],
      active: true,
      authProvider: 'cloud',
      createdAt: '2025-01-01T00:00:00.000Z'
    };

    // Also an admin who modified their default seed email password
    const modifiedAdmin: User = {
      id: 'u1',
      businessId: 'biz-default',
      email: 'baraka.admin@tzretail.co.tz',
      password: 'my-new-secure-custom-password-hash',
      name: 'Baraka Mwalimu (Updated)',
      role: 'Super Administrator',
      branchId: 'br-hq-primary',
      phone: '+255 754 100 200',
      permissions: ['dashboard', 'sales', 'orders'],
      active: true,
      createdAt: '2025-01-01T00:00:00.000Z'
    };

    localStorage.setItem(
      PRIMARY_DB_KEY,
      JSON.stringify({
        users: [customUser, modifiedAdmin],
        branches: [{ id: 'br-kariakoo-01', name: 'Kariakoo Branch', businessId: 'biz-kariakoo-traders', status: 'Active' }],
        products: [],
        orders: []
      })
    );

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <ErpProvider>{children}</ErpProvider>
    );

    const { result } = renderHook(() => useErp(), { wrapper });

    // Verify custom user is preserved
    const foundUser = result.current.db.users.find(u => u.id === 'owner-custom-001');
    expect(foundUser).toBeDefined();
    expect(foundUser?.email).toBe('kariakoo.boss@tzretail.co.tz');
    expect(foundUser?.name).toBe('Salim Mwinyi');
    expect(foundUser?.password).toBe('sha256$customsaltedhash$1234567890abcdef');
    expect(foundUser?.permissions).toContain('dashboard');

    // Verify modified admin was NOT overwritten by hardcoded seed password 'admin123'
    const foundAdmin = result.current.db.users.find(u => u.id === 'u1');
    expect(foundAdmin).toBeDefined();
    expect(foundAdmin?.name).toBe('Baraka Mwalimu (Updated)');
    expect(foundAdmin?.password).toBe('my-new-secure-custom-password-hash');
  });

  it('scans and migrates users from legacy storage keys (zero data loss across version bumps)', () => {
    // Simulate user data stranded in legacy v5 key
    const strandedUser: User = {
      id: 'owner-v5-user',
      businessId: 'biz-arusha',
      email: 'arusha.mart@tzpos.co.tz',
      password: 'sha256$v5hash$abcdef',
      name: 'Rashid Bakari',
      role: 'Super Administrator',
      branchId: 'br-arusha-01',
      phone: '+255 784 123 456',
      permissions: ['dashboard', 'sales'],
      active: true,
      createdAt: '2025-02-01T00:00:00.000Z'
    };

    localStorage.setItem(
      'mile_pos_production_v5',
      JSON.stringify({
        users: [strandedUser],
        branches: [{ id: 'br-arusha-01', name: 'Arusha Clocktower', businessId: 'biz-arusha', status: 'Active' }]
      })
    );

    const migrated = scanAndMigrateAllLegacyKeys();
    expect(migrated).not.toBeNull();
    expect(migrated?.users?.some(u => u.id === 'owner-v5-user')).toBe(true);

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <ErpProvider>{children}</ErpProvider>
    );

    const { result } = renderHook(() => useErp(), { wrapper });

    // Verify stranded user was recovered and is present in db.users
    const recovered = result.current.db.users.find(u => u.id === 'owner-v5-user');
    expect(recovered).toBeDefined();
    expect(recovered?.email).toBe('arusha.mart@tzpos.co.tz');
    expect(recovered?.password).toBe('sha256$v5hash$abcdef');
  });

  it('protects records with businessId === "biz-default" from being deleted during startup cleanup', () => {
    const defaultBranch: Branch = {
      id: 'br-hq-default-store',
      businessId: 'biz-default',
      name: 'Main Kariakoo Store',
      code: 'BR-01',
      city: 'Dar es Salaam',
      address: 'Kariakoo',
      phone: '+255 754 100 200',
      isHeadquarters: true,
      status: 'Active'
    };

    const defaultProduct: Product = {
      id: 'prod-azabu-sugar',
      businessId: 'biz-default',
      name: 'Sukari ya Kilombero 1kg',
      code: 'SUG-001',
      categoryId: 'c2',
      sku: 'SUGAR-01',
      barcode: '1234567',
      sellingPrice: 3200,
      purchasePrice: 2800,
      quantity: 100,
      minStock: 10,
      branchId: 'br-hq-default-store',
      supplierId: 'sup-1',
      unit: 'kg',
      status: 'Active',
      createdAt: '2025-01-01T00:00:00.000Z'
    };

    localStorage.setItem(
      PRIMARY_DB_KEY,
      JSON.stringify({
        branches: [defaultBranch],
        products: [defaultProduct],
        users: []
      })
    );

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <ErpProvider>{children}</ErpProvider>
    );

    const { result } = renderHook(() => useErp(), { wrapper });

    // Records with biz-default MUST NOT be discarded
    expect(result.current.db.branches.some(b => b.id === 'br-hq-default-store')).toBe(true);
    expect(result.current.allBizProducts.some(p => p.id === 'prod-azabu-sugar')).toBe(true);
  });

  it('restores user session on reload and does not redirect existing users to registration', () => {
    const activeUser: User = {
      id: 'owner-session-test',
      businessId: 'biz-test',
      email: 'owner@teststore.tz',
      password: 'password123',
      name: 'Zuhura Omari',
      role: 'Super Administrator',
      branchId: 'br-1',
      active: true,
      permissions: ['dashboard', 'sales', 'products'],
      createdAt: '2025-01-01T00:00:00.000Z'
    };

    // Seed into DB
    localStorage.setItem(PRIMARY_DB_KEY, JSON.stringify({ users: [activeUser], branches: [] }));
    // Save session in localStorage
    localStorage.setItem('milemarket_user_session', JSON.stringify(activeUser));
    localStorage.setItem('mile_pos_current_user_id', activeUser.id);

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <ErpProvider>{children}</ErpProvider>
    );

    const { result } = renderHook(() => useErp(), { wrapper });

    // Verify session was recognized immediately
    expect(result.current.currentUser).not.toBeNull();
    expect(result.current.currentUser?.id).toBe('owner-session-test');
    expect(result.current.currentUser?.name).toBe('Zuhura Omari');
  });

  it('prevents duplicate account creation and preserves existing credentials', async () => {
    const existingUser: User = {
      id: 'existing-id-123',
      businessId: 'biz-123',
      email: 'mangi@duka.co.tz',
      name: 'Mangi John',
      role: 'Super Administrator',
      active: true,
      createdAt: '2025-01-01T00:00:00.000Z'
    };

    localStorage.setItem(PRIMARY_DB_KEY, JSON.stringify({ users: [existingUser] }));

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <ErpProvider>{children}</ErpProvider>
    );

    const { result } = renderHook(() => useErp(), { wrapper });

    let regResult: any;
    await act(async () => {
      regResult = await result.current.registerUser({
        fullName: 'Mangi John Duplicate',
        businessName: 'Another Store',
        phone: '+255 754 000 111',
        email: 'mangi@duka.co.tz', // same email!
        password: 'newpassword123',
        country: 'Tanzania'
      });
    });

    // Must be rejected with informative error message, not create duplicate
    expect(regResult.success).toBe(false);
    expect(regResult.error).toMatch(/already (registered|exists)/i);
    expect(result.current.db.users.filter(u => u.email.toLowerCase() === 'mangi@duka.co.tz').length).toBe(1);
  });

  it('resets demo records without wiping out registered custom accounts', async () => {
    const customUser: User = {
      id: 'permanent-owner-id',
      businessId: 'biz-permanent',
      email: 'custom.owner@mystore.co.tz',
      name: 'Permanent Owner',
      role: 'Super Administrator',
      active: true,
      createdAt: '2025-01-01T00:00:00.000Z'
    };

    localStorage.setItem(PRIMARY_DB_KEY, JSON.stringify({ users: [customUser] }));

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <ErpProvider>{children}</ErpProvider>
    );

    const { result } = renderHook(() => useErp(), { wrapper });

    await act(async () => {
      await result.current.resetDatabase();
    });

    // Custom registered account MUST still exist in db.users after reset!
    const userAfterReset = result.current.db.users.find(u => u.id === 'permanent-owner-id');
    expect(userAfterReset).toBeDefined();
    expect(userAfterReset?.email).toBe('custom.owner@mystore.co.tz');
  });

  it('clears session on logout while keeping database user intact for future login', async () => {
    const staffUser: User = {
      id: 'staff-login-test',
      businessId: 'biz-default',
      email: 'cashier.test@milepos.co.tz',
      name: 'Test Cashier',
      password: 'password123',
      role: 'Cashier / Sales Staff',
      active: true,
      createdAt: '2025-01-01T00:00:00.000Z'
    };

    localStorage.setItem(PRIMARY_DB_KEY, JSON.stringify({ users: [staffUser] }));
    localStorage.setItem('milemarket_user_session', JSON.stringify(staffUser));
    localStorage.setItem('mile_pos_current_user_id', staffUser.id);

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <ErpProvider>{children}</ErpProvider>
    );

    const { result } = renderHook(() => useErp(), { wrapper });
    expect(result.current.currentUser).not.toBeNull();

    act(() => {
      result.current.logout();
    });

    // currentUser is null
    expect(result.current.currentUser).toBeNull();
    // Session keys removed
    expect(localStorage.getItem('milemarket_user_session')).toBeNull();
    expect(localStorage.getItem('mile_pos_current_user_id')).toBeNull();

    // User record is STILL in the database!
    expect(result.current.db.users.some(u => u.id === 'staff-login-test')).toBe(true);
  });

  it('detects a persisted Supabase session on startup and re-fetches full user profile from database based on user_id', async () => {
    const mockAuthUser = {
      id: 'supabase-uid-999',
      email: 'amina.owner@milepos.co.tz',
      user_metadata: { name: 'Amina Mohamed', role: 'Super Administrator' }
    };

    const mockStaffProfile = {
      id: 'staff-profile-999',
      user_id: 'supabase-uid-999',
      business_id: 'biz-amina-enterprise',
      name: 'Amina Mohamed',
      email: 'amina.owner@milepos.co.tz',
      role: 'Super Administrator',
      phone: '+255 754 111 222',
      permissions: ['dashboard', 'sales', 'products', 'inventory', 'reports'],
      active: true,
      created_at: '2025-01-01T00:00:00Z'
    };

    const mockSupabase = {
      auth: {
        getSession: vi.fn().mockResolvedValue({
          data: { session: { user: mockAuthUser } },
          error: null
        }),
        onAuthStateChange: vi.fn().mockReturnValue({
          data: { subscription: { unsubscribe: vi.fn() } }
        })
      },
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({ data: mockStaffProfile, error: null })
          }),
          ilike: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({ data: mockStaffProfile, error: null })
          })
        })
      })
    };

    vi.spyOn(supabaseLib, 'isSupabaseConfigured').mockReturnValue(true);
    vi.spyOn(supabaseLib, 'getSupabaseClient').mockReturnValue(mockSupabase as any);

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <ErpProvider>{children}</ErpProvider>
    );

    const { result } = renderHook(() => useErp(), { wrapper });

    // Wait for the async startup effect to re-fetch and restore the profile
    await vi.waitFor(() => {
      expect(result.current.currentUser).not.toBeNull();
    });

    expect(result.current.currentUser?.id).toBe('staff-profile-999');
    expect(result.current.currentUser?.supabaseUid).toBe('supabase-uid-999');
    expect(result.current.currentUser?.name).toBe('Amina Mohamed');
    expect(result.current.currentUser?.role).toBe('Super Administrator');
    expect(result.current.currentUser?.businessId).toBe('biz-amina-enterprise');
    expect(localStorage.getItem('mile_pos_current_user_id')).toBe('staff-profile-999');
  });

  it('guarantees cross-device account retrieval so logging in on Device B loads the existing account and records without duplication', async () => {
    // 1. Setup server mock state simulating Device A having registered and created records
    const registeredOwner: User = {
      id: 'owner-device-a-123',
      businessId: 'biz-device-a',
      email: 'owner@karibu-mart.co.tz',
      name: 'Juma Mwambao',
      role: 'Super Administrator',
      branchId: 'br-hq-karibu',
      phone: '+255 754 888 999',
      active: true,
      permissions: ['dashboard', 'sales', 'products', 'inventory', 'reports'],
      createdAt: '2025-01-10T08:00:00.000Z'
    };

    const registeredBranch: Branch = {
      id: 'br-hq-karibu',
      businessId: 'biz-device-a',
      name: 'Karibu Mart HQ',
      code: 'BR-HQ-01',
      city: 'Dar es Salaam',
      address: 'Kariakoo Msimbazi',
      phone: '+255 754 888 999',
      isHeadquarters: true,
      status: 'Active'
    };

    const serverDatabase = {
      users: [registeredOwner],
      branches: [registeredBranch],
      products: [
        {
          id: 'prod-karibu-01',
          businessId: 'biz-device-a',
          branchId: 'br-hq-karibu',
          name: 'Premium Basmati Rice 5kg',
          code: 'PRD-0001',
          sku: 'SKU-RICE-01',
          barcode: '7654321',
          sellingPrice: 18000,
          purchasePrice: 14000,
          quantity: 50,
          minStock: 10,
          status: 'Active'
        }
      ],
      orders: [],
      inventoryTransactions: [],
      customers: [],
      suppliers: [],
      categories: [],
      payments: [],
      expenses: [],
      notifications: [],
      auditLogs: [],
      settings: {
        businessId: 'biz-device-a',
        businessName: 'Karibu Mart Ltd',
        businessEmail: 'owner@karibu-mart.co.tz',
        businessPhone: '+255 754 888 999',
        businessAddress: 'Kariakoo Msimbazi',
        city: 'Dar es Salaam',
        country: 'Tanzania'
      },
      businessSettingsMap: {
        'biz-device-a': {
          businessId: 'biz-device-a',
          businessName: 'Karibu Mart Ltd',
          businessEmail: 'owner@karibu-mart.co.tz',
          businessPhone: '+255 754 888 999',
          businessAddress: 'Kariakoo Msimbazi',
          city: 'Dar es Salaam',
          country: 'Tanzania'
        }
      }
    };

    // 2. Simulate Device B: Fresh client with empty localStorage (no prior session)
    localStorage.clear();

    const mockSupabase = {
      auth: {
        signInWithPassword: vi.fn().mockResolvedValue({
          data: { user: null },
          error: { message: 'Not found in Supabase' }
        }),
        getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
        onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } })
      }
    };
    vi.spyOn(supabaseLib, 'getSupabaseClient').mockReturnValue(mockSupabase as any);

    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockImplementation(async (input: any) => {
      const urlStr = typeof input === 'string' ? input : (input?.url || '');
      if (urlStr.includes('supabase.co')) {
        return {
          ok: false,
          status: 400,
          statusText: 'Bad Request',
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({ error: 'invalid_grant', message: 'Invalid login credentials' }),
          text: async () => JSON.stringify({ error: 'invalid_grant', message: 'Invalid login credentials' })
        };
      }
      if (urlStr.includes('/api/auth/login')) {
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({
            status: 200,
            success: true,
            user: registeredOwner,
            businessSettings: serverDatabase.settings,
            branches: serverDatabase.branches,
            token: 'test-tok-123'
          }),
          text: async () => JSON.stringify({
            status: 200,
            success: true,
            user: registeredOwner,
            businessSettings: serverDatabase.settings,
            branches: serverDatabase.branches,
            token: 'test-tok-123'
          })
        };
      }
      if (urlStr.includes('/api/db/state')) {
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({ success: true, db: serverDatabase }),
          text: async () => JSON.stringify({ success: true, db: serverDatabase })
        };
      }
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ success: true }),
        text: async () => JSON.stringify({ success: true })
      };
    });

    const dbPersistenceClient = await import('../services/dbPersistenceClient');
    vi.spyOn(dbPersistenceClient, 'fetchServerDatabaseState').mockResolvedValue(serverDatabase as any);

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <ErpProvider>{children}</ErpProvider>
    );

    const { result, unmount } = renderHook(() => useErp(), { wrapper });

    // Initial state on Device B: No logged in user yet
    expect(result.current.currentUser).toBeNull();

    // 3. User logs in on Device B using their existing credentials
    let loginSuccess = false;
    await act(async () => {
      loginSuccess = await result.current.login('owner@karibu-mart.co.tz', 'securePassword123');
    });

    expect(loginSuccess).toBe(true);

    // 4. Assert Device B loads the exact original identity, not a newly generated or duplicate account
    expect(result.current.currentUser).not.toBeNull();
    expect(result.current.currentUser?.id).toBe('owner-device-a-123');
    expect(result.current.currentUser?.email).toBe('owner@karibu-mart.co.tz');
    expect(result.current.currentUser?.name).toBe('Juma Mwambao');
    expect(result.current.currentUser?.businessId).toBe('biz-device-a');

    // 5. Assert the existing branch and products created on Device A are loaded into scopedDb on Device B
    expect(result.current.db.branches.some(b => b.id === 'br-hq-karibu')).toBe(true);
    expect(result.current.db.products.some(p => p.id === 'prod-karibu-01')).toBe(true);
    expect(result.current.db.settings.businessName).toBe('Karibu Mart Ltd');

    // 6. Assert user session is securely persisted on Device B
    expect(localStorage.getItem('mile_pos_current_user_id')).toBe('owner-device-a-123');

    unmount();
    globalThis.fetch = originalFetch;
  }, 15000);
});
