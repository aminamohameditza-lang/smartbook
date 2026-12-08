import { createClient, SupabaseClient } from '@supabase/supabase-js';

// ==============================================================================
// SMARTBOOKTZ SUPABASE SERVICE & STAFF MANAGEMENT CRUD
// Project Name: smartbooktz
// Project ID:   bndubijhmwinommvcfjn
// Project URL:  https://bndubijhmwinommvcfjn.supabase.co
// ==============================================================================

export const SUPABASE_PROJECT_NAME = 'smartbooktz';
export const SUPABASE_PROJECT_ID = 'bndubijhmwinommvcfjn';
export const DEFAULT_SUPABASE_URL = 'https://bndubijhmwinommvcfjn.supabase.co';
export const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_739RtSgjZzZO9AkTrIDCCg_0LuRdor5';

/**
 * Normalizes Supabase project URL by removing trailing slashes and
 * stripping any trailing `/rest/v1` or `/rest/v1/` suffixes if entered.
 */
export function normalizeSupabaseUrl(rawUrl?: string): string {
  if (!rawUrl) return '';
  let cleaned = rawUrl.trim().replace(/\/+$/, '');
  if (cleaned.endsWith('/rest/v1')) {
    cleaned = cleaned.substring(0, cleaned.length - '/rest/v1'.length);
  }
  return cleaned.replace(/\/+$/, '');
}

/**
 * Resolves active Supabase URL from environment variables or smartbooktz default
 */
export function resolveSupabaseUrl(): string {
  const envUrl = (
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_URL) ||
    (typeof process !== 'undefined' ? process.env?.VITE_SUPABASE_URL || process.env?.SUPABASE_URL : '') ||
    ''
  ).trim();

  if (envUrl && !envUrl.includes('your-project-id')) {
    return normalizeSupabaseUrl(envUrl);
  }
  return DEFAULT_SUPABASE_URL;
}

/**
 * Resolves active Supabase Anon Key from environment variables or smartbooktz default
 */
export function resolveSupabaseAnonKey(): string {
  const envKey = (
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_ANON_KEY) ||
    (typeof process !== 'undefined' ? process.env?.VITE_SUPABASE_ANON_KEY || process.env?.SUPABASE_ANON_KEY : '') ||
    ''
  ).trim();

  if (envKey && !envKey.includes('your-supabase-anon-key')) {
    return envKey;
  }
  return DEFAULT_SUPABASE_ANON_KEY;
}

export const supabaseUrl = resolveSupabaseUrl();
export const supabaseAnonKey = resolveSupabaseAnonKey();

/**
 * Initialized Supabase Client using smartbooktz environment configuration
 */
export const supabase: SupabaseClient = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  }
});

// ==============================================================================
// TYPES & INTERFACES FOR STAFF MANAGEMENT
// ==============================================================================

