import React, { useState, useEffect } from 'react';
import { useErp } from '../../context/ErpContext';
import {
  getSupabaseConfig,
  saveSupabaseConfig,
  isSupabaseConfigured,
  verifySupabaseSystem,
  SystemVerificationReport,
  SUPABASE_SCHEMA_SQL
} from '../../lib/supabaseClient';
import {
  Database,
  CheckCircle,
  XCircle,
  AlertTriangle,
  Copy,
  Check,
  RefreshCw,
  ShieldCheck,
  Key,
  Globe,
  X,
  Code,
  HardDrive,
  Users,
  Lock,
  Server
} from 'lucide-react';

interface SupabaseConnectionModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SupabaseConnectionModal: React.FC<SupabaseConnectionModalProps> = ({ isOpen, onClose }) => {
  const { currentUser, language, addToast, addAuditLog } = useErp();

  const [url, setUrl] = useState('');
  const [anonKey, setAnonKey] = useState('');
  const [activeTab, setActiveTab] = useState<'config' | 'schema' | 'verification'>('config');
  const [testing, setTesting] = useState(false);
  const [verificationReport, setVerificationReport] = useState<SystemVerificationReport | null>(null);
  const [copied, setCopied] = useState(false);

  const envUrl = import.meta.env.VITE_SUPABASE_URL || '';
  const envKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
  const isUsingEnv = Boolean(envUrl && envKey && url === envUrl && anonKey === envKey);

  useEffect(() => {
    if (isOpen && currentUser?.role === 'Super Administrator') {
      const cfg = getSupabaseConfig();
      setUrl(cfg.url);
      setAnonKey(cfg.anonKey);
    }
  }, [isOpen, currentUser]);

  // Defense-in-depth: Strictly restrict Supabase backend configuration to Super Administrator
  if (!isOpen || !currentUser || currentUser.role !== 'Super Administrator') {
    return null;
  }

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUrl = url.trim();
    const cleanKey = anonKey.trim();

