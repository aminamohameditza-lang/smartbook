import React, { useState, useEffect } from 'react';
import { useErp } from '../../context/ErpContext';
import { BranchSelector } from './BranchSelector';
import { SyncStatusIndicator } from './SyncStatusIndicator';
import {
  Menu,
  Search,
  Mail,
  Bell,
  WifiOff,
  RefreshCw,
  Sun,
  Moon,
  LogIn
} from 'lucide-react';

interface HeaderProps {
  onOpenGlobalSearch: () => void;
}

export const Header: React.FC<HeaderProps> = React.memo(({ onOpenGlobalSearch }) => {
  const {
    currentPage,
    setCurrentPage,
    toggleSidebar,
    language,
    setLanguage,
    db,
    isOnline,
    pendingOfflineCount,
    setOfflineSyncModalOpen,
    isSyncingOffline,
    currentUser,
    isDarkMode,
    toggleDarkMode
  } = useErp();

  const [dateStr, setDateStr] = useState('');

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setDateStr(
        now.toLocaleDateString(language === 'sw' ? 'sw-TZ' : 'en-US', {
          weekday: 'long',
          month: 'long',
          day: 'numeric',
          year: 'numeric'
        })
      );
    };
    updateTime();
    const interval = setInterval(updateTime, 60000);
    return () => clearInterval(interval);
  }, [language]);

  const unreadCount = db.notifications.filter(n => !n.read).length;

  const getPageTitle = () => {
    switch (currentPage) {
      case 'dashboard': return language === 'sw' ? 'Ripoti ya Mauzo (Sales)' : 'Sales Report';
      case 'reports': return language === 'sw' ? 'Ripoti za Mauzo & Faida' : 'Sales Report';
      case 'branches': return language === 'sw' ? 'Matawi ya Biashara' : 'Branch Management';
      case 'customers': return language === 'sw' ? 'Orodha ya Wateja' : 'Consumer Directory';
      case 'suppliers': return language === 'sw' ? 'Wasambazaji wa Bidhaa' : 'Supplier Network';
      case 'products': return language === 'sw' ? 'Katalogi ya Bidhaa' : 'Products & Catalog';
      case 'inventory': return language === 'sw' ? 'Usimamizi wa Stoo & Ghala' : 'Inventory & Stock';
      case 'sales': return language === 'sw' ? 'Kaunta ya Mauzo (POS)' : 'Point of Sale (POS)';
      case 'orders': return language === 'sw' ? 'Maagizo & Ankara' : 'Invoices & Orders';
      case 'payments': return language === 'sw' ? 'Malipo na Miamala' : 'Transactions';
      case 'expenses': return language === 'sw' ? 'Matumizi & Gharama' : 'Expenses';
      case 'staff': return language === 'sw' ? 'Wafanyakazi & Timu' : 'Staff & Team';
      case 'scanner': return language === 'sw' ? 'Skena Msimbo Mstari' : 'Optical Scanner';
      case 'notifications': return language === 'sw' ? 'Arifa & Tahadhari' : 'Notifications';
      case 'audit': return language === 'sw' ? 'Kumbukumbu za Usalama' : 'Security Audit Trail';
      case 'settings': return language === 'sw' ? 'Mipangilio ya Mfumo' : 'System Settings';
      case 'profile': return language === 'sw' ? 'Wasifu / Akaunti Yangu' : 'My Account';
      case 'ai-assistant': return language === 'sw' ? 'Msaidizi wa AI' : 'AI Assistant';
      default: return 'Sales Report';
    }
  };

  const displayName = currentUser?.name || 'Antonio Samuel';
  const displayRole = currentUser?.role || 'Admin Officer';

  return (
    <header className="px-3 sm:px-6 lg:px-8 pt-4 sm:pt-5 pb-2.5 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 sm:gap-4 sticky top-0 z-30 bg-[#E7E5E2]/95 backdrop-blur-md">
      {/* Mobile Hamburger & Page Title with Formatted Date */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0 justify-self-start">
        <button
          onClick={toggleSidebar}
          className="lg:hidden w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-white shadow-xs border border-black/5 flex items-center justify-center text-slate-800 hover:text-[#0B3B24] cursor-pointer min-h-[40px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] flex-shrink-0"
          aria-label="Toggle Navigation"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="min-w-0">
          <h1 className="text-sm sm:text-xl lg:text-[26px] font-black text-slate-900 tracking-tight leading-tight truncate max-w-[120px] xs:max-w-[150px] sm:max-w-none">
            {getPageTitle()}
          </h1>
          <p className="text-[11px] sm:text-sm text-slate-500 font-semibold mt-0.5 truncate hidden md:block">
            {dateStr || 'Friday, October 12th 2025'}
          </p>
        </div>
      </div>

      {/* Permanently Centered Branch Selector */}
      <div className="justify-self-center min-w-0 px-1">
        <BranchSelector />
      </div>

      {/* Top Right Controls */}
      <div className="flex items-center gap-1.5 sm:gap-3 justify-self-end flex-shrink-0">
        {/* Language Switcher Pill */}
        <div className="hidden sm:flex items-center bg-white p-1 rounded-full border border-black/5 shadow-xs text-xs font-black min-h-[38px]">
          <button
            type="button"
            onClick={() => setLanguage('en')}
            className={`px-2.5 py-1 rounded-full text-xs font-black transition-all cursor-pointer ${
              language === 'en'
                ? 'bg-[#0B3B24] text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            EN
          </button>
          <button
            type="button"
            onClick={() => setLanguage('sw')}
            className={`px-2.5 py-1 rounded-full text-xs font-black transition-all cursor-pointer ${
              language === 'sw'
                ? 'bg-[#0B3B24] text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            SW
          </button>
        </div>

        {/* Real-Time Sync Status Indicator */}
        <SyncStatusIndicator />

        {/* Offline Sync Capsule (Quiet) */}
        {(!isOnline || pendingOfflineCount > 0) && (
          <button
            type="button"
            onClick={() => setOfflineSyncModalOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-black border shadow-xs bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100 transition-all cursor-pointer min-h-[38px]"
            title="Offline Sync Queue"
          >
            {isSyncingOffline ? (
              <RefreshCw className="w-3.5 h-3.5 text-emerald-700 animate-spin" />
            ) : (
              <WifiOff className="w-3.5 h-3.5 text-amber-700" />
            )}
            <span className="hidden md:inline font-bold">
              {pendingOfflineCount > 0 ? `${pendingOfflineCount} Pending` : 'Offline'}
            </span>
          </button>
        )}

        {/* Dark Mode Toggle Button */}
        <button
          onClick={toggleDarkMode}
          className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-white shadow-xs border border-black/5 flex items-center justify-center text-slate-600 hover:text-amber-500 hover:shadow-sm transition-all cursor-pointer min-h-[40px] min-w-[40px]"
          title={isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          aria-label="Toggle Dark Mode"
        >
          {isDarkMode ? (
            <Sun className="w-4 h-4 sm:w-5 sm:h-5 text-amber-400" />
          ) : (
            <Moon className="w-4 h-4 sm:w-5 sm:h-5 text-slate-700" />
          )}
        </button>

        {/* Global Search Circular Button */}
        <button
          onClick={onOpenGlobalSearch}
          className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-white shadow-xs border border-black/5 flex items-center justify-center text-slate-600 hover:text-[#0B3B24] hover:shadow-sm transition-all cursor-pointer min-h-[40px] min-w-[40px]"
          title="Search (Cmd+K)"
          aria-label="Search"
        >
          <Search className="w-4 h-4 sm:w-5 sm:h-5 text-slate-600" />
        </button>

        {/* Google Log In / Personal Details Button */}
        <button
          onClick={() => setCurrentPage('profile')}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-black text-xs shadow-sm transition-all cursor-pointer min-h-[40px]"
          title="Log in with Google / Personal Details"
          aria-label="Log in"
        >
          <LogIn className="w-4 h-4" />
          <span className="hidden sm:inline">Log In</span>
        </button>

        {/* Messages / Notifications Circular Button */}
        <button
          onClick={() => setCurrentPage('notifications')}
          className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-white shadow-xs border border-black/5 flex items-center justify-center text-slate-600 hover:text-[#0B3B24] hover:shadow-sm transition-all cursor-pointer relative min-h-[40px] min-w-[40px]"
          title="Notifications"
          aria-label="Notifications"
        >
          <Mail className="w-4 h-4 sm:w-5 sm:h-5 text-slate-600" />
          {unreadCount > 0 && (
            <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-red-500 ring-2 ring-white animate-pulse" />
          )}
        </button>
      </div>
    </header>
  );
});
