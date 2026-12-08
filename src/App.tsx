/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, lazy, Suspense } from 'react';
import { ErpProvider, useErp } from './context/ErpContext';
import { LoginScreen } from './components/auth/LoginScreen';
import { RoleVerificationGate } from './components/auth/RoleVerificationGate';
import { Sidebar } from './components/common/Sidebar';
import { Header } from './components/common/Header';
import { ToastContainer } from './components/common/ToastContainer';
const GlobalSearchModal = lazy(() => import('./components/common/GlobalSearchModal').then(m => ({ default: m.GlobalSearchModal })));
const InvoiceModal = lazy(() => import('./components/common/InvoiceModal').then(m => ({ default: m.InvoiceModal })));
const OfflineSyncModal = lazy(() => import('./components/common/OfflineSyncModal').then(m => ({ default: m.OfflineSyncModal })));
import { BottomNavBar } from './components/common/BottomNavBar';
import { OfflineIndicator } from './components/pwa/OfflineIndicator';
import { ServiceWorkerUpdateBanner } from './components/pwa/ServiceWorkerUpdateBanner';
import { ForceChangePasswordModal } from './components/auth/ForceChangePasswordModal';

// Lazy-loaded Pages
const DashboardPage = lazy(() => import('./components/pages/DashboardPage').then(m => ({ default: m.DashboardPage })));
const BranchesPage = lazy(() => import('./components/pages/BranchesPage').then(m => ({ default: m.BranchesPage })));
const StaffPage = lazy(() => import('./components/pages/StaffPage').then(m => ({ default: m.StaffPage })));
const CustomersPage = lazy(() => import('./components/pages/CustomersPage').then(m => ({ default: m.CustomersPage })));
const SuppliersPage = lazy(() => import('./components/pages/SuppliersPage').then(m => ({ default: m.SuppliersPage })));
const ProductsPage = lazy(() => import('./components/pages/ProductsPage').then(m => ({ default: m.ProductsPage })));
const InventoryPage = lazy(() => import('./components/pages/InventoryPage').then(m => ({ default: m.InventoryPage })));
const SalesPosPage = lazy(() => import('./components/pages/SalesPosPage').then(m => ({ default: m.SalesPosPage })));
const OrdersPage = lazy(() => import('./components/pages/OrdersPage').then(m => ({ default: m.OrdersPage })));
const PaymentsPage = lazy(() => import('./components/pages/PaymentsPage').then(m => ({ default: m.PaymentsPage })));
const ExpensesPage = lazy(() => import('./components/pages/ExpensesPage').then(m => ({ default: m.ExpensesPage })));
const ReportsPage = lazy(() => import('./components/pages/ReportsPage').then(m => ({ default: m.ReportsPage })));
const ScannerPage = lazy(() => import('./components/pages/ScannerPage').then(m => ({ default: m.ScannerPage })));
const NotificationsPage = lazy(() => import('./components/pages/NotificationsPage').then(m => ({ default: m.NotificationsPage })));
const AuditLogPage = lazy(() => import('./components/pages/AuditLogPage').then(m => ({ default: m.AuditLogPage })));
const SettingsPage = lazy(() => import('./components/pages/SettingsPage').then(m => ({ default: m.SettingsPage })));
const ProfilePage = lazy(() => import('./components/pages/ProfilePage').then(m => ({ default: m.ProfilePage })));
const AiAssistantPage = lazy(() => import('./components/pages/AiAssistantPage').then(m => ({ default: m.AiAssistantPage })));
const DiscountApprovalsPage = lazy(() => import('./components/pages/DiscountApprovalsPage').then(m => ({ default: m.DiscountApprovalsPage })));
const OfflineSyncHistoryPage = lazy(() => import('./components/pages/OfflineSyncHistoryPage').then(m => ({ default: m.OfflineSyncHistoryPage })));
const SmsManagementPage = lazy(() => import('./components/pages/SmsManagementPage').then(m => ({ default: m.SmsManagementPage })));
const ProjectsBillingPage = lazy(() => import('./components/pages/ProjectsBillingPage').then(m => ({ default: m.ProjectsBillingPage })));