export interface StaffMember {
  id: string;
  user_id?: string | null;
  business_id: string;
  name: string;
  full_name?: string | null;
  email: string;
  username?: string | null;
  phone?: string | null;
  role: string;
  branch_id?: string | null;
  department?: string | null;
  job_title?: string | null;
  status: 'Active' | 'Inactive';
  permissions?: string[] | any;
  action_permissions?: Record<string, any>;
  must_change_password?: boolean;
  email_verified?: boolean;
  active: boolean;
  avatar_url?: string | null;
  salary?: number;
  created_by?: string | null;
  last_login_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface CreateStaffInput {
  id?: string;
  user_id?: string | null;
  business_id?: string;
  name: string;
  full_name?: string | null;
  email: string;
  username?: string | null;
  phone?: string | null;
  role: string;
  branch_id?: string | null;
  department?: string | null;
  job_title?: string | null;
  status?: 'Active' | 'Inactive';
  active?: boolean;
  permissions?: string[] | any;
  action_permissions?: Record<string, any>;
  must_change_password?: boolean;
  email_verified?: boolean;
  avatar_url?: string | null;
  salary?: number;
  created_by?: string | null;
}

export interface UpdateStaffInput {
  name?: string;
  full_name?: string | null;
  email?: string;
  username?: string | null;
  phone?: string | null;
  role?: string;
  branch_id?: string | null;
  department?: string | null;
  job_title?: string | null;
  status?: 'Active' | 'Inactive';
  active?: boolean;
  permissions?: string[] | any;
  action_permissions?: Record<string, any>;
  must_change_password?: boolean;
  email_verified?: boolean;
  avatar_url?: string | null;
  salary?: number;
  user_id?: string | null;
  business_id?: string;
}

export interface StaffFilterOptions {
  businessId?: string;
  branchId?: string;
  activeOnly?: boolean;
  searchQuery?: string;
  role?: string;
  limit?: number;
  offset?: number;
}

// ==============================================================================
// BASIC CRUD HELPER FUNCTIONS FOR STAFF MANAGEMENT
// ==============================================================================

/**
 * 1. CREATE: Add a new staff member to Supabase public.staff
 */
export async function createStaffMember(
  input: CreateStaffInput
): Promise<{ data: StaffMember | null; error: Error | null }> {
  try {
    const id = input.id || `staff-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const now = new Date().toISOString();

    const record: Partial<StaffMember> = {
      id,
      user_id: input.user_id || null,
      business_id: input.business_id || 'biz-default',
      name: input.name.trim(),
      full_name: input.full_name || input.name.trim(),
      email: input.email.trim().toLowerCase(),
      username: input.username || input.email.split('@')[0],
      phone: input.phone || null,
      role: input.role || 'Cashier / Sales Staff',
      branch_id: input.branch_id || null,
      department: input.department || 'Sales & Commercial Operations',
      job_title: input.job_title || input.role || 'Staff',
      status: input.status || 'Active',
      active: input.active !== undefined ? input.active : true,
      permissions: input.permissions || [],
      action_permissions: input.action_permissions || {},
      must_change_password: Boolean(input.must_change_password),
      email_verified: input.email_verified !== undefined ? input.email_verified : true,
      avatar_url: input.avatar_url || null,
      salary: Number(input.salary || 0),
      created_by: input.created_by || null,
      created_at: now,
      updated_at: now
    };

    const { data, error } = await supabase
      .from('staff')
      .insert(record)
      .select('*')
      .single();

    if (error) {
      console.error('[Supabase:createStaffMember] Insert error:', error.message);
      return { data: null, error: new Error(error.message) };
    }

    return { data: data as StaffMember, error: null };
  } catch (err: any) {
    console.error('[Supabase:createStaffMember] Unexpected error:', err);
    return { data: null, error: err instanceof Error ? err : new Error(String(err)) };
  }
}

/**
 * 2. READ: Fetch all staff members with optional filters (business, branch, active status, search)
 */
export async function getStaffMembers(
  options: StaffFilterOptions = {}
): Promise<{ data: StaffMember[]; error: Error | null }> {
  try {
    let query = supabase.from('staff').select('*');

    if (options.businessId) {
      query = query.eq('business_id', options.businessId);
    }
    if (options.branchId) {
      query = query.eq('branch_id', options.branchId);
    }
    if (options.activeOnly) {
      query = query.eq('active', true);
    }
    if (options.role) {
      query = query.eq('role', options.role);
    }
    if (options.searchQuery && options.searchQuery.trim()) {
      const q = options.searchQuery.trim();
      query = query.or(`name.ilike.%${q}%,email.ilike.%${q}%,phone.ilike.%${q}%`);
    }

    query = query.order('name', { ascending: true });

    if (options.limit) {
      query = query.limit(options.limit);
    }
    if (options.offset) {
      query = query.range(options.offset, options.offset + (options.limit || 50) - 1);
    }

    const { data, error } = await query;

    if (error) {
      console.error('[Supabase:getStaffMembers] Query error:', error.message);
      return { data: [], error: new Error(error.message) };
    }

    return { data: (data || []) as StaffMember[], error: null };
  } catch (err: any) {
    console.error('[Supabase:getStaffMembers] Unexpected error:', err);
    return { data: [], error: err instanceof Error ? err : new Error(String(err)) };
  }
}

/**
 * 3. READ: Fetch a single staff member by ID
 */
export async function getStaffMemberById(
  id: string
): Promise<{ data: StaffMember | null; error: Error | null }> {
  try {
    if (!id) return { data: null, error: new Error('Staff ID is required') };

    const { data, error } = await supabase
      .from('staff')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error) {
      console.error('[Supabase:getStaffMemberById] Query error:', error.message);
      return { data: null, error: new Error(error.message) };
    }

    return { data: data as StaffMember | null, error: null };
  } catch (err: any) {
    console.error('[Supabase:getStaffMemberById] Unexpected error:', err);
    return { data: null, error: err instanceof Error ? err : new Error(String(err)) };
  }
}

/**
 * 4. READ: Fetch a single staff member by Email address
 */
export async function getStaffMemberByEmail(
  email: string
): Promise<{ data: StaffMember | null; error: Error | null }> {
  try {
    if (!email) return { data: null, error: new Error('Email is required') };

    const normalizedEmail = email.trim().toLowerCase();
    const { data, error } = await supabase
      .from('staff')
      .select('*')
      .ilike('email', normalizedEmail)
      .maybeSingle();

    if (error) {
      console.error('[Supabase:getStaffMemberByEmail] Query error:', error.message);
      return { data: null, error: new Error(error.message) };
    }

    return { data: data as StaffMember | null, error: null };
  } catch (err: any) {
    console.error('[Supabase:getStaffMemberByEmail] Unexpected error:', err);
    return { data: null, error: err instanceof Error ? err : new Error(String(err)) };
  }
}

/**
 * 5. READ: Fetch a staff member linked to a Supabase Auth User ID (UUID)
 */
export async function getStaffMemberByUserId(
  userId: string
): Promise<{ data: StaffMember | null; error: Error | null }> {
  try {
    if (!userId) return { data: null, error: new Error('User ID is required') };

    const { data, error } = await supabase
      .from('staff')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      console.error('[Supabase:getStaffMemberByUserId] Query error:', error.message);
      return { data: null, error: new Error(error.message) };
    }

    return { data: data as StaffMember | null, error: null };
  } catch (err: any) {
    console.error('[Supabase:getStaffMemberByUserId] Unexpected error:', err);
    return { data: null, error: err instanceof Error ? err : new Error(String(err)) };
  }
}

/**
 * 6. UPDATE: Modify an existing staff member's attributes
 */
export async function updateStaffMember(
  id: string,
  updates: UpdateStaffInput
): Promise<{ data: StaffMember | null; error: Error | null }> {
  try {
    if (!id) return { data: null, error: new Error('Staff ID is required for update') };

    const payload: Record<string, any> = {
      ...updates,
      updated_at: new Date().toISOString()
    };

    if (updates.email) {
      payload.email = updates.email.trim().toLowerCase();
    }
    if (updates.name) {
      payload.name = updates.name.trim();
    }

    const { data, error } = await supabase
      .from('staff')
      .update(payload)
      .eq('id', id)
      .select('*')
      .single();

    if (error) {
      console.error('[Supabase:updateStaffMember] Update error:', error.message);
      return { data: null, error: new Error(error.message) };
    }

    return { data: data as StaffMember, error: null };
  } catch (err: any) {
    console.error('[Supabase:updateStaffMember] Unexpected error:', err);
    return { data: null, error: err instanceof Error ? err : new Error(String(err)) };
  }
}

/**
 * 7. UPDATE STATUS: Activate or deactivate a staff member
 */
export async function setStaffStatus(
  id: string,
  active: boolean,
  status: 'Active' | 'Inactive' = active ? 'Active' : 'Inactive'
): Promise<{ data: StaffMember | null; error: Error | null }> {
  return updateStaffMember(id, { active, status });
}

/**
 * 8. DELETE: Delete a staff member by ID (hard delete)
 */
export async function deleteStaffMember(
  id: string
): Promise<{ success: boolean; error: Error | null }> {
  try {
    if (!id) return { success: false, error: new Error('Staff ID is required') };

    const { error } = await supabase
      .from('staff')
      .delete()
      .eq('id', id);

    if (error) {
      console.error('[Supabase:deleteStaffMember] Delete error:', error.message);
      return { success: false, error: new Error(error.message) };
    }

    return { success: true, error: null };
  } catch (err: any) {
    console.error('[Supabase:deleteStaffMember] Unexpected error:', err);
    return { success: false, error: err instanceof Error ? err : new Error(String(err)) };
  }
}

/**
 * 9. HEALTH CHECK: Verify connection to the smartbooktz Supabase project
 */
export async function testStaffConnection(): Promise<{
  connected: boolean;
  projectUrl: string;
  projectId: string;
  message: string;
}> {
  try {
    const { count, error } = await supabase
      .from('staff')
      .select('id', { count: 'exact', head: true });

    if (error) {
      return {
        connected: false,
        projectUrl: supabaseUrl,
        projectId: SUPABASE_PROJECT_ID,
        message: `Supabase error: ${error.message}`
      };
    }

    return {
      connected: true,
      projectUrl: supabaseUrl,
      projectId: SUPABASE_PROJECT_ID,
      message: `Successfully connected to smartbooktz Supabase project! (Total staff: ${count ?? 0})`
    };
  } catch (err: any) {
    return {
      connected: false,
      projectUrl: supabaseUrl,
      projectId: SUPABASE_PROJECT_ID,
      message: `Connection exception: ${err?.message || String(err)}`
    };
  }
}

export default supabase;
