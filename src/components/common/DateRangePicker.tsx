import React, { useState, useEffect, useMemo } from 'react';
import {
  Calendar,
  X,
  Check,
  RotateCcw,
  Clock,
  ChevronRight,
  Sliders,
  AlertCircle,
  Sparkles,
  ArrowRight,
  Layers
} from 'lucide-react';
import {
  ReportPeriod,
  TanzaniaPeriodBounds,
  PresetDateRange,
  getPresetDateRanges,
  formatTanzaniaDate,
  getTanzaniaDateParts
} from '../../utils/reportTimezone';
import { useErp } from '../../context/ErpContext';

export interface DateRangePickerProps {
  isOpen: boolean;
  onClose: () => void;
  selectedPeriod: ReportPeriod;
  customRange: { start: string; end: string };
  periodBounds: TanzaniaPeriodBounds;
  onApply: (period: ReportPeriod, range: { start: string; end: string; label?: string }) => void;
}

export const DateRangePicker: React.FC<DateRangePickerProps> = ({
  isOpen,
  onClose,
  selectedPeriod,
  customRange,
  periodBounds,
  onApply
}) => {
  const { language } = useErp();
  const presets = useMemo(() => getPresetDateRanges(), []);

  // Local draft state for editing before applying
  const [draftStart, setDraftStart] = useState<string>(customRange.start);
  const [draftEnd, setDraftEnd] = useState<string>(customRange.end);
  const [draftPeriod, setDraftPeriod] = useState<ReportPeriod>(selectedPeriod);
  const [activePresetId, setActivePresetId] = useState<string | null>(() => {
    if (selectedPeriod !== 'custom') {
      const match = presets.find(p => p.period === selectedPeriod);
      return match ? match.id : null;
    }
    const match = presets.find(p => p.start === customRange.start && p.end === customRange.end);
    return match ? match.id : null;
  });

  // Sync draft state whenever modal opens or props change
  useEffect(() => {
    if (isOpen) {
      setDraftStart(customRange.start);
      setDraftEnd(customRange.end);
      setDraftPeriod(selectedPeriod);
      const match = presets.find(p => {
        if (selectedPeriod !== 'custom' && p.period === selectedPeriod) return true;
        return p.start === customRange.start && p.end === customRange.end;
      });
      setActivePresetId(match ? match.id : null);
    }
  }, [isOpen, selectedPeriod, customRange, presets]);

  // Keyboard escape to close
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  // Validation
  const isValid = Boolean(draftStart && draftEnd && draftStart <= draftEnd);
  const isReversed = Boolean(draftStart && draftEnd && draftStart > draftEnd);

  // Day count calculation
  const dayCount = useMemo(() => {
    if (!draftStart || !draftEnd || isReversed) return 0;
    const s = new Date(draftStart + 'T00:00:00+03:00');
    const e = new Date(draftEnd + 'T23:59:59.999+03:00');
    const diff = e.getTime() - s.getTime();
    return Math.max(1, Math.round(diff / 86400000));
  }, [draftStart, draftEnd, isReversed]);

  // Formatted date previews
  const formattedStart = useMemo(() => {
    if (!draftStart) return '';
    try {
      return formatTanzaniaDate(new Date(draftStart + 'T12:00:00+03:00'));
    } catch {
      return draftStart;
    }
  }, [draftStart]);

  const formattedEnd = useMemo(() => {
    if (!draftEnd) return '';
    try {
      return formatTanzaniaDate(new Date(draftEnd + 'T12:00:00+03:00'));
    } catch {
      return draftEnd;
    }
  }, [draftEnd]);

  // Handle Preset Click
  const handleSelectPreset = (preset: PresetDateRange) => {
    setDraftStart(preset.start);
    setDraftEnd(preset.end);
    setDraftPeriod(preset.period);
    setActivePresetId(preset.id);
  };

  // Handle Manual Date Change
  const handleStartChange = (val: string) => {
    setDraftStart(val);
    setDraftPeriod('custom');
    setActivePresetId(null);
  };

  const handleEndChange = (val: string) => {
    setDraftEnd(val);
    setDraftPeriod('custom');
    setActivePresetId(null);
  };

  // Adjust Start/End by Days
  const shiftDays = (which: 'start' | 'end', deltaDays: number) => {
    const currentStr = which === 'start' ? draftStart : draftEnd;
    const base = new Date((currentStr || new Date().toISOString().slice(0, 10)) + 'T12:00:00+03:00');
    const newDate = new Date(base.getTime() + deltaDays * 86400000);
    const pad = (n: number) => String(n).padStart(2, '0');
    const p = getTanzaniaDateParts(newDate);
    const newStr = `${p.year}-${pad(p.month)}-${pad(p.day)}`;

    if (which === 'start') {
      setDraftStart(newStr);
    } else {
      setDraftEnd(newStr);
    }
    setDraftPeriod('custom');
    setActivePresetId(null);
  };

  // Reset to Today
  const handleResetToToday = () => {
    const todayPreset = presets.find(p => p.id === 'today');
    if (todayPreset) {
      handleSelectPreset(todayPreset);
    }
  };

  // Final Submit
  const handleApply = () => {
    if (!isValid) return;

    let targetLabel: string | undefined;
    if (activePresetId) {
      const match = presets.find(p => p.id === activePresetId);
      if (match) targetLabel = language === 'sw' ? match.labelSw : match.label;
    }

    onApply(draftPeriod, {
      start: draftStart,
      end: draftEnd,
      label: targetLabel
    });
    onClose();
  };

  // Group presets into sections
  const presetGroups = [
    {
      title: language === 'sw' ? 'Maarufu' : 'Quick Picks',
      items: presets.filter(p => p.category === 'common')
    },
    {
      title: language === 'sw' ? 'Siku & Wiki' : 'Days & Weeks',
      items: presets.filter(p => p.category === 'weeks')
    },
    {
      title: language === 'sw' ? 'Miezi & Robo Mwaka' : 'Months & Quarters',
      items: presets.filter(p => p.category === 'months' || p.category === 'quarters')
    },
    {
      title: language === 'sw' ? 'Miaka' : 'Annual Years',
      items: presets.filter(p => p.category === 'years')
    }
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/60 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-200"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* ========================================================= */}
        {/* MODAL HEADER */}
        {/* ========================================================= */}
        <div className="p-5 sm:p-6 border-b border-slate-100 flex items-start sm:items-center justify-between gap-3 bg-gradient-to-r from-slate-50 to-emerald-50/30">
          <div>
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-xl bg-[#0B3B24] text-white flex items-center justify-center shadow-xs">
                <Calendar className="w-5 h-5 text-emerald-300" />
              </div>
              <div>
                <h3 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                  {language === 'sw'
                    ? 'Chuja Takwimu za Matawi kwa Kipindi'
                    : 'Filter Branch Performance by Date Range'}
                </h3>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="text-[11px] font-semibold text-slate-500">
                    Africa/Dar_es_Salaam (EAT, UTC+3)
                  </span>
                  <span className="text-slate-300">·</span>
                  <span className="text-[11px] font-bold text-emerald-800 bg-emerald-100/70 px-2 py-0.2 rounded-md">
                    {dayCount} {dayCount === 1 ? (language === 'sw' ? 'siku' : 'day') : (language === 'sw' ? 'siku' : 'days')}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-xl transition-colors cursor-pointer"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* ========================================================= */}
        {/* MODAL BODY (2-COLUMN ON DESKTOP) */}
        {/* ========================================================= */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-slate-100">
          {/* LEFT COLUMN: PRESET SELECTORS (5 cols) */}
          <div className="md:col-span-5 p-4 sm:p-5 space-y-4 bg-slate-50/60 overflow-y-auto max-h-[60vh] md:max-h-none">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">
                {language === 'sw' ? 'Vipindi Vilivyo Tayari' : 'Standard Period Presets'}
              </span>
              <span className="text-[10px] text-slate-400 font-medium">Click to select</span>
            </div>

            <div className="space-y-3.5">
              {presetGroups.map((group, gIdx) => (
                <div key={gIdx} className="space-y-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block px-1">
                    {group.title}
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {group.items.map(preset => {
                      const isSelected = activePresetId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => handleSelectPreset(preset)}
                          className={`p-2.5 rounded-xl text-left transition-all cursor-pointer flex flex-col justify-between border ${
                            isSelected
                              ? 'bg-[#0B3B24] text-white border-[#0B3B24] shadow-xs'
                              : 'bg-white hover:bg-slate-100/90 text-slate-700 border-slate-200/80 hover:border-slate-300'
                          }`}
                        >
                          <div className="flex items-center justify-between w-full">
                            <span className="font-bold text-xs">
                              {language === 'sw' ? preset.labelSw : preset.label}
                            </span>
                            {isSelected && <Check className="w-3.5 h-3.5 text-emerald-300 flex-shrink-0" />}
                          </div>
                          <span
                            className={`text-[10px] font-mono mt-1 ${
                              isSelected ? 'text-emerald-200/80' : 'text-slate-400'
                            }`}
                          >
                            {preset.start === preset.end ? preset.start : `${preset.start.slice(5)} → ${preset.end.slice(5)}`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* RIGHT COLUMN: CUSTOM START & END DATE INPUTS & LIVE PREVIEW (7 cols) */}
          <div className="md:col-span-7 p-5 sm:p-6 space-y-6">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">
                {language === 'sw' ? 'Dirisha la Tarehe Maalum' : 'Specific Date Range Window'}
              </span>
              <span className="text-xs font-mono font-bold text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-lg border border-emerald-200">
                {dayCount} {dayCount === 1 ? 'Day' : 'Days'} Window
              </span>
            </div>

            {/* DUAL DATE INPUTS */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Start Date */}
              <div className="bg-slate-50/80 rounded-2xl p-4 border border-slate-200/90 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black uppercase text-slate-500 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#0B3B24]" />
                    <span>{language === 'sw' ? 'Kuanzia Tarehe:' : 'Start Date (From):'}</span>
                  </label>
                  <span className="text-[11px] font-bold text-slate-500 font-mono">00:00:00 EAT</span>
                </div>

                <input
                  type="date"
                  value={draftStart}
                  onChange={e => handleStartChange(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm font-bold text-slate-900 focus:outline-none focus:border-emerald-600 font-mono shadow-2xs"
                />

                <div className="flex items-center justify-between pt-1 text-[11px]">
                  <span className="text-slate-400 font-medium">{formattedStart}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => shiftDays('start', -1)}
                      className="px-1.5 py-0.5 bg-white border border-slate-200 rounded text-slate-600 hover:bg-slate-100 font-bold"
                      title="Subtract 1 day"
                    >
                      -1d
                    </button>
                    <button
                      type="button"
                      onClick={() => shiftDays('start', 1)}
                      className="px-1.5 py-0.5 bg-white border border-slate-200 rounded text-slate-600 hover:bg-slate-100 font-bold"
                      title="Add 1 day"
                    >
                      +1d
                    </button>
                    <button
                      type="button"
                      onClick={() => shiftDays('start', -7)}
                      className="px-1.5 py-0.5 bg-white border border-slate-200 rounded text-slate-600 hover:bg-slate-100 font-bold"
                      title="Subtract 7 days"
                    >
                      -7d
                    </button>
                  </div>
                </div>
              </div>

              {/* End Date */}
              <div className="bg-slate-50/80 rounded-2xl p-4 border border-slate-200/90 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black uppercase text-slate-500 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#0B3B24]" />
                    <span>{language === 'sw' ? 'Hadi Tarehe:' : 'End Date (To):'}</span>
                  </label>
                  <span className="text-[11px] font-bold text-slate-500 font-mono">23:59:59 EAT</span>
                </div>

                <input
                  type="date"
                  value={draftEnd}
                  onChange={e => handleEndChange(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm font-bold text-slate-900 focus:outline-none focus:border-emerald-600 font-mono shadow-2xs"
                />

                <div className="flex items-center justify-between pt-1 text-[11px]">
                  <span className="text-slate-400 font-medium">{formattedEnd}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => shiftDays('end', -1)}
                      className="px-1.5 py-0.5 bg-white border border-slate-200 rounded text-slate-600 hover:bg-slate-100 font-bold"
                      title="Subtract 1 day"
                    >
                      -1d
                    </button>
                    <button
                      type="button"
                      onClick={() => shiftDays('end', 1)}
                      className="px-1.5 py-0.5 bg-white border border-slate-200 rounded text-slate-600 hover:bg-slate-100 font-bold"
                      title="Add 1 day"
                    >
                      +1d
                    </button>
                    <button
                      type="button"
                      onClick={() => shiftDays('end', 7)}
                      className="px-1.5 py-0.5 bg-white border border-slate-200 rounded text-slate-600 hover:bg-slate-100 font-bold"
                      title="Add 7 days"
                    >
                      +7d
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* ERROR ALERT IF START > END */}
            {isReversed && (
              <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-2xl flex items-center gap-3 text-rose-800 text-xs font-semibold">
                <AlertCircle className="w-5 h-5 text-rose-600 flex-shrink-0" />
                <span>
                  {language === 'sw'
                    ? 'Tarehe ya kuanzia haiwezi kuwa baada ya tarehe ya mwisho. Tafadhali rekebisha tarehe zako.'
                    : 'The Start Date cannot be after the End Date. Please adjust your date boundaries.'}
                </span>
              </div>
            )}

            {/* LIVE PERIOD PREVIEW CARD */}
            <div className="bg-emerald-900 text-white rounded-2xl p-4 sm:p-5 space-y-3 shadow-md">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-wider text-emerald-300">
                  {language === 'sw' ? 'Muhtasari wa Kipindi Kinachochaguliwa' : 'Active Period Calculation Preview'}
                </span>
                <span className="text-xs font-mono font-bold px-2 py-0.5 bg-white/10 rounded-md text-emerald-200">
                  {dayCount} {dayCount === 1 ? 'Day' : 'Days'} Selected
                </span>
              </div>

              <div className="flex items-center gap-3 flex-wrap">
                <div className="text-sm sm:text-base font-black font-mono">
                  {formattedStart || draftStart}
                </div>
                <ArrowRight className="w-4 h-4 text-emerald-400" />
                <div className="text-sm sm:text-base font-black font-mono">
                  {formattedEnd || draftEnd}
                </div>
              </div>

              <p className="text-[11px] text-emerald-100/70 border-t border-white/10 pt-2.5">
                {language === 'sw'
                  ? 'Mauzo yote, gharama za bidhaa (COGS), matumizi na faida halisi kwa kila tawi vitasasishwa kulingana na kipindi hiki.'
                  : 'All branch sales revenue, COGS, operating expenses, and net profit charts will instantly re-aggregate for this custom period.'}
              </p>
            </div>
          </div>
        </div>

        {/* ========================================================= */}
        {/* MODAL FOOTER */}
        {/* ========================================================= */}
        <div className="p-4 sm:p-5 border-t border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-slate-50/80">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetToToday}
              className="px-3.5 py-2 text-xs font-bold text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 rounded-xl transition-colors cursor-pointer flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{language === 'sw' ? 'Weka Upya kwa Leo' : 'Reset to Today'}</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 sm:flex-none px-4 py-2 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
            >
              {language === 'sw' ? 'Ghairi' : 'Cancel'}
            </button>

            <button
              type="button"
              onClick={handleApply}
              disabled={!isValid}
              className={`flex-1 sm:flex-none px-5 py-2 rounded-xl text-xs font-black shadow-md transition-all cursor-pointer flex items-center justify-center gap-2 ${
                isValid
                  ? 'bg-[#0B3B24] hover:bg-[#072B1A] text-white active:scale-95'
                  : 'bg-slate-200 text-slate-400 cursor-not-allowed shadow-none'
              }`}
            >
              <Check className="w-4 h-4" />
              <span>
                {language === 'sw'
                  ? `Tumia Kipindi Hiki (${dayCount} ${dayCount === 1 ? 'Siku' : 'Siku'})`
                  : `Apply Date Range (${dayCount} ${dayCount === 1 ? 'Day' : 'Days'})`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
