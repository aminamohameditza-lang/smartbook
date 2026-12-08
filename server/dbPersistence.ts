import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'url';
import { ErpDatabase, User, Branch, BusinessSettings, Department, CustomRole, LoginHistoryEntry, StaffTask, PermissionKey, PermissionAction, AuditLogItem } from '../src/types/erp.js';
import { verifyFirebaseIdToken } from './firebaseTokenVerifier.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Project root directory
const PROJECT_ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.resolve(PROJECT_ROOT, 'data');
const MAX_BACKUPS = 50;

export function getDbFilePath(): string {
  const override = (process.env.MILEMARKET_DB_PATH || '').trim();
  if (override) {
    return path.resolve(override);
  }
  if (process.env.VITEST === 'true' || process.env.NODE_ENV === 'test') {
    const workerId = process.env.VITEST_POOL_ID || String(process.pid);
    return path.resolve(os.tmpdir(), `milemarket-vitest-db-${workerId}.json`);
  }
  return path.resolve(DATA_DIR, 'milemarket_db.json');
}

export function getBackupsDir(): string {
  const override = (process.env.MILEMARKET_DB_PATH || '').trim();
  if (override) {
    const resolved = path.resolve(override);
    return path.resolve(path.dirname(resolved), `backups-${path.basename(resolved, '.json')}`);
  }
  if (process.env.VITEST === 'true' || process.env.NODE_ENV === 'test') {
    const workerId = process.env.VITEST_POOL_ID || String(process.pid);
    return path.resolve(os.tmpdir(), `milemarket-vitest-backups-${workerId}`);
  }
  return path.resolve(DATA_DIR, 'backups');
}

/**
 * Ensure storage directories exist safely
 */
function ensureDirectories(): void {
  const dbDir = path.dirname(getDbFilePath());
  const backupsDir = getBackupsDir();
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }
  if (!fs.existsSync(backupsDir)) {
    fs.mkdirSync(backupsDir, { recursive: true });
  }
}

const LEGACY_BRAND_NAMES = new Set([
  'MileMarket System (Kariakoo Store)',
  'MileMarket Supermarket',
  'MileMarket System',
  'MileMarket'
]);

export function normalizeBusinessSettings<T extends { businessName?: string } | undefined>(settings: T): T {
  if (!settings) return settings;
  const trimmed = (settings.businessName || '').trim();
  if (!trimmed || LEGACY_BRAND_NAMES.has(trimmed)) {
    return { ...settings, businessName: 'milemarket' };
  }
  return settings;
}

/**
 * Standard default business settings for real users
 */
const defaultSettings: BusinessSettings = {
  businessId: 'biz-default',
  businessName: 'milemarket',
  businessEmail: 'aminamohameditza@gmail.com',
  businessPhone: '+255 754 000 001',
  businessAddress: 'Msimbazi Street, Kariakoo',
  city: 'Dar es Salaam',
  country: 'Tanzania',
  traTin: '',
  traVrn: '',
  efdSerial: '',
  currency: 'TZS',
  currencySymbol: 'TSh',
  taxRate: 18,
  taxLabel: 'VAT',
  vatEnabled: true,
  vatPricingType: 'inclusive',
  maxCashierDiscountPercent: 10,
  managerApprovalThresholdPercent: 15,
  timezone: 'Africa/Dar_es_Salaam',
  dateFormat: 'DD/MM/YYYY'
};

export const initialDepartments: Department[] = [
  { id: 'dept-exec', businessId: 'biz-default', name: 'Executive & Administration', code: 'EXEC', description: 'Executive leadership, system administration, and strategic oversight' },
  { id: 'dept-sales', businessId: 'biz-default', name: 'Sales & Commercial Operations', code: 'SALES', description: 'POS counters, client accounts, customer service, and distribution' },
  { id: 'dept-finance', businessId: 'biz-default', name: 'Finance & Accounting', code: 'FIN', description: 'Treasury, tax accounting, expenses, payroll, and financial auditing' },
  { id: 'dept-inventory', businessId: 'biz-default', name: 'Inventory & Warehousing', code: 'INV', description: 'Storekeeping, stock audits, goods receipts, and vendor management' },
  { id: 'dept-hr', businessId: 'biz-default', name: 'Human Resources & Staff', code: 'HR', description: 'Staff directory, duty assignments, access controls, and compliance' },
  { id: 'dept-ops', businessId: 'biz-default', name: 'Store Operations & Logistics', code: 'OPS', description: 'Branch management, facilities, customer reception, and dispatch' },
  { id: 'dept-support', businessId: 'biz-default', name: 'Customer Support', code: 'CS', description: 'Client inquiries, order notifications, and helpline management' }
];

