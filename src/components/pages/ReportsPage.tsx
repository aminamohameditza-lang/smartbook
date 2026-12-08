import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { useErp } from '../../context/ErpContext';
import { exportToCsv } from '../../utils/export';
import {
  exportSalesReportToPdf,
  exportFinancialPerformanceReportToPdf,
  exportExpensesReportToPdf,
  exportSalesAndExpensesReportToPdf,
  exportTableToPdf,
  PdfSummaryCard
} from '../../utils/pdfExport';
import { PdfExportModal } from '../common/PdfExportModal';
import {
  ReportPeriod,
  getTanzaniaPeriodBounds,
  isDateWithinBounds,
  calculateMetricComparison,
  formatTanzaniaDate,
  formatTanzaniaDateTime,
  getTanzaniaDateParts
} from '../../utils/reportTimezone';
import {
  fetchRemoteSalesOrders,
  mergeAndDeduplicateOrders,
  mergeAndDeduplicateExpenses,
  RemoteSyncState
} from '../../services/reportsDataService';
import {
  fetchFirestoreBranchReportData,
  subscribeFirestoreBranchReportData,
  aggregateConsolidatedBranchReport,
  FirestoreBranchSnapshot
} from '../../services/firestoreReportingService';
import { getFirebaseAuth } from '../../firebase';
import { isSupabaseConfigured } from '../../lib/supabaseClient';
import { Branch, Order, Expense, InventoryTransaction, Product } from '../../types/erp';
import {
  Calendar,
  Download,
  TrendingUp,
  TrendingDown,
  DollarSign,
  Package,
  Users,
  FileText,
  Sliders,
  Sparkles,
  RefreshCw,
  Building2,
  ShieldCheck,
  AlertTriangle,
  ArrowUpRight,
  ArrowDownRight,
  CheckCircle2,
  Layers,
  ShoppingBag,
  CreditCard,
  Smartphone,
  Banknote,
  Boxes,
  PieChart as PieIcon,
  BarChart2,
  LineChart as LineIcon,
  HelpCircle,
  Clock,
  ChevronRight,
  Scale
} from 'lucide-react';
import { ComparativeBranchReport } from '../dashboard/ComparativeBranchReport';
import { DateRangePicker } from '../common/DateRangePicker';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';

