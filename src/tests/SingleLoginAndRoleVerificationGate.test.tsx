import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  verifyAccessCodeServerSide,
  resetAccessCodeRateLimits,
  checkRateLimit,
  recordFailedAttempt
} from '../../server/accessCodeVerifier';
import { getDefaultPermissionsForRole } from '../../api/_lib/firebaseAdmin';

describe('Single Login Page & Second Security Layer (Role Verification Gate)', () => {
  beforeEach(() => {
    resetAccessCodeRateLimits();
    vi.clearAllMocks();
  });

  describe('1. Access Code Verification Logic & Role Resolution', () => {
    it('verifies Super Admin access code for authorized Super Administrator and returns full privileges', () => {
      const res = verifyAccessCodeServerSide({
        accessCode: 'ADMIN-2026-NEXUS',
        caller: {
          uid: 'super-admin-uid-1',
          email: 'aminamohameditza@gmail.com',
          role: 'Super Administrator',
          isSuperAdmin: true
        },
        ip: '192.168.1.100'
      });

      expect(res.success).toBe(true);
      expect(res.status).toBe(200);
      expect(res.isSuperAdmin).toBe(true);
      expect(res.verifiedRole).toBe('Super Administrator');
      expect(res.permissions).toContain('staff');
      expect(res.permissions).toContain('branches');
      expect(res.permissions).toContain('settings');
      expect(res.permissions).toContain('audit');
      expect(res.permissions?.length).toBeGreaterThan(15);
      expect(res.actionPermissions?.['staff']).toContain('manage');
    });

    it('denies Super Admin access code when entered by unauthorized staff member', () => {
      const res = verifyAccessCodeServerSide({
        accessCode: 'ADMIN-2026-NEXUS',
        caller: {
          uid: 'cashier-uid-2',
          email: 'cashier.test@milemarket.co.tz',
          role: 'Cashier / Sales Staff',
          isSuperAdmin: false
        },
        ip: '192.168.1.101'
      });

      expect(res.success).toBe(false);
      expect(res.status).toBe(403);
      expect(res.errorCode).toBe('UNAUTHORIZED_ROLE_CODE');
      expect(res.error).toContain('reserved for Super Administrators');
    });

    it('verifies Staff access code and returns staff-specific permissions from database', () => {
      const res = verifyAccessCodeServerSide({
        accessCode: 'STAFF-2026-NEXUS',
        caller: {
          uid: 'staff-uid-3',
          email: 'inventory.clerk@milemarket.co.tz',
          role: 'Inventory Manager',
          isSuperAdmin: false
        },
        ip: '192.168.1.102'
      });

      expect(res.success).toBe(true);
      expect(res.status).toBe(200);
      expect(res.isSuperAdmin).toBe(false);
      expect(res.verifiedRole).toBe('Inventory Manager');
      expect(res.permissions).toContain('inventory');
      expect(res.permissions).toContain('products');
      // Staff should NOT receive settings or full staff management permissions
      expect(res.permissions).not.toContain('settings');
    });

    it('rejects invalid access code with attempts remaining counter', () => {
      const res = verifyAccessCodeServerSide({
        accessCode: 'WRONG-ACCESS-CODE-999',
        caller: {
          uid: 'test-user-4',
          email: 'staff@milemarket.co.tz'
        },
        ip: '192.168.1.103'
      });

      expect(res.success).toBe(false);
      expect(res.status).toBe(401);
      expect(res.errorCode).toBe('INVALID_ACCESS_CODE');
      expect(res.attemptsRemaining).toBe(4);
    });

    it('enforces rate limiting and locks out after 5 consecutive failed attempts', () => {
      const caller = {
        uid: 'attacker-uid-5',
        email: 'attacker@milemarket.co.tz'
      };
      const ip = '192.168.1.105';

      // 4 failed attempts
      for (let i = 0; i < 4; i++) {
        const attempt = verifyAccessCodeServerSide({
          accessCode: `BAD-CODE-${i}`,
          caller,
          ip
        });
        expect(attempt.success).toBe(false);
        expect(attempt.status).toBe(401);
      }

      // 5th failed attempt triggers lockout
      const fifthAttempt = verifyAccessCodeServerSide({
        accessCode: 'BAD-CODE-5',
        caller,
        ip
      });
      expect(fifthAttempt.success).toBe(false);
      expect(fifthAttempt.status).toBe(401);
      expect(fifthAttempt.attemptsRemaining).toBe(0);

      // 6th attempt is blocked with HTTP 429 RATE_LIMITED
      const blockedAttempt = verifyAccessCodeServerSide({
        accessCode: 'STAFF-2026-NEXUS',
        caller,
        ip
      });
      expect(blockedAttempt.success).toBe(false);
      expect(blockedAttempt.status).toBe(429);
      expect(blockedAttempt.errorCode).toBe('RATE_LIMITED');
      expect(blockedAttempt.retryAfterSeconds).toBeGreaterThan(0);
    });

    it('resets failed attempt counter upon successful access code verification', () => {
      const caller = {
        uid: 'staff-uid-6',
        email: 'staff.neema@milemarket.co.tz',
        role: 'Cashier / Sales Staff'
      };
      const ip = '192.168.1.106';

      // 2 failed attempts
      verifyAccessCodeServerSide({ accessCode: 'WRONG-1', caller, ip });
      verifyAccessCodeServerSide({ accessCode: 'WRONG-2', caller, ip });

      const rateBefore = checkRateLimit(caller.uid, ip);
      expect(rateBefore.attemptsRemaining).toBe(3);

      // Succeeded with correct staff code
      const goodRes = verifyAccessCodeServerSide({
        accessCode: 'STAFF-2026-NEXUS',
        caller,
        ip
      });
      expect(goodRes.success).toBe(true);

      // Counter should now be reset back to maximum attempts
      const rateAfter = checkRateLimit(caller.uid, ip);
      expect(rateAfter.attemptsRemaining).toBe(5);
    });
  });

  describe('2. Role Permission Hardening', () => {
    it('verifies default role permissions adhere to least-privilege matrix', () => {
      const cashierPerms = getDefaultPermissionsForRole('Cashier / Sales Staff');
      expect(cashierPerms).toContain('sales');
      expect(cashierPerms).toContain('orders');
      expect(cashierPerms).not.toContain('staff');
      expect(cashierPerms).not.toContain('settings');
      expect(cashierPerms).not.toContain('branches');

      const adminPerms = getDefaultPermissionsForRole('Super Administrator');
      expect(adminPerms).toContain('dashboard');
      expect(adminPerms).toContain('sales');
      expect(adminPerms).toContain('staff');
      expect(adminPerms).toContain('settings');
      expect(adminPerms).toContain('branches');
      expect(adminPerms).toContain('audit');
    });
  });
});
