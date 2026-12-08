export type DashboardThemeKey = 'emerald' | 'sapphire' | 'indigo' | 'amber' | 'slate';

export interface DashboardThemeConfig {
  id: DashboardThemeKey;
  name: string;
  nameSw: string;
  description: string;
  dotBg: string;
  // Hero Card Gradient & Styles
  heroGradient: string;
  heroBorder: string;
  heroBadgeBg: string;
  heroBadgeText: string;
  heroSubtleText: string;
  // Primary CTA buttons
  primaryBtnBg: string;
  primaryBtnHover: string;
  // Soft badges & highlights
  softBadgeBg: string;
  softBadgeBorder: string;
  softBadgeText: string;
  accentText: string;
  // Charts
  salesBarFill: string;
  seenBarFill: string;
  tooltipBg: string;
  categoryPalette: string[];
}

export const DASHBOARD_THEMES: Record<DashboardThemeKey, DashboardThemeConfig> = {
  emerald: {
    id: 'emerald',
    name: 'Tanzania Emerald',
    nameSw: 'Zumaridi ya Kijani',
    description: 'Corporate Bongo green with fresh mint highlights',
    dotBg: '#059669',
    heroGradient: 'from-emerald-800 via-emerald-900 to-teal-950',
    heroBorder: 'border-emerald-600/40',
    heroBadgeBg: 'bg-emerald-400 text-emerald-950',
    heroBadgeText: '+20.9%',
    heroSubtleText: 'text-emerald-100/90',
    primaryBtnBg: 'bg-emerald-700 hover:bg-emerald-800 text-white shadow-emerald-900/20',
    primaryBtnHover: 'hover:bg-emerald-800',
    softBadgeBg: 'bg-emerald-50',
    softBadgeBorder: 'border-emerald-200',
    softBadgeText: 'text-emerald-800',
    accentText: 'text-emerald-700',
    salesBarFill: '#047857',
    seenBarFill: '#10B981',
    tooltipBg: '#064E3B',
    categoryPalette: ['#047857', '#10B981', '#34D399', '#059669', '#065F46', '#64748B']
  },
  sapphire: {
    id: 'sapphire',
    name: 'Sapphire Ocean',
    nameSw: 'Yakuti ya Bluu',
    description: 'Executive navy blue with cyan brilliance',
    dotBg: '#2563EB',
    heroGradient: 'from-blue-800 via-blue-900 to-slate-950',
    heroBorder: 'border-blue-600/40',
    heroBadgeBg: 'bg-blue-300 text-blue-950',
    heroBadgeText: '+20.9%',
    heroSubtleText: 'text-blue-100/90',
    primaryBtnBg: 'bg-blue-600 hover:bg-blue-700 text-white shadow-blue-900/20',
    primaryBtnHover: 'hover:bg-blue-700',
    softBadgeBg: 'bg-blue-50',
    softBadgeBorder: 'border-blue-200',
    softBadgeText: 'text-blue-800',
    accentText: 'text-blue-700',
    salesBarFill: '#1D4ED8',
    seenBarFill: '#38BDF8',
    tooltipBg: '#1E3A8A',
    categoryPalette: ['#1D4ED8', '#38BDF8', '#60A5FA', '#2563EB', '#1E40AF', '#64748B']
  },
  indigo: {
    id: 'indigo',
    name: 'Royal Indigo',
    nameSw: 'Zambarau ya Kifalme',
    description: 'Majestic deep purple and vibrant violet',
    dotBg: '#6366F1',
    heroGradient: 'from-indigo-800 via-indigo-950 to-slate-950',
    heroBorder: 'border-indigo-600/40',
    heroBadgeBg: 'bg-indigo-300 text-indigo-950',
    heroBadgeText: '+20.9%',
    heroSubtleText: 'text-indigo-100/90',
    primaryBtnBg: 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-indigo-900/20',
    primaryBtnHover: 'hover:bg-indigo-700',
    softBadgeBg: 'bg-indigo-50',
    softBadgeBorder: 'border-indigo-200',
    softBadgeText: 'text-indigo-800',
    accentText: 'text-indigo-700',
    salesBarFill: '#4F46E5',
    seenBarFill: '#818CF8',
    tooltipBg: '#312E81',
    categoryPalette: ['#4F46E5', '#818CF8', '#A5B4FC', '#6366F1', '#3730A3', '#64748B']
  },
  amber: {
    id: 'amber',
    name: 'Serengeti Amber',
    nameSw: 'Dhahabu ya Serengeti',
    description: 'Warm African golden bronze and sunset amber',
    dotBg: '#D97706',
    heroGradient: 'from-amber-800 via-amber-950 to-stone-950',
    heroBorder: 'border-amber-600/40',
    heroBadgeBg: 'bg-amber-300 text-amber-950',
    heroBadgeText: '+20.9%',
    heroSubtleText: 'text-amber-100/90',
    primaryBtnBg: 'bg-amber-600 hover:bg-amber-700 text-white shadow-amber-900/20',
    primaryBtnHover: 'hover:bg-amber-700',
    softBadgeBg: 'bg-amber-50',
    softBadgeBorder: 'border-amber-200',
    softBadgeText: 'text-amber-900',
    accentText: 'text-amber-700',
    salesBarFill: '#B45309',
    seenBarFill: '#FBBF24',
    tooltipBg: '#78350F',
    categoryPalette: ['#B45309', '#F59E0B', '#FCD34D', '#D97706', '#92400E', '#64748B']
  },
  slate: {
    id: 'slate',
    name: 'Titanium Slate',
    nameSw: 'Chuma cha Slate',
    description: 'Ultra-modern stealth monochrome and platinum slate',
    dotBg: '#334155',
    heroGradient: 'from-slate-800 via-slate-900 to-zinc-950',
    heroBorder: 'border-slate-700/60',
    heroBadgeBg: 'bg-slate-200 text-slate-900',
    heroBadgeText: '+20.9%',
    heroSubtleText: 'text-slate-200/90',
    primaryBtnBg: 'bg-slate-800 hover:bg-slate-900 text-white shadow-slate-950/20',
    primaryBtnHover: 'hover:bg-slate-900',
    softBadgeBg: 'bg-slate-100',
    softBadgeBorder: 'border-slate-300',
    softBadgeText: 'text-slate-900',
    accentText: 'text-slate-700',
    salesBarFill: '#1E293B',
    seenBarFill: '#64748B',
    tooltipBg: '#0F172A',
    categoryPalette: ['#0F172A', '#334155', '#64748B', '#94A3B8', '#CBD5E1', '#475569']
  }
};

const THEME_STORAGE_KEY = 'mile_dashboard_theme';

export function getStoredDashboardTheme(): DashboardThemeKey {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY) as DashboardThemeKey;
    if (saved && DASHBOARD_THEMES[saved]) return saved;
  } catch {}
  return 'emerald';
}

export function setStoredDashboardTheme(theme: DashboardThemeKey): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {}
}
