import React from 'react';
import { useErp } from '../../context/ErpContext';
import { PermissionKey } from '../../types/erp';
import { ALL_PERMISSIONS } from '../../services/staffAuthService';
import { ShieldAlert, ArrowLeft, Lock, CheckCircle, ShieldCheck } from 'lucide-react';

interface UnauthorizedAccessPageProps {
  requestedPage: string;
}

export const UnauthorizedAccessPage: React.FC<UnauthorizedAccessPageProps> = ({ requestedPage }) => {
  const { currentUser, setCurrentPage, language, db } = useErp();

  const userPerms = currentUser?.permissions || [];
  const assignedBranch = db.branches.find(b => b.id === currentUser?.branchId);

  // Find the first allowed page for this user to navigate back safely
  const allowedPerms = ALL_PERMISSIONS.filter(p => userPerms.includes(p.key));
  const fallbackPage = allowedPerms[0]?.key || 'sales';

  const requestedPermObj = ALL_PERMISSIONS.find(p => p.key === requestedPage);
  const requestedLabel = requestedPermObj
    ? (language === 'sw' ? requestedPermObj.labelSw : requestedPermObj.labelEn)
    : requestedPage;

  return (
    <div className="min-h-[70vh] flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl border border-rose-200 shadow-xl max-w-xl w-full p-6 sm:p-8 text-center relative overflow-hidden">
        {/* Top warning ribbon */}
        <div className="absolute top-0 left-0 right-0 h-2 bg-gradient-to-r from-rose-500 via-red-600 to-amber-500" />

        <div className="w-16 h-16 rounded-2xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center mx-auto mb-4 shadow-sm animate-pulse">
          <ShieldAlert className="w-8 h-8" />
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-100 text-rose-800 text-xs font-black uppercase tracking-wider mb-2">
          <Lock className="w-3.5 h-3.5" />
          <span>{language === 'sw' ? 'Ufikiaji Umezuiliwa' : 'Access Restricted by RBAC'}</span>
        </div>

        <h2 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
          {language === 'sw' ? 'Huna Idhini ya Kufikia Sehemu Hii' : 'Unauthorized Feature Access'}
        </h2>

        <p className="text-xs sm:text-sm text-slate-600 mt-2 max-w-md mx-auto leading-relaxed">
          {language === 'sw' ? (
            <>
              Ukurasa wa <strong className="text-slate-900">{requestedLabel}</strong> unahitaji mamlaka ya juu ya kiutawala.
              Akaunti yako imepewa jukumu la <strong className="text-emerald-800">{currentUser?.role}</strong> na
              haijaruhusiwa kufanya mabadiliko au kutazama data hii.
            </>
          ) : (
            <>
              Access to <strong className="text-slate-900">{requestedLabel}</strong> is blocked for your role.
              You are currently authenticated as <strong className="text-emerald-800">{currentUser?.name}</strong> (
              <span className="font-semibold">{currentUser?.role}</span>).
            </>
          )}
        </p>

        {/* Security identity badge */}
        <div className="mt-5 p-4 rounded-2xl bg-slate-50 border border-slate-200 text-left text-xs">
          <div className="flex items-center justify-between pb-2 border-b border-slate-200">
            <span className="text-slate-500 font-semibold">{language === 'sw' ? 'Mtumiaji & Jukumu' : 'Staff Member & Role'}:</span>
            <span className="font-bold text-slate-900">{currentUser?.name} · {currentUser?.role}</span>
          </div>
          <div className="flex items-center justify-between py-2 border-b border-slate-200">
            <span className="text-slate-500 font-semibold">{language === 'sw' ? 'Tawi Linaloruhusiwa' : 'Assigned Branch Isolation'}:</span>
            <span className="font-bold text-emerald-800">{assignedBranch?.name || 'Tawi Maalum (Isolated)'}</span>
          </div>
          <div className="pt-2">
            <span className="text-slate-500 font-semibold block mb-1.5">
              {language === 'sw' ? 'Vipengele Unavyoruhusiwa Kutumia' : 'Your Authorized Features'}:
            </span>
            <div className="flex flex-wrap gap-1.5">
              {allowedPerms.map(p => (
                <span
                  key={p.key}
                  className="px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold flex items-center gap-1"
                >
                  <CheckCircle className="w-3 h-3 text-emerald-600" />
                  {language === 'sw' ? p.labelSw : p.labelEn}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Action button */}
        <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            onClick={() => setCurrentPage(fallbackPage)}
            className="w-full sm:w-auto px-6 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold text-xs shadow-md shadow-emerald-700/20 flex items-center justify-center gap-2 cursor-pointer transition-all"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{language === 'sw' ? 'Rudi Kwenye Sehemu Yako Iliyoidhinishwa' : 'Return to Authorized Workspace'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
