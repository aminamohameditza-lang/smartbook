import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { getServerSupabaseConfig } from './dbPersistence.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKUPS_DIR = path.resolve(__dirname, '..', 'data', 'backups');

export interface UnverifiedAccountAudit {
  id: string;
  email: string;
  emailConfirmed: boolean;
  emailConfirmedAt: string | null;
  createdAt: string;
  metadata?: Record<string, any>;
}

export interface AdminConfirmationResult {
  success: boolean;
  backupFile?: string;
  totalUsersChecked: number;
  unverifiedFound: number;
  confirmedCount: number;
  details: Array<{ id: string; email: string; status: 'confirmed' | 'already_confirmed' | 'failed'; error?: string }>;
  error?: string;
}

let cachedAdminClient: SupabaseClient | null = null;

/**
 * Retrieve server-side Supabase Admin client with service_role privileges.
 * NEVER exposed to frontend code or client bundles.
 */
export function getSupabaseAdminClient(): SupabaseClient | null {
  if (cachedAdminClient) return cachedAdminClient;

  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!serviceRoleKey) return null;

  const { url } = getServerSupabaseConfig();
  if (!url || !url.startsWith('https://')) return null;

  try {
    cachedAdminClient = createClient(url, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false
      }
    });
    return cachedAdminClient;
  } catch (err) {
    console.warn('[SupabaseAdmin] Failed to initialize admin client:', err);
    return null;
  }
}

/**
 * Check if the server has Supabase Admin API credentials configured.
 */
export function isSupabaseAdminConfigured(): boolean {
  return Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.SUPABASE_SERVICE_ROLE_KEY.trim().length > 10);
}

/**
 * Confirm a single user by ID or Email using Supabase Admin API.
 * Non-destructive: leaves passwords, roles, metadata, and IDs intact.
 */
export async function confirmUserByAdmin(userIdOrEmail: string): Promise<{ success: boolean; confirmed: boolean; error?: string }> {
  const adminClient = getSupabaseAdminClient();
  if (!adminClient) {
    return { success: false, confirmed: false, error: 'Supabase service_role key not configured on server' };
  }

  try {
    let targetUserId = userIdOrEmail;

    // If identifier is an email, find user ID
    if (userIdOrEmail.includes('@')) {
      const { data, error } = await adminClient.auth.admin.listUsers({ perPage: 1000 });
      if (error) throw error;
      const found = data.users.find(u => (u.email || '').toLowerCase() === userIdOrEmail.toLowerCase().trim());
      if (!found) {
        return { success: false, confirmed: false, error: `User with email ${userIdOrEmail} not found in Supabase Auth` };
      }
      targetUserId = found.id;
    }

    const { data: updated, error: updateErr } = await adminClient.auth.admin.updateUserById(targetUserId, {
      email_confirm: true
    });

    if (updateErr) throw updateErr;

    return {
      success: true,
      confirmed: true
    };
  } catch (err: any) {
    console.warn(`[SupabaseAdmin] Failed to confirm user ${userIdOrEmail}:`, err?.message || err);
    return { success: false, confirmed: false, error: err?.message || String(err) };
  }
}

/**
 * Inspect all authentication records, back up unverified accounts, and safely confirm legitimate accounts.
 * ZERO DATA LOSS GUARANTEE:
 * - Backs up unverified accounts to data/backups/auth_unverified_backup_<timestamp>.json before any mutation.
 * - Does not delete any accounts or records.
 * - Preserves all user IDs, emails, roles, metadata, and foreign keys.
 */
export async function backupAndConfirmUnverifiedAccounts(): Promise<AdminConfirmationResult> {
  const adminClient = getSupabaseAdminClient();
  if (!adminClient) {
    return {
      success: false,
      totalUsersChecked: 0,
      unverifiedFound: 0,
      confirmedCount: 0,
      details: [],
      error: 'Supabase service_role key not configured in server environment'
    };
  }

  try {
    if (!fs.existsSync(BACKUPS_DIR)) {
      fs.mkdirSync(BACKUPS_DIR, { recursive: true });
    }

    // 1. Fetch user records from Supabase Auth
    const { data, error: listErr } = await adminClient.auth.admin.listUsers({ perPage: 1000 });
    if (listErr) throw listErr;

    const allUsers = data?.users || [];
    const unverifiedUsers: UnverifiedAccountAudit[] = [];

    for (const u of allUsers) {
      const isConfirmed = Boolean(u.email_confirmed_at || (u as any).confirmed_at);
      if (!isConfirmed) {
        unverifiedUsers.push({
          id: u.id,
          email: u.email || '',
          emailConfirmed: false,
          emailConfirmedAt: null,
          createdAt: u.created_at,
          metadata: u.user_metadata
        });
      }
    }

    // 2. Safely back up unverified user data to disk before applying any changes
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupFileName = `auth_unverified_backup_${timestamp}.json`;
    const backupFilePath = path.join(BACKUPS_DIR, backupFileName);

    const backupPayload = {
      backupDate: new Date().toISOString(),
      reason: 'Safe pre-confirmation backup before disabling mandatory email verification',
      totalUsersScanned: allUsers.length,
      unverifiedCount: unverifiedUsers.length,
      unverifiedAccounts: unverifiedUsers
    };

    fs.writeFileSync(backupFilePath, JSON.stringify(backupPayload, null, 2), 'utf-8');
    console.info(`[SupabaseAdmin] Pre-confirmation backup created at ${backupFilePath}`);

    // 3. Confirm legitimate accounts safely via Supabase Admin API
    const details: AdminConfirmationResult['details'] = [];
    let confirmedCount = 0;

    for (const account of unverifiedUsers) {
      try {
        const { error: confErr } = await adminClient.auth.admin.updateUserById(account.id, {
          email_confirm: true
        });

        if (confErr) {
          details.push({
            id: account.id,
            email: account.email,
            status: 'failed',
            error: confErr.message
          });
        } else {
          confirmedCount++;
          details.push({
            id: account.id,
            email: account.email,
            status: 'confirmed'
          });
        }
      } catch (err: any) {
        details.push({
          id: account.id,
          email: account.email,
          status: 'failed',
          error: err?.message || String(err)
        });
      }
    }

    return {
      success: true,
      backupFile: backupFileName,
      totalUsersChecked: allUsers.length,
      unverifiedFound: unverifiedUsers.length,
      confirmedCount,
      details
    };
  } catch (err: any) {
    console.error('[SupabaseAdmin] Error during backupAndConfirmUnverifiedAccounts:', err);
    return {
      success: false,
      totalUsersChecked: 0,
      unverifiedFound: 0,
      confirmedCount: 0,
      details: [],
      error: err?.message || String(err)
    };
  }
}