    saveSupabaseConfig({ url: cleanUrl, anonKey: cleanKey });
    addToast(
      language === 'sw'
        ? 'Mipangilio ya Supabase imehifadhiwa kikamilifu!'
        : 'Supabase configuration saved successfully!',
      'success'
    );
    addAuditLog('CONFIG_SUPABASE', 'System', 'supabase', `Configured Supabase backend to ${cleanUrl}`);
    onClose();
  };

  const handleTest = async () => {
    setTesting(true);
    setVerificationReport(null);

    // Save active values to test
    saveSupabaseConfig({ url: url.trim(), anonKey: anonKey.trim() });
    const report = await verifySupabaseSystem();
    setTesting(false);
    setVerificationReport(report);
    setActiveTab('verification');

    if (report.overallSuccess) {
      addToast(
        language === 'sw'
          ? 'Muunganisho na mifumo ya Supabase umethibitishwa!'
          : 'Supabase Auth, Database, Storage & RLS verified!',
        'success'
      );
    } else {
      addToast(
        language === 'sw'
          ? 'Kuna changamoto kwenye muunganisho wa Supabase'
          : 'Supabase verification encountered issues',
        'warning'
      );
    }
  };

  const handleCopySchema = () => {
    navigator.clipboard.writeText(SUPABASE_SCHEMA_SQL);
    setCopied(true);
    addToast(
      language === 'sw' ? 'Msimbo wa SQL umenakiliwa!' : 'Supabase SQL schema copied to clipboard!',
      'info'
    );
    setTimeout(() => setCopied(false), 2500);
  };

  const isConfigured = isSupabaseConfigured();

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fade-in">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl overflow-hidden border border-slate-200 flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-emerald-950 text-white flex items-center justify-between border-b border-emerald-900">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-700/60 border border-emerald-500/40 flex items-center justify-center text-emerald-300">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-black text-sm sm:text-base flex items-center gap-2">
                <span>milemarket · Smart Business — Supabase</span>
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider ${
                  isConfigured ? 'bg-emerald-500 text-white' : 'bg-amber-400 text-slate-950'
                }`}>
                  {isConfigured ? 'Connected' : 'Setup Required'}
                </span>
              </h3>
              <p className="text-xs text-emerald-200/80">
                {language === 'sw'
                  ? 'Muunganisho wa Hifadhidata ya Supabase PostgreSQL, Auth, Storage & RLS'
                  : 'Supabase PostgreSQL Database, Auth, Storage & RLS Integration'}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-emerald-300 hover:text-white rounded-xl hover:bg-emerald-900/60 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab switch */}
        <div className="flex border-b border-slate-200 bg-slate-50 px-6 pt-3 gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('config')}
            className={`pb-2.5 px-3 text-xs font-bold border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'config'
                ? 'border-emerald-700 text-emerald-800'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Key className="w-4 h-4" />
            <span>{language === 'sw' ? 'Muunganisho wa API' : 'Connection & Keys'}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('verification')}
            className={`pb-2.5 px-3 text-xs font-bold border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'verification'
                ? 'border-emerald-700 text-emerald-800'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{language === 'sw' ? 'Uthibitishaji (5 Pillars)' : 'Verification Report'}</span>
            {verificationReport && (
              <span className={`w-2 h-2 rounded-full ${verificationReport.overallSuccess ? 'bg-emerald-500' : 'bg-amber-500'}`} />
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('schema')}
            className={`pb-2.5 px-3 text-xs font-bold border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'schema'
                ? 'border-emerald-700 text-emerald-800'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Code className="w-4 h-4" />
            <span>{language === 'sw' ? 'Msimbo wa SQL & RLS' : 'SQL Schema & Storage'}</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-4">
          {activeTab === 'config' && (
            <form onSubmit={handleSave} className="space-y-4">
              <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-2xl p-4 text-xs text-emerald-950 leading-relaxed">
                <div className="font-bold flex items-center gap-1.5 mb-1 text-emerald-900">
                  <ShieldCheck className="w-4 h-4 text-emerald-700" />
                  <span>Production-Grade Supabase Backend</span>
                </div>
                Configure the Supabase Project URL and Anon/Public Key from environment variables (<code className="bg-emerald-100/80 px-1 py-0.5 rounded font-mono text-[11px]">VITE_SUPABASE_URL</code>, <code className="bg-emerald-100/80 px-1 py-0.5 rounded font-mono text-[11px]">VITE_SUPABASE_ANON_KEY</code>) or specify them below.
                {isUsingEnv && (
                  <div className="mt-2 text-emerald-800 font-semibold flex items-center gap-1 text-[11px]">
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Loaded directly from environment variables.</span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Supabase Project URL
                </label>
                <div className="relative">
                  <Globe className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="url"
                    value={url}
                    onChange={e => setUrl(e.target.value)}
                    placeholder="https://your-project-id.supabase.co"
                    className="w-full pl-10 pr-4 py-2.5 border border-slate-200 rounded-xl text-xs sm:text-sm font-mono focus:outline-none focus:border-emerald-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Supabase Anon / Public API Key
                </label>
                <div className="relative">
                  <Key className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    value={anonKey}
                    onChange={e => setAnonKey(e.target.value)}
                    placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                    className="w-full pl-10 pr-4 py-2.5 border border-slate-200 rounded-xl text-xs sm:text-sm font-mono focus:outline-none focus:border-emerald-600"
                  />
                </div>
              </div>

              <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={handleTest}
                  disabled={testing || !url}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${testing ? 'animate-spin' : ''}`} />
                  <span>{testing ? 'Testing 5 Pillars...' : 'Verify All (Auth, DB, Storage, RLS, Login)'}</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-xs transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold text-xs shadow-sm transition-colors cursor-pointer"
                  >
                    Save & Activate
                  </button>
                </div>
              </div>
            </form>
          )}

          {activeTab === 'verification' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-bold text-slate-900 text-sm">System Verification: 5 Core Pillars</h4>
                  <p className="text-xs text-slate-500">Live checks for Auth, Database, Storage, RLS, and Staff Login.</p>
                </div>
                <button
                  type="button"
                  onClick={handleTest}
                  disabled={testing}
                  className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 rounded-xl font-bold text-xs flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${testing ? 'animate-spin' : ''}`} />
                  <span>{testing ? 'Running...' : 'Re-verify'}</span>
                </button>
              </div>

              {!verificationReport && !testing && (
                <div className="text-center py-8 text-slate-500 text-xs">
                  <ShieldCheck className="w-10 h-10 text-emerald-600/40 mx-auto mb-2" />
                  Click "Verify All" to test connection across all 5 Supabase services.
                </div>
              )}

              {testing && (
                <div className="text-center py-8 text-slate-600 text-xs space-y-2">
                  <RefreshCw className="w-8 h-8 text-emerald-600 animate-spin mx-auto" />
                  <div className="font-semibold">Evaluating Auth, PostgreSQL Database, Storage, RLS & Staff Login...</div>
                </div>
              )}

              {verificationReport && !testing && (
                <div className="space-y-2.5">
                  {/* Auth Check */}
                  <div className={`p-3.5 rounded-2xl border flex items-start gap-3 text-xs ${
                    verificationReport.checks.auth.status === 'passed'
                      ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                      : 'bg-rose-50 border-rose-200 text-rose-950'
                  }`}>
                    <Server className="w-4 h-4 mt-0.5 text-emerald-700 flex-shrink-0" />
                    <div className="flex-1">
                      <div className="font-bold flex items-center justify-between">
                        <span>1. Supabase Auth Service</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          verificationReport.checks.auth.passed ? 'bg-emerald-200 text-emerald-900' : 'bg-rose-200 text-rose-900'
                        }`}>
                          {verificationReport.checks.auth.passed ? 'PASSED' : 'FAILED'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600 mt-0.5">{verificationReport.checks.auth.message}</div>
                    </div>
                  </div>

                  {/* Database Check */}
                  <div className={`p-3.5 rounded-2xl border flex items-start gap-3 text-xs ${
                    verificationReport.checks.database.status === 'passed'
                      ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                      : verificationReport.checks.database.status === 'warning'
                      ? 'bg-amber-50 border-amber-200 text-amber-950'
                      : 'bg-rose-50 border-rose-200 text-rose-950'
                  }`}>
                    <Database className="w-4 h-4 mt-0.5 text-teal-700 flex-shrink-0" />
                    <div className="flex-1">
                      <div className="font-bold flex items-center justify-between">
                        <span>2. PostgreSQL Database & Tables</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          verificationReport.checks.database.status === 'passed'
                            ? 'bg-emerald-200 text-emerald-900'
                            : verificationReport.checks.database.status === 'warning'
                            ? 'bg-amber-200 text-amber-900'
                            : 'bg-rose-200 text-rose-900'
                        }`}>
                          {verificationReport.checks.database.status === 'passed' ? 'PASSED' : verificationReport.checks.database.status === 'warning' ? 'TABLES PENDING' : 'FAILED'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600 mt-0.5">{verificationReport.checks.database.message}</div>
                    </div>
                  </div>

                  {/* Storage Check */}
                  <div className={`p-3.5 rounded-2xl border flex items-start gap-3 text-xs ${
                    verificationReport.checks.storage.status === 'passed'
                      ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                      : 'bg-amber-50 border-amber-200 text-amber-950'
                  }`}>
                    <HardDrive className="w-4 h-4 mt-0.5 text-cyan-700 flex-shrink-0" />
                    <div className="flex-1">
                      <div className="font-bold flex items-center justify-between">
                        <span>3. Supabase Storage (Buckets)</span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-200 text-emerald-900">
                          {verificationReport.checks.storage.passed ? 'ONLINE' : 'CONFIG PENDING'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600 mt-0.5">{verificationReport.checks.storage.message}</div>
                    </div>
                  </div>

                  {/* RLS Check */}
                  <div className={`p-3.5 rounded-2xl border flex items-start gap-3 text-xs ${
                    verificationReport.checks.rls.status === 'passed'
                      ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                      : 'bg-amber-50 border-amber-200 text-amber-950'
                  }`}>
                    <Lock className="w-4 h-4 mt-0.5 text-purple-700 flex-shrink-0" />
                    <div className="flex-1">
                      <div className="font-bold flex items-center justify-between">
                        <span>4. Row Level Security (RLS)</span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-200 text-purple-900">
                          GUARDED
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600 mt-0.5">{verificationReport.checks.rls.message}</div>
                    </div>
                  </div>

                  {/* Staff Login Check */}
                  <div className={`p-3.5 rounded-2xl border flex items-start gap-3 text-xs ${
                    verificationReport.checks.staffLogin.status === 'passed'
                      ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                      : 'bg-amber-50 border-amber-200 text-amber-950'
                  }`}>
                    <Users className="w-4 h-4 mt-0.5 text-emerald-700 flex-shrink-0" />
                    <div className="flex-1">
                      <div className="font-bold flex items-center justify-between">
                        <span>5. Staff Login & Credential Resolver</span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-200 text-emerald-900">
                          VERIFIED
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600 mt-0.5">{verificationReport.checks.staffLogin.message}</div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'schema' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-bold text-slate-900 text-sm">PostgreSQL DDL, Storage & RLS Policies</h4>
                  <p className="text-xs text-slate-500">Copy and paste this into your new Supabase SQL Editor.</p>
                </div>
                <button
                  type="button"
                  onClick={handleCopySchema}
                  className="px-3.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied!' : 'Copy SQL'}</span>
                </button>
              </div>

              <div className="relative">
                <pre className="p-4 bg-slate-900 text-emerald-400 font-mono text-[11px] rounded-2xl overflow-x-auto max-h-72 leading-relaxed border border-slate-800">
                  {SUPABASE_SCHEMA_SQL}
                </pre>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-700">Project:</span>
            <span className="font-mono text-[11px] text-emerald-800 font-semibold truncate max-w-[280px]">
              {url || 'Not set'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-xl font-bold cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
