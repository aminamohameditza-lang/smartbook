import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useErp } from '../../context/ErpContext';
import {
  logAuthState,
  subscribeToAuthDiagnostics,
  isDevDiagnosticEnabled,
  SupabaseAuthDiagnosticLog
} from '../../services/authDiagnostic';
import { apiClient, ApiError } from '../../services/apiClient';
import {
  getCorrectedEmailDomain,
  clearDeviceAuthCache,
  resetAuthRateLimit,
  requestSmsReset,
  verifySmsOtpReset
} from '../../services/staffAuthService';
import { getFirebaseAuth, isSignInWithEmailLink } from '../../firebase';
import firebaseConfig from '../../../firebase-applet-config.json';
import {
  Building2,
  Lock,
  Mail,
  Phone,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  Globe,
  KeyRound,
  Database,
  Sparkles,
  Users,
  UserPlus,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  UserCheck,
  Store,
  MapPin,
  Check,
  X,
  FileCheck2,
  RefreshCw,
  Zap,
  BadgeCheck,
  Receipt,
  Clock,
  Send,
  AlertTriangle,
  Smartphone,
  MessageSquare
} from 'lucide-react';

const sanitizeErrorMessage = (rawError: any, lang: string): string => {
  if (!rawError) return '';
  const msg = typeof rawError === 'string' ? rawError : rawError?.message || '';
  const lower = msg.toLowerCase();

  // Strip technical backend, database, PostgREST, SQL, and API key errors
  if (
    lower.includes('supabase') ||
    lower.includes('postgres') ||
    lower.includes('pgrst') ||
    lower.includes('relation') ||
    lower.includes('column') ||
    lower.includes('table') ||
    lower.includes('apikey') ||
    lower.includes('api key') ||
    lower.includes('jwt') ||
    lower.includes('fetch failed') ||
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('internal server error') ||
    lower.includes('500') ||
    lower.includes('status code')
  ) {
    return lang === 'sw'
      ? 'Kuna hitilafu ya mawasiliano na seva. Tafadhali jaribu tena baada ya muda mfupi.'
      : 'Service is temporarily unable to process this request. Please try again in a moment.';
  }

  return msg;
};

