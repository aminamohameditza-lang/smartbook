/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as jspdfPkg from 'jspdf';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');
const DOCS_DIR = path.resolve(PROJECT_ROOT, 'public', 'docs');

const jsPDF = ((jspdfPkg as any).jsPDF || (jspdfPkg as any).default?.jsPDF || (jspdfPkg as any).default) as typeof jspdfPkg.jsPDF;

function ensureDocsDir(): void {
  if (!fs.existsSync(DOCS_DIR)) {
    fs.mkdirSync(DOCS_DIR, { recursive: true });
  }
}

interface VolumeDefinition {
  volumeNumber: number;
  filename: string;
  title: string;
  subtitle: string;
  description: string;
  overviewSections?: Array<{ title: string; paragraphs: string[] }>;
  files: string[];
}

function createPdfVolume(def: VolumeDefinition): string {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = 210;
  const pageHeight = 297;
  const margin = 14;
  const usableWidth = pageWidth - margin * 2;
  const usableHeight = pageHeight - margin * 2;

  // Colors
  const C_EMERALD = [0, 91, 58];
  const C_DARK = [23, 23, 23];
  const C_MUTED = [100, 116, 139];
  const C_LIGHT = [248, 250, 252];
  const C_BORDER = [226, 232, 240];
  const C_ACCENT = [22, 163, 74];

  // ==========================================
  // 1. Cover Page
  // ==========================================
  // Header bar
  doc.setFillColor(C_EMERALD[0], C_EMERALD[1], C_EMERALD[2]);
  doc.rect(0, 0, pageWidth, 8, 'F');

  // Decorative sidebar accent
  doc.setFillColor(C_EMERALD[0], C_EMERALD[1], C_EMERALD[2]);
  doc.rect(0, 0, 6, pageHeight, 'F');

  let y = 35;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(C_EMERALD[0], C_EMERALD[1], C_EMERALD[2]);
  doc.text(`MILEMARKET SYSTEM SPECIFICATION & ARCHITECTURAL RECORD`, margin + 6, y);

  y += 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.setTextColor(C_DARK[0], C_DARK[1], C_DARK[2]);
  doc.text(`Volume ${def.volumeNumber}`, margin + 6, y);

  y += 10;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(C_EMERALD[0], C_EMERALD[1], C_EMERALD[2]);
  doc.text(def.title, margin + 6, y);

  y += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(C_MUTED[0], C_MUTED[1], C_MUTED[2]);
  doc.text(def.subtitle, margin + 6, y);

  y += 8;
  doc.setDrawColor(C_BORDER[0], C_BORDER[1], C_BORDER[2]);
  doc.setLineWidth(0.5);
  doc.line(margin + 6, y, pageWidth - margin, y);

  y += 10;
  doc.setFillColor(C_LIGHT[0], C_LIGHT[1], C_LIGHT[2]);
  doc.roundedRect(margin + 6, y, usableWidth - 6, 32, 2, 2, 'F');
  doc.setDrawColor(C_BORDER[0], C_BORDER[1], C_BORDER[2]);
  doc.roundedRect(margin + 6, y, usableWidth - 6, 32, 2, 2, 'S');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(C_EMERALD[0], C_EMERALD[1], C_EMERALD[2]);
  doc.text('SYSTEM METADATA & REPOSITORY SUMMARY', margin + 10, y + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(C_DARK[0], C_DARK[1], C_DARK[2]);
  doc.text(`Target Application: MileMarket BMS (Tanzania Retail & Wholesale ERP)`, margin + 10, y + 12);
  doc.text(`Architecture: React 19 SPA + Node.js Express + Supabase Postgres + Local JSON Store`, margin + 10, y + 17);
  doc.text(`Reporting Scope: Africa/Dar_es_Salaam (UTC+3) · Currency: Tanzanian Shillings (TZS)`, margin + 10, y + 22);
  doc.text(`Covered Source Files in this Volume: ${def.files.length} full source files`, margin + 10, y + 27);

  y += 42;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(C_DARK[0], C_DARK[1], C_DARK[2]);
  doc.text('Volume Description & Scope', margin + 6, y);

  y += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(C_MUTED[0], C_MUTED[1], C_MUTED[2]);
  const descLines = doc.splitTextToSize(def.description, usableWidth - 10);
  doc.text(descLines, margin + 6, y);
  y += descLines.length * 4.5 + 8;

  // Table of Contents for this Volume
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(C_DARK[0], C_DARK[1], C_DARK[2]);
  doc.text('Table of Contents — Included Project Files', margin + 6, y);
  y += 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(C_DARK[0], C_DARK[1], C_DARK[2]);

  def.files.forEach((fileRelPath, idx) => {
    if (y > pageHeight - 25) {
      doc.addPage();
      y = 20;
    }
    const fullPath = path.resolve(PROJECT_ROOT, fileRelPath);
    let lineCount = 0;
    let sizeBytes = 0;
    if (fs.existsSync(fullPath)) {
      const stat = fs.statSync(fullPath);
      sizeBytes = stat.size;
      const content = fs.readFileSync(fullPath, 'utf-8');
      lineCount = content.split('\n').length;
    }

    const itemNum = String(idx + 1).padStart(2, '0');
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(C_EMERALD[0], C_EMERALD[1], C_EMERALD[2]);
    doc.text(`${itemNum}.`, margin + 6, y);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(C_DARK[0], C_DARK[1], C_DARK[2]);
    doc.text(fileRelPath, margin + 14, y);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(C_MUTED[0], C_MUTED[1], C_MUTED[2]);
    const metaStr = `${lineCount} lines · ${(sizeBytes / 1024).toFixed(1)} KB`;
    doc.text(metaStr, pageWidth - margin, y, { align: 'right' });

    y += 4.5;
  });

  // ==========================================
  // 2. Overview Sections (if any)
  // ==========================================
  if (def.overviewSections && def.overviewSections.length > 0) {
    def.overviewSections.forEach(section => {
      doc.addPage();
      let sy = 22;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.setTextColor(C_EMERALD[0], C_EMERALD[1], C_EMERALD[2]);
      doc.text(section.title, margin, sy);
      sy += 7;

      doc.setDrawColor(C_BORDER[0], C_BORDER[1], C_BORDER[2]);
      doc.setLineWidth(0.4);
      doc.line(margin, sy, pageWidth - margin, sy);
      sy += 6;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(C_DARK[0], C_DARK[1], C_DARK[2]);

      section.paragraphs.forEach(p => {
        const lines = doc.splitTextToSize(p, usableWidth);
        if (sy + lines.length * 4.5 > pageHeight - 20) {
          doc.addPage();
          sy = 22;
        }
        doc.text(lines, margin, sy);
        sy += lines.length * 4.5 + 4;
      });
    });
  }

  // ==========================================
  // 3. Full Source Code Listing for Each File
  // ==========================================
  def.files.forEach((fileRelPath) => {
    const fullPath = path.resolve(PROJECT_ROOT, fileRelPath);
    if (!fs.existsSync(fullPath)) return;

    doc.addPage();
    let cy = 20;

    // File Header Banner
    doc.setFillColor(C_LIGHT[0], C_LIGHT[1], C_LIGHT[2]);
    doc.roundedRect(margin, cy, usableWidth, 12, 1.5, 1.5, 'F');
    doc.setDrawColor(C_BORDER[0], C_BORDER[1], C_BORDER[2]);
    doc.setLineWidth(0.3);
    doc.roundedRect(margin, cy, usableWidth, 12, 1.5, 1.5, 'S');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(C_EMERALD[0], C_EMERALD[1], C_EMERALD[2]);
    doc.text(`FILE: ${fileRelPath}`, margin + 4, cy + 5);

    const stat = fs.statSync(fullPath);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(C_MUTED[0], C_MUTED[1], C_MUTED[2]);
    doc.text(`Size: ${stat.size} bytes · Modified: ${stat.mtime.toISOString().slice(0, 10)}`, margin + 4, cy + 9.5);

    cy += 16;

    // Read file source code
    const rawContent = fs.readFileSync(fullPath, 'utf-8');
    const sourceLines = rawContent.split('\n');

    doc.setFont('courier', 'normal');
    doc.setFontSize(6.5);
    const lineHeight = 3.2;

    sourceLines.forEach((line, lineIdx) => {
      if (cy > pageHeight - 16) {
        doc.addPage();
        cy = 20;

        // Continuation Header
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(7);
        doc.setTextColor(C_MUTED[0], C_MUTED[1], C_MUTED[2]);
        doc.text(`Continuing: ${fileRelPath} (from line ${lineIdx + 1})`, margin, cy - 4);
        doc.line(margin, cy - 2, pageWidth - margin, cy - 2);

        doc.setFont('courier', 'normal');
        doc.setFontSize(6.5);
      }

      // Line number gutter
      const lineNumStr = String(lineIdx + 1).padStart(4, ' ');
      doc.setTextColor(C_MUTED[0], C_MUTED[1], C_MUTED[2]);
      doc.text(lineNumStr, margin, cy);

      // Code text (truncate or wrap if > 105 chars to avoid page overflow)
      doc.setTextColor(C_DARK[0], C_DARK[1], C_DARK[2]);
      const sanitized = line.replace(/\t/g, '  ');
      const maxChars = 105;
      if (sanitized.length > maxChars) {
        doc.text(sanitized.slice(0, maxChars), margin + 11, cy);
        cy += lineHeight;
        doc.setTextColor(C_MUTED[0], C_MUTED[1], C_MUTED[2]);
        doc.text('    ↳', margin, cy);
        doc.setTextColor(C_DARK[0], C_DARK[1], C_DARK[2]);
        doc.text(sanitized.slice(maxChars, maxChars * 2), margin + 11, cy);
      } else {
        doc.text(sanitized, margin + 11, cy);
      }

      cy += lineHeight;
    });
  });

  // ==========================================
  // Running Header and Footer on All Pages
  // ==========================================
  const totalPages = (doc as any).internal.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(C_MUTED[0], C_MUTED[1], C_MUTED[2]);

    if (p > 1) {
      // Top Running Header
      doc.text(
        `MileMarket POS · System Architecture & Complete Source Record · Vol. ${def.volumeNumber}`,
        margin,
        9
      );
      doc.text(
        `Africa/Dar_es_Salaam (UTC+3)`,
        pageWidth - margin,
        9,
        { align: 'right' }
      );
      doc.setDrawColor(C_BORDER[0], C_BORDER[1], C_BORDER[2]);
      doc.setLineWidth(0.2);
      doc.line(margin, 11, pageWidth - margin, 11);
    }

    // Bottom Running Footer
    doc.setDrawColor(C_BORDER[0], C_BORDER[1], C_BORDER[2]);
    doc.setLineWidth(0.2);
    doc.line(margin, pageHeight - 11, pageWidth - margin, pageHeight - 11);

    doc.text(
      `Strictly Confidential · MileMarket Business Management System (Tanzania)`,
      margin,
      pageHeight - 7
    );
    doc.text(
      `Page ${p} of ${totalPages}`,
      pageWidth - margin,
      pageHeight - 7,
      { align: 'right' }
    );
  }

  ensureDocsDir();
  const destPath = path.resolve(DOCS_DIR, def.filename);
  const pdfBytes = Buffer.from(doc.output('arraybuffer'));
  fs.writeFileSync(destPath, pdfBytes);
  console.log(`[DocGen] Generated ${def.filename}: ${totalPages} pages, ${pdfBytes.length} bytes`);
  return destPath;
}

