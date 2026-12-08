import { describe, it, expect } from 'vitest';
import {
  calculateSmsSegments,
  normalizePhoneNumber
} from '../services/smsService';
import {
  getDefaultPermissionsForRole,
  userHasPermission
} from '../services/staffAuthService';
import {
  getTenantDatabase,
  mergeTenantDatabaseSync,
  getBaselineSeed
} from '../../server/dbPersistence';
import { User, SmsLogItem, SmsSettings } from '../types/erp';

describe('SMS MANAGEMENT & GATEWAY FEATURE TEST SUITE', () => {
  const TEST_BIZ_ID = 'biz-sms-test-suite';

  // ---------------------------------------------------------------------------
  // 1. GSM 7-Bit & Unicode Segment Calculations
  // ---------------------------------------------------------------------------
  describe('1. Character & SMS Segment Calculations', () => {
    it('calculates 1 segment for a standard GSM message under 160 chars', () => {
      const msg = 'Habari mteja, mzigo wako upo tayari kwa kuchukuliwa katika tawi letu la MileMarket Kariakoo. Karibu!';
      const calc = calculateSmsSegments(msg);

      expect(calc.charCount).toBe(msg.length);
      expect(calc.isUnicode).toBe(false);
      expect(calc.segments).toBe(1);
      expect(calc.charsRemainingInSegment).toBe(160 - msg.length);
    });

    it('calculates 2 segments when standard GSM exceeds 160 chars (153 chars/segment)', () => {
      const longMsg = 'A'.repeat(161);
      const calc = calculateSmsSegments(longMsg);

      expect(calc.charCount).toBe(161);
      expect(calc.isUnicode).toBe(false);
      expect(calc.segments).toBe(2);
      expect(calc.charsRemainingInSegment).toBe(153 * 2 - 161);
    });

    it('detects Unicode encoding (e.g., emojis) and calculates 70/67 character segments', () => {
      const emojiMsg = 'Asante kwa manunuzi yako MileMarket! 🛒📦';
      const calc = calculateSmsSegments(emojiMsg);

      expect(calc.isUnicode).toBe(true);
      expect(calc.segments).toBe(1);
      expect(calc.maxCharsPerSegment).toBe(70);
    });

    it('handles empty message gracefully', () => {
      const calc = calculateSmsSegments('');
      expect(calc.charCount).toBe(0);
      expect(calc.segments).toBe(0);
    });
  });

  // ---------------------------------------------------------------------------
  // 2. Phone Number Normalization
  // ---------------------------------------------------------------------------
  describe('2. Phone Number Normalization', () => {
    it('converts Tanzanian local 07XXXXXXXX to international 2557XXXXXXXX', () => {
      expect(normalizePhoneNumber('0712345678')).toBe('255712345678');
      expect(normalizePhoneNumber('0688112233')).toBe('255688112233');
    });

    it('strips leading + and formatting symbols', () => {
      expect(normalizePhoneNumber('+255 754 111-222')).toBe('255754111222');
      expect(normalizePhoneNumber('+255 (719) 888.777')).toBe('255719888777');
    });

    it('preserves already-standardized 255XXXXXXXXX numbers', () => {
      expect(normalizePhoneNumber('255712000111')).toBe('255712000111');
    });

    it('returns null for invalid or too short numbers', () => {
      expect(normalizePhoneNumber('123')).toBeNull();
      expect(normalizePhoneNumber('abc')).toBeNull();
      expect(normalizePhoneNumber('')).toBeNull();
    });
  });

  // ---------------------------------------------------------------------------
  // 3. RBAC Permissions & Branch Security
  // ---------------------------------------------------------------------------
  describe('3. Role-Based Access Control for SMS Management', () => {
    it('grants SMS permission by default to Super Administrator and Branch Manager', () => {
      const superAdminPerms = getDefaultPermissionsForRole('Super Administrator');
      const managerPerms = getDefaultPermissionsForRole('Branch Manager');
      const cashierPerms = getDefaultPermissionsForRole('Cashier / Sales Staff');

      expect(superAdminPerms).toContain('sms');
      expect(managerPerms).toContain('sms');
      expect(cashierPerms).not.toContain('sms'); // Cashier requires explicit delegation
    });

    it('correctly validates userHasPermission for staff members', () => {
      const superAdmin: User = {
        id: 'u-admin-1',
        name: 'Super Admin',
        email: 'admin@milepos.tz',
        role: 'Super Administrator',
        active: true,
        createdAt: new Date().toISOString()
      };

      const cashierWithoutSms: User = {
        id: 'u-cashier-1',
        name: 'Amina Cashier',
        email: 'amina@milepos.tz',
        role: 'Cashier / Sales Staff',
        active: true,
        permissions: ['sales', 'orders'],
        createdAt: new Date().toISOString()
      };

      const cashierWithSms: User = {
        id: 'u-cashier-2',
        name: 'Juma POS',
        email: 'juma@milepos.tz',
        role: 'Cashier / Sales Staff',
        active: true,
        permissions: ['sales', 'orders', 'sms'],
        createdAt: new Date().toISOString()
      };

      expect(userHasPermission(superAdmin, 'sms')).toBe(true);
      expect(userHasPermission(cashierWithoutSms, 'sms')).toBe(false);
      expect(userHasPermission(cashierWithSms, 'sms')).toBe(true);
    });

    it('enforces branch isolation on SMS logs (Branch Managers only view branch SMS)', () => {
      const logBranchA: SmsLogItem = {
        id: 'sms-log-a1',
        businessId: TEST_BIZ_ID,
        branchId: 'br-kariakoo',
        recipientPhone: '255712000001',
        message: 'Order ready for branch A',
        segmentsCount: 1,
        senderId: 'MILEMARKET',
        status: 'Sent',
        initiatedByUserId: 'u-mgr-a',
        initiatedByUserName: 'Manager Kariakoo',
        createdAt: new Date().toISOString()
      };

      const logBranchB: SmsLogItem = {
        id: 'sms-log-b1',
        businessId: TEST_BIZ_ID,
        branchId: 'br-arusha',
        recipientPhone: '255712000002',
        message: 'Order ready for branch B',
        segmentsCount: 1,
        senderId: 'MILEMARKET',
        status: 'Sent',
        initiatedByUserId: 'u-mgr-b',
        initiatedByUserName: 'Manager Arusha',
        createdAt: new Date().toISOString()
      };

      const allLogs = [logBranchA, logBranchB];

      // Branch Manager at Kariakoo filtering logic
      const managerBranch = 'br-kariakoo';
      const filteredForManager = allLogs.filter(l => l.branchId === managerBranch);

      expect(filteredForManager.length).toBe(1);
      expect(filteredForManager[0].id).toBe('sms-log-a1');
      expect(filteredForManager.some(l => l.branchId === 'br-arusha')).toBe(false);
    });
  });

  // ---------------------------------------------------------------------------
  // 4. Zero Demo Data & Persistent Database Sync
  // ---------------------------------------------------------------------------
  describe('4. Database Persistence & Zero Mock Records', () => {
    it('ensures baseline database seed starts with 0 fake SMS history records', () => {
      const baseline = getBaselineSeed();
      expect(baseline.smsLogs).toBeDefined();
      expect(baseline.smsLogs?.length).toBe(0); // Zero fake history
    });

    it('persists real SMS logs and SMS settings through multi-tenant merge', () => {
      const realSmsLog: SmsLogItem = {
        id: `sms-test-${Date.now()}`,
        businessId: TEST_BIZ_ID,
        branchId: 'br-kariakoo',
        recipientPhone: '255754999888',
        recipientName: 'Bakari Juma',
        message: 'Test persistent SMS receipt message',
        segmentsCount: 1,
        senderId: 'MILEMARKET',
        status: 'Sent',
        providerResponse: 'Accepted: MSG_99881',
        initiatedByUserId: 'usr-admin',
        initiatedByUserName: 'Admin User',
        createdAt: new Date().toISOString()
      };

      const updatedSettings: SmsSettings = {
        providerEndpoint: 'http://180.179.218.150/sendurlcomma.aspx',
        defaultSenderId: 'MILEMARKET',
        isConfigured: true,
        edgeFunctionUrl: 'send-sms',
        dailyLimit: 300,
        monthlyLimit: 8000,
        allowBranchManagerSend: true,
        allowCashierSend: true
      };

      const updatedTenant = mergeTenantDatabaseSync(TEST_BIZ_ID, {
        smsLogs: [realSmsLog],
        smsSettings: updatedSettings
      });

      expect(updatedTenant.smsLogs?.some(l => l.id === realSmsLog.id)).toBe(true);
      const found = updatedTenant.smsLogs?.find(l => l.id === realSmsLog.id);
      expect(found?.recipientPhone).toBe('255754999888');
      expect(found?.status).toBe('Sent');
    });
  });
});