import { UnauthorizedView } from './components/common/UnauthorizedView';
import { StandaloneScannerView } from './components/common/StandaloneScannerView';
import { userHasPermission } from './services/staffAuthService';
import { PermissionKey } from './types/erp';
import { ShieldAlert, Loader2 } from 'lucide-react';
import {
  getSupabaseClient,
  getSupabaseConfig,
  clearCachedSupabaseClient,
  clearLocalBrokenSupabaseSession,
  isInvalidHost
} from './lib/supabaseClient';
import { setSimulatedOffline } from './services/offlineSyncService';
import { SupabaseConnectionCheckScreen } from './components/common/SupabaseConnectionCheckScreen';

const AppContent: React.FC = () => {
  const isStandaloneScanner = typeof window !== 'undefined' && window.location.search.includes('scanner=standalone');

  const {
    currentUser,
    pendingAuthUser,
    isRoleVerified,
    currentPage,
    setCurrentPage,
    selectedOrderForInvoice,
    setSelectedOrderForInvoice,
    isOfflineSyncModalOpen,
    setOfflineSyncModalOpen,
    originalSuperAdminUser,
    returnToSuperAdmin,
    db
  } = useErp();
  const [isSearchOpen, setIsSearchOpen] = useState(false);

  if (isStandaloneScanner) {
    return <StandaloneScannerView />;
  }

  // Keyboard shortcut for search (/ or Cmd+K)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (e.key === '/' || ((e.metaKey || e.ctrlKey) && e.key === 'k')) {
        e.preventDefault();
        setIsSearchOpen(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Auto-route away from unauthorized page when currentUser loads or changes
  useEffect(() => {
    if (!currentUser) return;
    const pagePermissionMap: Record<string, PermissionKey> = {
      dashboard: 'dashboard',
      branches: 'branches',
      staff: 'staff',
      customers: 'customers',
      suppliers: 'suppliers',
      products: 'products',
      inventory: 'inventory',
      sales: 'sales',
      orders: 'orders',
      payments: 'payments',
      expenses: 'expenses',
      reports: 'reports',
      scanner: 'scanner',
      audit: 'audit',
      settings: 'settings',
      discounts: 'discounts',
      sms: 'sms',
      projects: 'orders',
      'offline-sync-history': 'sales',
    };

    const requiredPerm = pagePermissionMap[currentPage];
    if (requiredPerm && !userHasPermission(currentUser, requiredPerm)) {
      if (userHasPermission(currentUser, 'dashboard')) {
        setCurrentPage('dashboard');
      } else if (userHasPermission(currentUser, 'sales')) {
        setCurrentPage('sales');
      } else if (userHasPermission(currentUser, 'inventory')) {
        setCurrentPage('inventory');
      } else if (currentUser.permissions && currentUser.permissions.length > 0) {
        setCurrentPage(currentUser.permissions[0]);
      }
    }
  }, [currentUser, currentPage, setCurrentPage]);

  const hasSecurityTokenInUrl = typeof window !== 'undefined' && (
    window.location.search.includes('verify-token') ||
    window.location.search.includes('reset-token') ||
    window.location.search.includes('verify_token') ||
    window.location.search.includes('reset_token')
  );

  if (!currentUser || hasSecurityTokenInUrl) {
    if (pendingAuthUser && !isRoleVerified) {
      return (
        <>
          <RoleVerificationGate />
          <ToastContainer />
        </>
      );
    }
    return (
      <>
        <LoginScreen />
        <ToastContainer />
      </>
    );
  }

  const renderActivePage = () => {
    const pagePermissionMap: Record<string, PermissionKey> = {
      dashboard: 'dashboard',
      branches: 'branches',
      staff: 'staff',
      customers: 'customers',
      suppliers: 'suppliers',
      products: 'products',
      inventory: 'inventory',
      sales: 'sales',
      orders: 'orders',
      payments: 'payments',
      expenses: 'expenses',
      reports: 'reports',
      scanner: 'scanner',
      audit: 'audit',
      settings: 'settings',
      discounts: 'discounts',
      sms: 'sms',
      projects: 'orders',
      'offline-sync-history': 'sales',
    };

    const requiredPerm = pagePermissionMap[currentPage];
    if (requiredPerm && !userHasPermission(currentUser, requiredPerm)) {
      return <UnauthorizedView attemptedPage={currentPage} requiredPermission={requiredPerm} />;
    }

    switch (currentPage) {
      case 'dashboard':
        return <DashboardPage />;
      case 'branches':
        return <BranchesPage />;
      case 'staff':
        return <StaffPage />;
      case 'customers':
        return <CustomersPage />;
      case 'suppliers':
        return <SuppliersPage />;
      case 'products':
        return <ProductsPage />;
      case 'inventory':
        return <InventoryPage />;
      case 'sales':
        return <SalesPosPage />;
      case 'orders':
        return <OrdersPage />;
      case 'payments':
        return <PaymentsPage />;
      case 'expenses':
        return <ExpensesPage />;
      case 'reports':
        return <ReportsPage />;
      case 'scanner':
        return <ScannerPage />;
      case 'notifications':
        return <NotificationsPage />;
      case 'audit':
        return <AuditLogPage />;
      case 'settings':
        return <SettingsPage />;
      case 'profile':
        return <ProfilePage />;
      case 'ai-assistant':
        return <AiAssistantPage />;
      case 'discounts':
        return <DiscountApprovalsPage />;
      case 'offline-sync-history':
        return <OfflineSyncHistoryPage />;
      case 'sms':
        return <SmsManagementPage />;
      case 'projects':
        return <ProjectsBillingPage />;
      default:
        return <DashboardPage />;
    }
  };

  return (
    <div className="min-h-screen bg-[#E7E5E2] text-slate-900 flex">
      {/* Sidebar Navigation */}
      <Sidebar />

      {/* Main Content Viewport */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen">
        {originalSuperAdminUser && (
          <div className="bg-amber-600 text-white px-4 py-2 text-xs font-semibold flex items-center justify-between shadow-md z-50 sticky top-0">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-200 animate-pulse" />
              <span>Viewing as Staff: <strong>{currentUser?.name}</strong> ({currentUser?.role}) — Branch: {db.branches.find(b => b.id === currentUser?.branchId)?.name || currentUser?.branchId}</span>
            </div>
            <button
              onClick={returnToSuperAdmin}
              className="bg-white text-amber-900 px-3 py-1 rounded-lg text-xs font-bold hover:bg-amber-100 transition-colors shadow-sm cursor-pointer"
            >
              Return to Super Admin ({originalSuperAdminUser.name})
            </button>
          </div>
        )}
        <Header onOpenGlobalSearch={() => setIsSearchOpen(true)} />

        <main className="app-main-content flex-1 p-3.5 sm:p-5 lg:p-6 pb-28 lg:pb-8 overflow-y-auto w-full max-w-full">
          <Suspense fallback={
            <div className="flex items-center justify-center p-24 text-slate-500">
              <Loader2 className="w-8 h-8 animate-spin text-emerald-600 mr-2" />
              <span className="font-bold text-sm">Loading page...</span>
            </div>
          }>
            {renderActivePage()}
          </Suspense>
        </main>
      </div>

      {/* Mobile-First Bottom Navigation Bar */}
      <BottomNavBar />

      {/* Global Modals & Notifications */}
      <Suspense fallback={null}>
        {isSearchOpen && (
          <GlobalSearchModal
            isOpen={isSearchOpen}
            onClose={() => setIsSearchOpen(false)}
          />
        )}

        {selectedOrderForInvoice && (
          <InvoiceModal
            order={selectedOrderForInvoice}
            onClose={() => setSelectedOrderForInvoice(null)}
          />
        )}

        {isOfflineSyncModalOpen && (
          <OfflineSyncModal
            isOpen={isOfflineSyncModalOpen}
            onClose={() => setOfflineSyncModalOpen(false)}
          />
        )}
      </Suspense>

      <ToastContainer />
      <OfflineIndicator />
      <ServiceWorkerUpdateBanner />
      <ForceChangePasswordModal />
    </div>
  );
};

type SupabaseInitState =
  | { status: 'initializing' }
  | { status: 'ready' }
  | { status: 'error'; errorMessage: string; details?: any }
  | { status: 'offline_bypassed' };

export default function App() {
  const [initState, setInitState] = useState<SupabaseInitState>({ status: 'ready' });

  const runInitializationCheck = React.useCallback(async () => {
    try {
      const cfg = getSupabaseConfig();
      if (!cfg.url || !cfg.anonKey || !cfg.url.startsWith('https://') || isInvalidHost(cfg.url)) {
        console.warn('[App] Supabase configuration missing or invalid; continuing with Firebase/local persistence.');
        setInitState({ status: 'ready' });
        return;
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        console.warn('[App] Browser offline; entering ready state.');
        setInitState({ status: 'ready' });
        return;
      }

      let client: any = null;
      try {
        client = getSupabaseClient();
      } catch (clientErr: any) {
        console.warn('[App] Supabase client instantiation warning:', clientErr?.message || clientErr);
      }

      setInitState({ status: 'ready' });

      if (client && typeof client.auth?.getSession === 'function') {
        const probePromise = client.auth.getSession();
        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Supabase background session check timed out after 2500ms')), 2500)
        );
        Promise.race([probePromise, timeoutPromise])
          .then((probeResult: any) => {
            if (probeResult && probeResult.error) {
              console.warn('[App] Supabase background session probe warning:', probeResult.error.message);
              clearLocalBrokenSupabaseSession(client).catch(() => {});
            }
          })
          .catch((probeErr: any) => {
            console.warn('[App] Supabase background session check unreachable:', probeErr?.message || probeErr);
            clearLocalBrokenSupabaseSession(client).catch(() => {});
          });
      }
    } catch (err: any) {
      console.warn('[App] Initialization check warning:', err?.message || err);
      setInitState({ status: 'ready' });
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void runInitializationCheck();
    }, 50);
    return () => clearTimeout(timer);
  }, [runInitializationCheck]);

  if (initState.status === 'initializing') {
    return (
      <div className="min-h-screen bg-[#F0EEEB] flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-xl border border-slate-200/90 p-8 max-w-sm w-full text-center">
          <div className="w-12 h-12 border-4 border-slate-200 border-t-slate-900 rounded-full animate-spin mx-auto mb-4" />
          <h2 className="text-base font-bold text-slate-900 mb-1">Connecting to milemarket</h2>
          <p className="text-xs text-slate-500 leading-relaxed">
            Smart Business · Initializing cloud database connection...
          </p>
        </div>
      </div>
    );
  }

  if (initState.status === 'error') {
    return (
      <SupabaseConnectionCheckScreen
        errorMessage={initState.errorMessage}
        details={initState.details}
        onRetry={async () => {
          clearCachedSupabaseClient();
          await runInitializationCheck();
        }}
        onContinueOffline={() => {
          setInitState({ status: 'offline_bypassed' });
        }}
        onForceOffline={() => {
          setSimulatedOffline(true);
          setInitState({ status: 'offline_bypassed' });
        }}
      />
    );
  }

  return (
    <ErpProvider>
      <AppContent />
    </ErpProvider>
  );
}