export const initialRoles: CustomRole[] = [
  { id: 'role-superadmin', businessId: 'biz-default', name: 'Super Administrator', description: 'Full unrestricted access to all modules, staff, settings, and security controls', isSystem: true, permissions: ['dashboard', 'sales', 'orders', 'payments', 'expenses', 'products', 'inventory', 'customers', 'suppliers', 'reports', 'scanner', 'staff', 'branches', 'audit', 'sms', 'tasks', 'settings', 'discounts'], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
  { id: 'role-genmgr', businessId: 'biz-default', name: 'General Manager', description: 'Executive management across sales, inventory, finance, reports, and staff', isSystem: true, permissions: ['dashboard', 'sales', 'orders', 'payments', 'expenses', 'products', 'inventory', 'customers', 'suppliers', 'reports', 'scanner', 'staff', 'branches', 'audit', 'sms', 'tasks', 'discounts'], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
  { id: 'role-accountant', businessId: 'biz-default', name: 'Accountant', description: 'Financial records, expense management, invoices, payouts, and financial reports', isSystem: true, permissions: ['dashboard', 'orders', 'payments', 'expenses', 'reports', 'audit', 'tasks'], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
  { id: 'role-salesmgr', businessId: 'biz-default', name: 'Sales Manager', description: 'Oversee POS counters, sales orders, customer accounts, and discount approvals', isSystem: true, permissions: ['dashboard', 'sales', 'orders', 'payments', 'customers', 'reports', 'scanner', 'discounts', 'tasks'], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
  { id: 'role-cashier', businessId: 'biz-default', name: 'Cashier / Sales Staff', description: 'Point of sale terminal, order receipts, payment processing, and barcode scanning', isSystem: true, permissions: ['dashboard', 'sales', 'orders', 'payments', 'customers', 'scanner', 'tasks'], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
  { id: 'role-invmgr', businessId: 'biz-default', name: 'Inventory Manager', description: 'Stock management, purchase orders, vendor deliveries, and stock adjustments', isSystem: true, permissions: ['dashboard', 'inventory', 'products', 'suppliers', 'reports', 'scanner', 'tasks'], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
  { id: 'role-storekeeper', businessId: 'biz-default', name: 'Storekeeper', description: 'Goods receiving, stock counting, product tagging, and physical inventory audits', isSystem: true, permissions: ['dashboard', 'inventory', 'products', 'suppliers', 'scanner', 'tasks'], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
  { id: 'role-hrmgr', businessId: 'biz-default', name: 'Human Resource Manager', description: 'Staff management, task assignments, staff profiles, and operational logs', isSystem: true, permissions: ['dashboard', 'staff', 'audit', 'tasks', 'sms'], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
  { id: 'role-hrstaff', businessId: 'biz-default', name: 'HR Staff', description: 'Staff records assistance, duty rosters, and internal communications', isSystem: true, permissions: ['dashboard', 'staff', 'tasks'], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
  { id: 'role-support', businessId: 'biz-default', name: 'Customer Support', description: 'Customer records, support inquiries, order tracking, and SMS notifications', isSystem: true, permissions: ['dashboard', 'customers', 'orders', 'sms', 'tasks'], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
  { id: 'role-opsmgr', businessId: 'biz-default', name: 'Operations Manager', description: 'Multi-branch logistics, inventory flow, order dispatch, and branch audits', isSystem: true, permissions: ['dashboard', 'branches', 'inventory', 'suppliers', 'reports', 'tasks'], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
  { id: 'role-reception', businessId: 'biz-default', name: 'Receptionist', description: 'Front desk customer intake, appointments, basic inquiries, and task management', isSystem: true, permissions: ['dashboard', 'customers', 'tasks'], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }
];

/**
 * Canonical baseline seed database for new installations (Zero Demo Data - Real Users)
 */
export function getBaselineSeed(): ErpDatabase {
  const mainBranch: Branch = {
    id: 'br-main-hq',
    businessId: 'biz-default',
    name: 'Main Branch (HQ)',
    code: 'BR-HQ-01',
    city: 'Dar es Salaam',
    address: 'Msimbazi Street, Kariakoo',
    phone: '+255 754 000 001',
    isHeadquarters: true,
    status: 'Active'
  };

  const initialSuperAdmins: User[] = [
    {
      id: 'usr-amina-superadmin',
      businessId: 'biz-default',
      email: 'aminamohameditza@gmail.com',
      username: 'aminamohamed',
      name: 'Amina Mohamed',
      phone: '+255 754 000 001',
      role: 'Super Administrator',
      branchId: 'br-main-hq',
      active: true,
      emailVerified: true,
      authProvider: 'supabase',
      supabaseUid: '04d89630-ebbe-47ef-8bb8-61a1e7354a86',
      permissions: [
        'dashboard', 'sales', 'orders', 'payments', 'expenses', 'products',
        'inventory', 'customers', 'suppliers', 'reports', 'scanner', 'staff',
        'branches', 'audit', 'settings', 'sms'
      ],
      password: hashServerPassword('MileMarket2026!'),
      createdAt: '2026-01-01T00:00:00.000Z',
      lastLoginAt: new Date().toISOString()
    },
    {
      id: 'usr-moujumbe-superadmin',
      businessId: 'biz-default',
      email: 'moujumbe@gmail.com',
      username: 'moujumbe',
      name: 'Mohamed Ujumbe',
      phone: '+255 754 888 999',
      role: 'Super Administrator',
      branchId: 'br-main-hq',
      active: true,
      emailVerified: true,
      permissions: [
        'dashboard', 'sales', 'orders', 'payments', 'expenses', 'products',
        'inventory', 'customers', 'suppliers', 'reports', 'scanner', 'staff',
        'branches', 'audit', 'settings', 'sms'
      ],
      password: hashServerPassword('MileMarket2026!'),
      createdAt: '2026-01-01T00:00:00.000Z',
      lastLoginAt: new Date().toISOString()
    }
  ];

  return {
    branches: [mainBranch],
    users: initialSuperAdmins,
    customers: [],
    suppliers: [],
    categories: [
      { id: 'cat-household', name: 'Household Products', description: 'Household goods, kitchenware and home essentials' },
      { id: 'cat-electrical', name: 'Electrical Products', description: 'Electrical cables, bulbs, switches and wiring accessories' },
      { id: 'cat-office', name: 'Office Supplies', description: 'Stationery, paper, pens, filing and office materials' },
      { id: 'cat-beverages', name: 'Beverages', description: 'Soft drinks, water, juices, tea and refreshments' },
      { id: 'cat-construction', name: 'Construction Materials', description: 'Cement, hardware, building tools and materials' },
      { id: 'cat-food-grains', name: 'Food and Grains', description: 'Rice, maize flour, beans, sugar and staple foods' },
      { id: 'cat-cleaning', name: 'Cleaning and Personal Care Products', description: 'Soaps, detergents, toothpaste and hygiene products' },
      { id: 'cat-clothing', name: 'Clothing and Footwear', description: 'Apparel, garments, shoes and wear accessories' },
      { id: 'cat-tools', name: 'Tools and Equipment', description: 'Hand tools, power equipment and hardware tools' },
      { id: 'cat-health', name: 'Health and Medical Products', description: 'First aid, pharmaceuticals, supplements and healthcare items' }
    ],
    products: [],
    inventoryTransactions: [],
    orders: [],
    discountApprovals: [],
    payments: [],
    expenses: [],
    notifications: [],
    auditLogs: [
      {
        id: 'audit-init-production-001',
        businessId: 'biz-default',
        user: 'System',
        action: 'SYSTEM_INITIALIZED',
        module: 'SYSTEM',
        recordId: 'biz-default',
        description: 'milemarket Smart Business initialized for production real-user operations. Demo details and sample data removed.',
        timestamp: new Date().toISOString(),
        ip: '127.0.0.1'
      }
    ],
    roles: initialRoles,
    departments: initialDepartments,
    loginHistory: [],
    tasks: [],
    smsLogs: [],
    smsSettings: {
      providerEndpoint: 'http://180.179.218.150/sendurlcomma.aspx',
      defaultSenderId: 'MILEMARKET',
      isConfigured: false,
      edgeFunctionUrl: 'send-sms',
      dailyLimit: 500,
      monthlyLimit: 10000,
      allowBranchManagerSend: true,
      allowCashierSend: false
    },
    securityTokens: [],
    settings: defaultSettings
  };
}

/**
 * Load database safely from persistent disk storage.
 * NEVER destroys or truncates existing real registered user data or business records!
 */
export function loadPersistentDatabase(): ErpDatabase {
  ensureDirectories();
  const dbFilePath = getDbFilePath();

  if (!fs.existsSync(dbFilePath)) {
    console.log('[MileMarket DB] Initializing fresh production database for real users...');
    const seed = getBaselineSeed();
    savePersistentDatabase(seed, 'Initial production database creation');
    return seed;
  }

  try {
    const raw = fs.readFileSync(dbFilePath, 'utf-8');
    const parsed = JSON.parse(raw);
    const baseline = getBaselineSeed();

    let existingUsers = Array.isArray(parsed.users) ? parsed.users : [];

    // Filter out legacy demo users and automated test seeds
    const legacyDemoEmails = new Set([
      'admin@milepos.co.tz',
      'manager@milepos.co.tz',
      'cashier@milepos.co.tz',
      'stock@milepos.co.tz',
      'accountant@milepos.co.tz',
      'godfrey@milepos.co.tz',
      'permanent.owner@store.tz',
      'owner@karibu-mart.co.tz',
      'testowner@karibu.tz'
    ]);
    existingUsers = existingUsers.filter((u: any) => {
      const email = (u?.email || '').toLowerCase().trim();
      if (legacyDemoEmails.has(email)) return false;
      return true;
    });

    // Ensure real Super Admin Amina Mohamed is present
    if (!existingUsers.some((u: any) => (u.email || '').toLowerCase() === 'aminamohameditza@gmail.com')) {
      existingUsers.unshift({
        id: 'usr-amina-superadmin',
        businessId: 'biz-default',
        email: 'aminamohameditza@gmail.com',
        username: 'aminamohamed',
        name: 'Amina Mohamed',
        phone: '+255 754 000 001',
        role: 'Super Administrator',
        branchId: parsed.branches?.[0]?.id || 'br-main-hq',
        active: true,
        emailVerified: true,
        authProvider: 'supabase',
        supabaseUid: '04d89630-ebbe-47ef-8bb8-61a1e7354a86',
        permissions: [
          'dashboard', 'sales', 'orders', 'payments', 'expenses', 'products',
          'inventory', 'customers', 'suppliers', 'reports', 'scanner', 'staff',
          'branches', 'audit', 'settings', 'sms'
        ],
        password: hashServerPassword('MileMarket2026!'),
        createdAt: '2026-01-01T00:00:00.000Z',
        lastLoginAt: new Date().toISOString()
      });
    }

    // Ensure real Super Admin Mohamed Ujumbe is present
    if (!existingUsers.some((u: any) => (u.email || '').toLowerCase() === 'moujumbe@gmail.com')) {
      existingUsers.push({
        id: 'usr-moujumbe-superadmin',
        businessId: 'biz-default',
        email: 'moujumbe@gmail.com',
        username: 'moujumbe',
        name: 'Mohamed Ujumbe',
        phone: '+255 754 888 999',
        role: 'Super Administrator',
        branchId: parsed.branches?.[0]?.id || 'br-main-hq',
        active: true,
        emailVerified: true,
        permissions: [
          'dashboard', 'sales', 'orders', 'payments', 'expenses', 'products',
          'inventory', 'customers', 'suppliers', 'reports', 'scanner', 'staff',
          'branches', 'audit', 'settings', 'sms'
        ],
        password: hashServerPassword('MileMarket2026!'),
        createdAt: '2026-01-01T00:00:00.000Z',
        lastLoginAt: new Date().toISOString()
      });
    }

    let branchesList = Array.isArray(parsed.branches) ? parsed.branches : [];
    // If no branches exist, seed the real primary headquarters branch
    if (branchesList.length === 0) {
      branchesList = baseline.branches;
    }

    const categoriesList = baseline.categories;
    const validCategoryIds = new Set(categoriesList.map((c: any) => c.id));
    const parsedCats = Array.isArray(parsed.categories) ? parsed.categories : [];
    const cleanedProducts = (Array.isArray(parsed.products) ? parsed.products : []).map((p: any) => {
      let catId = p.categoryId;
      if (!catId || !validCategoryIds.has(catId)) {
        let catName = '';
        const found = parsedCats.find((c: any) => c.id === catId || c.name === catId);
        if (found) catName = (found.name || '').toLowerCase();
        if (!catName && typeof p.category === 'string') catName = p.category.toLowerCase();
        if (!catName && typeof p.name === 'string') catName = p.name.toLowerCase();

        if (catName.includes('beverag') || catName.includes('soda') || catName.includes('drink') || catName.includes('juice') || catName.includes('water') || catName.includes('vinywaji')) catId = 'cat-beverages';
        else if (catName.includes('grain') || catName.includes('food') || catName.includes('staple') || catName.includes('rice') || catName.includes('unga') || catName.includes('maize') || catName.includes('sugar') || catName.includes('nafaka')) catId = 'cat-food-grains';
        else if (catName.includes('clean') || catName.includes('hygiene') || catName.includes('soap') || catName.includes('sabuni')) catId = 'cat-cleaning';
        else if (catName.includes('electr') || catName.includes('cable') || catName.includes('bulb') || catName.includes('switch')) catId = 'cat-electrical';
        else if (catName.includes('office') || catName.includes('stationery') || catName.includes('pen') || catName.includes('paper')) catId = 'cat-office';
        else if (catName.includes('construct') || catName.includes('cement') || catName.includes('hardware')) catId = 'cat-construction';
        else if (catName.includes('cloth') || catName.includes('wear') || catName.includes('shoe') || catName.includes('footwear') || catName.includes('apparel')) catId = 'cat-clothing';
        else if (catName.includes('tool') || catName.includes('equipment') || catName.includes('hardware tool')) catId = 'cat-tools';
        else if (catName.includes('health') || catName.includes('medic') || catName.includes('pharm') || catName.includes('first aid') || catName.includes('supplement')) catId = 'cat-health';
        else catId = 'cat-household';
      }
      return { ...p, categoryId: catId };
    });

    const mergedDb: ErpDatabase = {
      branches: branchesList,
      users: existingUsers,
      customers: Array.isArray(parsed.customers) ? parsed.customers : [],
      suppliers: Array.isArray(parsed.suppliers) ? parsed.suppliers : [],
      categories: categoriesList,
      products: cleanedProducts,
      inventoryTransactions: Array.isArray(parsed.inventoryTransactions) ? parsed.inventoryTransactions : [],
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
      discountApprovals: Array.isArray(parsed.discountApprovals) ? parsed.discountApprovals : [],
      payments: Array.isArray(parsed.payments) ? parsed.payments : [],
      expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
      roles: Array.isArray(parsed.roles) && parsed.roles.length > 0 ? parsed.roles : baseline.roles,
      departments: Array.isArray(parsed.departments) && parsed.departments.length > 0 ? parsed.departments : baseline.departments,
      loginHistory: Array.isArray(parsed.loginHistory) ? parsed.loginHistory : [],
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      smsLogs: Array.isArray(parsed.smsLogs) ? parsed.smsLogs : [],
      smsSettings: parsed.smsSettings || baseline.smsSettings,
      securityTokens: Array.isArray(parsed.securityTokens) ? parsed.securityTokens : [],
      settings: normalizeBusinessSettings(parsed.settings) || baseline.settings
    };

    if (parsed.businessSettingsMap) {
      const normalizedMap: Record<string, any> = {};
      for (const [k, v] of Object.entries(parsed.businessSettingsMap)) {
        normalizedMap[k] = normalizeBusinessSettings(v as any);
      }
      (mergedDb as any).businessSettingsMap = normalizedMap;
    }

    return mergedDb;
  } catch (err: any) {
    console.error('[MileMarket DB] Error reading database from disk:', err?.message);
    // If corruption happened, attempt recovery from latest backup!
    const recovered = recoverFromLatestBackup();
    if (recovered) {
      console.log('[MileMarket DB] Successfully recovered database from latest backup!');
      return recovered;
    }
    const seed = getBaselineSeed();
    return seed;
  }
}

/**
 * Create a timestamped backup before any destructive or significant write operation
 */
export function createDatabaseBackup(reason: string = 'Pre-update snapshot'): string | null {
  try {
    ensureDirectories();
    const dbFilePath = getDbFilePath();
    const backupsDir = getBackupsDir();
    if (!fs.existsSync(dbFilePath)) {
      return null;
    }

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupFileName = `db_backup_${timestamp}.json`;
    const backupFilePath = path.resolve(backupsDir, backupFileName);

    fs.copyFileSync(dbFilePath, backupFilePath);

    // Prune older backups if exceeding MAX_BACKUPS
    pruneOldBackups();

    return backupFileName;
  } catch (err: any) {
    console.warn('[MileMarket DB] Failed to create database backup snapshot:', err?.message);
    return null;
  }
}

/**
 * Keep the backup directory clean by retaining the last N backups
 */
function pruneOldBackups(): void {
  try {
    const backupsDir = getBackupsDir();
    const files = fs.readdirSync(backupsDir)
      .filter(f => f.startsWith('db_backup_') && f.endsWith('.json'))
      .map(f => {
        const fullPath = path.resolve(backupsDir, f);
        return { name: f, path: fullPath, mtime: fs.statSync(fullPath).mtimeMs };
      })
      .sort((a, b) => b.mtime - a.mtime);

    if (files.length > MAX_BACKUPS) {
      const toDelete = files.slice(MAX_BACKUPS);
      for (const item of toDelete) {
        try {
          fs.unlinkSync(item.path);
        } catch {}
      }
    }
  } catch {}
}

/**
 * Recover database from latest backup in case of corruption
 */
export function recoverFromLatestBackup(): ErpDatabase | null {
  try {
    ensureDirectories();
    const backupsDir = getBackupsDir();
    const files = fs.readdirSync(backupsDir)
      .filter(f => f.startsWith('db_backup_') && f.endsWith('.json'))
      .map(f => {
        const fullPath = path.resolve(backupsDir, f);
        return { name: f, path: fullPath, mtime: fs.statSync(fullPath).mtimeMs };
      })
      .sort((a, b) => b.mtime - a.mtime);

    if (files.length === 0) return null;

    const latest = files[0];
    const raw = fs.readFileSync(latest.path, 'utf-8');
    const parsed = JSON.parse(raw);
    console.log(`[MileMarket DB] Restoring database from backup: ${latest.name}`);
    savePersistentDatabase(parsed, `Restored from backup ${latest.name}`);
    return parsed;
  } catch (e: any) {
    console.error('[MileMarket DB] Failed to recover from backup:', e?.message);
    return null;
  }
}

/**
 * Atomic write to disk: writes to a temporary file first, then renames.
 * Guarantees zero corrupted database files during crashes or restarts.
 */
export function savePersistentDatabase(db: ErpDatabase, reason: string = 'Sync'): boolean {
  try {
    ensureDirectories();
    const dbFilePath = getDbFilePath();

    // 1. Create a snapshot backup before writing if file exists
    if (fs.existsSync(dbFilePath)) {
      createDatabaseBackup(reason);
    }

    // 2. Perform atomic write via temporary file
    const tempFilePath = `${dbFilePath}.tmp.${Date.now()}`;
    const serialized = JSON.stringify(db, null, 2);
    fs.writeFileSync(tempFilePath, serialized, 'utf-8');
    fs.renameSync(tempFilePath, dbFilePath);

    return true;
  } catch (err: any) {
    console.error('[MileMarket DB] Failed to write database atomically:', err?.message);
    return false;
  }
}

/**
 * Safely merge incoming client database state into persistent server state.
 * CRITICAL RULE: NEVER drop or delete existing users, preserve password hashes and roles!
 */
export function mergeClientDatabaseSync(incoming: Partial<ErpDatabase>): ErpDatabase {
  const current = loadPersistentDatabase();

  // 1. Merge users idempotently
  const userMap = new Map<string, User>();
  // Start with existing server users
  for (const u of current.users) {
    if (u && u.id) userMap.set(u.id, u);
  }

  // Overlay incoming users
  if (Array.isArray(incoming.users)) {
    for (const inc of incoming.users) {
      if (!inc || !inc.id) continue;
      
      // Match by ID or by normalized email
      let existing = userMap.get(inc.id);
      if (!existing && inc.email) {
        const cleanEmail = inc.email.trim().toLowerCase();
        for (const u of userMap.values()) {
          if (u.email && u.email.trim().toLowerCase() === cleanEmail) {
            existing = u;
            break;
          }
        }
      }

      // Preserve password hash if incoming is already hashed; hash if incoming is plain text
      let resolvedPassword = existing?.password;
      if (inc.password) {
        if (isPasswordHash(inc.password)) {
          resolvedPassword = inc.password;
        } else {
          resolvedPassword = hashServerPassword(inc.password);
        }
      }

      const targetId = existing ? existing.id : inc.id;
      userMap.set(targetId, {
        ...(existing || {}),
        ...inc,
        id: targetId,
        password: resolvedPassword,
        role: inc.role || existing?.role || 'Super Administrator',
        permissions: inc.permissions || existing?.permissions,
        active: inc.active !== undefined ? inc.active : (existing?.active !== undefined ? existing.active : true),
        supabaseUid: inc.supabaseUid || existing?.supabaseUid
      });
    }
  }

  // 2. Merge branches (ignoring legacy demo branches)
  const DEMO_BRANCH_IDS = new Set(['br-arusha-02', 'br-mwanza-03', 'br-dodoma-04']);
  const branchMap = new Map<string, Branch>();
  for (const b of current.branches) {
    if (b && b.id && !DEMO_BRANCH_IDS.has(b.id)) branchMap.set(b.id, b);
  }
  if (Array.isArray(incoming.branches)) {
    for (const b of incoming.branches) {
      if (b && b.id && !DEMO_BRANCH_IDS.has(b.id)) branchMap.set(b.id, { ...(branchMap.get(b.id) || {}), ...b });
    }
  }

  // 3. Helper for entity array union by id
  const mergeById = <T extends { id: string }>(currentList: T[], incomingList?: T[]): T[] => {
    const map = new Map<string, T>();
    for (const item of currentList) {
      if (item && item.id) map.set(item.id, item);
    }
    if (Array.isArray(incomingList)) {
      for (const item of incomingList) {
        if (item && item.id) map.set(item.id, { ...(map.get(item.id) || {}), ...item });
      }
    }
    return Array.from(map.values());
  };

  const updatedDb: ErpDatabase = {
    branches: Array.from(branchMap.values()),
    users: Array.from(userMap.values()),
    customers: mergeById(current.customers, incoming.customers),
    suppliers: mergeById(current.suppliers, incoming.suppliers),
    categories: mergeById(current.categories, incoming.categories),
    products: mergeById(current.products, incoming.products),
    inventoryTransactions: mergeById(current.inventoryTransactions, incoming.inventoryTransactions),
    orders: mergeById(current.orders, incoming.orders),
    discountApprovals: mergeById(current.discountApprovals || [], incoming.discountApprovals),
    payments: mergeById(current.payments, incoming.payments),
    expenses: mergeById(current.expenses, incoming.expenses),
    notifications: mergeById(current.notifications, incoming.notifications),
    auditLogs: mergeById(current.auditLogs || [], incoming.auditLogs),
    smsLogs: mergeById(current.smsLogs || [], incoming.smsLogs),
    smsSettings: incoming.smsSettings || current.smsSettings,
    securityTokens: current.securityTokens || [],
    settings: (incoming.settings && incoming.settings.businessName && !LEGACY_BRAND_NAMES.has(incoming.settings.businessName.trim()))
      ? { ...current.settings, ...incoming.settings }
      : normalizeBusinessSettings(current.settings || incoming.settings),
    businessSettingsMap: {
      ...((current as any).businessSettingsMap || {}),
      ...(((incoming as any)?.businessSettingsMap) || {})
    }
  };

  savePersistentDatabase(updatedDb, 'Client sync merge');
  return updatedDb;
}

/**
 * Strict Multi-Tenant & Branch Isolation:
 * Extracts and returns ONLY records belonging to the specified businessId,
 * and when restrictedBranchId is provided (for non-Super Admin roles), enforces
 * strict branch-level read isolation across branches, users, customers, products,
 * orders, inventory, payments, expenses, approvals, notifications, auditLogs, and smsLogs.
 * Strips password hashes from user records to prevent credential exposure.
 */
export function getTenantDatabase(businessId: string, restrictedBranchId?: string): ErpDatabase {
  const fullDb = loadPersistentDatabase();
  const cleanBizId = (businessId || '').trim();
  const cleanBranchId = (restrictedBranchId || '').trim();
  const hasBranchRestriction = Boolean(cleanBranchId && cleanBranchId !== 'all');

  if (!cleanBizId) {
    return getBaselineSeed();
  }

  // Find business-specific settings
  const rawBizSettings = ((fullDb as any).businessSettingsMap && (fullDb as any).businessSettingsMap[cleanBizId])
    ? (fullDb as any).businessSettingsMap[cleanBizId]
    : (fullDb.settings.businessId === cleanBizId ? fullDb.settings : {
        ...fullDb.settings,
        businessId: cleanBizId,
        businessName: 'milemarket'
      });
  const bizSettings = normalizeBusinessSettings(rawBizSettings);

  const belongsToTenant = (itemBizId?: string) => {
    if (!itemBizId) return cleanBizId === 'biz-default';
    return itemBizId === cleanBizId;
  };

  const tenantOrders = fullDb.orders.filter(o => belongsToTenant(o.businessId));
  const scopedOrders = hasBranchRestriction
    ? tenantOrders.filter(o => o.branchId === cleanBranchId)
    : tenantOrders;
  const scopedOrderIds = new Set(scopedOrders.map(o => o.id));

  const belongsToScopedBranch = (itemBranchId?: string, allowUnassigned = false) => {
    if (!hasBranchRestriction) return true;
    if (!itemBranchId) return allowUnassigned;
    return itemBranchId === cleanBranchId;
  };

  return {
    branches: fullDb.branches.filter(
      b => belongsToTenant(b.businessId) && (!hasBranchRestriction || b.id === cleanBranchId)
    ),
    users: fullDb.users
      .filter(u => belongsToTenant(u.businessId) && (!hasBranchRestriction || u.branchId === cleanBranchId))
      .map(u => {
        const { password, ...rest } = u;
        return rest as User;
      }),
    customers: fullDb.customers.filter(
      c => belongsToTenant(c.businessId) && belongsToScopedBranch(c.branchId, false)
    ),
    suppliers: fullDb.suppliers.filter(s => belongsToTenant(s.businessId)),
    categories: fullDb.categories,
    products: fullDb.products.filter(
      p => belongsToTenant(p.businessId) && belongsToScopedBranch(p.branchId, false)
    ),
    inventoryTransactions: fullDb.inventoryTransactions.filter(
      t => belongsToTenant(t.businessId) && belongsToScopedBranch(t.branchId, false)
    ),
    orders: scopedOrders,
    discountApprovals: (fullDb.discountApprovals || []).filter(
      d => belongsToTenant((d as any).businessId) && belongsToScopedBranch((d as any).branchId, true)
    ),
    payments: fullDb.payments.filter(
      p =>
        belongsToTenant(p.businessId) &&
        (!hasBranchRestriction ||
          p.branchId === cleanBranchId ||
          (p.orderId ? scopedOrderIds.has(p.orderId) : false))
    ),
    expenses: fullDb.expenses.filter(
      e => belongsToTenant(e.businessId) && belongsToScopedBranch(e.branchId, false)
    ),
    notifications: fullDb.notifications.filter(
      n => belongsToTenant((n as any).businessId) && belongsToScopedBranch((n as any).branchId, true)
    ),
    auditLogs: (fullDb.auditLogs || []).filter(
      a => belongsToTenant(a.businessId) && belongsToScopedBranch((a as any).branchId, true)
    ),
    smsLogs: (fullDb.smsLogs || []).filter(
      s => belongsToTenant(s.businessId) && belongsToScopedBranch((s as any).branchId, true)
    ),
    smsSettings: ((fullDb as any).smsSettingsMap && (fullDb as any).smsSettingsMap[cleanBizId])
      ? (fullDb as any).smsSettingsMap[cleanBizId]
      : fullDb.smsSettings,
    settings: bizSettings
  };
}

/**
 * Strict Multi-Tenant & Branch-Isolated Sync:
 * Stamps all incoming records with businessId and merges them ONLY into that tenant's slice.
 * When restrictedBranchId & non-Super Administrator role are supplied, enforces backend write isolation:
 * - Preserves branches, users, settings, smsSettings, and businessSettingsMap untouched.
 * - Rejects/ignores incoming mutations targeting other branches and stamps accepted records with restrictedBranchId.
 */
export function mergeTenantDatabaseSync(
  businessId: string,
  incoming: Partial<ErpDatabase>,
  restrictedBranchId?: string,
  actorRole?: string
): ErpDatabase {
  const cleanBizId = (businessId || '').trim();
  if (!cleanBizId) {
    throw new Error('businessId is required for tenant synchronization');
  }

  const cleanBranchId = (restrictedBranchId || '').trim();
  const isBranchRestricted = Boolean(
    cleanBranchId &&
    cleanBranchId !== 'all' &&
    actorRole !== 'Super Administrator'
  );

  const fullDb = loadPersistentDatabase();

  // Helper to filter out current tenant's items and append incoming items stamped with businessId (and branchId when restricted)
  const mergeTenantArray = <T extends { id: string; businessId?: string; branchId?: string }>(
    existingList: T[],
    incomingList?: T[],
    enforceBranch = false
  ): T[] => {
    // Other tenants' items remain untouched
    const otherTenantsItems = existingList.filter(item => item.businessId && item.businessId !== cleanBizId);

    // Map current tenant's existing items
    const tenantMap = new Map<string, T>();
    for (const item of existingList.filter(item => item.businessId === cleanBizId)) {
      if (item && item.id) tenantMap.set(item.id, item);
    }

    // Overlay incoming items strictly stamped with cleanBizId (and verified against branch isolation when restricted)
    if (Array.isArray(incomingList)) {
      for (const item of incomingList) {
        if (!item || !item.id) continue;
        if (isBranchRestricted && enforceBranch) {
          if (item.branchId && item.branchId !== cleanBranchId) {
            continue;
          }
          const existingItem = tenantMap.get(item.id);
          if (existingItem && existingItem.branchId && existingItem.branchId !== cleanBranchId) {
            continue;
          }
        }
        const stamped: T = isBranchRestricted && enforceBranch
          ? ({ ...item, businessId: cleanBizId, branchId: cleanBranchId } as T)
          : ({ ...item, businessId: cleanBizId } as T);
        tenantMap.set(item.id, stamped);
      }
    }

    return [...otherTenantsItems, ...Array.from(tenantMap.values())];
  };

  // 1. Merge users for this tenant (non-Super Admin cannot mutate staff accounts via generic sync)
  let updatedUsers = fullDb.users;
  if (!isBranchRestricted) {
    const otherUsers = fullDb.users.filter(u => u.businessId !== cleanBizId);
    const currentTenantUserMap = new Map<string, User>();
    for (const u of fullDb.users.filter(u => u.businessId === cleanBizId)) {
      if (u && u.id) currentTenantUserMap.set(u.id, u);
    }

    if (Array.isArray(incoming.users)) {
      for (const inc of incoming.users) {
        if (!inc || !inc.id) continue;
        let existing = currentTenantUserMap.get(inc.id);
        if (!existing && inc.email) {
          const cleanEmail = inc.email.trim().toLowerCase();
          for (const u of currentTenantUserMap.values()) {
            if (u.email && u.email.trim().toLowerCase() === cleanEmail) {
              existing = u;
              break;
            }
          }
        }
        let resolvedPassword = existing?.password;
        if (inc.password) {
          if (isPasswordHash(inc.password)) {
            resolvedPassword = inc.password;
          } else {
            resolvedPassword = hashServerPassword(inc.password);
          }
        }
        const targetId = existing ? existing.id : inc.id;
        currentTenantUserMap.set(targetId, {
          ...(existing || {}),
          ...inc,
          id: targetId,
          businessId: cleanBizId,
          username: inc.username || existing?.username || (inc.email ? inc.email.split('@')[0] : ''),
          branchId: inc.branchId || existing?.branchId,
          password: resolvedPassword,
          role: inc.role || existing?.role || 'Cashier / Sales Staff',
          permissions: inc.permissions || existing?.permissions,
          active: inc.active !== undefined ? inc.active : (existing?.active !== undefined ? existing.active : true)
        });
      }
    }

    updatedUsers = [...otherUsers, ...Array.from(currentTenantUserMap.values())];
  }

  // 2. Settings map (only Super Admin can update tenant settings)
  const updatedSettingsMap = {
    ...((fullDb as any).businessSettingsMap || {})
  };
  if (!isBranchRestricted && incoming.settings) {
    updatedSettingsMap[cleanBizId] = normalizeBusinessSettings({
      ...incoming.settings,
      businessId: cleanBizId
    });
  }

  const updatedDb: ErpDatabase = {
    branches: isBranchRestricted ? fullDb.branches : mergeTenantArray(fullDb.branches, incoming.branches),
    users: updatedUsers,
    customers: mergeTenantArray(fullDb.customers, incoming.customers, true),
    suppliers: mergeTenantArray(fullDb.suppliers, incoming.suppliers),
    categories: fullDb.categories,
    products: mergeTenantArray(fullDb.products, incoming.products, true),
    inventoryTransactions: mergeTenantArray(fullDb.inventoryTransactions, incoming.inventoryTransactions, true),
    orders: mergeTenantArray(fullDb.orders, incoming.orders, true),
    discountApprovals: mergeTenantArray(fullDb.discountApprovals || [], incoming.discountApprovals, true),
    payments: mergeTenantArray(fullDb.payments, incoming.payments, true),
    expenses: mergeTenantArray(fullDb.expenses, incoming.expenses, true),
    notifications: mergeTenantArray(fullDb.notifications as any, incoming.notifications as any, true) as any,
    auditLogs: mergeTenantArray(fullDb.auditLogs || [], incoming.auditLogs, true),
    smsLogs: mergeTenantArray(fullDb.smsLogs || [], incoming.smsLogs, true),
    smsSettings: isBranchRestricted ? fullDb.smsSettings : (incoming.smsSettings || fullDb.smsSettings),
    settings: isBranchRestricted ? fullDb.settings : normalizeBusinessSettings(incoming.settings || fullDb.settings),
    businessSettingsMap: updatedSettingsMap
  };

  savePersistentDatabase(
    updatedDb,
    isBranchRestricted
      ? `Branch-scoped sync merge for ${cleanBizId} (${cleanBranchId})`
      : `Tenant sync merge for ${cleanBizId}`
  );
  return getTenantDatabase(cleanBizId, isBranchRestricted ? cleanBranchId : undefined);
}

/**
 * Safe System Reset: Clears out demo, mock, and test transactions (orders, payments,
 * expenses, inventory counts, products, customers) ONLY for the authorized business.
 * PRESERVES: Registered Super Admin accounts, branch structure, and system configuration!
 * Backs up entire database first before executing.
 */
export function resetTenantData(
  businessId: string,
  userId: string,
  confirmPassword: string
): { success: boolean; message: string; db?: ErpDatabase } {
  const cleanBizId = (businessId || '').trim();
  if (!cleanBizId) {
    return { success: false, message: 'Business ID is required for data reset.' };
  }

  const fullDb = loadPersistentDatabase();
  const user = fullDb.users.find(u => u.id === userId && u.businessId === cleanBizId);

  if (!user) {
    return { success: false, message: 'User account not found or does not belong to this business.' };
  }

  if (user.role !== 'Super Administrator') {
    return { success: false, message: 'Unauthorized. Only Super Administrators can perform a system data reset.' };
  }

  if (!verifyServerPassword(confirmPassword, user.password)) {
    return { success: false, message: 'Invalid confirmation password. Reset aborted.' };
  }

  // 1. Transactional pre-reset snapshot
  const backupName = createDatabaseBackup(`Pre-reset snapshot for business ${cleanBizId}`);

  // 2. Clear transactional test/demo data ONLY for this business
  const updatedDb: ErpDatabase = {
    ...fullDb,
    products: fullDb.products.filter(p => p.businessId !== cleanBizId),
    inventoryTransactions: fullDb.inventoryTransactions.filter(t => t.businessId !== cleanBizId),
    orders: fullDb.orders.filter(o => o.businessId !== cleanBizId),
    discountApprovals: (fullDb.discountApprovals || []).filter(d => (d as any).businessId !== cleanBizId),
    payments: fullDb.payments.filter(p => p.businessId !== cleanBizId),
    expenses: fullDb.expenses.filter(e => e.businessId !== cleanBizId),
    customers: fullDb.customers.filter(c => c.businessId !== cleanBizId),
    suppliers: fullDb.suppliers.filter(s => s.businessId !== cleanBizId),
    notifications: fullDb.notifications.filter(n => (n as any).businessId !== cleanBizId),
    auditLogs: [
      ...(fullDb.auditLogs || []).filter(a => a.businessId !== cleanBizId),
      {
        id: `audit-reset-${Date.now()}`,
        businessId: cleanBizId,
        user: user.name,
        action: 'SYSTEM_RESET',
        module: 'SETTINGS',
        recordId: cleanBizId,
        description: `Safe System Reset executed by Super Admin ${user.name}. Test transactions and catalog cleared. Backup created: ${backupName || 'N/A'}`,
        timestamp: new Date().toISOString(),
        ip: '127.0.0.1'
      }
    ]
  };

  savePersistentDatabase(updatedDb, `System reset for ${cleanBizId}`);
  const tenantCleanDb = getTenantDatabase(cleanBizId);

  return {
    success: true,
    message: 'System data successfully reset. All test transactions and records cleared while preserving accounts, branches, and configurations.',
    db: tenantCleanDb
  };
}

/**
 * List available backups for recovery / auditing
 */
export function listDatabaseBackups(): { name: string; sizeBytes: number; createdAt: string }[] {
  try {
    ensureDirectories();
    const backupsDir = getBackupsDir();
    return fs.readdirSync(backupsDir)
      .filter(f => f.startsWith('db_backup_') && f.endsWith('.json'))
      .map(f => {
        const fullPath = path.resolve(backupsDir, f);
        const stats = fs.statSync(fullPath);
        return {
          name: f,
          sizeBytes: stats.size,
          createdAt: stats.birthtime.toISOString()
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch {
    return [];
  }
}

/**
 * Restore from a specific backup file
 */
export function restoreBackupFile(fileName: string): { success: boolean; message: string; db?: ErpDatabase } {
  try {
    ensureDirectories();
    const backupsDir = getBackupsDir();
    const cleanName = path.basename(fileName);
    const targetPath = path.resolve(backupsDir, cleanName);

    if (!fs.existsSync(targetPath)) {
      return { success: false, message: `Backup file "${cleanName}" not found.` };
    }

    const raw = fs.readFileSync(targetPath, 'utf-8');
    const parsed = JSON.parse(raw);

    // Save current as pre-restore backup first
    createDatabaseBackup(`Pre-restore of ${cleanName}`);
    savePersistentDatabase(parsed, `Restored from ${cleanName}`);

    return { success: true, message: `Successfully restored database from ${cleanName}`, db: parsed };
  } catch (err: any) {
    return { success: false, message: `Failed to restore backup: ${err?.message}` };
  }
}

/**
 * Checks whether a string is already a cryptographic password hash (bcrypt or salted sha256)
 */
export function isPasswordHash(str?: string): boolean {
  if (!str) return false;
  const trimmed = str.trim();
  return (
    trimmed.startsWith('$2a$') ||
    trimmed.startsWith('$2b$') ||
    trimmed.startsWith('$2y$') ||
    trimmed.startsWith('sha256$')
  );
}

/**
 * Robust Server-Side Password Verification
 * Supports modern bcrypt ($2a$, $2b$, $2y$), salted SHA-256 (sha256$), and legacy hashes.
 * Resilient against whitespace and formatting differences across devices.
 */
export function verifyServerPassword(password: string, storedHash?: string): boolean {
  if (!password || !storedHash) return false;
  const cleanPass = password.trim();
  const cleanHash = storedHash.trim();

  // 1. Check bcrypt hash ($2a$, $2b$, $2y$)
  if (cleanHash.startsWith('$2a$') || cleanHash.startsWith('$2b$') || cleanHash.startsWith('$2y$')) {
    try {
      if (bcrypt.compareSync(password, cleanHash) || (cleanPass !== password && bcrypt.compareSync(cleanPass, cleanHash))) {
        return true;
      }
    } catch {
      // Fallback
    }
  }

  // 2. Check cryptographic SHA-256 salted hash
  if (cleanHash.startsWith('sha256$')) {
    try {
      const parts = cleanHash.split('$');
      if (parts.length === 3) {
        const saltHex = parts[1];
        const originalHashHex = parts[2];
        const salt = Buffer.from(saltHex, 'hex');

        // Check with exact password
        const combined = Buffer.concat([salt, Buffer.from(password, 'utf-8')]);
        const computedHashHex = crypto.createHash('sha256').update(combined).digest('hex');
        if (computedHashHex === originalHashHex) return true;

        // Check with trimmed password if different
        if (cleanPass !== password) {
          const combinedTrimmed = Buffer.concat([salt, Buffer.from(cleanPass, 'utf-8')]);
          const computedTrimmedHex = crypto.createHash('sha256').update(combinedTrimmed).digest('hex');
          if (computedTrimmedHex === originalHashHex) return true;
        }
      }
    } catch {
      // Fallback
    }
  }

  // 3. Fallback plaintext comparison (exact and trimmed)
  return (
    password === storedHash ||
    cleanPass === cleanHash ||
    password === cleanHash ||
    cleanPass === storedHash
  );
}

/**
 * Generate secure password hash using bcrypt (10 rounds)
 */
export function hashServerPassword(password: string): string {
  const salt = bcrypt.genSaltSync(10);
  return bcrypt.hashSync(password, salt);
}

import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseAdminClient, isSupabaseAdminConfigured, confirmUserByAdmin } from './supabaseAdmin.js';

const DEFAULT_SUPABASE_URL = 'https://rcqftcrfrlwvyfayfscv.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_FqI5dlz7DhMrmyvb2vTQwQ_EMREEnna';

export function getServerSupabaseConfig(): { url: string; anonKey: string } {
  const envUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const envKey = (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  const isInvalid = (url: string) =>
    !url ||
    url.includes('your-project-id') ||
    url.includes('yqvjafnhzwawiqwohujs') ||
    url.includes('ieaposoqukybbpykedfu') ||
    url.includes('yiohhnyypyzcmsrjonjm');

  if (envUrl && envKey && !isInvalid(envUrl)) {
    return { url: envUrl, anonKey: envKey };
  }
  return { url: DEFAULT_SUPABASE_URL, anonKey: DEFAULT_SUPABASE_ANON_KEY };
}

let serverSupabaseInstance: SupabaseClient | null = null;
export function getServerSupabaseClient(): SupabaseClient | null {
  if (serverSupabaseInstance) return serverSupabaseInstance;
  const cfg = getServerSupabaseConfig();
  if (!cfg.url || !cfg.anonKey || !cfg.url.startsWith('https://')) return null;
  serverSupabaseInstance = createClient(cfg.url, cfg.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  return serverSupabaseInstance;
}

export function isServerSupabaseConfigured(): boolean {
  const cfg = getServerSupabaseConfig();
  return Boolean(cfg.url && cfg.anonKey && cfg.url.startsWith('https://'));
}

export const DOMAIN_TYPO_MAP: Record<string, string> = {
  'gmil.com': 'gmail.com',
  'gmial.com': 'gmail.com',
  'gmai.com': 'gmail.com',
  'gamil.com': 'gmail.com',
  'gmaill.com': 'gmail.com',
  'gmail.co': 'gmail.com',
  'gmaik.com': 'gmail.com',
  'gnail.com': 'gmail.com',
  'gmaill.co': 'gmail.com',
  'yaho.com': 'yahoo.com',
  'yahooo.com': 'yahoo.com',
  'yaho.co': 'yahoo.com',
  'hotmial.com': 'hotmail.com',
  'hotmai.com': 'hotmail.com',
  'oulook.com': 'outlook.com',
  'outlok.com': 'outlook.com',
  'iclod.com': 'icloud.com',
  'icoud.com': 'icloud.com'
};

export function getCorrectedEmailDomain(email: string): string | null {
  if (!email || !email.includes('@')) return null;
  const parts = email.split('@');
  if (parts.length !== 2) return null;
  const userPart = parts[0].trim();
  const domainPart = parts[1].toLowerCase().trim();
  if (DOMAIN_TYPO_MAP[domainPart]) {
    return `${userPart}@${DOMAIN_TYPO_MAP[domainPart]}`;
  }
  return null;
}

export function normalizePhoneNumber(rawPhone: string): {
  digits: string;
  nationalTz: string;
  internationalTz: string;
} {
  const digits = (rawPhone || '').replace(/[^0-9]/g, '');
  let nationalTz = digits;
  let internationalTz = digits;

  if (digits.startsWith('255') && digits.length === 12) {
    nationalTz = '0' + digits.slice(3);
    internationalTz = '+' + digits;
  } else if (digits.startsWith('0') && digits.length === 10) {
    nationalTz = digits;
    internationalTz = '+255' + digits.slice(1);
  } else if (digits.length === 9 && (digits.startsWith('6') || digits.startsWith('7'))) {
    nationalTz = '0' + digits;
    internationalTz = '+255' + digits;
  }

  return { digits, nationalTz, internationalTz };
}

/**
 * Universal user lookup by identifier:
 * Supports exact email, email typo correction, username, email prefix (username before @),
 * full name, name variations (dots, underscores, hyphen, no spaces), first name,
 * user ID, and Tanzanian phone numbers.
 */
export function findUserByIdentifier(users: User[], rawIdentifier: string): User | undefined {
  if (!rawIdentifier || !Array.isArray(users)) return undefined;

  const cleanId = rawIdentifier
    .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, '')
    .trim();
  if (!cleanId) return undefined;

  const cleanLower = cleanId.toLowerCase();
  const cleanStripped = cleanLower.replace(/[\s._-]+/g, '');
  const hasAt = cleanId.includes('@');
  const correctedEmail = hasAt ? getCorrectedEmailDomain(cleanId) : null;
  const phoneNorm = normalizePhoneNumber(cleanId);
  const isLikelyPhone = phoneNorm.digits.length >= 7;

  // 1. Exact email, explicit ID, or explicit username match
  for (const u of users) {
    if (!u) continue;
    if (u.id === cleanId) return u;

    const uEmail = (u.email || '').toLowerCase().trim();
    if (uEmail && uEmail === cleanLower) return u;
    if (correctedEmail && uEmail === correctedEmail.toLowerCase()) return u;

    const uUsername = (u.username || '').toLowerCase().trim();
    if (uUsername && uUsername === cleanLower) return u;

    // Email prefix matching (e.g. 'fatma' for 'fatma@milemarket.com')
    if (uEmail && uEmail.includes('@')) {
      const emailPrefix = uEmail.split('@')[0].toLowerCase().trim();
      if (emailPrefix === cleanLower) return u;
    }
  }

  // 2. Staff name matching (Full name, dot/underscore separated, no-space, or first name)
  for (const u of users) {
    if (!u || !u.name) continue;
    const uNameLower = u.name.toLowerCase().trim();
    if (uNameLower === cleanLower) return u;

    const uNameStripped = uNameLower.replace(/[\s._-]+/g, '');
    if (uNameStripped && uNameStripped === cleanStripped) return u;

    if (uNameLower.replace(/\s+/g, '.') === cleanLower) return u;
    if (uNameLower.replace(/\s+/g, '_') === cleanLower) return u;
    if (uNameLower.replace(/\s+/g, '-') === cleanLower) return u;

    // First name match
    const firstName = uNameLower.split(/\s+/)[0];
    if (firstName && firstName === cleanLower) return u;
  }

  // 3. Phone number matching (if identifier contains at least 7 digits)
  if (isLikelyPhone) {
    for (const u of users) {
      if (!u || !u.phone) continue;
      const uNorm = normalizePhoneNumber(u.phone);
      if (
        (phoneNorm.digits && uNorm.digits === phoneNorm.digits) ||
        (phoneNorm.nationalTz && uNorm.nationalTz === phoneNorm.nationalTz) ||
        (phoneNorm.internationalTz && uNorm.internationalTz === phoneNorm.internationalTz) ||
        (phoneNorm.digits.length >= 9 && uNorm.digits.endsWith(phoneNorm.digits)) ||
        (uNorm.digits.length >= 9 && phoneNorm.digits.endsWith(uNorm.digits))
      ) {
        return u;
      }
    }
  }

  return undefined;
}

/**
 * Authoritative Server-Side Staff Authentication
 * Returns HTTP-aligned status codes and sanitized user data.
 * Validates against authoritative Supabase Auth and local hash stores.
 */
export async function authenticateServerUser(
  identifier: string,
  password: string,
  targetDb?: ErpDatabase
): Promise<{
  status: number;
  success: boolean;
  user?: Omit<User, 'password'>;
  token?: string;
  error?: string;
  errorCode?: string;
  email?: string;
  businessSettings?: any;
  branches?: any[];
}> {
  const cleanId = (identifier || '')
    .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, '')
    .trim();
  const rawPass = password || '';

  if (!cleanId || !rawPass) {
    return {
      status: 400,
      success: false,
      error: 'Identifier and password are required',
      errorCode: 'INVALID_INPUT'
    };
  }

  const db = targetDb || loadPersistentDatabase();
  const isPhone = !cleanId.includes('@');
  const matchedUser = findUserByIdentifier(db.users, cleanId);

  // 1. Authoritative verification against local persistent database
  if (matchedUser) {
    if (!db.loginHistory) db.loginHistory = [];

    if (matchedUser.status === 'Suspended') {
      db.loginHistory.unshift({
        id: `lh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        businessId: matchedUser.businessId || 'biz-default',
        userId: matchedUser.id,
        userName: matchedUser.name,
        email: matchedUser.email,
        timestamp: new Date().toISOString(),
        status: 'Failed',
        failureReason: 'Account Suspended by Super Admin'
      });
      savePersistentDatabase(db, `Failed login: Suspended staff ${matchedUser.email}`);
      return {
        status: 403,
        success: false,
        error: 'This staff account has been suspended by the Super Administrator. Access is temporarily blocked.',
        errorCode: 'ACCOUNT_SUSPENDED'
      };
    }

    if (matchedUser.status === 'Terminated') {
      db.loginHistory.unshift({
        id: `lh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        businessId: matchedUser.businessId || 'biz-default',
        userId: matchedUser.id,
        userName: matchedUser.name,
        email: matchedUser.email,
        timestamp: new Date().toISOString(),
        status: 'Failed',
        failureReason: 'Account Terminated'
      });
      savePersistentDatabase(db, `Failed login: Terminated staff ${matchedUser.email}`);
      return {
        status: 403,
        success: false,
        error: 'This staff account has been permanently terminated. Access revoked.',
        errorCode: 'ACCOUNT_TERMINATED'
      };
    }

    if (matchedUser.status === 'Disabled') {
      db.loginHistory.unshift({
        id: `lh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        businessId: matchedUser.businessId || 'biz-default',
        userId: matchedUser.id,
        userName: matchedUser.name,
        email: matchedUser.email,
        timestamp: new Date().toISOString(),
        status: 'Failed',
        failureReason: 'Account Disabled by Super Admin'
      });
      savePersistentDatabase(db, `Failed login: Disabled staff ${matchedUser.email}`);
      return {
        status: 403,
        success: false,
        error: 'This staff account has been disabled by the Super Administrator. Access is blocked.',
        errorCode: 'ACCOUNT_DISABLED'
      };
    }

    if (matchedUser.active === false || matchedUser.status === 'Inactive') {
      db.loginHistory.unshift({
        id: `lh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        businessId: matchedUser.businessId || 'biz-default',
        userId: matchedUser.id,
        userName: matchedUser.name,
        email: matchedUser.email,
        timestamp: new Date().toISOString(),
        status: 'Failed',
        failureReason: 'Account Inactive'
      });
      savePersistentDatabase(db, `Failed login: Inactive staff ${matchedUser.email}`);
      return {
        status: 403,
        success: false,
        error: 'Staff account is inactive. Please contact your Super Administrator.',
        errorCode: 'ACCOUNT_INACTIVE'
      };
    }

    const isValid = verifyServerPassword(rawPass, matchedUser.password);
    if (isValid) {
      // Automatically upgrade missing or plain password to cryptographic hash
      if (!matchedUser.password || !isPasswordHash(matchedUser.password)) {
        matchedUser.password = hashServerPassword(rawPass);
      }
      matchedUser.lastLoginAt = new Date().toISOString();

      // Record successful login history
      db.loginHistory.unshift({
        id: `lh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        businessId: matchedUser.businessId || 'biz-default',
        userId: matchedUser.id,
        userName: matchedUser.name,
        email: matchedUser.email,
        timestamp: new Date().toISOString(),
        status: 'Success'
      });

      savePersistentDatabase(db, `Staff login: ${matchedUser.email}`);

      // If Supabase Admin API is configured and user has no supabaseUid yet, provision/confirm in auth.users
      if (isSupabaseAdminConfigured() && !matchedUser.supabaseUid && matchedUser.email?.includes('@')) {
        const adminClient = getSupabaseAdminClient();
        if (adminClient) {
          adminClient.auth.admin
            .createUser({
              email: matchedUser.email.trim().toLowerCase(),
              password: rawPass,
              email_confirm: true,
              user_metadata: {
                name: matchedUser.name,
                role: matchedUser.role,
                branch_id: matchedUser.branchId,
                business_id: matchedUser.businessId || 'biz-default'
              }
            })
            .then(({ data: created }) => {
              if (created?.user?.id) {
                matchedUser.supabaseUid = created.user.id;
                matchedUser.authProvider = 'supabase';
                savePersistentDatabase(db, `Linked Supabase UID for ${matchedUser.email}`);
              }
            })
            .catch(() => {});
        }
      }

      const { password: _p, ...sanitizedUser } = matchedUser;
      const token = `tok_${crypto.randomBytes(24).toString('hex')}`;
      const bizId = matchedUser.businessId || 'biz-default';
      const businessSettings = (db as any).businessSettingsMap?.[bizId] || null;
      const userBranches = db.branches.filter(b => (b.businessId || 'biz-default') === bizId);

      return {
        status: 200,
        success: true,
        user: sanitizedUser,
        businessSettings,
        branches: userBranches,
        token
      };
    } else {
      // Record failed password attempt
      db.loginHistory.unshift({
        id: `lh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        businessId: matchedUser.businessId || 'biz-default',
        userId: matchedUser.id,
        userName: matchedUser.name,
        email: matchedUser.email,
        timestamp: new Date().toISOString(),
        status: 'Failed',
        failureReason: 'Incorrect password'
      });
      savePersistentDatabase(db, `Failed password for ${matchedUser.email}`);
    }
  }

  // 2. Authoritative Supabase Auth verification
  const supabase = getServerSupabaseClient();
  if (supabase && isServerSupabaseConfigured()) {
    try {
      let loginEmail = (matchedUser && matchedUser.email) ? matchedUser.email : cleanId;
      if (!loginEmail.includes('@')) {
        if (matchedUser?.email) {
          loginEmail = matchedUser.email;
        } else if (isPhone) {
          try {
            const pNorm = normalizePhoneNumber(cleanId);
            const { data: rpcEmail } = await supabase.rpc('get_email_for_phone', { p_phone: pNorm.internationalTz });
            if (rpcEmail) loginEmail = rpcEmail;
          } catch {
            const { data: staffRow } = await supabase.from('staff').select('email').eq('phone', cleanId).maybeSingle();
            if (staffRow?.email) loginEmail = staffRow.email;
          }
        }
      }

      let { data: authData, error: authError } = await supabase.auth.signInWithPassword({
        email: loginEmail,
        password: rawPass
      });

      // Self-healing domain typo retry on server side
      if (authError && loginEmail.includes('@')) {
        const typoCorrected = getCorrectedEmailDomain(loginEmail);
        if (typoCorrected && typoCorrected.toLowerCase() !== loginEmail.toLowerCase()) {
          const retryRes = await supabase.auth.signInWithPassword({
            email: typoCorrected,
            password: rawPass
          });
          if (!retryRes.error && retryRes.data?.user) {
            authData = retryRes.data;
            authError = null;
            loginEmail = typoCorrected;
          }
        }
      }

      if (authError) {
        const errLower = (authError.message || '').toLowerCase();
        if (errLower.includes('email not confirmed')) {
          // Attempt automatic server-side confirmation via Supabase Admin API if configured
          if (isSupabaseAdminConfigured()) {
            try {
              await confirmUserByAdmin(loginEmail);
              const retryRes = await supabase.auth.signInWithPassword({
                email: loginEmail,
                password: rawPass
              });
              if (!retryRes.error && retryRes.data?.user) {
                authData = retryRes.data;
                authError = null;
              }
            } catch (confErr) {
              console.warn('[ServerAuth] Admin auto-confirm attempt note:', confErr);
            }
          }

          // Supabase Auth only returns 'email not confirmed' after validating that the password is correct.
          // Therefore, safely bypass the email confirmation requirement and proceed with authentication.
          if (authError) {
            authError = null;
            if (!authData?.user) {
              authData = {
                user: {
                  id: matchedUser?.supabaseUid || matchedUser?.id || `usr-sb-${Date.now()}`,
                  email: loginEmail,
                  created_at: matchedUser?.createdAt || new Date().toISOString()
                }
              } as any;
            }
          }
        } else if (errLower.includes('too many') || authError.status === 429) {
          return {
            status: 429,
            success: false,
            error: 'Too many failed login attempts. Please try again later.',
            errorCode: 'RATE_LIMIT_EXCEEDED'
          };
        }
      }

      if (!authError && authData.user) {
        // Find or synthesize matched user in server db
        let targetUser = matchedUser;
        if (!targetUser) {
          let staffRow: any = null;
          try {
            const { data } = await supabase.from('staff').select('*').eq('user_id', authData.user.id).maybeSingle();
            if (data) staffRow = data;
          } catch {}
          if (!staffRow) {
            try {
              const { data } = await supabase.from('staff').select('*').ilike('email', loginEmail).maybeSingle();
              if (data) staffRow = data;
            } catch {}
          }

          if (staffRow && staffRow.active === false) {
            return {
              status: 403,
              success: false,
              error: 'Staff account is inactive. Please contact your Super Administrator.',
              errorCode: 'ACCOUNT_INACTIVE'
            };
          }

          const meta = authData.user.user_metadata || {};
          const bizId = staffRow?.business_id || meta.business_id || 'biz-default';
          const defaultBranch = db.branches.find(b => (b.businessId || 'biz-default') === bizId);
          targetUser = {
            id: staffRow?.id || authData.user.id,
            businessId: bizId,
            email: loginEmail,
            name: staffRow?.name || meta.name || loginEmail.split('@')[0],
            role: (staffRow?.role || meta.role || 'Super Administrator') as any,
            branchId: staffRow?.branch_id || defaultBranch?.id || db.branches[0]?.id || 'br-hq-primary',
            phone: staffRow?.phone || meta.phone || (isPhone ? cleanId : ''),
            permissions: staffRow?.permissions || [
              'dashboard', 'sales', 'orders', 'payments', 'expenses',
              'products', 'inventory', 'customers', 'suppliers', 'reports',
              'scanner', 'staff', 'branches', 'audit', 'settings', 'discounts'
            ],
            active: staffRow ? staffRow.active !== false : true,
            authProvider: 'supabase',
            supabaseUid: authData.user.id,
            createdAt: staffRow?.created_at || authData.user.created_at || new Date().toISOString(),
            lastLoginAt: new Date().toISOString()
          };
          db.users.push(targetUser);
        } else {
          targetUser.supabaseUid = authData.user.id;
          targetUser.authProvider = 'supabase';
          targetUser.lastLoginAt = new Date().toISOString();
        }

        if (targetUser.active === false) {
          return {
            status: 403,
            success: false,
            error: 'Staff account is inactive. Please contact your Super Administrator.',
            errorCode: 'ACCOUNT_INACTIVE'
          };
        }

        // Securely cache password hash for rapid cross-device verification
        targetUser.password = hashServerPassword(rawPass);
        savePersistentDatabase(db, `Supabase staff login: ${targetUser.email}`);

        const { password: _p, ...sanitizedUser } = targetUser;
        const token = authData.session?.access_token || `tok_${crypto.randomBytes(24).toString('hex')}`;
        const bizId = targetUser.businessId || 'biz-default';
        const businessSettings = (db as any).businessSettingsMap?.[bizId] || null;
        const userBranches = db.branches.filter(b => (b.businessId || 'biz-default') === bizId);

        return {
          status: 200,
          success: true,
          user: sanitizedUser,
          businessSettings,
          branches: userBranches,
          token
        };
      }
    } catch (e: any) {
      console.warn('[ServerAuth] Supabase authentication exception:', e?.message || e);
    }
  }

  return {
    status: 401,
    success: false,
    error: 'Invalid email/username or password',
    errorCode: 'INVALID_CREDENTIALS'
  };
}

/**
 * Register a new business owner authoritatively on the server.
 * Creates the user, default branch, business settings, and initial audit log.
 * Guarantees that the new business and user account exist persistently on disk.
 */
export function registerServerUser(data: {
  fullName: string;
  businessName: string;
  phone: string;
  email: string;
  password: string;
  country?: string;
}): {
  status: number;
  success: boolean;
  user?: Omit<User, 'password'>;
  branch?: Branch;
  settings?: BusinessSettings;
  token?: string;
  requiresVerification?: boolean;
  error?: string;
  errorCode?: string;
} {
  const cleanEmail = (data.email || '').trim().toLowerCase();
  const cleanPass = (data.password || '').trim();
  const cleanName = (data.fullName || '').trim();
  const cleanBusiness = (data.businessName || '').trim();
  const cleanPhone = (data.phone || '').trim();
  const cleanCountry = (data.country || '').trim() || 'Tanzania';

  if (!cleanName || !cleanBusiness || !cleanEmail || !cleanPhone || !cleanPass) {
    return {
      status: 400,
      success: false,
      error: 'Please fill in all required fields.',
      errorCode: 'INVALID_INPUT'
    };
  }

  if (cleanPass.length < 6) {
    return {
      status: 400,
      success: false,
      error: 'Password must be at least 6 characters.',
      errorCode: 'WEAK_PASSWORD'
    };
  }

  const db = loadPersistentDatabase();

  // Enforce unique email check globally across all user accounts
  const existingUser = db.users.find(u => (u.email || '').trim().toLowerCase() === cleanEmail);
  if (existingUser) {
    return {
      status: 409,
      success: false,
      error: 'This email address is already registered. Please use a different email address.',
      errorCode: 'EMAIL_ALREADY_REGISTERED'
    };
  }

  // Generate canonical IDs
  const salt = crypto.randomBytes(16);
  const combined = Buffer.concat([salt, Buffer.from(cleanPass, 'utf-8')]);
  const hashHex = crypto.createHash('sha256').update(combined).digest('hex');
  const hashedPassword = `sha256$${salt.toString('hex')}$${hashHex}`;

  const idSuffix = Date.now().toString(36);
  const randomSuffix = crypto.randomBytes(3).toString('hex');
  const newBusinessId = `biz-${idSuffix}-${randomSuffix}`;
  const newUserId = `owner-${idSuffix}-${randomSuffix}`;
  const defaultBranchId = `br-hq-${randomSuffix}`;

  const newBranch: Branch = {
    id: defaultBranchId,
    businessId: newBusinessId,
    name: `${cleanBusiness} (HQ)`,
    code: 'BR-HQ-01',
    city: 'Dar es Salaam',
    address: cleanCountry,
    phone: cleanPhone,
    managerName: cleanName,
    isHeadquarters: true,
    status: 'Active'
  };

  const newUser: User = {
    id: newUserId,
    businessId: newBusinessId,
    email: cleanEmail,
    name: cleanName,
    role: 'Super Administrator',
    branchId: defaultBranchId,
    phone: cleanPhone,
    password: hashedPassword,
    permissions: [
      'dashboard', 'sales', 'orders', 'payments', 'expenses',
      'products', 'inventory', 'customers', 'suppliers', 'reports',
      'scanner', 'staff', 'branches', 'audit', 'settings', 'discounts'
    ],
    active: true,
    emailVerified: true,
    authProvider: 'cloud',
    createdAt: new Date().toISOString(),
    lastLoginAt: new Date().toISOString()
  };

  const newBizSettings: BusinessSettings = {
    ...defaultSettings,
    businessId: newBusinessId,
    businessName: cleanBusiness,
    businessEmail: cleanEmail,
    businessPhone: cleanPhone,
    businessAddress: cleanCountry,
    country: cleanCountry
  };

  db.users.push(newUser);
  db.branches.push(newBranch);
  (db as any).businessSettingsMap = {
    ...((db as any).businessSettingsMap || {}),
    [newBusinessId]: newBizSettings
  };

  db.auditLogs.unshift({
    id: `aud-${Date.now()}`,
    user: cleanName,
    action: 'REGISTER',
    module: 'Auth',
    recordId: newUserId,
    description: `New business owner registered: ${cleanName} for ${cleanBusiness}`,
    timestamp: new Date().toISOString(),
    ip: '127.0.0.1'
  });

  savePersistentDatabase(db, `Registered business owner: ${cleanEmail}`);

  const token = `tok_${crypto.randomBytes(24).toString('hex')}`;
  const { password: _p, ...sanitizedUser } = newUser;

  return {
    status: 201,
    success: true,
    user: sanitizedUser,
    branch: newBranch,
    settings: newBizSettings,
    token,
    requiresVerification: false
  };
}

/**
 * Verify user session by ID
 */
export function verifyServerSession(userId: string): {
  status: number;
  success: boolean;
  user?: Omit<User, 'password'>;
  error?: string;
} {
  if (!userId) {
    return { status: 400, success: false, error: 'User ID is required' };
  }
  const db = loadPersistentDatabase();
  const matchedUser = db.users.find(u => u.id === userId && u.active !== false);
  if (!matchedUser) {
    return { status: 401, success: false, error: 'Active session not found' };
  }
  const { password: _p, ...sanitizedUser } = matchedUser;
  return { status: 200, success: true, user: sanitizedUser };
}

export function isUserBlockedStatus(u: Partial<User> | null | undefined): boolean {
  if (!u) return true;
  if (u.active === false) return true;
  return u.status === 'Suspended' || u.status === 'Disabled' || u.status === 'Terminated' || u.status === 'Inactive';
}

export interface ServerActorResolution {
  user: User | null;
  blockedUser?: User | null;
  blockedReason?: string;
  blockedCode?: string;
  firebaseUid?: string;
  firebaseEmail?: string;
}

/**
 * Resolve server actor with explicit distinction between unauthenticated (401) and suspended/disabled/inactive (403).
 * Supports x-user-id / email identifiers, Supabase Bearer JWTs, and Firebase ID tokens.
 */
export async function resolveServerActorDetailed(
  db: ErpDatabase,
  opts: { userId?: string; email?: string; bearerToken?: string }
): Promise<ServerActorResolution> {
  const cleanId = (opts.userId || '').trim();
  const cleanEmail = (opts.email || '').trim().toLowerCase();

  const findAnyMatch = (idCandidate?: string, emailCandidate?: string): User | null => {
    const cid = (idCandidate || '').trim();
    const cem = (emailCandidate || '').trim().toLowerCase();
    if (!cid && !cem) return null;
    const match = db.users.find(u => {
      if (!u) return false;
      if (
        cid &&
        (u.id === cid ||
          u.uid === cid ||
          u.firebaseUid === cid ||
          u.supabaseUid === cid ||
          (u.username && u.username.toLowerCase() === cid.toLowerCase()))
      ) {
        return true;
      }
      if (cem && u.email && u.email.trim().toLowerCase() === cem) {
        return true;
      }
      return false;
    });
    return match || null;
  };

  const evaluateMatchedUser = (
    matched: User | null,
    extra?: { firebaseUid?: string; firebaseEmail?: string }
  ): ServerActorResolution => {
    if (!matched) {
      return { user: null, ...extra };
    }
    if (isUserBlockedStatus(matched)) {
      const statusLabel = matched.status && matched.status !== 'Active' ? matched.status : 'Inactive';
      return {
        user: null,
        blockedUser: matched,
        blockedReason:
          statusLabel === 'Suspended'
            ? 'This staff account has been suspended by the Super Administrator.'
            : statusLabel === 'Disabled'
            ? 'This staff account has been disabled by the Super Administrator.'
            : statusLabel === 'Terminated'
            ? 'This staff account has been permanently terminated.'
            : 'Staff account is inactive.',
        blockedCode: `ACCOUNT_${statusLabel.toUpperCase()}`,
        ...extra
      };
    }
    return { user: matched, ...extra };
  };

  const rawBearer = (opts.bearerToken || '').replace(/^Bearer\s+/i, '').trim();
  let firebaseUid: string | undefined;
  let firebaseEmail: string | undefined;

  if (rawBearer && !rawBearer.startsWith('tok_')) {
    const fbVerified = await verifyFirebaseIdToken(rawBearer);
    if (fbVerified) {
      firebaseUid = fbVerified.uid;
      firebaseEmail = fbVerified.email;
      const fbMatch = findAnyMatch(fbVerified.uid, fbVerified.email);
      if (fbMatch) {
        return evaluateMatchedUser(fbMatch, { firebaseUid, firebaseEmail });
      }
    }

    if (isServerSupabaseConfigured()) {
      try {
        const sbClient = getServerSupabaseClient();
        if (sbClient) {
          const { data, error } = await sbClient.auth.getUser(rawBearer);
          if (!error && data?.user) {
            const sbMatch = findAnyMatch(data.user.id, data.user.email || undefined);
            if (sbMatch) {
              return evaluateMatchedUser(sbMatch, { firebaseUid, firebaseEmail });
            }
          }
        }
      } catch {
        // Ignore invalid or expired Supabase bearer tokens
      }
    }
  }

  const direct = findAnyMatch(cleanId, cleanEmail);
  if (direct) {
    return evaluateMatchedUser(direct, { firebaseUid, firebaseEmail });
  }

  return { user: null, firebaseUid, firebaseEmail };
}

/**
 * Resolve an active server actor (Super Admin or Staff) from request identifiers or Bearer JWT.
 * Returns null if no matching active user is found or if account is blocked.
 */
export async function resolveServerActor(
  db: ErpDatabase,
  opts: { userId?: string; email?: string; bearerToken?: string }
): Promise<User | null> {
  const res = await resolveServerActorDetailed(db, opts);
  return res.user;
}

const DEFAULT_ROLE_SENSITIVE_ACTIONS: Record<string, PermissionAction[]> = {
  'Super Administrator': ['view', 'create', 'edit', 'delete', 'approve', 'export', 'print', 'manage'],
  'General Manager': ['view', 'create', 'edit', 'delete', 'approve', 'export', 'print', 'manage'],
  'Operations Manager': ['view', 'create', 'edit', 'approve', 'export', 'print'],
  'Inventory Manager': ['view', 'create', 'edit', 'export', 'print'],
  'Sales Manager': ['view', 'create', 'edit', 'approve', 'export', 'print'],
  Accountant: ['view', 'create', 'edit', 'approve', 'export', 'print'],
  'Human Resource Manager': ['view', 'create', 'edit', 'approve', 'export'],
  'Cashier / Sales Staff': ['view', 'create', 'print'],
  'Stock Keeper': ['view', 'create', 'edit'],
  'HR Staff': ['view', 'create', 'edit'],
  'Customer Support': ['view', 'create', 'edit'],
  Receptionist: ['view', 'create']
};

export function hasServerPermission(
  user: User | null | undefined,
  module: PermissionKey,
  action?: PermissionAction
): boolean {
  if (!user || isUserBlockedStatus(user)) return false;
  if (user.role === 'Super Administrator') return true;
  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  if (!perms.includes(module)) return false;
  if (!action) return true;

  const explicitActions = user.actionPermissions?.[module];
  if (Array.isArray(explicitActions)) {
    return explicitActions.includes(action);
  }
  const roleDefaults = DEFAULT_ROLE_SENSITIVE_ACTIONS[user.role];
  if (roleDefaults) {
    return roleDefaults.includes(action);
  }
  if (action === 'delete' || action === 'approve' || action === 'manage') {
    return false;
  }
  return true;
}

export function appendServerAuditLog(
  db: ErpDatabase,
  entry: Partial<AuditLogItem> & {
    action: string;
    module: string;
    recordId: string;
    description: string;
  }
): AuditLogItem {
  if (!db.auditLogs) db.auditLogs = [];
  const item: AuditLogItem = {
    id: entry.id || `aud-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    businessId: entry.businessId || entry.organizationId || 'biz-default',
    organizationId: entry.organizationId || entry.businessId || 'biz-default',
    branchId: entry.branchId,
    user: entry.user || entry.performedBy || 'System',
    performedBy: entry.performedBy || entry.user || 'System',
    performedByUid: entry.performedByUid,
    targetUser: entry.targetUser,
    targetUserUid: entry.targetUserUid,
    action: entry.action,
    module: entry.module,
    recordId: entry.recordId,
    description: entry.description,
    details: entry.details || entry.description,
    timestamp: entry.timestamp || new Date().toISOString(),
    ip: entry.ip || '127.0.0.1'
  };
  db.auditLogs.unshift(item);
  return item;
}

/**
 * Ensures the assigned branch exists in Supabase `public.branches` BEFORE creating/updating
 * a staff record referencing it, preventing foreign key (23503) failures or dropped branch links.
 */
async function ensureServerSupabaseBranch(
  supabase: any,
  businessId: string,
  branchId?: string,
  branchData?: Partial<Branch>
): Promise<boolean> {
  if (!supabase || !branchId) return false;
  const payload: Record<string, any> = {
    id: branchId,
    business_id: branchData?.businessId || businessId || 'biz-default',
    name: branchData?.name || 'Assigned Branch',
    code: branchData?.code || `BR-${branchId.slice(-4).toUpperCase()}`,
    address: branchData?.address || '',
    city: branchData?.city || '',
    phone: branchData?.phone || '',
    manager_name: branchData?.managerName || '',
    is_headquarters: Boolean(branchData?.isHeadquarters),
    status: branchData?.status || 'Active'
  };

  try {
    const working = { ...payload };
    for (let attempt = 0; attempt < 3; attempt++) {
      const { error } = await supabase.from('branches').upsert(working, { onConflict: 'id' });
      if (!error) return true;
      if (error.code === 'PGRST204') {
        const colMatch = (error.message || '').match(/Could not find the '([^']+)' column of 'branches'/i);
        if (colMatch?.[1] && colMatch[1] in working) {
          delete working[colMatch[1]];
          continue;
        }
      }
      console.warn('[StaffRegistration:Server] Branch pre-sync warning:', {
        branchId,
        code: error.code,
        message: error.message
      });
      return false;
    }
  } catch (e: any) {
    console.warn('[StaffRegistration:Server] Branch pre-sync exception:', e?.message || String(e));
  }
  return false;
}

/**
 * Authoritative Server-Side Staff Registration and Update
 * Enforces strict Global Unique Email Validation across ALL user roles.
 * Securely hashes passwords using cryptographic salt.
 * Guarantees ONE EMAIL = ONE ACCOUNT = ONE USER ID across entire database
 * and permanently preserves branch_id linkage across server DB & Supabase.
 */
export async function saveOrRegisterStaffUser(
  staffData: Partial<User> & { password?: string },
  adminUser: User,
  targetDb?: ErpDatabase,
  branchHint?: Partial<Branch>
): Promise<{
  status: number;
  success: boolean;
  user?: Omit<User, 'password'>;
  error?: string;
  errorCode?: string;
}> {
  if (!adminUser || adminUser.role !== 'Super Administrator') {
    return {
      status: 403,
      success: false,
      error: 'Access Denied: Only Super Administrators can register or manage staff accounts.',
      errorCode: 'UNAUTHORIZED'
    };
  }

  const cleanName = (staffData.name || '').trim();
  const rawEmail = (staffData.email || '').trim();
  const cleanEmail = rawEmail.toLowerCase();
  const cleanPhone = (staffData.phone || '').trim();
  const rawPassword = (staffData.password || '').trim();

  if (!cleanName && !staffData.id) {
    return {
      status: 400,
      success: false,
      error: 'Staff name and email are required.',
      errorCode: 'MISSING_FIELDS'
    };
  }

  if (!cleanEmail) {
    return {
      status: 400,
      success: false,
      error: 'Staff name and email are required.',
      errorCode: 'MISSING_FIELDS'
    };
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(cleanEmail)) {
    return {
      status: 400,
      success: false,
      error: 'Please enter a valid email address.',
      errorCode: 'INVALID_EMAIL_FORMAT'
    };
  }

  const db = targetDb || loadPersistentDatabase();

  // GLOBAL UNIQUE EMAIL VALIDATION:
  // Check whether this email is already registered to ANY user across ANY role
  const existingWithSameEmail = db.users.find(
    u => (u.email || '').trim().toLowerCase() === cleanEmail
  );

  const isNewStaff = !staffData.id;

  if (isNewStaff && existingWithSameEmail) {
    return {
      status: 409,
      success: false,
      error: 'This email address is already registered. Please use a different email address.',
      errorCode: 'EMAIL_ALREADY_REGISTERED'
    };
  }

  if (!isNewStaff && existingWithSameEmail && existingWithSameEmail.id !== staffData.id) {
    return {
      status: 409,
      success: false,
      error: 'This email address is already registered. Please use a different email address.',
      errorCode: 'EMAIL_ALREADY_REGISTERED'
    };
  }

  const currentBizId = staffData.businessId || adminUser.businessId || 'biz-default';
  const adminDisplayName = adminUser.name || adminUser.email || 'Super Administrator';
  const defaultBranch = db.branches.find(b => b.businessId === currentBizId) || db.branches[0];

  if (isNewStaff) {
    if (!rawPassword || rawPassword.length < 6) {
      return {
        status: 400,
        success: false,
        error: 'Password must be at least 6 characters.',
        errorCode: 'WEAK_PASSWORD'
      };
    }

    const hashedPassword = hashServerPassword(rawPassword);
    const newStaffId = staffData.id || staffData.uid || `staff-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
    const role = staffData.role || 'Cashier / Sales Staff';
    const permissions: PermissionKey[] = Array.isArray(staffData.permissions)
      ? staffData.permissions
      : (['dashboard', 'sales', 'orders'] as PermissionKey[]);

    const resolvedBranchId = staffData.branchId || defaultBranch?.id || 'br-main-hq';
    const assignedBranchObj =
      branchHint && branchHint.id === resolvedBranchId
        ? branchHint
        : db.branches.find(b => b.id === resolvedBranchId);

    const resolvedStatus = staffData.status || (staffData.active === false ? 'Inactive' : 'Active');
    const resolvedActive = staffData.status
      ? resolvedStatus === 'Active'
      : staffData.active !== undefined
      ? staffData.active
      : true;
    const nowIso = new Date().toISOString();

    const newStaff: User = {
      id: newStaffId,
      uid: staffData.uid || staffData.firebaseUid || newStaffId,
      firebaseUid: staffData.firebaseUid || staffData.uid,
      businessId: currentBizId,
      organizationId: staffData.organizationId || currentBizId,
      name: cleanName,
      email: cleanEmail,
      username: (staffData.username || cleanEmail.split('@')[0] || cleanName.toLowerCase().replace(/\s+/g, '')).trim().toLowerCase(),
      phone: cleanPhone,
      role,
      branchId: resolvedBranchId,
      department: staffData.department || 'Sales & Commercial Operations',
      jobTitle: staffData.jobTitle || role,
      status: resolvedStatus,
      active: resolvedActive,
      permissions,
      actionPermissions: staffData.actionPermissions || {},
      mustChangePassword: staffData.mustChangePassword !== undefined ? staffData.mustChangePassword : true,
      password: hashedPassword,
      createdBy: staffData.createdBy || adminUser.uid || adminUser.firebaseUid || adminUser.id,
      createdAt: nowIso,
      updatedAt: nowIso,
      lastLoginAt: undefined,
      authProvider: staffData.firebaseUid || staffData.uid ? 'firebase' : staffData.authProvider
    };

    // Provision Supabase Auth user on server if service_role admin key is available
    let serverAuthUid: string | undefined = staffData.supabaseUid;
    if (isSupabaseAdminConfigured()) {
      const adminClient = getSupabaseAdminClient();
      if (adminClient) {
        try {
          const { data: createdAuth, error: createAuthErr } = await adminClient.auth.admin.createUser({
            email: cleanEmail,
            password: rawPassword,
            email_confirm: true,
            user_metadata: {
              name: cleanName,
              role,
              branch_id: newStaff.branchId,
              business_id: currentBizId
            }
          });
          if (!createAuthErr && createdAuth?.user?.id) {
            serverAuthUid = createdAuth.user.id;
          } else if (createAuthErr && (createAuthErr.message || '').toLowerCase().includes('already')) {
            const { data: listData } = await adminClient.auth.admin.listUsers({ perPage: 1000 });
            const existingAuth = listData?.users?.find(u => (u.email || '').toLowerCase() === cleanEmail);
            if (existingAuth) {
              serverAuthUid = existingAuth.id;
              await adminClient.auth.admin.updateUserById(existingAuth.id, {
                password: rawPassword,
                email_confirm: true,
                user_metadata: {
                  name: cleanName,
                  role,
                  branch_id: newStaff.branchId,
                  business_id: currentBizId
                }
              });
            }
          }
          if (serverAuthUid) {
            newStaff.supabaseUid = serverAuthUid;
            newStaff.authProvider = newStaff.firebaseUid ? 'firebase' : 'supabase';
          }
        } catch (authAdminErr: any) {
          console.warn('[StaffRegistration:Server] Supabase admin auth provisioning note:', authAdminErr?.message || authAdminErr);
        }
      }
    }

    db.users.push(newStaff);

    appendServerAuditLog(db, {
      businessId: currentBizId,
      organizationId: newStaff.organizationId || currentBizId,
      branchId: newStaff.branchId,
      user: adminDisplayName,
      performedBy: adminDisplayName,
      performedByUid: adminUser.uid || adminUser.firebaseUid || adminUser.id,
      targetUser: `${newStaff.name} (${newStaff.email})`,
      targetUserUid: newStaff.uid || newStaff.firebaseUid || newStaff.id,
      action: 'STAFF_REGISTERED',
      module: 'Staff Management',
      recordId: newStaff.id,
      description: `Super Admin ${adminDisplayName} registered new staff member ${newStaff.name} (${newStaff.email}) with role ${newStaff.role} assigned to branch ${assignedBranchObj?.name || newStaff.branchId}`,
      timestamp: nowIso,
      ip: '127.0.0.1'
    });

    const savedToDisk = savePersistentDatabase(db, `Registered staff: ${newStaff.email}`);
    if (!savedToDisk) {
      console.error('[StaffRegistration:Server] Failed to persist new staff record to disk database', {
        staffId: newStaff.id,
        email: newStaff.email,
        businessId: currentBizId,
        dbFilePath: getDbFilePath()
      });
    }

    // Sync with Supabase if configured (prefer service_role admin client on server to avoid anon RLS blocks)
    if (isServerSupabaseConfigured() || isSupabaseAdminConfigured()) {
      const usingServiceRole = isSupabaseAdminConfigured();
      const supabase = (usingServiceRole ? getSupabaseAdminClient() : null) || getServerSupabaseClient();
      if (supabase) {
        // Ensure assigned branch exists in Supabase first so branch_id FK is always preserved
        await ensureServerSupabaseBranch(supabase, currentBizId, newStaff.branchId, assignedBranchObj);

        const staffRow: Record<string, any> = {
          id: newStaff.id,
          ...(serverAuthUid ? { user_id: serverAuthUid } : {}),
          business_id: currentBizId,
          name: newStaff.name,
          email: newStaff.email,
          phone: newStaff.phone,
          role: newStaff.role,
          branch_id: newStaff.branchId || null,
          permissions: newStaff.permissions,
          active: newStaff.active,
          created_at: newStaff.createdAt
        };
        try {
          const { error: sbErr } = await supabase.from('staff').upsert(staffRow);
          if (sbErr) {
            console.error('[StaffRegistration:Server] Supabase staff upsert failed', {
              staffId: newStaff.id,
              email: newStaff.email,
              businessId: currentBizId,
              branchId: staffRow.branch_id,
              clientMode: usingServiceRole ? 'service_role' : 'anon',
              postgresCode: sbErr.code,
              message: sbErr.message,
              details: sbErr.details,
              hint: sbErr.hint
            });

            if (sbErr.code === '23503' && staffRow.branch_id) {
              // Ensure branch exists and retry WITH branch_id intact (never clear branch_id to null!)
              await ensureServerSupabaseBranch(supabase, currentBizId, staffRow.branch_id, assignedBranchObj);
              const { error: retryErr } = await supabase.from('staff').upsert(staffRow);
              if (retryErr) {
                console.error('[StaffRegistration:Server] Supabase staff upsert retry (preserving branch_id) failed', {
                  staffId: newStaff.id,
                  branchId: staffRow.branch_id,
                  postgresCode: retryErr.code,
                  message: retryErr.message
                });
              } else {
                console.info('[StaffRegistration:Server] Supabase staff upsert succeeded after ensuring branch exists', {
                  staffId: newStaff.id,
                  branchId: staffRow.branch_id
                });
              }
            } else if (sbErr.code === 'PGRST204') {
              const colMatch = (sbErr.message || '').match(/Could not find the '([^']+)' column of 'staff'/i);
              if (colMatch?.[1]) {
                const fallbackRow: Record<string, any> = { ...staffRow };
                delete fallbackRow[colMatch[1]];
                const { error: retryErr } = await supabase.from('staff').upsert(fallbackRow);
                if (retryErr) {
                  console.error('[StaffRegistration:Server] Supabase staff upsert retry after omitting missing column failed', {
                    staffId: newStaff.id,
                    omittedColumn: colMatch[1],
                    postgresCode: retryErr.code,
                    message: retryErr.message
                  });
                } else {
                  console.info('[StaffRegistration:Server] Supabase staff upsert succeeded after omitting unmigrated column', {
                    staffId: newStaff.id,
                    omittedColumn: colMatch[1]
                  });
                }
              }
            }
          }
        } catch (e: any) {
          console.error('[StaffRegistration:Server] Unexpected exception syncing staff to Supabase:', {
            staffId: newStaff.id,
            email: newStaff.email,
            error: e?.message || String(e)
          });
        }
      }
    }

    const { password: _p, ...sanitized } = newStaff;
    return {
      status: 201,
      success: true,
      user: sanitized
    };
  } else {
    const staffIdx = db.users.findIndex(u => u.id === staffData.id);
    if (staffIdx < 0) {
      return {
        status: 404,
        success: false,
        error: 'Staff account not found.',
        errorCode: 'STAFF_NOT_FOUND'
      };
    }

    const existingStaff = db.users[staffIdx];
    if (
      adminUser.businessId &&
      adminUser.businessId !== 'biz-default' &&
      existingStaff.businessId &&
      existingStaff.businessId !== adminUser.businessId
    ) {
      return {
        status: 403,
        success: false,
        error: 'Access Denied: Cannot manage staff records for another organization.',
        errorCode: 'CROSS_ORG_FORBIDDEN'
      };
    }

    const role = staffData.role || existingStaff.role;
    const permissions = staffData.permissions !== undefined ? staffData.permissions : existingStaff.permissions;

    let updatedPassword = existingStaff.password;
    if (rawPassword && rawPassword.length >= 6) {
      if (isPasswordHash(rawPassword)) {
        updatedPassword = rawPassword;
      } else {
        updatedPassword = hashServerPassword(rawPassword);
      }
    }

    const resolvedBranchId = staffData.branchId || existingStaff.branchId;
    const assignedBranchObj =
      branchHint && branchHint.id === resolvedBranchId
        ? branchHint
        : db.branches.find(b => b.id === resolvedBranchId);

    const nextStatus = staffData.status || existingStaff.status || (staffData.active === false ? 'Inactive' : 'Active');
    const nextActive = staffData.status
      ? nextStatus === 'Active'
      : staffData.active !== undefined
      ? staffData.active
      : existingStaff.active;
    const nowIso = new Date().toISOString();

    const updatedStaff: User = {
      ...existingStaff,
      uid: staffData.uid || existingStaff.uid || staffData.firebaseUid || existingStaff.firebaseUid || existingStaff.id,
      firebaseUid: staffData.firebaseUid || existingStaff.firebaseUid,
      organizationId: staffData.organizationId || existingStaff.organizationId || existingStaff.businessId || currentBizId,
      name: cleanName || existingStaff.name,
      email: cleanEmail,
      username: (staffData.username || existingStaff.username || cleanEmail.split('@')[0]).trim().toLowerCase(),
      phone: cleanPhone || existingStaff.phone,
      role,
      branchId: resolvedBranchId,
      department: staffData.department || existingStaff.department,
      jobTitle: staffData.jobTitle || existingStaff.jobTitle,
      status: nextStatus,
      active: nextActive,
      permissions,
      actionPermissions: staffData.actionPermissions || existingStaff.actionPermissions,
      mustChangePassword: staffData.mustChangePassword !== undefined ? staffData.mustChangePassword : existingStaff.mustChangePassword,
      password: updatedPassword,
      updatedAt: nowIso
    };

    db.users[staffIdx] = updatedStaff;

    appendServerAuditLog(db, {
      businessId: existingStaff.businessId || currentBizId,
      organizationId: updatedStaff.organizationId || existingStaff.businessId || currentBizId,
      branchId: updatedStaff.branchId,
      user: adminDisplayName,
      performedBy: adminDisplayName,
      performedByUid: adminUser.uid || adminUser.firebaseUid || adminUser.id,
      targetUser: `${updatedStaff.name} (${updatedStaff.email})`,
      targetUserUid: updatedStaff.uid || updatedStaff.firebaseUid || updatedStaff.id,
      action: 'STAFF_UPDATED',
      module: 'Staff Management',
      recordId: updatedStaff.id,
      description: `Super Admin ${adminDisplayName} updated staff ${updatedStaff.name} (${updatedStaff.email}) — Branch: ${assignedBranchObj?.name || updatedStaff.branchId || 'Unassigned'}`,
      timestamp: nowIso,
      ip: '127.0.0.1'
    });

    const savedToDisk = savePersistentDatabase(db, `Updated staff: ${updatedStaff.email}`);
    if (!savedToDisk) {
      console.error('[StaffRegistration:Server] Failed to persist updated staff record to disk database', {
        staffId: updatedStaff.id,
        email: updatedStaff.email,
        businessId: updatedStaff.businessId,
        dbFilePath: getDbFilePath()
      });
    }

    if (rawPassword && rawPassword.length >= 6 && !isPasswordHash(rawPassword) && isSupabaseAdminConfigured()) {
      const adminClient = getSupabaseAdminClient();
      if (adminClient) {
        try {
          let targetAuthUid = updatedStaff.supabaseUid;
          if (!targetAuthUid) {
            const { data: listData } = await adminClient.auth.admin.listUsers({ perPage: 1000 });
            const matchedAuth = listData?.users?.find(u => (u.email || '').toLowerCase() === updatedStaff.email.toLowerCase());
            targetAuthUid = matchedAuth?.id;
          }
          if (targetAuthUid) {
            await adminClient.auth.admin.updateUserById(targetAuthUid, {
              password: rawPassword,
              email_confirm: true,
              user_metadata: {
                name: updatedStaff.name,
                role: updatedStaff.role,
                branch_id: updatedStaff.branchId,
                business_id: updatedStaff.businessId || currentBizId
              }
            });
            updatedStaff.supabaseUid = targetAuthUid;
          }
        } catch (authErr: any) {
          console.warn('[StaffRegistration:Server] Supabase admin password sync note:', authErr?.message || authErr);
        }
      }
    }

    if (isServerSupabaseConfigured() || isSupabaseAdminConfigured()) {
      const usingServiceRole = isSupabaseAdminConfigured();
      const supabase = (usingServiceRole ? getSupabaseAdminClient() : null) || getServerSupabaseClient();
      if (supabase) {
        const staffBizId = updatedStaff.businessId || currentBizId;
        await ensureServerSupabaseBranch(supabase, staffBizId, updatedStaff.branchId, assignedBranchObj);

        const updatePayload = {
          name: updatedStaff.name,
          email: updatedStaff.email,
          phone: updatedStaff.phone,
          role: updatedStaff.role,
          branch_id: updatedStaff.branchId || null,
          permissions: updatedStaff.permissions,
          active: updatedStaff.active
        };

        try {
          const { error: sbErr } = await supabase
            .from('staff')
            .update(updatePayload)
            .eq('id', updatedStaff.id);
          if (sbErr) {
            console.warn('[StaffRegistration:Server] Supabase staff update warning', {
              staffId: updatedStaff.id,
              branchId: updatePayload.branch_id,
              clientMode: usingServiceRole ? 'service_role' : 'anon',
              postgresCode: sbErr.code,
              message: sbErr.message
            });
            if (sbErr.code === '23503' && updatePayload.branch_id) {
              await ensureServerSupabaseBranch(supabase, staffBizId, updatePayload.branch_id, assignedBranchObj);
              await supabase.from('staff').update(updatePayload).eq('id', updatedStaff.id);
            }
          }
        } catch (e: any) {
          console.warn('[StaffRegistration:Server] Supabase staff update exception:', e?.message || String(e));
        }
      }
    }

    const { password: _p, ...sanitized } = updatedStaff;
    return {
      status: 200,
      success: true,
      user: sanitized
    };
  }
}

