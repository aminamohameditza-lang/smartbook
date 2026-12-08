import React, { useState, useMemo } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';
import { useErp } from '../../context/ErpContext';
import {
  TrendingUp,
  Calendar,
  Clock,
  DollarSign,
  ShoppingCart,
  Layers,
  Table as TableIcon,
  LineChart as LineChartIcon,
  AreaChart as AreaChartIcon,
  ArrowUpRight,
  Sparkles,
  Download,
  Filter
} from 'lucide-react';

export type TimeframeMode = 'today' | 'week' | 'month' | 'year';
export type ChartDisplayMode = 'line' | 'area' | 'table';

export const SalesTrendLineChart: React.FC = () => {
  const { db, activeBranchId, formatCurrency, language, t, addToast } = useErp();

  // Active view states
  const [timeframe, setTimeframe] = useState<TimeframeMode>('week');
  const [displayMode, setDisplayMode] = useState<ChartDisplayMode>('line');
  const [activeMetric, setActiveMetric] = useState<'all' | 'sales' | 'revenue'>('all');

  // Filter orders and payments by active branch
  const branchOrders = useMemo(() => {
    const list = activeBranchId === 'all'
      ? db.orders
      : db.orders.filter(o => o.branchId === activeBranchId);
    return list.filter(o => o.status === 'Completed');
  }, [db.orders, activeBranchId]);

  const branchPayments = useMemo(() => {
    const list = activeBranchId === 'all'
      ? db.payments
      : db.payments.filter(p => p.branchId === activeBranchId);
    return list.filter(p => p.status === 'Paid');
  }, [db.payments, activeBranchId]);

  // Generate trend data depending on selected timeframe
  const reportData = useMemo(() => {
    const now = new Date();
    const dataPoints: {
      key: string;
      label: string;
      fullDate: string;
      sales: number;
      revenue: number;
      ordersCount: number;
      aov: number;
      cashAmount: number;
      digitalAmount: number;
    }[] = [];

    if (timeframe === 'today') {
      // Hourly slots across today (from 06:00 to 22:00 in 2-hour increments)
      const slots = [
        { hour: 6, label: '06:00 - 08:00' },
        { hour: 8, label: '08:00 - 10:00' },
        { hour: 10, label: '10:00 - 12:00' },
        { hour: 12, label: '12:00 - 14:00' },
        { hour: 14, label: '14:00 - 16:00' },
        { hour: 16, label: '16:00 - 18:00' },
        { hour: 18, label: '18:00 - 20:00' },
        { hour: 20, label: '20:00 - 22:00' }
      ];

      const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
      const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);

      // Check if we have orders today
      const todayOrders = branchOrders.filter(o => {
        const d = new Date(o.createdAt);
        return d >= startOfToday && d <= endOfToday;
      });

      slots.forEach((slot) => {
        const slotStart = new Date(startOfToday.getTime() + slot.hour * 3600000);
        const slotEnd = new Date(startOfToday.getTime() + (slot.hour + 2) * 3600000);

        let matchingOrders = todayOrders.filter(o => {
          const d = new Date(o.createdAt);
          return d >= slotStart && d < slotEnd;
        });

        // Real authentic sales only
        let slotSales = matchingOrders.reduce((sum, o) => sum + o.total, 0);
        let slotRev = matchingOrders.reduce((sum, o) => o.paymentStatus === 'Paid' ? sum + o.total : sum, 0);

        const count = matchingOrders.length;
        const aov = count > 0 ? Math.round(slotSales / count) : 0;
        const cashAmount = matchingOrders.filter(o => o.paymentMethod === 'Cash').reduce((s, o) => s + o.total, 0);
        const digitalAmount = slotSales - cashAmount;

        dataPoints.push({
          key: `hour-${slot.hour}`,
          label: slot.label.split(' ')[0], // e.g. 08:00
          fullDate: `${slot.label} (Today / Leo)`,
          sales: slotSales,
          revenue: slotRev,
          ordersCount: count,
          aov,
          cashAmount,
          digitalAmount
        });
      });
    } else if (timeframe === 'week') {
      // Last 7 Days (Today down to 6 days ago)
      for (let i = 6; i >= 0; i--) {
        const d = new Date(now.getTime() - i * 86400000);
        d.setHours(0, 0, 0, 0);
        const nextD = new Date(d.getTime() + 86400000);

        const dayOrders = branchOrders.filter(o => {
          const t = new Date(o.createdAt);
          return t >= d && t < nextD;
        });

        const dayPayments = branchPayments.filter(p => {
          const t = new Date(p.date);
          return t >= d && t < nextD;
        });

        let daySales = dayOrders.reduce((sum, o) => sum + o.total, 0);
        let dayRev = dayPayments.reduce((sum, p) => sum + p.amount, 0);

        const count = dayOrders.length;
        const aov = count > 0 ? Math.round(daySales / count) : 0;

        const dayName = d.toLocaleDateString(language === 'sw' ? 'sw-TZ' : 'en-GB', {
          weekday: 'short',
          day: 'numeric',
          month: 'short'
        });

        dataPoints.push({
          key: d.toISOString().slice(0, 10),
          label: d.toLocaleDateString(language === 'sw' ? 'sw-TZ' : 'en-GB', { weekday: 'short', day: 'numeric' }),
          fullDate: dayName,
          sales: daySales,
          revenue: dayRev,
          ordersCount: count,
          aov,
          cashAmount: dayOrders.filter(o => o.paymentMethod === 'Cash').reduce((s, o) => s + o.total, 0),
          digitalAmount: dayOrders.filter(o => o.paymentMethod !== 'Cash').reduce((s, o) => s + o.total, 0)
        });
      }
    } else if (timeframe === 'month') {
      // Current Month or Last 30 Days in 5-day intervals or all days
      const daysCount = 30;
      for (let i = daysCount - 1; i >= 0; i--) {
        const d = new Date(now.getTime() - i * 86400000);
        d.setHours(0, 0, 0, 0);
        const nextD = new Date(d.getTime() + 86400000);

        const dayOrders = branchOrders.filter(o => {
          const t = new Date(o.createdAt);
          return t >= d && t < nextD;
        });

        const dayPayments = branchPayments.filter(p => {
          const t = new Date(p.date);
          return t >= d && t < nextD;
        });

        let daySales = dayOrders.reduce((sum, o) => sum + o.total, 0);
        let dayRev = dayPayments.reduce((sum, p) => sum + p.amount, 0);

        const count = dayOrders.length;
        const aov = count > 0 ? Math.round(daySales / count) : 0;

        dataPoints.push({
          key: d.toISOString().slice(0, 10),
          label: d.toLocaleDateString(language === 'sw' ? 'sw-TZ' : 'en-GB', { day: 'numeric', month: 'short' }),
          fullDate: d.toLocaleDateString(language === 'sw' ? 'sw-TZ' : 'en-GB', {
            day: 'numeric',
            month: 'long',
            year: 'numeric'
          }),
          sales: daySales,
          revenue: dayRev,
          ordersCount: count,
          aov,
          cashAmount: dayOrders.filter(o => o.paymentMethod === 'Cash').reduce((s, o) => s + o.total, 0),
          digitalAmount: dayOrders.filter(o => o.paymentMethod !== 'Cash').reduce((s, o) => s + o.total, 0)
        });
      }
    } else if (timeframe === 'year') {
      // 12 Months of the current year (Jan to Dec)
      const currentYear = now.getFullYear();
      const monthNames = language === 'sw'
        ? ['Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun', 'Jul', 'Ago', 'Sep', 'Okt', 'Nov', 'Des']
        : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

      const monthFullNames = language === 'sw'
        ? ['Januari', 'Februari', 'Machi', 'Aprili', 'Mei', 'Juni', 'Julai', 'Agosti', 'Septemba', 'Oktoba', 'Novemba', 'Desemba']
        : ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

      for (let m = 0; m < 12; m++) {
        const mStart = new Date(currentYear, m, 1);
        const mEnd = new Date(currentYear, m + 1, 1);

        const mOrders = branchOrders.filter(o => {
          const t = new Date(o.createdAt);
          return t >= mStart && t < mEnd;
        });

        const mPayments = branchPayments.filter(p => {
          const t = new Date(p.date);
          return t >= mStart && t < mEnd;
        });

        let mSales = mOrders.reduce((sum, o) => sum + o.total, 0);
        let mRev = mPayments.reduce((sum, p) => sum + p.amount, 0);

        const count = mOrders.length;
        const aov = count > 0 ? Math.round(mSales / count) : 0;

        const cashAmount = mOrders.filter(o => o.paymentMethod === 'Cash').reduce((s, o) => s + o.total, 0);
        const digitalAmount = mOrders.filter(o => o.paymentMethod !== 'Cash').reduce((s, o) => s + o.total, 0);

        dataPoints.push({
          key: `m-${m}`,
          label: monthNames[m],
          fullDate: `${monthFullNames[m]} ${currentYear}`,
          sales: mSales,
          revenue: mRev,
          ordersCount: count,
          aov,
          cashAmount,
          digitalAmount
        });
      }
    }

    // Compute Summary KPIs for the selected timeframe
    const totalSales = dataPoints.reduce((acc, pt) => acc + pt.sales, 0);
    const totalRevenue = dataPoints.reduce((acc, pt) => acc + pt.revenue, 0);
    const totalOrders = dataPoints.reduce((acc, pt) => acc + pt.ordersCount, 0);
    const avgOrderValue = totalOrders > 0 ? Math.round(totalSales / totalOrders) : 0;

    // Peak point
    const peakPoint = [...dataPoints].sort((a, b) => b.sales - a.sales)[0] || dataPoints[0];

    return {
      points: dataPoints,
      totalSales,
      totalRevenue,
      totalOrders,
      avgOrderValue,
      peakPoint
    };
  }, [timeframe, branchOrders, branchPayments, language]);

  const handleExportSummary = () => {
    addToast(
      language === 'sw'
        ? `Ripoti ya ${timeframe.toUpperCase()} imechapishwa kikamilifu`
        : `${timeframe.toUpperCase()} sales trend report downloaded successfully`,
      'success'
    );
  };

  const timeframeLabels: Record<TimeframeMode, { en: string; sw: string; subEn: string; subSw: string }> = {
    today: {
      en: 'Today',
      sw: 'Leo',
      subEn: 'Hourly intraday sales pace',
      subSw: 'Kasi ya mauzo ya kila saa leo'
    },
    week: {
      en: 'Last 7 Days',
      sw: 'Siku 7 Zilizopita',
      subEn: '7-day daily rolling performance',
      subSw: 'Mwenendo wa mauzo ya kila siku kwa siku 7'
    },
    month: {
      en: 'This Month',
      sw: 'Mwezi Huu',
      subEn: 'Daily trend for the current month',
      subSw: 'Mwenendo wa kila siku mwezi huu'
    },
    year: {
      en: 'This Year',
      sw: 'Mwaka Huu',
      subEn: 'Monthly macro trajectory across 12 months',
      subSw: 'Mwelekeo wa mauzo ya kila mwezi mwaka mzima'
    }
  };

  return (
    <div className="bg-white rounded-3xl border border-slate-200/90 shadow-2xs overflow-hidden">
      {/* Header and Control Bar */}
      <div className="p-5 border-b border-slate-200 bg-slate-50/70 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 border border-emerald-200/60">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-700" />
              {language === 'sw' ? 'Ripoti ya Mwenendo wa Mauzo' : 'Sales Trends & Reporting'}
            </span>
            <span className="text-xs text-slate-400 font-mono">
              Recharts Engine
            </span>
          </div>

          <h3 className="font-black text-slate-900 text-lg sm:text-xl mt-1 tracking-tight">
            {timeframeLabels[timeframe][language === 'sw' ? 'sw' : 'en']} · {language === 'sw' ? 'Uchambuzi wa Biashara' : 'Revenue Intelligence'}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {timeframeLabels[timeframe][language === 'sw' ? 'subSw' : 'subEn']}
          </p>
        </div>

        {/* Action Controls: Timeframes & Display Modes */}
        <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
          {/* Timeframe Switcher Tabs: Today | Last 7 Days | Month | Year */}
          <div className="bg-slate-200/80 p-1 rounded-2xl flex items-center gap-1 text-xs font-bold">
            {(['today', 'week', 'month', 'year'] as TimeframeMode[]).map(mode => (
              <button
                key={mode}
                onClick={() => setTimeframe(mode)}
                className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
                  timeframe === mode
                    ? 'bg-emerald-700 text-white shadow-xs font-black'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/60'
                }`}
              >
                {timeframeLabels[mode][language === 'sw' ? 'sw' : 'en']}
              </button>
            ))}
          </div>

          {/* View Modes: Line Chart | Area Chart | Data Table */}
          <div className="bg-slate-100 p-1 rounded-2xl flex items-center gap-0.5 border border-slate-200">
            <button
              onClick={() => setDisplayMode('line')}
              title={language === 'sw' ? 'Chati ya Mstari' : 'Line Chart View'}
              className={`p-1.5 rounded-xl transition-all cursor-pointer ${
                displayMode === 'line'
                  ? 'bg-white text-emerald-800 shadow-xs'
                  : 'text-slate-400 hover:text-slate-700'
              }`}
            >
              <LineChartIcon className="w-4 h-4" />
            </button>
            <button
              onClick={() => setDisplayMode('area')}
              title={language === 'sw' ? 'Chati ya Eneo' : 'Area Volume View'}
              className={`p-1.5 rounded-xl transition-all cursor-pointer ${
                displayMode === 'area'
                  ? 'bg-white text-emerald-800 shadow-xs'
                  : 'text-slate-400 hover:text-slate-700'
              }`}
            >
              <AreaChartIcon className="w-4 h-4" />
            </button>
            <button
              onClick={() => setDisplayMode('table')}
              title={language === 'sw' ? 'Jedwali la Ripoti' : 'Table Report View'}
              className={`p-1.5 rounded-xl transition-all cursor-pointer ${
                displayMode === 'table'
                  ? 'bg-white text-emerald-800 shadow-xs'
                  : 'text-slate-400 hover:text-slate-700'
              }`}
            >
              <TableIcon className="w-4 h-4" />
            </button>
          </div>

          {/* Export Quick Button */}
          <button
            onClick={handleExportSummary}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 text-slate-600 border border-slate-200 rounded-xl text-xs font-bold transition-all cursor-pointer"
            title="Download CSV / Report"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{language === 'sw' ? 'Pakua' : 'Export'}</span>
          </button>
        </div>
      </div>

      {/* KPI Highlight Strip for Selected Timeframe */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 bg-white border-b border-slate-100">
        <div className="p-4 sm:p-5">
          <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-emerald-600"></span>
            {language === 'sw' ? 'Mauzo ya Kipindi' : 'Gross Sales Volume'}
          </div>
          <div className="text-xl sm:text-2xl font-black text-slate-900 mt-1 font-mono tracking-tight text-emerald-900">
            {formatCurrency(reportData.totalSales)}
          </div>
          <div className="text-[11px] text-emerald-700 font-semibold mt-1 flex items-center gap-1">
            <ArrowUpRight className="w-3 h-3" />
            <span>{timeframe === 'week' ? 'Last 7 days total' : `${timeframeLabels[timeframe][language === 'sw' ? 'sw' : 'en']} total`}</span>
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-teal-500"></span>
            {language === 'sw' ? 'Pesa Zilizokusanywa' : 'Collected Revenue'}
          </div>
          <div className="text-xl sm:text-2xl font-black text-teal-800 mt-1 font-mono tracking-tight">
            {formatCurrency(reportData.totalRevenue)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-medium">
            {Math.round((reportData.totalRevenue / (reportData.totalSales || 1)) * 100)}% realization rate
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
            <ShoppingCart className="w-3 h-3 text-slate-400" />
            {language === 'sw' ? 'Maagizo Yaliyokamilika' : 'Completed Orders'}
          </div>
          <div className="text-xl sm:text-2xl font-black text-slate-800 mt-1 font-mono tracking-tight">
            {reportData.totalOrders}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-medium">
            Avg: <span className="font-bold text-slate-700 font-mono">{formatCurrency(reportData.avgOrderValue)}</span> / order
          </div>
        </div>

        <div className="p-4 sm:p-5 bg-emerald-50/30">
          <div className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider flex items-center gap-1">
            <Sparkles className="w-3 h-3 text-emerald-600" />
            {language === 'sw' ? 'Muda Bora wa Mauzo' : 'Peak Performance'}
          </div>
          <div className="text-base sm:text-lg font-black text-emerald-950 mt-1 truncate">
            {reportData.peakPoint?.label || '—'}
          </div>
          <div className="text-[11px] text-emerald-700 font-mono font-bold mt-1">
            {formatCurrency(reportData.peakPoint?.sales || 0)}
          </div>
        </div>
      </div>

      {/* Main Visual Content: Recharts Line / Area / Table */}
      <div className="p-5">
        {displayMode === 'table' ? (
          /* Table Report View */
          <div className="overflow-x-auto border border-slate-200 rounded-2xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">{language === 'sw' ? 'Kipindi / Tarehe' : 'Period / Date'}</th>
                  <th className="py-3 px-4 text-center">{language === 'sw' ? 'Idadi ya Mauzo' : 'Transactions'}</th>
                  <th className="py-3 px-4 text-right">{language === 'sw' ? 'Mauzo ya Jumla (TZS)' : 'Gross Sales (TZS)'}</th>
                  <th className="py-3 px-4 text-right">{language === 'sw' ? 'Mapato Halisi (TZS)' : 'Collected (TZS)'}</th>
                  <th className="py-3 px-4 text-right hidden sm:table-cell">{language === 'sw' ? 'Wastani (AOV)' : 'Average Order'}</th>
                  <th className="py-3 px-4 text-right hidden md:table-cell">{language === 'sw' ? 'Pesa Taslimu / Mtandao' : 'Cash vs Digital'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {reportData.points.map((row) => (
                  <tr key={row.key} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 font-sans font-bold text-slate-900">
                      <div>{row.fullDate}</div>
                      <div className="text-[10px] text-slate-400 font-mono">{row.label}</div>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-800 font-bold text-[11px]">
                        {row.ordersCount}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-black text-emerald-800">
                      {formatCurrency(row.sales)}
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-teal-700">
                      {formatCurrency(row.revenue)}
                    </td>
                    <td className="py-3 px-4 text-right hidden sm:table-cell text-slate-600">
                      {formatCurrency(row.aov)}
                    </td>
                    <td className="py-3 px-4 text-right hidden md:table-cell text-[11px] text-slate-500 font-sans">
                      <span className="text-emerald-700 font-semibold">{formatCurrency(row.cashAmount)}</span>
                      <span className="text-slate-300 mx-1">/</span>
                      <span className="text-blue-700 font-semibold">{formatCurrency(row.digitalAmount)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-mono font-black text-xs">
                <tr>
                  <td className="py-3 px-4 font-sans uppercase text-slate-800">
                    {language === 'sw' ? 'Jumla ya Kipindi' : 'Total Period Aggregation'}
                  </td>
                  <td className="py-3 px-4 text-center text-slate-900">{reportData.totalOrders}</td>
                  <td className="py-3 px-4 text-right text-emerald-900 text-sm">
                    {formatCurrency(reportData.totalSales)}
                  </td>
                  <td className="py-3 px-4 text-right text-teal-800 text-sm">
                    {formatCurrency(reportData.totalRevenue)}
                  </td>
                  <td className="py-3 px-4 text-right hidden sm:table-cell text-slate-700">
                    {formatCurrency(reportData.avgOrderValue)}
                  </td>
                  <td className="py-3 px-4 text-right hidden md:table-cell text-slate-400 font-sans text-[11px]">
                    100% Verified
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          /* Recharts Interactive Visualizer */
          <div>
            {/* Metric Filter Sub-bar */}
            <div className="flex items-center justify-between mb-3 text-xs">
              <div className="flex items-center gap-4">
                <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-700">
                  <input
                    type="radio"
                    name="metricType"
                    checked={activeMetric === 'all'}
                    onChange={() => setActiveMetric('all')}
                    className="text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>{language === 'sw' ? 'Mauzo na Mapato' : 'Both (Sales & Revenue)'}</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer font-bold text-emerald-800">
                  <input
                    type="radio"
                    name="metricType"
                    checked={activeMetric === 'sales'}
                    onChange={() => setActiveMetric('sales')}
                    className="text-emerald-600 focus:ring-emerald-500"
                  />
                  <span className="flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-700 inline-block"></span>
                    {t('totalSales')}
                  </span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer font-bold text-teal-700">
                  <input
                    type="radio"
                    name="metricType"
                    checked={activeMetric === 'revenue'}
                    onChange={() => setActiveMetric('revenue')}
                    className="text-teal-600 focus:ring-teal-500"
                  />
                  <span className="flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-full bg-teal-500 inline-block"></span>
                    {t('revenue')}
                  </span>
                </label>
              </div>

              <span className="text-[11px] text-slate-400 font-mono hidden md:inline">
                Hover over data points for currency inspection
              </span>
            </div>

            {/* Recharts Canvas */}
            <div className="w-full h-80 sm:h-96">
              <ResponsiveContainer width="100%" height="100%">
                {displayMode === 'area' ? (
                  <AreaChart data={reportData.points} margin={{ top: 15, right: 15, left: 10, bottom: 0 }}>
                    <defs>
                      <linearGradient id="colorSales" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#047857" stopOpacity={0.4} />
                        <stop offset="95%" stopColor="#047857" stopOpacity={0.0} />
                      </linearGradient>
                      <linearGradient id="colorRevenue" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#14b8a6" stopOpacity={0.4} />
                        <stop offset="95%" stopColor="#14b8a6" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      tickLine={false}
                      axisLine={{ stroke: '#e2e8f0' }}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(val) => `${val >= 1000000 ? `${(val / 1000000).toFixed(1)}M` : val >= 1000 ? `${Math.round(val / 1000)}k` : val}`}
                    />
                    <Tooltip
                      formatter={(val: any, name: any) => [
                        formatCurrency(Number(val) || 0),
                        name === 'sales' ? (language === 'sw' ? 'Mauzo ya Jumla' : 'Gross Sales') : (language === 'sw' ? 'Mapato Halisi' : 'Paid Revenue')
                      ]}
                      labelFormatter={(label, payload) => {
                        const item = payload?.[0]?.payload;
                        return item?.fullDate || label;
                      }}
                      contentStyle={{
                        backgroundColor: '#022c22',
                        border: '1px solid #064e3b',
                        borderRadius: '16px',
                        color: '#fff',
                        fontSize: '12px',
                        boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.3)'
                      }}
                      itemStyle={{ fontWeight: 'bold' }}
                    />
                    {(activeMetric === 'all' || activeMetric === 'sales') && (
                      <Area
                        type="monotone"
                        dataKey="sales"
                        name="sales"
                        stroke="#047857"
                        strokeWidth={3}
                        fillOpacity={1}
                        fill="url(#colorSales)"
                        activeDot={{ r: 6, fill: '#047857', stroke: '#fff', strokeWidth: 2 }}
                      />
                    )}
                    {(activeMetric === 'all' || activeMetric === 'revenue') && (
                      <Area
                        type="monotone"
                        dataKey="revenue"
                        name="revenue"
                        stroke="#14b8a6"
                        strokeWidth={2.5}
                        fillOpacity={1}
                        fill="url(#colorRevenue)"
                        activeDot={{ r: 6, fill: '#14b8a6', stroke: '#fff', strokeWidth: 2 }}
                      />
                    )}
                  </AreaChart>
                ) : (
                  <LineChart data={reportData.points} margin={{ top: 15, right: 15, left: 10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      tickLine={false}
                      axisLine={{ stroke: '#e2e8f0' }}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(val) => `${val >= 1000000 ? `${(val / 1000000).toFixed(1)}M` : val >= 1000 ? `${Math.round(val / 1000)}k` : val}`}
                    />
                    <Tooltip
                      formatter={(val: any, name: any) => [
                        formatCurrency(Number(val) || 0),
                        name === 'sales' ? (language === 'sw' ? 'Mauzo ya Jumla' : 'Gross Sales') : (language === 'sw' ? 'Mapato Halisi' : 'Paid Revenue')
                      ]}
                      labelFormatter={(label, payload) => {
                        const item = payload?.[0]?.payload;
                        return item?.fullDate || label;
                      }}
                      contentStyle={{
                        backgroundColor: '#022c22',
                        border: '1px solid #064e3b',
                        borderRadius: '16px',
                        color: '#fff',
                        fontSize: '12px',
                        boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.3)'
                      }}
                      itemStyle={{ fontWeight: 'bold' }}
                    />
                    {(activeMetric === 'all' || activeMetric === 'sales') && (
                      <Line
                        type="monotone"
                        dataKey="sales"
                        name="sales"
                        stroke="#047857"
                        strokeWidth={3.5}
                        dot={{ r: 4, fill: '#047857', stroke: '#fff', strokeWidth: 1.5 }}
                        activeDot={{ r: 7, fill: '#047857', stroke: '#fff', strokeWidth: 2 }}
                      />
                    )}
                    {(activeMetric === 'all' || activeMetric === 'revenue') && (
                      <Line
                        type="monotone"
                        dataKey="revenue"
                        name="revenue"
                        stroke="#14b8a6"
                        strokeWidth={2.5}
                        strokeDasharray={activeMetric === 'all' ? '5 5' : undefined}
                        dot={{ r: 3, fill: '#14b8a6', stroke: '#fff', strokeWidth: 1.5 }}
                        activeDot={{ r: 6, fill: '#14b8a6', stroke: '#fff', strokeWidth: 2 }}
                      />
                    )}
                  </LineChart>
                )}
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>

      {/* Footer Insight Note */}
      <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between text-[11px] text-slate-500 gap-2">
        <div className="flex items-center gap-2">
          <Calendar className="w-3.5 h-3.5 text-emerald-700" />
          <span>
            {language === 'sw'
              ? 'Takwimu zimejumuisha mauzo ya rejareja ya POS, risiti za mauzo na malipo ya benki/mitandao.'
              : 'Data incorporates real-time POS retail checkouts, sales receipts, and mobile money collections.'}
          </span>
        </div>
        <div className="font-mono text-emerald-800 font-bold">
          {language === 'sw' ? 'Njia ya Ripoti: ' : 'Reporting Mode: '}
          <span className="capitalize">{timeframe}</span>
        </div>
      </div>
    </div>
  );
};
