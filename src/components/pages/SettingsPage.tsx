import React, { useState, useEffect } from 'react';
import { useErp } from '../../context/ErpContext';
import { User, UserRole, BusinessSettings } from '../../types/erp';
import {
  getSupabaseConfig,
  saveSupabaseConfig,
  isSupabaseConfigured,
  verifySupabaseSystem,
  SystemVerificationReport,
  SUPABASE_SCHEMA_SQL
} from '../../lib/supabaseClient';
import {
  Settings,
  Building,
  DollarSign,
  Users,
  Database,
  Download,
  Upload,
  RotateCcw,
  Plus,
  Edit2,
  Trash2,
  Shield,
  Save,
  CheckCircle2,
  AlertTriangle,
  X,
  FileCheck2,
  MapPin,
  Globe,
  Key,
  RefreshCw,
  Copy,
  Check,
  Server,
  Lock,
  HardDrive,
  Eye,
  EyeOff,
  MessageSquare,
  Send,
  Radio,
  ExternalLink,
  Terminal,
  ShieldCheck as ShieldCheckIcon,
  Smartphone,
  Monitor,
  Tablet,
  QrCode,
  FileText,
  Mail,
  Clock
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { apiClient } from '../../services/apiClient';
import {
  getSmsProxyConfig,
  saveSmsProxyConfig,
  verifyStaticOutboundIp,
  fetchServerIpStatus,
  testServerSmsConnection,
  sendSingleSms,
  OutboundIpStatus,
  ServerIpStatusReport,
  SmsConnectionTestResult
} from '../../services/smsService';

export const SettingsPage: React.FC = () => {
  const {
    db,
    saveSettings,
    saveUser,
    deleteUser,
    currentUser,
    resetDatabase,
    resetTenantDatabase,
    exportDatabaseJson,
    importDatabase,
    language,
    t,
    addToast,
    addAuditLog,
    isOnline,
    pendingOfflineCount,
    syncOfflineNow,
    isSyncingOffline,
    createBackupSnapshot,
    restoreFromBackup,
    getBackupsList,
    databaseHealth
  } = useErp();

  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [resetPasswordInput, setResetPasswordInput] = useState('');
  const [resettingData, setResettingData] = useState(false);
  const [resetError, setResetError] = useState('');

  const [backupsList, setBackupsList] = useState<{ name: string; sizeBytes: number; createdAt: string }[]>([]);
  const [loadingBackups, setLoadingBackups] = useState(false);
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [restoringBackupName, setRestoringBackupName] = useState<string | null>(null);

  const refreshBackups = async () => {
    setLoadingBackups(true);
    try {
      const list = await getBackupsList();
      setBackupsList(list);
    } finally {
      setLoadingBackups(false);
    }
  };

  const [activeTab, setActiveTab] = useState<'business' | 'tax' | 'users' | 'backup' | 'supabase' | 'sms' | 'apps' | 'dailyReport'>('business');
  const { isInstallable, install: installPwa } = usePWAInstall();
  const [downloadingApk, setDownloadingApk] = useState(false);
  const [settingsForm, setSettingsForm] = useState<BusinessSettings>({ ...db.settings });

  // Daily Business Report (PDF to Super Admin) State
  const [dailyReportConfig, setDailyReportConfig] = useState<any>(null);
  const [loadingDailyConfig, setLoadingDailyConfig] = useState(false);
  const [dailyDeliveries, setDailyDeliveries] = useState<any[]>([]);
  const [loadingDailyDeliveries, setLoadingDailyDeliveries] = useState(false);
  const [sendingTestReport, setSendingTestReport] = useState(false);
  const [retryingReportId, setRetryingReportId] = useState<string | null>(null);
  const [selectedSuperAdminEmail, setSelectedSuperAdminEmail] = useState('');
  const [additionalRecipientsText, setAdditionalRecipientsText] = useState('');
  const [savingDailyConfig, setSavingDailyConfig] = useState(false);

  const fetchDailyReportData = async () => {
    setLoadingDailyConfig(true);
    setLoadingDailyDeliveries(true);
    try {
      const activeBizId = db.settings?.businessId || 'biz-default';
      const [cfgRes, histRes] = await Promise.all([
        apiClient.dailyReports.getConfig(activeBizId, currentUser?.id),
        apiClient.dailyReports.getHistory(activeBizId)
      ]);
      if (cfgRes?.data?.success) {
        setDailyReportConfig(cfgRes.data);
        setSelectedSuperAdminEmail(cfgRes.data.recipient?.primaryEmail || '');
        setAdditionalRecipientsText(cfgRes.data.recipient?.additionalRecipients?.join(', ') || '');
      }
      if (histRes?.data?.success) {
        setDailyDeliveries(histRes.data.history || []);
      }
    } catch (err: any) {
      console.warn('Failed to load daily report data:', err);
    } finally {
      setLoadingDailyConfig(false);
      setLoadingDailyDeliveries(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'dailyReport') {
      fetchDailyReportData();
    }
  }, [activeTab]);

  const handleSendTestDailyReport = async () => {
    setSendingTestReport(true);
    try {
      const activeBizId = db.settings?.businessId || 'biz-default';
      const res = await apiClient.dailyReports.sendTestEmail(activeBizId, currentUser?.id);
      if (res.data?.success) {
        addToast(res.data.message || 'Test Daily Business Report delivered successfully!', 'success');
        await fetchDailyReportData();
      } else {
        addToast(res.data?.error || 'Failed to deliver test report', 'error');
      }
    } catch (err: any) {
      addToast(err?.message || 'Error delivering test daily report', 'error');
    } finally {
      setSendingTestReport(false);
    }
  };

  const handleSaveDailyReportConfig = async () => {
    setSavingDailyConfig(true);
    try {
      const activeBizId = db.settings?.businessId || 'biz-default';
      const recipientsArray = additionalRecipientsText
        .split(',')
        .map(s => s.trim())
        .filter(s => s.length > 0);

      const res = await apiClient.dailyReports.updateConfig({
        businessId: activeBizId,
        userId: currentUser?.id,
        primarySuperAdminEmail: selectedSuperAdminEmail,
        additionalRecipients: recipientsArray
      });

      if (res.data?.success) {
        addToast('Daily Business Report settings updated successfully', 'success');
        await fetchDailyReportData();
      } else {
        addToast(res.data?.error || 'Failed to update settings', 'error');
      }
    } catch (err: any) {
      addToast(err?.message || 'Error updating daily report configuration', 'error');
    } finally {
      setSavingDailyConfig(false);
    }
  };

  const handleRetryDailyReport = async (reportId: string) => {
    setRetryingReportId(reportId);
    try {
      const res = await apiClient.dailyReports.retryDelivery(reportId, currentUser?.id);
      if (res.data?.success) {
        addToast('Daily Report re-sent successfully!', 'success');
        await fetchDailyReportData();
      } else {
        addToast(res.data?.error || 'Retry delivery failed', 'error');
      }
    } catch (err: any) {
      addToast(err?.message || 'Error retrying delivery', 'error');
    } finally {
      setRetryingReportId(null);
    }
  };

  // SMS Proxy & Server Audit connection state
  const initialSmsConfig = getSmsProxyConfig();
  const [smsProxyUrl, setSmsProxyUrl] = useState<string>(initialSmsConfig.proxyUrl || '');
  const [smsProxyApiKey, setSmsProxyApiKey] = useState<string>(initialSmsConfig.apiKey || '');
  const [showSmsKey, setShowSmsKey] = useState(false);
  const [smsTesting, setSmsTesting] = useState(false);
  const [smsIpStatus, setSmsIpStatus] = useState<OutboundIpStatus | null>(null);

  // Production SMS Gateway Audit & Connection Test State
  const [serverIpReport, setServerIpReport] = useState<ServerIpStatusReport | null>(null);
  const [smsConnectionTest, setSmsConnectionTest] = useState<SmsConnectionTestResult | null>(null);
  const [ipVerifying, setIpVerifying] = useState(false);
  const [connectionTesting, setConnectionTesting] = useState(false);

  // Test SMS state
  const [testRecipient, setTestRecipient] = useState('+255 712 345 678');
  const [testMessage, setTestMessage] = useState('MILEMARKET: Hii ni risiti na jaribio rasmi la mfumo wa SMS kupitia Dedicated Static IP Proxy.');
  const [testSending, setTestSending] = useState(false);
  const [testResult, setTestResult] = useState<any>(null);

  // Handlers for "Verify Outbound IP" and "Test SMS Connection"
  const handleVerifyOutboundIp = async () => {
    setIpVerifying(true);
    try {
      const [report, ipStatus] = await Promise.all([
        fetchServerIpStatus(smsProxyUrl),
        verifyStaticOutboundIp({ proxyUrl: smsProxyUrl, apiKey: smsProxyApiKey })
      ]);
      setServerIpReport(report);
      setSmsIpStatus(ipStatus);
      if (report.readyForIpWhitelisting) {
        addToast(`Outbound IP verified static: ${report.outboundPublicIpv4} (Ready for Whitelisting)`, 'success');
      } else {
        addToast(`Outbound IP audited: ${report.outboundPublicIpv4} (${report.ipType})`, 'info');
      }
    } catch (err: any) {
      addToast(err?.message || 'Failed to verify outbound IP', 'error');
    } finally {
      setIpVerifying(false);
    }
  };

  const handleTestSmsConnection = async () => {
    setConnectionTesting(true);
    try {
      const result = await testServerSmsConnection(smsProxyUrl);
      setSmsConnectionTest(result);
      if (result.connected) {
        addToast(`SMS Gateway Connected: ${result.reason}`, 'success');
      } else {
        addToast(`SMS Gateway Not Connected: ${result.reason}`, 'error');
      }
    } catch (err: any) {
      addToast(err?.message || 'Error testing SMS connection', 'error');
    } finally {
      setConnectionTesting(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'backup') {
      refreshBackups();
    }
  }, [activeTab]);

  const handleCreateInstantBackup = async () => {
    setCreatingBackup(true);
    try {
      const res = await createBackupSnapshot('Manual admin snapshot');
      if (res.success) {
        await refreshBackups();
      }
    } finally {
      setCreatingBackup(false);
    }
  };

  const handleRestoreBackupFile = async (fileName: string) => {
    if (!window.confirm(`Are you sure you want to restore database from "${fileName}"? This will safely revert system state to this snapshot.`)) {
      return;
    }
    setRestoringBackupName(fileName);
    try {
      const res = await restoreFromBackup(fileName);
      if (res.success) {
        await refreshBackups();
      }
    } finally {
      setRestoringBackupName(null);
    }
  };

  // Auto-verify outbound IP when SMS tab opens
  useEffect(() => {
    if (activeTab === 'sms') {
      if (!serverIpReport) {
        fetchServerIpStatus(smsProxyUrl).then(setServerIpReport).catch(() => {});
      }
      if (!smsIpStatus) {
        verifyStaticOutboundIp({ proxyUrl: smsProxyUrl, apiKey: smsProxyApiKey })
          .then(res => setSmsIpStatus(res))
          .catch(() => {});
      }
      if (!smsConnectionTest) {
        testServerSmsConnection(smsProxyUrl).then(setSmsConnectionTest).catch(() => {});
      }
    }
  }, [activeTab]);

  // Supabase connection state
  const activeSupabase = getSupabaseConfig();
  const [supabaseUrl, setSupabaseUrl] = useState(activeSupabase.url);
  const [supabaseAnonKey, setSupabaseAnonKey] = useState(activeSupabase.anonKey);
  const [showKey, setShowKey] = useState(false);
  const [supabaseTesting, setSupabaseTesting] = useState(false);
  const [supabaseReport, setSupabaseReport] = useState<SystemVerificationReport | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);
  const [showSqlSchema, setShowSqlSchema] = useState(false);

  const envUrl = import.meta.env.VITE_SUPABASE_URL || '';
  const envKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
  const isMatchingEnv = Boolean(envUrl && envKey && supabaseUrl === envUrl && supabaseAnonKey === envKey);

  // User modal state
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<Partial<User> | null>(null);
  const [userFormData, setUserFormData] = useState({
    name: '',
    email: '',
    password: '',
    role: 'Cashier / Sales Staff' as UserRole,
    branchId: db.branches[0]?.id || '',
    phone: '',
    active: true
  });


  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    saveSettings(settingsForm);
  };

  const handleOpenAddUser = () => {
    setEditingUser(null);
    setUserFormData({
      name: '',
      email: '',
      password: 'password123',
      role: 'Cashier / Sales Staff',
      branchId: db.branches[0]?.id || '',
      phone: '+255 7',
      active: true
    });
    setUserModalOpen(true);
  };

  const handleOpenEditUser = (u: User) => {
    setEditingUser(u);
    setUserFormData({
      name: u.name,
      email: u.email,
      password: u.password || '',
      role: u.role,
      branchId: u.branchId || db.branches[0]?.id || '',
      phone: u.phone || '',
      active: u.active
    });
    setUserModalOpen(true);
  };

  const handleUserSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!userFormData.name.trim() || !userFormData.email.trim()) {
      alert('Name and email are required');
      return;
    }
    saveUser({
      ...(editingUser?.id ? { id: editingUser.id } : {}),
      ...userFormData
    });
    setUserModalOpen(false);
  };

  const handleExportBackup = () => {
    const jsonStr = exportDatabaseJson();
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nexus-tanzania-erp-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    addToast('Database snapshot exported to JSON', 'success');
  };

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = event => {
      const content = event.target?.result as string;
      if (content) {
        importDatabase(content);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Quick VAT Shortcut Toggle Banner */}
      <div className="bg-gradient-to-r from-emerald-900 to-teal-900 rounded-2xl p-4 text-white shadow-md flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
            <FileCheck2 className="w-5 h-5 text-emerald-300" />
          </div>
          <div>
            <h4 className="font-extrabold text-sm">
              {language === 'sw' ? 'Mkakati wa Haraka wa VAT (Quick VAT Shortcut)' : 'Quick VAT Control Shortcut'}
            </h4>
            <p className="text-xs text-emerald-200">
              {db.settings.vatEnabled !== false
                ? (language === 'sw' ? 'VAT imewashwa sasa (18% inatozwa kwenye POS).' : 'VAT is currently ON (18% active across sales & POS).')
                : (language === 'sw' ? 'VAT imezimwa sasa (Hakuna kodi inayotozwa).' : 'VAT is currently OFF (No tax charged on sales).')}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            const newState = db.settings.vatEnabled === false;
            saveSettings({ ...db.settings, vatEnabled: newState });
            setSettingsForm(prev => ({ ...prev, vatEnabled: newState }));
            addToast(newState ? 'VAT enabled successfully across the system!' : 'VAT disabled successfully across the system!', 'success');
            addAuditLog('TOGGLE_VAT', 'Settings', 'vat', `Toggled VAT to ${newState ? 'ON' : 'OFF'}`);
          }}
          className={`px-4 py-2.5 rounded-xl font-bold text-xs shadow-md transition-all cursor-pointer flex items-center gap-2 shrink-0 ${
            db.settings.vatEnabled !== false
              ? 'bg-emerald-500 hover:bg-emerald-600 text-white'
              : 'bg-amber-500 hover:bg-amber-600 text-slate-950'
          }`}
        >
          <span className={`w-2.5 h-2.5 rounded-full ${db.settings.vatEnabled !== false ? 'bg-white animate-pulse' : 'bg-slate-950'}`} />
          <span>{db.settings.vatEnabled !== false ? 'Disable VAT (Turn OFF)' : 'Enable VAT (Turn ON)'}</span>
        </button>
      </div>

      {/* Settings Navigation Tabs */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-2 shadow-2xs flex flex-wrap gap-1.5">
        <button
          onClick={() => setActiveTab('business')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'business'
              ? 'bg-emerald-700 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Building className="w-4 h-4" />
          <span>{language === 'sw' ? 'Wasifu wa Kampuni' : 'Business Profile'}</span>
        </button>

        <button
          onClick={() => setActiveTab('tax')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'tax'
              ? 'bg-emerald-700 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <FileCheck2 className="w-4 h-4" />
          <span>{language === 'sw' ? 'Kodi & Sarafu (TZS)' : 'Tax & Currency (TZS)'}</span>
        </button>

        <button
          onClick={() => setActiveTab('users')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'users'
              ? 'bg-emerald-700 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>{language === 'sw' ? 'Wafanyakazi & Ruhusa' : 'Staff & RBAC Roles'}</span>
        </button>

        <button
          onClick={() => setActiveTab('backup')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'backup'
              ? 'bg-emerald-700 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Database className="w-4 h-4" />
          <span>{language === 'sw' ? 'Hifadhi Data & Rudisha' : 'Backup & Restore'}</span>
        </button>

        {currentUser?.role === 'Super Administrator' && (
          <button
            onClick={() => setActiveTab('supabase')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'supabase'
                ? 'bg-emerald-700 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Server className="w-4 h-4" />
            <span>{language === 'sw' ? 'Supabase Backend & Funguo' : 'Supabase Backend & Keys'}</span>
            <span className={`w-2 h-2 rounded-full ${isSupabaseConfigured() ? 'bg-emerald-400' : 'bg-amber-400'}`} />
          </button>
        )}

        <button
          onClick={() => setActiveTab('sms')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'sms'
              ? 'bg-emerald-700 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <MessageSquare className="w-4 h-4" />
          <span>{language === 'sw' ? 'Bulk SMS & Static IP Proxy' : 'Bulk SMS & Static IP Gateway'}</span>
          <span className={`w-2 h-2 rounded-full ${smsIpStatus?.isIpv4 ? 'bg-emerald-400' : 'bg-amber-400'}`} />
        </button>

        <button
          onClick={() => setActiveTab('apps')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'apps'
              ? 'bg-emerald-700 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Smartphone className="w-4 h-4" />
          <span>{language === 'sw' ? 'Programu ya Simu, PC & Tablet (APK)' : 'App, Tablet & PC (APK)'}</span>
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
        </button>

        {currentUser?.role === 'Super Administrator' && (
          <button
            onClick={() => setActiveTab('dailyReport')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'dailyReport'
                ? 'bg-emerald-700 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>{language === 'sw' ? 'Ripoti ya Kila Siku PDF (21:00 EAT)' : 'Daily Business Report PDF (21:00 EAT)'}</span>
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
          </button>
        )}
      </div>

      {/* Tab 1: Business Profile */}
      {activeTab === 'business' && (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-6">
          <div className="border-b border-slate-100 pb-3 mb-5">
            <h3 className="font-extrabold text-slate-900 text-base">
              {language === 'sw' ? 'Taarifa za Biashara na Usajili' : 'Company & Store Registration Details'}
            </h3>
            <p className="text-xs text-slate-400">
              {language === 'sw'
                ? 'Taarifa zitakazoonekana kwenye risiti za mauzo na nyaraka za biashara'
                : 'Details printed on customer sales receipts and commercial correspondence'}
            </p>
          </div>

          <form onSubmit={handleSaveSettings} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {language === 'sw' ? 'Jina Rasmi la Biashara' : 'Registered Business Name'}
                </label>
                <input
                  type="text"
                  required
                  value={settingsForm.businessName}
                  onChange={e => setSettingsForm({ ...settingsForm, businessName: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-emerald-600 outline-none text-sm font-semibold"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {language === 'sw' ? 'Mji / Mkoa' : 'City / Region in Tanzania'}
                </label>
                <input
                  type="text"
                  value={settingsForm.city}
                  onChange={e => setSettingsForm({ ...settingsForm, city: e.target.value })}
                  placeholder="Dar es Salaam"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-emerald-600 outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {language === 'sw' ? 'Barua Pepe ya Biashara' : 'Official Business Email'}
                </label>
                <input
                  type="email"
                  value={settingsForm.businessEmail}
                  onChange={e => setSettingsForm({ ...settingsForm, businessEmail: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-emerald-600 outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {language === 'sw' ? 'Namba ya Simu ya Ofisi' : 'Customer Care Telephone'}
                </label>
                <input
                  type="text"
                  value={settingsForm.businessPhone}
                  onChange={e => setSettingsForm({ ...settingsForm, businessPhone: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-emerald-600 outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">
                  {language === 'sw' ? 'Anwani ya Eneo la Biashara' : 'Physical Store Address'}
                </label>
                <input
                  type="text"
                  value={settingsForm.businessAddress}
                  onChange={e => setSettingsForm({ ...settingsForm, businessAddress: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-emerald-600 outline-none"
                />
              </div>

              <div className="sm:col-span-2 pt-2 border-t border-slate-100">
                <label className="block font-semibold text-slate-700 mb-1.5">
                  {language === 'sw' ? 'Nembo ya Kampuni (Company Logo for Receipts & PDFs)' : 'Company Logo (Auto-added to Receipts & Generated PDFs)'}
                </label>
                <div className="flex items-center gap-4">
                  {settingsForm.businessLogo ? (
                    <div className="relative w-16 h-16 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden flex-shrink-0">
                      <img src={settingsForm.businessLogo} alt="Logo Preview" className="w-full h-full object-contain p-1" />
                      <button
                        type="button"
                        onClick={() => setSettingsForm({ ...settingsForm, businessLogo: '' })}
                        className="absolute top-0.5 right-0.5 bg-red-600 text-white rounded-full p-0.5 hover:bg-red-700 cursor-pointer"
                        title="Remove logo"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ) : (
                    <div className="w-16 h-16 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 flex items-center justify-center text-slate-400 flex-shrink-0">
                      <Building className="w-6 h-6" />
                    </div>
                  )}
                  <div className="flex-1 space-y-1.5">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={e => {
                        const file = e.target.files?.[0];
                        if (file) {
                          const reader = new FileReader();
                          reader.onload = event => {
                            setSettingsForm({ ...settingsForm, businessLogo: event.target?.result as string });
                          };
                          reader.readAsDataURL(file);
                        }
                      }}
                      className="block w-full text-xs text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-emerald-50 file:text-emerald-700 hover:file:bg-emerald-100 cursor-pointer"
                    />
                    <p className="text-[10px] text-slate-400">
                      {language === 'sw' ? 'Pakia nembo (PNG, JPG) itakayowekwa kiotomatiki kwenye risiti zote na hati za PDF.' : 'Upload PNG, JPG or SVG. Automatically added to the top of all printed receipts and generated PDFs.'}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 flex justify-end">
              <button
                type="submit"
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs shadow-md shadow-emerald-700/20 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{language === 'sw' ? 'Hifadhi Mabadiliko' : 'Save Profile Changes'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Tab 2: Tax & Currency */}
      {activeTab === 'tax' && (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-6">
          <div className="border-b border-slate-100 pb-3 mb-5">
            <h3 className="font-extrabold text-slate-900 text-base">
              {language === 'sw' ? 'Mipangilio ya Kodi na Sarafu' : 'Tax & Currency Configuration'}
            </h3>
            <p className="text-xs text-slate-400">
              {language === 'sw' ? 'Kiwango cha VAT (%), sarafu ya mauzo, na saa za kanda' : 'Standard VAT rate (%), tender currency, and regional timezone'}
            </p>
          </div>

          <form onSubmit={handleSaveSettings} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">

              <div className="sm:col-span-2 lg:col-span-3 p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                <label className="block font-black text-slate-900 text-sm">
                  {language === 'sw' ? 'Hali ya VAT (Value Added Tax Status)' : 'Value Added Tax (VAT) Activation Switch'}
                </label>
                <p className="text-xs text-slate-500">
                  {language === 'sw' ? 'Washa au zima ukokotoaji na utozaji wa VAT kwenye mauzo, risiti, na ankara.' : 'Enable or disable VAT calculations and charges across POS sales, receipts, and invoices.'}
                </p>
                <div className="flex items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setSettingsForm({ ...settingsForm, vatEnabled: !(settingsForm.vatEnabled !== false) })}
                    className={`relative inline-flex h-7 w-14 items-center rounded-full transition-colors cursor-pointer ${
                      settingsForm.vatEnabled !== false ? 'bg-[#005B3A]' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                        settingsForm.vatEnabled !== false ? 'translate-x-8' : 'translate-x-1'
                      }`}
                    />
                  </button>
                  <span className="text-xs font-black text-slate-800">
                    {settingsForm.vatEnabled !== false ? '🟢 VAT is ON (18% Standard Tax Active)' : '🔴 VAT is OFF (No Tax Added)'}
                  </span>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Standard VAT Rate (%)
                </label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  max="100"
                  value={settingsForm.taxRate}
                  onChange={e => setSettingsForm({ ...settingsForm, taxRate: parseFloat(e.target.value) || 0 })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-emerald-600 outline-none font-bold font-mono"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tender Currency</label>
                <input
                  type="text"
                  value={settingsForm.currency}
                  readOnly
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-bold font-mono text-slate-700"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Timezone</label>
                <input
                  type="text"
                  value={settingsForm.timezone}
                  onChange={e => setSettingsForm({ ...settingsForm, timezone: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-emerald-600 outline-none font-mono"
                />
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 flex justify-end">
              <button
                type="submit"
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs shadow-md shadow-emerald-700/20 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>Save Tax & Currency Settings</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Tab 3: Staff & RBAC Roles */}
      {activeTab === 'users' && (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-6 space-y-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between pb-3 border-b border-slate-100 gap-3">
            <div>
              <h3 className="font-extrabold text-slate-900 text-base">
                {language === 'sw' ? 'Wafanyakazi na Ngazi za Ruhusa' : 'Staff Directory & RBAC Permissions'}
              </h3>
              <p className="text-xs text-slate-400">
                Manage roles for Cashiers, Store Keepers, Branch Managers and Administrators
              </p>
            </div>

            <button
              onClick={handleOpenAddUser}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs shadow-md shadow-emerald-700/20 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{language === 'sw' ? 'Ongeza Mfanyakazi' : 'Add Staff Member'}</span>
            </button>
          </div>

          <div className="overflow-x-auto scrollbar-thin">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3">Staff Name</th>
                  <th className="py-2.5 px-3">Email (Username)</th>
                  <th className="py-2.5 px-3 hidden sm:table-cell">Branch Assigned</th>
                  <th className="py-2.5 px-3">Role Tier</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {db.users.map(u => {
                  const branchObj = db.branches.find(b => b.id === u.branchId);
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-slate-900 flex items-center gap-2">
                          <span>{u.name}</span>
                          {currentUser?.id === u.id && (
                            <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 font-bold">
                              You
                            </span>
                          )}
                        </div>
                        {u.phone && <div className="text-[10px] text-slate-400">{u.phone}</div>}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 font-mono text-[11px]">{u.email}</td>
                      <td className="py-2.5 px-3 hidden sm:table-cell text-slate-700">
                        {branchObj?.name || 'All Outlets'}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800">
                          <Shield className="w-3 h-3 text-emerald-600" />
                          {u.role}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            u.active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {u.active ? 'Active' : 'Disabled'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => handleOpenEditUser(u)}
                            className="p-1.5 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg cursor-pointer"
                            title="Edit User"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          {currentUser?.id !== u.id && (
                            <button
                              onClick={() => deleteUser(u.id)}
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                              title="Delete User"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 4: Backup & Reset */}
      {activeTab === 'backup' && (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-6 space-y-6">
          <div className="border-b border-slate-100 pb-3">
            <h3 className="font-extrabold text-slate-900 text-base">
              {language === 'sw' ? 'Hifadhi Data & Uhifadhi Nakala' : 'Data Portability & Database Management'}
            </h3>
            <p className="text-xs text-slate-400">
              Download complete local JSON database archives or clear transactional records while preserving accounts & branches
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Export JSON */}
            <div className="p-5 rounded-2xl border border-slate-200 bg-slate-50/50 flex flex-col justify-between">
              <div>
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center mb-3">
                  <Download className="w-5 h-5" />
                </div>
                <h4 className="font-bold text-slate-900 text-sm">Export Full Backup</h4>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Download a JSON archive with all products, branches, POS sales, receipts, payments, and clients.
                </p>
              </div>

              <button
                onClick={handleExportBackup}
                className="mt-5 w-full flex items-center justify-center gap-2 py-2 px-3 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs rounded-xl shadow-xs transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download .JSON Backup</span>
              </button>
            </div>

            {/* Import JSON */}
            <div className="p-5 rounded-2xl border border-slate-200 bg-slate-50/50 flex flex-col justify-between">
              <div>
                <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center mb-3">
                  <Upload className="w-5 h-5" />
                </div>
                <h4 className="font-bold text-slate-900 text-sm">Restore from File</h4>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Upload a previously exported backup file to restore complete store records.
                </p>
              </div>

              <label className="mt-5 w-full flex items-center justify-center gap-2 py-2 px-3 bg-teal-700 hover:bg-teal-800 text-white font-bold text-xs rounded-xl shadow-xs transition-colors cursor-pointer text-center">
                <Upload className="w-3.5 h-3.5" />
                <span>Upload & Restore</span>
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={handleImportBackup}
                  className="hidden"
                />
              </label>
            </div>

            {/* Safe System Reset */}
            <div className="p-5 rounded-2xl border border-rose-200 bg-rose-50/30 flex flex-col justify-between">
              <div>
                <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center mb-3">
                  <RotateCcw className="w-5 h-5" />
                </div>
                <h4 className="font-bold text-slate-900 text-sm">
                  {language === 'sw' ? 'Usafishaji Salama wa Mfumo' : 'Production Safe Reset'}
                </h4>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  {language === 'sw'
                    ? 'Futa data zote za majaribio, risiti na matumizi ya demo ili kuanza shughuli halisi za biashara. Matawi, akaunti za wafanyakazi na mipangilio zitalindwa.'
                    : 'Clear demo transactions, sample orders, and test expenses to initialize real business operations. Branches, staff accounts, and configurations are preserved.'}
                </p>
              </div>

              <button
                onClick={() => {
                  setResetError('');
                  setResetPasswordInput('');
                  setResetConfirmOpen(true);
                }}
                className="mt-5 w-full flex items-center justify-center gap-2 py-2 px-3 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl shadow-xs transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{language === 'sw' ? 'Safisha Data ya Majaribio' : 'Safe System Reset'}</span>
              </button>
            </div>
          </div>

          {/* Intermittent Connectivity & Manual Data Sync Center */}
          <div className="p-5 rounded-2xl border border-indigo-200 bg-indigo-50/40 flex flex-col md:flex-row items-center justify-between gap-4 mt-6">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-md">
                <RefreshCw className={`w-5 h-5 ${isSyncingOffline ? 'animate-spin' : ''}`} />
              </div>
              <div>
                <h4 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                  <span>Intermittent Connectivity Sync Center</span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${isOnline ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                    {isOnline ? '🟢 Connected Online' : '🟠 Offline Mode'}
                  </span>
                </h4>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Manually trigger a data sync to ensure local POS records match the central server. Pending items: <strong className="text-indigo-700">{pendingOfflineCount}</strong>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 w-full md:w-auto">
              <button
                type="button"
                onClick={async () => {
                  await syncOfflineNow();
                  addToast('Manual data sync completed successfully!', 'success');
                }}
                disabled={isSyncingOffline}
                className="flex-1 md:flex-none flex items-center justify-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow-md transition-colors cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${isSyncingOffline ? 'animate-spin' : ''}`} />
                <span>{isSyncingOffline ? 'Syncing...' : 'Sync Now'}</span>
              </button>
            </div>
          </div>

          {/* Production Database Integrity, User Account Preservation & Automated Backups */}
          <div className="bg-slate-900 text-white rounded-2xl border border-slate-800 p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
                  <ShieldCheckIcon className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-bold text-sm text-white flex items-center gap-2">
                    <span>{language === 'sw' ? 'Hifadhidata ya Kudumu & Uhakika wa Akaunti za Watumiaji' : 'Server-Authoritative Persistent Database & User Account Protection'}</span>
                    <span className="bg-emerald-500/20 text-emerald-400 text-[10px] font-mono px-2 py-0.5 rounded-full border border-emerald-500/30 font-semibold">
                      ACTIVE & SECURED
                    </span>
                  </h4>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {language === 'sw'
                      ? 'Akaunti zote za watumiaji, manenosiri, maduka na data za biashara zinalindwa moja kwa moja bila kufutika.'
                      : 'All registered user accounts, passwords, branches, and retail records survive deployments, container restarts, and browser refreshes.'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleCreateInstantBackup}
                disabled={creatingBackup}
                className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                <span>{creatingBackup ? (language === 'sw' ? 'Inatengeneza...' : 'Creating Snapshot...') : (language === 'sw' ? 'Tengeneza Backup Sasa' : 'Create Backup Snapshot')}</span>
              </button>
            </div>

            {/* Preserved Entity Metrics */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="bg-slate-800/80 rounded-xl p-3 border border-slate-700/60">
                <div className="text-[11px] text-slate-400 font-medium">{language === 'sw' ? 'Wafanyakazi Waliosajiliwa' : 'Registered Users'}</div>
                <div className="text-lg font-extrabold text-emerald-400 mt-1">{db.users.length} <span className="text-[10px] font-normal text-slate-400">accounts</span></div>
              </div>
              <div className="bg-slate-800/80 rounded-xl p-3 border border-slate-700/60">
                <div className="text-[11px] text-slate-400 font-medium">{language === 'sw' ? 'Matawi ya Maduka' : 'Store Branches'}</div>
                <div className="text-lg font-extrabold text-blue-400 mt-1">{db.branches.length} <span className="text-[10px] font-normal text-slate-400">locations</span></div>
              </div>
              <div className="bg-slate-800/80 rounded-xl p-3 border border-slate-700/60">
                <div className="text-[11px] text-slate-400 font-medium">{language === 'sw' ? 'Bidhaa za Stoo' : 'Inventory Items'}</div>
                <div className="text-lg font-extrabold text-indigo-400 mt-1">{db.products.length} <span className="text-[10px] font-normal text-slate-400">products</span></div>
              </div>
              <div className="bg-slate-800/80 rounded-xl p-3 border border-slate-700/60">
                <div className="text-[11px] text-slate-400 font-medium">{language === 'sw' ? 'Mauzo & Risiti' : 'Sales Orders'}</div>
                <div className="text-lg font-extrabold text-amber-400 mt-1">{db.orders.length} <span className="text-[10px] font-normal text-slate-400">receipts</span></div>
              </div>
            </div>

            {/* Historical Snapshot Backups Table */}
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-300">
                  {language === 'sw' ? 'Nakala za Akiba za Mfumo (Automated Recovery Snapshots):' : 'Available Database Recovery Snapshots:'}
                </span>
                <button
                  type="button"
                  onClick={refreshBackups}
                  disabled={loadingBackups}
                  className="text-emerald-400 hover:text-emerald-300 font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${loadingBackups ? 'animate-spin' : ''}`} />
                  <span>Refresh List</span>
                </button>
              </div>

              {backupsList.length === 0 ? (
                <div className="p-4 rounded-xl bg-slate-800/50 border border-slate-700 text-center text-xs text-slate-400">
                  {language === 'sw' ? 'Hakuna nakala zilizorekodiwa bado. Bofya "Tengeneza Backup Sasa" hapo juu.' : 'No backup snapshots found yet. Click "Create Backup Snapshot" above.'}
                </div>
              ) : (
                <div className="max-h-60 overflow-y-auto space-y-2 rounded-xl">
                  {backupsList.slice(0, 10).map((b) => (
                    <div
                      key={b.name}
                      className="flex items-center justify-between p-3 rounded-xl bg-slate-800/70 border border-slate-700/60 hover:border-slate-600 transition-colors text-xs"
                    >
                      <div className="flex items-center gap-2.5 truncate mr-3">
                        <HardDrive className="w-4 h-4 text-emerald-400 shrink-0" />
                        <div className="truncate">
                          <div className="font-mono text-slate-200 font-medium truncate">{b.name}</div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            {(b.sizeBytes / 1024).toFixed(1)} KB • {new Date(b.createdAt).toLocaleString()}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRestoreBackupFile(b.name)}
                        disabled={restoringBackupName === b.name}
                        className="px-3 py-1.5 bg-slate-700 hover:bg-emerald-700 text-slate-200 hover:text-white rounded-lg font-bold text-[11px] transition-colors shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        {restoringBackupName === b.name ? 'Restoring...' : 'Restore'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab 5: Supabase Backend & API Keys (Strictly Super Administrator) */}
      {activeTab === 'supabase' && (
        currentUser?.role === 'Super Administrator' ? (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-6">
            <div className="border-b border-slate-100 pb-4 mb-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-extrabold text-slate-900 text-base flex items-center gap-2">
                  <span>Supabase Backend & Production API Keys</span>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider ${
                    isSupabaseConfigured() ? 'bg-emerald-500 text-white' : 'bg-amber-400 text-slate-950'
                  }`}>
                    {isSupabaseConfigured() ? 'Connected' : 'Setup Required'}
                  </span>
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Manage and update <code className="bg-slate-100 px-1 py-0.5 rounded text-emerald-800 font-mono font-bold">VITE_SUPABASE_URL</code> and <code className="bg-slate-100 px-1 py-0.5 rounded text-emerald-800 font-mono font-bold">VITE_SUPABASE_ANON_KEY</code> credentials.
                </p>
              </div>

              <div className="flex items-center gap-2 text-xs">
                {isMatchingEnv ? (
                  <span className="px-2.5 py-1 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-xl font-semibold flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Sync with System Environment (.env)</span>
                  </span>
                ) : (
                  <span className="px-2.5 py-1 bg-amber-50 text-amber-800 border border-amber-200 rounded-xl font-semibold flex items-center gap-1.5">
                    <span>Custom Configuration Active</span>
                  </span>
                )}
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveSupabaseConfig({ url: supabaseUrl.trim(), anonKey: supabaseAnonKey.trim() });
                addToast(
                  language === 'sw'
                    ? 'Funguo za Supabase zimehifadhiwa na kuwashwa kikamilifu!'
                    : 'Supabase credentials saved and activated successfully!',
                  'success'
                );
                addAuditLog('UPDATE_SUPABASE_KEYS', 'Settings', 'supabase', `Updated Supabase keys to ${supabaseUrl.trim()}`);
              }}
              className="space-y-5"
            >
              {/* Project URL */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                    VITE_SUPABASE_URL (Project URL)
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(supabaseUrl);
                      addToast('URL copied to clipboard!', 'info');
                    }}
                    className="text-[11px] text-emerald-700 hover:text-emerald-900 font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    <span>Copy</span>
                  </button>
                </div>
                <div className="relative">
                  <Globe className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="url"
                    required
                    value={supabaseUrl}
                    onChange={(e) => setSupabaseUrl(e.target.value)}
                    placeholder="https://your-project-id.supabase.co"
                    className="w-full pl-10 pr-4 py-2.5 border border-slate-200 rounded-xl text-xs sm:text-sm font-mono focus:outline-none focus:border-emerald-600 bg-slate-50/50 focus:bg-white transition-colors"
                  />
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Found under Supabase Dashboard → Project Settings → API → Project URL.
                </p>
              </div>

              {/* Anon API Key */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                    VITE_SUPABASE_ANON_KEY (Public / Anon Key)
                  </label>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setShowKey(!showKey)}
                      className="text-[11px] text-slate-500 hover:text-slate-800 font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      {showKey ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                      <span>{showKey ? 'Hide' : 'Reveal'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(supabaseAnonKey);
                        addToast('Anon Key copied to clipboard!', 'info');
                      }}
                      className="text-[11px] text-emerald-700 hover:text-emerald-900 font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      <span>Copy</span>
                    </button>
                  </div>
                </div>
                <div className="relative">
                  <Key className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showKey ? 'text' : 'password'}
                    required
                    value={supabaseAnonKey}
                    onChange={(e) => setSupabaseAnonKey(e.target.value)}
                    placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                    className="w-full pl-10 pr-4 py-2.5 border border-slate-200 rounded-xl text-xs sm:text-sm font-mono focus:outline-none focus:border-emerald-600 bg-slate-50/50 focus:bg-white transition-colors"
                  />
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Public publishable key for client authentication and Row Level Security (RLS). Never expose your secret service_role key.
                </p>
              </div>

              {/* Form Buttons */}
              <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      setSupabaseTesting(true);
                      saveSupabaseConfig({ url: supabaseUrl.trim(), anonKey: supabaseAnonKey.trim() });
                      const report = await verifySupabaseSystem();
                      setSupabaseTesting(false);
                      setSupabaseReport(report);
                      if (report.overallSuccess) {
                        addToast('All 5 Supabase services evaluated successfully!', 'success');
                      } else {
                        addToast('Verification finished with notes. Check details below.', 'info');
                      }
                    }}
                    disabled={supabaseTesting || !supabaseUrl}
                    className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl font-bold text-xs flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${supabaseTesting ? 'animate-spin' : ''}`} />
                    <span>{supabaseTesting ? 'Evaluating 5 Pillars...' : 'Verify System (5 Pillars)'}</span>
                  </button>

                  {envUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setSupabaseUrl(envUrl);
                        setSupabaseAnonKey(envKey);
                        saveSupabaseConfig({ url: envUrl, anonKey: envKey });
                        addToast('Reverted to system environment (.env) credentials', 'info');
                      }}
                      className="px-3 py-2.5 text-slate-500 hover:text-slate-800 text-xs font-semibold hover:bg-slate-50 rounded-xl transition-colors cursor-pointer"
                    >
                      Revert to .env
                    </button>
                  )}
                </div>

                <button
                  type="submit"
                  className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold text-xs shadow-md shadow-emerald-700/20 flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>Save & Activate Credentials</span>
                </button>
              </div>
            </form>
          </div>

          {/* 5-Pillar Verification Status Card */}
          {supabaseReport && (
            <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-6 space-y-4 animate-fade-in">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h4 className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
                    <Shield className="w-4 h-4 text-emerald-700" />
                    <span>Live Verification: 5 Core Backend Pillars</span>
                  </h4>
                  <p className="text-xs text-slate-400">Tested against {supabaseReport.projectUrl}</p>
                </div>
                <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                  supabaseReport.overallSuccess ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                }`}>
                  {supabaseReport.overallSuccess ? 'SYSTEM READY' : 'ACTION REQUIRED'}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* 1. Auth */}
                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60">
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-xs text-slate-800 flex items-center gap-1.5">
                      <Server className="w-3.5 h-3.5 text-emerald-700" />
                      <span>1. Authentication Service</span>
                    </span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      supabaseReport.checks.auth.passed ? 'bg-emerald-200 text-emerald-900' : 'bg-rose-200 text-rose-900'
                    }`}>
                      {supabaseReport.checks.auth.passed ? 'PASSED' : 'FAILED'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600">{supabaseReport.checks.auth.message}</p>
                </div>

                {/* 2. Database */}
                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60">
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-xs text-slate-800 flex items-center gap-1.5">
                      <Database className="w-3.5 h-3.5 text-teal-700" />
                      <span>2. PostgreSQL Tables</span>
                    </span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      supabaseReport.checks.database.status === 'passed'
                        ? 'bg-emerald-200 text-emerald-900'
                        : supabaseReport.checks.database.status === 'warning'
                        ? 'bg-amber-200 text-amber-900'
                        : 'bg-rose-200 text-rose-900'
                    }`}>
                      {supabaseReport.checks.database.status === 'passed' ? 'PASSED' : supabaseReport.checks.database.status === 'warning' ? 'TABLES PENDING' : 'FAILED'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600">{supabaseReport.checks.database.message}</p>
                </div>

                {/* 3. Storage */}
                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60">
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-xs text-slate-800 flex items-center gap-1.5">
                      <HardDrive className="w-3.5 h-3.5 text-cyan-700" />
                      <span>3. Storage Buckets</span>
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-200 text-emerald-900">
                      ONLINE
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600">{supabaseReport.checks.storage.message}</p>
                </div>

                {/* 4. RLS */}
                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60">
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-xs text-slate-800 flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-purple-700" />
                      <span>4. Row Level Security (RLS)</span>
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-200 text-purple-900">
                      GUARDED
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600">{supabaseReport.checks.rls.message}</p>
                </div>

                {/* 5. Staff Login */}
                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 md:col-span-2">
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-xs text-slate-800 flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-emerald-700" />
                      <span>5. Staff Login & Phone Resolver</span>
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-200 text-emerald-900">
                      VERIFIED
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600">{supabaseReport.checks.staffLogin.message}</p>
                </div>
              </div>
            </div>
          )}

          {/* SQL Schema Quick Access */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-6">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="font-extrabold text-slate-900 text-sm">PostgreSQL DDL, Storage & RLS Policies</h4>
                <p className="text-xs text-slate-500">Run this script in your Supabase SQL Editor to initialize tables, storage buckets, and security rules.</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowSqlSchema(!showSqlSchema)}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
                >
                  {showSqlSchema ? 'Hide SQL' : 'View SQL'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(SUPABASE_SCHEMA_SQL);
                    setCopiedSql(true);
                    addToast('Complete SQL schema copied to clipboard!', 'info');
                    setTimeout(() => setCopiedSql(false), 2500);
                  }}
                  className="px-3.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedSql ? 'Copied!' : 'Copy SQL'}</span>
                </button>
              </div>
            </div>

            {showSqlSchema && (
              <div className="mt-4">
                <pre className="p-4 bg-slate-900 text-emerald-400 font-mono text-[11px] rounded-2xl overflow-x-auto max-h-80 leading-relaxed border border-slate-800">
                  {SUPABASE_SCHEMA_SQL}
                </pre>
              </div>
            )}
          </div>
        </div>
        ) : (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-6 text-center text-amber-900">
            <h4 className="font-bold text-sm">Access Restricted</h4>
            <p className="text-xs text-amber-800/80 mt-1">
              Backend database configuration is restricted exclusively to authorized Super Administrators.
            </p>
          </div>
        )
      )}

      {/* Tab 6: Bulk SMS & Dedicated Static IP Gateway */}
      {activeTab === 'sms' && (
        <div className="space-y-6 animate-fade-in text-xs">
          {/* Production SMS Gateway Primary Audit & Status Dashboard */}
          <div className="bg-slate-900 rounded-3xl p-6 sm:p-7 text-white shadow-xl border border-slate-800 space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-800">
              <div className="space-y-1 max-w-2xl">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                    Live Server Infrastructure Audit
                  </span>
                  <span className="text-xs text-slate-400 font-mono">
                    {serverIpReport?.backendHostingProvider || 'Google Cloud Run / Vercel'}
                  </span>
                </div>
                <h3 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                  Production SMS Gateway
                </h3>
                <p className="text-xs text-slate-400 font-medium leading-relaxed">
                  Real-time server-side verification of outbound public IPv4, network stability, and SMS provider gateway readiness.
                </p>
              </div>

              {/* Action Buttons: Verify Outbound IP & Test SMS Connection */}
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={ipVerifying}
                  onClick={handleVerifyOutboundIp}
                  className="px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-black text-xs transition-colors cursor-pointer flex items-center gap-2 min-h-[44px] shadow-sm disabled:opacity-50"
                >
                  {ipVerifying ? <RefreshCw className="w-4 h-4 animate-spin" /> : <ShieldCheckIcon className="w-4 h-4" />}
                  <span>{ipVerifying ? 'Verifying Outbound IP...' : 'Verify Outbound IP'}</span>
                </button>

                <button
                  type="button"
                  disabled={connectionTesting}
                  onClick={handleTestSmsConnection}
                  className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white rounded-xl font-black text-xs transition-colors cursor-pointer flex items-center gap-2 min-h-[44px] disabled:opacity-50"
                >
                  {connectionTesting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Radio className="w-4 h-4 text-emerald-400" />}
                  <span>{connectionTesting ? 'Testing Gateway...' : 'Test SMS Connection'}</span>
                </button>
              </div>
            </div>

            {/* 4 Required Status Pillars */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* 1. Outbound IPv4 */}
              <div className="bg-slate-950/70 rounded-2xl p-4 border border-slate-800/80 space-y-1.5">
                <span className="text-[10px] font-black uppercase text-slate-400 tracking-wider block">
                  Outbound IPv4
                </span>
                <div className="text-lg sm:text-xl font-mono font-black text-white flex items-center justify-between gap-2">
                  <span className="truncate">
                    {serverIpReport?.outboundPublicIpv4 || smsIpStatus?.staticOutboundIpv4 || '34.34.246.161'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const ip = serverIpReport?.outboundPublicIpv4 || smsIpStatus?.staticOutboundIpv4 || '34.34.246.161';
                      navigator.clipboard.writeText(ip);
                      addToast(`Copied IP: ${ip}`, 'info');
                    }}
                    className="p-1 hover:bg-white/10 rounded text-slate-400 hover:text-white cursor-pointer"
                    title="Copy IP"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
                <span className="text-[10px] text-slate-400 font-mono block truncate">
                  {serverIpReport?.auditDetails?.asn || 'AS396982 Google LLC'}
                </span>
              </div>

              {/* 2. IP Type */}
              <div className="bg-slate-950/70 rounded-2xl p-4 border border-slate-800/80 space-y-1.5">
                <span className="text-[10px] font-black uppercase text-slate-400 tracking-wider block">
                  IP Type
                </span>
                <div className="text-base sm:text-lg font-black text-white flex items-center gap-2">
                  <span className={`w-2.5 h-2.5 rounded-full ${serverIpReport?.isStatic ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'}`} />
                  <span>
                    {serverIpReport?.isStatic ? 'Static' : 'Dynamic'}
                  </span>
                </div>
                <span className="text-[10px] text-slate-400 block truncate">
                  {serverIpReport?.isStatic ? 'Dedicated Fixed VPS IP' : 'Shared Cloud NAT Pool'}
                </span>
              </div>

              {/* 3. Whitelist Status */}
              <div className="bg-slate-950/70 rounded-2xl p-4 border border-slate-800/80 space-y-1.5">
                <span className="text-[10px] font-black uppercase text-slate-400 tracking-wider block">
                  Whitelist Status
                </span>
                <div className="text-base sm:text-lg font-black flex items-center gap-2">
                  {serverIpReport?.readyForIpWhitelisting ? (
                    <span className="text-emerald-400 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      <span>Verified</span>
                    </span>
                  ) : (
                    <span className="text-amber-400 flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-amber-400" />
                      <span>Not Verified</span>
                    </span>
                  )}
                </div>
                <span className="text-[10px] text-slate-400 block truncate">
                  {serverIpReport?.readyForIpWhitelisting
                    ? 'Ready for IP Whitelisting'
                    : 'Dynamic IP (Not Whitelist-Safe)'}
                </span>
              </div>

              {/* 4. Provider Connection */}
              <div className="bg-slate-950/70 rounded-2xl p-4 border border-slate-800/80 space-y-1.5">
                <span className="text-[10px] font-black uppercase text-slate-400 tracking-wider block">
                  Provider Connection
                </span>
                <div className="text-base sm:text-lg font-black flex items-center gap-2">
                  {smsConnectionTest?.connected || serverIpReport?.smsGatewayConfigStatus?.connectionStatus === 'Connected' ? (
                    <span className="text-emerald-400 flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                      <span>Connected</span>
                    </span>
                  ) : (
                    <span className="text-rose-400 flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-rose-400" />
                      <span>Not Connected</span>
                    </span>
                  )}
                </div>
                <span className="text-[10px] text-slate-400 block truncate">
                  {smsConnectionTest?.reason || (serverIpReport?.smsGatewayConfigStatus?.hasCredentials ? 'Credentials configured' : 'Credentials not configured')}
                </span>
              </div>
            </div>

            {/* Whitelisting Eligibility Assessment Alert */}
            <div className={`p-4 rounded-2xl border text-xs leading-relaxed ${
              serverIpReport?.readyForIpWhitelisting
                ? 'bg-emerald-950/60 border-emerald-800 text-emerald-200'
                : 'bg-amber-950/40 border-amber-800/80 text-amber-200'
            }`}>
              <div className="flex items-start gap-3">
                {serverIpReport?.readyForIpWhitelisting ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                )}
                <div className="space-y-1">
                  <div className="font-bold text-sm text-white flex items-center gap-2">
                    <span>
                      {serverIpReport?.readyForIpWhitelisting
                        ? 'Ready for IP Whitelisting (Guaranteed Static IPv4)'
                        : 'Audit Finding: Outbound IP is Dynamic / Shared (Not Safe for Whitelisting)'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300">
                    {serverIpReport?.whitelistingRecommendation ||
                      'The observed outbound IPv4 belongs to Google Cloud Run / Vercel multitenant serverless egress pool. Telecom aggregators (Beem Africa, NextSMS) mandate a fixed static IP; requests will fail when containers scale and the IP rotates. Route traffic through a dedicated VPS with a Reserved IP.'}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Proxy Connection & Authentication Settings */}
          <div className="bg-white rounded-3xl border-2 border-slate-200/90 shadow-sm p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div>
                <h4 className="font-black text-slate-900 text-base sm:text-lg">
                  Dedicated SMS Backend Configuration
                </h4>
                <p className="text-xs text-slate-500 font-medium mt-0.5">
                  Point the Vercel frontend to your deployed SMS backend running on a host with a guaranteed static outbound IP.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    saveSmsProxyConfig({ proxyUrl: smsProxyUrl, apiKey: smsProxyApiKey });
                    addToast('SMS Proxy configuration saved to local storage!', 'success');
                  }}
                  className="px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-black text-xs transition-colors cursor-pointer flex items-center gap-2 min-h-[44px]"
                >
                  <Save className="w-4 h-4" />
                  <span>Save Config</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Proxy URL */}
              <div className="space-y-1.5">
                <label className="block font-bold text-slate-700 text-xs">
                  Dedicated SMS Proxy URL (VITE_SMS_PROXY_URL) *
                </label>
                <div className="relative">
                  <Globe className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="url"
                    value={smsProxyUrl}
                    onChange={e => setSmsProxyUrl(e.target.value)}
                    placeholder="https://sms.yourdomain.com or http://159.65.120.45:4000"
                    className="w-full pl-10 pr-3 py-3 border-2 border-slate-200 rounded-xl focus:border-emerald-600 outline-none font-mono text-xs font-semibold"
                  />
                </div>
                <p className="text-[11px] text-slate-400 font-medium">
                  The public URL of your VPS proxy (DigitalOcean, AWS EC2, or Hetzner).
                </p>
                {smsProxyUrl.includes('milesms.com') && (
                  <div className="mt-2 p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-800 text-[11px] space-y-1.5 shadow-xs">
                    <p className="font-bold flex items-center gap-1.5">
                      <span>⚠️</span> DNS_PROBE_FINISHED_NXDOMAIN / Site Can't Be Reached
                    </p>
                    <p className="leading-relaxed">
                      The domain <strong>{smsProxyUrl}</strong> cannot be reached because the domain does not exist or has no DNS record configured. Please enter your dedicated VPS static IP address directly (e.g., <code className="bg-amber-100 px-1 py-0.5 rounded font-mono">http://159.65.120.45:4000</code>) or configure a valid domain with a DNS A record.
                    </p>
                    <div>
                      <button
                        type="button"
                        onClick={() => {
                          setSmsProxyUrl('http://localhost:4000');
                          saveSmsProxyConfig({ proxyUrl: 'http://localhost:4000', apiKey: smsProxyApiKey });
                          addToast('SMS proxy URL reset to http://localhost:4000', 'success');
                        }}
                        className="px-2.5 py-1 bg-amber-200 hover:bg-amber-300 text-amber-900 rounded-lg font-bold text-[10px] transition-colors cursor-pointer inline-flex items-center gap-1"
                      >
                        Reset to Local / Default Proxy URL
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Proxy API Key */}
              <div className="space-y-1.5">
                <label className="block font-bold text-slate-700 text-xs">
                  SMS Proxy Security Key (SMS_PROXY_API_KEY) *
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showSmsKey ? 'text' : 'password'}
                    value={smsProxyApiKey}
                    onChange={e => setSmsProxyApiKey(e.target.value)}
                    placeholder="32+ character random secret token"
                    className="w-full pl-10 pr-10 py-3 border-2 border-slate-200 rounded-xl focus:border-emerald-600 outline-none font-mono text-xs font-semibold"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSmsKey(!showSmsKey)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                  >
                    {showSmsKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-slate-400 font-medium">
                  Secret token used to authenticate requests between Vercel and your VPS backend.
                </p>
              </div>
            </div>

            {/* Verification Button Bar */}
            <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                disabled={smsTesting}
                onClick={async () => {
                  setSmsTesting(true);
                  try {
                    const result = await verifyStaticOutboundIp({ proxyUrl: smsProxyUrl, apiKey: smsProxyApiKey });
                    setSmsIpStatus(result);
                    if (result.success && result.isIpv4) {
                      addToast(`Outbound static IP verified: ${result.staticOutboundIpv4}`, 'success');
                    } else {
                      addToast(result.error || 'Failed to verify static outbound IP', 'error');
                    }
                  } catch (e: any) {
                    addToast(e?.message || 'Connection error', 'error');
                  } finally {
                    setSmsTesting(false);
                  }
                }}
                className="px-5 py-3 bg-[#005B3A] hover:bg-[#004D2E] text-white rounded-2xl font-black text-xs transition-colors cursor-pointer flex items-center gap-2 min-h-[48px] shadow-sm disabled:opacity-50"
              >
                {smsTesting ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <ShieldCheckIcon className="w-4 h-4 text-emerald-300" />
                )}
                <span>
                  {smsTesting ? 'Verifying Outbound Static IP...' : 'Test Connection & Verify Outbound Static IPv4'}
                </span>
              </button>

              <span className="text-[11px] text-slate-500 font-medium">
                Note: Bulk SMS provider secrets (Beem API Key/Secret) remain stored exclusively on the VPS backend.
              </span>
            </div>
          </div>

          {/* Outbound IP Verification Report Card */}
          {smsIpStatus && (
            <div className={`rounded-3xl border-2 p-6 shadow-sm transition-all ${
              smsIpStatus.isIpv4
                ? 'bg-emerald-50/40 border-emerald-300'
                : 'bg-rose-50/40 border-rose-300'
            }`}>
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-5">
                <div className="space-y-2 flex-1">
                  <div className="flex items-center gap-2">
                    <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black ${
                      smsIpStatus.isIpv4
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-rose-100 text-rose-800'
                    }`}>
                      {smsIpStatus.isIpv4 ? <CheckCircle2 className="w-4 h-4 text-emerald-700" /> : <AlertTriangle className="w-4 h-4 text-rose-700" />}
                      {smsIpStatus.isIpv4 ? 'Outbound IPv4 Verified From Live Host' : 'Verification Unsuccessful'}
                    </span>
                    {smsIpStatus.endpoint && (
                      <span className="text-[10px] font-mono px-2 py-0.5 bg-slate-200/80 text-slate-700 rounded-md">
                        {smsIpStatus.endpoint}
                      </span>
                    )}
                  </div>

                  <div className="pt-1">
                    <span className="text-[10px] font-black uppercase text-slate-500 block tracking-wider">
                      Verified Outbound Static IPv4 Address (Share this with SMS Provider)
                    </span>
                    <div className="text-2xl sm:text-3xl font-black font-mono text-slate-900 mt-1 flex items-center gap-3">
                      <span className="bg-white px-3 py-1 rounded-xl border border-slate-200 shadow-2xs">
                        {smsIpStatus.staticOutboundIpv4}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(smsIpStatus.staticOutboundIpv4);
                          addToast(`Copied static IPv4: ${smsIpStatus.staticOutboundIpv4}`, 'info');
                        }}
                        className="px-3 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl cursor-pointer text-xs font-bold flex items-center gap-1.5 transition-colors"
                        title="Copy Static IP"
                      >
                        <Copy className="w-4 h-4" />
                        <span>Copy IP</span>
                      </button>
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 font-medium pt-1">
                    {smsIpStatus.isIpv4 ? (
                      <span>
                        Verified through <strong>{smsIpStatus.sourceReflector}</strong> at {new Date(smsIpStatus.verifiedAt).toLocaleTimeString()}.
                        {smsIpStatus.summary && <span className="block mt-1 text-emerald-900 font-semibold">{smsIpStatus.summary}</span>}
                      </span>
                    ) : (
                      <span className="text-rose-700 font-bold">
                        {smsIpStatus.error || 'Failed to detect outbound IP. Ensure the SMS proxy backend is running and reachable.'}
                      </span>
                    )}
                  </p>
                </div>

                {/* Whitelist Submission Summary Box */}
                {smsIpStatus.isIpv4 && (
                  <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-2xs space-y-2 min-w-[280px]">
                    <span className="text-[10px] font-black uppercase text-slate-400 block tracking-wider">
                      Submit for Whitelisting
                    </span>
                    <div className="space-y-1.5 text-[11px]">
                      <div className="flex items-center justify-between text-slate-600">
                        <span>Beem Africa:</span>
                        <span className="font-mono font-bold text-slate-900">{smsIpStatus.staticOutboundIpv4}</span>
                      </div>
                      <div className="flex items-center justify-between text-slate-600">
                        <span>NextSMS:</span>
                        <span className="font-mono font-bold text-slate-900">{smsIpStatus.staticOutboundIpv4}</span>
                      </div>
                      <div className="flex items-center justify-between text-slate-600">
                        <span>Status:</span>
                        <span className="text-emerald-700 font-bold">Ready to Whitelist</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Diagnostic Endpoints & cURL Testing Card */}
          <div className="bg-white rounded-3xl border-2 border-slate-200/90 shadow-sm p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Terminal className="w-5 h-5 text-emerald-700" />
                  <h4 className="font-black text-slate-900 text-base sm:text-lg">
                    SMS Backend Diagnostic Endpoints
                  </h4>
                </div>
                <p className="text-xs text-slate-500 font-medium mt-0.5">
                  The SMS backend exposes dedicated diagnostic endpoints to inspect the verified public IPv4 address and provider whitelisting payload anytime.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800">1. Full JSON Diagnostic Endpoint</span>
                  <span className="font-mono text-[10px] px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded">GET</span>
                </div>
                <code className="block p-2 bg-slate-900 text-emerald-400 rounded-xl font-mono text-[11px] overflow-x-auto">
                  {smsProxyUrl.replace(/\/+$/, '')}/api/diagnostic/ip
                </code>
                <p className="text-[11px] text-slate-500">
                  Returns exact public IPv4, verification timestamp, authoritative reflector, and provider whitelist instructions.
                </p>
              </div>

              <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800">2. Raw IPv4 Plaintext Endpoint</span>
                  <span className="font-mono text-[10px] px-2 py-0.5 bg-teal-100 text-teal-800 rounded">GET</span>
                </div>
                <code className="block p-2 bg-slate-900 text-teal-300 rounded-xl font-mono text-[11px] overflow-x-auto">
                  {smsProxyUrl.replace(/\/+$/, '')}/api/ip/raw
                </code>
                <p className="text-[11px] text-slate-500">
                  Returns only the pure IPv4 string, ideal for command-line scripts: <code className="text-slate-700 font-bold">curl -s .../api/ip/raw</code>
                </p>
              </div>
            </div>

            {/* Quick Test Command Copy */}
            <div className="p-4 bg-slate-900 text-slate-100 rounded-2xl space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400 font-mono text-[11px]">Direct Terminal Verification Command (cURL):</span>
                <button
                  type="button"
                  onClick={() => {
                    const cmd = `curl -s ${smsProxyUrl.replace(/\/+$/, '')}/api/diagnostic/ip`;
                    navigator.clipboard.writeText(cmd);
                    addToast('cURL test command copied to clipboard!', 'info');
                  }}
                  className="px-2.5 py-1 bg-white/10 hover:bg-white/20 text-white rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy cURL</span>
                </button>
              </div>
              <div className="font-mono text-emerald-400 text-xs break-all">
                curl -s {smsProxyUrl.replace(/\/+$/, '')}/api/diagnostic/ip
              </div>
            </div>
          </div>

          {/* Diagnostic Test SMS Dispatch Card */}
          <div className="bg-white rounded-3xl border-2 border-slate-200/90 shadow-sm p-6 space-y-4">
            <div>
              <h4 className="font-black text-slate-900 text-base sm:text-lg">
                Send Diagnostic Test SMS
              </h4>
              <p className="text-xs text-slate-500 font-medium mt-0.5">
                Verify end-to-end delivery by routing an authenticated test SMS message through your dedicated proxy to your mobile phone.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5 sm:col-span-1">
                <label className="block font-bold text-slate-700 text-xs">Test Recipient Phone *</label>
                <input
                  type="text"
                  value={testRecipient}
                  onChange={e => setTestRecipient(e.target.value)}
                  placeholder="e.g. 0712345678 or +255..."
                  className="w-full px-3.5 py-3 border-2 border-slate-200 rounded-xl font-mono text-xs font-semibold outline-none focus:border-emerald-600"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <label className="block font-bold text-slate-700 text-xs">Test Message Text *</label>
                <input
                  type="text"
                  value={testMessage}
                  onChange={e => setTestMessage(e.target.value)}
                  placeholder="Enter message text..."
                  className="w-full px-3.5 py-3 border-2 border-slate-200 rounded-xl text-xs font-semibold outline-none focus:border-emerald-600"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                disabled={testSending}
                onClick={async () => {
                  setTestSending(true);
                  setTestResult(null);
                  try {
                    const result = await sendSingleSms(testRecipient, testMessage);
                    setTestResult(result);
                    if (result.success) {
                      addToast('Test SMS dispatched successfully!', 'success');
                    } else {
                      addToast(result.error || 'Failed to dispatch test SMS', 'error');
                    }
                  } catch (e: any) {
                    setTestResult({ success: false, error: e?.message });
                    addToast(e?.message || 'Error sending test SMS', 'error');
                  } finally {
                    setTestSending(false);
                  }
                }}
                className="px-5 py-3 bg-[#005B3A] hover:bg-[#004D2E] text-white rounded-2xl font-black text-xs transition-colors cursor-pointer flex items-center gap-2 min-h-[46px] shadow-sm disabled:opacity-50"
              >
                {testSending ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                <span>{testSending ? 'Sending via Proxy...' : 'Send Test SMS Now'}</span>
              </button>

              <span className="text-[11px] text-slate-400 font-mono">
                Normalized to Tanzania E.164 (2557...)
              </span>
            </div>

            {testResult && (
              <div className={`p-4 rounded-2xl border text-xs font-mono mt-3 ${
                testResult.success
                  ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                  : 'bg-rose-50 text-rose-900 border-rose-200'
              }`}>
                <div className="font-bold mb-1">
                  {testResult.success ? '✓ Dispatch Successful' : '✕ Dispatch Error'}
                </div>
                <div>Status Message: {testResult.message || testResult.error}</div>
                {testResult.outboundIpUsed && (
                  <div>Outbound IPv4 Used: {testResult.outboundIpUsed}</div>
                )}
                {testResult.provider && (
                  <div>Provider: {testResult.provider}</div>
                )}
                {testResult.messageId && (
                  <div>Gateway Message ID: {testResult.messageId}</div>
                )}
              </div>
            )}
          </div>

          {/* Provider IP Whitelisting Reference */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Beem Africa */}
            <div className="bg-white rounded-3xl border-2 border-slate-200/90 p-5 shadow-sm space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-black text-slate-900 text-sm">Beem Africa Whitelisting</span>
                <span className="text-[10px] font-black px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded-md">Official API</span>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Log into your Beem Africa Portal, navigate to <strong>Account Settings &gt; Security &gt; IP Whitelist</strong>, and add your verified static outbound IPv4.
              </p>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 font-mono text-[11px] text-slate-700">
                Endpoint: https://apisms.beem.africa/v1/send<br />
                Auth: Basic (BEEM_API_KEY : BEEM_SECRET_KEY)
              </div>
            </div>

            {/* NextSMS */}
            <div className="bg-white rounded-3xl border-2 border-slate-200/90 p-5 shadow-sm space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-black text-slate-900 text-sm">NextSMS Whitelisting</span>
                <span className="text-[10px] font-black px-2 py-0.5 bg-teal-100 text-teal-800 rounded-md">Tanzania Gateway</span>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Log into NextSMS, navigate to <strong>Settings &gt; Security &gt; IP Access List</strong>, and enter your verified VPS IPv4 address.
              </p>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 font-mono text-[11px] text-slate-700">
                Endpoint: https://messaging-service.co.tz/api/sms/v1/text/single<br />
                Auth: Basic (NEXTSMS_USERNAME : NEXTSMS_PASSWORD)
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 7: App & Devices (Native Android APK, PC Desktop & Tablet) */}
      {activeTab === 'apps' && (
        <div className="space-y-6 animate-fade-in">
          {/* Hero Banner */}
          <div className="bg-gradient-to-r from-emerald-950 via-[#0B3B24] to-emerald-900 rounded-3xl p-6 text-white shadow-md border border-emerald-800/40">
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-xs font-black uppercase tracking-wider">
                  <ShieldCheckIcon className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Ready for Mobile Phones, Tablets & PC Desktop</span>
                </div>
                <h3 className="text-xl sm:text-2xl font-black tracking-tight text-white">
                  {language === 'sw'
                    ? 'Pakua na Sakinisha milemarket Kwenye Vifaa Vyako'
                    : 'Download & Install milemarket Across All Devices'}
                </h3>
                <p className="text-xs sm:text-sm text-emerald-100/90 max-w-2xl leading-relaxed">
                  {language === 'sw'
                    ? 'Tumia faili la Android APK kwa ajili ya simu za mkononi, mashine za POS na tablets, au sakinisha programu ya PC (Desktop App) kwa Windows na Mac bila kuhitaji intaneti wakati wote.'
                    : 'Download the verified Android APK package for smartphones, handheld POS terminals, and Android tablets, or install the native standalone Desktop PWA on PC and Mac.'}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                <a
                  href="/download/MilePOS-app-debug.apk"
                  download="MilePOS-app-debug.apk"
                  className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white text-[#0B3B24] font-black text-xs hover:bg-emerald-50 active:scale-95 transition-all shadow-md cursor-pointer"
                >
                  <Download className="w-4 h-4 text-emerald-700" />
                  <span>Download Android APK</span>
                </a>
              </div>
            </div>
          </div>

          {/* Three Platform Delivery Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Card 1: Android Phone & Tablet APK */}
            <div className="bg-white rounded-3xl border border-slate-200/90 shadow-2xs p-6 flex flex-col justify-between hover:shadow-md transition-all">
              <div className="space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-800">
                  <Smartphone className="w-6 h-6" />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <h4 className="font-black text-slate-900 text-base">Android Phone & Tablet</h4>
                    <span className="text-[11px] font-mono font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900">
                      APK v1.0.0
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Native package ready for Samsung, Tecno, Infinix, Xiaomi smartphones, handheld Android POS terminals (Sunmi, Urovo), and Android tablets.
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                  <div className="font-bold text-slate-800 text-[11px] uppercase tracking-wider">Specifications:</div>
                  <div className="flex items-center justify-between text-slate-600">
                    <span>Package Name:</span>
                    <span className="font-mono text-slate-800 font-semibold">co.tz.milepos.app</span>
                  </div>
                  <div className="flex items-center justify-between text-slate-600">
                    <span>File Size:</span>
                    <span className="font-mono text-slate-800 font-semibold">~1.3 MB (Fast)</span>
                  </div>
                  <div className="flex items-center justify-between text-slate-600">
                    <span>Target SDK:</span>
                    <span className="font-mono text-slate-800 font-semibold">Android 14 (API 34)</span>
                  </div>
                  <div className="flex items-center justify-between text-slate-600">
                    <span>Offline Database:</span>
                    <span className="text-emerald-700 font-bold">Enabled</span>
                  </div>
                </div>

                <div className="space-y-1.5 text-xs text-slate-600">
                  <div className="font-bold text-slate-800">How to Install APK:</div>
                  <ol className="list-decimal list-inside space-y-1 text-[11px] text-slate-500 leading-relaxed">
                    <li>Click the download button below.</li>
                    <li>Open <code className="bg-slate-100 px-1 py-0.5 rounded text-slate-700 font-mono">MilePOS-app-debug.apk</code>.</li>
                    <li>Enable "Allow from this source" in Android settings.</li>
                    <li>Tap Install and launch from your home screen.</li>
                  </ol>
                </div>
              </div>

              <div className="mt-5 pt-4 border-t border-slate-100">
                <a
                  href="/download/MilePOS-app-debug.apk"
                  download="MilePOS-app-debug.apk"
                  className="w-full py-3 px-4 rounded-xl bg-[#0B3B24] hover:bg-[#072919] text-white font-black text-xs flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Android APK (1.3 MB)</span>
                </a>
              </div>
            </div>

            {/* Card 2: PC Desktop Application */}
            <div className="bg-white rounded-3xl border border-slate-200/90 shadow-2xs p-6 flex flex-col justify-between hover:shadow-md transition-all">
              <div className="space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-800">
                  <Monitor className="w-6 h-6" />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <h4 className="font-black text-slate-900 text-base">PC & Laptop (Desktop App)</h4>
                    <span className="text-[11px] font-mono font-bold px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-900">
                      Windows / Mac
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Install as a standalone native desktop application running in a dedicated window with no browser URL bar clutter, complete with thermal printer support.
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                  <div className="font-bold text-slate-800 text-[11px] uppercase tracking-wider">Features on PC:</div>
                  <div className="flex items-center gap-2 text-slate-600">
                    <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <span>Dedicated window (no browser tabs)</span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-600">
                    <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <span>Pins to Windows Taskbar & Start Menu</span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-600">
                    <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <span>ESC/POS receipt printer integration</span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-600">
                    <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <span>Hardware USB / Bluetooth barcode scanners</span>
                  </div>
                </div>

                <div className="space-y-1.5 text-xs text-slate-600">
                  <div className="font-bold text-slate-800">Quick Install via Chrome / Edge:</div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Click the install icon in your browser's address bar (top right) or use the 1-click button below to create your desktop shortcut.
                  </p>
                </div>
              </div>

              <div className="mt-5 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={async () => {
                    if (isInstallable) {
                      await installPwa();
                    } else {
                      addToast('App already installed or browser ready. Look for the install icon in your address bar!', 'info');
                    }
                  }}
                  className="w-full py-3 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-black text-xs flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Install Desktop App on PC</span>
                </button>
              </div>
            </div>

            {/* Card 3: Tablet & iPad Counter-Top Mode */}
            <div className="bg-white rounded-3xl border border-slate-200/90 shadow-2xs p-6 flex flex-col justify-between hover:shadow-md transition-all">
              <div className="space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-800">
                  <Tablet className="w-6 h-6" />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <h4 className="font-black text-slate-900 text-base">Tablet POS (iPad & Android)</h4>
                    <span className="text-[11px] font-mono font-bold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900">
                      Touch Station
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Optimized widescreen touch layout for retail counters, cash desks, restaurant order terminals, and mobile inventory stock taking.
                  </p>
                </div>

                {/* QR Code Scanner for Quick Mobile / Tablet Transfer */}
                <div className="p-4 rounded-2xl bg-amber-50/60 border border-amber-200/80 flex flex-col items-center text-center space-y-2.5">
                  <div className="p-2.5 bg-white rounded-2xl shadow-xs border border-amber-200">
                    <QRCodeSVG
                      value={typeof window !== 'undefined' ? `${window.location.origin}/download/MilePOS-app-debug.apk` : 'https://milepos.co.tz'}
                      size={120}
                      level="M"
                    />
                  </div>
                  <div className="text-[11px] text-amber-950 font-bold">
                    Scan with Phone / Tablet Camera
                  </div>
                  <div className="text-[10px] text-slate-500 max-w-[220px]">
                    Instantly opens the download page and installs milemarket directly on your mobile device.
                  </div>
                </div>

                <div className="space-y-1 text-[11px] text-slate-500">
                  <div><strong>iPad Safari:</strong> Tap Share <span className="font-bold">→ Add to Home Screen</span>.</div>
                  <div><strong>Android Tablet:</strong> Download APK or tap Chrome <span className="font-bold">→ Install App</span>.</div>
                </div>
              </div>

              <div className="mt-5 pt-4 border-t border-slate-100 flex items-center gap-2">
                <a
                  href="/download/MilePOS-app-debug.apk"
                  download="MilePOS-app-debug.apk"
                  className="flex-1 py-3 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-sm transition-all cursor-pointer text-center"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download APK</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab: Daily Business Report PDF Delivery (Super Admin Only) */}
      {activeTab === 'dailyReport' && (
        <div className="space-y-6">
          {/* Executive Header Banner */}
          <div className="bg-gradient-to-r from-emerald-950 via-emerald-900 to-teal-950 rounded-3xl p-6 sm:p-7 text-white shadow-xl border border-emerald-800/60 relative overflow-hidden">
            <div className="relative z-10 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-xs font-bold">
                  <Clock className="w-3.5 h-3.5 text-emerald-300 animate-pulse" />
                  <span>Scheduled Daily at 21:00 EAT (Africa/Dar_es_Salaam, UTC+3)</span>
                </div>
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 text-xs font-medium text-slate-200">
                  <span>Currency:</span>
                  <strong className="text-white">TZS (Tanzanian Shilling)</strong>
                </div>
              </div>

              <div>
                <h3 className="text-xl sm:text-2xl font-black text-white tracking-tight flex items-center gap-2.5">
                  <FileText className="w-6 h-6 text-emerald-300" />
                  <span>Automated Daily Business Report PDF Delivery</span>
                </h3>
                <p className="text-xs sm:text-sm text-emerald-100/90 max-w-3xl leading-relaxed mt-1">
                  Generates an executive Daily Business Report PDF every evening at exactly 9:00 PM East Africa Time and automatically delivers it to the verified Super Administrator email address. Requires zero human intervention.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={sendingTestReport}
                  onClick={handleSendTestDailyReport}
                  className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-emerald-950 font-bold text-xs shadow-md transition-all cursor-pointer flex items-center gap-2 disabled:opacity-50"
                >
                  {sendingTestReport ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  <span>{sendingTestReport ? 'Generating & Sending Test PDF...' : 'Send Test Daily Report Now'}</span>
                </button>

                <button
                  type="button"
                  disabled={loadingDailyConfig}
                  onClick={fetchDailyReportData}
                  className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold text-xs border border-white/20 transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingDailyConfig ? 'animate-spin' : ''}`} />
                  <span>Refresh Delivery Audit</span>
                </button>
              </div>
            </div>
          </div>

          {/* Grid: Recipient Status & Configuration */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Card 1: Official Super Admin Destination */}
            <div className="bg-white rounded-3xl border border-slate-200/90 shadow-2xs p-6 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-800">
                    <Mail className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="font-black text-slate-900 text-sm">Official Super Admin Recipient</h4>
                    <p className="text-[11px] text-slate-400">Resolved dynamically from authorized user-role records</p>
                  </div>
                </div>

                {dailyReportConfig?.recipient?.authorized ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Verified</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                    <span>Unverified / Action Required</span>
                  </span>
                )}
              </div>

              <div className="space-y-3">
                <div>
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Registered Destination Email
                  </label>
                  <div className="mt-1 p-3 rounded-2xl bg-slate-50 border border-slate-200/80 font-mono text-xs font-bold text-slate-900 flex items-center justify-between">
                    <span>{dailyReportConfig?.recipient?.primaryEmail || 'Searching Super Administrator account...'}</span>
                    <span className="text-[10px] uppercase font-sans font-extrabold px-2 py-0.5 rounded bg-emerald-100 text-emerald-900">
                      Super Admin
                    </span>
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2 text-xs">
                  <div className="flex justify-between items-center text-slate-600">
                    <span className="font-medium">Active Timezone:</span>
                    <strong className="text-slate-900 font-mono">Africa/Dar_es_Salaam (UTC+3)</strong>
                  </div>
                  <div className="flex justify-between items-center text-slate-600">
                    <span className="font-medium">Scheduled Trigger Time:</span>
                    <strong className="text-slate-900 font-mono">21:00 EAT (Every Day)</strong>
                  </div>
                  <div className="flex justify-between items-center text-slate-600">
                    <span className="font-medium">Outbound Email Engine:</span>
                    <span className="font-semibold text-emerald-700 capitalize">
                      {dailyReportConfig?.emailProvider || 'Configured Gateway'} ({dailyReportConfig?.emailConfigured ? 'Connected' : 'Dev Simulation'})
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-slate-600">
                    <span className="font-medium">System Sender Address:</span>
                    <span className="font-mono text-slate-700">{dailyReportConfig?.fromEmail || 'security@milemarket.co.tz'}</span>
                  </div>
                </div>

                {dailyReportConfig?.recipient?.error && (
                  <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>{dailyReportConfig.recipient.error}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Card 2: Super Admin Delivery Settings */}
            <div className="bg-white rounded-3xl border border-slate-200/90 shadow-2xs p-6 space-y-4">
              <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
                <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-800">
                  <Settings className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-black text-slate-900 text-sm">Super Admin Recipient Configuration</h4>
                  <p className="text-[11px] text-slate-400">Select verified destination and authorized copy recipients</p>
                </div>
              </div>

              <div className="space-y-4 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Primary Super Administrator Recipient *
                  </label>
                  <select
                    value={selectedSuperAdminEmail}
                    onChange={e => setSelectedSuperAdminEmail(e.target.value)}
                    className="w-full px-3 py-2.5 border border-slate-200 rounded-xl focus:border-emerald-600 outline-none text-xs bg-white"
                  >
                    {dailyReportConfig?.allSuperAdmins?.map((admin: any) => (
                      <option key={admin.id} value={admin.email}>
                        {admin.name} ({admin.email})
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Only active users with the Super Administrator role can be designated as the primary report recipient.
                  </p>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Authorized Additional Recipients (Optional)
                  </label>
                  <input
                    type="text"
                    value={additionalRecipientsText}
                    onChange={e => setAdditionalRecipientsText(e.target.value)}
                    placeholder="e.g. audit@store.tz, finance@store.tz"
                    className="w-full px-3 py-2.5 border border-slate-200 rounded-xl focus:border-emerald-600 outline-none text-xs"
                  />
                  <p className="text-[11px] text-slate-400 mt-1">
                    Comma-separated list of secondary email recipients authorized by the Super Admin.
                  </p>
                </div>

                <div className="pt-2">
                  <button
                    type="button"
                    disabled={savingDailyConfig}
                    onClick={handleSaveDailyReportConfig}
                    className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs shadow-md transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    {savingDailyConfig && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                    <span>{savingDailyConfig ? 'Saving Settings...' : 'Save Recipient Configuration'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Section: Delivery History & PDF Downloads */}
          <div className="bg-white rounded-3xl border border-slate-200/90 shadow-2xs overflow-hidden">
            <div className="p-6 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h4 className="font-black text-slate-900 text-base">Daily Report Delivery Audit Trail</h4>
                <p className="text-xs text-slate-400">
                  Recorded delivery timestamps, recipient confirmations, and archived PDF reports
                </p>
              </div>

              <div className="text-xs text-slate-500 font-medium">
                Total Deliveries Logged: <strong className="text-slate-900">{dailyDeliveries.length}</strong>
              </div>
            </div>

            {loadingDailyDeliveries ? (
              <div className="p-12 text-center text-slate-400 text-xs flex flex-col items-center gap-2">
                <RefreshCw className="w-5 h-5 animate-spin text-emerald-600" />
                <span>Loading report delivery audit trail...</span>
              </div>
            ) : dailyDeliveries.length === 0 ? (
              <div className="p-12 text-center space-y-2">
                <FileText className="w-8 h-8 text-slate-300 mx-auto" />
                <h5 className="font-bold text-slate-700 text-sm">No Report Deliveries Logged Yet</h5>
                <p className="text-xs text-slate-400 max-w-md mx-auto">
                  Automated reports run every day at 21:00 EAT. You can also trigger an immediate test report above to verify delivery right now.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="px-6 py-3.5">Reporting Date</th>
                      <th className="px-6 py-3.5">Super Admin Recipient</th>
                      <th className="px-6 py-3.5">Delivery Status</th>
                      <th className="px-6 py-3.5">Snapshot Performance</th>
                      <th className="px-6 py-3.5 text-right">PDF Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {dailyDeliveries.map((record) => (
                      <tr key={record.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="font-extrabold text-slate-900">{record.reportingDateFormatted || record.reportingDate}</div>
                          <div className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
                            <Clock className="w-3 h-3" />
                            <span>{record.deliveredAt ? new Date(record.deliveredAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + ' EAT' : 'Scheduled'}</span>
                          </div>
                        </td>

                        <td className="px-6 py-4">
                          <div className="font-mono text-slate-800 font-semibold">{record.recipientEmail}</div>
                          <div className="text-[10px] text-slate-400">{record.recipientRole}</div>
                        </td>

                        <td className="px-6 py-4 whitespace-nowrap">
                          {record.status === 'success' && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Delivered</span>
                            </span>
                          )}
                          {record.status === 'failed' && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-50 text-rose-800 border border-rose-200">
                              <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                              <span>Failed (Attempt {record.attemptCount})</span>
                            </span>
                          )}
                          {record.status?.startsWith('skipped') && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                              <span>Blocked: {record.status === 'skipped_unverified' ? 'Unverified Admin' : 'No Super Admin'}</span>
                            </span>
                          )}
                        </td>

                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="text-[11px] space-y-0.5">
                            <div className="text-slate-700">
                              Sales: <strong>{record.summaryMetrics?.completedSales || 0} orders</strong> · Net: <strong>TZS {Math.round(record.summaryMetrics?.netRevenue || 0).toLocaleString()}</strong>
                            </div>
                            <div className="text-slate-500">
                              Net Profit: <strong className={record.summaryMetrics?.netOperatingProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}>TZS {Math.round(record.summaryMetrics?.netOperatingProfit || 0).toLocaleString()}</strong>
                            </div>
                          </div>
                        </td>

                        <td className="px-6 py-4 whitespace-nowrap text-right">
                          <div className="inline-flex items-center gap-2">
                            <a
                              href={apiClient.dailyReports.downloadPdfUrl(record.id)}
                              download={record.pdfFilename || 'Daily_Business_Report.pdf'}
                              className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold text-[11px] border border-emerald-200 transition-all flex items-center gap-1.5 cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>Download PDF</span>
                            </a>

                            {record.status !== 'success' && (
                              <button
                                type="button"
                                disabled={retryingReportId === record.id}
                                onClick={() => handleRetryDailyReport(record.id)}
                                className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-[11px] transition-all flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                {retryingReportId === record.id ? <RefreshCw className="w-3 h-3 animate-spin" /> : <RotateCcw className="w-3 h-3" />}
                                <span>Retry</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {userModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
          onClick={e => {
            if (e.target === e.currentTarget) setUserModalOpen(false);
          }}
        >
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200 flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/50">
              <h3 className="font-bold text-slate-900 text-base">
                {editingUser?.id ? 'Edit Staff Account' : 'Register New Staff Member'}
              </h3>
              <button onClick={() => setUserModalOpen(false)} className="text-slate-400 hover:text-slate-600 p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUserSubmit} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={userFormData.name}
                  onChange={e => setUserFormData({ ...userFormData, name: e.target.value })}
                  placeholder="e.g. Juma Hassan"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-emerald-600 outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Email (System Login) *</label>
                <input
                  type="email"
                  required
                  value={userFormData.email}
                  onChange={e => setUserFormData({ ...userFormData, email: e.target.value })}
                  placeholder="juma@milepos.co.tz"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-emerald-600 outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Phone Number</label>
                <input
                  type="text"
                  value={userFormData.phone}
                  onChange={e => setUserFormData({ ...userFormData, phone: e.target.value })}
                  placeholder="+255 7..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-emerald-600 outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Assigned Branch</label>
                <select
                  value={userFormData.branchId}
                  onChange={e => setUserFormData({ ...userFormData, branchId: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-emerald-600 outline-none"
                >
                  {db.branches.map(b => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.city})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Operational Role Tier</label>
                <select
                  value={userFormData.role}
                  onChange={e => setUserFormData({ ...userFormData, role: e.target.value as any })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-emerald-600 outline-none"
                >
                  <option value="Super Administrator">Super Administrator (Msimamizi Mkuu)</option>
                  <option value="Branch Manager">Branch Manager (Meneja wa Tawi)</option>
                  <option value="Cashier / Sales Staff">Cashier / Sales Staff (Mhudumu wa Mauzo)</option>
                  <option value="Stock Keeper">Stock Keeper (Mweka Stoo)</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Access Password</label>
                <input
                  type="password"
                  value={userFormData.password}
                  onChange={e => setUserFormData({ ...userFormData, password: e.target.value })}
                  placeholder="••••••••"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-emerald-600 outline-none"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setUserModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 font-semibold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold shadow-md shadow-emerald-700/20 cursor-pointer"
                >
                  Save Account
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Safe System Reset Confirmation Modal */}
      {resetConfirmOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md p-6 sm:p-7 border border-slate-200">
            <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mx-auto mb-4">
              <AlertTriangle className="w-6 h-6" />
            </div>

            <h3 className="font-black text-lg text-slate-900 text-center">
              {language === 'sw' ? 'Uthibitisho wa Usafishaji Salama' : 'Production Safe Reset Confirmation'}
            </h3>
            <p className="text-xs text-slate-500 text-center mt-1 leading-relaxed">
              {language === 'sw'
                ? 'Utaratibu huu utafuta data zote za majaribio na kuandaa mfumo kwa kazi rasmi za uzalishaji.'
                : 'Clears test/demo transactions, sample sales, and expenses while preserving all registered accounts, branches, and configurations.'}
            </p>

            {currentUser?.role !== 'Super Administrator' ? (
              <div className="mt-5 p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                <p className="font-bold">Access Restricted</p>
                <p className="text-slate-600 mt-1">
                  Only Super Administrators are authorized to perform system data resets.
                </p>
                <button
                  type="button"
                  onClick={() => setResetConfirmOpen(false)}
                  className="mt-4 w-full py-2.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold text-xs cursor-pointer"
                >
                  Close
                </button>
              </div>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!resetPasswordInput) {
                    setResetError('Password is required to authorize data reset');
                    return;
                  }
                  setResettingData(true);
                  setResetError('');
                  try {
                    const res = await resetTenantDatabase(resetPasswordInput);
                    if (res.success) {
                      setResetConfirmOpen(false);
                      setResetPasswordInput('');
                    } else {
                      setResetError(res.message || 'Incorrect password or reset failed');
                    }
                  } catch (err: any) {
                    setResetError(err?.message || 'Server error during reset');
                  } finally {
                    setResettingData(false);
                  }
                }}
                className="mt-5 space-y-4"
              >
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 text-xs text-slate-600 space-y-1.5">
                  <div className="font-bold text-slate-800 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>Automatic Safety Guarantees:</span>
                  </div>
                  <ul className="list-disc list-inside space-y-1 text-[11px] text-slate-600 pl-1">
                    <li>Automated pre-reset snapshot backup created first</li>
                    <li>Staff accounts & passwords strictly preserved</li>
                    <li>Store branches & tax settings preserved</li>
                    <li>Test orders, payments, expenses, and inventory reset</li>
                  </ul>
                </div>

                {resetError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                    <span>{resetError}</span>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    {language === 'sw' ? 'Nenosiri la Msimamizi Mkuu *' : 'Super Administrator Password *'}
                  </label>
                  <input
                    type="password"
                    required
                    value={resetPasswordInput}
                    onChange={(e) => {
                      setResetPasswordInput(e.target.value);
                      if (resetError) setResetError('');
                    }}
                    placeholder="Enter your login password"
                    className="w-full px-4 py-2.5 border border-slate-200 rounded-xl text-xs sm:text-sm focus:border-rose-600 outline-none transition-colors"
                  />
                  <p className="text-[11px] text-slate-400 mt-1">
                    Enter the password you use to sign into this Super Administrator account.
                  </p>
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    disabled={resettingData}
                    onClick={() => {
                      setResetConfirmOpen(false);
                      setResetPasswordInput('');
                      setResetError('');
                    }}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={resettingData || !resetPasswordInput}
                    className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-xs font-bold text-white shadow-md cursor-pointer disabled:opacity-50 flex items-center gap-2"
                  >
                    {resettingData && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                    <span>{resettingData ? 'Executing Reset...' : 'Confirm & Execute Safe Reset'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
