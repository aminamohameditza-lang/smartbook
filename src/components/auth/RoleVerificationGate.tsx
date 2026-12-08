import React, { useState, useEffect, useRef } from 'react';
import { useErp } from '../../context/ErpContext';
import {
  ShieldCheck,
  KeyRound,
  ArrowRight,
  LogOut,
  AlertCircle,
  CheckCircle2,
  Lock,
  Building2,
  UserCheck,
  Eye,
  EyeOff,
  Sparkles,
  Info
} from 'lucide-react';

export const RoleVerificationGate: React.FC = () => {
  const {
    pendingAuthUser,
    verifyRoleAccessCode,
    logout,
    language,
    setLanguage,
    addToast
  } = useErp();

  const [accessCode, setAccessCode] = useState('');
  const [showCode, setShowCode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [attemptsRemaining, setAttemptsRemaining] = useState<number | null>(null);
  const [isLocked, setIsLocked] = useState(false);
  const [lockCountdown, setLockCountdown] = useState(0);

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // Focus the access code input upon rendering
    inputRef.current?.focus();
  }, []);

  // Lockout countdown timer
  useEffect(() => {
    if (lockCountdown <= 0) {
      if (isLocked) setIsLocked(false);
      return;
    }
    const timer = setInterval(() => {
      setLockCountdown(prev => {
        if (prev <= 1) {
          setIsLocked(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [lockCountdown, isLocked]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLocked) return;

    const trimmed = accessCode.trim();
    if (!trimmed) {
      setErrorMsg(
        language === 'sw'
          ? 'Tafadhali weka msimbo wa uthibitisho (Access Code).'
          : 'Please enter your role access code.'
      );
      return;
    }

    setLoading(true);
    setErrorMsg('');

    try {
      const res = await verifyRoleAccessCode(trimmed);
      if (!res.success) {
        if (res.errorCode === 'RATE_LIMITED') {
          setIsLocked(true);
          const seconds = res.retryAfterSeconds || 900;
          setLockCountdown(seconds);
          setErrorMsg(
            language === 'sw'
              ? `Majaribio mengi yasiyo sahihi. Mfumo umefungwa kwa usalama kwa sekunde ${seconds}.`
              : `Too many unsuccessful verification attempts. Locked for ${Math.ceil(seconds / 60)} minutes.`
          );
        } else {
          setErrorMsg(
            res.error ||
              (language === 'sw'
                ? 'Msimbo wa uthibitisho si sahihi. Tafadhali hakiki na ujaribu tena.'
                : 'Invalid access code. Please verify your code and try again.')
          );
          if (res.attemptsRemaining !== undefined) {
            setAttemptsRemaining(res.attemptsRemaining);
          }
        }
      } else {
        // Successful verification! The ErpContext automatically transitions to currentUser & dashboard
        addToast(
          language === 'sw'
            ? `Uthibitisho wa daraja umekamilika: ${res.verifiedRole}`
            : `Security role verified successfully: ${res.verifiedRole}`,
          'success'
        );
      }
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          (language === 'sw'
            ? 'Hitilafu ya uthibitishaji. Tafadhali jaribu tena.'
            : 'Verification error occurred. Please try again.')
      );
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await logout();
      addToast(
        language === 'sw' ? 'Umetoka kwenye mfumo' : 'Signed out successfully',
        'info'
      );
    } catch {
      // Ignored
    }
  };

  const userDisplayName = pendingAuthUser?.name || pendingAuthUser?.email?.split('@')[0] || 'User';
  const userDisplayEmail = pendingAuthUser?.email || '';

  return (
    <div
      className="min-h-screen flex items-center justify-center p-4 sm:p-6 lg:p-8 relative overflow-hidden font-sans select-none"
      style={{
        background: 'linear-gradient(145deg, #E8F5EF 0%, #F4FAF7 45%, #E3F2EB 100%)'
      }}
    >
      {/* Background Decorative Pattern */}
      <div
        className="absolute inset-0 pointer-events-none opacity-40"
        style={{
          backgroundImage: `radial-gradient(#005B3A 0.75px, transparent 0.75px), radial-gradient(#10B981 0.75px, #E8F5EF 0.75px)`,
          backgroundSize: '30px 30px',
          backgroundPosition: '0 0, 15px 15px'
        }}
      />
      <div className="absolute top-0 right-1/4 w-96 h-96 bg-emerald-300/20 rounded-full blur-3xl pointer-events-none -translate-y-1/2" />
      <div className="absolute bottom-0 left-1/4 w-96 h-96 bg-teal-200/30 rounded-full blur-3xl pointer-events-none translate-y-1/2" />

      {/* Main Verification Card */}
      <div className="w-full max-w-xl bg-white rounded-3xl sm:rounded-[32px] shadow-2xl shadow-emerald-950/10 border border-emerald-100/90 overflow-hidden relative z-10 p-6 sm:p-10">
        
        {/* Top Header: Brand + Language Switcher */}
        <div className="flex items-center justify-between pb-5 mb-6 border-b border-emerald-50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#005B3A] to-[#007044] flex items-center justify-center text-white shadow-md shadow-emerald-950/10">
              <Building2 className="w-5 h-5 text-emerald-200" />
            </div>
            <div>
              <span className="font-black text-slate-900 text-lg leading-tight block">milemarket</span>
              <span className="text-[10px] text-emerald-700 font-bold uppercase tracking-wider block">Security Gateway</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center bg-[#E8F5EF] p-0.5 rounded-xl text-xs font-bold border border-emerald-200/60">
              <button
                type="button"
                onClick={() => setLanguage('en')}
                className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer text-[11px] font-bold ${
                  language === 'en'
                    ? 'bg-[#005B3A] text-white shadow-xs'
                    : 'text-emerald-900/80 hover:text-emerald-950'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLanguage('sw')}
                className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer text-[11px] font-bold ${
                  language === 'sw'
                    ? 'bg-[#005B3A] text-white shadow-xs'
                    : 'text-emerald-900/80 hover:text-emerald-950'
                }`}
              >
                SW
              </button>
            </div>
          </div>
        </div>

        {/* Shield Emblem & Title */}
        <div className="text-center space-y-3 mb-6">
          <div className="w-16 h-16 rounded-3xl bg-gradient-to-br from-[#00472D] to-[#006E45] text-white flex items-center justify-center shadow-lg shadow-emerald-950/15 mx-auto relative">
            <ShieldCheck className="w-8 h-8 text-emerald-300" />
            <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-emerald-500 text-white flex items-center justify-center border-2 border-white shadow-xs">
              <KeyRound className="w-3.5 h-3.5" />
            </div>
          </div>

          <div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100 text-emerald-900 text-xs font-extrabold tracking-wide uppercase">
              <Lock className="w-3 h-3 text-emerald-700" />
              {language === 'sw' ? 'Tabaka la Pili la Usalama' : 'Second Security Layer'}
            </span>
            <h2 className="text-2xl font-black text-slate-900 tracking-tight mt-2">
              {language === 'sw' ? 'Uthibitisho wa Msimbo wa Cheo' : 'Role Verification Gate'}
            </h2>
            <p className="text-xs text-slate-600 mt-1 max-w-md mx-auto leading-relaxed">
              {language === 'sw'
                ? 'Weka msimbo wako maalum wa uthibitisho ili kuamua mamlaka na kuingia kwenye mfumo.'
                : 'Enter your assigned security access code to verify your role and enter the system.'}
            </p>
          </div>
        </div>

        {/* Authenticated User Badge */}
        <div className="mb-6 p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center flex-shrink-0 font-black text-sm">
              <UserCheck className="w-5 h-5 text-emerald-700" />
            </div>
            <div className="min-w-0">
              <div className="font-bold text-slate-900 text-xs truncate">
                {userDisplayName}
              </div>
              <div className="text-[11px] text-slate-500 font-mono truncate">
                {userDisplayEmail}
              </div>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold tracking-wide uppercase flex-shrink-0">
            {language === 'sw' ? 'Imethibitishwa' : 'Credential Verified'}
          </span>
        </div>

        {/* Security Warning / Alert */}
        {errorMsg && (
          <div className="mb-5 p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-start gap-2.5 animate-shake">
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-red-600" />
            <div className="flex-1 space-y-1">
              <div className="font-medium leading-relaxed">{errorMsg}</div>
              {attemptsRemaining !== null && attemptsRemaining > 0 && !isLocked && (
                <div className="text-[11px] text-red-600 font-semibold">
                  {language === 'sw'
                    ? `Umebakiza majaribio ${attemptsRemaining} kabla ya kufungwa.`
                    : `${attemptsRemaining} verification attempt${attemptsRemaining === 1 ? '' : 's'} remaining.`}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Lockout Notice */}
        {isLocked && (
          <div className="mb-5 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-600 flex-shrink-0" />
            <div>
              <span className="font-bold">
                {language === 'sw' ? 'Ulinzi Umewashwa: ' : 'Security Lockout: '}
              </span>
              <span>
                {language === 'sw'
                  ? `Subiri sekunde ${lockCountdown} kabla ya kujaribu tena.`
                  : `Please wait ${lockCountdown} seconds before retrying.`}
              </span>
            </div>
          </div>
        )}

        {/* Verification Form */}
        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label className="block text-xs font-bold text-slate-800 mb-1.5 uppercase tracking-wider">
              {language === 'sw' ? 'Msimbo wa Ufikiaji (Access Code)' : 'Security Access Code'}
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                <KeyRound className="w-4 h-4 text-emerald-700" />
              </div>
              <input
                ref={inputRef}
                type={showCode ? 'text' : 'password'}
                value={accessCode}
                onChange={e => {
                  setAccessCode(e.target.value);
                  setErrorMsg('');
                }}
                disabled={loading || isLocked}
                placeholder={language === 'sw' ? 'Mfano: ADMIN-2026-NEXUS au STAFF-2026-NEXUS' : 'e.g. ADMIN-2026-NEXUS or STAFF-2026-NEXUS'}
                className="w-full pl-10 pr-12 py-3.5 bg-slate-50/80 hover:bg-slate-50 focus:bg-white border border-slate-200 focus:border-emerald-600 rounded-2xl text-slate-900 font-mono font-bold tracking-wider text-sm transition-all focus:ring-4 focus:ring-emerald-500/10 outline-none disabled:opacity-50"
                autoComplete="off"
                spellCheck="false"
              />
              <button
                type="button"
                onClick={() => setShowCode(!showCode)}
                disabled={loading || isLocked}
                className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer"
                title={showCode ? 'Hide Code' : 'Show Code'}
              >
                {showCode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className="text-[11px] text-slate-500 mt-2 flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
              <span>
                {language === 'sw'
                  ? 'Msimbo huu huamua kama utaingia kama Super Admin au Mfanyakazi (Staff).'
                  : 'Your access code cryptographically verifies your administrative or staff permissions.'}
              </span>
            </p>
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={loading || isLocked}
            className="w-full py-3.5 px-5 bg-gradient-to-r from-[#005B3A] to-[#007A4D] hover:from-[#004D2E] hover:to-[#006E45] text-white font-extrabold rounded-2xl shadow-lg shadow-emerald-950/15 hover:shadow-xl transition-all cursor-pointer flex items-center justify-center gap-2 text-sm disabled:opacity-50"
          >
            {loading ? (
              <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : (
              <>
                <span>{language === 'sw' ? 'Thibitisha na Uendelee' : 'Verify & Continue'}</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        {/* Bottom Options: Logout / Cancel */}
        <div className="mt-6 pt-5 border-t border-slate-100 flex items-center justify-between text-xs">
          <div className="text-slate-500 text-[11px]">
            {language === 'sw' ? 'Sio wewe au unataka kuondoka?' : 'Not you or wish to cancel?'}
          </div>
          <button
            type="button"
            onClick={handleLogout}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-red-600 hover:text-red-700 hover:bg-red-50 font-bold transition-all cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{language === 'sw' ? 'Ondoka (Logout)' : 'Logout'}</span>
          </button>
        </div>

      </div>
    </div>
  );
};
