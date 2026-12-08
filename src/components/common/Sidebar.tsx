import React, { useState, useMemo } from 'react';
import { useErp } from '../../context/ErpContext';
import { PermissionKey } from '../../types/erp';
import { userHasPermission } from '../../services/staffAuthService';
import {
  LayoutDashboard,
  ShoppingBag,
  Package,
  Warehouse,
  SlidersHorizontal,
  CreditCard,
  Receipt,
  Truck,
  DollarSign,
  TrendingDown,
  Users,
  BarChart3,
  Settings,
  ChevronLeft,
  ChevronRight,
  MapPin,
  X,
  LogOut,
  ShieldCheck,
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
  Cloud,
  MessageSquare,
  User as UserIcon,
  Briefcase
} from 'lucide-react';

interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number | string;
  badgeColor?: string;
  permission?: PermissionKey;
}

interface NavSection {
  title?: string;
  items: NavItem[];
}

export const Sidebar: React.FC = React.memo(() => {
  const {
    currentPage,
    setCurrentPage,
    isSidebarOpen,
    setSidebarOpen,
    currentUser,
    logout,
    language,
    setLanguage,
    activeBranchId,
    db
  } = useErp();

  const [isCollapsed, setIsCollapsed] = useState(false);

  const isAllBranches = activeBranchId === 'all';
  const currentBranchName = useMemo(() => {
    if (isAllBranches) {
      return language === 'sw' ? 'Matawi Yote' : 'All Branches';
    }
    const found = db.branches.find(b => b.id === activeBranchId);
    return found ? found.name : (language === 'sw' ? 'Tawi Lililochaguliwa' : 'Selected Branch');
  }, [activeBranchId, db.branches, language, isAllBranches]);

  // Compute useful badges
  const lowStockCount = useMemo(() => {
    const branchProds = activeBranchId === 'all' ? db.products : db.products.filter(p => p.branchId === activeBranchId);
    return branchProds.filter(p => p.quantity <= (p.minStock ?? 5)).length;
  }, [db.products, activeBranchId]);

  const pendingInvoicesCount = useMemo(() => {
    return db.orders.filter(o => o.status === 'Pending').length;
  }, [db.orders]);

  const creditDebtCount = useMemo(() => {
    return db.orders.filter(
      o =>
        o.paymentStatus === 'Pending' ||
        o.paymentStatus === 'Partial' ||
        o.paymentStatus === 'Pending Verification'
    ).length;
  }, [db.orders]);

  const expenseCount = useMemo(() => db.expenses.length, [db.expenses]);

  // Categorized Navigation Sections with clean seamless layout
  const navSections: NavSection[] = [
    {
      items: [
        {
          id: 'dashboard',
          label: language === 'sw' ? 'Dashibodi' : 'Dashboard',
          icon: LayoutDashboard,
          permission: 'dashboard'
        },
        {
          id: 'sales',
          label: language === 'sw' ? 'Kaunta ya POS' : 'Smart POS',
          icon: ShoppingBag,
          permission: 'sales'
        }
      ]
    },
    {
      items: [
        {
          id: 'products',
          label: language === 'sw' ? 'Bidhaa' : 'Products',
          icon: Package,
          badge: db.products.length,
          permission: 'products'
        },
        {
          id: 'inventory',
          label: language === 'sw' ? 'Stoo & Ghala' : 'Stock & Inventory',
          icon: Warehouse,
          badge: lowStockCount > 0 ? lowStockCount : undefined,
          badgeColor: 'bg-amber-500 text-white',
          permission: 'inventory'
        }
      ]
    },
    {
      items: [
        {
          id: 'customers',
          label: language === 'sw' ? 'Wateja' : 'Customers',
          icon: Users,
          badge: db.customers.length > 0 ? db.customers.length : undefined,
          permission: 'customers'
        },
        {
          id: 'orders',
          label: language === 'sw' ? 'Mauzo & Ankara' : 'Sales & Invoices',
          icon: Receipt,
          badge: pendingInvoicesCount > 0 ? pendingInvoicesCount : undefined,
          badgeColor: 'bg-rose-500 text-white',
          permission: 'orders'
        },
        {
          id: 'payments',
          label: language === 'sw' ? 'Mkopo / Deni' : 'Credit / Deni',
          icon: CreditCard,
          badge: creditDebtCount > 0 ? creditDebtCount : undefined,
          badgeColor: 'bg-orange-500 text-white',
          permission: 'payments'
        },
        {
          id: 'projects',
          label: language === 'sw' ? 'Miradi & Ankara' : 'Projects & Billing',
          icon: Briefcase,
          permission: 'orders'
        },
        {
          id: 'discounts',
          label: language === 'sw' ? 'Idhini ya Punguzo' : 'Discount Approvals',
          icon: ShieldCheck,
          badge: (db.discountApprovals || []).filter(r => r.status === 'Pending').length > 0 ? (db.discountApprovals || []).filter(r => r.status === 'Pending').length : undefined,
          badgeColor: 'bg-amber-500 text-white',
          permission: 'discounts'
        },
        {
          id: 'suppliers',
          label: language === 'sw' ? 'Usambazaji' : 'Distribution',
          icon: Truck,
          permission: 'suppliers'
        },
        {
          id: 'offline-sync-history',
          label: language === 'sw' ? 'Historia ya Usawazishaji' : 'Offline Sync History',
          icon: Cloud,
          permission: 'sales'
        },
        {
          id: 'sms',
          label: language === 'sw' ? 'Usimamizi wa SMS' : 'SMS Management',
          icon: MessageSquare,
          permission: 'sms'
        }
      ]
    },
    {
      items: [
        {
          id: 'expenses',
          label: language === 'sw' ? 'Matumizi' : 'Expenses',
          icon: TrendingDown,
          badge: expenseCount > 0 ? expenseCount : undefined,
          permission: 'expenses'
        },
        {
          id: 'reports',
          label: language === 'sw' ? 'Ripoti & Fedha' : 'Reports & Financials',
          icon: BarChart3,
          permission: 'reports'
        }
      ]
    },
    {
      items: [
        {
          id: 'branches',
          label: language === 'sw' ? 'Matawi (Branches)' : 'Branches',
          icon: MapPin,
          badge: db.branches.length,
          permission: 'branches'
        },
        {
          id: 'staff',
          label: language === 'sw' ? 'Wafanyakazi' : 'Staff',
          icon: Users,
          badge: db.users.length,
          permission: 'staff'
        }
      ]
    },
    {
      items: [
        {
          id: 'settings',
          label: language === 'sw' ? 'Mipangilio' : 'Settings',
          icon: Settings,
          permission: 'settings'
        },
        {
          id: 'profile',
          label: language === 'sw' ? 'Wasifu Wangu' : 'My Profile',
          icon: UserIcon
        }
      ]
    },
    {
      title: language === 'sw' ? 'HUDUMA YA MILECARE' : 'MILECARE AI',
      items: [
        {
          id: 'ai-assistant',
          label: language === 'sw' ? 'MileCare (AI)' : 'MileCare AI',
          icon: Sparkles,
          badge: 'AI',
          badgeColor: 'bg-emerald-600 text-white'
        }
      ]
    }
  ];

  const handleNavClick = (id: string) => {
    setCurrentPage(id);
    if (window.innerWidth < 1024) {
      setSidebarOpen(false);
    }
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {isSidebarOpen && (
        <div
          className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-40 lg:hidden transition-opacity"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Professional Responsive Sidebar */}
      <aside
        className={`fixed top-0 bottom-0 left-0 z-50 ${
          isCollapsed ? 'w-20' : 'w-72'
        } p-3 lg:p-4 flex flex-col transition-all duration-300 ease-out lg:translate-x-0 lg:static lg:h-screen lg:z-auto ${
          isSidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="bg-white rounded-[28px] shadow-sm border border-slate-200/80 flex-1 flex flex-col overflow-hidden">
          {/* Brand Header */}
          <div className="p-4 sm:p-5 pb-3 border-b border-slate-100 flex items-center justify-between">
            <div className={`flex items-center gap-3 min-w-0 ${isCollapsed ? 'justify-center w-full' : ''}`}>
              <div className="w-11 h-11 rounded-2xl bg-[#005B3A] flex items-center justify-center text-white shadow-xs flex-shrink-0">
                <span className="font-serif italic font-black text-2xl leading-none">M</span>
              </div>
              {!isCollapsed && (
                <div className="min-w-0">
                  <h1 className="font-black text-slate-900 text-lg tracking-tight leading-tight truncate">
                    milemarket
                  </h1>
                  <p className="text-[11px] text-slate-500 font-bold truncate">
                    {db.settings.businessName && db.settings.businessName.toLowerCase() !== 'milemarket'
                      ? `${db.settings.businessName} · Smart Business`
                      : 'Smart Business'}
                  </p>
                </div>
              )}
            </div>

            {/* Desktop Collapse Toggle */}
            {!isCollapsed && (
              <button
                type="button"
                onClick={() => setIsCollapsed(true)}
                className="hidden lg:flex text-slate-400 hover:text-slate-800 p-1.5 rounded-xl hover:bg-slate-100 cursor-pointer transition-colors"
                title="Collapse Sidebar"
              >
                <PanelLeftClose className="w-5 h-5" />
              </button>
            )}

            {/* Mobile Close */}
            <button
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden text-slate-400 hover:text-slate-800 p-2 rounded-xl hover:bg-slate-100 cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center"
              aria-label="Close menu"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Expand Toggle when Collapsed */}
          {isCollapsed && (
            <div className="px-2 pt-3 hidden lg:flex justify-center">
              <button
                type="button"
                onClick={() => setIsCollapsed(false)}
                className="p-2 text-slate-400 hover:text-slate-800 rounded-xl hover:bg-slate-100 cursor-pointer transition-colors"
                title="Expand Sidebar"
              >
                <PanelLeftOpen className="w-5 h-5" />
              </button>
            </div>
          )}

          {/* Active Branch Display Section */}
          {!isCollapsed ? (
            <div className="mx-3 mt-3 p-3 rounded-2xl bg-gradient-to-r from-emerald-50 to-teal-50/50 border border-emerald-200/80 flex items-center gap-3 shadow-2xs">
              <div className="w-9 h-9 rounded-xl bg-[#005B3A] text-white flex items-center justify-center flex-shrink-0 shadow-xs">
                <MapPin className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[10px] font-black uppercase tracking-wider text-emerald-800">
                  {language === 'sw' ? 'Tawi Linalotumika' : 'Active Branch Context'}
                </div>
                <div className="text-xs font-black text-slate-900 truncate" title={currentBranchName}>
                  {currentBranchName}
                </div>
              </div>
            </div>
          ) : (
            <div className="px-2 pt-3 flex justify-center">
              <button
                type="button"
                onClick={() => setCurrentPage('branches')}
                className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-800 border border-emerald-200 flex items-center justify-center hover:bg-emerald-100 transition-colors cursor-pointer shadow-2xs"
                title={`${language === 'sw' ? 'Tawi:' : 'Branch:'} ${currentBranchName}`}
              >
                <MapPin className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Navigation Items */}
          <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-2 scrollbar-thin">
            {navSections.map((section, sIdx) => (
              <div key={sIdx}>
                {section.title && !isCollapsed && (
                  <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 px-3 pb-1 pt-1.5">
                    {section.title}
                  </div>
                )}
                <div className="space-y-1">
                  {section.items.map((item, iIdx) => {
                    if (item.permission && !userHasPermission(currentUser, item.permission)) {
                      return null;
                    }

                    const Icon = item.icon;
                    const isActive = currentPage === item.id;

                    return (
                      <button
                        key={`${sIdx}-${iIdx}-${item.id}`}
                        onClick={() => handleNavClick(item.id)}
                        title={isCollapsed ? item.label : undefined}
                        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-[14px] font-bold transition-all duration-150 cursor-pointer min-h-[44px] ${
                          isActive
                            ? 'bg-[#005B3A] text-white shadow-sm'
                            : 'text-slate-600 hover:text-[#005B3A] hover:bg-slate-100/80'
                        } ${isCollapsed ? 'justify-center px-0' : ''}`}
                      >
                        <Icon
                          className={`w-[18px] h-[18px] flex-shrink-0 transition-colors ${
                            isActive ? 'text-white' : 'text-slate-500'
                          }`}
                        />
                        {!isCollapsed && (
                          <span className="flex-1 text-left truncate">{item.label}</span>
                        )}

                        {!isCollapsed && item.badge !== undefined && (
                          <span
                            className={`text-[11px] px-2 py-0.5 rounded-full font-extrabold leading-none ${
                              item.badgeColor
                                ? item.badgeColor
                                : isActive
                                ? 'bg-white/20 text-white'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

          {/* Bottom Card / Profile & Logout */}
          <div className="p-3.5 pt-2 border-t border-slate-100">
            {!isCollapsed && (
              <div className="bg-emerald-50/70 rounded-2xl p-3 text-slate-800 mb-2 border border-emerald-200/60">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">
                    {currentUser?.name || 'Admin User'}
                  </span>
                  <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-[#005B3A] text-white">
                    {currentUser?.role || 'Owner'}
                  </span>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between px-1 text-xs">
              {!isCollapsed ? (
                <button
                  type="button"
                  onClick={() => handleNavClick('profile')}
                  className="text-slate-500 hover:text-slate-900 font-bold truncate max-w-[130px] cursor-pointer"
                >
                  My Profile
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={logout}
                className="text-rose-600 hover:text-rose-800 font-bold flex items-center gap-1 cursor-pointer p-1 rounded-lg hover:bg-rose-50"
                title="Logout"
              >
                <LogOut className="w-4 h-4" />
                {!isCollapsed && <span>Exit</span>}
              </button>
            </div>

            {/* Language Switcher Button at the end of Sidebar */}
            <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex items-center justify-between">
              {!isCollapsed && (
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  {language === 'sw' ? 'Lugha:' : 'Language:'}
                </span>
              )}
              <div className={`flex items-center gap-1 bg-slate-100 p-1 rounded-xl ${isCollapsed ? 'w-full justify-center' : ''}`}>
                <button
                  type="button"
                  onClick={() => setLanguage('en')}
                  className={`px-2 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    language === 'en' ? 'bg-[#005B3A] text-white shadow-xs' : 'text-slate-600 hover:text-slate-950'
                  }`}
                  title="English"
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => setLanguage('sw')}
                  className={`px-2 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    language === 'sw' ? 'bg-[#005B3A] text-white shadow-xs' : 'text-slate-600 hover:text-slate-950'
                  }`}
                  title="Kiswahili"
                >
                  SW
                </button>
              </div>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
});