export function generateAllDocumentationVolumes(): void {
  ensureDocsDir();

  // Volume 1: System Overview, Architecture, Data Schemas, and API Documentation
  createPdfVolume({
    volumeNumber: 1,
    filename: 'MileMarket_Documentation_Vol1_Architecture_and_APIs.pdf',
    title: 'System Architecture, Database Schemas & API Documentation',
    subtitle: 'Comprehensive Technical Blueprint, Security Models & Integration Workflows',
    description: 'Volume 1 provides the end-to-end architectural documentation of the MileMarket Business Management System. It covers the full technology stack, reactive state models, multi-tenant workspace isolation, database persistence schemas (PostgreSQL / Supabase and local JSON storage), authentication lifecycles, role-based access control (RBAC), the automated 21:00 EAT Daily Business Report scheduler, and complete API endpoint references. It also includes the primary server and configuration source files.',
    overviewSections: [
      {
        title: '1. Executive Architectural Overview',
        paragraphs: [
          'MileMarket is an enterprise-grade retail and wholesale Point-of-Sale (POS) and Business Management System engineered specifically for Tanzanian commercial operations. The application is built around real-world retail workflows in Kariakoo and major East African commercial hubs, featuring bilingual English/Swahili support, Tanzanian Shillings (TZS) currency accounting, Tanzania Revenue Authority (TRA) electronic fiscal device (EFD) compliance fields, and multi-branch inventory tracking.',
          'The architecture employs a resilient dual-tier persistence layer: an authoritative full-stack Node.js Express server running on port 3000 alongside Supabase PostgreSQL cloud sync, backed by local resilient JSON disk storage and browser IndexedDB/LocalStorage caching for seamless offline continuity during network interruptions.',
          'Security is enforced through multi-tier user role-based access controls (RBAC) supporting Super Administrators, Branch Managers, Cashiers / Sales Staff, Stock Keepers, and Accountants. Sensitive capabilities—such as discount approvals exceeding manager thresholds, database backups/restores, system resets, and automated financial report delivery—are strictly restricted to verified Super Administrator accounts.'
        ]
      },
      {
        title: '2. Technology Stack & Runtime Specifications',
        paragraphs: [
          'Frontend: React 19 SPA running on Vite 8, styled with Tailwind CSS v4, Lucide icons, Motion animations, and Recharts for analytical visualizations.',
          'Backend: Node.js full-stack Express server with Vite middleware integration in development (tsx server.ts) and static distribution serving in production.',
          'Database Persistence: Authoritative JSON disk storage at /data/milemarket_db.json with automatic rotation of up to 50 backup snapshots, complemented by Supabase PostgreSQL (via @supabase/supabase-js) with row-level security policies.',
          'PDF Reporting Engine: Headless Node.js compilation using jsPDF and jspdf-autotable, generating multi-section executive reports with strict accounting rules and automated email dispatch.',
          'Email Gateway: Multi-provider dispatch engine supporting real SMTP (Nodemailer), Resend API, and simulated development delivery logs with full attachment retention.',
          'SMS & Telco Gateway: Dedicated SMS backend proxy supporting Beem Africa and NextSMS with static IPv4 egress auditing to meet strict Tanzanian telecom whitelisting mandates.'
        ]
      },
      {
        title: '3. Automated Daily Business Report PDF Engine (21:00 EAT)',
        paragraphs: [
          'The system incorporates an automated unattended scheduler running every 60 seconds that evaluates the current local time in Africa/Dar_es_Salaam (UTC+3).',
          'At exactly 21:00 EAT, the service resolves the active, verified Super Administrator account for each business workspace, calculates authentic daily financial and operational metrics, compiles a 3-section executive PDF report, and delivers it with a real attachment via email.',
          'Section 01: Sales & Financial Performance (Completed Sales count, Net Sales Revenue excluding tax, Net Customer Receipts after refunds, Customer Refunds, Gross Profit, Operating Expenses, Net Operating Profit) with the mandatory note: “Revenue and cash received are different measures. Invoicing, credit sales and collections can fall on different days.”',
          'Section 02: Customer & Sales Activity (New Leads, Customer Messages, Owner Handoffs, New Orders).',
          'Section 03: Needs Your Attention (Open Conversations, Pending Approvals, Overdue Follow-ups, Low-Stock Products, Outstanding Customer Credit) with the mandatory disclaimer: “Prepared from recorded business activity in your workspace. Missing or unrecorded transactions are not estimated.”',
          'Deduplication & Retention: Deduplication keys ensure no duplicate emails are sent if jobs are retried. Generated PDFs are archived in /data/reports/ for Super Admin audit, on-demand download, and manual retry.'
        ]
      },
      {
        title: '4. Complete API Endpoint Specification',
        paragraphs: [
          'GET /api/reports/daily/config: Returns active 21:00 EAT schedule, Super Admin resolution status, candidate Super Admins, and outbound email configuration.',
          'POST /api/reports/daily/config: Configures primary Super Admin destination email and authorized additional recipients (Super Admin only).',
          'POST /api/reports/daily/test-email: Generates and immediately delivers a test Daily Business Report PDF to the verified Super Admin.',
          'POST /api/reports/daily/generate-and-send: Generates and delivers daily report for a specified workspace and date.',
          'GET /api/reports/daily/history: Returns historical delivery audit logs including timestamps, recipient confirmations, and snapshot performance.',
          'POST /api/reports/daily/retry/:id: Retries delivery of a failed or skipped daily report.',
          'GET /api/reports/daily/download/:id: Securely downloads an archived PDF report.',
          'POST /api/reports/daily/trigger-cron: Webhook endpoint for external cron runners (e.g. Supabase Edge Functions or pg_cron).',
          'POST /api/auth/login: Validates user credentials with case-insensitive identifier matching, hash verification, and session token generation.',
          'POST /api/auth/verify: Validates active session tokens and returns sanitized user profile.',
          'GET/POST /api/auth/verify-email: Issues and verifies email verification tokens.',
          'POST /api/auth/forgot-password & /api/auth/reset-password: Secure password recovery flow with SHA-256 tokens and atomic invalidation.',
          'GET /api/sms/ip-status & /api/sms/outbound-ip: Observes external egress IPv4 and verifies eligibility for Beem/NextSMS whitelisting.',
          'GET/POST /api/db/state, /api/db/sync, /api/db/backup, /api/db/restore: Tenant database synchronization and automated snapshots.'
        ]
      }
    ],
    files: [
      'server.ts',
      'package.json',
      'vite.config.ts',
      'vitest.config.ts',
      'tsconfig.json',
      'capacitor.config.ts',
      'firestore.rules',
      'firebase-blueprint.json',
      'firebase-applet-config.json',
      'metadata.json',
      'SMS_BACKEND_DEPLOYMENT.md'
    ]
  });

  // Volume 2: Complete Source Code — Server Backend, SMS Gateway, and Scripts
  createPdfVolume({
    volumeNumber: 2,
    filename: 'MileMarket_Documentation_Vol2_Backend_and_Services.pdf',
    title: 'Complete Source Code: Backend Core & SMS Infrastructure',
    subtitle: 'Node.js Server, Daily Reporting Engine, Auth Security, SMS Gateway & Database Persistence',
    description: 'Volume 2 presents the complete, unmodified source code for the MileMarket server-side infrastructure. This includes the automated daily business reporting service, persistent database engine, authentication security and token management, email dispatching gateway, IP egress auditor, standalone SMS proxy service, and migration scripts.',
    files: [
      'server/dailyReportService.ts',
      'server/dailyReportService.test.ts',
      'server/dbPersistence.ts',
      'server/dbPersistence.test.ts',
      'server/authSecurity.ts',
      'server/emailService.ts',
      'server/ipAuditor.ts',
      'server/smsGateway.ts',
      'sms-backend/src/server.ts',
      'sms-backend/src/config.ts',
      'sms-backend/src/providers/beemProvider.ts',
      'sms-backend/src/providers/nextSmsProvider.ts',
      'sms-backend/src/services/smsRouter.ts',
      'sms-backend/src/services/ipEgressService.ts',
      'sms-backend/src/middleware/authMiddleware.ts',
      'sms-backend/package.json',
      'scripts/migrate_branches.sql',
      'scripts/migrate_branches.ts'
    ]
  });

  // Volume 3: Complete Source Code — Frontend Core, Context, Services & Business Pages
  createPdfVolume({
    volumeNumber: 3,
    filename: 'MileMarket_Documentation_Vol3_Frontend_Core_and_Pages.pdf',
    title: 'Complete Source Code: Frontend Core, State & Business Modules',
    subtitle: 'React 19 Application Root, ErpContext, Client Services & All 20 Business Module Pages',
    description: 'Volume 3 contains the complete source code for the MileMarket React 19 frontend application. It encompasses the application entry point, the central ERP state engine (ErpContext), client networking and diagnostic utilities, and all 20 business pages spanning POS sales, orders, payments, expenses, inventory, products, staff, branches, reports, settings, and audits.',
    files: [
      'src/App.tsx',
      'src/main.tsx',
      'src/types/erp.ts',
      'src/lib/supabaseClient.ts',
      'src/services/apiClient.ts',
      'src/services/staffAuthService.ts',
      'src/services/dbPersistenceClient.ts',
      'src/services/reportsDataService.ts',
      'src/services/offlineSyncService.ts',
      'src/services/indexedDbStorage.ts',
      'src/services/authDiagnostic.ts',
      'src/services/smsService.ts',
      'src/components/pages/DashboardPage.tsx',
      'src/components/pages/SalesPosPage.tsx',
      'src/components/pages/OrdersPage.tsx',
      'src/components/pages/PaymentsPage.tsx',
      'src/components/pages/ExpensesPage.tsx',
      'src/components/pages/ProductsPage.tsx',
      'src/components/pages/InventoryPage.tsx',
      'src/components/pages/CustomersPage.tsx',
      'src/components/pages/SuppliersPage.tsx',
      'src/components/pages/StaffPage.tsx',
      'src/components/pages/BranchesPage.tsx',
      'src/components/pages/ReportsPage.tsx',
      'src/components/pages/DiscountApprovalsPage.tsx',
      'src/components/pages/NotificationsPage.tsx',
      'src/components/pages/AuditLogPage.tsx',
      'src/components/pages/ScannerPage.tsx',
      'src/components/pages/AiAssistantPage.tsx',
      'src/components/pages/ProfilePage.tsx',
      'src/components/pages/SettingsPage.tsx',
      'src/components/pages/OfflineSyncHistoryPage.tsx'
    ]
  });

  // Volume 4: Complete Source Code — Components, Modals, Utilities, Hooks & Tests
  createPdfVolume({
    volumeNumber: 4,
    filename: 'MileMarket_Documentation_Vol4_Components_Utils_and_Tests.pdf',
    title: 'Complete Source Code: UI Components, Modals, Utilities & Tests',
    subtitle: 'Authentication Screen, Shared Modals, Receipt Printers, Timezone Engines, Hooks & Test Suites',
    description: 'Volume 4 presents the remaining source code of the MileMarket system: the multi-device login screen, CRDB and thermal receipt generators, barcode and QR scanners, camera modals, timezone calculators (Africa/Dar_es_Salaam), export engines, PWA hooks, and comprehensive Vitest unit test suites.',
    files: [
      'src/components/auth/LoginScreen.tsx',
      'src/components/common/Header.tsx',
      'src/components/common/Sidebar.tsx',
      'src/components/common/BottomNavBar.tsx',
      'src/components/common/BranchSelector.tsx',
      'src/components/common/CrdbStyleReceipt.tsx',
      'src/components/common/CrdbReceiptModal.tsx',
      'src/components/common/ThermalReceiptModal.tsx',
      'src/components/common/InvoiceModal.tsx',
      'src/components/common/InvoiceQrModal.tsx',
      'src/components/common/ProductBarcodeModal.tsx',
      'src/components/common/ProductQrModal.tsx',
      'src/components/common/ProductCsvImportModal.tsx',
      'src/components/common/QuickScannerModal.tsx',
      'src/components/common/MobileCameraScanner.tsx',
      'src/components/common/StandaloneScannerView.tsx',
      'src/components/common/CameraPermissionModal.tsx',
      'src/components/common/DateRangePicker.tsx',
      'src/components/common/DailySalesBarChart.tsx',
      'src/components/common/SalesTrendLineChart.tsx',
      'src/components/common/OfflineSyncModal.tsx',
      'src/components/common/PdfExportModal.tsx',
      'src/components/common/ToastContainer.tsx',
      'src/components/common/UnauthorizedView.tsx',
      'src/components/common/UnauthorizedAccessPage.tsx',
      'src/components/dashboard/ComparativeBranchReport.tsx',
      'src/components/dashboard/LowStockAlertCard.tsx',
      'src/components/dashboard/QuickActionsFab.tsx',
      'src/components/pwa/OfflineIndicator.tsx',
      'src/components/pwa/PWAInstallButton.tsx',
      'src/utils/reportTimezone.ts',
      'src/utils/pdfExport.ts',
      'src/utils/export.ts',
      'src/utils/receiptSharing.ts',
      'src/utils/productCsv.ts',
      'src/utils/cameraScanner.ts',
      'src/utils/dashboardTheme.ts',
      'src/utils/audio.ts',
      'src/utils/i18n.ts',
      'src/hooks/useBarcodeScanner.ts',
      'src/hooks/usePWAInstall.ts',
      'src/tests/AuthSecurity.test.ts',
      'src/tests/MultiDeviceLoginFix.test.ts'
    ]
  });

  console.log('[DocGen] All 4 documentation volumes generated successfully in public/docs/');
}

generateAllDocumentationVolumes();
