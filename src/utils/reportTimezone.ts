/**
 * Tanzania Timezone (Africa/Dar_es_Salaam, UTC+3) Date & Period Utilities
 * Dedicated for authentic financial reporting, analytics and period comparisons.
 */

export type ReportPeriod = 'today' | 'week' | 'month' | 'year' | 'all' | 'custom';

export interface CustomRangeInput {
  start: string;
  end: string;
  label?: string;
}

export interface PresetDateRange {
  id: string;
  label: string;
  labelSw: string;
  period: ReportPeriod;
  start: string; // 'YYYY-MM-DD'
  end: string;   // 'YYYY-MM-DD'
  description?: string;
  category: 'common' | 'weeks' | 'months' | 'quarters' | 'years';
}

export interface TanzaniaPeriodBounds {
  period: ReportPeriod;
  label: string;
  sublabel: string;
  start: Date;
  end: Date;
  prevStart: Date | null;
  prevEnd: Date | null;
  prevLabel: string | null;
}

export interface MetricComparison {
  current: number;
  previous: number;
  difference: number;
  percentageChange: number | null; // null if previous is 0 and current is 0
  direction: 'up' | 'down' | 'flat';
  isPositiveGood: boolean; // For revenue/profit: up is good. For expenses: down is good.
  formattedBadge: string;
}

/**
 * Extract date components in Tanzania timezone (Africa/Dar_es_Salaam, UTC+3)
 */
export function getTanzaniaDateParts(date: Date = new Date()): {
  year: number;
  month: number; // 1-12
  day: number;
  weekday: string; // 'Mon', 'Tue', ...
  weekdayNumber: number; // 1 = Monday, 7 = Sunday
  hour: number;
  minute: number;
  second: number;
} {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Dar_es_Salaam',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    weekday: 'short',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hour12: false
  });

  const parts = formatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) {
    map[p.type] = p.value;
  }

  const year = parseInt(map.year, 10);
  const month = parseInt(map.month, 10);
  const day = parseInt(map.day, 10);
  const hour = parseInt(map.hour, 10);
  const minute = parseInt(map.minute, 10);
  const second = parseInt(map.second, 10);
  const weekday = map.weekday || 'Mon';

  const weekdayMap: Record<string, number> = {
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
    Sun: 7
  };

  const weekdayNumber = weekdayMap[weekday] || 1;

  return { year, month, day, weekday, weekdayNumber, hour, minute, second };
}

/**
 * Format a Date into Tanzania date string (DD/MM/YYYY)
 */
