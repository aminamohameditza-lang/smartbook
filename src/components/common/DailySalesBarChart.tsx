import React, { useMemo } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer
} from 'recharts';
import { useErp } from '../../context/ErpContext';
import { BarChart3 } from 'lucide-react';

export const DailySalesBarChart: React.FC = () => {
  const { db, activeBranchId, formatCurrency, language } = useErp();

  // Compute daily sales for current month
  const chartData = useMemo(() => {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth(); // 0-indexed
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const branchOrders = activeBranchId === 'all'
      ? db.orders
      : db.orders.filter(o => o.branchId === activeBranchId);

    const completedOrders = branchOrders.filter(o => o.status === 'Completed');

    const data = [];
    for (let day = 1; day <= daysInMonth; day++) {
      const dStart = new Date(year, month, day);
      const dEnd = new Date(year, month, day + 1);

      const dayTotal = completedOrders
        .filter(o => {
          const t = new Date(o.createdAt);
          return t >= dStart && t < dEnd;
        })
        .reduce((sum, o) => sum + o.total, 0);

      const label = dStart.toLocaleDateString(language === 'sw' ? 'sw-TZ' : 'en-GB', {
        day: 'numeric',
        month: 'short'
      });

      data.push({
        day: label,
        dateNum: day,
        sales: dayTotal
      });
    }

    return data;
  }, [db.orders, activeBranchId, language]);

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="font-extrabold text-slate-900 text-base flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-emerald-700" />
            <span>{language === 'sw' ? 'Mauzo ya Kila Siku (Mwezi Huu)' : 'Daily Sales Bar Chart (Current Month)'}</span>
          </h3>
          <p className="text-xs text-slate-400">
            {language === 'sw' ? 'Mchanganuo wa mauzo ya kila siku mwezi huu kwa TZS' : 'Daily gross sales breakdown for the current month in TZS'}
          </p>
        </div>
      </div>

      <div className="w-full h-72">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
            <XAxis
              dataKey="day"
              tick={{ fontSize: 10, fill: '#64748b' }}
              tickLine={false}
              axisLine={{ stroke: '#e2e8f0' }}
            />
            <YAxis
              tick={{ fontSize: 10, fill: '#64748b' }}
              tickLine={false}
              axisLine={false}
              tickFormatter={(val) => `${val >= 1000 ? `${Math.round(val / 1000)}k` : val}`}
            />
            <Tooltip
              formatter={(value: any) => [formatCurrency(Number(value) || 0), language === 'sw' ? 'Mauzo' : 'Sales']}
              contentStyle={{
                backgroundColor: '#022c22',
                border: 'none',
                borderRadius: '12px',
                color: '#fff',
                fontSize: '12px',
                fontFamily: 'monospace',
                boxShadow: '0 10px 25px -5px rgba(0,0,0,0.2)'
              }}
              itemStyle={{ color: '#34d399', fontWeight: 'bold' }}
              labelStyle={{ color: '#94a3b8', fontSize: '10px', marginBottom: '2px' }}
            />
            <Bar
              dataKey="sales"
              fill="#047857"
              radius={[6, 6, 0, 0]}
              maxBarSize={32}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};
