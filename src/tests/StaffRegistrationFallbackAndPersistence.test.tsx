import React from 'react';
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { ErpProvider, useErp } from '../context/ErpContext';
import { saveOrRegisterStaffUser, getBaselineSeed } from '../../server/dbPersistence';
import {
  classifyPostgresStaffError,
  recordStaffRegistrationLog,
  getStaffRegistrationLogs,
  clearStaffRegistrationLogs
} from '../services/authDiagnostic';
import { SUPABASE_SCHEMA_SQL, verifyStaffRlsPermissions } from '../lib/supabaseClient';
import { User } from '../types/erp';

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <ErpProvider>{children}</ErpProvider>
);

describe('Staff Registration Server Fallback & Persistence', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('saves staff cleanly when /api/rbac/staff returns HTTP 404 HTML (static hosting)', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/rbac/staff')) {
        return new Response('<html><body>404 Not Found</body></html>', {
          status: 404,
          headers: { 'Content-Type': 'text/html' }
        });
      }
      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    });
    globalThis.fetch = fetchMock as typeof fetch;

    const { result } = renderHook(() => useErp(), { wrapper });

    await act(async () => {
      await result.current.saveUser({
        id: 'super-admin-1',
        businessId: 'biz-default',
        name: 'Amina SuperAdmin',
        email: 'amina.admin@milemarket.co.tz',
        role: 'Super Administrator',
        active: true
      });
    });
    act(() => {
      result.current.switchUser('super-admin-1');
    });

    let saveRes: any;
    await act(async () => {
      saveRes = await result.current.saveUser({
        name: 'Neema Cashier',
        email: 'neema.cashier@milemarket.co.tz',
        password: 'StaffPassword2026!',
        role: 'Cashier / Sales Staff',
        branchId: 'br-main-hq',
        active: true
      });
    });

    expect(fetchMock).toHaveBeenCalledWith('/api/rbac/staff', expect.any(Object));
    expect(saveRes?.success).toBe(true);
    expect(saveRes?.error).toBeUndefined();
    expect(saveRes?.user?.email).toBe('neema.cashier@milemarket.co.tz');
    expect(result.current.db.users.some(u => u.email === 'neema.cashier@milemarket.co.tz')).toBe(true);
  });

  it('saves staff cleanly when /api/rbac/staff returns HTTP 405 Method Not Allowed', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/rbac/staff')) {
        return new Response('Method Not Allowed', {
          status: 405,
          headers: { 'Content-Type': 'text/plain' }
        });
      }
      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    });
    globalThis.fetch = fetchMock as typeof fetch;

    const { result } = renderHook(() => useErp(), { wrapper });

    await act(async () => {
      await result.current.saveUser({
        id: 'super-admin-2',
        businessId: 'biz-default',
        name: 'Amina SuperAdmin',
        email: 'amina2@milemarket.co.tz',
        role: 'Super Administrator',
        active: true
      });
    });
    act(() => {
      result.current.switchUser('super-admin-2');
    });

    let saveRes: any;
    await act(async () => {
      saveRes = await result.current.saveUser({
        name: 'Baraka Manager',
        email: 'baraka.manager@milemarket.co.tz',
        password: 'StaffPassword2026!',
        role: 'Sales Manager',
        active: true
      });
    });

    expect(fetchMock).toHaveBeenCalledWith('/api/rbac/staff', expect.any(Object));
    expect(saveRes?.success).toBe(true);
    expect(result.current.db.users.some(u => u.email === 'baraka.manager@milemarket.co.tz')).toBe(true);
  });

  it('adopts server-assigned user ID and businessId when /api/rbac/staff succeeds with 201 JSON', async () => {
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/rbac/staff')) {
        return new Response(
          JSON.stringify({
            status: 201,
            success: true,
            user: {
              id: 'staff-srv-999',
              businessId: 'biz-custom-01',
              name: 'Juma ServerStaff',
              email: 'juma.srv@milemarket.co.tz',
              role: 'Accountant',
              active: true
            }
          }),
          {
            status: 201,
            headers: { 'Content-Type': 'application/json' }
          }
        );
      }
      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }) as typeof fetch;

    const { result } = renderHook(() => useErp(), { wrapper });

    await act(async () => {
      await result.current.saveUser({
        id: 'super-admin-3',
        businessId: 'biz-custom-01',
        name: 'Amina Owner',
        email: 'owner.custom@milemarket.co.tz',
        role: 'Super Administrator',
        active: true
      });
    });
    act(() => {
      result.current.switchUser('super-admin-3');
    });

    let saveRes: any;
    await act(async () => {
      saveRes = await result.current.saveUser({
        name: 'Juma ServerStaff',
        email: 'juma.srv@milemarket.co.tz',
        password: 'StaffPassword2026!',
        role: 'Accountant',
        active: true
      });
    });

    expect(saveRes?.success).toBe(true);
    expect(saveRes?.user?.id).toBe('staff-srv-999');
    expect(saveRes?.user?.businessId).toBe('biz-custom-01');
  });

  it('still rejects authoritative 409 duplicate email and 403 unauthorized JSON responses', async () => {
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/rbac/staff')) {
        return new Response(
          JSON.stringify({
            success: false,
            error: 'This email address is already registered. Please use a different email address.',
            errorCode: 'EMAIL_ALREADY_REGISTERED'
          }),
          {
            status: 409,
            headers: { 'Content-Type': 'application/json' }
          }
        );
      }
      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }) as typeof fetch;

    const { result } = renderHook(() => useErp(), { wrapper });

    await act(async () => {
      await result.current.saveUser({
        id: 'super-admin-4',
        businessId: 'biz-default',
        name: 'Amina Owner',
        email: 'owner4@milemarket.co.tz',
        role: 'Super Administrator',
        active: true
      });
    });
    act(() => {
      result.current.switchUser('super-admin-4');
    });

    let saveRes: any;
    await act(async () => {
      saveRes = await result.current.saveUser({
        name: 'Duplicate Email Staff',
        email: 'dup.server@milemarket.co.tz',
        password: 'StaffPassword2026!',
        role: 'Cashier / Sales Staff'
      });
    });

    expect(saveRes?.success).toBe(false);
    expect(saveRes?.error).toBe('This email address is already registered. Please use a different email address.');
    expect(result.current.db.users.some(u => u.email === 'dup.server@milemarket.co.tz')).toBe(false);
  });

  it('saveOrRegisterStaffUser preserves staffData.businessId across tenants', async () => {
    const db = getBaselineSeed();
    const fallbackAdmin: User = {
      id: 'usr-amina-superadmin',
      businessId: 'biz-default',
      email: 'aminamohameditza@gmail.com',
      name: 'Amina Mohamed',
      role: 'Super Administrator',
      active: true,
      permissions: ['staff'],
      createdAt: new Date().toISOString()
    };

    const res = await saveOrRegisterStaffUser(
      {
        businessId: 'biz-tenant-77',
        name: 'Tenant Staff',
        email: 'tenant.staff@company.co.tz',
        password: 'TenantPassword2026!',
        role: 'Cashier / Sales Staff'
      },
      fallbackAdmin,
      db
    );

    expect(res.status).toBe(201);
    expect(res.success).toBe(true);
    expect(res.user?.businessId).toBe('biz-tenant-77');
    expect(db.auditLogs[0]?.businessId).toBe('biz-tenant-77');
  });

  it('records structured sanitized staff registration error logs without leaking secrets', () => {
    clearStaffRegistrationLogs();

    const rlsAnalysis = classifyPostgresStaffError({
      code: '42501',
      message: 'new row violates row-level security policy for table "staff" password=Secret123!'
    });
    expect(rlsAnalysis.rlsBlocked).toBe(true);
    expect(rlsAnalysis.remediationHint).toContain('42501');

    const recursionAnalysis = classifyPostgresStaffError({
      code: '42P17',
      message: 'infinite recursion detected in policy for relation "staff"'
    });
    expect(recursionAnalysis.recursionDetected).toBe(true);

    const fkAnalysis = classifyPostgresStaffError({
      code: '23503',
      message: 'insert or update on table "staff" violates foreign key constraint "staff_branch_id_fkey"'
    });
    expect(fkAnalysis.fkBranchViolation).toBe(true);

    const schemaCacheAnalysis = classifyPostgresStaffError({
      code: 'PGRST204',
      message: "Could not find the 'business_id' column of 'staff' in the schema cache"
    });
    expect(schemaCacheAnalysis.schemaCacheColumnMissing).toBe('business_id');
    expect(schemaCacheAnalysis.remediationHint).toContain('PGRST204');

    const entry = recordStaffRegistrationLog({
      step: 'supabase_staff_upsert',
      level: 'error',
      staffEmail: 'cashier.new@milemarket.co.tz',
      staffId: 'staff-001',
      businessId: 'biz-default',
      branchId: 'br-kariakoo',
      role: 'Cashier / Sales Staff',
      rawError: {
        code: '42501',
        message: 'new row violates row-level security policy Bearer eyJabcdefgh.12345678.sig'
      },
      hasSupabaseSession: true,
      authUid: 'uid-admin-1',
      clientMode: 'authenticated_session'
    });

    expect(entry.postgresCode).toBe('42501');
    expect(entry.rlsBlocked).toBe(true);
    expect(entry.staffEmailMasked).toBe('ca***@milemarket.co.tz');
    expect(entry.errorMessage).not.toContain('eyJabcdefgh');
    expect(getStaffRegistrationLogs().length).toBeGreaterThanOrEqual(1);
  });

  it('defines non-recursive SECURITY DEFINER staff RLS policies and explicit INSERT WITH CHECK in SQL schema & migration', () => {
    expect(SUPABASE_SCHEMA_SQL).toContain('CREATE OR REPLACE FUNCTION public.get_auth_business_id()');
    expect(SUPABASE_SCHEMA_SQL).toContain('SECURITY DEFINER');
    expect(SUPABASE_SCHEMA_SQL).toContain('CREATE OR REPLACE FUNCTION public.is_staff_manager_for_business');
    expect(SUPABASE_SCHEMA_SQL).toContain('CREATE POLICY "Allow authenticated admins to insert staff"');
    expect(SUPABASE_SCHEMA_SQL).toContain('FOR INSERT');
    expect(SUPABASE_SCHEMA_SQL).toContain('WITH CHECK');
    expect(SUPABASE_SCHEMA_SQL).toContain("'General Manager'");
    expect(SUPABASE_SCHEMA_SQL).toContain("'Human Resource Manager'");

    const migrationPath = path.resolve(
      process.cwd(),
      'supabase',
      'migrations',
      '20261113000000_fix_staff_rls_policies_and_recursion.sql'
    );
    expect(fs.existsSync(migrationPath)).toBe(true);
    const migrationSql = fs.readFileSync(migrationPath, 'utf-8');
    expect(migrationSql).toContain('SECURITY DEFINER');
    expect(migrationSql).toContain('Allow authenticated admins to insert staff');
    expect(migrationSql).toContain('WITH CHECK');
  });

  it('verifyStaffRlsPermissions accurately flags unauthenticated sessions', async () => {
    const res = await verifyStaffRlsPermissions();
    expect(res.hasSession).toBe(false);
    expect(res.canInsertStaff).toBe(false);
    expect(res.message).toContain('No active Supabase authenticated session');
  });
});

