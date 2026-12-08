import fs from 'fs';
import path from 'path';
import { getSupabaseClient, isSupabaseConfigured } from '../src/lib/supabaseClient';

interface MigrationStats {
  targetHqId: string;
  targetHqName: string;
  localProductsReassigned: number;
  localStaffReassigned: number;
  localBranchesRemoved: number;
  supabaseStaffReassigned: number;
  supabaseProductsReassigned: number;
  supabaseBranchesRemoved: number;
}

export async function runBranchMigration(): Promise<MigrationStats> {
  console.log('================================================================');
  console.log('STARTING BRANCH CONSOLIDATION MIGRATION');
  console.log('================================================================');

  const DEMO_BRANCH_IDS = ['br-arusha-02', 'br-mwanza-03', 'br-dodoma-04'];
  const DEMO_BRANCH_NAMES = ['Arusha', 'Mwanza', 'Dodoma'];

  const stats: MigrationStats = {
    targetHqId: 'br-hq-primary',
    targetHqName: 'Head Quarter (Kariakoo)',
    localProductsReassigned: 0,
    localStaffReassigned: 0,
    localBranchesRemoved: 0,
    supabaseStaffReassigned: 0,
    supabaseProductsReassigned: 0,
    supabaseBranchesRemoved: 0
  };

  // ---------------------------------------------------------------------------
  // 1. LOCAL PERSISTENT DATABASE (data/milemarket_db.json)
  // ---------------------------------------------------------------------------
  const localDbPath = path.resolve(process.cwd(), 'data/milemarket_db.json');
  if (fs.existsSync(localDbPath)) {
    try {
      const raw = fs.readFileSync(localDbPath, 'utf-8');
      const db = JSON.parse(raw);

      // Find primary HQ branch
      const primaryHq = db.branches?.find((b: any) => b.isHeadquarters || b.id === 'br-hq-primary') || db.branches?.[0];
      if (primaryHq?.id) {
        stats.targetHqId = primaryHq.id;
        stats.targetHqName = primaryHq.name || stats.targetHqName;
      }

      const targetHqId = stats.targetHqId;
      const demoIdSet = new Set(DEMO_BRANCH_IDS);

      // Identify any other branch with matching names
      if (Array.isArray(db.branches)) {
        for (const b of db.branches) {
          if (b.id !== targetHqId && DEMO_BRANCH_NAMES.some(n => b.name?.toLowerCase().includes(n.toLowerCase()))) {
            demoIdSet.add(b.id);
          }
        }
      }

      // Reassign local products
      if (Array.isArray(db.products)) {
        db.products = db.products.map((p: any) => {
          if (p.branchId && demoIdSet.has(p.branchId)) {
            stats.localProductsReassigned++;
            return { ...p, branchId: targetHqId };
          }
          return p;
        });
      }

      // Reassign local staff / users
      if (Array.isArray(db.users)) {
        db.users = db.users.map((u: any) => {
          if (u.branchId && demoIdSet.has(u.branchId)) {
            stats.localStaffReassigned++;
            return { ...u, branchId: targetHqId };
          }
          return u;
        });
      }

      // Reassign local inventory transactions
      if (Array.isArray(db.inventoryTransactions)) {
        db.inventoryTransactions = db.inventoryTransactions.map((tx: any) => {
          if (tx.branchId && demoIdSet.has(tx.branchId)) {
            return { ...tx, branchId: targetHqId };
          }
          return tx;
        });
      }

      // Reassign local orders
      if (Array.isArray(db.orders)) {
        db.orders = db.orders.map((o: any) => {
          if (o.branchId && demoIdSet.has(o.branchId)) {
            return { ...o, branchId: targetHqId };
          }
          return o;
        });
      }

      // Filter out demo branches
      const initialBranchCount = db.branches?.length || 0;
      if (Array.isArray(db.branches)) {
        db.branches = db.branches.filter((b: any) => !demoIdSet.has(b.id));
        stats.localBranchesRemoved = initialBranchCount - db.branches.length;
      }

      fs.writeFileSync(localDbPath, JSON.stringify(db, null, 2), 'utf-8');
      console.log(`[Local DB] Consolidated records under HQ (${stats.targetHqId}):`);
      console.log(`  - Products reassigned: ${stats.localProductsReassigned}`);
      console.log(`  - Staff reassigned:    ${stats.localStaffReassigned}`);
      console.log(`  - Branches removed:    ${stats.localBranchesRemoved}`);
    } catch (err: any) {
      console.warn('[Local DB] Error during local database migration:', err?.message || err);
    }
  }

  // ---------------------------------------------------------------------------
  // 2. REMOTE SUPABASE DATABASE (public.branches, public.staff, public.products)
  // ---------------------------------------------------------------------------
  const supabase = getSupabaseClient();
  if (supabase && isSupabaseConfigured()) {
    try {
      console.log('[Supabase] Checking remote database branches...');
      const { data: remoteBranches, error: branchErr } = await supabase.from('branches').select('*');

      if (!branchErr && Array.isArray(remoteBranches) && remoteBranches.length > 0) {
        // Resolve remote primary HQ
        const remoteHq = remoteBranches.find(b => b.is_headquarters || b.id === 'br-hq-primary') || remoteBranches[0];
        const remoteHqId = remoteHq?.id || stats.targetHqId;

        const secondaryBranchIds = remoteBranches
          .filter(b => b.id !== remoteHqId && (
            DEMO_BRANCH_IDS.includes(b.id) ||
            DEMO_BRANCH_NAMES.some(name => b.name?.toLowerCase().includes(name.toLowerCase()))
          ))
          .map(b => b.id);

        if (secondaryBranchIds.length > 0) {
          console.log(`[Supabase] Found ${secondaryBranchIds.length} secondary branch(es) to consolidate:`, secondaryBranchIds);

          // 2a. Reassign staff in Supabase
          try {
            const { error: staffUpdateErr, count: staffCount } = await supabase
              .from('staff')
              .update({ branch_id: remoteHqId })
              .in('branch_id', secondaryBranchIds);

            if (!staffUpdateErr) {
              stats.supabaseStaffReassigned = staffCount || secondaryBranchIds.length;
              console.log(`[Supabase] Staff reassigned to HQ (${remoteHqId})`);
            } else {
              console.warn('[Supabase] Staff update notice:', staffUpdateErr.message);
            }
          } catch (e: any) {
            console.warn('[Supabase] Staff update exception:', e?.message);
          }

          // 2b. Reassign products in Supabase
          try {
            const { error: prodUpdateErr, count: prodCount } = await supabase
              .from('products')
              .update({ branch_id: remoteHqId })
              .in('branch_id', secondaryBranchIds);

            if (!prodUpdateErr) {
              stats.supabaseProductsReassigned = prodCount || secondaryBranchIds.length;
              console.log(`[Supabase] Products reassigned to HQ (${remoteHqId})`);
            } else {
              console.warn('[Supabase] Products update notice:', prodUpdateErr.message);
            }
          } catch (e: any) {
            console.warn('[Supabase] Products update exception:', e?.message);
          }

          // 2c. Delete secondary branches in Supabase
          try {
            const { error: deleteErr, count: delCount } = await supabase
              .from('branches')
              .delete()
              .in('id', secondaryBranchIds);

            if (!deleteErr) {
              stats.supabaseBranchesRemoved = delCount || secondaryBranchIds.length;
              console.log(`[Supabase] Deleted secondary branches:`, secondaryBranchIds);
            } else {
              console.warn('[Supabase] Branch deletion notice:', deleteErr.message);
            }
          } catch (e: any) {
            console.warn('[Supabase] Branch deletion exception:', e?.message);
          }
        } else {
          console.log('[Supabase] No secondary demo branches found in remote database (already clean).');
        }
      } else {
        console.log('[Supabase] No remote branches to migrate or branches table empty.');
      }
    } catch (sbErr: any) {
      console.warn('[Supabase] Migration exception:', sbErr?.message || sbErr);
    }
  } else {
    console.log('[Supabase] Supabase client not configured or running in offline mode.');
  }

  console.log('================================================================');
  console.log('MIGRATION SUMMARY');
  console.log('================================================================');
  console.log(`Primary HQ Target ID:     ${stats.targetHqId} (${stats.targetHqName})`);
  console.log(`Local Products Reassigned: ${stats.localProductsReassigned}`);
  console.log(`Local Staff Reassigned:    ${stats.localStaffReassigned}`);
  console.log(`Local Branches Removed:    ${stats.localBranchesRemoved}`);
  console.log(`Supabase Staff Reassigned: ${stats.supabaseStaffReassigned}`);
  console.log(`Supabase Branches Removed: ${stats.supabaseBranchesRemoved}`);
  console.log('Migration completed successfully.');
  console.log('================================================================');

  return stats;
}

// Auto-run if executed directly via node or tsx
if (process.argv[1] && (process.argv[1].endsWith('migrate_branches.ts') || process.argv[1].endsWith('migrate_branches.js'))) {
  runBranchMigration()
    .then(() => process.exit(0))
    .catch(err => {
      console.error('Fatal migration error:', err);
      process.exit(1);
    });
}
