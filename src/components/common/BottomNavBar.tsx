import React, { useState, useMemo } from 'react';
import { useErp } from '../../context/ErpContext';
import { MoreMenuModal } from './MoreMenuModal';
import {
  LayoutDashboard,
  ShoppingBag,
  Package,
  PieChart,
  Menu
} from 'lucide-react';

interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  highlight?: boolean;
  badge?: number;
}

export const BottomNavBar: React.FC = React.memo(() => {
  const { currentPage, setCurrentPage, language, db } = useErp();
  const [isMoreOpen, setIsMoreOpen] = useState(false);

  const handleNav = (pageId: string) => {
    setCurrentPage(pageId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navItems: NavItem[] = useMemo(() => [
    {
      id: 'dashboard',
      label: language === 'sw' ? 'Mwanzo' : 'Home',
      icon: LayoutDashboard
    },
    {
      id: 'sales',
      label: 'POS',
      icon: ShoppingBag,
      highlight: true
    },
    {
      id: 'products',
      label: language === 'sw' ? 'Bidhaa' : 'Products',
      icon: Package,
      badge: db.products.length > 0 ? db.products.length : undefined
    },
    {
      id: 'reports',
      label: language === 'sw' ? 'Ripoti' : 'Reports',
      icon: PieChart
    }
  ], [language, db.products.length]);

  return (
    <nav
      aria-label="Mobile Navigation"
      className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-lg border-t border-slate-200/80 px-2 py-1.5 shadow-[0_-8px_30px_rgba(0,0,0,0.08)] lg:hidden"
    >
      <div className="max-w-md mx-auto grid grid-cols-5 items-center gap-1">
        {navItems.map(item => {
          const Icon = item.icon;
          const isActive = currentPage === item.id;

          if (item.highlight) {
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className="relative flex flex-col items-center justify-center -top-3 cursor-pointer group focus:outline-none"
              >
                <div
                  className={`w-14 h-14 rounded-2xl flex items-center justify-center shadow-lg transition-transform active:scale-95 ${
                    isActive
                      ? 'bg-[#005B3A] text-white ring-4 ring-[#E8F5EF]'
                      : 'bg-[#005B3A] text-white hover:bg-[#00472D]'
                  }`}
                >
                  <Icon className="w-7 h-7" />
                </div>
                <span
                  className={`text-[13px] font-black tracking-tight mt-1 transition-colors ${
                    isActive ? 'text-[#005B3A]' : 'text-slate-700'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          }

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              className={`relative flex flex-col items-center justify-center py-1.5 px-1 rounded-xl transition-all cursor-pointer min-h-[52px] active:scale-95 ${
                isActive
                  ? 'text-[#005B3A] font-extrabold'
                  : 'text-slate-500 hover:text-slate-800 font-bold'
              }`}
            >
              <div className="relative">
                <Icon className={`w-6 h-6 transition-transform ${isActive ? 'scale-110 text-[#005B3A]' : ''}`} />
                {item.badge !== undefined && (
                  <span className="absolute -top-1.5 -right-2 bg-emerald-600 text-white text-[10px] font-black rounded-full px-1.5 py-0.2">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </div>
              <span className={`text-[12px] mt-1 truncate ${isActive ? 'font-black text-[#005B3A]' : 'font-bold'}`}>
                {item.label}
              </span>
              {isActive && (
                <span className="w-1.5 h-1.5 rounded-full bg-[#005B3A] mt-0.5" />
              )}
            </button>
          );
        })}

        {/* More / Menu Drawer Button */}
        <button
          type="button"
          onClick={() => setIsMoreOpen(true)}
          className="relative flex flex-col items-center justify-center py-1.5 px-1 rounded-xl text-slate-500 hover:text-slate-800 transition-all cursor-pointer min-h-[52px] active:scale-95"
        >
          <div className="relative">
            <Menu className="w-6 h-6" />
          </div>
          <span className="text-[12px] font-bold mt-1 text-slate-600">
            {language === 'sw' ? 'Menyu' : 'More'}
          </span>
        </button>
      </div>

      <MoreMenuModal isOpen={isMoreOpen} onClose={() => setIsMoreOpen(false)} />
    </nav>
  );
});
