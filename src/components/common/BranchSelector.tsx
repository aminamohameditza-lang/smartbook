import React, { useState, useRef, useEffect } from 'react';
import { useErp } from '../../context/ErpContext';
import { Building2, ChevronDown, Check, Globe } from 'lucide-react';

export const BranchSelector: React.FC = () => {
  const { db, activeBranchId, setActiveBranchId, currentUser, language } = useErp();
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const isSuperAdmin = currentUser?.role === 'Super Administrator';

  // If user is not Super Admin, lock them strictly to their assigned branch with a non-interactive locked badge
  if (!isSuperAdmin) {
    const staffBranch = db.branches.find(b => b.id === currentUser?.branchId) || {
      name: language === 'sw' ? 'Tawi Lako' : 'Assigned Branch',
      code: 'MAIN'
    };
    return (
      <div
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100/90 border border-slate-200/80 text-xs font-bold text-slate-700 min-h-[38px] shadow-2xs select-none"
        title={language === 'sw' ? `Tawi lako: ${staffBranch.name} (Kizuizi cha Tawi Kinafanya Kazi)` : `Assigned Branch: ${staffBranch.name} (Branch Isolation Active)`}
      >
        <Building2 className="w-4 h-4 text-[#0B3B24] flex-shrink-0" />
        <span className="truncate max-w-[120px] sm:max-w-[160px] font-black">{staffBranch.name}</span>
        <span className="px-1.5 py-0.5 rounded text-[9px] font-black tracking-wider uppercase bg-emerald-100 text-emerald-800 border border-emerald-200">
          {language === 'sw' ? 'LIMEKABIDHIWA' : 'LOCKED'}
        </span>
      </div>
    );
  }

  const currentBranch = activeBranchId === 'all'
    ? { name: language === 'sw' ? 'Matawi Yote' : 'All Branches', code: 'ALL' }
    : db.branches.find(b => b.id === activeBranchId) || { name: 'Select Branch', code: '' };

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div className="relative inline-block" ref={dropdownRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white border border-slate-200/80 shadow-xs hover:border-[#0B3B24]/30 hover:bg-slate-50/50 transition-all cursor-pointer min-h-[38px]"
        title={currentBranch.name}
        aria-label="Switch Branch"
      >
        <div className="w-6 h-6 rounded-lg bg-emerald-50 text-[#0B3B24] flex items-center justify-center flex-shrink-0">
          {activeBranchId === 'all' ? <Globe className="w-4 h-4" /> : <Building2 className="w-4 h-4" />}
        </div>
        <ChevronDown className={`w-3.5 h-3.5 text-slate-500 transition-transform duration-200 flex-shrink-0 ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {isOpen && (
        <div className="absolute left-1/2 -translate-x-1/2 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-2xl bg-white shadow-2xl border border-slate-200/90 py-2 z-50 animate-in fade-in zoom-in-95 duration-150">
          <div className="px-3 py-1.5 border-b border-slate-100 mb-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {language === 'sw' ? 'Chagua Tawi' : 'Switch Operational Branch'}
            </p>
          </div>

          <div className="max-h-60 overflow-y-auto px-1 space-y-0.5">
            {isSuperAdmin && (
              <button
                onClick={() => {
                  setActiveBranchId('all');
                  setIsOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                  activeBranchId === 'all'
                    ? 'bg-[#0B3B24] text-white shadow-xs'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Globe className={`w-4 h-4 ${activeBranchId === 'all' ? 'text-emerald-300' : 'text-slate-500'}`} />
                  <span>{language === 'sw' ? 'Matawi Yote' : 'All Branches'}</span>
                </div>
                {activeBranchId === 'all' && <Check className="w-4 h-4 text-emerald-300" />}
              </button>
            )}

            {db.branches.map(branch => {
              const isActive = activeBranchId === branch.id;
              const isAllowed = isSuperAdmin || currentUser?.branchId === branch.id;
              if (!isAllowed) return null;

              return (
                <button
                  key={branch.id}
                  onClick={() => {
                    setActiveBranchId(branch.id);
                    setIsOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                    isActive
                      ? 'bg-[#0B3B24] text-white shadow-xs'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Building2 className={`w-4 h-4 flex-shrink-0 ${isActive ? 'text-emerald-300' : 'text-slate-500'}`} />
                    <div className="text-left truncate">
                      <div className="truncate font-black">{branch.name}</div>
                      <div className={`text-[10px] font-medium truncate ${isActive ? 'text-emerald-200' : 'text-slate-400'}`}>
                        {branch.code} • {branch.city}
                      </div>
                    </div>
                  </div>
                  {isActive && <Check className="w-4 h-4 text-emerald-300 flex-shrink-0 ml-2" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
