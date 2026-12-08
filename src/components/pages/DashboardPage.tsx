import React, { useState, useMemo } from 'react';
import { useErp } from '../../context/ErpContext';
import { QuickActionsFab } from '../dashboard/QuickActionsFab';
import { LowStockAlertCard } from '../dashboard/LowStockAlertCard';
import {
  TrendingUp,
  TrendingDown,
  ShoppingCart,
  Receipt,
  Users,
  Package,
  CreditCard,
  Building2,
  MapPin,
  ArrowUpRight,
  Eye,
  Printer,
  ChevronDown,
  Sparkles,
  ShoppingBag,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  Calendar,
  Plus,
  Boxes,
  FileText,
  BarChart3,
  Palette,
  Scale,
  RefreshCw,
  AlertTriangle
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell
} from 'recharts';
import {
  DASHBOARD_THEMES,
  getStoredDashboardTheme,
  setStoredDashboardTheme,
  DashboardThemeKey
} from '../../utils/dashboardTheme';

export const DashboardPage: React.FC = () => {
  const {
    db,
    setCurrentPage,
    formatCurrency,
    formatDateTime,
    setSelectedOrderForInvoice,
    language,
    t,
    activeBranchId,
    currentUser,
    isInitialHydrating,
    isSyncingData,
    dataSyncError,
    refreshOrganizationData
  } = useErp();

  const [periodFilter, setPeriodFilter] = useState<'year' | 'month' | 'today'>('year');
  const [productPeriod, setProductPeriod] = useState<'today' | 'month' | 'all'>('month');

  // Dashboard Theme Key state (persisted)
  const [themeKey, setThemeKey] = useState<DashboardThemeKey>(() => getStoredDashboardTheme());
  const currentTheme = DASHBOARD_THEMES[themeKey] || DASHBOARD_THEMES.emerald;

  const handleSelectTheme = (newKey: DashboardThemeKey) => {
    setThemeKey(newKey);
    setStoredDashboardTheme(newKey);
  };

  // Compute Metrics respecting branch filter
  const branchOrders = useMemo(() => {
    if (activeBranchId === 'all') return db.orders;
    return db.orders.filter(o => o.branchId === activeBranchId);
  }, [db.orders, activeBranchId]);

  const completedOrders = useMemo(
    () => branchOrders.filter(o => o.status === 'Completed'),
    [branchOrders]
  );
  const totalSales = useMemo(
    () => completedOrders.reduce((sum, o) => sum + (Number(o.total) || 0), 0),
    [completedOrders]
  );

  // Today's Date String (YYYY-MM-DD), This Week (Mon-Sun), This Month & Prior Month
  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);

  const periodComparisons = useMemo(() => {
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth();
    const prevMonthDate = new Date(curYear, curMonth - 1, 1);
    const prevYear = prevMonthDate.getFullYear();
    const prevMonth = prevMonthDate.getMonth();

    // Start of current week (Monday)
    const dayOfWeek = now.getDay();
    const diffToMon = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const weekStart = new Date(curYear, curMonth, now.getDate() - diffToMon);
    weekStart.setHours(0, 0, 0, 0);

    let curMonthSales = 0;
    let curMonthOrdersCount = 0;
    let prevMonthSales = 0;
    let prevMonthOrdersCount = 0;
    let weekSales = 0;
    let posSales = 0;
    let posCount = 0;
    let manualSales = 0;
    let manualCount = 0;

    completedOrders.forEach(o => {
      const amt = Number(o.total) || 0;
      const d = new Date(o.createdAt);
      if (!Number.isNaN(d.getTime())) {
        if (d >= weekStart) {
          weekSales += amt;
        }
        if (d.getFullYear() === curYear && d.getMonth() === curMonth) {
          curMonthSales += amt;
          curMonthOrdersCount += 1;
        } else if (d.getFullYear() === prevYear && d.getMonth() === prevMonth) {
          prevMonthSales += amt;
          prevMonthOrdersCount += 1;
        }
      }
      if ((o.saleSource || 'POS') === 'Manual Sale') {
        manualSales += amt;
        manualCount += 1;
      } else {
        posSales += amt;
        posCount += 1;
      }
    });

    const formatDelta = (cur: number, prev: number) => {
      if (prev === 0) {
        if (cur === 0) return { label: '0.0%', direction: 'neutral' as const };
        return { label: language === 'sw' ? 'Mwezi Mpya' : 'First Period', direction: 'up' as const };
      }
      const pct = ((cur - prev) / prev) * 100;
      const rounded = Math.round(pct * 10) / 10;
      if (rounded > 0) return { label: `+${rounded}%`, direction: 'up' as const };
      if (rounded < 0) return { label: `${rounded}%`, direction: 'down' as const };
      return { label: '0.0%', direction: 'neutral' as const };
    };

    return {
      curMonthSales,
      prevMonthSales,
      curMonthOrdersCount,
      prevMonthOrdersCount,
      weekSales,
      posSales,
      posCount,
      manualSales,
      manualCount,
      salesDelta: formatDelta(curMonthSales, prevMonthSales),
      ordersDelta: formatDelta(curMonthOrdersCount, prevMonthOrdersCount)
    };
  }, [completedOrders, language]);

  const todayCompletedOrders = useMemo(() => {
    return completedOrders.filter(o => (o.createdAt || '').startsWith(todayStr));
  }, [completedOrders, todayStr]);

  const todaySales = useMemo(() => {
    return todayCompletedOrders.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
  }, [todayCompletedOrders]);

  const todayProfit = useMemo(() => {
    if (todayCompletedOrders.length === 0) return 0;
    return todayCompletedOrders.reduce((sum, o) => {
      const cost = o.items.reduce((c, it) => {
        const prod = db.products.find(p => p.id === it.productId);
        return c + (it.quantity * (prod?.purchasePrice || 0));
      }, 0);
      return sum + (Number(o.total) - cost);
    }, 0);
  }, [todayCompletedOrders, db.products]);

  const totalCostOfGoods = useMemo(() => {
    return completedOrders.reduce((sum, o) => {
      const cost = o.items.reduce((c, it) => {
        const prod = db.products.find(p => p.id === it.productId);
        return c + (it.quantity * (prod?.purchasePrice || 0));
      }, 0);
      return sum + cost;
    }, 0);
  }, [completedOrders, db.products]);

  const branchPayments = useMemo(() => {
    if (activeBranchId === 'all') return db.payments;
    return db.payments.filter(p => p.branchId === activeBranchId);
  }, [db.payments, activeBranchId]);

  const totalRevenue = useMemo(
    () => branchPayments.filter(p => p.status === 'Paid').reduce((sum, p) => sum + (Number(p.amount) || 0), 0),
    [branchPayments]
  );

  const branchExpenses = useMemo(() => {
    if (activeBranchId === 'all') return db.expenses;
    return db.expenses.filter(e => e.branchId === activeBranchId);
  }, [db.expenses, activeBranchId]);

  const totalExpenses = useMemo(
    () => branchExpenses.filter(e => e.status === 'Approved').reduce((sum, e) => sum + (Number(e.amount) || 0), 0),
    [branchExpenses]
  );

  const netProfit = totalSales - totalCostOfGoods - totalExpenses;

  const branchProducts = useMemo(() => {
    if (activeBranchId === 'all') return db.products;
    return db.products.filter(p => p.branchId === activeBranchId);
  }, [db.products, activeBranchId]);

  const totalProductsSold = useMemo(() => {
    return completedOrders.reduce((acc, order) => {
      return acc + order.items.reduce((sum, item) => sum + item.quantity, 0);
    }, 0);
  }, [completedOrders]);

  const uniqueCustomersCount = useMemo(() => {
    const custIds = new Set(completedOrders.map(o => o.customerId).filter(Boolean));
    return Math.max(custIds.size, db.customers.length);
  }, [completedOrders, db.customers]);

  const lowStockCount = useMemo(() => {
    return branchProducts.filter(p => p.quantity <= (p.minStock ?? 5)).length;
  }, [branchProducts]);

  const pendingPaymentsOrders = useMemo(() => {
    return branchOrders.filter(
      o =>
        o.status !== 'Cancelled' &&
        o.status !== 'Refunded' &&
        (o.status === 'Pending' ||
          o.paymentStatus === 'Pending' ||
          o.paymentStatus === 'Partial' ||
          o.paymentStatus === 'Pending Verification')
    );
  }, [branchOrders]);

  const pendingVerificationCount = useMemo(() => {
    return branchOrders.filter(
      o =>
        o.status !== 'Cancelled' &&
        o.status !== 'Refunded' &&
        o.paymentStatus === 'Pending Verification'
    ).length;
  }, [branchOrders]);

  const pendingPaymentsTotal = useMemo(() => {
    return pendingPaymentsOrders.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
  }, [pendingPaymentsOrders]);

  // Monthly / Daily Data for the Bar Chart computed dynamically from real sales data
  const monthlyHabitsData = useMemo(() => {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth();

    if (periodFilter === 'month') {
      const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
      const dailySales: Record<number, number> = {};
      const dailyUnits: Record<number, number> = {};
      completedOrders.forEach(o => {
        const d = new Date(o.createdAt);
        if (d.getFullYear() === currentYear && d.getMonth() === currentMonth) {
          const day = d.getDate();
          dailySales[day] = (dailySales[day] || 0) + (Number(o.total) || 0);
          dailyUnits[day] = (dailyUnits[day] || 0) + o.items.reduce((s, it) => s + it.quantity, 0);
        }
      });
      return Array.from({ length: daysInMonth }, (_, i) => {
        const day = i + 1;
        return {
          key: String(day),
          sales: dailySales[day] || 0,
          seen: dailyUnits[day] || 0
        };
      });
    }

    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const monthlySales: Record<number, number> = {};
    const monthlySeen: Record<number, number> = {};
    for (let i = 0; i < 12; i++) {
      monthlySales[i] = 0;
      monthlySeen[i] = 0;
    }

    completedOrders.forEach(o => {
      const d = new Date(o.createdAt);
      if (d.getFullYear() === currentYear) {
        const m = d.getMonth();
        if (m >= 0 && m < 12) {
          monthlySales[m] = (monthlySales[m] || 0) + (Number(o.total) || 0);
          monthlySeen[m] = (monthlySeen[m] || 0) + o.items.reduce((s, it) => s + it.quantity, 0);
        }
      }
    });

    return monthNames.map((name, idx) => ({
      key: name,
      sales: monthlySales[idx] || 0,
      seen: monthlySeen[idx] || 0
    }));
  }, [completedOrders, periodFilter]);

  // Category breakdown for Product Statistic Donut Chart computed dynamically from real data
  const categoryStats = useMemo(() => {
    const palette = currentTheme.categoryPalette;
    const catSales: Record<string, { name: string; value: number }> = {};
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth();

    const filteredOrders = completedOrders.filter(o => {
      if (productPeriod === 'today') return (o.createdAt || '').startsWith(todayStr);
      if (productPeriod === 'month') {
        const d = new Date(o.createdAt);
        return d.getFullYear() === curYear && d.getMonth() === curMonth;
      }
      return true;
    });

    filteredOrders.forEach(o => {
      o.items.forEach(it => {
        const prod = db.products.find(p => p.id === it.productId);
        const catId = prod?.categoryId || 'general';
        const cat = db.categories.find(c => c.id === catId);
        const catName = cat ? cat.name : 'General Items';
        if (!catSales[catId]) {
          catSales[catId] = { name: catName, value: 0 };
        }
        catSales[catId].value += it.quantity;
      });
    });

    // If no sales in selected window, but products exist in catalog, show stock inventory per category
    if (Object.keys(catSales).length === 0 && branchProducts.length > 0) {
      branchProducts.forEach(prod => {
        const catId = prod.categoryId || 'general';
        const cat = db.categories.find(c => c.id === catId);
        const catName = cat ? cat.name : 'General Items';
        if (!catSales[catId]) {
          catSales[catId] = { name: catName, value: 0 };
        }
        catSales[catId].value += prod.quantity;
      });
    }

    const entries = Object.values(catSales).filter(c => c.value > 0);
    return entries.map((entry, idx) => ({
      name: entry.name,
      value: entry.value,
      color: palette[idx % palette.length],
      growth: `${entry.value} pcs`,
      isPos: true
    }));
  }, [completedOrders, branchProducts, db.products, db.categories, currentTheme, productPeriod, todayStr]);

  // Top Selling Products ranked
  const topProductsList = useMemo(() => {
    const productMap: Record<string, { qty: number; revenue: number }> = {};
    completedOrders.forEach(o => {
      o.items.forEach(it => {
        if (!productMap[it.productId]) {
          productMap[it.productId] = { qty: 0, revenue: 0 };
        }
        productMap[it.productId].qty += it.quantity;
        productMap[it.productId].revenue += it.quantity * it.price;
      });
    });

    return Object.entries(productMap)
      .map(([id, stats]) => ({
        product: db.products.find(p => p.id === id),
        qty: stats.qty,
        revenue: stats.revenue
      }))
      .filter(item => Boolean(item.product))
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 5);
  }, [completedOrders, db.products]);

  // Recent 5 Invoices
  const recentOrders = useMemo(() => {
    return [...branchOrders]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 5);
  }, [branchOrders]);

  // Formatted date matching "Friday, October 12th 2025" in user reference image
  const formattedDateStr = useMemo(() => {
    const d = new Date();
    const dayName = d.toLocaleDateString(language === 'sw' ? 'sw-TZ' : 'en-US', { weekday: 'long' });
    const monthName = d.toLocaleDateString(language === 'sw' ? 'sw-TZ' : 'en-US', { month: 'long' });
    const day = d.getDate();
    const year = d.getFullYear();
    const suffix = (day === 1 || day === 21 || day === 31) ? 'st' : (day === 2 || day === 22) ? 'nd' : (day === 3 || day === 23) ? 'rd' : 'th';
    return language === 'sw' ? `${dayName}, ${day} ${monthName} ${year}` : `${dayName}, ${monthName} ${day}${suffix} ${year}`;
  }, [language]);

  // Dynamic Time-Based Greeting
  const dynamicGreeting = useMemo(() => {
    const now = new Date();
    const hours = now.getHours();
    let greeting = 'Good evening';
    if (hours >= 5 && hours < 12) {
      greeting = 'Good morning';
    } else if (hours >= 12 && hours < 17) {
      greeting = 'Good afternoon';
    } else if (hours >= 17 && hours < 21) {
      greeting = 'Good evening';
    } else {
      greeting = 'Good night';
    }

    if (language === 'sw') {
      if (hours >= 5 && hours < 12) greeting = 'Habari za asubuhi';
      else if (hours >= 12 && hours < 17) greeting = 'Habari za mchana';
      else if (hours >= 17 && hours < 21) greeting = 'Habari za jioni';
      else greeting = 'Usiku mwema';
    }

    const name = currentUser?.name || currentUser?.email || 'Valued User';
    return `${greeting}, ${name.toUpperCase()}`;
  }, [language, currentUser]);

  return (
    <div className="space-y-6 sm:space-y-8 max-w-7xl mx-auto pb-12 animate-fade-in">
      {/* Dynamic Time-Based User Greeting Banner */}
      <div className="flex items-center justify-between bg-white px-5 py-3.5 rounded-2xl border border-black/5 shadow-xs">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#0B3B24] flex items-center justify-center font-black text-base shadow-2xs border border-emerald-100 flex-shrink-0">
            👋
          </div>
          <div className="min-w-0">
            <div className="text-[11px] text-slate-500 font-bold uppercase tracking-wider">
              {language === 'sw' ? 'Karibu Tena' : 'Welcome back'}
            </div>
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900 tracking-tight truncate">
              {dynamicGreeting}
            </h2>
          </div>
        </div>
        <div className="hidden sm:flex items-center gap-2 text-xs font-bold text-slate-600 bg-slate-100 px-3 py-1.5 rounded-full flex-shrink-0">
          <span className="w-2 h-2 rounded-full bg-emerald-500" />
          <span>{currentUser?.role || 'Staff Officer'}</span>
        </div>
      </div>

      {(isInitialHydrating || isSyncingData) && (
        <div className="flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-emerald-50/80 border border-emerald-200/70 text-emerald-900 text-xs font-semibold">
          <RefreshCw className="w-4 h-4 animate-spin text-emerald-700 flex-shrink-0" />
          <span>
            {language === 'sw'
              ? 'Inapakia rekodi za biashara kutoka kwenye hifadhidata...'
              : 'Restoring saved business records across branches...'}
          </span>
        </div>
      )}

      {dataSyncError && !isSyncingData && (
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />
            <span className="truncate">{dataSyncError}</span>
          </div>
          <button
            type="button"
            onClick={() => refreshOrganizationData()}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold transition-colors flex-shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            <span>{language === 'sw' ? 'Jaribu tena' : 'Retry Sync'}</span>
          </button>
        </div>
      )}

      {/* ======================================================== */}
      {/* 1. SALES REPORT HEADER & SIGNATURE HERO CARDS (Ref Image Match) */}
      {/* ======================================================== */}
      <div className="space-y-4">
        {/* Header: "Sales Report" & Subtitle: "Friday, October 12th 2025" with Live Color Switcher */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-black text-slate-900 tracking-tight">
              {language === 'sw' ? 'Ripoti ya Mauzo' : 'Sales Report'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 font-semibold mt-0.5">
              {formattedDateStr}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Live Dashboard Color Theme Selector */}
            <div className="flex items-center gap-1.5 bg-white p-1.5 rounded-full border border-slate-200/90 shadow-2xs">
              <div className="flex items-center gap-1 text-[11px] font-bold text-slate-500 pl-1.5 pr-1">
                <Palette className="w-3.5 h-3.5 text-slate-400" />
                <span className="hidden sm:inline">{language === 'sw' ? 'Rangi:' : 'Theme:'}</span>
              </div>
              {Object.values(DASHBOARD_THEMES).map(th => {
                const isActive = th.id === themeKey;
                return (
                  <button
                    key={th.id}
                    type="button"
                    onClick={() => handleSelectTheme(th.id)}
                    className={`w-6 h-6 rounded-full transition-all duration-200 flex items-center justify-center cursor-pointer ${
                      isActive
                        ? 'scale-110 shadow-xs'
                        : 'opacity-70 hover:opacity-100 hover:scale-105'
                    }`}
                    style={{
                      backgroundColor: th.dotBg,
                      boxShadow: isActive ? `0 0 0 2px #ffffff, 0 0 0 4px ${th.dotBg}` : undefined
                    }}
                    title={`${language === 'sw' ? th.nameSw : th.name}: ${th.description}`}
                    aria-label={`${th.name} theme`}
                  >
                    {isActive && (
                      <span className="w-1.5 h-1.5 rounded-full bg-white shadow-2xs" />
                    )}
                  </button>
                );
              })}
            </div>

            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-slate-200 text-xs font-bold text-slate-700 shadow-2xs">
              <Building2 className={`w-3.5 h-3.5 ${currentTheme.accentText}`} />
              <span>
                {db.settings.businessName && db.settings.businessName.toLowerCase() !== 'milemarket'
                  ? `${db.settings.businessName} · Smart Business`
                  : 'milemarket · Smart Business'}
              </span>
            </span>
          </div>
        </div>

        {/* The 2 Signature Hero Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
          {/* CARD 1: Executive Total Sales Hero Card */}
          <div className={`bg-gradient-to-br ${currentTheme.heroGradient} text-white rounded-3xl p-6 sm:p-7 shadow-lg relative overflow-hidden flex flex-col justify-between min-h-[195px] border ${currentTheme.heroBorder} transition-all hover:shadow-xl`}>
            {/* Subtle decorative dot grid background pattern */}
            <div className="absolute inset-0 bg-[radial-gradient(#ffffff18_1.5px,transparent_1.5px)] [background-size:20px_20px] pointer-events-none" />
            <div className="absolute top-0 right-0 w-64 h-64 bg-white/10 rounded-full blur-3xl pointer-events-none" />

            <div className="relative z-10 flex items-start justify-between">
              <div className="w-12 h-12 rounded-2xl bg-white text-slate-900 flex items-center justify-center shadow-md">
                <FileText className="w-6 h-6 text-slate-900" />
              </div>

              <div className={`inline-flex items-center gap-1 px-3 py-1 rounded-full ${currentTheme.heroBadgeBg} font-black text-xs shadow-xs tabular-nums`}>
                <span>{periodComparisons.salesDelta.label}</span>
              </div>
            </div>

            <div className="relative z-10 mt-6 flex items-end justify-between gap-4">
              <div>
                <span className={`text-xs sm:text-sm font-bold ${currentTheme.heroSubtleText} block`}>
                  {language === 'sw' ? 'Jumla ya Mauzo Halisi' : 'Total Net Sales'}
                </span>
                <div className="text-3xl sm:text-4xl lg:text-5xl font-black text-white tracking-tight mt-1 font-mono tabular-nums">
                  {formatCurrency(totalSales)}
                </div>
              </div>

              <div className="text-right">
                <span className={`text-xs ${currentTheme.heroSubtleText} font-bold block tabular-nums`}>
                  {language === 'sw' ? 'Mwezi huu' : 'This Month'}: {formatCurrency(periodComparisons.curMonthSales)}
                </span>
                <span className={`text-[11px] ${currentTheme.heroSubtleText} opacity-80 font-semibold block tabular-nums`}>
                  POS: {periodComparisons.posCount} · Manual: {periodComparisons.manualCount}
                </span>
              </div>
            </div>
          </div>

          {/* CARD 2: Crisp Clean White Total Orders Card */}
          <div className="bg-white text-slate-900 rounded-3xl p-6 sm:p-7 border border-slate-200/90 shadow-sm relative overflow-hidden flex flex-col justify-between min-h-[195px] transition-all hover:shadow-md">
            <div className="absolute inset-0 bg-[radial-gradient(#e2e8f0_1.5px,transparent_1.5px)] [background-size:20px_20px] pointer-events-none" />

            <div className="relative z-10 flex items-start justify-between">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-700 flex items-center justify-center shadow-xs">
                <BarChart3 className="w-6 h-6 text-slate-700" />
              </div>

              <div className={`inline-flex items-center gap-1 px-3 py-1 rounded-full ${currentTheme.softBadgeBg} ${currentTheme.softBadgeText} font-black text-xs border ${currentTheme.softBadgeBorder} shadow-2xs tabular-nums`}>
                <span>{periodComparisons.ordersDelta.label}</span>
              </div>
            </div>

            <div className="relative z-10 mt-6 flex items-end justify-between gap-4">
              <div>
                <span className="text-xs sm:text-sm font-bold text-slate-500 block">
                  {language === 'sw' ? 'Jumla ya Maagizo Halisi' : 'Completed Orders'}
                </span>
                <div className="text-3xl sm:text-4xl lg:text-5xl font-black text-slate-900 tracking-tight mt-1 font-mono tabular-nums">
                  {completedOrders.length.toLocaleString()}
                </div>
              </div>

              <div className="text-right">
                <span className="text-xs text-slate-500 font-bold block tabular-nums">
                  {language === 'sw' ? 'Mwezi huu vs Uliopita' : 'Month vs Prior'}: {periodComparisons.curMonthOrdersCount} vs {periodComparisons.prevMonthOrdersCount}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Quick Action Navigation Buttons */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => setCurrentPage('sales')}
            className={`flex items-center justify-center gap-2 px-3 sm:px-4 py-3 ${currentTheme.primaryBtnBg} rounded-2xl font-black text-xs sm:text-sm shadow-sm transition-all active:scale-95 cursor-pointer min-h-[48px]`}
          >
            <ShoppingBag className="w-4 h-4 sm:w-5 sm:h-5 text-white/95" />
            <span>{language === 'sw' ? 'Fungua POS' : 'POS Register'}</span>
          </button>

          <button
            type="button"
            onClick={() => setCurrentPage('products')}
            className="flex items-center justify-center gap-2 px-3 sm:px-4 py-3 bg-white hover:bg-slate-50 text-slate-800 rounded-2xl font-black text-xs sm:text-sm border border-slate-200/90 shadow-2xs transition-all active:scale-95 cursor-pointer min-h-[48px]"
          >
            <Plus className={`w-4 h-4 sm:w-5 sm:h-5 ${currentTheme.accentText}`} />
            <span>{language === 'sw' ? '+ Bidhaa Mpya' : '+ Add Product'}</span>
          </button>

          <button
            type="button"
            onClick={() => setCurrentPage('customers')}
            className="flex items-center justify-center gap-2 px-3 sm:px-4 py-3 bg-white hover:bg-slate-50 text-slate-800 rounded-2xl font-black text-xs sm:text-sm border border-slate-200/90 shadow-2xs transition-all active:scale-95 cursor-pointer min-h-[48px]"
          >
            <Users className={`w-4 h-4 sm:w-5 sm:h-5 ${currentTheme.accentText}`} />
            <span>{language === 'sw' ? '+ Sajili Mteja' : '+ Add Customer'}</span>
          </button>

          <button
            type="button"
            onClick={() => setCurrentPage('expenses')}
            className="flex items-center justify-center gap-2 px-3 sm:px-4 py-3 bg-white hover:bg-slate-50 text-slate-800 rounded-2xl font-black text-xs sm:text-sm border border-slate-200/90 shadow-2xs transition-all active:scale-95 cursor-pointer min-h-[48px]"
          >
            <Receipt className={`w-4 h-4 sm:w-5 sm:h-5 ${currentTheme.accentText}`} />
            <span>{language === 'sw' ? '+ Weka Matumizi' : '+ Record Expense'}</span>
          </button>

          <button
            type="button"
            onClick={() => setCurrentPage('reports')}
            className="flex items-center justify-center gap-2 px-3 sm:px-4 py-3 bg-white hover:bg-slate-50 text-slate-800 rounded-2xl font-black text-xs sm:text-sm border border-slate-200/90 shadow-2xs transition-all active:scale-95 cursor-pointer min-h-[48px]"
          >
            <BarChart3 className={`w-4 h-4 sm:w-5 sm:h-5 ${currentTheme.accentText}`} />
            <span>{language === 'sw' ? 'Ripoti & Takwimu' : 'Reports & Analytics'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              localStorage.setItem('nexus_reports_tab', 'comparative');
              setCurrentPage('reports');
            }}
            className="flex items-center justify-center gap-2 px-3 sm:px-4 py-3 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 rounded-2xl font-black text-xs sm:text-sm border border-emerald-200/90 shadow-2xs transition-all active:scale-95 cursor-pointer min-h-[48px]"
            title="Compare branch performance side-by-side"
          >
            <Scale className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-700" />
            <span>{language === 'sw' ? 'Linganisha Matawi' : 'Compare Branches'}</span>
          </button>
        </div>
      </div>

      {/* ======================================================== */}
      {/* 2. CORE STATISTIC CARDS (7 Primary Metrics with Huge Bold Typography) */}
      {/* ======================================================== */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        {/* CARD 1: Today's Sales */}
        <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/80 shadow-xs flex flex-col justify-between min-h-[175px] card-hover">
          <div className="flex items-start justify-between">
            <div className={`w-12 h-12 rounded-2xl ${currentTheme.softBadgeBg} ${currentTheme.softBadgeText} flex items-center justify-center shadow-xs`}>
              <Receipt className="w-6 h-6" />
            </div>

            <span className={`inline-flex items-center gap-1 ${currentTheme.softBadgeBg} ${currentTheme.softBadgeText} font-black text-xs px-3 py-1 rounded-full border ${currentTheme.softBadgeBorder}`}>
              <TrendingUp className="w-3.5 h-3.5" />
              <span>{todayCompletedOrders.length} {language === 'sw' ? 'Mauzo' : 'Sales'}</span>
            </span>
          </div>

          <div className="mt-4">
            <span className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-slate-500 block">
              {language === 'sw' ? 'Mauzo ya Leo' : "Today's Sales"}
            </span>
            <div className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight mt-0.5 font-mono tabular-nums">
              {formatCurrency(todaySales)}
            </div>
            <div className="flex items-center justify-between text-xs text-slate-500 mt-2 pt-2 border-t border-slate-100 font-semibold tabular-nums">
              <span>{language === 'sw' ? 'Wiki Hii' : 'This Week'}</span>
              <span className={`font-extrabold ${currentTheme.accentText}`}>{formatCurrency(periodComparisons.weekSales)}</span>
            </div>
          </div>
        </div>

        {/* CARD 2: Today's Profit */}
        <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/80 shadow-xs flex flex-col justify-between min-h-[175px] card-hover">
          <div className="flex items-start justify-between">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-800 flex items-center justify-center shadow-xs">
              <TrendingUp className="w-6 h-6 text-emerald-700" />
            </div>

            <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-800 font-black text-xs px-3 py-1 rounded-full">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
              <span>{language === 'sw' ? 'Faida Halisi' : 'Net Margin'}</span>
            </span>
          </div>

          <div className="mt-4">
            <span className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-slate-500 block">
              {language === 'sw' ? 'Faida ya Leo' : "Today's Profit"}
            </span>
            <div className="text-2xl sm:text-3xl font-black text-emerald-700 tracking-tight mt-0.5 font-mono tabular-nums">
              {formatCurrency(todayProfit)}
            </div>
            <div className="flex items-center justify-between text-xs text-slate-500 mt-2 pt-2 border-t border-slate-100 font-semibold tabular-nums">
              <span>{language === 'sw' ? 'Faida Halisi Yote' : 'Lifetime Net Profit'}</span>
              <span className="font-extrabold text-emerald-800">{formatCurrency(netProfit)}</span>
            </div>
          </div>
        </div>

        {/* CARD 3: Total Products in Catalog */}
        <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/80 shadow-xs flex flex-col justify-between min-h-[175px] card-hover">
          <div className="flex items-start justify-between">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-700 flex items-center justify-center">
              <Package className="w-6 h-6 text-slate-700" />
            </div>

            <span className="inline-flex items-center gap-1 bg-slate-100 text-slate-700 font-black text-xs px-3 py-1 rounded-full">
              <span>{branchProducts.length} SKU</span>
            </span>
          </div>

          <div className="mt-4">
            <span className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-slate-500 block">
              {language === 'sw' ? 'Jumla ya Bidhaa' : 'Total Products'}
            </span>
            <div className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight mt-0.5 font-mono">
              {branchProducts.length.toLocaleString()}
            </div>
            <div className="flex items-center justify-between text-xs text-slate-500 mt-2 pt-2 border-t border-slate-100 font-semibold">
              <span>{language === 'sw' ? 'Bidhaa Zilizouzwa' : 'Units Sold'}</span>
              <span className="font-extrabold text-slate-800">{totalProductsSold} pcs</span>
            </div>
          </div>
        </div>

        {/* CARD 4: Low Stock Alert Count */}
        <div className={`rounded-3xl p-5 sm:p-6 border shadow-xs flex flex-col justify-between min-h-[175px] card-hover ${
          lowStockCount > 0 ? 'bg-amber-50/70 border-amber-300' : 'bg-white border-slate-200/80'
        }`}>
          <div className="flex items-start justify-between">
            <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${
              lowStockCount > 0 ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-700'
            }`}>
              <Boxes className="w-6 h-6" />
            </div>

            <span className={`inline-flex items-center gap-1 font-black text-xs px-3 py-1 rounded-full ${
              lowStockCount > 0 ? 'bg-amber-200 text-amber-950' : 'bg-emerald-50 text-emerald-800'
            }`}>
              {lowStockCount > 0 ? (
                <>
                  <TrendingDown className="w-3.5 h-3.5 text-amber-900" />
                  <span>{lowStockCount} {language === 'sw' ? 'Zimepungua' : 'Alerts'}</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Optimal</span>
                </>
              )}
            </span>
          </div>

          <div className="mt-4">
            <span className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-slate-500 block">
              {language === 'sw' ? 'Bidhaa Zenye Upungufu' : 'Low Stock'}
            </span>
            <div className={`text-2xl sm:text-3xl font-black tracking-tight mt-0.5 font-mono ${
              lowStockCount > 0 ? 'text-amber-900' : 'text-slate-900'
            }`}>
              {lowStockCount} {language === 'sw' ? 'Bidhaa' : 'Items'}
            </div>
            <div className="flex items-center justify-between text-xs text-slate-500 mt-2 pt-2 border-t border-slate-100 font-semibold">
              <span>{language === 'sw' ? 'Hali ya Stoo' : 'Inventory Health'}</span>
              <span className={`font-extrabold ${lowStockCount > 0 ? 'text-amber-800' : 'text-emerald-700'}`}>
                {lowStockCount > 0 ? 'Restock Needed' : 'All Stock OK'}
              </span>
            </div>
          </div>
        </div>

        {/* CARD 5: Customers */}
        <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/80 shadow-xs flex flex-col justify-between min-h-[175px] card-hover">
          <div className="flex items-start justify-between">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-700 flex items-center justify-center">
              <Users className="w-6 h-6 text-slate-700" />
            </div>

            <span className={`inline-flex items-center gap-1 ${currentTheme.softBadgeBg} ${currentTheme.softBadgeText} font-black text-xs px-3 py-1 rounded-full border ${currentTheme.softBadgeBorder}`}>
              <span>Active</span>
            </span>
          </div>

          <div className="mt-4">
            <span className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-slate-500 block">
              {language === 'sw' ? 'Jumla ya Wateja' : 'Customers'}
            </span>
            <div className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight mt-0.5 font-mono">
              {uniqueCustomersCount.toLocaleString()}
            </div>
            <div className="flex items-center justify-between text-xs text-slate-500 mt-2 pt-2 border-t border-slate-100 font-semibold">
              <span>{language === 'sw' ? 'Wateja Waliosajiliwa' : 'Customer Profiles'}</span>
              <span className="font-extrabold text-slate-800">{db.customers.length}</span>
            </div>
          </div>
        </div>

        {/* CARD 6: Expenses */}
        <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/80 shadow-xs flex flex-col justify-between min-h-[175px] card-hover">
          <div className="flex items-start justify-between">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-700 flex items-center justify-center">
              <Receipt className="w-6 h-6 text-slate-700" />
            </div>

            <span className="inline-flex items-center gap-1 bg-red-50 text-red-800 font-black text-xs px-3 py-1 rounded-full">
              <span>{branchExpenses.length} Records</span>
            </span>
          </div>

          <div className="mt-4">
            <span className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-slate-500 block">
              {language === 'sw' ? 'Matumizi na Gharama' : 'Expenses'}
            </span>
            <div className="text-2xl sm:text-3xl font-black text-red-700 tracking-tight mt-0.5 font-mono">
              {formatCurrency(totalExpenses)}
            </div>
            <div className="flex items-center justify-between text-xs text-slate-500 mt-2 pt-2 border-t border-slate-100 font-semibold">
              <span>{language === 'sw' ? 'Yaliyoidhinishwa' : 'Approved Total'}</span>
              <span className="font-extrabold text-slate-800">{branchExpenses.filter(e => e.status === 'Approved').length} Items</span>
            </div>
          </div>
        </div>

        {/* CARD 7: Pending Payments */}
        <div className={`sm:col-span-2 rounded-3xl p-5 sm:p-6 border shadow-xs flex flex-col justify-between min-h-[175px] card-hover ${
          pendingPaymentsOrders.length > 0 ? 'bg-orange-50/70 border-orange-300' : 'bg-white border-slate-200/80'
        }`}>
          <div className="flex items-start justify-between">
            <div className="w-12 h-12 rounded-2xl bg-orange-100 text-orange-900 flex items-center justify-center">
              <CreditCard className="w-6 h-6" />
            </div>

            <span className="inline-flex items-center gap-1 bg-orange-100 text-orange-900 font-black text-xs px-3 py-1 rounded-full">
              <span>{pendingPaymentsOrders.length} {language === 'sw' ? 'Hazijalipwa' : 'Unpaid'}</span>
            </span>
          </div>

          <div className="mt-4">
            <span className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-slate-500 block">
              {language === 'sw' ? 'Malipo Yanayosubiriwa' : 'Pending Payments'}
            </span>
            <div className="text-2xl sm:text-3xl font-black text-orange-800 tracking-tight mt-0.5 font-mono tabular-nums">
              {formatCurrency(pendingPaymentsTotal)}
            </div>
            <div className="flex items-center justify-between text-xs text-slate-500 mt-2 pt-2 border-t border-slate-100 font-semibold tabular-nums">
              <span>
                {pendingVerificationCount > 0
                  ? `${pendingVerificationCount} Mobile Money pending verify`
                  : language === 'sw'
                  ? 'Ankara Zinazosubiri Malipo'
                  : 'Pending Sales Orders'}
              </span>
              <button
                type="button"
                onClick={() => setCurrentPage('orders')}
                className="font-extrabold text-slate-900 hover:text-[#005B3A] underline cursor-pointer"
              >
                {pendingPaymentsOrders.length} Invoices
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ======================================================== */}
      {/* 3. INVENTORY HEALTH & LOW STOCK ALERT CARD */}
      {/* ======================================================== */}
      <LowStockAlertCard />

      {/* ======================================================== */}
      {/* 3. MIDDLE ROW: CHARTS (Matches Customer Habits & Product Statistic) */}
      {/* ======================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* LEFT 8 COLS: "Customer Habits" BAR CHART */}
        <div className="lg:col-span-8 bg-white rounded-3xl p-6 border border-slate-200/60 shadow-xs flex flex-col justify-between">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
            <div>
              <h2 className="text-lg font-black text-slate-900 tracking-tight">
                {language === 'sw' ? 'Mienendo ya Mauzo na Wateja' : 'Customer Habits'}
              </h2>
              <p className="text-xs text-slate-400 font-medium">
                {language === 'sw' ? 'Fuatilia mwenendo wa manunuzi ya wateja kila mwezi' : 'Track your customers habit and demand trends'}
              </p>
            </div>

            <div className="flex items-center gap-3">
              {/* Legends */}
              <div className="flex items-center gap-3 text-xs font-semibold">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: currentTheme.seenBarFill }} />
                  <span className="text-slate-600 text-[11px]">{language === 'sw' ? 'Mionekano ya Bidhaa' : 'Seen Products'}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: currentTheme.salesBarFill }} />
                  <span className="text-slate-600 text-[11px]">{language === 'sw' ? 'Mauzo Halisi' : 'Sales'}</span>
                </div>
              </div>

              {/* Year / Month Toggle */}
              <button
                type="button"
                onClick={() => setPeriodFilter(prev => (prev === 'year' ? 'month' : 'year'))}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 transition-colors cursor-pointer"
              >
                <span>{periodFilter === 'year' ? 'This year' : 'This month'}</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
              </button>
            </div>
          </div>

          {/* Bar Chart Container */}
          <div className="w-full h-72 sm:h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyHabitsData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" vertical={false} />
                <XAxis
                  dataKey="key"
                  tick={{ fontSize: 11, fill: '#64748B', fontWeight: 600 }}
                  tickLine={false}
                  axisLine={{ stroke: '#E2E8F0' }}
                />
                <YAxis
                  tick={{ fontSize: 10, fill: '#94A3B8' }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={val => `${val >= 1000 ? `${Math.round(val / 1000)}K` : val}`}
                />
                <Tooltip
                  formatter={(val: any) => [Number(val).toLocaleString(), 'Units']}
                  contentStyle={{
                    backgroundColor: currentTheme.tooltipBg,
                    borderRadius: '16px',
                    border: 'none',
                    color: '#fff',
                    boxShadow: '0 10px 25px rgba(0,0,0,0.15)',
                    fontSize: '12px'
                  }}
                  itemStyle={{ color: currentTheme.seenBarFill, fontWeight: 'bold' }}
                />
                <Bar dataKey="seen" fill={currentTheme.seenBarFill} radius={[12, 12, 0, 0]} maxBarSize={16} />
                <Bar dataKey="sales" fill={currentTheme.salesBarFill} radius={[12, 12, 0, 0]} maxBarSize={16} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* RIGHT 4 COLS: "Product Statistic" CLEAN WHITE CARD WITH EMERALD DONUT */}
        <div className="lg:col-span-4 bg-white border border-slate-200/80 rounded-3xl p-6 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-2">
              <div>
                <h2 className="text-lg font-black text-slate-900 tracking-tight">
                  {language === 'sw' ? 'Takwimu za Bidhaa' : 'Product Statistic'}
                </h2>
                <p className="text-xs text-slate-500 font-medium">
                  {language === 'sw' ? 'Fuatilia mauzo ya bidhaa kulingana na kundi' : 'Track your product sales'}
                </p>
              </div>

              <button
                type="button"
                onClick={() =>
                  setProductPeriod(prev => (prev === 'today' ? 'month' : prev === 'month' ? 'all' : 'today'))
                }
                className="flex items-center gap-1 px-3 py-1 bg-slate-100 rounded-full text-xs font-bold text-slate-700 shadow-2xs cursor-pointer hover:bg-slate-200 transition-colors"
              >
                <span>{productPeriod === 'today' ? 'Today' : productPeriod === 'month' ? 'This Month' : 'All Time'}</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
              </button>
            </div>

            {/* Donut Chart with Dynamic Theme Colors or Clean Empty State */}
            {categoryStats.length === 0 ? (
              <div className="w-full h-44 my-3 flex flex-col items-center justify-center text-slate-400 text-center">
                <Package className="w-10 h-10 opacity-30 text-slate-400 mb-2" />
                <span className="text-xs font-bold text-slate-700">
                  {language === 'sw' ? 'Hakuna takwimu za bidhaa bado' : 'No products yet'}
                </span>
                <span className="text-[11px] text-slate-500 mt-0.5">
                  {language === 'sw' ? 'Weka bidhaa kuona takwimu za makundi' : 'Add products to track category breakdown'}
                </span>
                <button
                  onClick={() => setCurrentPage('products')}
                  className={`mt-3 px-3.5 py-1.5 ${currentTheme.primaryBtnBg} text-white text-[11px] font-bold rounded-xl transition-colors cursor-pointer inline-flex items-center gap-1.5`}
                >
                  <Plus className="w-3 h-3" />
                  <span>{language === 'sw' ? 'Weka Bidhaa' : 'Add Product'}</span>
                </button>
              </div>
            ) : (
              <div className="w-full h-44 my-3 flex items-center justify-center">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categoryStats}
                      cx="50%"
                      cy="50%"
                      innerRadius={45}
                      outerRadius={75}
                      paddingAngle={3}
                      dataKey="value"
                    >
                      {categoryStats.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} stroke="none" />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: any, name: any, item: any) => [
                        `${Number(val).toLocaleString()} pcs`,
                        item.payload.name
                      ]}
                      contentStyle={{
                        backgroundColor: currentTheme.tooltipBg,
                        borderRadius: '12px',
                        color: '#fff',
                        fontSize: '11px',
                        border: 'none',
                        boxShadow: '0 10px 25px rgba(0,0,0,0.18)'
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Breakdown List */}
          {categoryStats.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-slate-100 text-xs">
              {categoryStats.map((cat, idx) => (
                <div key={idx} className="flex items-center justify-between py-1">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: cat.color }} />
                    <span className="font-semibold text-slate-800">{cat.name}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-slate-900">{cat.value.toLocaleString()}</span>
                    <span
                      className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                        cat.isPos ? `${currentTheme.softBadgeBg} ${currentTheme.softBadgeText} border ${currentTheme.softBadgeBorder}` : 'bg-red-500 text-white'
                      }`}
                    >
                      {cat.growth}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ======================================================== */}
      {/* 4. BOTTOM ROW: RECENT INVOICES & CUSTOMER GROWTH LOCATION */}
      {/* ======================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* LEFT 8 COLS: RECENT ORDERS & INVOICES */}
        <div className="lg:col-span-8 bg-white rounded-3xl p-6 border border-slate-200/60 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-lg font-black text-slate-900 tracking-tight">
                {language === 'sw' ? 'Risiti na Ankara za Hivi Karibuni' : 'Recent Invoices & Receipts'}
              </h2>
              <p className="text-xs text-slate-400 font-medium">
                {language === 'sw' ? 'Miamala iliyokamilika' : 'Real-time sales invoices and receipts'}
              </p>
            </div>

            <button
              onClick={() => setCurrentPage('orders')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full ${currentTheme.softBadgeBg} ${currentTheme.softBadgeText} border ${currentTheme.softBadgeBorder} text-xs font-bold hover:opacity-90 transition-opacity cursor-pointer`}
            >
              <span>{language === 'sw' ? 'Tazama Yote' : 'View All'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* MOBILE VIEW (<lg): Stacked Invoice Cards */}
          <div className="lg:hidden space-y-3">
            {recentOrders.length === 0 ? (
              <div className="py-10 text-center text-slate-400">
                <Receipt className="w-12 h-12 mx-auto mb-2 opacity-30 text-slate-400" />
                <div className="text-base font-bold text-slate-700">
                  {language === 'sw' ? 'Hakuna mauzo bado' : 'No sales yet'}
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  {language === 'sw' ? 'Fanya mauzo kupitia sajili ya POS kuanza kuona risiti' : 'Record your first sale using the POS register'}
                </div>
                <button
                  onClick={() => setCurrentPage('sales')}
                  className={`mt-4 px-4 py-2.5 ${currentTheme.primaryBtnBg} text-white text-xs font-black rounded-xl transition-colors cursor-pointer inline-flex items-center gap-2 min-h-[44px]`}
                >
                  <ShoppingCart className="w-4 h-4" />
                  <span>{language === 'sw' ? 'Fungua POS' : 'Launch POS Register'}</span>
                </button>
              </div>
            ) : (
              recentOrders.map(order => {
                const customer = db.customers.find(c => c.id === order.customerId);
                return (
                  <div
                    key={order.id}
                    className="p-4 bg-slate-50/80 rounded-2xl border border-slate-200/80 flex flex-col gap-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-black text-slate-900 text-sm">{order.number}</span>
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-black ${currentTheme.softBadgeBg} ${currentTheme.softBadgeText} border ${currentTheme.softBadgeBorder}`}>
                        {order.status}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-sm font-bold text-slate-800">{customer?.name || 'Walk-in Customer'}</div>
                        <div className="text-xs text-slate-400 font-medium">
                          {formatDateTime(order.createdAt).split(',')[0]}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className={`font-mono font-black text-base ${currentTheme.accentText}`}>
                          {formatCurrency(order.total)}
                        </div>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-200/60 flex items-center justify-end">
                      <button
                        onClick={() => setSelectedOrderForInvoice(order)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 bg-white text-slate-700 hover:${currentTheme.accentText} border border-slate-200 rounded-xl text-xs font-bold transition-colors cursor-pointer min-h-[38px]`}
                      >
                        <Printer className={`w-4 h-4 ${currentTheme.accentText}`} />
                        <span>{language === 'sw' ? 'Chapisha Risiti' : 'Print Invoice'}</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* DESKTOP VIEW (lg+): Full Table */}
          <div className="hidden lg:block overflow-x-auto scrollbar-thin">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-slate-500 font-extrabold uppercase text-xs tracking-wider rounded-xl">
                <tr>
                  <th className="py-3 px-3 rounded-l-xl">Order #</th>
                  <th className="py-3 px-3">Customer</th>
                  <th className="py-3 px-3">Date</th>
                  <th className="py-3 px-3 text-right">Amount (TZS)</th>
                  <th className="py-3 px-3 text-center">Status</th>
                  <th className="py-3 px-3 text-right rounded-r-xl">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentOrders.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-slate-400">
                      <Receipt className="w-10 h-10 mx-auto mb-2 opacity-30 text-slate-400" />
                      <div className="text-base font-bold text-slate-600">
                        {language === 'sw' ? 'Hakuna mauzo bado' : 'No sales yet'}
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5">
                        {language === 'sw' ? 'Fanya mauzo kupitia sajili ya POS kuanza kuona risiti' : 'Record your first sale using the POS register to see invoices'}
                      </div>
                      <button
                        onClick={() => setCurrentPage('sales')}
                        className={`mt-3 px-4 py-2 ${currentTheme.primaryBtnBg} text-white text-xs font-bold rounded-xl transition-colors cursor-pointer inline-flex items-center gap-1.5 shadow-2xs min-h-[44px]`}
                      >
                        <ShoppingCart className="w-4 h-4" />
                        <span>{language === 'sw' ? 'Fungua POS' : 'Launch POS Register'}</span>
                      </button>
                    </td>
                  </tr>
                ) : (
                  recentOrders.map(order => {
                    const customer = db.customers.find(c => c.id === order.customerId);
                    return (
                      <tr key={order.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3.5 px-3 font-mono font-black text-slate-900">
                          {order.number}
                        </td>
                        <td className="py-3.5 px-3 text-slate-800 font-bold">
                          {customer?.name || 'Walk-in Customer'}
                        </td>
                        <td className="py-3.5 px-3 text-slate-400 font-medium">
                          {formatDateTime(order.createdAt).split(',')[0]}
                        </td>
                        <td className={`py-3.5 px-3 text-right font-mono font-black ${currentTheme.accentText} text-base`}>
                          {formatCurrency(order.total)}
                        </td>
                        <td className="py-3.5 px-3 text-center">
                          <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold ${currentTheme.softBadgeBg} ${currentTheme.softBadgeText} border ${currentTheme.softBadgeBorder}`}>
                            {order.status}
                          </span>
                        </td>
                        <td className="py-3.5 px-3 text-right">
                          <button
                            onClick={() => setSelectedOrderForInvoice(order)}
                            className={`p-2 text-slate-400 hover:${currentTheme.accentText} hover:${currentTheme.softBadgeBg} rounded-xl transition-colors cursor-pointer min-h-[40px] min-w-[40px]`}
                            title="View / Print Tax Invoice"
                          >
                            <Printer className="w-5 h-5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* RIGHT 4 COLS: "Customer Growth / Locations" */}
        <div className="lg:col-span-4 bg-white rounded-3xl p-6 border border-slate-200/60 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-black text-slate-900 tracking-tight">
                  {language === 'sw' ? 'Ukuaji wa Wateja' : 'Customer Growth'}
                </h2>
                <p className="text-xs text-slate-400 font-medium">
                  {language === 'sw' ? 'Mikoa yenye wateja wengi' : 'Track your customers by location'}
                </p>
              </div>

              <button
                type="button"
                className="flex items-center gap-1 px-3 py-1 bg-slate-100 rounded-full text-xs font-bold text-slate-700 cursor-pointer"
              >
                <span>Today</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
              </button>
            </div>

            {db.customers.length === 0 ? (
              <div className="flex flex-col items-center justify-center my-6 py-6 text-slate-400 text-center">
                <Users className="w-10 h-10 opacity-30 text-slate-400 mb-2" />
                <div className="text-sm font-bold text-slate-700">
                  {language === 'sw' ? 'Hakuna wateja bado' : 'No customers yet'}
                </div>
                <div className="text-xs text-slate-400 mt-0.5 max-w-xs">
                  {language === 'sw'
                    ? 'Sajili wateja kuanza kufuatilia ukuaji na mikoa yao'
                    : 'Add customer accounts to analyze geographic distribution'}
                </div>
                <button
                  onClick={() => setCurrentPage('customers')}
                  className={`mt-3 px-3.5 py-1.5 ${currentTheme.primaryBtnBg} text-white text-xs font-bold rounded-xl transition-colors cursor-pointer inline-flex items-center gap-1.5 shadow-2xs`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{language === 'sw' ? 'Sajili Mteja' : 'Add Customer'}</span>
                </button>
              </div>
            ) : (
              <div>
                {/* Dynamic Location Grouping */}
                <div className="space-y-3 pt-2 text-xs">
                  {['Dar es Salaam', 'Arusha', 'Mwanza', 'Dodoma'].map((city, idx) => {
                    const count = db.customers.filter(c => (c.city || '').toLowerCase().includes(city.toLowerCase())).length;
                    const pct = db.customers.length > 0 ? Math.round((count / db.customers.length) * 100) : 0;
                    return (
                      <div key={city}>
                        <div className="flex items-center justify-between text-slate-700 font-semibold mb-1">
                          <span className="flex items-center gap-1.5">
                            <span>🇹🇿</span>
                            <span>{city}</span>
                          </span>
                          <span className="font-mono tabular-nums text-slate-500">{count} ({pct}%)</span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: currentTheme.categoryPalette[idx % currentTheme.categoryPalette.length]
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Floating Quick Actions Speed-Dial Menu */}
      <QuickActionsFab />
    </div>
  );
};
