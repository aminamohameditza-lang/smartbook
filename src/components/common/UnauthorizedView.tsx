import React, { useEffect } from 'react';
import { useErp } from '../../context/ErpContext';
import { PermissionKey } from '../../types/erp';
import { ALL_PERMISSIONS } from '../../services/staffAuthService';
import { ShieldAlert, ArrowLeft, Lock, Database } from 'lucide-react';

interface UnauthorizedViewProps {
  attemptedPage: string;
  requiredPermission: PermissionKey;
}

export const UnauthorizedView: React.FC<UnauthorizedViewProps> = ({
  attemptedPage,
  requiredPermission
}) => {
  const { currentUser, setCurrentPage, language, addAuditLog, db } = useErp();

  const permObj = ALL_PERMISSIONS.find(p => p.key === requiredPermission);
  const permLabel = language === 'sw' ? permObj?.labelSw : permObj?.labelEn;
  const branchObj = db.branches.find(b => b.id === currentUser?.branchId);

  // Automatically log unauthorized access violation to audit log
  useEffect(() => {
    if (currentUser) {
      addAuditLog(
        'UNAUTHORIZED_ACCESS_BLOCKED',
        'Security',
        attemptedPage,
        `Blocked unauthorized access attempt to [${attemptedPage}] by ${currentUser.name} (${currentUser.role})`
      );
    }
  }, [attemptedPage, currentUser, addAuditLog]);

  const handleReturnToAllowed = () => {
    if (!currentUser) return;
    if (currentUser.role === 'Super Administrator') {
      setCurrentPage('dashboard');
    } else if (currentUser.permissions && currentUser.permissions.length > 0) {
      setCurrentPage(currentUser.permissions[0]);
    } else {
      setCurrentPage('sales');
    }
  };

  return (
    <div className="min-h-[70vh] flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl border border-rose-200/80 shadow-xl max-w-lg w-full p-6 sm:p-8 text-center animate-fade-in relative overflow-hidden">
        {/* Top Warning Banner */}
        <div className="absolute top-0 left-0 right-0 h-2 bg-gradient-to-r from-rose-500 via-amber-500 to-rose-600" />

        <div className="w-16 h-16 rounded-3xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto mb-4 shadow-inner">
          <ShieldAlert className="w-8 h-8" />
        </div>

        <span className="px-3 py-1 rounded-full bg-rose-100 text-rose-800 text-[10px] font-black uppercase tracking-wider">
          403 Access Denied · RBAC Security Shield
        </span>

        <h2 className="text-xl sm:text-2xl font-black text-slate-900 mt-3 tracking-tight">
          {language === 'sw'
            ? 'Ukurasa Huu Umezuiwa kwa Usalama'
            : 'Unauthorized Feature Blocked'}
        </h2>

        <p className="text-xs text-slate-500 mt-2 max-w-md mx-auto leading-relaxed">
          {language === 'sw'
            ? `Akaunti yako haina idhini ya kufikia moduli ya "${permLabel || attemptedPage}". Uthibitishaji wa majukumu ya Supabase RBAC umezima ukurasa huu kwa usalama.`
            : `Your staff account does not have authorization to access "${permLabel || attemptedPage}". Supabase Role-Based Access Control has blocked this feature.`}
        </p>

        {/* Security Diagnostics Box */}
        <div className="mt-5 p-4 bg-slate-50 rounded-2xl border border-slate-200 text-left text-xs space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-400 font-medium">Active Staff:</span>
            <span className="font-bold text-slate-800">{currentUser?.name}</span>
          </div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-400 font-medium">Assigned Role:</span>
            <span className="font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
              {currentUser?.role}
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-400 font-medium">Assigned Branch:</span>
            <span className="font-semibold text-slate-700">
              {branchObj ? branchObj.name : 'Headquarters'}
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-200">
            <span className="text-slate-400 font-medium">Required Permission:</span>
            <span className="font-mono text-emerald-800 font-bold bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
              {requiredPermission}
            </span>
          </div>
        </div>

        {/* Audit Notification */}
        <div className="mt-4 flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
          <Lock className="w-3.5 h-3.5 text-slate-400" />
          <span>Activity recorded to Supabase audit log trail</span>
        </div>

        {/* Action Button */}
        <div className="mt-6 pt-2">
          <button
            type="button"
            onClick={handleReturnToAllowed}
            className="w-full py-3 bg-emerald-700 hover:bg-emerald-800 active:bg-emerald-900 text-white rounded-xl font-bold text-xs shadow-lg shadow-emerald-700/20 flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>
              {language === 'sw'
                ? 'Rudi Kwenye Moduli Yako ya Kazi'
                : 'Return to Authorized Workspace'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
