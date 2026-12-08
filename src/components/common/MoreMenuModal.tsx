import React from 'react';
import { useErp } from '../../context/ErpContext';
import {
  X,
  Receipt,
  TrendingDown,
  PackagePlus,
  SlidersHorizontal,
  CreditCard,
  Building2,
  PieChart,
  FileText,
  Users,
  Settings,
  ChevronRight,
  Sparkles,
  ShoppingBag,
  Truck,
  MessageSquare
} from 'lucide-react';

interface MoreMenuModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface MoreMenuItem {
  id: string;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  iconBg: string;
  iconColor: string;
  badge?: string;
  hasDot?: boolean;
}

export const MoreMenuModal: React.FC<MoreMenuModalProps> = ({ isOpen, onClose }) => {
  const { setCurrentPage, language, db } = useErp();

  if (!isOpen) return null;

  const unreadNotifs = db.notifications.filter(n => !n.read).length;
  const staffCount = db.users.length;

  const menuItems: MoreMenuItem[] = [
    {
      id: 'orders',
      title: language === 'sw' ? 'Historia ya Mauzo' : 'Sales History',
      subtitle: language === 'sw' ? 'Tazama mauzo na risiti zilizopita' : 'View past sales & receipts',
      icon: Receipt,
      iconBg: 'bg-emerald-50',
      iconColor: 'text-emerald-700'
    },
    {
      id: 'expenses',
      title: language === 'sw' ? 'Matumizi na Gharama' : 'Expenses',
      subtitle: language === 'sw' ? 'Fuatilia matumizi ya biashara' : 'Track business expenses',
      icon: TrendingDown,
      iconBg: 'bg-amber-50',
      iconColor: 'text-amber-700'
    },
    {
      id: 'inventory',
      title: language === 'sw' ? 'Pokea Bidhaa (Receive Stock)' : 'Receive Stock',
      subtitle: language === 'sw' ? 'Ongeza bidhaa mpya zilizofika stoo' : 'Add new stock arrivals',
      icon: PackagePlus,
      iconBg: 'bg-blue-50',
      iconColor: 'text-blue-700'
    },
    {
      id: 'inventory',
      title: language === 'sw' ? 'Rekebisha Stoo (Adjust Stock)' : 'Adjust Stock',
      subtitle: language === 'sw' ? 'Sahihiisha idadi ya bidhaa stoo' : 'Correct stock quantities',
      icon: SlidersHorizontal,
      iconBg: 'bg-purple-50',
      iconColor: 'text-purple-700'
    },
    {
      id: 'payments',
      title: language === 'sw' ? 'Mikopo / Madeni (Credit / Deni)' : 'Credit / Deni',
      subtitle: language === 'sw' ? 'Simamia madeni ya wateja' : 'Manage customer debts',
      icon: CreditCard,
      iconBg: 'bg-orange-50',
      iconColor: 'text-orange-700'
    },
    {
      id: 'suppliers',
      title: language === 'sw' ? 'Wasambazaji (Marketplace)' : 'Marketplace',
      subtitle: language === 'sw' ? 'Wasiliana na kuagiza kutoka kwa wasambazaji' : 'Browse & order from suppliers',
      icon: Truck,
      iconBg: 'bg-teal-50',
      iconColor: 'text-teal-700'
    },
    {
      id: 'branches',
      title: language === 'sw' ? 'Matawi na Usambazaji' : 'Distribution',
      subtitle: language === 'sw' ? 'Usimamizi wa usafirishaji na matawi' : 'Wholesale delivery management',
      icon: Building2,
      iconBg: 'bg-indigo-50',
      iconColor: 'text-indigo-700'
    },
    {
      id: 'reports',
      title: language === 'sw' ? 'Ripoti na Faida (Reports)' : 'Reports',
      subtitle: language === 'sw' ? 'Takwimu za mauzo na hesabu za P&L' : 'Sales analytics & P&L',
      icon: PieChart,
      iconBg: 'bg-emerald-50',
      iconColor: 'text-emerald-800'
    },
    {
      id: 'orders',
      title: language === 'sw' ? 'Ankara na Risiti (Invoices)' : 'Invoices',
      subtitle: language === 'sw' ? 'Risiti rasmi na ankara za kodi' : 'Invoices & receipts',
      icon: FileText,
      iconBg: 'bg-rose-50',
      iconColor: 'text-rose-700'
    },
    {
      id: 'staff',
      title: language === 'sw' ? 'Wafanyakazi (Staff)' : 'Staff',
      subtitle: language === 'sw' ? 'Simamia wafanyakazi wako na ruhusa' : 'Manage your staff members',
      icon: Users,
      iconBg: 'bg-sky-50',
      iconColor: 'text-sky-700',
      badge: `${staffCount}`,
      hasDot: true
    },
    {
      id: 'sms',
      title: language === 'sw' ? 'Usimamizi wa SMS' : 'SMS Management',
      subtitle: language === 'sw' ? 'Tuma SMS kwa wateja na arifa' : 'Send single/bulk customer SMS & alerts',
      icon: MessageSquare,
      iconBg: 'bg-emerald-50',
      iconColor: 'text-emerald-700'
    },
    {
      id: 'settings',
      title: language === 'sw' ? 'Mipangilio (Settings)' : 'Settings',
      subtitle: language === 'sw' ? 'Matawi, wafanyakazi na mapendeleo' : 'Branches, staff & preferences',
      icon: Settings,
      iconBg: 'bg-slate-100',
      iconColor: 'text-slate-700'
    }
  ];

  const handleSelect = (pageId: string) => {
    setCurrentPage(pageId);
    onClose();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-xs animate-fade-in">
      {/* Backdrop click to close */}
      <div className="absolute inset-0" onClick={onClose} />

      {/* Bottom Sheet / Modal Card */}
      <div
        className="relative w-full max-w-lg bg-white rounded-t-[32px] sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[85vh] animate-in slide-in-from-bottom duration-200 z-10"
        onClick={e => e.stopPropagation()}
      >
        {/* Pull Indicator for Mobile */}
        <div className="w-12 h-1.5 bg-slate-300 rounded-full mx-auto my-3 sm:hidden" />

        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-white sticky top-0 z-20">
          <div>
            <h2 className="text-lg font-black text-slate-900 tracking-tight">
              {language === 'sw' ? 'Menyu Kuu' : 'More'}
            </h2>
            <p className="text-xs text-slate-500 font-semibold">
              {language === 'sw' ? 'Huduma na vipengele vyote vya milemarket' : 'All management tools & workspaces'}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-2xl bg-slate-100 text-slate-600 hover:bg-slate-200 flex items-center justify-center transition-colors cursor-pointer"
            aria-label="Close menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Menu Items List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2 scrollbar-thin">
          {menuItems.map((item, idx) => {
            const Icon = item.icon;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => handleSelect(item.id)}
                className="w-full flex items-center justify-between p-3.5 rounded-2xl bg-white hover:bg-slate-50 border border-slate-100 hover:border-slate-200 transition-all text-left group cursor-pointer"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className={`w-11 h-11 rounded-2xl ${item.iconBg} ${item.iconColor} flex items-center justify-center flex-shrink-0 shadow-2xs group-hover:scale-105 transition-transform relative`}>
                    <Icon className="w-5 h-5" />
                    {item.hasDot && (
                      <span className="absolute -top-1 -right-1 w-3 h-3 bg-red-500 rounded-full border-2 border-white animate-pulse" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-extrabold text-slate-900 truncate group-hover:text-emerald-700 transition-colors">
                        {item.title}
                      </span>
                      {item.badge && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800">
                          {item.badge}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 font-medium truncate mt-0.5">
                      {item.subtitle}
                    </p>
                  </div>
                </div>

                <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-slate-700 group-hover:translate-x-0.5 transition-all flex-shrink-0 ml-2" />
              </button>
            );
          })}
        </div>

        {/* Footer Quick Info */}
        <div className="px-6 py-3 bg-slate-50 border-t border-slate-100 text-center">
          <p className="text-[11px] text-slate-500 font-bold">
            milemarket · Smart Business POS
          </p>
        </div>
      </div>
    </div>
  );
};