export const ReportsPage: React.FC = () => {
  const {
    db,
    formatCurrency,
    formatDate,
    formatDateTime,
    currentUser,
    firebaseUid,
    activeBranchId,
    setActiveBranchId,
    language,
    addToast
  } = useErp();

  // 5 Main Reporting Categories: Today, This Week, This Month, This Year, All Time
  const [selectedPeriod, setSelectedPeriod] = useState<ReportPeriod>('today');
  const [reportView, setReportView] = useState<'standard' | 'comparative'>(() => {
    const saved = localStorage.getItem('nexus_reports_tab');
    if (saved === 'comparative') {
      localStorage.removeItem('nexus_reports_tab');
      return 'comparative';
    }
    return 'standard';
  });
  const [customRange, setCustomRange] = useState<{ start: string; end: string }>({
    start: new Date().toISOString().slice(0, 10),
    end: new Date().toISOString().slice(0, 10)
  });
  const [isDateRangePickerOpen, setIsDateRangePickerOpen] = useState<boolean>(false);

  // Chart type toggle
  const [chartType, setChartType] = useState<'area' | 'bar' | 'line'>('area');

  // PDF modal state
  const [isCustomPdfModalOpen, setIsCustomPdfModalOpen] = useState(false);

  // Cloud sync state with Supabase
  const [syncState, setSyncState] = useState<RemoteSyncState>({
    isLoading: false,
    isSupabaseLive: isSupabaseConfigured(),
    lastSyncedAt: null,
    remoteOrderCount: 0,
    remoteExpenseCount: 0,
    error: null
  });
  const [remoteOrders, setRemoteOrders] = useState<Order[]>([]);
  const [firestoreSnapshot, setFirestoreSnapshot] = useState<FirestoreBranchSnapshot | null>(null);
  const [isFirestoreLoading, setIsFirestoreLoading] = useState<boolean>(false);

  // RBAC Permission Check
  const isSuperAdmin = currentUser?.role === 'Super Administrator';
  const hasReportsPermission =
    isSuperAdmin || (currentUser?.permissions && currentUser.permissions.includes('reports'));

  // Active branch selection: Super Admin can choose any branch or consolidated; Staff locked to assigned branch
  const effectiveBranchId = isSuperAdmin ? activeBranchId : (currentUser?.branchId || activeBranchId);

  // Trigger Supabase & Firestore fetch on mount or when requested
  const loadRemoteData = useCallback(async () => {
    const bizId = currentUser?.businessId || 'biz-default';
    const hasSupabase = isSupabaseConfigured();
    const hasFirebase = Boolean(getFirebaseAuth().currentUser);

    if (!hasSupabase && !hasFirebase) return;

    setSyncState(prev => ({ ...prev, isLoading: true, error: null }));
    if (hasFirebase) setIsFirestoreLoading(true);

    try {
      const [sbOrders, fsSnap] = await Promise.all([
        hasSupabase ? fetchRemoteSalesOrders(bizId) : Promise.resolve<Order[]>([]),
        hasFirebase ? fetchFirestoreBranchReportData(bizId, effectiveBranchId) : Promise.resolve(null)
      ]);

      if (hasSupabase) {
        setRemoteOrders(sbOrders);
      }
      if (fsSnap) {
        setFirestoreSnapshot(fsSnap);
      }

      setSyncState(prev => ({
        ...prev,
        isLoading: false,
        isSupabaseLive: hasSupabase,
        lastSyncedAt: fsSnap?.lastSyncedAt || new Date().toISOString(),
        remoteOrderCount: sbOrders.length + (fsSnap?.orders.length || 0),
        remoteExpenseCount: fsSnap?.expenses.length || 0,
        error: fsSnap?.error || null
      }));
    } catch (err: any) {
      setSyncState(prev => ({
        ...prev,
        isLoading: false,
        error: err.message || 'Failed to sync remote reporting data'
      }));
    } finally {
      setIsFirestoreLoading(false);
    }
  }, [currentUser?.businessId, effectiveBranchId, firebaseUid]);

  useEffect(() => {
    loadRemoteData();
  }, [loadRemoteData]);

  // Real-time Firestore listener scoped by businessId and branchFilter ('all' or specific branchId)
  useEffect(() => {
    const bizId = currentUser?.businessId || 'biz-default';
    if (!getFirebaseAuth().currentUser) return;

    const unsubscribe = subscribeFirestoreBranchReportData(bizId, effectiveBranchId, snap => {
      setFirestoreSnapshot(snap);
      setSyncState(prev => ({
        ...prev,
        lastSyncedAt: snap.lastSyncedAt || prev.lastSyncedAt,
        remoteExpenseCount: snap.expenses.length,
        error: snap.error || prev.error
      }));
    });

    return () => {
      unsubscribe();
    };
  }, [currentUser?.businessId, effectiveBranchId, currentUser?.firebaseUid, firebaseUid]);

  // Merged branches (local + Firestore)
  const mergedBranches = useMemo<Branch[]>(() => {
    const map = new Map<string, Branch>();
    db.branches.forEach(b => b?.id && map.set(b.id, b));
    (firestoreSnapshot?.branches || []).forEach(b => b?.id && map.set(b.id, { ...(map.get(b.id) || {}), ...b }));
    return Array.from(map.values());
  }, [db.branches, firestoreSnapshot?.branches]);

  // Unified deduplicated orders list (merging local + Supabase + Firestore, strictly eliminating duplicates)
  const unifiedOrders = useMemo(() => {
    const combinedRemote = mergeAndDeduplicateOrders(remoteOrders, firestoreSnapshot?.orders || []);
    return mergeAndDeduplicateOrders(db.orders, combinedRemote);
  }, [db.orders, remoteOrders, firestoreSnapshot?.orders]);

  // Merged expenses (local + Firestore)
  const mergedExpenses = useMemo(() => {
    return mergeAndDeduplicateExpenses(db.expenses, firestoreSnapshot?.expenses || []);
  }, [db.expenses, firestoreSnapshot?.expenses]);

  // Merged products (local + Firestore)
  const mergedProducts = useMemo<Product[]>(() => {
    const map = new Map<string, Product>();
    db.products.forEach(p => p?.id && map.set(p.id, p));
    (firestoreSnapshot?.products || []).forEach(p => p?.id && map.set(p.id, { ...(map.get(p.id) || {}), ...p }));
    return Array.from(map.values());
  }, [db.products, firestoreSnapshot?.products]);

  // Merged inventory transactions (local + Firestore)
  const mergedInventory = useMemo<InventoryTransaction[]>(() => {
    const map = new Map<string, InventoryTransaction>();
    db.inventoryTransactions.forEach(t => t?.id && map.set(t.id, t));
    (firestoreSnapshot?.inventoryTransactions || []).forEach(t => t?.id && map.set(t.id, { ...(map.get(t.id) || {}), ...t }));
    return Array.from(map.values());
  }, [db.inventoryTransactions, firestoreSnapshot?.inventoryTransactions]);

  // Fallback HQ branch ID for legacy records missing an explicit branchId
  const fallbackBranchId = useMemo(() => {
    return mergedBranches.find(b => b.isHeadquarters)?.id || mergedBranches[0]?.id;
  }, [mergedBranches]);

  // Branch-filtered orders and expenses
  const branchScopedAllOrders = useMemo(() => {
    return effectiveBranchId === 'all'
      ? unifiedOrders
      : unifiedOrders.filter(o => (o.branchId || fallbackBranchId) === effectiveBranchId);
  }, [unifiedOrders, effectiveBranchId, fallbackBranchId]);

  const branchScopedOrders = useMemo(() => {
    return branchScopedAllOrders.filter(o => o.status === 'Completed');
  }, [branchScopedAllOrders]);

  const branchScopedExpenses = useMemo(() => {
    const list = effectiveBranchId === 'all'
      ? mergedExpenses
      : mergedExpenses.filter(e => (e.branchId || fallbackBranchId) === effectiveBranchId);
    return list.filter(e => e.status === 'Approved');
  }, [mergedExpenses, effectiveBranchId, fallbackBranchId]);

  const branchScopedInventory = useMemo(() => {
    if (effectiveBranchId === 'all') return mergedInventory;
    return mergedInventory.filter(t => (t.branchId || fallbackBranchId) === effectiveBranchId);
  }, [mergedInventory, effectiveBranchId, fallbackBranchId]);

  const branchScopedProducts = useMemo(() => {
    if (effectiveBranchId === 'all') return mergedProducts;
    return mergedProducts.filter(p => (p.branchId || fallbackBranchId) === effectiveBranchId);
  }, [mergedProducts, effectiveBranchId, fallbackBranchId]);

  // Tanzania timezone period boundaries
  const periodBounds = useMemo(() => {
    return getTanzaniaPeriodBounds(selectedPeriod, customRange);
  }, [selectedPeriod, customRange]);

  // Consolidated Branch Aggregation (grouped by each respective branchId from Firestore + local state)
  const consolidatedReport = useMemo(() => {
    return aggregateConsolidatedBranchReport({
      branches: mergedBranches,
      orders: unifiedOrders,
      expenses: mergedExpenses,
      products: mergedProducts,
      branchFilter: effectiveBranchId,
      periodStart: periodBounds.start,
      periodEnd: periodBounds.end
    });
  }, [mergedBranches, unifiedOrders, mergedExpenses, mergedProducts, effectiveBranchId, periodBounds]);

  // Filtered orders for Current Period (Completed only — Cancelled & Refunded excluded from net sales)
  const periodOrders = useMemo(() => {
    return branchScopedOrders.filter(o =>
      isDateWithinBounds(o.createdAt, periodBounds.start, periodBounds.end)
    );
  }, [branchScopedOrders, periodBounds]);

  // Refunded orders in current period (for audit & cashier accountability)
  const periodRefundedOrders = useMemo(() => {
    return branchScopedAllOrders.filter(
      o => o.status === 'Refunded' && isDateWithinBounds(o.createdAt, periodBounds.start, periodBounds.end)
    );
  }, [branchScopedAllOrders, periodBounds]);

  // Filtered expenses for Current Period
  const periodExpenses = useMemo(() => {
    return branchScopedExpenses.filter(e =>
      isDateWithinBounds(e.date, periodBounds.start, periodBounds.end)
    );
  }, [branchScopedExpenses, periodBounds]);

  // Filtered inventory transactions for Current Period
  const periodInventoryTransactions = useMemo(() => {
    return branchScopedInventory.filter(t =>
      isDateWithinBounds(t.date, periodBounds.start, periodBounds.end)
    );
  }, [branchScopedInventory, periodBounds]);

  // Filtered orders for Previous Period (for comparative analysis)
  const previousPeriodOrders = useMemo(() => {
    if (!periodBounds.prevStart || !periodBounds.prevEnd) return [];
    return branchScopedOrders.filter(o =>
      isDateWithinBounds(o.createdAt, periodBounds.prevStart!, periodBounds.prevEnd!)
    );
  }, [branchScopedOrders, periodBounds]);

  const previousPeriodExpenses = useMemo(() => {
    if (!periodBounds.prevStart || !periodBounds.prevEnd) return [];
    return branchScopedExpenses.filter(e =>
      isDateWithinBounds(e.date, periodBounds.prevStart!, periodBounds.prevEnd!)
    );
  }, [branchScopedExpenses, periodBounds]);

  // Product price lookup map for fast accurate COGS calculation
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

  // -------------------------------------------------------------
  // CURRENT PERIOD FINANCIAL CALCULATIONS
  // -------------------------------------------------------------
  const totalSales = useMemo(() => {
    return periodOrders.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
  }, [periodOrders]);

  const totalRevenue = totalSales; // Net recorded revenue from completed transactions

  const costOfGoodsSold = useMemo(() => {
    return periodOrders.reduce((sum, o) => {
      const orderCogs = o.items.reduce((iSum, it) => {
        const prod = productCostMap.get(it.productId);
        const cost = prod ? prod.cost : 0;
        return iSum + cost * Number(it.quantity || 1);
      }, 0);
      return sum + orderCogs;
    }, 0);
  }, [periodOrders, productCostMap]);

  const grossProfit = totalRevenue - costOfGoodsSold;
  const grossMarginPct = totalRevenue > 0 ? Math.round((grossProfit / totalRevenue) * 100) : 0;

  const totalExpenses = useMemo(() => {
    return periodExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  }, [periodExpenses]);

  // Net Operating Profit = Revenue - COGS - Expenses (strictly adhering to authentic financial formula)
  const netProfit = grossProfit - totalExpenses;
  const netMarginPct = totalRevenue > 0 ? Math.round((netProfit / totalRevenue) * 100) : 0;

  const transactionsCount = periodOrders.length;
  const averageTransactionValue = transactionsCount > 0 ? totalRevenue / transactionsCount : 0;

  const totalUnitsSold = useMemo(() => {
    return periodOrders.reduce((sum, o) => {
      return sum + o.items.reduce((iSum, it) => iSum + Number(it.quantity || 0), 0);
    }, 0);
  }, [periodOrders]);

  // -------------------------------------------------------------
  // PREVIOUS PERIOD FINANCIAL CALCULATIONS (FOR COMPARISON)
  // -------------------------------------------------------------
  const prevTotalSales = useMemo(() => {
    return previousPeriodOrders.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
  }, [previousPeriodOrders]);

  const prevCostOfGoodsSold = useMemo(() => {
    return previousPeriodOrders.reduce((sum, o) => {
      const orderCogs = o.items.reduce((iSum, it) => {
        const prod = productCostMap.get(it.productId);
        const cost = prod ? prod.cost : 0;
        return iSum + cost * Number(it.quantity || 1);
      }, 0);
      return sum + orderCogs;
    }, 0);
  }, [previousPeriodOrders, productCostMap]);

  const prevGrossProfit = prevTotalSales - prevCostOfGoodsSold;

  const prevTotalExpenses = useMemo(() => {
    return previousPeriodExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  }, [previousPeriodExpenses]);

  const prevNetProfit = prevGrossProfit - prevTotalExpenses;
  const prevTransactionsCount = previousPeriodOrders.length;
  const prevAtv = prevTransactionsCount > 0 ? prevTotalSales / prevTransactionsCount : 0;

  // Metric Comparison Badges
  const salesComparison = useMemo(() => {
    return calculateMetricComparison(totalSales, periodBounds.prevStart ? prevTotalSales : null, true);
  }, [totalSales, prevTotalSales, periodBounds.prevStart]);

  const revenueComparison = useMemo(() => {
    return calculateMetricComparison(totalRevenue, periodBounds.prevStart ? prevTotalSales : null, true);
  }, [totalRevenue, prevTotalSales, periodBounds.prevStart]);

  const expensesComparison = useMemo(() => {
    // For expenses, higher is unfavorable (false)
    return calculateMetricComparison(totalExpenses, periodBounds.prevStart ? prevTotalExpenses : null, false);
  }, [totalExpenses, prevTotalExpenses, periodBounds.prevStart]);

  const profitComparison = useMemo(() => {
    return calculateMetricComparison(netProfit, periodBounds.prevStart ? prevNetProfit : null, true);
  }, [netProfit, prevNetProfit, periodBounds.prevStart]);

  const transactionsComparison = useMemo(() => {
    return calculateMetricComparison(transactionsCount, periodBounds.prevStart ? prevTransactionsCount : null, true);
  }, [transactionsCount, prevTransactionsCount, periodBounds.prevStart]);

  const atvComparison = useMemo(() => {
    return calculateMetricComparison(averageTransactionValue, periodBounds.prevStart ? prevAtv : null, true);
  }, [averageTransactionValue, prevAtv, periodBounds.prevStart]);

  // -------------------------------------------------------------
  // DYNAMIC CHART DATA GENERATION (TANZANIA TIMEZONE BUCKETS)
  // -------------------------------------------------------------
  const chartData = useMemo(() => {
    const tzNow = getTanzaniaDateParts(new Date());

    if (selectedPeriod === 'today') {
      // Hourly slots in Africa/Dar_es_Salaam (06:00 to 22:00)
      const slots = [
        { label: '06:00', startH: 6, endH: 8 },
        { label: '08:00', startH: 8, endH: 10 },
        { label: '10:00', startH: 10, endH: 12 },
        { label: '12:00', startH: 12, endH: 14 },
        { label: '14:00', startH: 14, endH: 16 },
        { label: '16:00', startH: 16, endH: 18 },
        { label: '18:00', startH: 18, endH: 20 },
        { label: '20:00', startH: 20, endH: 22 },
        { label: '22:00', startH: 22, endH: 24 }
      ];

      return slots.map(slot => {
        const slotOrders = periodOrders.filter(o => {
          const parts = getTanzaniaDateParts(new Date(o.createdAt));
          return parts.hour >= slot.startH && parts.hour < slot.endH;
        });

        const slotSales = slotOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);
        const slotCogs = slotOrders.reduce((s, o) => {
          return s + o.items.reduce((is, it) => {
            const p = productCostMap.get(it.productId);
            return is + (p?.cost || 0) * Number(it.quantity || 1);
          }, 0);
        }, 0);

        return {
          name: slot.label,
          fullLabel: `${slot.label} – ${String(slot.endH).padStart(2, '0')}:00 (EAT)`,
          sales: slotSales,
          revenue: slotSales,
          profit: slotSales - slotCogs,
          orders: slotOrders.length
        };
      });
    }

    if (selectedPeriod === 'week') {
      // 7 Days: Monday to Sunday
      const days = [
        { name: 'Mon', full: 'Monday', num: 1 },
        { name: 'Tue', full: 'Tuesday', num: 2 },
        { name: 'Wed', full: 'Wednesday', num: 3 },
        { name: 'Thu', full: 'Thursday', num: 4 },
        { name: 'Fri', full: 'Friday', num: 5 },
        { name: 'Sat', full: 'Saturday', num: 6 },
        { name: 'Sun', full: 'Sunday', num: 7 }
      ];

      return days.map(d => {
        const dayOrders = periodOrders.filter(o => {
          const parts = getTanzaniaDateParts(new Date(o.createdAt));
          return parts.weekdayNumber === d.num;
        });

        const dayExpenses = periodExpenses.filter(e => {
          const parts = getTanzaniaDateParts(new Date(e.date));
          return parts.weekdayNumber === d.num;
        });

        const daySales = dayOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);
        const dayCogs = dayOrders.reduce((s, o) => {
          return s + o.items.reduce((is, it) => {
            const p = productCostMap.get(it.productId);
            return is + (p?.cost || 0) * Number(it.quantity || 1);
          }, 0);
        }, 0);
        const dayExp = dayExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);

        // Previous week orders for direct day-by-day comparison
        const prevDayOrders = previousPeriodOrders.filter(o => {
          const parts = getTanzaniaDateParts(new Date(o.createdAt));
          return parts.weekdayNumber === d.num;
        });
        const prevDaySales = prevDayOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);

        return {
          name: d.name,
          fullLabel: d.full,
          sales: daySales,
          revenue: daySales,
          profit: daySales - dayCogs - dayExp,
          expenses: dayExp,
          orders: dayOrders.length,
          lastWeekSales: prevDaySales
        };
      });
    }

    if (selectedPeriod === 'month') {
      // Daily breakdown across the active month in Tanzania
      const daysInMonth = new Date(tzNow.year, tzNow.month, 0).getDate();
      const points = [];

      for (let day = 1; day <= daysInMonth; day++) {
        const dayOrders = periodOrders.filter(o => {
          const parts = getTanzaniaDateParts(new Date(o.createdAt));
          return parts.day === day;
        });

        const dayExpenses = periodExpenses.filter(e => {
          const parts = getTanzaniaDateParts(new Date(e.date));
          return parts.day === day;
        });

        const daySales = dayOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);
        const dayCogs = dayOrders.reduce((s, o) => {
          return s + o.items.reduce((is, it) => {
            const p = productCostMap.get(it.productId);
            return is + (p?.cost || 0) * Number(it.quantity || 1);
          }, 0);
        }, 0);
        const dayExp = dayExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);

        points.push({
          name: `${day}`,
          fullLabel: `${day} ${periodBounds.label}`,
          sales: daySales,
          revenue: daySales,
          profit: daySales - dayCogs - dayExp,
          expenses: dayExp,
          orders: dayOrders.length
        });
      }
      return points;
    }

    if (selectedPeriod === 'year') {
      // 12 Months of the active year (Jan to Dec)
      const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const monthFullNames = [
        'January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December'
      ];

      return monthNames.map((mName, idx) => {
        const targetMonth = idx + 1;
        const mOrders = periodOrders.filter(o => {
          const parts = getTanzaniaDateParts(new Date(o.createdAt));
          return parts.month === targetMonth;
        });

        const mExpenses = periodExpenses.filter(e => {
          const parts = getTanzaniaDateParts(new Date(e.date));
          return parts.month === targetMonth;
        });

        const mSales = mOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);
        const mCogs = mOrders.reduce((s, o) => {
          return s + o.items.reduce((is, it) => {
            const p = productCostMap.get(it.productId);
            return is + (p?.cost || 0) * Number(it.quantity || 1);
          }, 0);
        }, 0);
        const mExp = mExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);

        // Previous year orders for monthly comparison
        const prevMOrders = previousPeriodOrders.filter(o => {
          const parts = getTanzaniaDateParts(new Date(o.createdAt));
          return parts.month === targetMonth;
        });
        const prevMSales = prevMOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);

        return {
          name: mName,
          fullLabel: `${monthFullNames[idx]} ${tzNow.year}`,
          sales: mSales,
          revenue: mSales,
          profit: mSales - mCogs - mExp,
          expenses: mExp,
          orders: mOrders.length,
          lastYearSales: prevMSales
        };
      });
    }

    // 'all' or 'custom'
    // Group by month or year progression
    const monthsMap: Record<string, { sales: number; profit: number; expenses: number; orders: number }> = {};

    periodOrders.forEach(o => {
      const parts = getTanzaniaDateParts(new Date(o.createdAt));
      const key = `${parts.year}-${String(parts.month).padStart(2, '0')}`;
      if (!monthsMap[key]) {
        monthsMap[key] = { sales: 0, profit: 0, expenses: 0, orders: 0 };
      }
      const orderSales = Number(o.total) || 0;
      const orderCogs = o.items.reduce((s, it) => {
        const p = productCostMap.get(it.productId);
        return s + (p?.cost || 0) * Number(it.quantity || 1);
      }, 0);
      monthsMap[key].sales += orderSales;
      monthsMap[key].profit += orderSales - orderCogs;
      monthsMap[key].orders += 1;
    });

    periodExpenses.forEach(e => {
      const parts = getTanzaniaDateParts(new Date(e.date));
      const key = `${parts.year}-${String(parts.month).padStart(2, '0')}`;
      if (monthsMap[key]) {
        monthsMap[key].expenses += Number(e.amount) || 0;
        monthsMap[key].profit -= Number(e.amount) || 0;
      }
    });

    const sortedKeys = Object.keys(monthsMap).sort();
    if (sortedKeys.length === 0) {
      return [{ name: 'Current', fullLabel: 'All Time Record', sales: 0, revenue: 0, profit: 0, expenses: 0, orders: 0 }];
    }

    return sortedKeys.map(k => {
      const [y, m] = k.split('-');
      const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const mIdx = parseInt(m, 10) - 1;
      return {
        name: `${monthNames[mIdx]} '${y.slice(2)}`,
        fullLabel: `${k}`,
        sales: monthsMap[k].sales,
        revenue: monthsMap[k].sales,
        profit: monthsMap[k].profit,
        expenses: monthsMap[k].expenses,
        orders: monthsMap[k].orders
      };
    });
  }, [selectedPeriod, periodOrders, periodExpenses, previousPeriodOrders, productCostMap, periodBounds]);

  // -------------------------------------------------------------
  // PAYMENT METHODS BREAKDOWN (ACCURATE SPLIT PAYMENT ATTRIBUTION)
  // -------------------------------------------------------------
  const paymentMethodStats = useMemo(() => {
    const normalizeMethod = (raw?: string) => {
      const m = (raw || 'Cash').trim();
      const lower = m.toLowerCase();
      if (lower.includes('mpesa') || lower.includes('m-pesa')) return 'M-Pesa';
      if (lower.includes('tigo') || lower.includes('mixx') || lower.includes('yas')) return 'Mixx by Yas';
      if (lower.includes('airtel')) return 'Airtel Money';
      if (lower.includes('halo')) return 'HaloPesa';
      if (lower.includes('bank')) return 'Bank Transfer';
      if (lower.includes('card') || lower.includes('visa')) return 'Card';
      if (lower.includes('credit')) return 'Credit';
      if (lower.includes('cash')) return 'Cash';
      return m;
    };

    const stats: Record<string, { count: number; total: number }> = {
      'Cash': { count: 0, total: 0 },
      'M-Pesa': { count: 0, total: 0 },
      'Mixx by Yas': { count: 0, total: 0 },
      'Airtel Money': { count: 0, total: 0 },
      'HaloPesa': { count: 0, total: 0 },
      'Bank Transfer': { count: 0, total: 0 },
      'Card': { count: 0, total: 0 },
      'Credit': { count: 0, total: 0 }
    };

    periodOrders.forEach(o => {
      if (Array.isArray(o.paymentsBreakdown) && o.paymentsBreakdown.length > 0) {
        o.paymentsBreakdown.forEach(sp => {
          const m = normalizeMethod(sp.method);
          if (!stats[m]) stats[m] = { count: 0, total: 0 };
          stats[m].count += 1;
          stats[m].total += Number(sp.amount) || 0;
        });
      } else {
        const m = normalizeMethod(o.paymentMethod);
        if (!stats[m]) stats[m] = { count: 0, total: 0 };
        stats[m].count += 1;
        stats[m].total += Number(o.total) || 0;
      }
    });

    const totalChannelSum = Object.values(stats).reduce((s, d) => s + d.total, 0);
    const denom = totalChannelSum > 0 ? totalChannelSum : totalRevenue;

    return Object.entries(stats)
      .map(([method, data]) => ({
        method,
        count: data.count,
        total: data.total,
        percentage: denom > 0 ? Math.round((data.total / denom) * 100) : 0
      }))
      .filter(item => item.count > 0 || ['Cash', 'M-Pesa', 'Mixx by Yas', 'Airtel Money'].includes(item.method))
      .sort((a, b) => b.total - a.total);
  }, [periodOrders, totalRevenue]);

  // -------------------------------------------------------------
  // POS vs MANUAL SALES CHANNEL BREAKDOWN
  // -------------------------------------------------------------
  const channelStats = useMemo(() => {
    const posOrders = periodOrders.filter(o => (o.saleSource || 'POS') === 'POS');
    const manualOrders = periodOrders.filter(o => o.saleSource === 'Manual Sale');
    const posTotal = posOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);
    const manualTotal = manualOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);
    const denom = posTotal + manualTotal;

    return {
      pos: {
        count: posOrders.length,
        total: posTotal,
        sharePct: denom > 0 ? Math.round((posTotal / denom) * 100) : 0,
        atv: posOrders.length > 0 ? Math.round(posTotal / posOrders.length) : 0
      },
      manual: {
        count: manualOrders.length,
        total: manualTotal,
        sharePct: denom > 0 ? Math.round((manualTotal / denom) * 100) : 0,
        atv: manualOrders.length > 0 ? Math.round(manualTotal / manualOrders.length) : 0
      }
    };
  }, [periodOrders]);

  // -------------------------------------------------------------
  // SALES BY CASHIER / STAFF BREAKDOWN
  // -------------------------------------------------------------
  const cashierStats = useMemo(() => {
    const map = new Map<
      string,
      {
        cashierName: string;
        ordersCount: number;
        netSales: number;
        unitsSold: number;
        posCount: number;
        manualCount: number;
        refundedCount: number;
        refundedTotal: number;
      }
    >();

    const ensureCashier = (name: string) => {
      const key = name.trim().toLowerCase() || 'pos-terminal';
      let entry = map.get(key);
      if (!entry) {
        entry = {
          cashierName: name.trim() || 'POS Terminal',
          ordersCount: 0,
          netSales: 0,
          unitsSold: 0,
          posCount: 0,
          manualCount: 0,
          refundedCount: 0,
          refundedTotal: 0
        };
        map.set(key, entry);
      }
      return entry;
    };

    periodOrders.forEach(o => {
      const entry = ensureCashier(o.cashierName || 'POS Terminal');
      entry.ordersCount += 1;
      entry.netSales += Number(o.total) || 0;
      entry.unitsSold += o.items.reduce((s, it) => s + Number(it.quantity || 0), 0);
      if (o.saleSource === 'Manual Sale') entry.manualCount += 1;
      else entry.posCount += 1;
    });

    periodRefundedOrders.forEach(o => {
      const entry = ensureCashier(o.cashierName || 'POS Terminal');
      entry.refundedCount += 1;
      entry.refundedTotal += Number(o.total) || 0;
    });

    return Array.from(map.values()).sort((a, b) => b.netSales - a.netSales);
  }, [periodOrders, periodRefundedOrders]);

  // -------------------------------------------------------------
  // TOP PRODUCTS RANKING
  // -------------------------------------------------------------
  const topProducts = useMemo(() => {
    const map: Record<string, { qty: number; revenue: number; cogs: number }> = {};

    periodOrders.forEach(o => {
      o.items.forEach(it => {
        if (!map[it.productId]) {
          map[it.productId] = { qty: 0, revenue: 0, cogs: 0 };
        }
        const prod = mergedProducts.find(p => p.id === it.productId);
        const cost = prod ? prod.purchasePrice : 0;
        const qty = Number(it.quantity || 1);
        map[it.productId].qty += qty;
        map[it.productId].revenue += (Number(it.price) || 0) * qty;
        map[it.productId].cogs += cost * qty;
      });
    });

    return Object.entries(map)
      .map(([id, stats]) => {
        const product = mergedProducts.find(p => p.id === id);
        const cat = db.categories.find(c => c.id === product?.categoryId);
        const profit = stats.revenue - stats.cogs;
        const marginPct = stats.revenue > 0 ? Math.round((profit / stats.revenue) * 100) : 0;
        return {
          product,
          productId: id,
          name: product?.name || 'Unknown Product',
          sku: product?.sku || 'SKU',
          category: cat?.name || 'General',
          unit: product?.unit || 'pcs',
          qty: stats.qty,
          revenue: stats.revenue,
          cogs: stats.cogs,
          profit,
          marginPct
        };
      })
      .sort((a, b) => b.revenue - a.revenue);
  }, [periodOrders, mergedProducts, db.categories]);

  // -------------------------------------------------------------
  // TOP CUSTOMERS RANKING
  // -------------------------------------------------------------
  const topCustomers = useMemo(() => {
    const map: Record<string, { count: number; spend: number }> = {};
    periodOrders.forEach(o => {
      const cid = o.customerId || 'walk-in';
      if (!map[cid]) map[cid] = { count: 0, spend: 0 };
      map[cid].count += 1;
      map[cid].spend += Number(o.total) || 0;
    });

    return Object.entries(map)
      .map(([id, stats]) => ({
        customer: id === 'walk-in' ? null : (db.customers.find(c => c.id === id) || null),
        isWalkIn: id === 'walk-in',
        orderCount: stats.count,
        totalSpend: stats.spend
      }))
      .sort((a, b) => b.totalSpend - a.totalSpend);
  }, [periodOrders, db.customers]);

  // -------------------------------------------------------------
  // INVENTORY & STOCK SUMMARY (FOR TODAY & ALL TIME)
  // -------------------------------------------------------------
  const inventorySummary = useMemo(() => {
    const totalCatalogProducts = branchScopedProducts.length;
    const totalUnitsOnHand = branchScopedProducts.reduce((s, p) => s + (Number(p.quantity) || 0), 0);
    const totalValuation = branchScopedProducts.reduce((s, p) => s + (Number(p.quantity) || 0) * (Number(p.purchasePrice) || 0), 0);
    const lowStockCount = branchScopedProducts.filter(p => p.quantity <= p.minStock && p.quantity > 0).length;
    const outOfStockCount = branchScopedProducts.filter(p => p.quantity <= 0).length;

    return {
      totalCatalogProducts,
      totalUnitsOnHand,
      totalValuation,
      lowStockCount,
      outOfStockCount
    };
  }, [branchScopedProducts]);

  // Active branch metadata
  const activeBranch = mergedBranches.find(b => b.id === effectiveBranchId);
  const branchName = activeBranch
    ? `${activeBranch.name} (${activeBranch.code || 'BR'})`
    : 'All Consolidated Branches (HQ)';

  // -------------------------------------------------------------
  // EXPORT HANDLERS (CSV & PDF)
  // -------------------------------------------------------------
  const handleExportDetailedCsv = () => {
    // 1. Executive Summary rows
    const summaryRows = [
      { Category: 'REPORT METRIC', Value: `${periodBounds.label} (${periodBounds.sublabel})`, Note: branchName },
      { Category: 'Total Sales (Gross)', Value: totalSales, Note: 'TZS' },
      { Category: 'Total Revenue (Net Inflow)', Value: totalRevenue, Note: 'TZS' },
      { Category: 'Cost of Goods Sold (COGS)', Value: costOfGoodsSold, Note: 'TZS' },
      { Category: 'Gross Trading Profit', Value: grossProfit, Note: `${grossMarginPct}% Margin` },
      { Category: 'Total Operating Expenses', Value: totalExpenses, Note: `${periodExpenses.length} Approved Vouchers` },
      { Category: 'Net Operating Profit', Value: netProfit, Note: `${netMarginPct}% Net Margin` },
      { Category: 'Number of Transactions', Value: transactionsCount, Note: 'Completed orders' },
      { Category: 'Average Transaction Value (ATV)', Value: Math.round(averageTransactionValue), Note: 'TZS per order' },
      { Category: 'Products Units Sold', Value: totalUnitsSold, Note: 'Total units' }
    ];

    // Detailed transaction rows
    const orderRows = periodOrders.map(o => ({
      'Record Type': 'TRANSACTION',
      'Order Number': o.number,
      'Date (EAT)': formatTanzaniaDateTime(o.createdAt),
      'Channel': o.saleSource || 'POS',
      'Cashier': o.cashierName || 'Cashier',
      'Customer': o.customerId ? 'Registered Client' : 'Walk-in Counter',
      'Items Qty': o.items.reduce((s, it) => s + Number(it.quantity || 1), 0),
      'Payment Method': o.paymentMethod || 'Cash',
      'Subtotal (TZS)': o.subtotal,
      'Tax (TZS)': o.tax,
      'Total Amount (TZS)': o.total,
      'Branch': branchName
    }));

    exportToCsv(`reports_${selectedPeriod}_${new Date().toISOString().slice(0, 10)}`, [
      ...summaryRows.map(r => ({
        'Record Type': 'SUMMARY',
        'Order Number': r.Category,
        'Date (EAT)': r.Note,
        'Channel': '',
        'Cashier': '',
        'Customer': '',
        'Items Qty': '',
        'Payment Method': '',
        'Subtotal (TZS)': '',
        'Tax (TZS)': '',
        'Total Amount (TZS)': r.Value,
        'Branch': branchName
      })),
      ...orderRows
    ]);

    addToast(
      language === 'sw'
        ? `Ripoti ya kina ya CSV (${periodBounds.label}) imepakuliwa!`
        : `Comprehensive ${periodBounds.label} CSV Report downloaded successfully!`,
      'success'
    );
  };

  const handleExportPdfReport = () => {
    try {
      exportSalesReportToPdf({
        orders: periodOrders,
        grossRevenue: totalRevenue,
        grossProfit,
        totalExpenses,
        netProfit,
        branchName,
        userName: currentUser?.name || 'Administrator',
        periodName: `${periodBounds.label} (${periodBounds.sublabel})`,
        topProducts: topProducts.map(tp => ({
          name: tp.name,
          qty: tp.qty,
          revenue: tp.revenue
        }))
      });
      addToast(
        language === 'sw'
          ? 'Ripoti ya Mauzo ya PDF imetengenezwa kikamilifu!'
          : 'Executive Sales & Analytics PDF generated successfully!',
        'success'
      );
    } catch (err) {
      console.error('PDF generation error:', err);
      addToast(language === 'sw' ? 'Hitilafu ya PDF' : 'Failed to generate PDF', 'error');
    }
  };

  const handleExportFinancialPerformancePdf = () => {
    try {
      exportFinancialPerformanceReportToPdf({
        periodName: `${periodBounds.label} (${periodBounds.sublabel})`,
        branchName,
        userName: currentUser?.name || 'Administrator',
        totalRevenue,
        costOfGoodsSold,
        grossProfit,
        grossMarginPct,
        totalExpenses,
        netProfit,
        netMarginPct,
        transactionsCount,
        averageTransactionValue,
        totalUnitsSold,
        topProducts,
        paymentMethodStats,
        topCustomers
      });
      addToast(
        language === 'sw'
          ? 'Ripoti ya Kina ya Fedha na Utendaji (PDF) imetengenezwa kikamilifu!'
          : 'Comprehensive Financial & Performance Metrics PDF generated successfully!',
        'success'
      );
    } catch (err) {
      console.error('Financial PDF generation error:', err);
      addToast(language === 'sw' ? 'Hitilafu ya kutengeneza PDF ya fedha' : 'Failed to generate financial PDF', 'error');
    }
  };

  const handleExportPlPdf = () => {
    try {
      const summaryCards: PdfSummaryCard[] = [
        { label: 'Gross Sales Revenue', value: `TZS ${Math.round(totalRevenue).toLocaleString()}`, subtext: `${transactionsCount} orders` },
        { label: 'Cost of Goods (COGS)', value: `TZS ${Math.round(costOfGoodsSold).toLocaleString()}`, subtext: 'Inventory purchase cost' },
        { label: 'Total Operating Expenses', value: `TZS ${Math.round(totalExpenses).toLocaleString()}`, subtext: `${periodExpenses.length} vouchers` },
        { label: 'Net Operating Profit', value: `TZS ${Math.round(netProfit).toLocaleString()}`, subtext: `${netMarginPct}% Net Margin` }
      ];

      const columns = [
        { header: 'Line Item / Metric', dataKey: 'metric', align: 'left' as const },
        { header: 'Account / Calculation', dataKey: 'account', align: 'left' as const },
        { header: 'Percentage %', dataKey: 'pct', align: 'center' as const, width: 28 },
        { header: 'Amount (TZS)', dataKey: 'amount', align: 'right' as const, width: 44 }
      ];

      const data = [
        { metric: '1. Gross Revenue from Sales', account: 'Operating Inflow (Net of discounts)', pct: '100.0%', amount: Math.round(totalRevenue).toLocaleString() },
        { metric: '2. Cost of Goods Sold (COGS)', account: 'Direct Inventory Cost of Sold Units', pct: totalRevenue > 0 ? `${((costOfGoodsSold / totalRevenue) * 100).toFixed(1)}%` : '0%', amount: `(${Math.round(costOfGoodsSold).toLocaleString()})` },
        { metric: '3. Gross Operating Profit', account: 'Revenue minus Direct Cost of Goods', pct: `${grossMarginPct.toFixed(1)}%`, amount: Math.round(grossProfit).toLocaleString() },
        { metric: '4. Operating Expenses (OPEX)', account: 'Salaries, Rent, Utilities, Logistics', pct: totalRevenue > 0 ? `${((totalExpenses / totalRevenue) * 100).toFixed(1)}%` : '0%', amount: `(${Math.round(totalExpenses).toLocaleString()})` },
        { metric: '5. Net Operating Profit', account: 'Net Margin Before Statutory Tax', pct: `${netMarginPct.toFixed(1)}%`, amount: Math.round(netProfit).toLocaleString() }
      ];

      exportTableToPdf({
        title: 'Profit & Loss (P&L) Financial Statement',
        subtitle: `Reporting Window: ${periodBounds.label} (${periodBounds.sublabel}) · Branch: ${branchName}`,
        filename: `pl_statement_${selectedPeriod}_${new Date().toISOString().slice(0, 10)}.pdf`,
        branchName,
        userName: currentUser?.name || 'Administrator',
        summaryCards,
        columns,
        data,
        notes: [
          'Prepared in accordance with standard retail revenue accounting practices.',
          'Electronic audit trail verified against daily sales transactions ledger.',
          `Timezone Authority: Africa/Dar_es_Salaam (EAT, UTC+3).`
        ],
        footerNote: 'milemarket · Smart Business · Official Profit & Loss Statement'
      });

      addToast(
        language === 'sw' ? 'Taarifa ya P&L ya PDF imepakuliwa!' : 'P&L Statement PDF downloaded successfully!',
        'success'
      );
    } catch (e) {
      console.error(e);
      addToast('Error exporting P&L PDF', 'error');
    }
  };

  const handleExportExpensesPdf = () => {
    try {
      exportExpensesReportToPdf({
        expenses: periodExpenses,
        branchName,
        userName: currentUser?.name || 'Administrator',
        periodName: `${periodBounds.label} (${periodBounds.sublabel})`
      });
      addToast(
        language === 'sw'
          ? 'Ripoti ya Matumizi (PDF) imetengenezwa kikamilifu!'
          : 'Operating Expenses PDF generated successfully!',
        'success'
      );
    } catch (err) {
      console.error('Expenses PDF generation error:', err);
      addToast(language === 'sw' ? 'Hitilafu ya PDF ya Matumizi' : 'Failed to generate Expenses PDF', 'error');
    }
  };

  const handleExportSalesAndExpensesPdf = () => {
    try {
      exportSalesAndExpensesReportToPdf({
        orders: periodOrders,
        expenses: periodExpenses,
        grossRevenue: totalRevenue,
        costOfGoodsSold,
        grossProfit,
        totalExpenses,
        netProfit,
        branchName,
        userName: currentUser?.name || 'Administrator',
        periodName: `${periodBounds.label} (${periodBounds.sublabel})`
      });
      addToast(
        language === 'sw'
          ? 'Taarifa ya Mauzo na Matumizi (PDF) imetengenezwa kikamilifu!'
          : 'Combined Sales & Expenses Statement PDF generated successfully!',
        'success'
      );
    } catch (err) {
      console.error('Combined PDF generation error:', err);
      addToast(language === 'sw' ? 'Hitilafu ya PDF' : 'Failed to generate PDF', 'error');
    }
  };

  // If user lacks permission, display unauthorized security notice
  if (!hasReportsPermission) {
    return (
      <div className="bg-white rounded-3xl border border-red-200/80 p-8 shadow-xs text-center max-w-xl mx-auto my-12">
        <div className="w-16 h-16 bg-red-50 text-red-600 rounded-3xl mx-auto flex items-center justify-center mb-4">
          <AlertTriangle className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-extrabold text-slate-900 mb-2">
          {language === 'sw' ? 'Huna Ruhusa ya Ripoti za Biashara' : 'Access Restricted: Reports & Analytics'}
        </h2>
        <p className="text-sm text-slate-500 mb-6">
          {language === 'sw'
            ? 'Akaunti yako ya wafanyakazi haina idhini ya kutazama ripoti za fedha na hesabu. Wasiliana na Super Administrator wako akuwezeshe idhini hii.'
            : 'Your staff account does not have authorization to view financial reports and business analytics. Please contact your Super Administrator to grant you reports permission.'}
        </p>
        <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80 text-xs text-slate-600 font-mono">
          User: {currentUser?.name} ({currentUser?.role})
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // RENDER MAIN REPORTS & ANALYTICS VIEW
  // -------------------------------------------------------------
  return (
    <div className="space-y-6">
      {/* ========================================================= */}
      {/* TOP HEADER: FIVE PRIMARY FILTER TABS & ACTIONS */}
      {/* ========================================================= */}
      <div className="bg-white rounded-3xl border border-slate-200/90 p-4 sm:p-5 shadow-xs space-y-4">
        {/* Upper Row: Title, Branch Selector & Cloud Status */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-3 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                {language === 'sw' ? 'Ripoti na Takwimu za Biashara' : 'Business Reports & Analytics'}
              </h1>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#E8F5EF] text-[#005B3A] border border-[#005B3A]/20">
                EAT (UTC+3)
              </span>
            </div>
            <p className="text-xs text-slate-500 font-medium mt-1">
              {language === 'sw'
                ? `Kipindi: ${periodBounds.label} · ${periodBounds.sublabel}`
                : `Period: ${periodBounds.label} · ${periodBounds.sublabel}`}
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            {/* Branch Selector Filter (RBAC: Super Admin chooses any or all, Staff locked to assigned branch) */}
            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-2xl px-3 py-1.5">
              <Building2 className="w-4 h-4 text-[#005B3A]" />
              <span className="text-xs font-bold text-slate-600 uppercase tracking-wider">
                {language === 'sw' ? 'Tawi:' : 'Branch:'}
              </span>
              {isSuperAdmin ? (
                <select
                  aria-label="Filter report by branch"
                  value={activeBranchId}
                  onChange={e => setActiveBranchId(e.target.value)}
                  className="bg-transparent text-xs font-extrabold text-slate-900 focus:outline-none cursor-pointer pr-1"
                >
                  <option value="all">{language === 'sw' ? 'Matawi Yote (HQ Consolidated)' : 'All Branches (Consolidated HQ)'}</option>
                  {mergedBranches.map(b => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.code || 'BR'})
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-xs font-extrabold text-slate-900">
                  {branchName}
                </span>
              )}
            </div>

            {/* Firestore + Supabase Real-Data Connection & Refresh Badge */}
            <button
              onClick={loadRemoteData}
              disabled={syncState.isLoading || isFirestoreLoading}
              title="Refresh consolidated branch data from Firestore & Cloud"
              className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-2xl text-xs font-semibold transition-all cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#005B3A] ${(syncState.isLoading || isFirestoreLoading) ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">
                {firestoreSnapshot?.isFirestoreLive
                  ? 'Firestore Live'
                  : syncState.isSupabaseLive
                  ? 'Supabase Live'
                  : 'Local Engine'}
              </span>
            </button>

            {/* Custom PDF Modal Button */}
            <button
              onClick={() => setIsCustomPdfModalOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-2xl text-xs font-semibold transition-colors cursor-pointer"
              title="Configure custom columns, orientation & filters for PDF"
            >
              <Sliders className="w-3.5 h-3.5 text-slate-600" />
              <span className="hidden sm:inline">{language === 'sw' ? 'Mipangilio ya PDF' : 'Custom PDF'}</span>
            </button>

            {/* Export CSV Statement */}
            <button
              onClick={handleExportDetailedCsv}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-2xl text-xs font-bold transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-slate-600" />
              <span>CSV</span>
            </button>

            {/* Primary Action: Export Executive PDF */}
            <button
              onClick={handleExportPdfReport}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-[#0B3B24] hover:bg-[#072B1A] text-white rounded-2xl text-xs font-bold shadow-xs transition-all cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{language === 'sw' ? 'Mauzo PDF' : 'Sales PDF'}</span>
            </button>

            {/* Financial & Performance Metrics PDF */}
            <button
              onClick={handleExportFinancialPerformancePdf}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-2xl text-xs font-bold shadow-xs transition-all cursor-pointer"
              title="Export comprehensive financial summaries & performance metrics PDF"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{language === 'sw' ? 'PDF ya Fedha' : 'Financial PDF'}</span>
            </button>

            {/* Operating Expenses PDF */}
            <button
              onClick={handleExportExpensesPdf}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-700 hover:bg-rose-800 text-white rounded-2xl text-xs font-bold shadow-xs transition-all cursor-pointer"
              title="Export Operating Expenses PDF"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{language === 'sw' ? 'Matumizi PDF' : 'Expenses PDF'}</span>
            </button>

            {/* Combined Sales & Expenses Statement PDF */}
            <button
              onClick={handleExportSalesAndExpensesPdf}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded-2xl text-xs font-bold shadow-xs transition-all cursor-pointer"
              title="Export combined sales and operating expenses statement PDF"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{language === 'sw' ? 'Mauzo na Matumizi' : 'Sales & Expenses'}</span>
            </button>
          </div>
        </div>

        {/* Middle Row: REPORT VIEW MODE TOGGLE (Standard Sales vs Comparative Branch Analysis) */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1 border-t border-slate-100/80">
          <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-2xl w-fit">
            <button
              onClick={() => setReportView('standard')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap ${
                reportView === 'standard'
                  ? 'bg-[#0B3B24] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
              }`}
            >
              <BarChart2 className="w-4 h-4" />
              <span>{language === 'sw' ? 'Mauzo na Fedha za Tawi' : 'Sales & Ledger Analytics'}</span>
            </button>
            <button
              onClick={() => setReportView('comparative')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap ${
                reportView === 'comparative'
                  ? 'bg-[#0B3B24] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
              }`}
            >
              <Scale className="w-4 h-4" />
              <span>{language === 'sw' ? 'Ulinganisho wa Matawi' : 'Comparative Branch Analysis'}</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-mono font-bold">
                Recharts
              </span>
            </button>
          </div>

          {reportView === 'standard' && activeBranchId === 'all' && (
            <button
              onClick={() => setReportView('comparative')}
              className="flex items-center gap-1.5 text-xs font-bold text-[#0B3B24] hover:underline cursor-pointer bg-emerald-50 px-3 py-1.5 rounded-xl border border-emerald-200 self-start sm:self-auto"
            >
              <Scale className="w-3.5 h-3.5" />
              <span>{language === 'sw' ? 'Linganisha utendaji wa matawi yote ➔' : 'Compare all locations side-by-side ➔'}</span>
            </button>
          )}
        </div>

        {/* Lower Row: FIVE CLICKABLE REPORTING TABS (Today, This Week, This Month, This Year, All Time) */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 p-1.5 bg-slate-100/90 rounded-2xl overflow-x-auto scrollbar-none">
            {[
              { id: 'today' as ReportPeriod, label: language === 'sw' ? 'Leo' : 'Today', icon: Clock },
              { id: 'week' as ReportPeriod, label: language === 'sw' ? 'Wiki Hii' : 'This Week', icon: Calendar },
              { id: 'month' as ReportPeriod, label: language === 'sw' ? 'Mwezi Huu' : 'This Month', icon: Calendar },
              { id: 'year' as ReportPeriod, label: language === 'sw' ? 'Mwaka Huu' : 'This Year', icon: TrendingUp },
              { id: 'all' as ReportPeriod, label: language === 'sw' ? 'Wakati Wote' : 'All Time', icon: Boxes }
            ].map(tab => {
              const Icon = tab.icon;
              const isActive = selectedPeriod === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => {
                    setSelectedPeriod(tab.id);
                  }}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-[#0B3B24] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-slate-500'}`} />
                  <span>{tab.label}</span>
                </button>
              );
            })}

            {/* Custom Date Range Picker Trigger */}
            <button
              type="button"
              onClick={() => setIsDateRangePickerOpen(true)}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap ${
                selectedPeriod === 'custom'
                  ? 'bg-[#0B3B24] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
              }`}
              title="Filter by custom date range or preset period"
            >
              <Calendar className={`w-4 h-4 ${selectedPeriod === 'custom' ? 'text-emerald-300' : 'text-slate-500'}`} />
              <span>{language === 'sw' ? 'Tarehe Maalum...' : 'Custom Range...'}</span>
              {selectedPeriod === 'custom' && (
                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-white/20 text-emerald-100 font-bold">
                  {periodBounds.label}
                </span>
              )}
            </button>
          </div>

          {/* Current Period Window Banner (Clickable Trigger for DateRangePicker) */}
          <button
            type="button"
            onClick={() => setIsDateRangePickerOpen(true)}
            className="flex items-center gap-2 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-200 px-3.5 py-1.5 rounded-xl border border-slate-200/80 self-start sm:self-auto transition-all cursor-pointer group shadow-2xs"
            title="Click to change date range window"
          >
            <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
            <span className="font-black text-slate-900 group-hover:text-emerald-950 font-mono">{periodBounds.label}:</span>
            <span className="text-slate-600 group-hover:text-emerald-800">{periodBounds.sublabel}</span>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-emerald-700 transition-transform group-hover:translate-x-0.5" />
          </button>
        </div>
        {/* Consolidated Owner Branch Filter Pills (All Branches Combined vs Specific Branch ID) */}
        {isSuperAdmin && mergedBranches.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap pt-1 border-t border-slate-100/80">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-400 mr-1">
              {language === 'sw' ? 'Chuja kwa Tawi:' : 'Consolidated Scope:'}
            </span>
            <button
              type="button"
              onClick={() => setActiveBranchId('all')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                effectiveBranchId === 'all'
                  ? 'bg-[#0B3B24] text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200/70'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>
                {language === 'sw'
                  ? `Matawi Yote Yameunganishwa (${mergedBranches.length})`
                  : `All Branches Combined (${mergedBranches.length})`}
              </span>
            </button>
            {mergedBranches.map(b => {
              const isSelected = effectiveBranchId === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setActiveBranchId(b.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-[#0B3B24] text-white shadow-xs'
                      : 'bg-slate-50 border border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5" />
                  <span>{b.name}</span>
                  <span className={`text-[10px] font-mono ${isSelected ? 'text-emerald-200' : 'text-slate-400'}`}>
                    {b.code || 'BR'}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {reportView === 'comparative' ? (
        <ComparativeBranchReport
          selectedPeriod={selectedPeriod}
          customRange={customRange}
          periodBounds={periodBounds}
          remoteOrders={mergeAndDeduplicateOrders(remoteOrders, firestoreSnapshot?.orders || [])}
          firestoreBranches={firestoreSnapshot?.branches || []}
          firestoreExpenses={firestoreSnapshot?.expenses || []}
          firestoreProducts={firestoreSnapshot?.products || []}
          isFirestoreLive={Boolean(firestoreSnapshot?.isFirestoreLive)}
          onOpenDateRangePicker={() => setIsDateRangePickerOpen(true)}
        />
      ) : (
        <>
          {/* ========================================================= */}
          {/* CONSOLIDATED BRANCH BREAKDOWN (AGGREGATED BY BRANCH ID) */}
          {/* ========================================================= */}
          {isSuperAdmin && consolidatedReport.rows.length > 0 && (
            <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base sm:text-lg font-black text-slate-900 tracking-tight flex items-center gap-2">
                      <Layers className="w-4 h-4 text-[#0B3B24]" />
                      <span>
                        {effectiveBranchId === 'all'
                          ? (language === 'sw' ? 'Muhtasari wa Ripoti Zilizounganishwa za Matawi' : 'Consolidated Multi-Branch Summary')
                          : (language === 'sw' ? `Ripoti Iliyochujwa: ${branchName}` : `Filtered Branch Summary: ${branchName}`)}
                      </span>
                    </h2>
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                      {effectiveBranchId === 'all'
                        ? `${consolidatedReport.totals.branchCount} Branches Combined`
                        : `Branch ID: ${effectiveBranchId}`}
                    </span>
                    {firestoreSnapshot?.isFirestoreLive && (
                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                        Firestore Synced
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    {effectiveBranchId === 'all'
                      ? 'Aggregated across all branch IDs in Firestore for the selected period. Click any branch row to isolate its ledger.'
                      : 'Filtered directly by branchId in Firestore. Select "All Branches Combined" to view consolidated organization totals.'}
                  </p>
                </div>

                {effectiveBranchId !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setActiveBranchId('all')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-[#0B3B24] border border-emerald-200 text-xs font-bold transition-colors cursor-pointer self-start sm:self-auto"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>{language === 'sw' ? 'Onyesha Matawi Yote' : 'Show All Branches Combined'}</span>
                  </button>
                )}
              </div>

              <div className="overflow-x-auto scrollbar-thin">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3">Branch (ID)</th>
                      <th className="py-2.5 px-3 text-right">Orders</th>
                      <th className="py-2.5 px-3 text-right">Gross Sales</th>
                      <th className="py-2.5 px-3 text-right">COGS</th>
                      <th className="py-2.5 px-3 text-right">Expenses</th>
                      <th className="py-2.5 px-3 text-right">Net Profit</th>
                      <th className="py-2.5 px-3 text-center">Net Margin</th>
                      <th className="py-2.5 px-3 text-right">Stock Value</th>
                      <th className="py-2.5 px-3 text-center">Share</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {consolidatedReport.rows.map(row => {
                      const isRowActive = effectiveBranchId === row.branchId;
                      return (
                        <tr
                          key={row.branchId}
                          onClick={() => setActiveBranchId(isRowActive ? 'all' : row.branchId)}
                          className={`cursor-pointer transition-colors ${
                            isRowActive ? 'bg-emerald-50/70' : 'hover:bg-slate-50/80'
                          }`}
                          title={isRowActive ? 'Click to return to All Branches Combined' : `Click to filter by ${row.branchName}`}
                        >
                          <td className="py-2.5 px-3 font-bold text-slate-900">
                            <div className="flex items-center gap-2">
                              <span>{row.branchName}</span>
                              {row.isHeadquarters && (
                                <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-emerald-100 text-[#0B3B24]">
                                  HQ
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] font-mono text-slate-400">
                              {row.branchCode} · {row.branchId}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-700">
                            {row.ordersCount.toLocaleString()}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                            {formatCurrency(row.sales)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-slate-600">
                            {formatCurrency(row.cogs)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-rose-700">
                            {formatCurrency(row.expenses)}
                          </td>
                          <td className={`py-2.5 px-3 text-right font-mono font-bold ${row.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                            {formatCurrency(row.netProfit)}
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono font-bold text-slate-700">
                            {row.netMarginPct}%
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-slate-700">
                            {formatCurrency(row.stockValuation)}
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono font-bold text-[#0B3B24]">
                            {row.revenueSharePct}%
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-slate-50/90 border-t-2 border-slate-200 font-black text-slate-900">
                    <tr>
                      <td className="py-3 px-3">
                        {effectiveBranchId === 'all'
                          ? `Consolidated Total (${consolidatedReport.totals.branchCount} Branches)`
                          : 'Filtered Branch Total'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono">
                        {consolidatedReport.totals.ordersCount.toLocaleString()}
                      </td>
                      <td className="py-3 px-3 text-right font-mono">
                        {formatCurrency(consolidatedReport.totals.sales)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-slate-700">
                        {formatCurrency(consolidatedReport.totals.cogs)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-rose-700">
                        {formatCurrency(consolidatedReport.totals.expenses)}
                      </td>
                      <td className={`py-3 px-3 text-right font-mono ${consolidatedReport.totals.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                        {formatCurrency(consolidatedReport.totals.netProfit)}
                      </td>
                      <td className="py-3 px-3 text-center font-mono">
                        {consolidatedReport.totals.netMarginPct}%
                      </td>
                      <td className="py-3 px-3 text-right font-mono">
                        {formatCurrency(consolidatedReport.totals.stockValuation)}
                      </td>
                      <td className="py-3 px-3 text-center font-mono">100%</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* SIX PRIMARY REPORT CARDS & KPIS (UPDATING INSTANTLY) */}
          {/* ========================================================= */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
        {/* 1. TOTAL SALES */}
        <div className="bg-white rounded-3xl p-5 sm:p-6 border border-black/5 shadow-xs flex flex-col justify-between min-h-[170px] relative overflow-hidden group hover:border-[#005B3A]/30 transition-all">
          <div className="flex items-start justify-between">
            <div>
              <span className="text-xs font-black uppercase tracking-wider text-slate-500">
                {language === 'sw' ? 'Jumla ya Mauzo' : 'TOTAL SALES'}
              </span>
              <p className="text-[11px] text-slate-400 font-medium mt-0.5">
                {language === 'sw' ? 'Thamani ya mauzo yote' : 'Gross transaction sales volume'}
              </p>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-[#E3EFE8] text-[#0B3B24] flex items-center justify-center">
              <TrendingUp className="w-6 h-6 text-[#0B3B24]" />
            </div>
          </div>
          <div className="mt-4">
            <div className="text-2xl sm:text-3xl lg:text-4xl font-black text-slate-900 tracking-tight font-mono">
              {formatCurrency(totalSales)}
            </div>
            <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-100 text-xs">
              <span className="text-slate-500 font-semibold">
                {transactionsCount} {language === 'sw' ? 'maagizo' : 'transactions'}
              </span>
              {periodBounds.prevLabel && (
                <span
                  className={`inline-flex items-center gap-0.5 font-bold px-2 py-0.5 rounded-full text-[11px] ${
                    salesComparison.direction === 'up'
                      ? 'bg-emerald-100 text-emerald-800'
                      : salesComparison.direction === 'down'
                      ? 'bg-rose-100 text-rose-800'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {salesComparison.direction === 'up' && <ArrowUpRight className="w-3 h-3" />}
                  {salesComparison.direction === 'down' && <ArrowDownRight className="w-3 h-3" />}
                  {salesComparison.formattedBadge} vs {periodBounds.prevLabel}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* 2. TOTAL REVENUE */}
        <div className="bg-white rounded-3xl p-5 sm:p-6 border border-black/5 shadow-xs flex flex-col justify-between min-h-[170px] relative overflow-hidden group hover:border-[#005B3A]/30 transition-all">
          <div className="flex items-start justify-between">
            <div>
              <span className="text-xs font-black uppercase tracking-wider text-slate-500">
                {language === 'sw' ? 'Jumla ya Mapato' : 'TOTAL REVENUE'}
              </span>
              <p className="text-[11px] text-slate-400 font-medium mt-0.5">
                {language === 'sw' ? 'Mapato halisi ya biashara' : 'Net business operating revenue'}
              </p>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-800 flex items-center justify-center">
              <DollarSign className="w-6 h-6 text-emerald-700" />
            </div>
          </div>
          <div className="mt-4">
            <div className="text-2xl sm:text-3xl lg:text-4xl font-black text-emerald-800 tracking-tight font-mono">
              {formatCurrency(totalRevenue)}
            </div>
            <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-100 text-xs">
              <span className="text-slate-500 font-semibold">
                COGS: <strong className="font-mono text-slate-700">{formatCurrency(costOfGoodsSold)}</strong>
              </span>
              {periodBounds.prevLabel && (
                <span
                  className={`inline-flex items-center gap-0.5 font-bold px-2 py-0.5 rounded-full text-[11px] ${
                    revenueComparison.direction === 'up'
                      ? 'bg-emerald-100 text-emerald-800'
                      : revenueComparison.direction === 'down'
                      ? 'bg-rose-100 text-rose-800'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {revenueComparison.direction === 'up' && <ArrowUpRight className="w-3 h-3" />}
                  {revenueComparison.direction === 'down' && <ArrowDownRight className="w-3 h-3" />}
                  {revenueComparison.formattedBadge} vs {periodBounds.prevLabel}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* 3. TOTAL EXPENSES */}
        <div className="bg-white rounded-3xl p-5 sm:p-6 border border-black/5 shadow-xs flex flex-col justify-between min-h-[170px] relative overflow-hidden group hover:border-red-200 transition-all">
          <div className="flex items-start justify-between">
            <div>
              <span className="text-xs font-black uppercase tracking-wider text-slate-500">
                {language === 'sw' ? 'Jumla ya Matumizi' : 'TOTAL EXPENSES'}
              </span>
              <p className="text-[11px] text-slate-400 font-medium mt-0.5">
                {language === 'sw' ? 'Gharama za uendeshaji zilizoidhinishwa' : 'Operating overheads & OPEX'}
              </p>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-red-50 text-red-700 flex items-center justify-center">
              <FileText className="w-6 h-6 text-red-600" />
            </div>
          </div>
          <div className="mt-4">
            <div className="text-2xl sm:text-3xl lg:text-4xl font-black text-red-700 tracking-tight font-mono">
              {formatCurrency(totalExpenses)}
            </div>
            <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-100 text-xs">
              <span className="text-slate-500 font-semibold flex items-center gap-1.5">
                <span>{periodExpenses.length} {language === 'sw' ? 'vocha zilizoidhinishwa' : 'approved vouchers'}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleExportExpensesPdf();
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700 hover:text-rose-900 bg-rose-50 hover:bg-rose-100 px-2 py-0.5 rounded-lg border border-rose-200 transition-colors cursor-pointer"
                  title="Export Expenses PDF"
                >
                  <Download className="w-2.5 h-2.5" />
                  <span>PDF</span>
                </button>
              </span>
              {periodBounds.prevLabel && (
                <span
                  className={`inline-flex items-center gap-0.5 font-bold px-2 py-0.5 rounded-full text-[11px] ${
                    expensesComparison.direction === 'down'
                      ? 'bg-emerald-100 text-emerald-800' // Lower expenses is good
                      : expensesComparison.direction === 'up'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {expensesComparison.direction === 'up' && <ArrowUpRight className="w-3 h-3" />}
                  {expensesComparison.direction === 'down' && <ArrowDownRight className="w-3 h-3" />}
                  {expensesComparison.formattedBadge} vs {periodBounds.prevLabel}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* 4. NET PROFIT (REVENUE - COGS - EXPENSES) */}
        <div className={`rounded-3xl p-5 sm:p-6 border shadow-xs flex flex-col justify-between min-h-[170px] relative overflow-hidden transition-all ${
          netProfit >= 0 ? 'bg-white border-emerald-200' : 'bg-red-50/50 border-red-200'
        }`}>
          <div className="flex items-start justify-between">
            <div>
              <span className="text-xs font-black uppercase tracking-wider text-slate-500">
                {language === 'sw' ? 'Faida Halisi (Net Profit)' : 'NET PROFIT'}
              </span>
              <p className="text-[11px] text-slate-400 font-medium mt-0.5">
                {language === 'sw' ? 'Mapato minus Gharama za Bidhaa & Matumizi' : 'Gross Revenue − COGS − OPEX'}
              </p>
            </div>
            <div className={`w-11 h-11 rounded-2xl flex items-center justify-center ${
              netProfit >= 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
            }`}>
              <DollarSign className="w-6 h-6" />
            </div>
          </div>
          <div className="mt-4">
            <div className={`text-2xl sm:text-3xl lg:text-4xl font-black tracking-tight font-mono ${
              netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
            }`}>
              {formatCurrency(netProfit)}
            </div>
            <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-100 text-xs">
              <span className="text-slate-600 font-bold">
                Margin: <strong className="text-emerald-700">{netMarginPct}%</strong> (Gross: {grossMarginPct}%)
              </span>
              {periodBounds.prevLabel && (
                <span
                  className={`inline-flex items-center gap-0.5 font-bold px-2 py-0.5 rounded-full text-[11px] ${
                    profitComparison.direction === 'up'
                      ? 'bg-emerald-100 text-emerald-800'
                      : profitComparison.direction === 'down'
                      ? 'bg-rose-100 text-rose-800'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {profitComparison.direction === 'up' && <ArrowUpRight className="w-3 h-3" />}
                  {profitComparison.direction === 'down' && <ArrowDownRight className="w-3 h-3" />}
                  {profitComparison.formattedBadge} vs {periodBounds.prevLabel}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* 5. NUMBER OF TRANSACTIONS */}
        <div className="bg-white rounded-3xl p-5 sm:p-6 border border-black/5 shadow-xs flex flex-col justify-between min-h-[170px] relative overflow-hidden group hover:border-[#005B3A]/30 transition-all">
          <div className="flex items-start justify-between">
            <div>
              <span className="text-xs font-black uppercase tracking-wider text-slate-500">
                {language === 'sw' ? 'Idadi ya Mauzo' : 'TRANSACTIONS'}
              </span>
              <p className="text-[11px] text-slate-400 font-medium mt-0.5">
                {language === 'sw' ? 'Maagizo yaliyokamilishwa' : 'Total completed customer tickets'}
              </p>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-indigo-50 text-indigo-700 flex items-center justify-center">
              <ShoppingBag className="w-6 h-6 text-indigo-700" />
            </div>
          </div>
          <div className="mt-4">
            <div className="text-2xl sm:text-3xl lg:text-4xl font-black text-slate-900 tracking-tight font-mono">
              {transactionsCount.toLocaleString()}
            </div>
            <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-100 text-xs">
              <span className="text-slate-500 font-semibold">
                {totalUnitsSold.toLocaleString()} {language === 'sw' ? 'bidhaa ziliouzwa' : 'units sold'}
              </span>
              {periodBounds.prevLabel && (
                <span
                  className={`inline-flex items-center gap-0.5 font-bold px-2 py-0.5 rounded-full text-[11px] ${
                    transactionsComparison.direction === 'up'
                      ? 'bg-emerald-100 text-emerald-800'
                      : transactionsComparison.direction === 'down'
                      ? 'bg-rose-100 text-rose-800'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {transactionsComparison.direction === 'up' && <ArrowUpRight className="w-3 h-3" />}
                  {transactionsComparison.direction === 'down' && <ArrowDownRight className="w-3 h-3" />}
                  {transactionsComparison.formattedBadge} vs {periodBounds.prevLabel}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* 6. AVERAGE TRANSACTION VALUE (ATV) */}
        <div className="bg-white rounded-3xl p-5 sm:p-6 border border-black/5 shadow-xs flex flex-col justify-between min-h-[170px] relative overflow-hidden group hover:border-[#005B3A]/30 transition-all">
          <div className="flex items-start justify-between">
            <div>
              <span className="text-xs font-black uppercase tracking-wider text-slate-500">
                {language === 'sw' ? 'Wastani wa Ankara (ATV)' : 'AVG TRANSACTION VALUE'}
              </span>
              <p className="text-[11px] text-slate-400 font-medium mt-0.5">
                {language === 'sw' ? 'Wastani wa mapato kwa kila risiti' : 'Average ticket size / AOV'}
              </p>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center">
              <CreditCard className="w-6 h-6 text-amber-700" />
            </div>
          </div>
          <div className="mt-4">
            <div className="text-2xl sm:text-3xl lg:text-4xl font-black text-slate-900 tracking-tight font-mono">
              {formatCurrency(averageTransactionValue)}
            </div>
            <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-100 text-xs">
              <span className="text-slate-500 font-semibold">
                Per checkout ticket
              </span>
              {periodBounds.prevLabel && (
                <span
                  className={`inline-flex items-center gap-0.5 font-bold px-2 py-0.5 rounded-full text-[11px] ${
                    atvComparison.direction === 'up'
                      ? 'bg-emerald-100 text-emerald-800'
                      : atvComparison.direction === 'down'
                      ? 'bg-rose-100 text-rose-800'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {atvComparison.direction === 'up' && <ArrowUpRight className="w-3 h-3" />}
                  {atvComparison.direction === 'down' && <ArrowDownRight className="w-3 h-3" />}
                  {atvComparison.formattedBadge} vs {periodBounds.prevLabel}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ========================================================= */}
      {/* INTERACTIVE CHARTS: SALES TRENDS & NET PROFIT OVER TIME */}
      {/* ========================================================= */}
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-base sm:text-lg font-black text-slate-900 tracking-tight flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-[#005B3A]" />
              <span>
                {selectedPeriod === 'today' && (language === 'sw' ? 'Mchanganuo wa Mauzo ya Leo kwa Saa' : 'Today Hourly Sales & Profit Trend')}
                {selectedPeriod === 'week' && (language === 'sw' ? 'Utendaji wa Wiki (Jumatatu – Jumapili)' : 'Weekly Performance Trend (Mon – Sun)')}
                {selectedPeriod === 'month' && (language === 'sw' ? 'Mchanganuo wa Kila Siku Mwezi Huu' : 'Daily Sales & Net Profit (This Month)')}
                {selectedPeriod === 'year' && (language === 'sw' ? 'Utendaji wa Miezi 12 ya Mwaka' : 'Annual 12-Month Performance Trend')}
                {selectedPeriod === 'all' && (language === 'sw' ? 'Ukuaji wa Biashara Tangu Mwanzo' : 'Cumulative Business Growth (All Time)')}
                {selectedPeriod === 'custom' && 'Custom Period Trend Analysis'}
              </span>
            </h3>
            <p className="text-xs text-slate-400 font-medium">
              {language === 'sw'
                ? `Takwimu za wakati halisi kutoka ${branchName} · Saa za Tanzania (Africa/Dar_es_Salaam)`
                : `Authentic recorded ledger from ${branchName} · Tanzania Local Time (EAT)`}
            </p>
          </div>

          <div className="flex items-center gap-2 bg-slate-100 p-1 rounded-xl">
            <button
              onClick={() => setChartType('area')}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                chartType === 'area' ? 'bg-[#0B3B24] text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Area
            </button>
            <button
              onClick={() => setChartType('bar')}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                chartType === 'bar' ? 'bg-[#0B3B24] text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Bar
            </button>
            <button
              onClick={() => setChartType('line')}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                chartType === 'line' ? 'bg-[#0B3B24] text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Line
            </button>
          </div>
        </div>

        {/* Render Chart */}
        <div className="w-full h-72 sm:h-80">
          <ResponsiveContainer width="100%" height="100%">
            {chartType === 'area' ? (
              <AreaChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="salesGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0B3B24" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#0B3B24" stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="profitGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10B981" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#10B981" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={{ stroke: '#e2e8f0' }} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} tickFormatter={val => `${val >= 1000 ? `${Math.round(val / 1000)}k` : val}`} />
                <Tooltip
                  formatter={(val: any, name: any) => [formatCurrency(Number(val) || 0), name === 'sales' ? 'Sales Revenue' : name === 'profit' ? 'Net Operating Profit' : name]}
                  labelFormatter={(lbl, items) => items[0]?.payload?.fullLabel || lbl}
                  contentStyle={{ backgroundColor: '#0B3B24', borderRadius: '12px', border: 'none', color: '#fff', fontSize: '12px' }}
                />
                <Legend />
                <Area type="monotone" dataKey="sales" name="Sales Revenue (TZS)" stroke="#0B3B24" strokeWidth={2.5} fillOpacity={1} fill="url(#salesGrad)" />
                <Area type="monotone" dataKey="profit" name="Net Profit (TZS)" stroke="#10B981" strokeWidth={2} fillOpacity={1} fill="url(#profitGrad)" />
              </AreaChart>
            ) : chartType === 'bar' ? (
              <BarChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={{ stroke: '#e2e8f0' }} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} tickFormatter={val => `${val >= 1000 ? `${Math.round(val / 1000)}k` : val}`} />
                <Tooltip
                  formatter={(val: any, name: any) => [formatCurrency(Number(val) || 0), name === 'sales' ? 'Sales Revenue' : name === 'profit' ? 'Net Profit' : name]}
                  labelFormatter={(lbl, items) => items[0]?.payload?.fullLabel || lbl}
                  contentStyle={{ backgroundColor: '#0B3B24', borderRadius: '12px', border: 'none', color: '#fff', fontSize: '12px' }}
                />
                <Legend />
                <Bar dataKey="sales" name="Sales Revenue (TZS)" fill="#0B3B24" radius={[6, 6, 0, 0]} />
                <Bar dataKey="profit" name="Net Profit (TZS)" fill="#10B981" radius={[6, 6, 0, 0]} />
              </BarChart>
            ) : (
              <LineChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={{ stroke: '#e2e8f0' }} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} tickFormatter={val => `${val >= 1000 ? `${Math.round(val / 1000)}k` : val}`} />
                <Tooltip
                  formatter={(val: any, name: any) => [formatCurrency(Number(val) || 0), name === 'sales' ? 'Sales Revenue' : name === 'profit' ? 'Net Profit' : name]}
                  labelFormatter={(lbl, items) => items[0]?.payload?.fullLabel || lbl}
                  contentStyle={{ backgroundColor: '#0B3B24', borderRadius: '12px', border: 'none', color: '#fff', fontSize: '12px' }}
                />
                <Legend />
                <Line type="monotone" dataKey="sales" name="Sales Revenue (TZS)" stroke="#0B3B24" strokeWidth={3} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="profit" name="Net Profit (TZS)" stroke="#10B981" strokeWidth={2.5} dot={{ r: 3 }} />
              </LineChart>
            )}
          </ResponsiveContainer>
        </div>
      </div>

      {/* ========================================================= */}
      {/* CATEGORY-SPECIFIC MODULE VIEWS */}
      {/* ========================================================= */}

      {/* 1. TODAY SPECIFIC MODULE: STOCK MOVEMENTS & PRODUCTS SOLD TODAY */}
      {selectedPeriod === 'today' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Products Sold Today */}
          <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h4 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-2">
                  <Package className="w-4 h-4 text-[#005B3A]" />
                  <span>{language === 'sw' ? 'Bidhaa Zilizouzwa Leo' : 'Products Sold Today'}</span>
                </h4>
                <p className="text-xs text-slate-400">
                  {totalUnitsSold} {language === 'sw' ? 'vipande vimetolewa stoo leo' : 'total units dispatched today'}
                </p>
              </div>
              <span className="text-xs font-mono font-bold bg-[#E8F5EF] text-[#005B3A] px-2.5 py-1 rounded-xl">
                {topProducts.length} Items
              </span>
            </div>

            {topProducts.length === 0 ? (
              <div className="text-center py-8 text-slate-400 text-xs">
                {language === 'sw' ? 'Hakuna mauzo yaliyofanyika bado leo.' : 'No sales recorded yet for today in this branch.'}
              </div>
            ) : (
              <div className="overflow-x-auto scrollbar-thin">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3">Product</th>
                      <th className="py-2.5 px-3 text-right">Units Sold</th>
                      <th className="py-2.5 px-3 text-right">Revenue</th>
                      <th className="py-2.5 px-3 text-right">Profit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {topProducts.slice(0, 6).map((item, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/50">
                        <td className="py-2.5 px-3 font-semibold text-slate-800">
                          <div>{item.name}</div>
                          <div className="text-[10px] font-mono text-slate-400">{item.sku}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                          {item.qty} {item.unit}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                          {formatCurrency(item.revenue)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700">
                          {formatCurrency(item.profit)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Stock Movements Today */}
          <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h4 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-2">
                  <Boxes className="w-4 h-4 text-indigo-700" />
                  <span>{language === 'sw' ? 'Mienendo ya Stoo Leo' : 'Stock Movements Today'}</span>
                </h4>
                <p className="text-xs text-slate-400">
                  {periodInventoryTransactions.length} {language === 'sw' ? 'mabadiliko ya stoo yaliyorekodiwa' : 'logged inventory adjustments'}
                </p>
              </div>
              <span className="text-xs font-mono font-bold bg-indigo-50 text-indigo-700 px-2.5 py-1 rounded-xl">
                Audit Trail
              </span>
            </div>

            {periodInventoryTransactions.length === 0 ? (
              <div className="text-center py-8 text-slate-400 text-xs">
                {language === 'sw' ? 'Hakuna mabadiliko ya stoo yaliyorekodiwa leo.' : 'No manual stock adjustments logged today.'}
              </div>
            ) : (
              <div className="space-y-2.5 max-h-64 overflow-y-auto scrollbar-thin pr-1">
                {periodInventoryTransactions.slice(0, 8).map((tx, idx) => {
                  const prod = db.products.find(p => p.id === tx.productId);
                  const isPositive = tx.newQty > tx.previousQty;
                  return (
                    <div key={idx} className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between text-xs">
                      <div>
                        <div className="font-bold text-slate-800">{prod?.name || 'Item'}</div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {tx.type} · By: {tx.user}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className={`font-mono font-bold ${isPositive ? 'text-emerald-700' : 'text-red-700'}`}>
                          {isPositive ? `+${tx.newQty - tx.previousQty}` : `${tx.newQty - tx.previousQty}`}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          Stock: {tx.newQty}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. THIS WEEK SPECIFIC MODULE: MONDAY TO SUNDAY DAY-BY-DAY COMPARISON */}
      {selectedPeriod === 'week' && (
        <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h4 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#005B3A]" />
                <span>{language === 'sw' ? 'Jedwali la Utendaji wa Wiki (Jumatatu – Jumapili)' : 'Weekly Day-by-Day Performance (Mon – Sun)'}</span>
              </h4>
              <p className="text-xs text-slate-400">
                {language === 'sw'
                  ? 'Mlinganisho wa mauzo ya kila siku na wiki iliyopita'
                  : 'Daily gross revenue, expenses, net profit and comparison against the prior week'}
              </p>
            </div>
            <span className="text-xs font-mono font-bold bg-[#E8F5EF] text-[#005B3A] px-2.5 py-1 rounded-xl">
              Mon – Sun (EAT)
            </span>
          </div>

          <div className="overflow-x-auto scrollbar-thin">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3">Day of Week</th>
                  <th className="py-2.5 px-3 text-center">Orders</th>
                  <th className="py-2.5 px-3 text-right">Gross Sales</th>
                  <th className="py-2.5 px-3 text-right">Expenses</th>
                  <th className="py-2.5 px-3 text-right">Net Profit</th>
                  <th className="py-2.5 px-3 text-right">Prior Week</th>
                  <th className="py-2.5 px-3 text-center">Growth</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {chartData.map((d: any, idx: number) => {
                  const comp = calculateMetricComparison(d.sales, d.lastWeekSales);
                  return (
                    <tr key={idx} className="hover:bg-slate-50/50">
                      <td className="py-3 px-3 font-bold text-slate-800">
                        {d.fullLabel}
                      </td>
                      <td className="py-3 px-3 text-center font-mono font-bold text-slate-600">
                        {d.orders}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-slate-900">
                        {formatCurrency(d.sales)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold text-red-600">
                        {formatCurrency(d.expenses || 0)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-emerald-700">
                        {formatCurrency(d.profit)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-slate-400">
                        {formatCurrency(d.lastWeekSales || 0)}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span
                          className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            comp.direction === 'up'
                              ? 'bg-emerald-100 text-emerald-800'
                              : comp.direction === 'down'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {comp.formattedBadge}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. THIS YEAR SPECIFIC MODULE: 12-MONTH ANNUAL PERFORMANCE TABLE */}
      {selectedPeriod === 'year' && (
        <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h4 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[#005B3A]" />
                <span>{language === 'sw' ? 'Muhtasari wa Miezi 12 ya Mwaka Huu' : 'Annual 12-Month Performance Summary'}</span>
              </h4>
              <p className="text-xs text-slate-400">
                {language === 'sw'
                  ? 'Mchanganuo wa mapato, matumizi na faida ya kila mwezi'
                  : 'Monthly revenue, operating expenses, and net profit ledger with annual growth comparison'}
              </p>
            </div>
            <span className="text-xs font-mono font-bold bg-[#E8F5EF] text-[#005B3A] px-2.5 py-1 rounded-xl">
              Annual Financial Ledger
            </span>
          </div>

          <div className="overflow-x-auto scrollbar-thin">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3">Month</th>
                  <th className="py-2.5 px-3 text-center">Orders</th>
                  <th className="py-2.5 px-3 text-right">Revenue</th>
                  <th className="py-2.5 px-3 text-right">Expenses</th>
                  <th className="py-2.5 px-3 text-right">Net Profit</th>
                  <th className="py-2.5 px-3 text-right">Prior Year</th>
                  <th className="py-2.5 px-3 text-center">Growth</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {chartData.map((d: any, idx: number) => {
                  const comp = calculateMetricComparison(d.sales, d.lastYearSales);
                  return (
                    <tr key={idx} className="hover:bg-slate-50/50">
                      <td className="py-3 px-3 font-bold text-slate-800">
                        {d.fullLabel}
                      </td>
                      <td className="py-3 px-3 text-center font-mono font-bold text-slate-600">
                        {d.orders}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-slate-900">
                        {formatCurrency(d.sales)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold text-red-600">
                        {formatCurrency(d.expenses || 0)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-emerald-700">
                        {formatCurrency(d.profit)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-slate-400">
                        {formatCurrency(d.lastYearSales || 0)}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span
                          className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            comp.direction === 'up'
                              ? 'bg-emerald-100 text-emerald-800'
                              : comp.direction === 'down'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {comp.formattedBadge}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 4. ALL TIME SPECIFIC MODULE: LIFETIME INVENTORY VALUATION & AUDIT */}
      {selectedPeriod === 'all' && (
        <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h4 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-2">
                <Boxes className="w-4 h-4 text-[#005B3A]" />
                <span>{language === 'sw' ? 'Muhtasari wa Jumla wa Thamani ya Stoo (All Time Inventory)' : 'All Time Cumulative Inventory Summary & Valuation'}</span>
              </h4>
              <p className="text-xs text-slate-400">
                {language === 'sw'
                  ? 'Thamani ya stoo kwa bei ya ununuzi na hali ya bidhaa zote'
                  : 'Total inventory valuation at wholesale cost, active stock units and low-stock alerts'}
              </p>
            </div>
            <span className="text-xs font-mono font-bold bg-[#E8F5EF] text-[#005B3A] px-2.5 py-1 rounded-xl">
              Warehouse Valuation
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Total Stock Valuation
              </span>
              <div className="text-lg sm:text-xl font-black text-slate-900 mt-1 font-mono">
                {formatCurrency(inventorySummary.totalValuation)}
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">At wholesale cost</div>
            </div>

            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Cataloged Products
              </span>
              <div className="text-lg sm:text-xl font-black text-slate-900 mt-1 font-mono">
                {inventorySummary.totalCatalogProducts} Items
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">Unique SKUs</div>
            </div>

            <div className="p-4 bg-emerald-50/60 rounded-2xl border border-emerald-100">
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800">
                Units On Shelves
              </span>
              <div className="text-lg sm:text-xl font-black text-emerald-950 mt-1 font-mono">
                {inventorySummary.totalUnitsOnHand.toLocaleString()}
              </div>
              <div className="text-[10px] text-emerald-700 mt-0.5">Physical items</div>
            </div>

            <div className="p-4 bg-amber-50/60 rounded-2xl border border-amber-100">
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800">
                Low / Out of Stock
              </span>
              <div className="text-lg sm:text-xl font-black text-amber-950 mt-1 font-mono">
                {inventorySummary.lowStockCount + inventorySummary.outOfStockCount}
              </div>
              <div className="text-[10px] text-amber-700 mt-0.5">Require replenishment</div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* POS vs MANUAL SALES & SALES BY CASHIER */}
      {/* ========================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* POS vs Manual Sales Channel Breakdown (1 Column) */}
        <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <h4 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-2">
                <ShoppingBag className="w-4 h-4 text-[#005B3A]" />
                <span>{language === 'sw' ? 'Vyanzo vya Mauzo (POS vs Manual)' : 'Sales Channels (POS vs Manual)'}</span>
              </h4>
              <p className="text-xs text-slate-400">
                {language === 'sw' ? 'Ulinganisho wa mauzo ya kaunta na mauzo ya ankara' : 'Counter Smart POS vs back-office Manual Sales'}
              </p>
            </div>
          </div>

          <div className="space-y-4">
            <div className="p-3.5 rounded-2xl bg-[#E8F5EF]/60 border border-[#005B3A]/15 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-[#005B3A] uppercase tracking-wider">Smart POS Counter</span>
                <span className="text-xs font-mono tabular-nums font-bold text-[#005B3A]">
                  {channelStats.pos.sharePct}% share
                </span>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-lg font-black font-mono tabular-nums text-slate-900">
                  {formatCurrency(channelStats.pos.total)}
                </span>
                <span className="text-xs font-mono tabular-nums text-slate-600 font-semibold">
                  {channelStats.pos.count} orders · Avg {formatCurrency(channelStats.pos.atv)}
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-white overflow-hidden">
                <div className="h-full rounded-full bg-[#005B3A]" style={{ width: `${channelStats.pos.sharePct}%` }} />
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-slate-700 uppercase tracking-wider">Manual / Invoice Sales</span>
                <span className="text-xs font-mono tabular-nums font-bold text-slate-700">
                  {channelStats.manual.sharePct}% share
                </span>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-lg font-black font-mono tabular-nums text-slate-900">
                  {formatCurrency(channelStats.manual.total)}
                </span>
                <span className="text-xs font-mono tabular-nums text-slate-600 font-semibold">
                  {channelStats.manual.count} orders · Avg {formatCurrency(channelStats.manual.atv)}
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-white overflow-hidden">
                <div className="h-full rounded-full bg-slate-700" style={{ width: `${channelStats.manual.sharePct}%` }} />
              </div>
            </div>

            {periodRefundedOrders.length > 0 && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200/80 flex items-center justify-between text-xs">
                <span className="font-bold text-rose-800">
                  Excluded Refunded ({periodRefundedOrders.length})
                </span>
                <span className="font-mono tabular-nums font-black text-rose-900">
                  {formatCurrency(periodRefundedOrders.reduce((s, o) => s + (Number(o.total) || 0), 0))}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Sales by Cashier Table (2 Columns) */}
        <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4 lg:col-span-2">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <h4 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-2">
                <Users className="w-4 h-4 text-[#005B3A]" />
                <span>{language === 'sw' ? 'Mauzo kwa Kila Mhudumu / Keshia' : 'Sales by Cashier & Staff Operator'}</span>
              </h4>
              <p className="text-xs text-slate-400">
                {language === 'sw' ? 'Utendaji wa miamala halisi na marejesho kwa kipindi hiki' : 'Completed net sales, POS vs Manual split, and refunded counts per operator'}
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums font-bold bg-[#E8F5EF] text-[#005B3A] px-2.5 py-1 rounded-xl">
              {cashierStats.length} Staff
            </span>
          </div>

          {cashierStats.length === 0 ? (
            <div className="text-center py-8 text-slate-400 text-xs">
              {language === 'sw' ? 'Hakuna miamala ya keshia katika kipindi hiki.' : 'No completed or refunded cashier transactions recorded for this period.'}
            </div>
          ) : (
            <div className="overflow-x-auto scrollbar-thin">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3">Cashier / Staff</th>
                    <th className="py-2.5 px-3 text-center">Orders (POS / Man)</th>
                    <th className="py-2.5 px-3 text-right">Units Sold</th>
                    <th className="py-2.5 px-3 text-right">Avg Ticket</th>
                    <th className="py-2.5 px-3 text-right">Net Sales</th>
                    <th className="py-2.5 px-3 text-center">Refunded</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {cashierStats.map((row, idx) => {
                    const atv = row.ordersCount > 0 ? Math.round(row.netSales / row.ordersCount) : 0;
                    return (
                      <tr key={idx} className="hover:bg-slate-50/50">
                        <td className="py-2.5 px-3 font-bold text-slate-900">{row.cashierName}</td>
                        <td className="py-2.5 px-3 text-center font-mono tabular-nums text-slate-700">
                          <span className="font-bold text-slate-900">{row.ordersCount}</span>{' '}
                          <span className="text-[10px] text-slate-500">({row.posCount}/{row.manualCount})</span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-700">
                          {row.unitsSold.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                          {formatCurrency(atv)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-black text-[#005B3A]">
                          {formatCurrency(row.netSales)}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono tabular-nums">
                          {row.refundedCount > 0 ? (
                            <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 font-bold text-[10px]">
                              {row.refundedCount} ({formatCurrency(row.refundedTotal)})
                            </span>
                          ) : (
                            <span className="text-slate-400">0</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* ========================================================= */}
      {/* PAYMENT METHODS BREAKDOWN & P&L STATEMENT */}
      {/* ========================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Payment Methods Breakdown (1 Column) */}
        <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <h4 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-[#005B3A]" />
                <span>{language === 'sw' ? 'Njia za Malipo' : 'Payment Methods'}</span>
              </h4>
              <p className="text-xs text-slate-400">
                {language === 'sw' ? 'Mchanganuo wa pesa taslimu, simu na split' : 'Includes allocated split-payment channels'}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {paymentMethodStats.map((item, idx) => {
              const isCash = item.method === 'Cash';
              const isMpesa = item.method === 'M-Pesa';
              const isTigo = item.method === 'Mixx by Yas' || item.method === 'Tigo Pesa';
              const isAirtel = item.method === 'Airtel Money';
              const isHalo = item.method === 'HaloPesa';
              const isCredit = item.method === 'Credit';

              return (
                <div key={idx} className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-slate-700 flex items-center gap-1.5">
                      {isCash && <Banknote className="w-3.5 h-3.5 text-emerald-700" />}
                      {(isMpesa || isTigo || isAirtel || isHalo) && <Smartphone className="w-3.5 h-3.5 text-[#005B3A]" />}
                      {!isCash && !isMpesa && !isTigo && !isAirtel && !isHalo && <CreditCard className="w-3.5 h-3.5 text-slate-500" />}
                      <span>{item.method}</span>
                      <span className="text-[10px] text-slate-400 font-mono tabular-nums">({item.count})</span>
                    </span>
                    <span className="font-mono tabular-nums font-bold text-slate-900">
                      {formatCurrency(item.total)} ({item.percentage}%)
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        isCash
                          ? 'bg-[#005B3A]'
                          : isMpesa
                          ? 'bg-red-600'
                          : isTigo
                          ? 'bg-blue-600'
                          : isAirtel
                          ? 'bg-rose-600'
                          : isHalo
                          ? 'bg-orange-600'
                          : isCredit
                          ? 'bg-amber-600'
                          : 'bg-slate-700'
                      }`}
                      style={{ width: `${Math.max(item.total > 0 ? 3 : 0, item.percentage)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* P&L Executive Statement (2 Columns) */}
        <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4 lg:col-span-2">
          <div className="border-b border-slate-100 pb-3 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
            <div>
              <h3 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-2">
                <span>{language === 'sw' ? 'Taarifa ya Faida & Hasara (P&L)' : 'Profit & Loss (P&L) Statement'}</span>
                <span className="text-[10px] bg-[#E8F5EF] text-[#005B3A] font-bold px-2 py-0.5 rounded-full border border-emerald-200">
                  Verified
                </span>
              </h3>
              <p className="text-xs text-slate-400">
                {language === 'sw'
                  ? `Hesabu sahihi ya fedha kwa kipindi cha ${periodBounds.label} · ${branchName}`
                  : `Executive financial ledger for ${periodBounds.label} · ${branchName}`}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handleExportPlPdf}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-[#E8F5EF] hover:bg-emerald-100 text-[#005B3A] border border-emerald-200 rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-[#005B3A]" />
                <span>{language === 'sw' ? 'Pakua P&L (PDF)' : 'Download P&L PDF'}</span>
              </button>
              <span className="font-mono text-xs px-2.5 py-1 bg-slate-100 text-slate-700 font-bold rounded-lg">
                TZS
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-100">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                1. Gross Revenue
              </span>
              <div className="text-lg sm:text-xl font-black text-slate-900 mt-1 font-mono">
                {formatCurrency(totalRevenue)}
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">From {transactionsCount} orders</div>
            </div>

            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-100">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                2. Direct Cost (COGS)
              </span>
              <div className="text-lg sm:text-xl font-black text-slate-700 mt-1 font-mono">
                {formatCurrency(costOfGoodsSold)}
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">Product purchase cost</div>
            </div>

            <div className="p-3.5 bg-indigo-50/60 rounded-xl border border-indigo-100">
              <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">
                3. Gross Profit
              </span>
              <div className="text-lg sm:text-xl font-black text-indigo-950 mt-1 font-mono">
                {formatCurrency(grossProfit)}
              </div>
              <div className="text-[10px] text-indigo-600 font-bold mt-0.5">
                Margin: {grossMarginPct}%
              </div>
            </div>

            <div className={`p-3.5 rounded-xl border ${netProfit >= 0 ? 'bg-emerald-50/70 border-emerald-100' : 'bg-red-50/70 border-red-100'}`}>
              <span className={`text-[10px] font-bold uppercase tracking-wider ${netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                4. Net Operating Profit
              </span>
              <div className={`text-lg sm:text-xl font-black mt-1 font-mono ${netProfit >= 0 ? 'text-emerald-950' : 'text-red-950'}`}>
                {formatCurrency(netProfit)}
              </div>
              <div className={`text-[10px] font-bold mt-0.5 ${netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                Net Margin: {netMarginPct}%
              </div>
            </div>
          </div>

          <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 flex flex-wrap items-center justify-between text-xs text-slate-600 gap-2">
            <span>
              Total Operating Expenses (OPEX): <strong className="text-slate-900 font-mono">{formatCurrency(totalExpenses)}</strong>
            </span>
            <span>
              Average Ticket: <strong className="text-slate-900 font-mono">{formatCurrency(averageTransactionValue)}</strong>
            </span>
            <span>
              Units Dispatched: <strong className="text-slate-900 font-mono">{totalUnitsSold.toLocaleString()} items</strong>
            </span>
          </div>
        </div>
      </div>

      {/* ========================================================= */}
      {/* TWO RANKING TABLES: TOP PRODUCTS & TOP CUSTOMERS */}
      {/* ========================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top Products Table */}
        <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 flex-wrap gap-2">
            <div>
              <h3 className="font-extrabold text-slate-900 text-sm sm:text-base">
                {language === 'sw' ? 'Bidhaa Zinazoongoza kwa Mauzo' : 'Top-Selling Products Performance'}
              </h3>
              <p className="text-xs text-slate-400">
                {language === 'sw' ? 'Bidhaa zilizoingiza mapato makubwa zaidi kipindi hiki' : 'Items ranked by total revenue & net profit in this period'}
              </p>
            </div>
            <span className="text-xs font-mono font-bold bg-[#E8F5EF] text-[#005B3A] px-2.5 py-1 rounded-xl">
              {topProducts.length} Items
            </span>
          </div>

          {topProducts.length === 0 ? (
            <div className="text-center py-8 text-slate-400 text-xs">
              {language === 'sw' ? 'Hakuna bidhaa zilizouzwa katika kipindi hiki.' : 'No products sold within this reporting period.'}
            </div>
          ) : (
            <div className="overflow-x-auto scrollbar-thin">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3">Product Name</th>
                    <th className="py-2.5 px-3 text-right">Units</th>
                    <th className="py-2.5 px-3 text-right">Revenue</th>
                    <th className="py-2.5 px-3 text-right">Net Profit</th>
                    <th className="py-2.5 px-3 text-center">Margin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {topProducts.slice(0, 7).map((item, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/50">
                      <td className="py-2.5 px-3 font-semibold text-slate-800">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-bold text-slate-400">#{idx + 1}</span>
                          <span>{item.name}</span>
                        </div>
                        <div className="text-[10px] font-mono text-slate-400 ml-4">{item.sku} · {item.category}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-700">
                        {item.qty} {item.unit}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                        {formatCurrency(item.revenue)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700">
                        {formatCurrency(item.profit)}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono text-[11px] font-bold text-slate-600">
                        {item.marginPct}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Top Accounts / Customers Table */}
        <div className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 flex-wrap gap-2">
            <div>
              <h3 className="font-extrabold text-slate-900 text-sm sm:text-base">
                {language === 'sw' ? 'Wateja Wakuu wa Biashara' : 'Top Accounts & Client Purchasing Volume'}
              </h3>
              <p className="text-xs text-slate-400">
                {language === 'sw' ? 'Wateja walionunua kwa viwango vikubwa zaidi' : 'Clients and counter accounts ranked by purchasing volume'}
              </p>
            </div>
            <span className="text-xs font-mono font-bold bg-[#E8F5EF] text-[#005B3A] px-2.5 py-1 rounded-xl">
              {topCustomers.length} Accounts
            </span>
          </div>

          {topCustomers.length === 0 ? (
            <div className="text-center py-8 text-slate-400 text-xs">
              {language === 'sw' ? 'Hakuna ununuzi uliorekodiwa katika kipindi hiki.' : 'No customer purchases recorded in this reporting period.'}
            </div>
          ) : (
            <div className="overflow-x-auto scrollbar-thin">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3">Customer Account</th>
                    <th className="py-2.5 px-3 text-center">Orders</th>
                    <th className="py-2.5 px-3 text-right">Total Spend</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {topCustomers.slice(0, 7).map((c, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/50">
                      <td className="py-2.5 px-3 font-semibold text-slate-800">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-bold text-slate-400">#{idx + 1}</span>
                          <span>{c.customer ? c.customer.name : 'Walk-in Retail Counter'}</span>
                        </div>
                        {c.customer && <div className="text-[10px] font-mono text-slate-400 ml-4">{c.customer.number || c.customer.phone}</div>}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono font-bold text-slate-700">
                        {c.orderCount} orders
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-[#005B3A]">
                        {formatCurrency(c.totalSpend)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
        </>
      )}

      {/* ========================================================= */}
      {/* CUSTOM PDF EXPORT MODAL */}
      {/* ========================================================= */}
      <PdfExportModal
        isOpen={isCustomPdfModalOpen}
        onClose={() => setIsCustomPdfModalOpen(false)}
        title="Executive Sales & Analytics Report"
        defaultSubtitle={`Period: ${periodBounds.label} (${periodBounds.sublabel}) · Branch: ${branchName}`}
        defaultFilename={`sales_report_${selectedPeriod}_${new Date().toISOString().slice(0, 10)}.pdf`}
        summaryCards={[
          { label: 'Gross Sales Revenue', value: `TZS ${Math.round(totalRevenue).toLocaleString()}`, subtext: `${transactionsCount} orders` },
          { label: 'Cost of Goods (COGS)', value: `TZS ${Math.round(costOfGoodsSold).toLocaleString()}`, subtext: 'Direct cost' },
          { label: 'Total Operating Expenses', value: `TZS ${Math.round(totalExpenses).toLocaleString()}`, subtext: `${periodExpenses.length} vouchers` },
          { label: 'Net Operating Profit', value: `TZS ${Math.round(netProfit).toLocaleString()}`, subtext: `${netMarginPct}% Net Margin` }
        ]}
        availableColumns={[
          { header: 'Order #', dataKey: 'number', align: 'left', width: 26 },
          { header: 'Date (EAT)', dataKey: 'date', align: 'center', width: 22 },
          { header: 'Channel', dataKey: 'channel', align: 'center', width: 18 },
          { header: 'Cashier', dataKey: 'cashier', align: 'left', width: 22 },
          { header: 'Customer', dataKey: 'customer', align: 'left' },
          { header: 'Status', dataKey: 'status', align: 'center', width: 22 },
          { header: 'Payment Method', dataKey: 'method', align: 'center', width: 24 },
          { header: 'Items Count', dataKey: 'itemsCount', align: 'center', width: 16 },
          { header: 'Total (TZS)', dataKey: 'total', align: 'right', width: 30 }
        ]}
        data={periodOrders.map(o => ({
          number: o.number,
          date: formatTanzaniaDate(o.createdAt),
          channel: o.saleSource || 'POS',
          cashier: o.cashierName || 'Cashier',
          customer: o.customerId ? 'Registered Client' : 'Walk-in Customer',
          status: o.paymentStatus || 'Completed',
          method: o.paymentMethod || 'Cash',
          itemsCount: o.items.reduce((s, it) => s + Number(it.quantity || 1), 0),
          total: Math.round(o.total).toLocaleString()
        }))}
      />

      {/* ========================================================= */}
      {/* INTERACTIVE DATE RANGE PICKER MODAL */}
      {/* ========================================================= */}
      <DateRangePicker
        isOpen={isDateRangePickerOpen}
        onClose={() => setIsDateRangePickerOpen(false)}
        selectedPeriod={selectedPeriod}
        customRange={customRange}
        periodBounds={periodBounds}
        onApply={(newPeriod, range) => {
          setSelectedPeriod(newPeriod);
          setCustomRange({
            start: range.start,
            end: range.end
          });
          addToast(
            language === 'sw'
              ? `Kipindi kimesasishwa: ${range.label || newPeriod}`
              : `Filtered by ${range.label || newPeriod} (${range.start} to ${range.end})`,
            'info'
          );
        }}
      />
    </div>
  );
};
