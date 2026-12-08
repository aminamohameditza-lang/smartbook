/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import {
  AlertTriangle,
  RefreshCw,
  Wifi,
  WifiOff,
  CheckCircle2,
  XCircle,
  Database,
  ArrowRight,
  HardDrive,
  Settings,
  Copy,
  Check,
  ShieldCheck,
  Key,
  Globe,
  HelpCircle,
  Zap
} from 'lucide-react';
import {
  getSupabaseConfig,
  saveSupabaseConfig,
  clearCachedSupabaseClient,
  testSupabaseConnection,
  DEFAULT_SUPABASE_URL,
  DEFAULT_SUPABASE_ANON_KEY,
  SystemVerificationReport
} from '../../lib/supabaseClient';
import { getIndexedDBSummary } from '../../services/indexedDbStorage';
import { setSimulatedOffline } from '../../services/offlineSyncService';

interface SupabaseConnectionCheckScreenProps {
  errorMessage: string;
  details?: any;
  onRetry: () => Promise<void>;
  onContinueOffline: () => void;
  onForceOffline?: () => void;
}

export const SupabaseConnectionCheckScreen: React.FC<SupabaseConnectionCheckScreenProps> = ({
  errorMessage,
  details,
  onRetry,
  onContinueOffline,
  onForceOffline
}) => {
  const currentConfig = getSupabaseConfig();
  const [isTesting, setIsTesting] = useState(false);
  const [testReport, setTestReport] = useState<SystemVerificationReport | null>(null);
  const [testFeedback, setTestFeedback] = useState<{ success: boolean; message: string } | null>(null);
  const [showConfig, setShowConfig] = useState(false);
  const [urlInput, setUrlInput] = useState(currentConfig.url || '');
  const [keyInput, setKeyInput] = useState(currentConfig.anonKey || '');
  const [copied, setCopied] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [idbSummary, setIdbSummary] = useState<{
    available: boolean;
    productsCount: number;
    ordersCount: number;
    branchesCount: number;
    staffCount: number;
    updatedAt: string | null;
  } | null>(null);

  useEffect(() => {
    // Inspect local IndexedDB state on mount
    getIndexedDBSummary()
      .then((summary) => setIdbSummary(summary))
      .catch(() => {});
  }, []);

  const handleTestConnection = async () => {
    setIsTesting(true);
    setTestFeedback(null);
    try {
      clearCachedSupabaseClient();
      const res = await testSupabaseConnection();
      setTestReport(res.details || null);
      setTestFeedback({
        success: res.success,
        message: res.message
      });

      if (res.success) {
        setTimeout(async () => {
          await onRetry();
        }, 1200);
      }
    } catch (err: any) {
      setTestFeedback({
        success: false,
        message: err?.message || 'Unexpected error occurred while testing connection.'
      });
    } finally {
      setIsTesting(false);
    }
  };

  const handleForceOffline = () => {
    // Manually force offline mode so all app services seamlessly operate in local-authoritative mode
    setSimulatedOffline(true);
    if (onForceOffline) {
      onForceOffline();
    } else {
      onContinueOffline();
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim() || !keyInput.trim()) return;

    saveSupabaseConfig({
      url: urlInput.trim(),
      anonKey: keyInput.trim()
    });

    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 2500);

    // Automatically trigger test
    await handleTestConnection();
  };

  const handleRestoreDefaults = async () => {
    setUrlInput(DEFAULT_SUPABASE_URL);
    setKeyInput(DEFAULT_SUPABASE_ANON_KEY);
    saveSupabaseConfig({
      url: DEFAULT_SUPABASE_URL,
      anonKey: DEFAULT_SUPABASE_ANON_KEY
    });
    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 2500);
    await handleTestConnection();
  };

  const handleCopyDiagnostics = () => {
    const diagnosticPayload = {
      timestamp: new Date().toISOString(),
      error: errorMessage,
      details: details ? String(details) : null,
      configuredUrl: currentConfig.url,
      anonKeyLength: currentConfig.anonKey?.length || 0,
      browserOnline: typeof navigator !== 'undefined' ? navigator.onLine : null,
      indexedDBCache: idbSummary,
      verificationReport: testReport
    };

    navigator.clipboard.writeText(JSON.stringify(diagnosticPayload, null, 2)).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const isBrowserOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;

  return (
    <div className="min-h-screen bg-[#F0EEEB] text-slate-800 flex flex-col justify-center items-center p-4 sm:p-6 lg:p-8 font-sans">
      <div className="w-full max-w-2xl bg-white rounded-2xl shadow-xl border border-slate-200/90 overflow-hidden">
        {/* Header Bar */}
        <div className="bg-slate-900 text-white p-6 sm:p-8 border-b border-slate-800">
          <div className="flex items-center justify-between gap-4 mb-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400">
                <Database className="w-5 h-5" />
              </div>
              <div>
                <span className="text-xs uppercase tracking-wider font-semibold text-slate-400">
                  milemarket · Smart Business
                </span>
                <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                  Supabase Connection Check
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium ${
                  isBrowserOnline
                    ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/20'
                    : 'bg-red-500/10 text-red-300 border border-red-500/20'
                }`}
              >
                {isBrowserOnline ? (
                  <>
                    <Wifi className="w-3.5 h-3.5 text-emerald-400" />
                    Online
                  </>
                ) : (
                  <>
                    <WifiOff className="w-3.5 h-3.5 text-red-400" />
                    Offline
                  </>
                )}
              </span>
            </div>
          </div>

          <p className="text-sm text-slate-300 leading-relaxed">
            The application encountered a server initialization error or timeout while establishing communication with Supabase. You can check the connection or manually force offline mode to access your local data immediately.
          </p>
        </div>

        {/* Content Body */}
        <div className="p-6 sm:p-8 space-y-6">
          {/* Main Error Alert */}
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-3.5">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <h2 className="text-sm font-semibold text-amber-950 mb-1">
                Server Initialization Failure / Timeout
              </h2>
              <p className="text-xs sm:text-sm text-amber-800 font-mono break-all leading-normal">
                {errorMessage}
              </p>
            </div>
          </div>

          {/* Local IndexedDB Storage Availability Banner */}
          <div className="p-4 rounded-xl bg-emerald-50/80 border border-emerald-200 text-emerald-950 flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <HardDrive className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold text-emerald-900 mb-0.5 flex items-center gap-2">
                  <span>Local IndexedDB & Browser Cache</span>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-200/80 text-emerald-900">
                    Ready
                  </span>
                </h3>
                <p className="text-xs text-emerald-800 leading-relaxed">
                  {idbSummary && idbSummary.available
                    ? `${idbSummary.productsCount} products, ${idbSummary.ordersCount} orders, and ${idbSummary.staffCount} staff records are securely cached locally in your browser's IndexedDB.`
                    : 'Local offline database is active. Point of sale checkout, inventory catalog, and barcode scanning are available without cloud connectivity.'}
                </p>
              </div>
            </div>
          </div>

          {/* Test Feedback Notice if user clicked Check Connection */}
          {testFeedback && (
            <div
              className={`p-4 rounded-xl border flex items-start gap-3.5 ${
                testFeedback.success
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              {testFeedback.success ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              )}
              <div className="flex-1 min-w-0">
                <h3 className="text-sm font-semibold mb-0.5">
                  {testFeedback.success ? 'Connection Established!' : 'Connection Check Failed'}
                </h3>
                <p className="text-xs sm:text-sm leading-normal">
                  {testFeedback.message}
                </p>
              </div>
            </div>
          )}

          {/* Verification Checks Breakdown if report exists */}
          {testReport && testReport.checks && (
            <div className="border border-slate-200 rounded-xl p-4 bg-slate-50 space-y-3">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700 pb-2 border-b border-slate-200">
                <span>Supabase Core Services Probe</span>
                <span className="text-slate-500 font-mono">{testReport.projectUrl}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {Object.entries(testReport.checks).map(([key, check]) => {
                  const isPassed = check.passed && check.status === 'passed';
                  const isWarning = check.status === 'warning';
                  return (
                    <div
                      key={key}
                      className="p-2.5 rounded-lg border bg-white flex items-start gap-2 text-xs"
                    >
                      {isPassed ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      ) : isWarning ? (
                        <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0 flex-1">
                        <span className="font-semibold capitalize text-slate-800">
                          {key}:
                        </span>{' '}
                        <span className="text-slate-600 leading-tight">
                          {check.message}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Primary Action Buttons: Check Connection & Manual Force Offline Mode */}
          <div className="space-y-3 pt-2">
            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={handleTestConnection}
                disabled={isTesting}
                className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-slate-900 text-white font-medium text-sm hover:bg-slate-800 active:bg-slate-950 transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${isTesting ? 'animate-spin' : ''}`} />
                <span>{isTesting ? 'Testing Connection...' : 'Check Connection'}</span>
              </button>

              <button
                type="button"
                onClick={handleForceOffline}
                className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-amber-600 text-white font-medium text-sm hover:bg-amber-700 active:bg-amber-800 transition-colors shadow-sm cursor-pointer"
              >
                <HardDrive className="w-4 h-4 text-amber-100" />
                <span>Force Offline Mode</span>
                <ArrowRight className="w-4 h-4 text-amber-200" />
              </button>
            </div>

            <p className="text-center text-xs text-slate-500">
              Click <strong className="text-slate-700">Force Offline Mode</strong> to immediately access the app UI with your local IndexedDB records without blocking operations.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-600 flex items-start gap-3">
            <HelpCircle className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              <strong>Offline Resilience:</strong> In Forced Offline Mode, all cashier sales, barcode scans, stock updates, and receipts continue working locally. Transactions are queued in your browser's persistent queue and will automatically sync once your connection to the Supabase database is re-established.
            </p>
          </div>

          {/* Configuration Accordion */}
          <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
            <button
              type="button"
              onClick={() => setShowConfig(!showConfig)}
              className="w-full px-4 py-3 flex items-center justify-between text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer text-left"
            >
              <div className="flex items-center gap-2">
                <Settings className="w-4 h-4 text-slate-500" />
                <span>Configure Supabase Project Credentials</span>
              </div>
              <span className="text-slate-400 font-normal">
                {showConfig ? 'Hide details' : 'Edit URL & Key'}
              </span>
            </button>

            {showConfig && (
              <div className="p-4 border-t border-slate-100 bg-slate-50/50 space-y-4">
                <form onSubmit={handleSaveConfig} className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                      <Globe className="w-3.5 h-3.5 text-slate-400" />
                      Supabase Project URL
                    </label>
                    <input
                      type="url"
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                      placeholder="https://your-project.supabase.co"
                      required
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 bg-white font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                      <Key className="w-3.5 h-3.5 text-slate-400" />
                      Supabase Anon (Public) Key
                    </label>
                    <textarea
                      value={keyInput}
                      onChange={(e) => setKeyInput(e.target.value)}
                      placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                      required
                      rows={2}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 bg-white font-mono"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="submit"
                      disabled={isTesting}
                      className="px-4 py-2 bg-slate-900 text-white rounded-lg text-xs font-semibold hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      Save & Test Connection
                    </button>
                    <button
                      type="button"
                      onClick={handleRestoreDefaults}
                      disabled={isTesting}
                      className="px-4 py-2 bg-white text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold hover:bg-slate-100 transition-colors cursor-pointer"
                    >
                      Restore Verified Defaults
                    </button>
                    {saveSuccess && (
                      <span className="text-xs text-emerald-600 font-semibold flex items-center gap-1">
                        <Check className="w-3.5 h-3.5" /> Saved!
                      </span>
                    )}
                  </div>
                </form>
              </div>
            )}
          </div>

          {/* Copy Diagnostics Button */}
          <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs text-slate-500">
            <span>Need assistance from IT Support?</span>
            <button
              type="button"
              onClick={handleCopyDiagnostics}
              className="inline-flex items-center gap-1.5 text-slate-700 hover:text-slate-900 font-medium cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="text-emerald-600 font-semibold">Diagnostics Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Diagnostic Report</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