export function formatTanzaniaDate(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  if (isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Dar_es_Salaam',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  }).format(d);
}

/**
 * Format a Date into Tanzania long date string (e.g. 9 Oct 2026, 14:30)
 */
export function formatTanzaniaDateTime(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  if (isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Dar_es_Salaam',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(d);
}

/**
 * Construct an exact Date from Tanzania local components (UTC+3)
 */
export function makeTanzaniaDate(
  year: number,
  month: number,
  day: number,
  hours = 0,
  minutes = 0,
  seconds = 0,
  ms = 0
): Date {
  const pad = (n: number, len = 2) => String(n).padStart(len, '0');
  const iso = `${pad(year, 4)}-${pad(month)}-${pad(day)}T${pad(hours)}:${pad(minutes)}:${pad(seconds)}.${pad(ms, 3)}+03:00`;
  return new Date(iso);
}

/**
 * Get accurate period boundaries for Tanzania timezone
 */
export function getTanzaniaPeriodBounds(
  period: ReportPeriod,
  customRange?: { start: string; end: string }
): TanzaniaPeriodBounds {
  const now = new Date();
  const tzNow = getTanzaniaDateParts(now);

  if (period === 'today') {
    // Current day in Tanzania: 00:00:00 to 23:59:59.999 EAT
    const start = makeTanzaniaDate(tzNow.year, tzNow.month, tzNow.day, 0, 0, 0, 0);
    const end = makeTanzaniaDate(tzNow.year, tzNow.month, tzNow.day, 23, 59, 59, 999);

    // Yesterday (24 hours prior)
    const yesterdayDate = new Date(start.getTime() - 86400000);
    const yTz = getTanzaniaDateParts(yesterdayDate);
    const prevStart = makeTanzaniaDate(yTz.year, yTz.month, yTz.day, 0, 0, 0, 0);
    const prevEnd = makeTanzaniaDate(yTz.year, yTz.month, yTz.day, 23, 59, 59, 999);

    return {
      period: 'today',
      label: 'Today',
      sublabel: `${formatTanzaniaDate(start)} (EAT, UTC+3)`,
      start,
      end,
      prevStart,
      prevEnd,
      prevLabel: 'Yesterday'
    };
  }

  if (period === 'week') {
    // Current Week: Monday 00:00:00 to Sunday 23:59:59.999 EAT
    // tzNow.weekdayNumber: 1 = Mon, ..., 7 = Sun
    const daysSinceMonday = tzNow.weekdayNumber - 1;
    const daysUntilSunday = 7 - tzNow.weekdayNumber;

    const mondayMillis = startOfDayTanzania(now).getTime() - daysSinceMonday * 86400000;
    const sundayMillis = startOfDayTanzania(now).getTime() + daysUntilSunday * 86400000;

    const monDate = new Date(mondayMillis);
    const sunDate = new Date(sundayMillis);
    const monParts = getTanzaniaDateParts(monDate);
    const sunParts = getTanzaniaDateParts(sunDate);

    const start = makeTanzaniaDate(monParts.year, monParts.month, monParts.day, 0, 0, 0, 0);
    const end = makeTanzaniaDate(sunParts.year, sunParts.month, sunParts.day, 23, 59, 59, 999);

    // Previous Week: Mon - 7 days to Sun - 7 days
    const prevMonDate = new Date(start.getTime() - 7 * 86400000);
    const prevSunDate = new Date(start.getTime() - 1 * 86400000);
    const prevMonParts = getTanzaniaDateParts(prevMonDate);
    const prevSunParts = getTanzaniaDateParts(prevSunDate);

    const prevStart = makeTanzaniaDate(prevMonParts.year, prevMonParts.month, prevMonParts.day, 0, 0, 0, 0);
    const prevEnd = makeTanzaniaDate(prevSunParts.year, prevSunParts.month, prevSunParts.day, 23, 59, 59, 999);

    return {
      period: 'week',
      label: 'This Week',
      sublabel: `${formatTanzaniaDate(start)} – ${formatTanzaniaDate(end)} (Mon–Sun)`,
      start,
      end,
      prevStart,
      prevEnd,
      prevLabel: 'Previous Week'
    };
  }

  if (period === 'month') {
    // Current Month: 1st of month to last day of month EAT
    const start = makeTanzaniaDate(tzNow.year, tzNow.month, 1, 0, 0, 0, 0);
    const daysInMonth = new Date(tzNow.year, tzNow.month, 0).getDate();
    const end = makeTanzaniaDate(tzNow.year, tzNow.month, daysInMonth, 23, 59, 59, 999);

    // Previous Month
    let prevYear = tzNow.year;
    let prevMonth = tzNow.month - 1;
    if (prevMonth === 0) {
      prevMonth = 12;
      prevYear -= 1;
    }
    const daysInPrevMonth = new Date(prevYear, prevMonth, 0).getDate();
    const prevStart = makeTanzaniaDate(prevYear, prevMonth, 1, 0, 0, 0, 0);
    const prevEnd = makeTanzaniaDate(prevYear, prevMonth, daysInPrevMonth, 23, 59, 59, 999);

    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const currentMonthName = monthNames[tzNow.month - 1];

    return {
      period: 'month',
      label: 'This Month',
      sublabel: `${currentMonthName} ${tzNow.year} (${formatTanzaniaDate(start)} – ${formatTanzaniaDate(end)})`,
      start,
      end,
      prevStart,
      prevEnd,
      prevLabel: 'Previous Month'
    };
  }

  if (period === 'year') {
    // Current Year: Jan 1 00:00:00 to Dec 31 23:59:59.999 EAT
    const start = makeTanzaniaDate(tzNow.year, 1, 1, 0, 0, 0, 0);
    const end = makeTanzaniaDate(tzNow.year, 12, 31, 23, 59, 59, 999);

    // Previous Year: Jan 1 to Dec 31 of previous year
    const prevStart = makeTanzaniaDate(tzNow.year - 1, 1, 1, 0, 0, 0, 0);
    const prevEnd = makeTanzaniaDate(tzNow.year - 1, 12, 31, 23, 59, 59, 999);

    return {
      period: 'year',
      label: 'This Year',
      sublabel: `Annual Year ${tzNow.year}`,
      start,
      end,
      prevStart,
      prevEnd,
      prevLabel: `Year ${tzNow.year - 1}`
    };
  }

  if (period === 'custom' && customRange?.start && customRange?.end) {
    const s = new Date(customRange.start + 'T00:00:00+03:00');
    const e = new Date(customRange.end + 'T23:59:59.999+03:00');
    const span = e.getTime() - s.getTime();
    const prevEnd = new Date(s.getTime() - 1);
    const prevStart = new Date(prevEnd.getTime() - span);
    const daysCount = Math.max(1, Math.round((e.getTime() - s.getTime()) / 86400000));
    const label = (customRange as any).label || (daysCount === 1 ? 'Single Day Window' : `${daysCount} Days Window`);

    return {
      period: 'custom',
      label,
      sublabel: `${formatTanzaniaDate(s)} – ${formatTanzaniaDate(e)} (${daysCount} ${daysCount === 1 ? 'day' : 'days'})`,
      start: isNaN(s.getTime()) ? new Date(0) : s,
      end: isNaN(e.getTime()) ? now : e,
      prevStart,
      prevEnd,
      prevLabel: 'Preceding Window'
    };
  }

  // 'all' - Cumulative All Time
  return {
    period: 'all',
    label: 'All Time',
    sublabel: 'Cumulative Lifetime Performance (All Recorded Transactions)',
    start: new Date(0), // Beginning of time
    end: new Date(Date.now() + 86400000 * 365), // Through future
    prevStart: null,
    prevEnd: null,
    prevLabel: null
  };
}

/**
 * Returns comprehensive standard preset date ranges computed in Africa/Dar_es_Salaam (EAT, UTC+3)
 */
export function getPresetDateRanges(refDate: Date = new Date()): PresetDateRange[] {
  const tzNow = getTanzaniaDateParts(refDate);
  const pad = (n: number) => String(n).padStart(2, '0');
  const fmt = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
  const dateToYmd = (date: Date) => {
    const p = getTanzaniaDateParts(date);
    return fmt(p.year, p.month, p.day);
  };

  const todayYmd = fmt(tzNow.year, tzNow.month, tzNow.day);
  const nowMs = refDate.getTime();

  // Yesterday
  const yesterdayDate = new Date(nowMs - 86400000);
  const yesterdayYmd = dateToYmd(yesterdayDate);

  // Last 7 Days (including today)
  const last7Date = new Date(nowMs - 6 * 86400000);
  const last7Ymd = dateToYmd(last7Date);

  // Last 30 Days (including today)
  const last30Date = new Date(nowMs - 29 * 86400000);
  const last30Ymd = dateToYmd(last30Date);

  // Last 90 Days
  const last90Date = new Date(nowMs - 89 * 86400000);
  const last90Ymd = dateToYmd(last90Date);

  // This Week (Mon to Sun)
  const daysSinceMonday = tzNow.weekdayNumber - 1;
  const daysUntilSunday = 7 - tzNow.weekdayNumber;
  const monDate = new Date(nowMs - daysSinceMonday * 86400000);
  const sunDate = new Date(nowMs + daysUntilSunday * 86400000);
  const thisWeekStartYmd = dateToYmd(monDate);
  const thisWeekEndYmd = dateToYmd(sunDate);

  // Last Week (Mon to Sun of previous week)
  const lastMonDate = new Date(monDate.getTime() - 7 * 86400000);
  const lastSunDate = new Date(monDate.getTime() - 1 * 86400000);
  const lastWeekStartYmd = dateToYmd(lastMonDate);
  const lastWeekEndYmd = dateToYmd(lastSunDate);

  // This Month
  const thisMonthStartYmd = fmt(tzNow.year, tzNow.month, 1);
  const thisMonthEndYmd = todayYmd;

  // Last Month
  let prevMonthYear = tzNow.year;
  let prevMonth = tzNow.month - 1;
  if (prevMonth === 0) {
    prevMonth = 12;
    prevMonthYear -= 1;
  }
  const daysInPrevMonth = new Date(prevMonthYear, prevMonth, 0).getDate();
  const lastMonthStartYmd = fmt(prevMonthYear, prevMonth, 1);
  const lastMonthEndYmd = fmt(prevMonthYear, prevMonth, daysInPrevMonth);

  // Current Quarter
  const currentQuarter = Math.ceil(tzNow.month / 3);
  const quarterStartMonth = (currentQuarter - 1) * 3 + 1;
  const thisQuarterStartYmd = fmt(tzNow.year, quarterStartMonth, 1);
  const thisQuarterEndYmd = todayYmd;

  // Previous Quarter
  let prevQuarter = currentQuarter - 1;
  let prevQuarterYear = tzNow.year;
  if (prevQuarter === 0) {
    prevQuarter = 4;
    prevQuarterYear -= 1;
  }
  const prevQStartMonth = (prevQuarter - 1) * 3 + 1;
  const prevQEndMonth = prevQuarter * 3;
  const daysInPrevQEndMonth = new Date(prevQuarterYear, prevQEndMonth, 0).getDate();
  const lastQuarterStartYmd = fmt(prevQuarterYear, prevQStartMonth, 1);
  const lastQuarterEndYmd = fmt(prevQuarterYear, prevQEndMonth, daysInPrevQEndMonth);

  // This Year (YTD)
  const thisYearStartYmd = fmt(tzNow.year, 1, 1);
  const thisYearEndYmd = todayYmd;

  // Last Year
  const lastYearStartYmd = fmt(tzNow.year - 1, 1, 1);
  const lastYearEndYmd = fmt(tzNow.year - 1, 12, 31);

  return [
    {
      id: 'today',
      label: 'Today',
      labelSw: 'Leo',
      period: 'today',
      start: todayYmd,
      end: todayYmd,
      description: 'Current 24-hour cycle (EAT)',
      category: 'common'
    },
    {
      id: 'yesterday',
      label: 'Yesterday',
      labelSw: 'Jana',
      period: 'custom',
      start: yesterdayYmd,
      end: yesterdayYmd,
      description: 'Full previous day cycle',
      category: 'common'
    },
    {
      id: 'thisWeek',
      label: 'This Week',
      labelSw: 'Wiki Hii',
      period: 'week',
      start: thisWeekStartYmd,
      end: thisWeekEndYmd,
      description: 'Monday through Sunday of current week',
      category: 'weeks'
    },
    {
      id: 'last7Days',
      label: 'Last 7 Days',
      labelSw: 'Siku 7 Zilizopita',
      period: 'custom',
      start: last7Ymd,
      end: todayYmd,
      description: 'Trailing 7-day rolling window',
      category: 'weeks'
    },
    {
      id: 'lastWeek',
      label: 'Last Week',
      labelSw: 'Wiki Iliyopita',
      period: 'custom',
      start: lastWeekStartYmd,
      end: lastWeekEndYmd,
      description: 'Prior complete Monday–Sunday calendar week',
      category: 'weeks'
    },
    {
      id: 'thisMonth',
      label: 'This Month (MTD)',
      labelSw: 'Mwezi Huu',
      period: 'month',
      start: thisMonthStartYmd,
      end: thisMonthEndYmd,
      description: 'From 1st of month to today',
      category: 'months'
    },
    {
      id: 'last30Days',
      label: 'Last 30 Days',
      labelSw: 'Siku 30 Zilizopita',
      period: 'custom',
      start: last30Ymd,
      end: todayYmd,
      description: 'Trailing 30-day operating cycle',
      category: 'months'
    },
    {
      id: 'lastMonth',
      label: 'Last Month',
      labelSw: 'Mwezi Uliopita',
      period: 'custom',
      start: lastMonthStartYmd,
      end: lastMonthEndYmd,
      description: 'Prior full calendar month',
      category: 'months'
    },
    {
      id: 'thisQuarter',
      label: `This Quarter (Q${currentQuarter})`,
      labelSw: `Robo ya Mwaka (Q${currentQuarter})`,
      period: 'custom',
      start: thisQuarterStartYmd,
      end: thisQuarterEndYmd,
      description: `Q${currentQuarter} financial quarter to date`,
      category: 'quarters'
    },
    {
      id: 'lastQuarter',
      label: `Last Quarter (Q${prevQuarter})`,
      labelSw: `Robo Iliyopita (Q${prevQuarter})`,
      period: 'custom',
      start: lastQuarterStartYmd,
      end: lastQuarterEndYmd,
      description: `Full previous Q${prevQuarter} financial quarter`,
      category: 'quarters'
    },
    {
      id: 'last90Days',
      label: 'Last 90 Days',
      labelSw: 'Siku 90 Zilizopita',
      period: 'custom',
      start: last90Ymd,
      end: todayYmd,
      description: 'Trailing 3-month operating window',
      category: 'quarters'
    },
    {
      id: 'thisYear',
      label: 'This Year (YTD)',
      labelSw: 'Mwaka Huu',
      period: 'year',
      start: thisYearStartYmd,
      end: thisYearEndYmd,
      description: `Calendar year ${tzNow.year} to date`,
      category: 'years'
    },
    {
      id: 'lastYear',
      label: `Last Year (${tzNow.year - 1})`,
      labelSw: `Mwaka Uliopita (${tzNow.year - 1})`,
      period: 'custom',
      start: lastYearStartYmd,
      end: lastYearEndYmd,
      description: `Full annual year ${tzNow.year - 1}`,
      category: 'years'
    },
    {
      id: 'all',
      label: 'All Time',
      labelSw: 'Wakati Wote',
      period: 'all',
      start: '2020-01-01',
      end: todayYmd,
      description: 'Cumulative lifetime transactions',
      category: 'common'
    }
  ];
}

function startOfDayTanzania(d: Date): Date {
  const p = getTanzaniaDateParts(d);
  return makeTanzaniaDate(p.year, p.month, p.day, 0, 0, 0, 0);
}

/**
 * Check if an ISO date string falls within start and end boundaries
 */
export function isDateWithinBounds(isoDateStr: string | undefined | null, start: Date, end: Date): boolean {
  if (!isoDateStr) return false;
  const t = new Date(isoDateStr).getTime();
  if (isNaN(t)) return false;
  return t >= start.getTime() && t <= end.getTime();
}

/**
 * Calculate accurate comparison percentage and diff badge
 */
export function calculateMetricComparison(
  current: number,
  previous: number | null | undefined,
  isHigherBetter = true
): MetricComparison {
  if (previous === null || previous === undefined) {
    return {
      current,
      previous: 0,
      difference: current,
      percentageChange: null,
      direction: 'flat',
      isPositiveGood: isHigherBetter,
      formattedBadge: 'Baseline'
    };
  }

  const difference = current - previous;

  if (previous === 0) {
    if (current === 0) {
      return {
        current,
        previous: 0,
        difference: 0,
        percentageChange: 0,
        direction: 'flat',
        isPositiveGood: isHigherBetter,
        formattedBadge: '0.0%'
      };
    }
    // New growth from 0
    return {
      current,
      previous: 0,
      difference,
      percentageChange: 100,
      direction: 'up',
      isPositiveGood: isHigherBetter,
      formattedBadge: '+100%'
    };
  }

  const pct = (difference / Math.abs(previous)) * 100;
  const roundedPct = Math.round(pct * 10) / 10;
  const direction: 'up' | 'down' | 'flat' = roundedPct > 0 ? 'up' : roundedPct < 0 ? 'down' : 'flat';

  const prefix = roundedPct > 0 ? '+' : '';
  const formattedBadge = `${prefix}${roundedPct.toFixed(1)}%`;

  return {
    current,
    previous,
    difference,
    percentageChange: roundedPct,
    direction,
    isPositiveGood: isHigherBetter,
    formattedBadge
  };
}
