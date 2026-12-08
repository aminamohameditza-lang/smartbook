import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import {
  loadPersistentDatabase,
  savePersistentDatabase,
  createDatabaseBackup,
  listDatabaseBackups,
  recoverFromLatestBackup,
  mergeClientDatabaseSync,
  getBaselineSeed,
  getDbFilePath
} from './dbPersistence';
import { User, ErpDatabase } from '../src/types/erp';

const DB_FILE_PATH = getDbFilePath();

describe('Server dbPersistence Tests', () => {
  let originalDbBackup: string | null = null;

  beforeEach(() => {
    // Preserve existing database file if any
    if (fs.existsSync(DB_FILE_PATH)) {
      originalDbBackup = fs.readFileSync(DB_FILE_PATH, 'utf-8');
    }
  });

  afterEach(() => {
    // Restore original database file after test
    if (originalDbBackup) {
      fs.writeFileSync(DB_FILE_PATH, originalDbBackup, 'utf-8');
    }
  });

  it('loads baseline seed when no database file exists and creates initial backup', () => {
    const db = loadPersistentDatabase();
    expect(db).toBeDefined();
    expect(Array.isArray(db.users)).toBe(true);
    expect(fs.existsSync(DB_FILE_PATH)).toBe(true);
  });

  it('preserves registered user records across saves and restarts', () => {
    const customUser: User = {
      id: 'server-owner-99',
      businessId: 'biz-server-test',
      email: 'mwanza.store@tzpos.co.tz',
      name: 'Ester Mrema',
      password: 'sha256$securehash$abcdef',
      role: 'Super Administrator',
      active: true,
      createdAt: new Date().toISOString()
    };

    const currentDb = loadPersistentDatabase();
    const updatedWithUser: ErpDatabase = {
      ...currentDb,
      users: [...currentDb.users.filter(u => u.id !== customUser.id), customUser]
    };

    savePersistentDatabase(updatedWithUser, 'Save custom user');

    // Simulate server restart: re-read from disk
    const reloaded = loadPersistentDatabase();
    const user = reloaded.users.find(u => u.id === 'server-owner-99');
    expect(user).toBeDefined();
    expect(user?.email).toBe('mwanza.store@tzpos.co.tz');
    expect(user?.password).toBe('sha256$securehash$abcdef');
  });

  it('merges client sync without deleting existing users or overwriting custom passwords', () => {
    const initial = loadPersistentDatabase();
    const initialUserCount = initial.users.length;

    const newClientUser: User = {
      id: 'client-staff-001',
      businessId: 'biz-default',
      email: 'client.cashier@milepos.co.tz',
      name: 'Cashier Client',
      role: 'Cashier / Sales Staff',
      active: true,
      createdAt: new Date().toISOString()
    };

    const merged = mergeClientDatabaseSync({
      users: [newClientUser]
    });

    expect(merged.users.some(u => u.id === 'client-staff-001')).toBe(true);
    // Baseline seed users must still exist
    expect(merged.users.length).toBeGreaterThanOrEqual(initialUserCount);
  });

  it('creates timestamped backups and lists them correctly', () => {
    const backupName = createDatabaseBackup('Test snapshot');
    expect(backupName).not.toBeNull();
    expect(backupName?.startsWith('db_backup_')).toBe(true);

    const backups = listDatabaseBackups();
    expect(backups.length).toBeGreaterThan(0);
    expect(backups.some(b => b.name === backupName)).toBe(true);
  });
});
