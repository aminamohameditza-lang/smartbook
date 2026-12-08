import React, { useState } from 'react';
import { useErp } from '../../context/ErpContext';
import {
  exportTableToPdf,
  PdfTableColumn,
  PdfSummaryCard
} from '../../utils/pdfExport';
import {
  FileText,
  Download,
  X,
  Check,
  LayoutTemplate,
  Sliders,
  Sparkles,
  Printer
} from 'lucide-react';

export interface PdfExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  defaultSubtitle?: string;
  defaultFilename?: string;
  availableColumns: PdfTableColumn[];
  data: Record<string, any>[];
  summaryCards?: PdfSummaryCard[];
  notes?: string[];
  defaultOrientation?: 'portrait' | 'landscape';
}

export const PdfExportModal: React.FC<PdfExportModalProps> = ({
  isOpen,
  onClose,
  title,
  defaultSubtitle,
  defaultFilename,
  availableColumns,
  data,
  summaryCards,
  notes,
  defaultOrientation = 'portrait'
}) => {
  const { currentUser, db, activeBranchId, language, addToast } = useErp();

  const [docTitle, setDocTitle] = useState(title);
  const [docSubtitle, setDocSubtitle] = useState(defaultSubtitle || '');
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>(defaultOrientation);
  const [selectedColumnKeys, setSelectedColumnKeys] = useState<string[]>(
    availableColumns.map(c => c.dataKey)
  );
  const [includeSummary, setIncludeSummary] = useState<boolean>(true);
  const [isExporting, setIsExporting] = useState<boolean>(false);

  if (!isOpen) return null;

  const activeBranch = db.branches.find(b => b.id === activeBranchId);
  const branchName = activeBranch ? activeBranch.name : 'All Consolidated Branches';

  const toggleColumn = (dataKey: string) => {
    setSelectedColumnKeys(prev => {
      if (prev.includes(dataKey)) {
        if (prev.length <= 1) {
          addToast(
            language === 'sw' ? 'Lazima uchague angalau safu wima moja' : 'At least one column must be selected',
            'warning'
          );
          return prev;
        }
        return prev.filter(k => k !== dataKey);
      } else {
        return [...prev, dataKey];
      }
    });
  };

  const handleSelectAllColumns = () => {
    setSelectedColumnKeys(availableColumns.map(c => c.dataKey));
  };

  const handleExport = () => {
    setIsExporting(true);
    try {
      const activeCols = availableColumns.filter(c => selectedColumnKeys.includes(c.dataKey));

      exportTableToPdf({
        title: docTitle,
        subtitle: docSubtitle,
        filename: defaultFilename,
        orientation,
        branchName,
        userName: currentUser?.name || 'Administrator',
        businessName: db.settings.businessName || 'milemarket',
        summaryCards: includeSummary ? summaryCards : undefined,
        columns: activeCols,
        data,
        notes
      });

      addToast(
        language === 'sw'
          ? 'Ripoti ya PDF imetengenezwa na kupakuliwa kikamilifu!'
          : 'Professional PDF report generated and downloaded successfully!',
        'success'
      );
      onClose();
    } catch (err: any) {
      console.error('PDF export error:', err);
      addToast(
        language === 'sw' ? 'Hitilafu imetokea wakati wa kutengeneza PDF' : 'Error generating PDF document',
        'error'
      );
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fade-in"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-xl overflow-hidden border border-slate-200 flex flex-col my-auto animate-scale-up">
        {/* Header */}
        <div className="px-5 py-4 bg-emerald-950 text-white flex items-center justify-between border-b border-emerald-900">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-300 flex items-center justify-center border border-emerald-500/30">
              <FileText className="w-5 h-5 text-emerald-300" />
            </div>
            <div>
              <h2 className="text-base font-black tracking-tight leading-tight">
                {language === 'sw' ? 'Pakua Ripoti ya PDF ya Kitaalamu' : 'Export Professional PDF Document'}
              </h2>
              <p className="text-[11px] text-emerald-200/80 font-medium">
                {language === 'sw' ? 'Mtindo wa chapa ya milemarket · Smart Business · Muundo wa Vector wa Ubora wa Juu' : 'milemarket · Smart Business · High-Quality Vector Format'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
          {/* Document Title & Subtitle */}
          <div className="space-y-3">
            <div>
              <label className="block text-slate-700 font-bold mb-1">
                {language === 'sw' ? 'Kichwa cha Ripoti (Report Title)' : 'Document Report Title'}
              </label>
              <input
                type="text"
                value={docTitle}
                onChange={e => setDocTitle(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#005B3A]/30 focus:border-[#005B3A]"
              />
            </div>

            <div>
              <label className="block text-slate-700 font-bold mb-1">
                {language === 'sw' ? 'Maelezo Madogo / Upeo (Subtitle / Scope)' : 'Subtitle / Scope Description'}
              </label>
              <input
                type="text"
                value={docSubtitle}
                onChange={e => setDocSubtitle(e.target.value)}
                placeholder="e.g. Filtered by active branch and current fiscal month"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#005B3A]/30 focus:border-[#005B3A]"
              />
            </div>
          </div>

          {/* Orientation & Summary Options */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block text-slate-700 font-bold mb-1.5">
                {language === 'sw' ? 'Mwelekeo wa Karatasi (Orientation)' : 'Page Orientation'}
              </label>
              <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1 rounded-xl border border-slate-200">
                <button
                  type="button"
                  onClick={() => setOrientation('portrait')}
                  className={`py-2 px-3 rounded-lg font-bold text-center transition-all cursor-pointer ${
                    orientation === 'portrait'
                      ? 'bg-white text-[#005B3A] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Portrait (A4)
                </button>
                <button
                  type="button"
                  onClick={() => setOrientation('landscape')}
                  className={`py-2 px-3 rounded-lg font-bold text-center transition-all cursor-pointer ${
                    orientation === 'landscape'
                      ? 'bg-white text-[#005B3A] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Landscape (Wide)
                </button>
              </div>
            </div>

            <div>
              <label className="block text-slate-700 font-bold mb-1.5">
                {language === 'sw' ? 'Muhtasari wa Takwimu' : 'Executive Metric Cards'}
              </label>
              <button
                type="button"
                onClick={() => setIncludeSummary(!includeSummary)}
                className={`w-full py-2 px-3 rounded-xl border font-bold flex items-center justify-between transition-colors cursor-pointer ${
                  includeSummary
                    ? 'bg-[#E8F5EF] text-[#005B3A] border-emerald-300'
                    : 'bg-white text-slate-600 border-slate-300'
                }`}
              >
                <span>{includeSummary ? 'Include KPI Cards' : 'Omit KPI Cards'}</span>
                <span className={`w-5 h-5 rounded-full flex items-center justify-center ${includeSummary ? 'bg-[#005B3A] text-white' : 'bg-slate-200 text-slate-500'}`}>
                  {includeSummary ? <Check className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5" />}
                </span>
              </button>
            </div>
          </div>

          {/* Column Selection */}
          <div className="pt-2">
            <div className="flex items-center justify-between mb-2">
              <label className="text-slate-800 font-bold flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-[#005B3A]" />
                <span>{language === 'sw' ? 'Chagua Safu Wima za Kuweka kwenye PDF' : 'Select Columns to Include'}</span>
              </label>
              <button
                type="button"
                onClick={handleSelectAllColumns}
                className="text-[11px] text-emerald-800 font-bold hover:underline cursor-pointer"
              >
                Select All ({availableColumns.length})
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 bg-slate-50 p-3 rounded-2xl border border-slate-200 max-h-40 overflow-y-auto">
              {availableColumns.map(col => {
                const isSelected = selectedColumnKeys.includes(col.dataKey);
                return (
                  <button
                    key={col.dataKey}
                    type="button"
                    onClick={() => toggleColumn(col.dataKey)}
                    className={`flex items-center gap-2 p-2 rounded-xl text-left font-semibold text-[11px] transition-colors border cursor-pointer ${
                      isSelected
                        ? 'bg-white text-[#005B3A] border-emerald-300 shadow-2xs'
                        : 'bg-slate-100/70 text-slate-400 border-transparent hover:bg-slate-200/50'
                    }`}
                  >
                    <span className={`w-4 h-4 rounded-md flex items-center justify-center flex-shrink-0 ${
                      isSelected ? 'bg-[#005B3A] text-white' : 'border border-slate-300'
                    }`}>
                      {isSelected && <Check className="w-3 h-3" />}
                    </span>
                    <span className="truncate">{col.header}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Document Preview Badge */}
          <div className="bg-[#E8F5EF] border border-emerald-200/80 rounded-2xl p-3.5 flex items-center justify-between text-[11px] text-[#005B3A]">
            <div className="flex items-center gap-2.5">
              <Sparkles className="w-4 h-4 text-emerald-700 flex-shrink-0" />
              <div>
                <span className="font-bold">Ready to Export: </span>
                <span className="font-semibold">{data.length} records</span> ·{' '}
                <span>{selectedColumnKeys.length} columns</span> ·{' '}
                <span>{orientation.toUpperCase()} layout</span>
              </div>
            </div>
            <span className="font-mono text-[10px] bg-white px-2 py-0.5 rounded-full border border-emerald-200">
              A4 Vector
            </span>
          </div>
        </div>

        {/* Modal Actions */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl border border-slate-300 hover:bg-slate-100 font-bold text-slate-700 transition-colors cursor-pointer"
          >
            {language === 'sw' ? 'Ghairi' : 'Cancel'}
          </button>

          <button
            type="button"
            onClick={handleExport}
            disabled={isExporting}
            className="px-5 py-2.5 rounded-xl bg-[#005B3A] hover:bg-[#004D2E] active:bg-[#003D24] text-white font-bold flex items-center gap-2 shadow-sm transition-all cursor-pointer disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            <span>
              {isExporting
                ? (language === 'sw' ? 'Inatengeneza...' : 'Generating PDF...')
                : (language === 'sw' ? 'Pakua PDF Sasa' : 'Download PDF Document')}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
