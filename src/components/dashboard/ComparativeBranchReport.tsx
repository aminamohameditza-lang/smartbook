import React, { useState, useMemo } from 'react';
import { useErp } from '../../context/ErpContext';
import {
  ReportPeriod,
  TanzaniaPeriodBounds,
  isDateWithinBounds
} from '../../utils/reportTimezone';
import { exportToCsv } from '../../utils/export';
import { Order, Branch, Product, Expense } from '../../types/erp';
import {
  Building2,
  TrendingUp,
  TrendingDown,
  DollarSign,
  ShoppingBag,
  Award,
  ArrowUpRight,
  ArrowDownRight,
  Download,
  Scale,
  CheckCircle2,
  BarChart2,
  PieChart as PieIcon,
  ChevronRight,
  Layers,
  ArrowRightLeft,
  Sparkles,
  Printer,
  Package,
  Calendar,
  AlertCircle
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine
} from 'recharts';

export interface ComparativeBranchReportProps {
  selectedPeriod: ReportPeriod;
  customRange: { start: string; end: string };
  periodBounds: TanzaniaPeriodBounds;
  remoteOrders?: Order[];
  firestoreBranches?: Branch[];
  firestoreExpenses?: Expense[];
  firestoreProducts?: Product[];
  isFirestoreLive?: boolean;
  initialMode?: 'aggregate' | 'individual' | 'duel';
  initialBranchId?: string;
  onOpenDateRangePicker?: () => void;
}

export interface BranchPerformanceMetric {
  branchId: string;
  name: string;
  code: string;
  city: string;
  managerName: string;
  isHeadquarters: boolean;
  status: 'Active' | 'Inactive';
  sales: number;
  cogs: number;
  grossProfit: number;
  expenses: number;
  netProfit: number;
  netMarginPct: number;
  grossMarginPct: number;
  ticketCount: number;
  unitsSold: number;
  atv: number;
  stockValuation: number;
  stockUnits: number;
  revenueSharePct: number;
  expenseRatioPct: number;
  dailyTimeline: { name: string; date: string; sales: number; profit: number }[];
  categorySales: { name: string; value: number }[];
  topProducts: { name: string; sku: string; units: number; revenue: number }[];
}

const BRANCH_COLORS = ['#0B3B24', '#0284C7', '#7C3AED', '#D97706', '#E11D48', '#059669', '#475569'];

