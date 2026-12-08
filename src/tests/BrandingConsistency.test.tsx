import { render } from '@testing-library/react';
import { screen } from '@testing-library/dom';
import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { ErpProvider } from '../context/ErpContext';
import { Sidebar } from '../components/common/Sidebar';
import { LoginScreen } from '../components/auth/LoginScreen';
import { CrdbStyleReceipt } from '../components/common/CrdbStyleReceipt';
import {
  getBaselineSeed,
  loadPersistentDatabase,
  savePersistentDatabase,
  getTenantDatabase,
  normalizeBusinessSettings
} from '../../server/dbPersistence';
import { generateReceiptSummaryText, getEmailShareData } from '../utils/receiptSharing';
import { buildVerificationEmail, buildPasswordResetEmail } from '../../server/emailService';

describe('milemarket & Smart Business Branding Consistency', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('1. Sets canonical baseline businessName to milemarket and normalizes legacy defaults without overwriting custom store names', () => {
    const seed = getBaselineSeed();
    expect(seed.settings.businessName).toBe('milemarket');

    // Legacy defaults are normalized cleanly
    expect(normalizeBusinessSettings({ ...seed.settings, businessName: 'MileMarket System (Kariakoo Store)' })?.businessName).toBe('milemarket');
    expect(normalizeBusinessSettings({ ...seed.settings, businessName: 'MileMarket Supermarket' })?.businessName).toBe('milemarket');
    expect(normalizeBusinessSettings({ ...seed.settings, businessName: 'MileMarket System' })?.businessName).toBe('milemarket');

    // Custom user-entered store names remain completely untouched
    expect(normalizeBusinessSettings({ ...seed.settings, businessName: 'Karibu Mart Electronics' })?.businessName).toBe('Karibu Mart Electronics');

    // Persisted legacy DB upgrades to milemarket on load and getTenantDatabase
    const legacyDb = {
      ...seed,
      settings: {
        ...seed.settings,
        businessId: 'biz-default',
        businessName: 'MileMarket System (Kariakoo Store)'
      },
      businessSettingsMap: {
        'biz-default': {
          ...seed.settings,
          businessId: 'biz-default',
          businessName: 'MileMarket System (Kariakoo Store)'
        },
        'biz-custom': {
          ...seed.settings,
          businessId: 'biz-custom',
          businessName: 'Zanzibar Spice Co.'
        }
      }
    };
    savePersistentDatabase(legacyDb as any, 'Legacy brand check');

    const loaded = loadPersistentDatabase();
    expect(loaded.settings.businessName).toBe('milemarket');
    expect((loaded as any).businessSettingsMap['biz-default'].businessName).toBe('milemarket');
    expect((loaded as any).businessSettingsMap['biz-custom'].businessName).toBe('Zanzibar Spice Co.');

    const defaultTenant = getTenantDatabase('biz-default');
    expect(defaultTenant.settings.businessName).toBe('milemarket');

    const customTenant = getTenantDatabase('biz-custom');
    expect(customTenant.settings.businessName).toBe('Zanzibar Spice Co.');
  });

  it('2. Updates HTML title, meta tags, and PWA manifest to milemarket - Smart Business', () => {
    const indexHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf-8');
    expect(indexHtml).toContain('<title>milemarket - Smart Business</title>');
    expect(indexHtml).toContain('<meta property="og:title" content="milemarket - Smart Business" />');
    expect(indexHtml).toContain('<meta name="apple-mobile-web-app-title" content="milemarket" />');
    expect(indexHtml).not.toContain('Mile POS');
    expect(indexHtml).not.toContain('MileMarketSystem POS');

    const viteConfig = fs.readFileSync(path.resolve(process.cwd(), 'vite.config.ts'), 'utf-8');
    expect(viteConfig).toContain("name: 'milemarket - Smart Business'");
    expect(viteConfig).toContain("short_name: 'milemarket'");
    expect(viteConfig).not.toContain('Mile POS');
  });

  it('3. Renders LoginScreen and Sidebar with milemarket and Smart Business consistently', () => {
    const { container: loginContainer } = render(
      <ErpProvider>
        <LoginScreen />
      </ErpProvider>
    );
    const loginText = loginContainer.textContent || '';
    expect(loginText).toContain('milemarket');
    expect(loginText).toMatch(/smart business/i);
    expect(loginText).not.toContain('MileMarket System');
    expect(loginText).not.toContain('Kariakoo Store');

    const { container: sidebarContainer } = render(
      <ErpProvider>
        <Sidebar />
      </ErpProvider>
    );
    const sidebarText = sidebarContainer.textContent || '';
    expect(sidebarText).toContain('milemarket');
    expect(sidebarText).toContain('Smart Business');
    expect(sidebarText).not.toContain('MileMarket System');
    expect(sidebarText).not.toContain('Kariakoo Store');
  });

  it('4. Renders receipts, sharing templates, and system emails with milemarket & Smart Business', () => {
    const order: any = {
      id: 'ord-brand-001',
      number: 'INV-BRAND-001',
      branchId: 'br-main-hq',
      items: [{ productId: 'p1', name: 'Basmati Rice 5kg', price: 20000, quantity: 1 }],
      subtotal: 20000,
      discount: 0,
      tax: 3051,
      total: 20000,
      status: 'Completed',
      paymentStatus: 'Paid',
      paymentMethod: 'Cash',
      createdAt: '2026-11-19T10:00:00.000Z'
    };

    const { container: receiptContainer } = render(
      <CrdbStyleReceipt
        order={order}
        brand="store"
        language="en"
      />
    );
    expect(receiptContainer.textContent).toContain('milemarket');
    expect(receiptContainer.textContent).toContain('Smart Business');
    expect(receiptContainer.textContent).not.toContain('Mile POS');

    const summaryText = generateReceiptSummaryText(order, { language: 'en' });
    expect(summaryText).toContain('MILEMARKET');
    expect(summaryText).not.toContain('MILE POS');

    const emailShare = getEmailShareData(order, {});
    expect(emailShare.subject).toContain('milemarket');
    expect(emailShare.subject).not.toContain('Mile POS');

    const verifyEmail = buildVerificationEmail({
      name: 'Amina Mohamed',
      verificationUrl: 'https://example.com/verify',
      expiresInHours: 24
    });
    expect(verifyEmail.subject).toContain('milemarket Smart Business');
    expect(verifyEmail.html).toContain('milemarket · Smart Business');

    const resetEmail = buildPasswordResetEmail({
      name: 'Amina Mohamed',
      resetUrl: 'https://example.com/reset',
      expiresInMinutes: 30
    });
    expect(resetEmail.subject).toContain('milemarket Smart Business');
  });
});
