import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  supabase,
  normalizeSupabaseUrl,
  SUPABASE_PROJECT_NAME,
  SUPABASE_PROJECT_ID,
  DEFAULT_SUPABASE_URL,
  DEFAULT_SUPABASE_ANON_KEY,
  createStaffMember,
  getStaffMembers,
  getStaffMemberById,
  getStaffMemberByEmail,
  getStaffMemberByUserId,
  updateStaffMember,
  setStaffStatus,
  deleteStaffMember,
  testStaffConnection
} from '../lib/supabase';

describe('src/lib/supabase.ts - Smartbooktz Configuration & Staff CRUD Operations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('1. Properly configures smartbooktz constants and normalizes project URL', () => {
    expect(SUPABASE_PROJECT_NAME).toBe('smartbooktz');
    expect(SUPABASE_PROJECT_ID).toBe('bndubijhmwinommvcfjn');
    expect(DEFAULT_SUPABASE_URL).toBe('https://bndubijhmwinommvcfjn.supabase.co');
    expect(DEFAULT_SUPABASE_ANON_KEY).toBe('sb_publishable_739RtSgjZzZO9AkTrIDCCg_0LuRdor5');

    // Test URL normalizer with various inputs (including user-provided /rest/v1/)
    expect(normalizeSupabaseUrl('https://bndubijhmwinommvcfjn.supabase.co/rest/v1/'))
      .toBe('https://bndubijhmwinommvcfjn.supabase.co');
    expect(normalizeSupabaseUrl('https://bndubijhmwinommvcfjn.supabase.co/rest/v1'))
      .toBe('https://bndubijhmwinommvcfjn.supabase.co');
    expect(normalizeSupabaseUrl('https://bndubijhmwinommvcfjn.supabase.co/'))
      .toBe('https://bndubijhmwinommvcfjn.supabase.co');
    expect(normalizeSupabaseUrl('  https://bndubijhmwinommvcfjn.supabase.co  '))
      .toBe('https://bndubijhmwinommvcfjn.supabase.co');
    expect(normalizeSupabaseUrl('')).toBe('');

    // Ensure the supabase client instance is initialized
    expect(supabase).toBeDefined();
    expect(typeof supabase.from).toBe('function');
    expect(typeof supabase.auth).toBe('object');
  });

  it('2. createStaffMember inserts a staff record with correct defaults', async () => {
    const mockStaff = {
      id: 'staff-123',
      name: 'John Doe',
      full_name: 'John Doe',
      email: 'john@smartbook.tz',
      role: 'Cashier / Sales Staff',
      business_id: 'biz-default',
      status: 'Active',
      active: true,
      created_at: new Date().toISOString()
    };

    const singleMock = vi.fn().mockResolvedValue({ data: mockStaff, error: null });
    const selectMock = vi.fn().mockReturnValue({ single: singleMock });
    const insertMock = vi.fn().mockReturnValue({ select: selectMock });
    const fromSpy = vi.spyOn(supabase, 'from').mockReturnValue({ insert: insertMock } as any);

    const result = await createStaffMember({
      name: 'John Doe',
      email: 'john@smartbook.tz',
      role: 'Cashier / Sales Staff'
    });

    expect(fromSpy).toHaveBeenCalledWith('staff');
    expect(insertMock).toHaveBeenCalled();
    const insertedPayload = insertMock.mock.calls[0][0];
    expect(insertedPayload.name).toBe('John Doe');
    expect(insertedPayload.email).toBe('john@smartbook.tz');
    expect(insertedPayload.business_id).toBe('biz-default');
    expect(insertedPayload.status).toBe('Active');
    expect(insertedPayload.active).toBe(true);

    expect(result.error).toBeNull();
    expect(result.data?.id).toBe('staff-123');
    expect(result.data?.email).toBe('john@smartbook.tz');
  });

  it('3. getStaffMembers queries staff records with filtering options', async () => {
    const mockList = [
      { id: '1', name: 'Alice', email: 'alice@test.tz', active: true },
      { id: '2', name: 'Bob', email: 'bob@test.tz', active: true }
    ];

    const rangeMock = vi.fn().mockResolvedValue({ data: mockList, error: null });
    const limitMock = vi.fn().mockReturnValue({ range: rangeMock });
    const orderMock = vi.fn().mockReturnValue({ limit: limitMock, range: rangeMock });
    const orMock = vi.fn().mockReturnValue({ order: orderMock });
    const eqMock = vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ or: orMock, order: orderMock }), or: orMock, order: orderMock });
    const selectMock = vi.fn().mockReturnValue({ eq: eqMock, or: orMock, order: orderMock });

    vi.spyOn(supabase, 'from').mockReturnValue({ select: selectMock } as any);

    const result = await getStaffMembers({
      businessId: 'biz-default',
      activeOnly: true,
      searchQuery: 'Alice'
    });

    expect(supabase.from).toHaveBeenCalledWith('staff');
    expect(selectMock).toHaveBeenCalledWith('*');
    expect(result.error).toBeNull();
  });

  it('4. getStaffMemberById and getStaffMemberByEmail retrieve individual staff records', async () => {
    const mockStaff = { id: 'staff-456', name: 'Fatma Ali', email: 'fatma@test.tz' };
    const maybeSingleMock = vi.fn().mockResolvedValue({ data: mockStaff, error: null });
    const eqMock = vi.fn().mockReturnValue({ maybeSingle: maybeSingleMock });
    const ilikeMock = vi.fn().mockReturnValue({ maybeSingle: maybeSingleMock });
    const selectMock = vi.fn().mockReturnValue({ eq: eqMock, ilike: ilikeMock });

    vi.spyOn(supabase, 'from').mockReturnValue({ select: selectMock } as any);

    const byId = await getStaffMemberById('staff-456');
    expect(byId.data?.id).toBe('staff-456');
    expect(byId.error).toBeNull();

    const byEmail = await getStaffMemberByEmail('fatma@test.tz');
    expect(byEmail.data?.email).toBe('fatma@test.tz');
    expect(byEmail.error).toBeNull();

    // Guard on empty parameter
    const emptyIdRes = await getStaffMemberById('');
    expect(emptyIdRes.data).toBeNull();
    expect(emptyIdRes.error?.message).toContain('required');
  });

  it('5. updateStaffMember and setStaffStatus update attributes', async () => {
    const updatedStaff = { id: 'staff-1', name: 'Updated Name', active: false, status: 'Inactive' };
    const singleMock = vi.fn().mockResolvedValue({ data: updatedStaff, error: null });
    const selectMock = vi.fn().mockReturnValue({ single: singleMock });
    const eqMock = vi.fn().mockReturnValue({ select: selectMock });
    const updateMock = vi.fn().mockReturnValue({ eq: eqMock });

    vi.spyOn(supabase, 'from').mockReturnValue({ update: updateMock } as any);

    const updateRes = await updateStaffMember('staff-1', { name: 'Updated Name' });
    expect(updateMock).toHaveBeenCalled();
    expect(updateRes.data?.name).toBe('Updated Name');
    expect(updateRes.error).toBeNull();

    const statusRes = await setStaffStatus('staff-1', false);
    expect(statusRes.data?.active).toBe(false);
    expect(statusRes.data?.status).toBe('Inactive');
  });

  it('6. deleteStaffMember deletes staff record', async () => {
    const eqMock = vi.fn().mockResolvedValue({ error: null });
    const deleteMock = vi.fn().mockReturnValue({ eq: eqMock });

    vi.spyOn(supabase, 'from').mockReturnValue({ delete: deleteMock } as any);

    const res = await deleteStaffMember('staff-999');
    expect(deleteMock).toHaveBeenCalled();
    expect(eqMock).toHaveBeenCalledWith('id', 'staff-999');
    expect(res.success).toBe(true);
    expect(res.error).toBeNull();
  });

  it('7. testStaffConnection performs health check on public.staff', async () => {
    const headMock = vi.fn().mockResolvedValue({ count: 5, error: null });
    const selectMock = vi.fn().mockReturnValue({ head: headMock });

    vi.spyOn(supabase, 'from').mockReturnValue({ select: vi.fn().mockResolvedValue({ count: 5, error: null }) } as any);

    const conn = await testStaffConnection();
    expect(conn.connected).toBe(true);
    expect(conn.projectId).toBe('bndubijhmwinommvcfjn');
    expect(conn.message).toContain('smartbooktz');
  });
});