export const ComparativeBranchReport: React.FC<ComparativeBranchReportProps> = ({
  selectedPeriod,
  customRange,
  periodBounds,
  remoteOrders = [],
  firestoreBranches = [],
  firestoreExpenses = [],
  firestoreProducts = [],
  isFirestoreLive = false,
  initialMode,
  initialBranchId,
  onOpenDateRangePicker
}) => {
  const {
    db,
    formatCurrency,
    formatDate,
    language,
    currentUser,
    activeBranchId,
    setActiveBranchId
  } = useErp();

  const mergedBranches = useMemo(() => {
    const map = new Map<string, Branch>();
    db.branches.forEach(b => b?.id && map.set(b.id, b));
    firestoreBranches.forEach(b => b?.id && map.set(b.id, { ...(map.get(b.id) || {}), ...b }));
    return Array.from(map.values());
  }, [db.branches, firestoreBranches]);

  const mergedProducts = useMemo(() => {
    const map = new Map<string, Product>();
    db.products.forEach(p => p?.id && map.set(p.id, p));
    firestoreProducts.forEach(p => p?.id && map.set(p.id, { ...(map.get(p.id) || {}), ...p }));
    return Array.from(map.values());
  }, [db.products, firestoreProducts]);

  const mergedExpenses = useMemo(() => {
    const map = new Map<string, Expense>();
    db.expenses.forEach(e => e?.id && map.set(e.id, e));
    firestoreExpenses.forEach(e => e?.id && map.set(e.id, { ...(map.get(e.id) || {}), ...e }));
    return Array.from(map.values());
  }, [db.expenses, firestoreExpenses]);

  // Mode: 'aggregate' (All Locations summary) | 'individual' (Single branch focus) | 'duel' (Head-to-head comparison)
  const [viewMode, setViewMode] = useState<'aggregate' | 'individual' | 'duel'>(() => {
    if (initialMode) return initialMode;
    return 'aggregate';
  });

  // For Individual Branch Focus
  const [selectedFocusBranchId, setSelectedFocusBranchId] = useState<string>(() => {
    if (initialBranchId) return initialBranchId;
    if (activeBranchId && activeBranchId !== 'all') return activeBranchId;
    return mergedBranches[0]?.id || '';
  });

  // For Head-to-Head Duel
  const [branchAId, setBranchAId] = useState<string>(() => mergedBranches[0]?.id || '');
  const [branchBId, setBranchBId] = useState<string>(() => mergedBranches[1]?.id || mergedBranches[0]?.id || '');

  // Table sorting in Aggregate view
  const [sortField, setSortField] = useState<'sales' | 'netProfit' | 'netMarginPct' | 'ticketCount' | 'atv' | 'expenses'>('sales');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  // Merge local & remote orders
  const allCompletedOrders = useMemo(() => {
    const map = new Map<string, Order>();
    db.orders.forEach(o => {
      if (o.status === 'Completed') map.set(o.id, o);
    });
    remoteOrders.forEach(o => {
      if (o.status === 'Completed') map.set(o.id, o);
    });
    return Array.from(map.values());
  }, [db.orders, remoteOrders]);

  // Product price and category map for fast calculation
  const productCostMap = useMemo(() => {
    const map = new Map<string, { cost: number; price: number; name: string; sku: string; categoryId: string }>();
    mergedProducts.forEach(p => {
      map.set(p.id, {
        cost: Number(p.purchasePrice || 0),
        price: Number(p.sellingPrice || 0),
        name: p.name,
        sku: p.sku,
        categoryId: p.categoryId
      });
    });
    return map;
  }, [mergedProducts]);

  const categoryNameMap = useMemo(() => {
    const map = new Map<string, string>();
    db.categories.forEach(c => {
      map.set(c.id, language === 'sw' && c.nameSw ? c.nameSw : c.name);
    });
    return map;
  }, [db.categories, language]);

  // Filter orders and expenses within the selected period
  const periodOrders = useMemo(() => {
    return allCompletedOrders.filter(o =>
      isDateWithinBounds(o.createdAt, periodBounds.start, periodBounds.end)
    );
  }, [allCompletedOrders, periodBounds]);

  const periodExpenses = useMemo(() => {
    return mergedExpenses
      .filter(e => e.status === 'Approved')
      .filter(e => isDateWithinBounds(e.date, periodBounds.start, periodBounds.end));
  }, [mergedExpenses, periodBounds]);

  // Total Enterprise Sales across all branches for revenue share calculation
  const enterpriseTotalSales = useMemo(() => {
    return periodOrders.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
  }, [periodOrders]);

  // Build high-precision metrics for every branch
  const branchesMetrics: BranchPerformanceMetric[] = useMemo(() => {
    // List of active branches to display
    const targetBranches = mergedBranches.filter(b => b.status === 'Active');
    const fallbackHqId = targetBranches.find(b => b.isHeadquarters)?.id || targetBranches[0]?.id;

    return targetBranches.map(branch => {
      const bOrders = periodOrders.filter(o => (o.branchId || fallbackHqId) === branch.id);
      const bExpenses = periodExpenses.filter(e => (e.branchId || fallbackHqId) === branch.id);

      const sales = bOrders.reduce((sum, o) => sum + (Number(o.total) || 0), 0);

      const cogs = bOrders.reduce((sum, o) => {
        const orderCogs = o.items.reduce((iSum, it) => {
          const prod = productCostMap.get(it.productId);
          const cost = prod ? prod.cost : 0;
          return iSum + cost * Number(it.quantity || 1);
        }, 0);
        return sum + orderCogs;
      }, 0);

      const grossProfit = sales - cogs;
      const grossMarginPct = sales > 0 ? Math.round((grossProfit / sales) * 100) : 0;

      const expenses = bExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
      const netProfit = grossProfit - expenses;
      const netMarginPct = sales > 0 ? Math.round((netProfit / sales) * 100) : 0;
      const expenseRatioPct = sales > 0 ? Math.round((expenses / sales) * 100) : 0;

      const ticketCount = bOrders.length;
      const atv = ticketCount > 0 ? Math.round(sales / ticketCount) : 0;

      const unitsSold = bOrders.reduce((sum, o) => {
        return sum + o.items.reduce((iSum, it) => iSum + Number(it.quantity || 0), 0);
      }, 0);

      // Inventory for this branch
      const branchProducts = mergedProducts.filter(p => !p.branchId || p.branchId === branch.id);
      const stockValuation = branchProducts.reduce(
        (sum, p) => sum + Number(p.quantity || 0) * Number(p.purchasePrice || 0),
        0
      );
      const stockUnits = branchProducts.reduce((sum, p) => sum + Number(p.quantity || 0), 0);

      const revenueSharePct = enterpriseTotalSales > 0 ? Math.round((sales / enterpriseTotalSales) * 100) : 0;

      // Group timeline by day/date for multi-line comparison
      const dayMap = new Map<string, { sales: number; profit: number }>();
      bOrders.forEach(o => {
        const dStr = o.createdAt.slice(0, 10);
        const existing = dayMap.get(dStr) || { sales: 0, profit: 0 };
        const orderSales = Number(o.total) || 0;
        const orderCost = o.items.reduce((c, it) => {
          const p = productCostMap.get(it.productId);
          return c + (p ? p.cost : 0) * Number(it.quantity || 1);
        }, 0);
        dayMap.set(dStr, {
          sales: existing.sales + orderSales,
          profit: existing.profit + (orderSales - orderCost)
        });
      });

      const dailyTimeline = Array.from(dayMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, val]) => ({
          name: date.slice(5),
          date,
          sales: val.sales,
          profit: val.profit
        }));

      // Category breakdown
      const catSalesMap = new Map<string, number>();
      bOrders.forEach(o => {
        o.items.forEach(it => {
          const prod = productCostMap.get(it.productId);
          const catId = prod?.categoryId || 'uncategorized';
          const catName = categoryNameMap.get(catId) || 'General';
          const lineTotal = Number(it.price || 0) * Number(it.quantity || 1);
          catSalesMap.set(catName, (catSalesMap.get(catName) || 0) + lineTotal);
        });
      });

      const categorySales = Array.from(catSalesMap.entries())
        .map(([name, value]) => ({ name, value }))
        .sort((a, b) => b.value - a.value);

      // Top products
      const prodMap = new Map<string, { name: string; sku: string; units: number; revenue: number }>();
      bOrders.forEach(o => {
        o.items.forEach(it => {
          const existing = prodMap.get(it.productId) || {
            name: it.name,
            sku: productCostMap.get(it.productId)?.sku || '',
            units: 0,
            revenue: 0
          };
          existing.units += Number(it.quantity || 1);
          existing.revenue += Number(it.price || 0) * Number(it.quantity || 1);
          prodMap.set(it.productId, existing);
        });
      });

      const topProducts = Array.from(prodMap.values())
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 5);

      return {
        branchId: branch.id,
        name: branch.name,
        code: branch.code || 'BR',
        city: branch.city || 'Tanzania',
        managerName: branch.managerName || 'Operations Manager',
        isHeadquarters: branch.isHeadquarters,
        status: branch.status,
        sales,
        cogs,
        grossProfit,
        expenses,
        netProfit,
        netMarginPct,
        grossMarginPct,
        ticketCount,
        unitsSold,
        atv,
        stockValuation,
        stockUnits,
        revenueSharePct,
        expenseRatioPct,
        dailyTimeline,
        categorySales,
        topProducts
      };
    });
  }, [
    mergedBranches,
    periodOrders,
    periodExpenses,
    productCostMap,
    categoryNameMap,
    enterpriseTotalSales,
    mergedProducts
  ]);

  // Enterprise Rollup Totals & Averages
  const enterpriseSummary = useMemo(() => {
    const totalSales = branchesMetrics.reduce((s, b) => s + b.sales, 0);
    const totalCogs = branchesMetrics.reduce((s, b) => s + b.cogs, 0);
    const totalGrossProfit = totalSales - totalCogs;
    const totalExpenses = branchesMetrics.reduce((s, b) => s + b.expenses, 0);
    const totalNetProfit = totalGrossProfit - totalExpenses;
    const avgNetMarginPct = totalSales > 0 ? Math.round((totalNetProfit / totalSales) * 100) : 0;
    const totalTickets = branchesMetrics.reduce((s, b) => s + b.ticketCount, 0);
    const avgTicketValue = totalTickets > 0 ? Math.round(totalSales / totalTickets) : 0;
    const totalStockValuation = branchesMetrics.reduce((s, b) => s + b.stockValuation, 0);

    const activeCount = branchesMetrics.length;
    const avgSalesPerBranch = activeCount > 0 ? Math.round(totalSales / activeCount) : 0;
    const avgExpensesPerBranch = activeCount > 0 ? Math.round(totalExpenses / activeCount) : 0;
    const avgProfitPerBranch = activeCount > 0 ? Math.round(totalNetProfit / activeCount) : 0;

    // Best performing branch
    const sortedBySales = [...branchesMetrics].sort((a, b) => b.sales - a.sales);
    const topPerformer = sortedBySales[0];

    // Most profitable margin
    const sortedByMargin = [...branchesMetrics].filter(b => b.sales > 0).sort((a, b) => b.netMarginPct - a.netMarginPct);
    const highestMargin = sortedByMargin[0] || sortedBySales[0];

    return {
      totalSales,
      totalCogs,
      totalGrossProfit,
      totalExpenses,
      totalNetProfit,
      avgNetMarginPct,
      totalTickets,
      avgTicketValue,
      totalStockValuation,
      activeCount,
      avgSalesPerBranch,
      avgExpensesPerBranch,
      avgProfitPerBranch,
      topPerformer,
      highestMargin
    };
  }, [branchesMetrics]);

  // Sorted branches for Leaderboard Table
  const sortedBranches = useMemo(() => {
    return [...branchesMetrics].sort((a, b) => {
      const valA = a[sortField];
      const valB = b[sortField];
      return sortOrder === 'desc' ? (valB as number) - (valA as number) : (valA as number) - (valB as number);
    });
  }, [branchesMetrics, sortField, sortOrder]);

  // Selected Focus Branch (for Individual view)
  const focusBranch = useMemo(() => {
    return branchesMetrics.find(b => b.branchId === selectedFocusBranchId) || branchesMetrics[0];
  }, [branchesMetrics, selectedFocusBranchId]);

  // Head-to-Head Branches
  const branchA = useMemo(() => {
    return branchesMetrics.find(b => b.branchId === branchAId) || branchesMetrics[0];
  }, [branchesMetrics, branchAId]);

  const branchB = useMemo(() => {
    return branchesMetrics.find(b => b.branchId === branchBId) || branchesMetrics[1] || branchesMetrics[0];
  }, [branchesMetrics, branchBId]);

  // Timeline comparison data across all branches for LineChart
  const multiBranchTimeline = useMemo(() => {
    const datesSet = new Set<string>();
    branchesMetrics.forEach(b => {
      b.dailyTimeline.forEach(d => datesSet.add(d.date));
    });

    const sortedDates = Array.from(datesSet).sort();
    return sortedDates.map(date => {
      const row: Record<string, any> = { date, name: date.slice(5) };
      branchesMetrics.forEach(b => {
        const match = b.dailyTimeline.find(d => d.date === date);
        row[b.name] = match ? match.sales : 0;
      });
      return row;
    });
  }, [branchesMetrics]);

  // Export CSV handler
  const handleExportComparativeCsv = () => {
    const rows = branchesMetrics.map(b => ({
      'Branch Code': b.code,
      'Branch Name': b.name,
      'City': b.city,
      'Manager': b.managerName,
      'Sales Revenue (TZS)': b.sales,
      'Cost of Goods Sold (TZS)': b.cogs,
      'Gross Profit (TZS)': b.grossProfit,
      'Gross Margin (%)': `${b.grossMarginPct}%`,
      'Operating Expenses (TZS)': b.expenses,
      'Net Profit (TZS)': b.netProfit,
      'Net Margin (%)': `${b.netMarginPct}%`,
      'Ticket Count': b.ticketCount,
      'Units Sold': b.unitsSold,
      'Avg Ticket Value (TZS)': b.atv,
      'Revenue Share (%)': `${b.revenueSharePct}%`,
      'Stock Valuation (TZS)': b.stockValuation,
      'Stock Units': b.stockUnits
    }));

    exportToCsv(
      `comparative_branch_report_${selectedPeriod}`,
      rows
    );
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* ========================================================= */}
      {/* TOP CONTROLS & MODE TOGGLE */}
      {/* ========================================================= */}
      <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/90 shadow-xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
              <Scale className="w-5 h-5 text-[#0B3B24]" />
              <span>{language === 'sw' ? 'Ripoti ya Ulinganishi wa Matawi' : 'Comparative Branch Performance'}</span>
            </h2>
            <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
              {branchesMetrics.length} {language === 'sw' ? 'Matawi Yaliyopo' : 'Active Locations'}
            </span>
            {isFirestoreLive && (
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                Firestore Aggregated
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 font-medium mt-1">
            {language === 'sw'
              ? `Tathmini ya kiutendaji kati ya maeneo yote ya biashara · Kipindi: ${periodBounds.label}`
              : `Cross-location revenue, expense efficiency, and net operating profit benchmarking · Period: ${periodBounds.label}`}
          </p>
        </div>

        {/* View Mode Segmented Controls */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center p-1 bg-slate-100 rounded-2xl">
            <button
              onClick={() => setViewMode('aggregate')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                viewMode === 'aggregate'
                  ? 'bg-[#0B3B24] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
              }`}
            >
              <BarChart2 className="w-3.5 h-3.5" />
              <span>{language === 'sw' ? 'Muhtasari wa Matawi Yote' : 'Aggregate Summary'}</span>
            </button>
            <button
              onClick={() => setViewMode('individual')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                viewMode === 'individual'
                  ? 'bg-[#0B3B24] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>{language === 'sw' ? 'Tawi Moja (Deep Dive)' : 'Individual Branch'}</span>
            </button>
            <button
              onClick={() => setViewMode('duel')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                viewMode === 'duel'
                  ? 'bg-[#0B3B24] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
              }`}
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              <span>{language === 'sw' ? 'Ulinganisho Tawi kwa Tawi' : 'Head-to-Head'}</span>
            </button>
          </div>

          {/* Date Range Picker Trigger & Action buttons */}
          {onOpenDateRangePicker && (
            <button
              type="button"
              onClick={onOpenDateRangePicker}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100/90 active:bg-emerald-200 border border-emerald-200 text-[#0B3B24] rounded-xl text-xs font-bold transition-all cursor-pointer shadow-2xs"
              title="Filter by custom date range or preset period"
            >
              <Calendar className="w-3.5 h-3.5 text-[#0B3B24]" />
              <span>{periodBounds.label}</span>
              <span className="text-[10px] text-emerald-800 bg-white/80 px-1.5 py-0.2 rounded font-mono font-bold border border-emerald-200/60">
                {periodBounds.sublabel.includes('(') ? periodBounds.sublabel.split('(')[0].trim() : periodBounds.sublabel}
              </span>
            </button>
          )}

          <button
            onClick={handleExportComparativeCsv}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
            title="Export CSV of all branch metrics"
          >
            <Download className="w-3.5 h-3.5 text-slate-600" />
            <span className="hidden sm:inline">CSV</span>
          </button>
          <button
            onClick={handlePrint}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
            title="Print comparative scorecard"
          >
            <Printer className="w-3.5 h-3.5 text-slate-600" />
            <span className="hidden sm:inline">{language === 'sw' ? 'Chapa' : 'Print'}</span>
          </button>
        </div>
      </div>

      {/* ========================================================= */}
      {/* MODE A: AGGREGATE PERFORMANCE SUMMARY (ALL LOCATIONS) */}
      {/* ========================================================= */}
      {viewMode === 'aggregate' && (
        <div className="space-y-6">
          {/* Enterprise Rollup KPI Ribbon */}
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-3 sm:gap-4">
            <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs flex flex-col justify-between">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                {language === 'sw' ? 'Jumla ya Mauzo' : 'TOTAL REVENUE'}
              </span>
              <div className="text-lg sm:text-xl font-black text-slate-900 tracking-tight font-mono mt-2">
                {formatCurrency(enterpriseSummary.totalSales)}
              </div>
              <span className="text-[11px] text-slate-400 mt-1">
                Avg: <strong className="font-mono text-slate-600">{formatCurrency(enterpriseSummary.avgSalesPerBranch)}</strong> / loc
              </span>
            </div>

            <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs flex flex-col justify-between">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                {language === 'sw' ? 'Gharama za Bidhaa' : 'TOTAL COGS'}
              </span>
              <div className="text-lg sm:text-xl font-black text-slate-700 tracking-tight font-mono mt-2">
                {formatCurrency(enterpriseSummary.totalCogs)}
              </div>
              <span className="text-[11px] text-slate-400 mt-1">
                Gross: <strong className="font-mono text-slate-600">{formatCurrency(enterpriseSummary.totalGrossProfit)}</strong>
              </span>
            </div>

            <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs flex flex-col justify-between">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                {language === 'sw' ? 'Jumla ya Matumizi' : 'OPERATING OPEX'}
              </span>
              <div className="text-lg sm:text-xl font-black text-rose-700 tracking-tight font-mono mt-2">
                {formatCurrency(enterpriseSummary.totalExpenses)}
              </div>
              <span className="text-[11px] text-slate-400 mt-1">
                Avg: <strong className="font-mono text-slate-600">{formatCurrency(enterpriseSummary.avgExpensesPerBranch)}</strong> / loc
              </span>
            </div>

            <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs flex flex-col justify-between">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                {language === 'sw' ? 'Faida Halisi' : 'NET PROFIT'}
              </span>
              <div className={`text-lg sm:text-xl font-black tracking-tight font-mono mt-2 ${
                enterpriseSummary.totalNetProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
              }`}>
                {formatCurrency(enterpriseSummary.totalNetProfit)}
              </div>
              <span className="text-[11px] font-semibold text-emerald-700 mt-1">
                {enterpriseSummary.avgNetMarginPct}% Net Margin
              </span>
            </div>

            <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs flex flex-col justify-between">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                {language === 'sw' ? 'Miamala ya Mauzo' : 'TRANSACTIONS'}
              </span>
              <div className="text-lg sm:text-xl font-black text-slate-900 tracking-tight font-mono mt-2">
                {enterpriseSummary.totalTickets.toLocaleString()}
              </div>
              <span className="text-[11px] text-slate-400 mt-1">
                Across all registers
              </span>
            </div>

            <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs flex flex-col justify-between">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                {language === 'sw' ? 'Wastani wa Ankara' : 'AVG TICKET (ATV)'}
              </span>
              <div className="text-lg sm:text-xl font-black text-slate-900 tracking-tight font-mono mt-2">
                {formatCurrency(enterpriseSummary.avgTicketValue)}
              </div>
              <span className="text-[11px] text-slate-400 mt-1">
                Enterprise basket size
              </span>
            </div>
          </div>

          {/* Recharts Grid: Multi-Location Financials + Revenue Contribution Share */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Chart 1: Grouped Bar Chart comparing Revenue, Expenses & Net Profit */}
            <div className="lg:col-span-2 bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-sm sm:text-base font-black text-slate-900 tracking-tight flex items-center gap-2">
                    <BarChart2 className="w-4 h-4 text-[#0B3B24]" />
                    <span>{language === 'sw' ? 'Mapato, Matumizi na Faida kwa Kila Tawi' : 'Revenue, Expenses & Net Profit by Location'}</span>
                  </h3>
                  <p className="text-xs text-slate-400">
                    Side-by-side performance in TZS for {periodBounds.label}
                  </p>
                </div>
              </div>

              <div className="w-full h-72 sm:h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={branchesMetrics}
                    margin={{ top: 10, right: 10, left: 0, bottom: 20 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={{ stroke: '#e2e8f0' }}
                      tickLine={false}
                      interval={0}
                      tickFormatter={val => val.length > 14 ? `${val.slice(0, 12)}…` : val}
                    />
                    <YAxis
                      tick={{ fontSize: 10, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={val => val >= 1000000 ? `${(val / 1000000).toFixed(1)}M` : val >= 1000 ? `${Math.round(val / 1000)}k` : val}
                    />
                    <Tooltip
                      formatter={(val: any, name: any) => [
                        formatCurrency(Number(val) || 0),
                        name === 'sales' ? 'Revenue' : name === 'expenses' ? 'Expenses' : 'Net Profit'
                      ]}
                      labelFormatter={(lbl) => `Branch: ${lbl}`}
                      contentStyle={{ backgroundColor: '#0B3B24', borderRadius: '12px', border: 'none', color: '#fff', fontSize: '12px' }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                    <Bar dataKey="sales" name="Sales Revenue" fill="#0B3B24" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="expenses" name="Operating Expenses" fill="#EF4444" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="netProfit" name="Net Profit" fill="#10B981" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Chart 2: Revenue Contribution Share (Donut Chart) */}
            <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4 flex flex-col justify-between">
              <div>
                <h3 className="text-sm sm:text-base font-black text-slate-900 tracking-tight flex items-center gap-2">
                  <PieIcon className="w-4 h-4 text-[#0B3B24]" />
                  <span>{language === 'sw' ? 'Mchango wa Mapato (% Share)' : 'Revenue Market Share'}</span>
                </h3>
                <p className="text-xs text-slate-400">
                  Percentage share of total enterprise turnover
                </p>
              </div>

              <div className="w-full h-52 relative flex items-center justify-center">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={branchesMetrics}
                      dataKey="sales"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={55}
                      outerRadius={85}
                      paddingAngle={3}
                    >
                      {branchesMetrics.map((b, idx) => (
                        <Cell key={`cell-${b.branchId}`} fill={BRANCH_COLORS[idx % BRANCH_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: any, name: any, item: any) => [
                        `${formatCurrency(Number(val) || 0)} (${item.payload?.revenueSharePct}%)`,
                        item.payload?.name || name
                      ]}
                      contentStyle={{ backgroundColor: '#0B3B24', borderRadius: '12px', border: 'none', color: '#fff', fontSize: '12px' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Total</span>
                  <span className="text-xs font-black text-slate-800 font-mono">
                    {formatCurrency(enterpriseSummary.totalSales)}
                  </span>
                </div>
              </div>

              {/* Legend List */}
              <div className="space-y-1.5 pt-2 border-t border-slate-100 max-h-36 overflow-y-auto">
                {branchesMetrics.map((b, idx) => (
                  <div key={b.branchId} className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                        style={{ backgroundColor: BRANCH_COLORS[idx % BRANCH_COLORS.length] }}
                      />
                      <span className="truncate text-slate-700 font-medium">{b.name}</span>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span className="font-mono text-slate-500 text-[11px]">{formatCurrency(b.sales)}</span>
                      <span className="font-bold text-slate-900 text-xs w-8 text-right font-mono">{b.revenueSharePct}%</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Recharts Grid 2: Profit Margin Efficiency & Multi-Branch Trajectory */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Chart 3: Profit Margin Efficiency (% Net Margin Bar Chart with Benchmark) */}
            <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div>
                  <h3 className="text-sm sm:text-base font-black text-slate-900 tracking-tight flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-[#0B3B24]" />
                    <span>{language === 'sw' ? 'Ufanisi wa Faida Halisi (%)' : 'Operating Profit Margin Efficiency (%)'}</span>
                  </h3>
                  <p className="text-xs text-slate-400">
                    Net profit margin percentage compared to company average ({enterpriseSummary.avgNetMarginPct}%)
                  </p>
                </div>
              </div>

              <div className="w-full h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={branchesMetrics}
                    layout="vertical"
                    margin={{ top: 10, right: 30, left: 40, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" horizontal={false} />
                    <XAxis
                      type="number"
                      unit="%"
                      domain={['auto', 'auto']}
                      tick={{ fontSize: 10, fill: '#64748b' }}
                      axisLine={{ stroke: '#e2e8f0' }}
                    />
                    <YAxis
                      dataKey="name"
                      type="category"
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                      width={110}
                      tickFormatter={val => val.length > 15 ? `${val.slice(0, 13)}…` : val}
                    />
                    <Tooltip
                      formatter={(val: any) => [`${val}%`, 'Net Margin']}
                      contentStyle={{ backgroundColor: '#0B3B24', borderRadius: '12px', border: 'none', color: '#fff', fontSize: '12px' }}
                    />
                    <ReferenceLine
                      x={enterpriseSummary.avgNetMarginPct}
                      stroke="#EF4444"
                      strokeDasharray="3 3"
                      label={{ value: `Avg ${enterpriseSummary.avgNetMarginPct}%`, fill: '#EF4444', fontSize: 10, position: 'top' }}
                    />
                    <Bar dataKey="netMarginPct" name="Net Margin %" fill="#0B3B24" radius={[0, 4, 4, 0]}>
                      {branchesMetrics.map((b) => (
                        <Cell
                          key={`cell-margin-${b.branchId}`}
                          fill={b.netMarginPct >= enterpriseSummary.avgNetMarginPct ? '#0B3B24' : b.netMarginPct >= 0 ? '#F59E0B' : '#EF4444'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Chart 4: Multi-Branch Daily Sales Trajectory */}
            <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div>
                  <h3 className="text-sm sm:text-base font-black text-slate-900 tracking-tight flex items-center gap-2">
                    <LineChart className="w-4 h-4 text-[#0B3B24]" />
                    <span>{language === 'sw' ? 'Mwenendo wa Mauzo ya Matawi kwa Wakati' : 'Location Revenue Timeline Trajectory'}</span>
                  </h3>
                  <p className="text-xs text-slate-400">
                    Comparing sales trajectory over {periodBounds.label}
                  </p>
                </div>
              </div>

              <div className="w-full h-64">
                {multiBranchTimeline.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={multiBranchTimeline}
                      margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748b' }} axisLine={{ stroke: '#e2e8f0' }} tickLine={false} />
                      <YAxis tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} tickFormatter={val => val >= 1000 ? `${Math.round(val / 1000)}k` : val} />
                      <Tooltip
                        formatter={(val: any) => [formatCurrency(Number(val) || 0), '']}
                        contentStyle={{ backgroundColor: '#0B3B24', borderRadius: '12px', border: 'none', color: '#fff', fontSize: '12px' }}
                      />
                      <Legend wrapperStyle={{ fontSize: '10px', paddingTop: '6px' }} />
                      {branchesMetrics.map((b, idx) => (
                        <Line
                          key={`line-${b.branchId}`}
                          type="monotone"
                          dataKey={b.name}
                          stroke={BRANCH_COLORS[idx % BRANCH_COLORS.length]}
                          strokeWidth={2}
                          dot={{ r: 2 }}
                          activeDot={{ r: 4 }}
                        />
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex flex-col items-center justify-center text-slate-400 text-xs">
                    <AlertCircle className="w-6 h-6 mb-1 text-slate-300" />
                    <span>No chronological order data recorded for the selected window.</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* ========================================================= */}
          {/* BRANCH PERFORMANCE SCORECARD / LEADERBOARD TABLE */}
          {/* ========================================================= */}
          <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs overflow-hidden">
            <div className="p-5 sm:p-6 border-b border-slate-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-black text-slate-900 tracking-tight flex items-center gap-2">
                  <Award className="w-5 h-5 text-[#0B3B24]" />
                  <span>{language === 'sw' ? 'Jedwali la Ulinganisho wa Utendaji' : 'Cross-Branch Performance Scorecard'}</span>
                </h3>
                <p className="text-xs text-slate-400 font-medium mt-0.5">
                  Click any branch to inspect its deep-dive metrics or sort columns to re-rank.
                </p>
              </div>

              {/* Sort controls */}
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-400 font-bold uppercase text-[10px]">Sort by:</span>
                <select
                  value={sortField}
                  onChange={e => setSortField(e.target.value as any)}
                  className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1 text-xs font-bold text-slate-700 focus:outline-none"
                >
                  <option value="sales">Sales Revenue</option>
                  <option value="netProfit">Net Profit</option>
                  <option value="netMarginPct">Net Margin %</option>
                  <option value="ticketCount">Transaction Volume</option>
                  <option value="atv">Avg Ticket Value (ATV)</option>
                  <option value="expenses">Operating Expenses</option>
                </select>
                <button
                  onClick={() => setSortOrder(prev => prev === 'asc' ? 'desc' : 'asc')}
                  className="p-1.5 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 text-slate-600 font-bold text-xs"
                  title="Toggle Ascending / Descending"
                >
                  {sortOrder === 'desc' ? '↓' : '↑'}
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50/80 text-slate-500 font-black uppercase tracking-wider text-[10px] border-b border-slate-100">
                  <tr>
                    <th className="py-3 px-4"># Rank</th>
                    <th className="py-3 px-4">Location / Code</th>
                    <th className="py-3 px-4">City</th>
                    <th className="py-3 px-4 text-right">Revenue (TZS)</th>
                    <th className="py-3 px-4 text-center">Share</th>
                    <th className="py-3 px-4 text-right">Expenses</th>
                    <th className="py-3 px-4 text-right">Net Profit</th>
                    <th className="py-3 px-4 text-center">Margin %</th>
                    <th className="py-3 px-4 text-right">Tickets</th>
                    <th className="py-3 px-4 text-right">ATV</th>
                    <th className="py-3 px-4 text-center">Health Status</th>
                    <th className="py-3 px-4 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sortedBranches.map((b, idx) => {
                    const isTop = idx === 0 && sortOrder === 'desc';
                    return (
                      <tr
                        key={b.branchId}
                        className={`hover:bg-slate-50/80 transition-colors cursor-pointer ${
                          isTop ? 'bg-emerald-50/30' : ''
                        }`}
                        onClick={() => {
                          setSelectedFocusBranchId(b.branchId);
                          setViewMode('individual');
                        }}
                      >
                        <td className="py-3.5 px-4 font-mono font-bold text-slate-500">
                          {isTop ? (
                            <span className="inline-flex items-center gap-1 font-black text-[#0B3B24]">
                              <Award className="w-3.5 h-3.5 text-amber-500" />
                              #{idx + 1}
                            </span>
                          ) : (
                            `#${idx + 1}`
                          )}
                        </td>
                        <td className="py-3.5 px-4 font-bold text-slate-900">
                          <div className="flex items-center gap-1.5">
                            <span className="text-slate-900">{b.name}</span>
                            {b.isHeadquarters && (
                              <span className="text-[9px] font-black px-1.5 py-0.2 bg-slate-100 text-slate-600 rounded">HQ</span>
                            )}
                          </div>
                          <span className="text-[10px] text-slate-400 font-mono">{b.code} · Mgr: {b.managerName}</span>
                        </td>
                        <td className="py-3.5 px-4 text-slate-600 font-medium">
                          {b.city}
                        </td>
                        <td className="py-3.5 px-4 text-right font-black font-mono text-slate-900">
                          {formatCurrency(b.sales)}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <span className="font-mono text-[11px] font-bold text-slate-600">
                            {b.revenueSharePct}%
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-rose-700 font-semibold">
                          {formatCurrency(b.expenses)}
                        </td>
                        <td className={`py-3.5 px-4 text-right font-black font-mono ${
                          b.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}>
                          {formatCurrency(b.netProfit)}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <span className={`inline-block font-mono font-bold text-xs px-2 py-0.5 rounded-full ${
                            b.netMarginPct >= 20
                              ? 'bg-emerald-100 text-emerald-800'
                              : b.netMarginPct >= 5
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}>
                            {b.netMarginPct}%
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-slate-700">
                          {b.ticketCount.toLocaleString()}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-slate-700">
                          {formatCurrency(b.atv)}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          {b.netMarginPct >= 25 && b.sales > 0 ? (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800">
                              Top Performer
                            </span>
                          ) : b.netMarginPct >= 10 ? (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                              Nominal
                            </span>
                          ) : b.sales === 0 ? (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-400">
                              No Activity
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-rose-100 text-rose-800">
                              Low Margin
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-center" onClick={e => e.stopPropagation()}>
                          <button
                            onClick={() => {
                              setSelectedFocusBranchId(b.branchId);
                              setViewMode('individual');
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0B3B24] hover:underline cursor-pointer"
                          >
                            <span>Inspect</span>
                            <ChevronRight className="w-3 h-3" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODE B: INDIVIDUAL BRANCH DEEP DIVE & BENCHMARK */}
      {/* ========================================================= */}
      {viewMode === 'individual' && focusBranch && (
        <div className="space-y-6">
          {/* Branch Picker Pills */}
          <div className="bg-white rounded-3xl p-4 sm:p-5 border border-slate-200/90 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <span className="text-xs font-black uppercase text-slate-400">Focus Location:</span>
              <div className="flex items-center gap-1.5 overflow-x-auto max-w-full pb-1 sm:pb-0 scrollbar-none">
                {branchesMetrics.map(b => {
                  const isActive = b.branchId === focusBranch.branchId;
                  return (
                    <button
                      key={b.branchId}
                      onClick={() => setSelectedFocusBranchId(b.branchId)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                        isActive
                          ? 'bg-[#0B3B24] text-white shadow-xs'
                          : 'bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200/80'
                      }`}
                    >
                      <Building2 className={`w-3.5 h-3.5 ${isActive ? 'text-white' : 'text-slate-500'}`} />
                      <span>{b.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-2 self-end sm:self-auto">
              <button
                onClick={() => {
                  setActiveBranchId(focusBranch.branchId);
                }}
                className="px-3 py-1.5 bg-emerald-50 text-[#0B3B24] hover:bg-emerald-100 border border-emerald-200 rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                Set as Active Operational Branch
              </button>
            </div>
          </div>

          {/* Selected Branch Header Profile */}
          <div className="bg-[#0B3B24] rounded-3xl p-6 text-white shadow-md flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-white/10 text-emerald-200 uppercase font-mono">
                  {focusBranch.code}
                </span>
                <h3 className="text-xl sm:text-2xl font-black tracking-tight">
                  {focusBranch.name}
                </h3>
                {focusBranch.isHeadquarters && (
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-amber-400 text-slate-900">
                    HQ
                  </span>
                )}
              </div>
              <p className="text-xs text-emerald-100/80 mt-1">
                {focusBranch.city} · Branch Manager: <strong>{focusBranch.managerName}</strong> · Status: {focusBranch.status}
              </p>
            </div>

            <div className="flex items-center gap-4 text-right">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-200">Revenue Contribution</span>
                <div className="text-2xl font-black font-mono text-white">
                  {focusBranch.revenueSharePct}%
                </div>
              </div>
              <div className="h-10 w-px bg-white/20"></div>
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-200">Net Margin</span>
                <div className="text-2xl font-black font-mono text-emerald-300">
                  {focusBranch.netMarginPct}%
                </div>
              </div>
            </div>
          </div>

          {/* Benchmark Comparison Cards: Focus Branch vs Company Average */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* 1. Revenue vs Average Branch */}
            {(() => {
              const deltaSales = focusBranch.sales - enterpriseSummary.avgSalesPerBranch;
              const pctDiff = enterpriseSummary.avgSalesPerBranch > 0
                ? Math.round((deltaSales / enterpriseSummary.avgSalesPerBranch) * 100)
                : 0;
              return (
                <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-xs">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    Sales vs Location Average
                  </span>
                  <div className="text-xl font-black font-mono text-slate-900 mt-2">
                    {formatCurrency(focusBranch.sales)}
                  </div>
                  <div className="flex items-center gap-1.5 mt-2 text-xs font-bold">
                    {deltaSales >= 0 ? (
                      <span className="text-emerald-700 flex items-center gap-0.5">
                        <ArrowUpRight className="w-3.5 h-3.5" />
                        +{pctDiff}% vs Company Avg
                      </span>
                    ) : (
                      <span className="text-rose-700 flex items-center gap-0.5">
                        <ArrowDownRight className="w-3.5 h-3.5" />
                        {pctDiff}% vs Company Avg
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-slate-400 mt-0.5 block">
                    Benchmark: {formatCurrency(enterpriseSummary.avgSalesPerBranch)}
                  </span>
                </div>
              );
            })()}

            {/* 2. Net Margin vs Benchmark */}
            {(() => {
              const deltaMargin = focusBranch.netMarginPct - enterpriseSummary.avgNetMarginPct;
              return (
                <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-xs">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    Net Margin vs Benchmark
                  </span>
                  <div className="text-xl font-black font-mono text-slate-900 mt-2">
                    {focusBranch.netMarginPct}%
                  </div>
                  <div className="flex items-center gap-1.5 mt-2 text-xs font-bold">
                    {deltaMargin >= 0 ? (
                      <span className="text-emerald-700 flex items-center gap-0.5">
                        <ArrowUpRight className="w-3.5 h-3.5" />
                        +{deltaMargin}% pts above enterprise
                      </span>
                    ) : (
                      <span className="text-rose-700 flex items-center gap-0.5">
                        <ArrowDownRight className="w-3.5 h-3.5" />
                        {deltaMargin}% pts below enterprise
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-slate-400 mt-0.5 block">
                    Enterprise Avg: {enterpriseSummary.avgNetMarginPct}%
                  </span>
                </div>
              );
            })()}

            {/* 3. Average Transaction Value (ATV) vs Benchmark */}
            {(() => {
              const deltaAtv = focusBranch.atv - enterpriseSummary.avgTicketValue;
              const pctAtvDiff = enterpriseSummary.avgTicketValue > 0
                ? Math.round((deltaAtv / enterpriseSummary.avgTicketValue) * 100)
                : 0;
              return (
                <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-xs">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    Basket Size (ATV) vs Benchmark
                  </span>
                  <div className="text-xl font-black font-mono text-slate-900 mt-2">
                    {formatCurrency(focusBranch.atv)}
                  </div>
                  <div className="flex items-center gap-1.5 mt-2 text-xs font-bold">
                    {deltaAtv >= 0 ? (
                      <span className="text-emerald-700 flex items-center gap-0.5">
                        <ArrowUpRight className="w-3.5 h-3.5" />
                        +{pctAtvDiff}% vs Enterprise ATV
                      </span>
                    ) : (
                      <span className="text-rose-700 flex items-center gap-0.5">
                        <ArrowDownRight className="w-3.5 h-3.5" />
                        {pctAtvDiff}% vs Enterprise ATV
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-slate-400 mt-0.5 block">
                    Benchmark: {formatCurrency(enterpriseSummary.avgTicketValue)}
                  </span>
                </div>
              );
            })()}

            {/* 4. Operating Expense Ratio */}
            <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-xs">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                Operating Expense Ratio
              </span>
              <div className="text-xl font-black font-mono text-slate-900 mt-2">
                {focusBranch.expenseRatioPct}%
              </div>
              <div className="flex items-center gap-1.5 mt-2 text-xs font-bold text-slate-600">
                <span>OPEX: {formatCurrency(focusBranch.expenses)}</span>
              </div>
              <span className="text-[10px] text-slate-400 mt-0.5 block">
                Gross Margin: {focusBranch.grossMarginPct}%
              </span>
            </div>
          </div>

          {/* Charts for Selected Branch: Financial Structure & Category Share */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Chart 1: Financial Structure */}
            <div className="lg:col-span-2 bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div>
                  <h3 className="text-sm sm:text-base font-black text-slate-900 tracking-tight flex items-center gap-2">
                    <BarChart2 className="w-4 h-4 text-[#0B3B24]" />
                    <span>Financial Breakdown: {focusBranch.name}</span>
                  </h3>
                  <p className="text-xs text-slate-400">
                    Revenue breakdown into COGS, Operating Expenses, and Net Profit
                  </p>
                </div>
              </div>

              <div className="w-full h-64 sm:h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={[
                      { name: 'Revenue', amount: focusBranch.sales, fill: '#0B3B24' },
                      { name: 'COGS', amount: focusBranch.cogs, fill: '#64748B' },
                      { name: 'Expenses', amount: focusBranch.expenses, fill: '#EF4444' },
                      { name: 'Net Profit', amount: focusBranch.netProfit, fill: '#10B981' }
                    ]}
                    margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={{ stroke: '#e2e8f0' }} tickLine={false} />
                    <YAxis tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} tickFormatter={val => val >= 1000 ? `${Math.round(val / 1000)}k` : val} />
                    <Tooltip
                      formatter={(val: any) => [formatCurrency(Number(val) || 0), 'Amount']}
                      contentStyle={{ backgroundColor: '#0B3B24', borderRadius: '12px', border: 'none', color: '#fff', fontSize: '12px' }}
                    />
                    <Bar dataKey="amount" radius={[6, 6, 0, 0]}>
                      {[
                        { fill: '#0B3B24' },
                        { fill: '#64748B' },
                        { fill: '#EF4444' },
                        { fill: '#10B981' }
                      ].map((entry, index) => (
                        <Cell key={`cell-fb-${index}`} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Chart 2: Category Breakdown */}
            <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4 flex flex-col justify-between">
              <div>
                <h3 className="text-sm sm:text-base font-black text-slate-900 tracking-tight flex items-center gap-2">
                  <PieIcon className="w-4 h-4 text-[#0B3B24]" />
                  <span>Category Sales Share</span>
                </h3>
                <p className="text-xs text-slate-400">
                  Sales distribution by product category
                </p>
              </div>

              <div className="w-full h-48 relative flex items-center justify-center">
                {focusBranch.categorySales.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={focusBranch.categorySales}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={45}
                        outerRadius={75}
                        paddingAngle={3}
                      >
                        {focusBranch.categorySales.map((entry, idx) => (
                          <Cell key={`cat-${idx}`} fill={BRANCH_COLORS[idx % BRANCH_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(val: any, name: any) => [formatCurrency(Number(val) || 0), name]}
                        contentStyle={{ backgroundColor: '#0B3B24', borderRadius: '12px', border: 'none', color: '#fff', fontSize: '12px' }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="text-xs text-slate-400">No category sales recorded yet</div>
                )}
              </div>

              <div className="space-y-1 pt-2 border-t border-slate-100 max-h-32 overflow-y-auto">
                {focusBranch.categorySales.map((c, idx) => (
                  <div key={c.name} className="flex items-center justify-between text-xs">
                    <span className="truncate text-slate-700">{c.name}</span>
                    <span className="font-mono font-bold text-slate-900">{formatCurrency(c.value)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Top Selling Products in Focus Branch */}
          <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
            <h4 className="text-sm sm:text-base font-black text-slate-900 tracking-tight flex items-center gap-2">
              <Package className="w-4 h-4 text-[#0B3B24]" />
              <span>Top Selling Products at {focusBranch.name}</span>
            </h4>
            {focusBranch.topProducts.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 font-bold uppercase text-[10px]">
                    <tr>
                      <th className="py-2.5 px-3">Product Name</th>
                      <th className="py-2.5 px-3">SKU</th>
                      <th className="py-2.5 px-3 text-right">Units Dispatched</th>
                      <th className="py-2.5 px-3 text-right">Total Revenue (TZS)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {focusBranch.topProducts.map((p, i) => (
                      <tr key={i} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-bold text-slate-900">{p.name}</td>
                        <td className="py-2.5 px-3 font-mono text-slate-500">{p.sku}</td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-800">{p.units.toLocaleString()}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-[#0B3B24]">{formatCurrency(p.revenue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-slate-400 italic">No products sold at this branch during this period.</p>
            )}
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODE C: HEAD-TO-HEAD BRANCH DUEL */}
      {/* ========================================================= */}
      {viewMode === 'duel' && branchA && branchB && (
        <div className="space-y-6">
          {/* Branch Selectors for Duel */}
          <div className="bg-white rounded-3xl p-5 border border-slate-200/90 shadow-xs grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-black uppercase text-slate-500">Branch A (Base):</label>
              <select
                value={branchAId}
                onChange={e => setBranchAId(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:outline-none"
              >
                {branchesMetrics.map(b => (
                  <option key={`a-${b.branchId}`} value={b.branchId}>
                    {b.name} ({b.city})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-black uppercase text-slate-500">Branch B (Competitor):</label>
              <select
                value={branchBId}
                onChange={e => setBranchBId(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:outline-none"
              >
                {branchesMetrics.map(b => (
                  <option key={`b-${b.branchId}`} value={b.branchId}>
                    {b.name} ({b.city})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Comparison Cards & Recharts Duel */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Duel Scorecard Table */}
            <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
              <h3 className="text-base font-black text-slate-900 tracking-tight flex items-center justify-between">
                <span>Direct Head-to-Head Comparison</span>
                <span className="text-xs font-mono font-bold text-slate-400">{periodBounds.label}</span>
              </h3>

              <div className="divide-y divide-slate-100 text-xs">
                {/* Metric 1: Sales */}
                <div className="py-3 flex items-center justify-between">
                  <div className="w-1/3">
                    <span className="font-mono font-bold text-slate-900">{formatCurrency(branchA.sales)}</span>
                    <span className="block text-[10px] text-slate-400">{branchA.name}</span>
                  </div>
                  <div className="w-1/3 text-center">
                    <span className="font-black uppercase text-[10px] text-slate-400">Sales Revenue</span>
                    <span className={`block font-bold font-mono text-[11px] ${
                      branchA.sales >= branchB.sales ? 'text-emerald-700' : 'text-rose-700'
                    }`}>
                      {branchA.sales >= branchB.sales ? '+' : ''}{formatCurrency(branchA.sales - branchB.sales)}
                    </span>
                  </div>
                  <div className="w-1/3 text-right">
                    <span className="font-mono font-bold text-slate-900">{formatCurrency(branchB.sales)}</span>
                    <span className="block text-[10px] text-slate-400">{branchB.name}</span>
                  </div>
                </div>

                {/* Metric 2: Net Profit */}
                <div className="py-3 flex items-center justify-between">
                  <div className="w-1/3">
                    <span className={`font-mono font-bold ${branchA.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {formatCurrency(branchA.netProfit)}
                    </span>
                    <span className="block text-[10px] text-slate-400">Net Profit</span>
                  </div>
                  <div className="w-1/3 text-center">
                    <span className="font-black uppercase text-[10px] text-slate-400">Operating Profit</span>
                    <span className="block font-bold text-[11px] font-mono text-slate-600">
                      Delta: {formatCurrency(Math.abs(branchA.netProfit - branchB.netProfit))}
                    </span>
                  </div>
                  <div className="w-1/3 text-right">
                    <span className={`font-mono font-bold ${branchB.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {formatCurrency(branchB.netProfit)}
                    </span>
                    <span className="block text-[10px] text-slate-400">Net Profit</span>
                  </div>
                </div>

                {/* Metric 3: Net Margin */}
                <div className="py-3 flex items-center justify-between">
                  <div className="w-1/3">
                    <span className="font-mono font-black text-slate-900">{branchA.netMarginPct}%</span>
                    <span className="block text-[10px] text-slate-400">Net Margin</span>
                  </div>
                  <div className="w-1/3 text-center">
                    <span className="font-black uppercase text-[10px] text-slate-400">Margin Efficiency</span>
                    <span className={`block font-bold text-[11px] font-mono ${
                      branchA.netMarginPct >= branchB.netMarginPct ? 'text-emerald-700' : 'text-rose-700'
                    }`}>
                      {branchA.netMarginPct >= branchB.netMarginPct ? '+' : ''}{branchA.netMarginPct - branchB.netMarginPct}% pts
                    </span>
                  </div>
                  <div className="w-1/3 text-right">
                    <span className="font-mono font-black text-slate-900">{branchB.netMarginPct}%</span>
                    <span className="block text-[10px] text-slate-400">Net Margin</span>
                  </div>
                </div>

                {/* Metric 4: Operating Expenses */}
                <div className="py-3 flex items-center justify-between">
                  <div className="w-1/3">
                    <span className="font-mono font-bold text-rose-700">{formatCurrency(branchA.expenses)}</span>
                    <span className="block text-[10px] text-slate-400">Expenses</span>
                  </div>
                  <div className="w-1/3 text-center">
                    <span className="font-black uppercase text-[10px] text-slate-400">Overheads (OPEX)</span>
                    <span className="block font-bold text-[11px] font-mono text-slate-600">
                      Diff: {formatCurrency(Math.abs(branchA.expenses - branchB.expenses))}
                    </span>
                  </div>
                  <div className="w-1/3 text-right">
                    <span className="font-mono font-bold text-rose-700">{formatCurrency(branchB.expenses)}</span>
                    <span className="block text-[10px] text-slate-400">Expenses</span>
                  </div>
                </div>

                {/* Metric 5: Ticket Count */}
                <div className="py-3 flex items-center justify-between">
                  <div className="w-1/3">
                    <span className="font-mono font-bold text-slate-900">{branchA.ticketCount}</span>
                    <span className="block text-[10px] text-slate-400">Tickets</span>
                  </div>
                  <div className="w-1/3 text-center">
                    <span className="font-black uppercase text-[10px] text-slate-400">Order Volume</span>
                    <span className="block font-bold text-[11px] font-mono text-slate-600">
                      Diff: {Math.abs(branchA.ticketCount - branchB.ticketCount)}
                    </span>
                  </div>
                  <div className="w-1/3 text-right">
                    <span className="font-mono font-bold text-slate-900">{branchB.ticketCount}</span>
                    <span className="block text-[10px] text-slate-400">Tickets</span>
                  </div>
                </div>

                {/* Metric 6: ATV */}
                <div className="py-3 flex items-center justify-between">
                  <div className="w-1/3">
                    <span className="font-mono font-bold text-slate-900">{formatCurrency(branchA.atv)}</span>
                    <span className="block text-[10px] text-slate-400">Avg Basket</span>
                  </div>
                  <div className="w-1/3 text-center">
                    <span className="font-black uppercase text-[10px] text-slate-400">Avg Ticket Value</span>
                    <span className="block font-bold text-[11px] font-mono text-slate-600">
                      Diff: {formatCurrency(Math.abs(branchA.atv - branchB.atv))}
                    </span>
                  </div>
                  <div className="w-1/3 text-right">
                    <span className="font-mono font-bold text-slate-900">{formatCurrency(branchB.atv)}</span>
                    <span className="block text-[10px] text-slate-400">Avg Basket</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Duel Recharts Bar Chart */}
            <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
              <h3 className="text-base font-black text-slate-900 tracking-tight">
                Financial Volume Comparison: {branchA.name} vs {branchB.name}
              </h3>
              <div className="w-full h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={[
                      { metric: 'Revenue', [branchA.name]: branchA.sales, [branchB.name]: branchB.sales },
                      { metric: 'COGS', [branchA.name]: branchA.cogs, [branchB.name]: branchB.cogs },
                      { metric: 'Expenses', [branchA.name]: branchA.expenses, [branchB.name]: branchB.expenses },
                      { metric: 'Net Profit', [branchA.name]: branchA.netProfit, [branchB.name]: branchB.netProfit }
                    ]}
                    margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                    <XAxis dataKey="metric" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={{ stroke: '#e2e8f0' }} tickLine={false} />
                    <YAxis tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} tickFormatter={val => val >= 1000 ? `${Math.round(val / 1000)}k` : val} />
                    <Tooltip
                      formatter={(val: any) => [formatCurrency(Number(val) || 0), '']}
                      contentStyle={{ backgroundColor: '#0B3B24', borderRadius: '12px', border: 'none', color: '#fff', fontSize: '12px' }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                    <Bar dataKey={branchA.name} fill="#0B3B24" radius={[4, 4, 0, 0]} />
                    <Bar dataKey={branchB.name} fill="#0284C7" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
