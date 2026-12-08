import React, { useState } from 'react';
import { useErp } from '../../context/ErpContext';
import { Shield, Lock, Eye, EyeOff, Check, AlertCircle, ArrowRight, KeyRound } from 'lucide-react';

export const ForceChangePasswordModal: React.FC = () => {
  const { currentUser, completeFirstPasswordChange, language } = useErp();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!currentUser || !currentUser.mustChangePassword) {
    return null;
  }

  const isLengthValid = newPassword.length >= 6;
  const isMatch = newPassword.length > 0 && newPassword === confirmPassword;
  const hasMixedChars = /[0-9]/.test(newPassword) && /[a-zA-Z]/.test(newPassword);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!newPassword || newPassword.length < 6) {
      setErrorMsg(
        language === 'sw'
          ? 'Nenosiri jipya lazima liwe na angalau herufi 6.'
          : 'New password must be at least 6 characters long.'
      );
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMsg(
        language === 'sw'
          ? 'Nenosiri jipya na uthibitisho havilingani.'
          : 'New password and confirmation password do not match.'
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await completeFirstPasswordChange(newPassword);
      if (!res.success) {
        setErrorMsg(res.error || (language === 'sw' ? 'Hitilafu ya kubadilisha nenosiri' : 'Failed to update password'));
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'An error occurred while updating password');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fadeIn">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200/80 max-w-lg w-full overflow-hidden">
        {/* Header Banner */}
        <div className="bg-gradient-to-r from-emerald-800 to-teal-900 p-6 sm:p-7 text-white relative">
          <div className="w-14 h-14 rounded-2xl bg-white/10 backdrop-blur-md flex items-center justify-center text-white mb-3 shadow-inner">
            <KeyRound className="w-7 h-7 text-emerald-300" />
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-200 text-xs font-bold uppercase tracking-wider mb-2 border border-emerald-400/30">
            <Shield className="w-3.5 h-3.5" />
            {language === 'sw' ? 'Usalama wa Mfumo (RBAC)' : 'Enterprise Security Enforcement'}
          </span>
          <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white">
            {language === 'sw' ? 'Badilisha Nenosiri la Kwanza' : 'Mandatory First-Time Password Change'}
          </h2>
          <p className="text-xs sm:text-sm text-emerald-100/90 mt-1 leading-relaxed">
            {language === 'sw'
              ? `Hujambo ${currentUser.name}! Umepewa nenosiri la muda na Msimamizi Mkuu. Kwa usalama wa akaunti yako, tafadhali tengeneza nenosiri jipya la siri kabla ya kuingia kwenye mfumo.`
              : `Hello ${currentUser.name}! You are logging in with a temporary password assigned by your Super Administrator. You must set a permanent secure password before accessing the system.`}
          </p>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 sm:p-7 space-y-4">
          {errorMsg && (
            <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 flex items-start gap-3 text-rose-700 text-xs sm:text-sm font-semibold">
              <AlertCircle className="w-5 h-5 flex-shrink-0 text-rose-600 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Current Temporary Password */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              {language === 'sw' ? 'Nenosiri la Muda (Ulipopewa)' : 'Current Temporary Password'}
            </label>
            <div className="relative">
              <input
                type={showCurrent ? 'text' : 'password'}
                value={currentPassword}
                onChange={e => setCurrentPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-slate-900 text-sm font-medium focus:bg-white focus:border-[#005B3A] focus:ring-2 focus:ring-[#005B3A]/20 transition-all outline-none pr-11"
              />
              <button
                type="button"
                onClick={() => setShowCurrent(!showCurrent)}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
              >
                {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* New Secure Password */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              {language === 'sw' ? 'Nenosiri Jipya la Kudumu' : 'New Permanent Password'}
            </label>
            <div className="relative">
              <input
                type={showNew ? 'text' : 'password'}
                value={newPassword}
                onChange={e => setNewPassword(e.target.value)}
                placeholder="••••••••"
                required
                className="w-full px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-slate-900 text-sm font-medium focus:bg-white focus:border-[#005B3A] focus:ring-2 focus:ring-[#005B3A]/20 transition-all outline-none pr-11"
              />
              <button
                type="button"
                onClick={() => setShowNew(!showNew)}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
              >
                {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {/* Validation Checklist */}
            <div className="mt-2 flex flex-wrap gap-2 text-[11px] font-bold">
              <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full ${isLengthValid ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}>
                <Check className={`w-3 h-3 ${isLengthValid ? 'text-emerald-700' : 'text-slate-400'}`} />
                {language === 'sw' ? 'Angalau herufi 6' : 'At least 6 characters'}
              </span>
              <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full ${hasMixedChars ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}>
                <Check className={`w-3 h-3 ${hasMixedChars ? 'text-emerald-700' : 'text-slate-400'}`} />
                {language === 'sw' ? 'Herufi na namba' : 'Letters & numbers'}
              </span>
            </div>
          </div>

          {/* Confirm Password */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              {language === 'sw' ? 'Thibitisha Nenosiri Jipya' : 'Confirm New Password'}
            </label>
            <div className="relative">
              <input
                type={showConfirm ? 'text' : 'password'}
                value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                required
                className="w-full px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-slate-900 text-sm font-medium focus:bg-white focus:border-[#005B3A] focus:ring-2 focus:ring-[#005B3A]/20 transition-all outline-none pr-11"
              />
              <button
                type="button"
                onClick={() => setShowConfirm(!showConfirm)}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
              >
                {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {confirmPassword.length > 0 && (
              <p className={`text-[11px] font-bold mt-1.5 ${isMatch ? 'text-emerald-700' : 'text-rose-600'}`}>
                {isMatch
                  ? (language === 'sw' ? '✓ Nenosiri linalingana' : '✓ Passwords match')
                  : (language === 'sw' ? '✕ Nenosiri halilingani' : '✕ Passwords do not match')}
              </p>
            )}
          </div>

          {/* Submit Button */}
          <div className="pt-2">
            <button
              type="submit"
              disabled={isSubmitting || !isLengthValid || !isMatch}
              className="w-full py-3.5 px-6 rounded-2xl bg-[#005B3A] text-white font-black text-sm tracking-wide shadow-md hover:bg-[#00482E] active:scale-[0.98] transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {isSubmitting ? (
                <span>{language === 'sw' ? 'Inahifadhi...' : 'Updating password...'}</span>
              ) : (
                <>
                  <span>{language === 'sw' ? 'Hifadhi Nenosiri na Uingie' : 'Set Password & Access System'}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