export const LoginScreen: React.FC = () => {
  const { login, lastAuthError, clearAuthError, registerUser, resetPassword, loginWithGoogle, sendEmailLink, completeEmailLink, language, setLanguage, addToast, currentUser } = useErp();

  // Mode: 'login' | 'register' | 'forgot' | 'reset-password' | 'email-link' | 'email-link-confirm'
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'forgot' | 'reset-password' | 'email-link' | 'email-link-confirm'>('login');

  // Login Form State
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // Register Form State
  const [regFullName, setRegFullName] = useState('');
  const [regBusinessName, setRegBusinessName] = useState('');
  const [regPhone, setRegPhone] = useState('+255 ');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [regCountry, setRegCountry] = useState('Tanzania');
  const [regAcceptTerms, setRegAcceptTerms] = useState(false);
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [showRegConfirmPassword, setShowRegConfirmPassword] = useState(false);

  // Forgot Password State
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotSuccess, setForgotSuccess] = useState(false);
  const [directResetToken, setDirectResetToken] = useState<string | null>(null);
  const [directResetUrl, setDirectResetUrl] = useState<string | null>(null);
  const [isSimulatedEmail, setIsSimulatedEmail] = useState(false);
  const [forgotAccountNotFound, setForgotAccountNotFound] = useState(false);
  const [smsResetPhoneMasked, setSmsResetPhoneMasked] = useState<string | null>(null);
  const [isRequestingSms, setIsRequestingSms] = useState(false);
  const [smsOtpInput, setSmsOtpInput] = useState('');
  const [smsOtpMode, setSmsOtpMode] = useState(false);
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);

  // Email Verification State
  const [verifyToken, setVerifyToken] = useState('');
  const [verifyStatus, setVerifyStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [verifyError, setVerifyError] = useState('');
  const [verifySuccessMsg, setVerifySuccessMsg] = useState('');
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);

  // Password Reset Link State
  const [resetToken, setResetToken] = useState('');
  const [resetTokenStatus, setResetTokenStatus] = useState<'idle' | 'validating' | 'valid' | 'invalid'>('idle');
  const [resetTokenError, setResetTokenError] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmNewPassword, setShowConfirmNewPassword] = useState(false);
  const [resetSuccess, setResetSuccess] = useState(false);

  // Passwordless Email Link State
  const [emailLinkInput, setEmailLinkInput] = useState('');
  const [emailLinkSent, setEmailLinkSent] = useState(false);

  // Common UI State
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [showResendConfirm, setShowResendConfirm] = useState(false);
  const [resendingEmail, setResendingEmail] = useState(false);

  // 1. URL Query Parameter & Firebase Email Link Listener
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const href = window.location.href || '';
    if ((href.includes('oobCode=') || href.includes('apiKey=')) && isSignInWithEmailLink(getFirebaseAuth(), href)) {
      setLoading(true);
      setErrorMsg('');
      completeEmailLink()
        .then(res => {
          if (res.status === 'needs-email') {
            setAuthMode('email-link-confirm');
          } else if (res.status === 'error' && res.error) {
            setAuthMode('email-link-confirm');
            setErrorMsg(res.error);
          }
        })
        .catch((err: any) => {
          setAuthMode('email-link-confirm');
          setErrorMsg(err?.message || 'Unable to verify email sign-in link.');
        })
        .finally(() => {
          setLoading(false);
        });
      return;
    }

    const urlParams = new URLSearchParams(window.location.search);
    const verifyTok = urlParams.get('verify-token') || urlParams.get('verify_token') || (urlParams.get('type') === 'verify' ? urlParams.get('token') : null);
    const resetTok = urlParams.get('reset-token') || urlParams.get('reset_token') || (urlParams.get('type') === 'reset' ? urlParams.get('token') : null);

    if (verifyTok) {
      setAuthMode('login');
      if (window.history?.replaceState) {
        window.history.replaceState({}, document.title, window.location.pathname);
      }
    } else if (resetTok) {
      setResetToken(resetTok);
      setAuthMode('reset-password');
      triggerValidateResetToken(resetTok);
    }
  }, [completeEmailLink]);

  // 1b. Temporary Developer-Only Supabase Auth Diagnostic Toasts (disabled in production builds)
  useEffect(() => {
    if (!isDevDiagnosticEnabled()) return;
    const unsubscribe = subscribeToAuthDiagnostics((diag: SupabaseAuthDiagnosticLog) => {
      const statusText = diag.statusCode !== undefined ? `status=${diag.statusCode}` : 'status=N/A';
      const codeText = diag.errorCode || diag.category;
      const summary = `[DEV Auth Diagnostic] ${diag.operation}: ${diag.exactMessage} (code=${codeText}, ${statusText}, hadSession=${diag.hadSessionBeforeAttempt}, at=${diag.timestamp})`;
      addToast(summary, 'warning');
    });
    return () => unsubscribe();
  }, [addToast]);

  // 1c. Surface startup session expiration or missing session errors cleanly on the login screen
  useEffect(() => {
    if (
      lastAuthError &&
      (lastAuthError.errorCode === 'SESSION_EXPIRED' || lastAuthError.errorCode === 'AUTH_SESSION_MISSING')
    ) {
      setErrorMsg(lastAuthError.error);
    }
  }, [lastAuthError]);

  // 2. Resend Cooldown Countdown
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const interval = setInterval(() => {
      setResendCooldown(prev => {
        if (prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [resendCooldown]);

  const triggerEmailVerification = async (token: string) => {
    setVerifyStatus('loading');
    setVerifyError('');
    try {
      const res = await apiClient.auth.verifyEmail(token);
      if (res.data && res.data.success) {
        setVerifyStatus('success');
        setVerifySuccessMsg(
          res.data.message ||
          (language === 'sw'
            ? 'Barua pepe yako imethibitishwa kikamilifu! Akaunti yako ya Msimamizi Mkuu sasa iko tayari kuingia.'
            : 'Your email address has been verified successfully! Your Super Administrator account is now active.')
        );
        if (res.data.user?.email) {
          setLoginIdentifier(res.data.user.email);
        }
      } else {
        setVerifyStatus('error');
        setVerifyError(
          res.data?.message ||
          (language === 'sw'
            ? 'Kiungo hiki cha uthibitisho si sahihi, kimekwisha muda wake, au kimeshatumika tayari.'
            : 'This verification link is invalid, expired, or has already been used.')
        );
      }
    } catch (err: any) {
      setVerifyStatus('error');
      setVerifyError(
        err.data?.message ||
        (language === 'sw'
          ? 'Kiungo hiki cha uthibitisho si sahihi, kimekwisha muda wake, au kimeshatumika tayari.'
          : 'This verification link is invalid, expired, or has already been used.')
      );
    }
  };

  const triggerValidateResetToken = async (token: string) => {
    setResetTokenStatus('validating');
    setResetTokenError('');
    try {
      const res = await apiClient.auth.validateResetToken(token);
      if (res.data && res.data.valid) {
        setResetTokenStatus('valid');
        if (res.data.email) {
          setForgotEmail(res.data.email);
        }
      } else {
        setResetTokenStatus('invalid');
        setResetTokenError(
          res.data?.message ||
          (language === 'sw'
            ? 'Kiungo cha kuweka upya nenosiri si sahihi au kimekwisha muda wake (dakika 30).'
            : 'Password reset link is invalid or has expired.')
        );
      }
    } catch (err: any) {
      setResetTokenStatus('invalid');
      setResetTokenError(
        err.data?.message ||
        (language === 'sw'
          ? 'Kiungo cha kuweka upya nenosiri si sahihi au kimekwisha muda wake.'
          : 'Password reset link is invalid or has expired.')
      );
    }
  };

  const handleResendConfirmation = async (targetEmail?: string) => {
    const emailToResend = (targetEmail || pendingVerificationEmail || loginIdentifier).trim();
    if (!emailToResend || !emailToResend.includes('@')) {
      setErrorMsg(language === 'sw' ? 'Tafadhali weka barua pepe sahihi.' : 'Please enter a valid email address.');
      return;
    }
    setResendingEmail(true);
    try {
      const res = await apiClient.auth.resendVerification(emailToResend);
      if (res.data && res.data.success) {
        setResendCooldown(res.data.retryAfterSeconds || 60);
        addToast(
          res.data.message ||
          (language === 'sw'
            ? 'Barua pepe ya uthibitisho imetumwa tena! Tafadhali angalia kikasha chako.'
            : 'Confirmation email resent! Please check your inbox.'),
          'success'
        );
      } else {
        addToast(res.data?.message || 'Unable to resend verification email.', 'warning');
      }
    } catch (err: any) {
      if (err instanceof ApiError && err.status === 429) {
        setResendCooldown(err.data?.retryAfterSeconds || 60);
        addToast(err.data?.message || 'Too many requests. Please wait a moment.', 'warning');
      } else {
        // Fallback to Supabase if configured
        try {
          const { getSupabaseClient } = await import('../../lib/supabaseClient');
          const sb = getSupabaseClient();
          if (sb) {
            await sb.auth.resend({ type: 'signup', email: emailToResend });
            addToast(
              language === 'sw'
                ? 'Barua pepe ya uthibitisho imetumwa tena. Tafadhali angalia kikasha chako.'
                : 'Confirmation email resent! Please check your inbox.',
              'info'
            );
          }
        } catch {}
      }
    } finally {
      setResendingEmail(false);
    }
  };

  // ==========================================
  // HANDLERS
  // ==========================================

  // Real-time domain typo check on input
  const suggestedDomainFix = useMemo(() => {
    return getCorrectedEmailDomain(loginIdentifier.trim());
  }, [loginIdentifier]);

  const handleClearDeviceCache = () => {
    clearDeviceAuthCache();
    resetAuthRateLimit();
    clearAuthError?.();
    setErrorMsg('');
    setShowResendConfirm(false);
    addToast(
      language === 'sw'
        ? 'Data za uthibitisho kwenye simu hii zimesafishwa. Tafadhali weka upya taarifa zako.'
        : 'Device auth session cleared. Please re-enter your credentials.',
      'info'
    );
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setErrorMsg('');
    setShowResendConfirm(false);
    clearAuthError?.();

    // Sanitize mobile touch inputs: strip invisible Unicode characters (zero-width spaces, BOMs)
    const sanitizedId = loginIdentifier
      .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, '')
      .trim();

    if (!sanitizedId || !loginPassword) {
      setErrorMsg(
        language === 'sw'
          ? 'Tafadhali weka barua pepe/jina la mtumiaji/namba ya simu na nenosiri.'
          : 'Please enter your email, username or phone and password.'
      );
      return;
    }

    setLoading(true);

    try {
      const success = await login(sanitizedId, loginPassword);
      if (success) {
        setErrorMsg('');
        setShowResendConfirm(false);
      } else {
        logAuthState('LoginScreenFailure').catch(() => {});
        if (currentUser) {
          setErrorMsg('');
          return;
        }

        // Retrieve fresh error details synchronously from auth_log if component state has not re-rendered yet
        let errCode = lastAuthError?.errorCode;
        let errDetails = lastAuthError?.error;
        try {
          const raw = localStorage.getItem('auth_log');
          if (raw) {
            const logs = JSON.parse(raw);
            if (logs && logs[0]) {
              errCode = logs[0].errorCode || errCode;
              errDetails = logs[0].error || errDetails;
            }
          }
        } catch {}

        if (errCode === 'ACCOUNT_INACTIVE') {
          setErrorMsg(
            language === 'sw'
              ? 'Akaunti ya mfanyakazi imesimamishwa. Tafadhali wasiliana na Msimamizi Mkuu.'
              : 'Staff account is inactive. Please contact your Super Administrator.'
          );
        } else if (
          errCode === 'SESSION_EXPIRED' ||
          errCode === 'INVALID_REFRESH_TOKEN' ||
          errCode === 'REFRESH_TOKEN_NOT_FOUND'
        ) {
          setErrorMsg(
            language === 'sw'
              ? 'Muda wa kikao chako umekwisha. Tafadhali ingia tena.'
              : 'Your session has expired. Please log in again.'
          );
        } else if (errCode === 'AUTH_SESSION_MISSING') {
          setErrorMsg(
            language === 'sw'
              ? 'Kikao chako cha uthibitisho hakipo. Tafadhali ingia tena.'
              : 'Your authentication session is missing. Please sign in again.'
          );
        } else if (errCode === 'DOMAIN_TYPO_DETECTED' || suggestedDomainFix) {
          const fixTarget = suggestedDomainFix || (lastAuthError as any)?.suggestedEmail;
          setErrorMsg(
            language === 'sw'
              ? `Barua pepe au nenosiri si sahihi. Hakiki kikoa cha barua pepe (je, ulikusudia "${fixTarget}"?).`
              : `Invalid email or password. Please verify your domain (did you mean "${fixTarget}"?).`
          );
        } else if (errCode === 'RATE_LIMIT_EXCEEDED') {
          setErrorMsg(
            language === 'sw'
              ? 'Majaribio mengi mno ya kuingia. Tafadhali jaribu tena baada ya muda mfupi.'
              : 'Too many failed login attempts. Please try again in a few minutes.'
          );
        } else if (errCode === 'NETWORK_ERROR') {
          setErrorMsg(
            language === 'sw'
              ? 'Imeshindwa kuunganisha. Tafadhali hakiki intaneti yako.'
              : 'Unable to connect. Please check your internet connection.'
          );
        } else if (errCode === 'EMAIL_NOT_CONFIRMED') {
          setErrorMsg(
            language === 'sw'
              ? 'Uthibitisho wa barua pepe unasubiri kwa akaunti hii. Tafadhali wasiliana na msimamizi wako.'
              : 'Email confirmation is pending for this account. Please contact your administrator.'
          );
        } else if (errCode === 'INVALID_CREDENTIALS' || errCode === 'INVALID_PASSWORD') {
          setErrorMsg(
            language === 'sw'
              ? 'Barua pepe au nenosiri si sahihi.'
              : 'Invalid email or password.'
          );
        } else if (errDetails) {
          setErrorMsg(errDetails);
        } else {
          setErrorMsg(
            language === 'sw'
              ? 'Barua pepe au nenosiri si sahihi.'
              : 'Invalid email or password.'
          );
        }
      }
    } catch (err: any) {
      if (err?.isRaceCondition || err?.isCanceled) {
        return;
      }
      if (currentUser) {
        setErrorMsg('');
        return;
      }
      setErrorMsg(
        sanitizeErrorMessage(err, language) ||
        (language === 'sw'
          ? 'Imeshindwa kuingia kwa sasa. Tafadhali hakiki taarifa zako na ujaribu tena.'
          : 'Unable to sign in at this time. Please verify your credentials and try again.')
      );
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    // Validations
    if (!regFullName.trim()) {
      setErrorMsg(language === 'sw' ? 'Tafadhali weka jina lako kamili.' : 'Please enter your full name.');
      return;
    }
    if (!regBusinessName.trim()) {
      setErrorMsg(language === 'sw' ? 'Tafadhali weka jina la biashara/duka lako.' : 'Please enter your business/company name.');
      return;
    }
    if (!regEmail.trim() || !regEmail.includes('@')) {
      setErrorMsg(language === 'sw' ? 'Tafadhali weka barua pepe sahihi.' : 'Please enter a valid email address.');
      return;
    }
    if (!regPhone.trim() || regPhone.trim().length < 9) {
      setErrorMsg(language === 'sw' ? 'Tafadhali weka namba ya simu sahihi.' : 'Please enter a valid phone number.');
      return;
    }
    if (regPassword.length < 6) {
      setErrorMsg(language === 'sw' ? 'Nenosiri lazima liwe na angalau herufi 6.' : 'Password must be at least 6 characters.');
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setErrorMsg(language === 'sw' ? 'Nenosiri halilingani na uthibitisho.' : 'Passwords do not match.');
      return;
    }
    if (!regAcceptTerms) {
      setErrorMsg(
        language === 'sw'
          ? 'Tafadhali kubali vigezo na masharti ili kuendelea.'
          : 'Please accept the Terms & Conditions to create an account.'
      );
      return;
    }

    setLoading(true);

    try {
      const result = await registerUser({
        fullName: regFullName,
        businessName: regBusinessName,
        phone: regPhone,
        email: regEmail,
        password: regPassword,
        country: regCountry
      });

      if (!result.success) {
        setErrorMsg(
          sanitizeErrorMessage(result.error, language) ||
          (language === 'sw' ? 'Usajili haujafanikiwa. Tafadhali hakiki taarifa zako.' : 'Registration could not be completed. Please check your information.')
        );
      } else {
        // Successful registration immediately logs user in and redirects to dashboard
        setErrorMsg('');
        setShowResendConfirm(false);
      }
    } catch (err: any) {
      setErrorMsg(
        sanitizeErrorMessage(err, language) ||
        (language === 'sw'
          ? 'Hitilafu imetokea wakati wa kusajili. Tafadhali jaribu tena.'
          : 'An error occurred during registration. Please try again.')
      );
    } finally {
      setLoading(false);
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (newPassword.length < 8) {
      setErrorMsg(
        language === 'sw'
          ? 'Nenosiri jipya lazima liwe na angalau herufi 8.'
          : 'New password must be at least 8 characters long.'
      );
      return;
    }

    if (!/[A-Za-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      setErrorMsg(
        language === 'sw'
          ? 'Nenosiri lazima liwe na mchanganyiko wa herufi na namba.'
          : 'Password must contain both letters and numbers.'
      );
      return;
    }

    if (newPassword !== confirmNewPassword) {
      setErrorMsg(
        language === 'sw'
          ? 'Nenosiri halilingani na uthibitisho.'
          : 'Passwords do not match.'
      );
      return;
    }

    setLoading(true);
    try {
      const res = await apiClient.auth.resetPassword({
        token: resetToken,
        newPassword
      });

      if (res.data && res.data.success) {
        setResetSuccess(true);
        addToast(
          res.data.message ||
          (language === 'sw'
            ? 'Nenosiri limebadilishwa kikamilifu! Sasa unaweza kuingia kwa nenosiri jipya.'
            : 'Password successfully reset! You can now log in with your new password.'),
          'success'
        );
        if (typeof window !== 'undefined' && window.history?.replaceState) {
          window.history.replaceState({}, document.title, window.location.pathname);
        }
      } else {
        setErrorMsg(res.data?.message || 'Password reset failed. Token may be expired.');
      }
    } catch (err: any) {
      setErrorMsg(err.data?.message || err.message || 'Error executing password reset.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setForgotAccountNotFound(false);
    setDirectResetToken(null);
    setDirectResetUrl(null);
    setSmsOtpMode(false);

    const clean = forgotEmail.trim().toLowerCase();
    if (!clean || !clean.includes('@')) {
      setErrorMsg(language === 'sw' ? 'Weka barua pepe sahihi.' : 'Please enter a valid email address.');
      return;
    }

    setLoading(true);
    try {
      const res = await resetPassword(clean);
      if (res.success) {
        setForgotSuccess(true);
        setDirectResetToken(res.directResetToken || null);
        setDirectResetUrl(res.directResetUrl || null);
        setIsSimulatedEmail(Boolean(res.isSimulatedEmail));
        setForgotAccountNotFound(false);
      } else if (res.accountFound === false || res.suggestRegistration) {
        setForgotAccountNotFound(true);
        setErrorMsg(
          res.message ||
          (language === 'sw'
            ? `Haikupatikana akaunti ya ${clean}. Hakiki barua pepe au fungua akaunti mpya.`
            : `No account was found with email ${clean}. Please verify spelling or register a new store.`)
        );
      } else {
        setErrorMsg(
          sanitizeErrorMessage(res.message, language) ||
          (language === 'sw' ? 'Ombi halikukamilika. Tafadhali hakiki barua pepe yako.' : 'Request could not be completed. Please verify your email.')
        );
      }
    } catch (err: any) {
      setErrorMsg(
        sanitizeErrorMessage(err, language) ||
        (language === 'sw'
          ? 'Hitilafu imetokea. Tafadhali jaribu tena baadaye.'
          : 'An error occurred. Please try again later.')
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSendEmailLinkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const clean = emailLinkInput.trim().toLowerCase();
    if (!clean || !clean.includes('@')) {
      setErrorMsg(language === 'sw' ? 'Tafadhali weka barua pepe sahihi.' : 'Please enter a valid email address.');
      return;
    }
    setLoading(true);
    try {
      const res = await sendEmailLink(clean);
      if (res.success) {
        setEmailLinkSent(true);
      } else {
        setErrorMsg(res.error || 'Unable to send sign-in link.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to send sign-in link.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmEmailLinkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const clean = emailLinkInput.trim().toLowerCase();
    if (!clean || !clean.includes('@')) {
      setErrorMsg(language === 'sw' ? 'Tafadhali thibitisha barua pepe yako sahihi.' : 'Please provide a valid email address for confirmation.');
      return;
    }
    setLoading(true);
    try {
      const res = await completeEmailLink(clean);
      if (res.status !== 'success') {
        setErrorMsg(res.error || 'Unable to verify email sign-in link.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to verify email sign-in link.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (loading) return;
    setErrorMsg('');
    setLoading(true);
    try {
      const res = await loginWithGoogle();
      if (!res.success && res.error) {
        setErrorMsg(res.error);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to sign in with Google.');
    } finally {
      setLoading(false);
    }
  };

  const handleStartDirectReset = (tokenToUse?: string) => {
    const token = tokenToUse || directResetToken;
    if (!token) return;
    setResetToken(token);
    setAuthMode('reset-password');
    triggerValidateResetToken(token);
  };

  const handleRequestSmsOtp = async () => {
    if (!forgotEmail) return;
    setIsRequestingSms(true);
    setErrorMsg('');
    try {
      const res = await requestSmsReset(forgotEmail);
      if (res.success) {
        setSmsResetPhoneMasked(res.phoneMasked || null);
        setSmsOtpMode(true);
        if (res.directResetToken) {
          setDirectResetToken(res.directResetToken);
        }
        addToast(res.message, 'success');
      } else {
        setErrorMsg(res.message);
        addToast(res.message, 'error');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to send SMS reset code.');
    } finally {
      setIsRequestingSms(false);
    }
  };

  const handleVerifySmsOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!smsOtpInput.trim() || smsOtpInput.trim().length < 4) {
      setErrorMsg(language === 'sw' ? 'Tafadhali weka msimbo wa OTP tarakimu 6' : 'Please enter 6-digit OTP code');
      return;
    }
    setIsVerifyingOtp(true);
    setErrorMsg('');
    try {
      const res = await verifySmsOtpReset(forgotEmail, smsOtpInput.trim());
      if (res.success && res.resetToken) {
        addToast(res.message, 'success');
        handleStartDirectReset(res.resetToken);
      } else {
        setErrorMsg(res.message || 'Invalid or expired OTP code');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error verifying OTP code');
    } finally {
      setIsVerifyingOtp(false);
    }
  };

  // Password matching indicator
  const passwordsMatch = regConfirmPassword.length > 0 && regPassword === regConfirmPassword;
  const passwordsMismatch = regConfirmPassword.length > 0 && regPassword !== regConfirmPassword;

  return (
    <div
      id="loginScreen"
      className="min-h-screen min-h-[100dvh] flex items-center justify-center p-3 sm:p-6 lg:p-8 relative overflow-x-hidden selection:bg-emerald-200 selection:text-emerald-950"
      style={{
        background: 'linear-gradient(145deg, #E8F5EF 0%, #F4FAF7 45%, #E3F2EB 100%)'
      }}
    >
      {/* Subtle Financial Background Grid Pattern */}
      <div
        className="absolute inset-0 pointer-events-none opacity-40"
        style={{
          backgroundImage: `radial-gradient(#005B3A 0.75px, transparent 0.75px), radial-gradient(#10B981 0.75px, #E8F5EF 0.75px)`,
          backgroundSize: '30px 30px',
          backgroundPosition: '0 0, 15px 15px'
        }}
      />

      {/* Soft Ambient Mint & Lime Glows */}
      <div className="absolute top-0 right-1/4 w-96 h-96 bg-emerald-300/20 rounded-full blur-3xl pointer-events-none -translate-y-1/2" />
      <div className="absolute bottom-0 left-1/4 w-96 h-96 bg-teal-200/30 rounded-full blur-3xl pointer-events-none translate-y-1/2" />

      {/* Main Authentication Card Container */}
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 bg-white rounded-3xl sm:rounded-[32px] shadow-2xl shadow-emerald-950/8 border border-emerald-100/80 overflow-hidden relative z-10 my-auto">
        
        {/* ========================================================= */}
        {/* LEFT BRAND SHOWCASE PANEL (Inspired by Reference Banner) */}
        {/* ========================================================= */}
        <div className="hidden lg:flex lg:col-span-5 bg-gradient-to-br from-[#004D2E] via-[#005B3A] to-[#006E45] p-8 text-white flex-col justify-between relative overflow-hidden">
          {/* Subtle Islamic/Geometric Lattice Silhouette in Background */}
          <div
            className="absolute inset-0 opacity-[0.07] pointer-events-none"
            style={{
              backgroundImage: `radial-gradient(circle at 50% 50%, #ffffff 2px, transparent 2px), radial-gradient(circle at 0% 0%, #ffffff 1px, transparent 1px)`,
              backgroundSize: '24px 24px'
            }}
          />

          <div className="space-y-6 relative z-10">
            {/* Logo & Brand Header */}
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-white/10 backdrop-blur-md border border-white/20 flex items-center justify-center shadow-lg text-white">
                <Building2 className="w-6 h-6 text-emerald-300" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <h1 className="text-xl font-black tracking-tight text-white">milemarket</h1>
                  <span className="text-[10px] px-2 py-0.5 bg-[#34D399] text-emerald-950 font-black rounded-md tracking-wider">
                    SMART BUSINESS
                  </span>
                </div>
                <p className="text-[11px] text-emerald-200/90 font-medium">Smart Business &amp; POS Platform</p>
              </div>
            </div>

            {/* Headline and Value Proposition */}
            <div className="space-y-2.5 pt-2">
              <h2 className="text-2xl font-black leading-snug text-white">
                {language === 'sw'
                  ? 'Mfumo Salama wa Mauzo, Stoo & Ankara'
                  : 'Enterprise POS, Stock & Sales Management'}
              </h2>
              <p className="text-xs text-emerald-100/80 leading-relaxed font-normal">
                {language === 'sw'
                  ? 'Rahisisha ukusanyaji wa mauzo, risiti za malipo, udhibiti wa wafanyakazi na stoo ya matawi yote.'
                  : 'Automate sales checkouts, real-time inventory across branches, mobile money collections, and sales records.'}
              </p>
            </div>

            {/* Fintech Feature Badges with Fresh Mint Accents */}
            <div className="space-y-2.5 pt-2 text-xs">
              <div className="flex items-center gap-3 bg-white/10 backdrop-blur-xs border border-white/15 rounded-2xl p-3 transition-colors hover:bg-white/15">
                <div className="w-7 h-7 rounded-xl bg-emerald-400/20 flex items-center justify-center flex-shrink-0 text-emerald-300">
                  <Receipt className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-bold text-white text-[11px]">
                    {language === 'sw' ? 'Risiti za Mauzo Tayari' : 'Digital Sales Invoices'}
                  </div>
                  <div className="text-[10px] text-emerald-200/70">
                    {language === 'sw' ? 'Msimbo wa QR & namba za risiti' : 'Automated QR verification & tracking'}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 bg-white/10 backdrop-blur-xs border border-white/15 rounded-2xl p-3 transition-colors hover:bg-white/15">
                <div className="w-7 h-7 rounded-xl bg-emerald-400/20 flex items-center justify-center flex-shrink-0 text-emerald-300">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-bold text-white text-[11px]">
                    {language === 'sw' ? 'Usalama wa Data & Cloud' : 'Cloud Security & PostgreSQL'}
                  </div>
                  <div className="text-[10px] text-emerald-200/70">
                    {language === 'sw' ? 'Hifadhi salama ya data za biashara' : 'Bank-grade encryption & RLS'}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 bg-white/10 backdrop-blur-xs border border-white/15 rounded-2xl p-3 transition-colors hover:bg-white/15">
                <div className="w-7 h-7 rounded-xl bg-emerald-400/20 flex items-center justify-center flex-shrink-0 text-emerald-300">
                  <Store className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-bold text-white text-[11px]">
                    {language === 'sw' ? 'Matawi Mengi ya Biashara' : 'Multi-Branch Isolation'}
                  </div>
                  <div className="text-[10px] text-emerald-200/70">
                    {language === 'sw' ? 'Kariakoo, Mlimani, Arusha & Mwanza' : 'Role-based access & audit logs'}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Footer in Left Panel */}
          <div className="pt-6 border-t border-white/15 flex items-center justify-between text-[11px] text-emerald-200/70 font-mono">
            <span>milemarket · Smart Business</span>
            <span>Dar es Salaam · Arusha · Mwanza</span>
          </div>
        </div>

        {/* ========================================================= */}
        {/* RIGHT FORM CONTAINER (Crisp White with Lime/Emerald Touch) */}
        {/* ========================================================= */}
        <div className="lg:col-span-7 p-6 sm:p-8 lg:p-9 flex flex-col justify-between bg-white">
          <div>
            {/* Top Bar: Brand (Mobile) + Language Switcher */}
            <div className="flex items-center justify-between mb-6 pb-2 border-b border-emerald-50">
              {/* Mobile/Tablet Brand Title */}
              <div className="flex items-center gap-2.5 lg:hidden">
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#005B3A] to-[#007044] flex items-center justify-center text-white shadow-md shadow-emerald-950/10">
                  <Building2 className="w-5 h-5 text-emerald-200" />
                </div>
                <div>
                  <span className="font-black text-slate-900 text-lg leading-tight block">milemarket</span>
                  <span className="text-[10px] text-emerald-700 font-bold uppercase tracking-wider block">Smart Business</span>
                </div>
              </div>

              {/* Utility Badges: Language Switcher */}
              <div className="flex items-center gap-2 ml-auto">
                {/* Language Switcher Pill */}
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

            {/* Unified Access Security Banner */}
            {authMode === 'login' && (
              <div className="flex items-center justify-between p-3 px-4 bg-[#E8F5EF] rounded-2xl mb-6 border border-emerald-200/80 shadow-xs">
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-emerald-700 text-white flex items-center justify-center flex-shrink-0">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-black text-emerald-950">
                      {language === 'sw' ? 'Lango Moja la Ufikiaji' : 'Unified Access Portal'}
                    </div>
                    <div className="text-[10px] text-emerald-800/80 font-medium">
                      {language === 'sw' ? 'Super Admin & Wafanyakazi (Staff)' : 'Super Admin & Staff Unified Login'}
                    </div>
                  </div>
                </div>
                <span className="text-[10px] font-black tracking-wider uppercase px-2.5 py-1 rounded-lg bg-emerald-800 text-emerald-100 shadow-2xs">
                  {language === 'sw' ? 'Wafanyakazi Waliosajiliwa Tu' : 'Authorized Only'}
                </span>
              </div>
            )}

            {/* Error Message Alert */}
            {errorMsg && (
              <div className="mb-4 p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-start gap-2.5 animate-shake">
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-red-600" />
                <div className="flex-1 space-y-2">
                  <div className="font-medium leading-relaxed">{errorMsg}</div>
                  {(errorMsg.includes('Sign-in method') || errorMsg.includes('operation-not-allowed')) && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={handleGoogleSignIn}
                        disabled={loading}
                        className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 text-slate-900 border border-red-200 font-bold text-[11px] shadow-xs cursor-pointer"
                      >
                        {language === 'sw' ? 'Tumia Google Badala Yake' : 'Continue with Google Instead'}
                      </button>
                      <a
                        href={`https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-[11px] shadow-xs"
                      >
                        {language === 'sw' ? 'Washa Email/Password Console' : 'Open Firebase Console Providers'}
                      </a>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg('');
                    setShowResendConfirm(false);
                  }}
                  className="text-red-400 hover:text-red-700 cursor-pointer p-0.5"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* ========================================================= */}
            {/* 1. SIGN IN FORM (Matches Reference Image 1 & 3) */}
            {/* ========================================================= */}
            {authMode === 'login' && (
              <form onSubmit={handleLoginSubmit} className="space-y-4 sm:space-y-5">
                <div className="text-center sm:text-left">
                  {/* Dark Emerald Icon with Starburst Emblem matching Image 1 */}
                  <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl sm:rounded-3xl bg-[#00472D] text-white flex items-center justify-center shadow-md mx-auto sm:mx-0 mb-3 sm:mb-4">
                    <Sparkles className="w-7 h-7 sm:w-8 sm:h-8 text-emerald-300" />
                  </div>

                  <h3 className="text-2xl sm:text-3.5xl font-black text-slate-900 tracking-tight leading-tight">
                    {language === 'sw' ? 'Ingia Kwenye Mfumo' : 'Sign In'}
                  </h3>
                  <p className="text-sm sm:text-base text-slate-500 mt-1 font-semibold max-w-md">
                    {language === 'sw'
                      ? 'Weka barua pepe na nenosiri lako kuingia kwenye mfumo wa biashara.'
                      : 'To sign in to an account in the application, enter your email and password'}
                  </p>
                </div>

                {/* Email, Username or Phone Input - Large 56px input */}
                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    {language === 'sw' ? 'Barua Pepe / Jina la Mtumiaji / Simu' : 'E-mail, Username or Phone'}
                  </label>
                  <div className="relative">
                    <Mail className="w-5 h-5 sm:w-6 sm:h-6 text-slate-600 absolute left-4 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={loginIdentifier}
                      onChange={e => setLoginIdentifier(e.target.value)}
                      placeholder={language === 'sw' ? 'Barua pepe, jina la mtumiaji au namba ya simu' : 'E-mail, username or phone'}
                      className="w-full pl-12 sm:pl-13 pr-4 h-14 sm:h-15 bg-slate-100/90 focus:bg-white border-2 border-transparent focus:border-[#005B3A] rounded-2xl text-base sm:text-lg text-slate-900 focus:outline-none focus:ring-4 focus:ring-emerald-500/10 transition-all font-semibold placeholder:text-slate-400 placeholder:font-medium"
                    />
                  </div>
                  {suggestedDomainFix && (
                    <div className="mt-2 flex items-center justify-between p-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                      <div className="flex items-center gap-1.5 font-medium">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 flex-shrink-0" />
                        <span>{language === 'sw' ? 'Je, ulikusudia:' : 'Did you mean:'} <strong className="font-bold underline">{suggestedDomainFix}</strong>?</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setLoginIdentifier(suggestedDomainFix)}
                        className="px-2 py-0.5 bg-amber-200 hover:bg-amber-300 text-amber-950 font-bold rounded-md text-[11px] transition-colors cursor-pointer"
                      >
                        {language === 'sw' ? 'Sahihisha' : 'Fix typo'}
                      </button>
                    </div>
                  )}
                </div>

                {/* Password Input - Large 56px input */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs sm:text-sm font-bold text-slate-700 uppercase tracking-wider">
                      {language === 'sw' ? 'Nenosiri' : 'Password'}
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('forgot');
                        setErrorMsg('');
                        setForgotSuccess(false);
                        setForgotAccountNotFound(false);
                        if (loginIdentifier.trim() && loginIdentifier.includes('@')) {
                          setForgotEmail(loginIdentifier.trim());
                        }
                      }}
                      className="text-xs sm:text-sm font-bold text-[#005B3A] hover:text-[#00472D] transition-colors cursor-pointer"
                    >
                      {language === 'sw' ? 'Umesahau nenosiri?' : 'Forgot password?'}
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-5 h-5 sm:w-6 sm:h-6 text-slate-600 absolute left-4 top-1/2 -translate-y-1/2" />
                    <input
                      type={showLoginPassword ? 'text' : 'password'}
                      required
                      value={loginPassword}
                      onChange={e => setLoginPassword(e.target.value)}
                      placeholder="Password"
                      className="w-full pl-12 sm:pl-13 pr-12 h-14 sm:h-15 bg-slate-100/90 focus:bg-white border-2 border-transparent focus:border-[#005B3A] rounded-2xl text-base sm:text-lg text-slate-900 focus:outline-none focus:ring-4 focus:ring-emerald-500/10 transition-all font-mono placeholder:font-sans placeholder:text-slate-400 placeholder:font-medium"
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPassword(!showLoginPassword)}
                      className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer p-1 min-h-[36px] min-w-[36px] flex items-center justify-center"
                      aria-label="Toggle password visibility"
                    >
                      {showLoginPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                    </button>
                  </div>
                </div>

                {/* Remember Me */}
                <div className="flex items-center justify-between pt-0.5">
                  <label className="flex items-center gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={e => setRememberMe(e.target.checked)}
                      className="w-5 h-5 rounded-md text-[#005B3A] border-slate-300 focus:ring-emerald-500 cursor-pointer accent-[#005B3A]"
                    />
                    <span className="text-xs sm:text-sm text-slate-700 font-bold">
                      {language === 'sw' ? 'Nikumbuke kwenye kifaa hiki' : 'Remember me'}
                    </span>
                  </label>
                </div>

                {/* Submit Sign In Button (Large 56px Deep Green Button matching reference) */}
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-14 sm:h-16 bg-[#00472D] hover:bg-[#003822] active:scale-[0.99] text-white rounded-2xl text-base sm:text-lg font-black shadow-lg shadow-emerald-950/20 transition-all cursor-pointer flex items-center justify-center gap-2.5 disabled:opacity-60 group"
                >
                  {loading ? (
                    <RefreshCw className="w-5 h-5 animate-spin text-emerald-200" />
                  ) : (
                    <>
                      <span>{language === 'sw' ? 'Endelea Kwenye Dashibodi' : 'Continue'}</span>
                      <ArrowRight className="w-5 h-5 text-emerald-300 group-hover:translate-x-1 transition-transform" />
                    </>
                  )}
                </button>

                {/* Google Sign-In & Passwordless Email Link Options */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    disabled={loading}
                    className="h-12 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 rounded-2xl text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center justify-center gap-2 shadow-xs disabled:opacity-60"
                  >
                    <svg className="w-4 h-4 flex-shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                      <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
                    </svg>
                    <span>{language === 'sw' ? 'Ingia na Google' : 'Continue with Google'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg('');
                      setEmailLinkSent(false);
                      if (loginIdentifier.includes('@')) {
                        setEmailLinkInput(loginIdentifier.trim());
                      }
                      setAuthMode('email-link');
                    }}
                    className="h-12 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 rounded-2xl text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center justify-center gap-2"
                  >
                    <Mail className="w-4 h-4 text-emerald-700" />
                    <span>{language === 'sw' ? 'Kiungo cha Barua Pepe' : 'Email Link Sign-In'}</span>
                  </button>
                </div>

                {/* Device Troubleshooting & Cache Cleanup */}
                <div className="pt-1 text-center">
                  <button
                    type="button"
                    onClick={handleClearDeviceCache}
                    className="text-xs text-slate-500 hover:text-emerald-800 transition-colors cursor-pointer inline-flex items-center gap-1.5 font-medium"
                  >
                    <RefreshCw className="w-3 h-3 text-slate-400" />
                    <span>{language === 'sw' ? 'Tatizo la kuingia kwenye kifaa hiki? Safisha data ya kuingia' : 'Trouble signing in on this phone? Reset login cache'}</span>
                  </button>
                </div>

                {/* Single Login Security Notice */}
                <div className="pt-4 border-t border-slate-100 text-center">
                  <div className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200/80 text-slate-600 text-xs font-medium">
                    <ShieldCheck className="w-4 h-4 text-emerald-700 flex-shrink-0" />
                    <span>
                      {language === 'sw'
                        ? 'Wafanyakazi waliosajiliwa na Super Admin pekee ndio wenye idhini ya kuingia kwenye mfumo.'
                        : 'Only users registered by an authorized Super Administrator may access this system.'}
                    </span>
                  </div>
                </div>
              </form>
            )}

            {/* ========================================================= */}
            {/* 2. CREATE ACCOUNT FORM (New User Registration) */}
            {/* ========================================================= */}
            {authMode === 'register' && (
              <form onSubmit={handleRegisterSubmit} className="space-y-3.5 max-h-[66vh] overflow-y-auto pr-1">
                <div>
                  <h3 className="text-xl font-black text-slate-900 tracking-tight">
                    {language === 'sw' ? 'Fungua Akaunti ya Biashara Yako' : 'Create Your Business Account'}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {language === 'sw'
                      ? 'Utasajiliwa kama Mmiliki Mkuu (Owner) na duka lako litaunganishwa mara moja.'
                      : 'You will be registered as Business Owner with full POS & inventory control.'}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {/* Full Name */}
                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                      {language === 'sw' ? 'Jina Kamili *' : 'Full Name *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={regFullName}
                      onChange={e => setRegFullName(e.target.value)}
                      placeholder="e.g. Baraka Mwalimu"
                      className="w-full px-4 h-13 sm:h-14 bg-slate-100/90 focus:bg-white border-2 border-transparent focus:border-[#005B3A] rounded-2xl text-base sm:text-lg focus:outline-none focus:ring-4 focus:ring-emerald-500/10 transition-all font-semibold"
                    />
                  </div>

                  {/* Business / Company Name */}
                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                      {language === 'sw' ? 'Jina la Biashara / Duka *' : 'Business / Store Name *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={regBusinessName}
                      onChange={e => setRegBusinessName(e.target.value)}
                      placeholder="e.g. Mile Retailers Kariakoo"
                      className="w-full px-4 h-13 sm:h-14 bg-slate-100/90 focus:bg-white border-2 border-transparent focus:border-[#005B3A] rounded-2xl text-base sm:text-lg focus:outline-none focus:ring-4 focus:ring-emerald-500/10 transition-all font-semibold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {/* Email Address */}
                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                      {language === 'sw' ? 'Barua Pepe Rasmi *' : 'Email Address *'}
                    </label>
                    <input
                      type="email"
                      required
                      value={regEmail}
                      onChange={e => setRegEmail(e.target.value)}
                      placeholder="owner@mybusiness.co.tz"
                      className="w-full px-4 h-13 sm:h-14 bg-slate-100/90 focus:bg-white border-2 border-transparent focus:border-[#005B3A] rounded-2xl text-base sm:text-lg focus:outline-none focus:ring-4 focus:ring-emerald-500/10 transition-all font-semibold"
                    />
                  </div>

                  {/* Phone Number */}
                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                      {language === 'sw' ? 'Namba ya Simu *' : 'Phone Number *'}
                    </label>
                    <input
                      type="tel"
                      required
                      value={regPhone}
                      onChange={e => setRegPhone(e.target.value)}
                      placeholder="+255 754 000 000"
                      className="w-full px-4 h-13 sm:h-14 bg-slate-100/90 focus:bg-white border-2 border-transparent focus:border-[#005B3A] rounded-2xl text-base sm:text-lg font-mono focus:outline-none focus:ring-4 focus:ring-emerald-500/10 transition-all font-semibold"
                    />
                  </div>
                </div>

                {/* Country / Region */}
                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    {language === 'sw' ? 'Nchi / Eneo la Biashara' : 'Country / Region'}
                  </label>
                  <select
                    value={regCountry}
                    onChange={e => setRegCountry(e.target.value)}
                    className="w-full px-4 h-13 sm:h-14 bg-slate-100/90 focus:bg-white border-2 border-transparent focus:border-[#005B3A] rounded-2xl text-base sm:text-lg font-bold text-slate-800 focus:outline-none focus:ring-4 focus:ring-emerald-500/10 cursor-pointer"
                  >
                    <option value="Tanzania">🇹🇿 Tanzania (TZS)</option>
                    <option value="Kenya">🇰🇪 Kenya (KES)</option>
                    <option value="Uganda">🇺🇬 Uganda (UGX)</option>
                    <option value="Rwanda">🇷🇼 Rwanda (RWF)</option>
                    <option value="Burundi">🇧🇮 Burundi (BIF)</option>
                    <option value="DR Congo">🇨🇩 DR Congo (USD / CDF)</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {/* Password */}
                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                      {language === 'sw' ? 'Nenosiri (Angalau herufi 6) *' : 'Password (Min 6 chars) *'}
                    </label>
                    <div className="relative">
                      <input
                        type={showRegPassword ? 'text' : 'password'}
                        required
                        value={regPassword}
                        onChange={e => setRegPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full px-4 pr-12 h-13 sm:h-14 bg-slate-100/90 focus:bg-white border-2 border-transparent focus:border-[#005B3A] rounded-2xl text-base sm:text-lg font-mono focus:outline-none focus:ring-4 focus:ring-emerald-500/10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPassword(!showRegPassword)}
                        className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer p-1 min-h-[36px] min-w-[36px] flex items-center justify-center"
                        aria-label="Toggle password"
                      >
                        {showRegPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                      </button>
                    </div>
                  </div>

                  {/* Confirm Password */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs sm:text-sm font-bold text-slate-700 uppercase tracking-wider">
                        {language === 'sw' ? 'Thibitisha Nenosiri *' : 'Confirm Password *'}
                      </label>
                      {passwordsMatch && (
                        <span className="text-xs text-emerald-600 font-extrabold flex items-center gap-1">
                          <Check className="w-3.5 h-3.5" /> Match
                        </span>
                      )}
                      {passwordsMismatch && (
                        <span className="text-xs text-red-500 font-extrabold flex items-center gap-1">
                          <X className="w-3.5 h-3.5" /> No match
                        </span>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        type={showRegConfirmPassword ? 'text' : 'password'}
                        required
                        value={regConfirmPassword}
                        onChange={e => setRegConfirmPassword(e.target.value)}
                        placeholder="••••••••"
                        className={`w-full px-4 pr-12 h-13 sm:h-14 bg-slate-100/90 focus:bg-white border-2 rounded-2xl text-base sm:text-lg font-mono focus:outline-none ${
                          passwordsMismatch ? 'border-red-400 focus:border-red-500' : 'border-transparent focus:border-[#005B3A]'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegConfirmPassword(!showRegConfirmPassword)}
                        className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer p-1 min-h-[36px] min-w-[36px] flex items-center justify-center"
                        aria-label="Toggle password"
                      >
                        {showRegConfirmPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Terms and Conditions */}
                <div className="pt-1">
                  <label className="flex items-start gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={regAcceptTerms}
                      onChange={e => setRegAcceptTerms(e.target.checked)}
                      className="w-5 h-5 mt-0.5 rounded text-[#005B3A] border-slate-300 focus:ring-emerald-500 cursor-pointer accent-[#005B3A]"
                    />
                    <span className="text-xs sm:text-sm text-slate-700 font-semibold leading-relaxed">
                      {language === 'sw'
                        ? 'Ninakubali Vigezo na Masharti ya milemarket Smart Business na utunzaji salama wa data za biashara.'
                        : 'I agree to the milemarket Smart Business Terms of Service and Privacy Policy for sales records.'}
                    </span>
                  </label>
                </div>

                {/* Submit Register Button */}
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-14 sm:h-16 bg-[#00472D] hover:bg-[#003822] active:scale-[0.99] text-white rounded-2xl text-base sm:text-lg font-black shadow-lg shadow-emerald-950/20 transition-all cursor-pointer flex items-center justify-center gap-2.5 disabled:opacity-60"
                >
                  {loading ? (
                    <RefreshCw className="w-4 h-4 animate-spin text-emerald-200" />
                  ) : (
                    <>
                      <FileCheck2 className="w-4 h-4 text-emerald-300" />
                      <span>{language === 'sw' ? 'Fungua Akaunti & Anza Mauzo' : 'Create Account & Launch Store'}</span>
                    </>
                  )}
                </button>

                {/* Instant Google Account Registration */}
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={loading}
                  className="w-full h-12 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 rounded-2xl text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center justify-center gap-2 shadow-xs disabled:opacity-60"
                >
                  <svg className="w-4 h-4 flex-shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                    <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
                  </svg>
                  <span>{language === 'sw' ? 'Sajili au Ingia Haraka na Google' : 'Sign Up / Continue with Google'}</span>
                </button>

                {/* Switch back to Login */}
                <div className="text-center pt-1">
                  <p className="text-xs text-slate-500">
                    {language === 'sw' ? 'Una akaunti tayari? ' : 'Already have an account? '}
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('login');
                        setErrorMsg('');
                      }}
                      className="font-bold text-emerald-700 hover:text-emerald-800 hover:underline cursor-pointer ml-1"
                    >
                      {language === 'sw' ? 'Ingia hapa' : 'Sign In here'}
                    </button>
                  </p>
                </div>
              </form>
            )}

            {/* ========================================================= */}
            {/* 2b. PASSWORDLESS EMAIL LINK SIGN-IN VIEW */}
            {/* ========================================================= */}
            {authMode === 'email-link' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-xl font-black text-slate-900 tracking-tight">
                    {language === 'sw' ? 'Ingia kwa Kiungo cha Barua Pepe' : 'Sign In with Email Link'}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {language === 'sw'
                      ? 'Weka barua pepe yako tutakutumia kiungo cha kuingia moja kwa moja bila kuhitaji nenosiri.'
                      : 'Enter your email address to receive a one-click sign-in link with no password required.'}
                  </p>
                </div>

                {emailLinkSent ? (
                  <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs space-y-3">
                    <div className="flex items-center gap-2 font-bold text-emerald-950 text-sm">
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
                      <span>{language === 'sw' ? 'Kiungo kimetumwa!' : 'Sign-In Link Sent!'}</span>
                    </div>
                    <p className="leading-relaxed">
                      {language === 'sw'
                        ? `Tumetuma kiungo cha kuingia kwenda ${emailLinkInput}. Fungua barua pepe yako kwenye kifaa hiki au kingine na ubofye kiungo hicho.`
                        : `We sent a sign-in link to ${emailLinkInput}. Open the link from your inbox on this device or another device to sign in.`}
                    </p>
                    <button
                      type="button"
                      onClick={() => setEmailLinkSent(false)}
                      className="text-xs font-bold text-emerald-800 hover:underline cursor-pointer"
                    >
                      {language === 'sw' ? 'Tuma tena au tumia barua pepe nyingine' : 'Send again or use a different email'}
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleSendEmailLinkSubmit} className="space-y-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                        {language === 'sw' ? 'Anuani ya Barua Pepe' : 'Email Address'}
                      </label>
                      <div className="relative">
                        <Mail className="w-5 h-5 text-slate-500 absolute left-4 top-1/2 -translate-y-1/2" />
                        <input
                          type="email"
                          required
                          value={emailLinkInput}
                          onChange={e => setEmailLinkInput(e.target.value)}
                          placeholder="owner@business.co.tz"
                          className="w-full pl-12 pr-4 h-14 bg-slate-100/90 focus:bg-white border-2 border-transparent focus:border-[#005B3A] rounded-2xl text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-emerald-500/10 transition-all font-semibold"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full h-14 bg-[#00472D] hover:bg-[#003822] text-white rounded-2xl text-sm font-black shadow-lg shadow-emerald-950/20 transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
                    >
                      {loading ? (
                        <RefreshCw className="w-4 h-4 animate-spin text-emerald-200" />
                      ) : (
                        <>
                          <Send className="w-4 h-4 text-emerald-300" />
                          <span>{language === 'sw' ? 'Tuma Kiungo cha Kuingia' : 'Send Sign-In Link'}</span>
                        </>
                      )}
                    </button>
                  </form>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setErrorMsg('');
                  }}
                  className="text-xs font-bold text-slate-600 hover:text-emerald-800 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{language === 'sw' ? 'Rudi kwenye kuingia kwa nenosiri' : 'Back to password sign-in'}</span>
                </button>
              </div>
            )}

            {/* ========================================================= */}
            {/* 2c. EMAIL LINK CROSS-DEVICE CONFIRMATION VIEW */}
            {/* ========================================================= */}
            {authMode === 'email-link-confirm' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-xl font-black text-slate-900 tracking-tight">
                    {language === 'sw' ? 'Thibitisha Barua Pepe Yako' : 'Confirm Your Email to Sign In'}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {language === 'sw'
                      ? 'Umefungua kiungo cha kuingia kwenye kifaa kipya. Tafadhali weka barua pepe yako kuthibitisha na kukamilisha kuingia.'
                      : 'You opened this sign-in link on a different device or browser session. Enter your email address below to complete sign-in safely.'}
                  </p>
                </div>

                <form onSubmit={handleConfirmEmailLinkSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                      {language === 'sw' ? 'Barua Pepe Iliyopokea Kiungo' : 'Email Address'}
                    </label>
                    <div className="relative">
                      <Mail className="w-5 h-5 text-slate-500 absolute left-4 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        required
                        value={emailLinkInput}
                        onChange={e => setEmailLinkInput(e.target.value)}
                        placeholder="owner@business.co.tz"
                        className="w-full pl-12 pr-4 h-14 bg-slate-100/90 focus:bg-white border-2 border-transparent focus:border-[#005B3A] rounded-2xl text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-emerald-500/10 transition-all font-semibold"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full h-14 bg-[#00472D] hover:bg-[#003822] text-white rounded-2xl text-sm font-black shadow-lg shadow-emerald-950/20 transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    {loading ? (
                      <RefreshCw className="w-4 h-4 animate-spin text-emerald-200" />
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-emerald-300" />
                        <span>{language === 'sw' ? 'Thibitisha & Ingia Sasa' : 'Confirm Email & Sign In'}</span>
                      </>
                    )}
                  </button>
                </form>

                <button
                  type="button"
                  onClick={() => {
                    if (typeof window !== 'undefined' && window.history?.replaceState) {
                      window.history.replaceState({}, document.title, window.location.pathname);
                    }
                    setAuthMode('login');
                    setErrorMsg('');
                  }}
                  className="text-xs font-bold text-slate-600 hover:text-emerald-800 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{language === 'sw' ? 'Rudi kwenye kuingia kawaida' : 'Back to standard sign-in'}</span>
                </button>
              </div>
            )}

            {/* ========================================================= */}
            {/* 3. FORGOT PASSWORD VIEW */}
            {/* ========================================================= */}
            {authMode === 'forgot' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-xl font-black text-slate-900 tracking-tight">
                    {language === 'sw' ? 'Weka Upya Nenosiri Lako' : 'Reset Your Password'}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {language === 'sw'
                      ? 'Weka barua pepe uliyosajilia duka lako tutakutumia kiungo salama cha kuweka nenosiri jipya.'
                      : 'Enter your registered email address and we will dispatch a secure reset link.'}
                  </p>
                </div>

                {forgotSuccess ? (
                  <div className="space-y-4">
                    <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs space-y-3">
                      <div className="flex items-center gap-2 font-bold text-emerald-950 text-sm">
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
                        <span>{language === 'sw' ? 'Kiungo Kimetengenezwa Kikamilifu!' : 'Reset Link Generated!'}</span>
                      </div>
                      <p className="leading-relaxed">
                        {language === 'sw'
                          ? `Maelekezo na kiungo cha kuweka upya nenosiri yameandaliwa kwa ${forgotEmail}.`
                          : `Password reset instructions and security token are ready for ${forgotEmail}.`}
                      </p>

                      {/* Direct One-Click Instant Reset Button */}
                      {directResetToken && (
                        <div className="pt-2">
                          <button
                            type="button"
                            onClick={() => handleStartDirectReset()}
                            className="w-full py-3.5 px-4 bg-[#004D2E] hover:bg-[#003822] text-white rounded-2xl text-xs sm:text-sm font-black shadow-md shadow-emerald-950/20 transition-all cursor-pointer flex items-center justify-center gap-2"
                          >
                            <KeyRound className="w-4 h-4 text-emerald-300" />
                            <span>
                              {language === 'sw'
                                ? 'Weka Nenosiri Jipya Moja kwa Moja Sasa'
                                : 'Set New Password Right Now (Direct)'}
                            </span>
                            <ArrowRight className="w-4 h-4 text-emerald-300" />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Email Not Received & Troubleshooting Assistant */}
                    <div className="p-4 rounded-2xl bg-amber-50/90 border border-amber-200 text-amber-950 text-xs space-y-3 shadow-xs">
                      <div className="font-bold text-amber-900 flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 text-amber-600 flex-shrink-0" />
                        <span>
                          {language === 'sw'
                            ? 'Hujapata Barua Pepe Kwenye Kikasha / Spam?'
                            : 'Did Not Receive the Reset Link in Your Inbox?'}
                        </span>
                      </div>
                      <p className="text-[11px] text-amber-800 leading-relaxed">
                        {language === 'sw'
                          ? 'Ikiwa barua pepe haijafika kwenye kikasha chako (kutokana na ucheleweshaji wa mtandao au vichujio vya barua pepe), usijali! Unaweza kubofya kitufe cha kijani hapo juu kuweka nenosiri lako mara moja, au kuomba msimbo kwa SMS:'
                          : 'If your email provider is filtering messages or delayed delivery, you do not need to wait! Click the green button above to reset your password immediately on this device, or request a 6-digit code via SMS:'}
                      </p>

                      {/* SMS Recovery Button */}
                      <div className="flex flex-col sm:flex-row gap-2 pt-1">
                        <button
                          type="button"
                          onClick={handleRequestSmsOtp}
                          disabled={isRequestingSms}
                          className="flex-1 py-2.5 px-3 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
                        >
                          <Smartphone className="w-3.5 h-3.5" />
                          <span>
                            {isRequestingSms
                              ? (language === 'sw' ? 'Inatuma SMS...' : 'Sending SMS...')
                              : (language === 'sw' ? 'Tuma Msimbo kwa SMS' : 'Send Code via SMS')}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAuthMode('login');
                            setLoginIdentifier(forgotEmail);
                            setErrorMsg('');
                          }}
                          className="py-2.5 px-4 bg-white hover:bg-amber-100/60 text-amber-900 border border-amber-300 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                          <span>{language === 'sw' ? 'Rudi Kwenye Kuingia' : 'Back to Login'}</span>
                        </button>
                      </div>

                      {/* SMS OTP verification subform if active */}
                      {smsOtpMode && (
                        <form onSubmit={handleVerifySmsOtp} className="mt-3 p-3 bg-white rounded-xl border border-amber-200 space-y-2.5">
                          <div className="flex items-center gap-1.5 font-bold text-amber-950 text-xs">
                            <MessageSquare className="w-3.5 h-3.5 text-amber-600" />
                            <span>
                              {language === 'sw'
                                ? `Msimbo wa SMS (${smsResetPhoneMasked || 'Namba ya Simu'})`
                                : `SMS OTP Code (${smsResetPhoneMasked || 'Phone'})`}
                            </span>
                          </div>
                          <div className="flex gap-2">
                            <input
                              type="text"
                              maxLength={6}
                              required
                              value={smsOtpInput}
                              onChange={e => setSmsOtpInput(e.target.value.replace(/[^0-9]/g, ''))}
                              placeholder="123456"
                              className="flex-1 px-3 py-2 bg-amber-50/50 border border-amber-300 rounded-xl text-center font-mono font-bold text-base tracking-widest focus:outline-none focus:border-amber-600"
                            />
                            <button
                              type="submit"
                              disabled={isVerifyingOtp || smsOtpInput.length < 4}
                              className="px-4 py-2 bg-[#005B3A] hover:bg-[#00472D] text-white rounded-xl text-xs font-bold transition-all cursor-pointer disabled:opacity-50 flex items-center gap-1"
                            >
                              {isVerifyingOtp ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                              <span>{language === 'sw' ? 'Thibitisha' : 'Verify'}</span>
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {forgotAccountNotFound && (
                      <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-950 text-xs space-y-3">
                        <div className="flex items-center gap-2 font-bold text-rose-900">
                          <AlertTriangle className="w-4 h-4 text-rose-600 flex-shrink-0" />
                          <span>{language === 'sw' ? 'Akaunti Haijapatikana' : 'Account Not Found'}</span>
                        </div>
                        <p className="text-rose-800 leading-relaxed text-[11px]">
                          {language === 'sw'
                            ? `Haikupatikana akaunti yoyote iliyosajiliwa na barua pepe "${forgotEmail}". Hakiki tahajia yako au bofya kitufe cha chini kusajili duka/biashara mpya na barua pepe hii.`
                            : `No registered business account was found for "${forgotEmail}". Check your spelling or click below to register a new store with this email.`}
                        </p>
                        <div className="flex flex-col sm:flex-row gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setRegEmail(forgotEmail);
                              setAuthMode('register');
                              setErrorMsg('');
                              setForgotAccountNotFound(false);
                            }}
                            className="flex-1 py-2.5 px-3 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            <span>{language === 'sw' ? `Sajili Akaunti na ${forgotEmail}` : `Register with ${forgotEmail}`}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setForgotAccountNotFound(false);
                              setErrorMsg('');
                            }}
                            className="py-2.5 px-3 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-xl font-bold text-xs transition-all cursor-pointer"
                          >
                            <span>{language === 'sw' ? 'Jaribu Tena' : 'Try Again'}</span>
                          </button>
                        </div>
                      </div>
                    )}

                    <form onSubmit={handleForgotSubmit} className="space-y-4">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                          {language === 'sw' ? 'Barua Pepe Yako' : 'Your Email Address'}
                        </label>
                        <div className="relative">
                          <Mail className="w-4 h-4 text-emerald-700/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="email"
                            required
                            value={forgotEmail}
                            onChange={e => {
                              setForgotEmail(e.target.value);
                              setForgotAccountNotFound(false);
                            }}
                            placeholder="owner@mybusiness.co.tz"
                            className="w-full pl-10 pr-4 py-2.5 bg-[#F9FCFA] border border-emerald-100 rounded-2xl text-xs sm:text-sm focus:outline-none focus:border-[#005B3A] focus:bg-white font-medium"
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={loading}
                        className="w-full py-3.5 bg-[#005B3A] hover:bg-[#00472D] text-white rounded-2xl text-xs sm:text-sm font-bold shadow-md shadow-emerald-950/20 transition-all cursor-pointer flex items-center justify-center gap-2"
                      >
                        {loading ? (
                          <RefreshCw className="w-4 h-4 animate-spin text-emerald-200" />
                        ) : (
                          <span>{language === 'sw' ? 'Tuma Kiungo cha Nenosiri' : 'Send Reset Link'}</span>
                        )}
                      </button>

                      <div className="flex items-center justify-between text-xs pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setAuthMode('login');
                            setErrorMsg('');
                          }}
                          className="text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                        >
                          {language === 'sw' ? 'Ghairi, rudi kwenye kuingia' : 'Cancel, return to login'}
                        </button>
                        <button
                          type="button"
                          onClick={handleRequestSmsOtp}
                          disabled={isRequestingSms || !forgotEmail}
                          className="text-xs font-bold text-amber-700 hover:text-amber-800 hover:underline cursor-pointer flex items-center gap-1 disabled:opacity-40"
                        >
                          <Smartphone className="w-3.5 h-3.5" />
                          <span>{language === 'sw' ? 'Weka upya kwa SMS' : 'Reset via SMS'}</span>
                        </button>
                      </div>
                    </form>
                  </div>
                )}
              </div>
            )}



            {/* ========================================================= */}
            {/* 6. PASSWORD RESET FORM VIEW */}
            {/* ========================================================= */}
            {authMode === 'reset-password' && (
              <div className="space-y-4">
                {resetSuccess ? (
                  <div className="space-y-4 text-center sm:text-left">
                    <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-emerald-500/10 text-emerald-700 flex items-center justify-center mx-auto sm:mx-0">
                      <CheckCircle2 className="w-8 h-8 text-emerald-600" />
                    </div>

                    <div>
                      <h3 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                        {language === 'sw' ? 'Nenosiri Limewekwa Upya!' : 'Password Reset Complete!'}
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-600 mt-2 leading-relaxed">
                        {language === 'sw'
                          ? 'Nenosiri lako jipya limehifadhiwa kwa usalama. Ujumbe wa taarifa umetumwa kwenye barua pepe yako. Sasa unaweza kuingia kwenye akaunti yako.'
                          : 'Your password has been securely updated. A confirmation notification was sent to your registered email address. You may now sign in.'}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('login');
                        setLoginPassword('');
                        setErrorMsg('');
                      }}
                      className="w-full h-14 bg-[#00472D] hover:bg-[#003822] text-white rounded-2xl text-sm font-black shadow-md shadow-emerald-950/20 transition-all cursor-pointer flex items-center justify-center gap-2"
                    >
                      <span>{language === 'sw' ? 'Ingia na Nenosiri Jipya' : 'Sign In With New Password'}</span>
                      <ArrowRight className="w-4 h-4 text-emerald-300" />
                    </button>
                  </div>
                ) : resetTokenStatus === 'validating' ? (
                  <div className="py-8 text-center space-y-3">
                    <RefreshCw className="w-10 h-10 animate-spin text-emerald-700 mx-auto" />
                    <h3 className="text-lg font-black text-slate-900">
                      {language === 'sw' ? 'Inakagua Kiungo cha Usalama...' : 'Validating Security Token...'}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {language === 'sw'
                        ? 'Tafadhali subiri kidogo wakati mfumo unathibitisha uhalali wa kiungo hiki.'
                        : 'Please wait while we verify the cryptographic reset token.'}
                    </p>
                  </div>
                ) : resetTokenStatus === 'invalid' ? (
                  <div className="space-y-4 text-center sm:text-left">
                    <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-amber-500/10 text-amber-700 flex items-center justify-center mx-auto sm:mx-0">
                      <AlertTriangle className="w-8 h-8 text-amber-600" />
                    </div>

                    <div>
                      <h3 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                        {language === 'sw' ? 'Kiungo Kimekwisha Muda Wake' : 'Reset Link Expired or Invalid'}
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-600 mt-2 leading-relaxed">
                        {resetTokenError ||
                          (language === 'sw'
                            ? 'Kiungo hiki kimekwisha muda wake wa usalama (dakika 30) au kimeshatumika tayari. Tafadhali omba kiungo kipya.'
                            : 'This reset token has expired (30-minute validity) or has already been consumed. Please request a new link.')}
                      </p>
                    </div>

                    <div className="pt-2 space-y-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setAuthMode('forgot');
                          setErrorMsg('');
                          setForgotSuccess(false);
                        }}
                        className="w-full h-14 bg-[#00472D] hover:bg-[#003822] text-white rounded-2xl text-xs sm:text-sm font-bold shadow-md shadow-emerald-950/20 transition-all cursor-pointer flex items-center justify-center gap-2"
                      >
                        <span>{language === 'sw' ? 'Omba Kiungo Kipya cha Nenosiri' : 'Request New Reset Link'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setAuthMode('login');
                          setErrorMsg('');
                        }}
                        className="w-full h-12 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-2xl text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5"
                      >
                        <span>{language === 'sw' ? 'Rudi Kwenye Kuingia' : 'Back to Sign In'}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleResetPasswordSubmit} className="space-y-4">
                    <div>
                      <h3 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                        {language === 'sw' ? 'Weka Nenosiri Jipya' : 'Set a New Password'}
                      </h3>
                      <p className="text-xs text-slate-500 mt-1">
                        {language === 'sw'
                          ? 'Weka nenosiri thabiti lenye angalau herufi 8 na namba kulinda akaunti yako.'
                          : 'Create a strong new password with at least 8 characters including letters and numbers.'}
                      </p>
                    </div>

                    {/* New Password */}
                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                        {language === 'sw' ? 'Nenosiri Jipya' : 'New Password'}
                      </label>
                      <div className="relative">
                        <Lock className="w-5 h-5 text-slate-500 absolute left-4 top-1/2 -translate-y-1/2" />
                        <input
                          type={showNewPassword ? 'text' : 'password'}
                          required
                          value={newPassword}
                          onChange={e => setNewPassword(e.target.value)}
                          placeholder="••••••••"
                          className="w-full pl-12 pr-12 h-14 bg-slate-100/90 focus:bg-white border-2 border-transparent focus:border-[#005B3A] rounded-2xl text-base text-slate-900 focus:outline-none focus:ring-4 focus:ring-emerald-500/10 font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewPassword(!showNewPassword)}
                          className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer p-1"
                        >
                          {showNewPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                        </button>
                      </div>
                    </div>

                    {/* Confirm New Password */}
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                          {language === 'sw' ? 'Thibitisha Nenosiri Jipya' : 'Confirm New Password'}
                        </label>
                        {confirmNewPassword && newPassword === confirmNewPassword && (
                          <span className="text-xs text-emerald-600 font-bold flex items-center gap-1">
                            <Check className="w-3.5 h-3.5" /> Match
                          </span>
                        )}
                        {confirmNewPassword && newPassword !== confirmNewPassword && (
                          <span className="text-xs text-red-500 font-bold flex items-center gap-1">
                            <X className="w-3.5 h-3.5" /> No match
                          </span>
                        )}
                      </div>
                      <div className="relative">
                        <Lock className="w-5 h-5 text-slate-500 absolute left-4 top-1/2 -translate-y-1/2" />
                        <input
                          type={showConfirmNewPassword ? 'text' : 'password'}
                          required
                          value={confirmNewPassword}
                          onChange={e => setConfirmNewPassword(e.target.value)}
                          placeholder="••••••••"
                          className={`w-full pl-12 pr-12 h-14 bg-slate-100/90 focus:bg-white border-2 rounded-2xl text-base text-slate-900 focus:outline-none font-mono ${
                            confirmNewPassword && newPassword !== confirmNewPassword
                              ? 'border-red-400 focus:border-red-500'
                              : 'border-transparent focus:border-[#005B3A]'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmNewPassword(!showConfirmNewPassword)}
                          className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer p-1"
                        >
                          {showConfirmNewPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                        </button>
                      </div>
                    </div>

                    {/* Password criteria checklist */}
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl text-xs space-y-1 text-slate-600">
                      <div className={`flex items-center gap-1.5 ${newPassword.length >= 8 ? 'text-emerald-700 font-bold' : 'text-slate-500'}`}>
                        {newPassword.length >= 8 ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <div className="w-3.5 h-3.5 rounded-full border border-slate-300" />}
                        <span>{language === 'sw' ? 'Angalau herufi 8' : 'At least 8 characters long'}</span>
                      </div>
                      <div className={`flex items-center gap-1.5 ${/[A-Za-z]/.test(newPassword) && /[0-9]/.test(newPassword) ? 'text-emerald-700 font-bold' : 'text-slate-500'}`}>
                        {/[A-Za-z]/.test(newPassword) && /[0-9]/.test(newPassword) ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <div className="w-3.5 h-3.5 rounded-full border border-slate-300" />}
                        <span>{language === 'sw' ? 'Ina herufi na namba' : 'Contains letters and numbers'}</span>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={loading || newPassword.length < 8 || newPassword !== confirmNewPassword}
                      className="w-full h-14 bg-[#00472D] hover:bg-[#003822] text-white rounded-2xl text-sm font-black shadow-md shadow-emerald-950/20 transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
                    >
                      {loading ? (
                        <RefreshCw className="w-4 h-4 animate-spin text-emerald-200" />
                      ) : (
                        <span>{language === 'sw' ? 'Hifadhi Nenosiri Jipya' : 'Update Password'}</span>
                      )}
                    </button>

                    <div className="text-center">
                      <button
                        type="button"
                        onClick={() => {
                          setAuthMode('login');
                          setErrorMsg('');
                        }}
                        className="text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        {language === 'sw' ? 'Ghairi, rudi kwenye kuingia' : 'Cancel, return to login'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>

          {/* Security & Multi-Tenant Data Isolation Guarantee */}
          <div className="mt-6 pt-4 border-t border-slate-200/80 text-center">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-slate-500">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>
                {language === 'sw'
                  ? 'milemarket · Smart Business • Kutenga Data ya Wafanyabiashara kwa Usalama'
                  : 'milemarket · Smart Business • Strict Multi-Tenant Data Isolation'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
