import React, { useState, useMemo, useEffect } from 'react';
import { useErp } from '../../context/ErpContext';
import { Customer, SmsLogItem, SmsStatus } from '../../types/erp';
import {
  calculateSmsSegments,
  normalizePhoneNumber,
  dispatchSms,
  testSmsGatewayConnection,
  getSmsIpStatus
} from '../../services/smsService';
import {
  MessageSquare,
  Send,
  Users,
  History,
  Settings,
  Shield,
  Smartphone,
  CheckCircle,
  XCircle,
  AlertTriangle,
  Clock,
  Search,
  RefreshCw,
  Building2,
  Copy,
  Check,
  Filter,
  Download,
  Server,
  Zap,
  Info,
  ChevronDown,
  Eye,
  KeyRound,
  Sparkles
} from 'lucide-react';

export const SmsManagementPage: React.FC = () => {
  const {
    db,
    currentUser,
    activeBranchId,
    language,
    saveSmsLog,
    saveSmsSettings,
    addToast
  } = useErp();

  // ---------------------------------------------------------------------------
  // RBAC GUARD
  // ---------------------------------------------------------------------------
  const isSuperAdmin = currentUser?.role === 'Super Administrator';
  const hasSmsPermission = isSuperAdmin || (currentUser?.permissions || []).includes('sms');

  if (!currentUser || !hasSmsPermission) {
    return (
      <div className="p-8 text-center bg-white rounded-3xl border border-red-100 shadow-sm">
        <Shield className="w-12 h-12 text-red-500 mx-auto mb-3" />
        <h2 className="text-xl font-black text-slate-900 mb-1">
          {language === 'sw' ? 'Huna Idhini ya Kufikia Ukurasa Huu' : 'Access Denied: SMS Management Restricted'}
        </h2>
        <p className="text-sm text-slate-600 max-w-md mx-auto">
          {language === 'sw'
            ? 'Ukurasa huu umehifadhiwa kwa Super Administrator na wafanyakazi walioidhinishwa kutuma ujumbe.'
            : 'SMS messaging and gateway operations are strictly reserved for the Super Administrator and authorized staff.'}
        </p>
      </div>
    );
  }

  // Active Tab: 'compose' | 'bulk' | 'history' | 'settings'
  const [activeTab, setActiveTab] = useState<'compose' | 'bulk' | 'history' | 'settings'>('compose');

  // ---------------------------------------------------------------------------
  // COMPOSE TAB STATE
  // ---------------------------------------------------------------------------
  const [composeRecipientPhone, setComposeRecipientPhone] = useState('');
  const [composeRecipientName, setComposeRecipientName] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [composeMessage, setComposeMessage] = useState('');
  const [isSendingSingle, setIsSendingSingle] = useState(false);
  const [isConfirmSingleOpen, setIsConfirmSingleOpen] = useState(false);
  const [singleSendFeedback, setSingleSendFeedback] = useState<{
    success?: boolean;
    providerResponse?: string;
    error?: string;
  } | null>(null);

  // ---------------------------------------------------------------------------
  // BULK SMS TAB STATE
  // ---------------------------------------------------------------------------
  const [bulkMessage, setBulkMessage] = useState('');
  const [bulkSearchTerm, setBulkSearchTerm] = useState('');
  const [bulkBranchFilter, setBulkBranchFilter] = useState<string>('all');
  const [selectedCustomerIds, setSelectedCustomerIds] = useState<string[]>([]);
  const [isSendingBulk, setIsSendingBulk] = useState(false);
  const [isConfirmBulkOpen, setIsConfirmBulkOpen] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<{ current: number; total: number } | null>(null);
  const [bulkResultsSummary, setBulkResultsSummary] = useState<{
    total: number;
    success: number;
    failed: number;
  } | null>(null);

  // ---------------------------------------------------------------------------
  // HISTORY TAB STATE
  // ---------------------------------------------------------------------------
  const [historySearchTerm, setHistorySearchTerm] = useState('');
  const [historyStatusFilter, setHistoryStatusFilter] = useState<string>('all');
  const [historyBranchFilter, setHistoryBranchFilter] = useState<string>('all');
  const [selectedLogForDetails, setSelectedLogForDetails] = useState<SmsLogItem | null>(null);

  // ---------------------------------------------------------------------------
  // SETTINGS TAB STATE (Super Admin Only)
  // ---------------------------------------------------------------------------
  const [settingsSenderId, setSettingsSenderId] = useState(db.smsSettings?.defaultSenderId || 'MILEMARKET');
  const [settingsDailyLimit, setSettingsDailyLimit] = useState(db.smsSettings?.dailyLimit || 500);
  const [settingsMonthlyLimit, setSettingsMonthlyLimit] = useState(db.smsSettings?.monthlyLimit || 10000);
  const [settingsAllowManagerSend, setSettingsAllowManagerSend] = useState(db.smsSettings?.allowBranchManagerSend ?? true);
  const [settingsAllowCashierSend, setSettingsAllowCashierSend] = useState(db.smsSettings?.allowCashierSend ?? false);
  const [testPhoneNumber, setTestPhoneNumber] = useState('');
  const [isTestingConnection, setIsTestingConnection] = useState(false);
  const [isTestingSend, setIsTestingSend] = useState(false);
  const [testConnectionResult, setTestConnectionResult] = useState<{
    connected?: boolean;
    status?: string;
    provider?: string;
    reason?: string;
    outboundIpUsed?: string;
  } | null>(null);
  const [ipStatusInfo, setIpStatusInfo] = useState<any>(null);
  const [copiedDeployCommand, setCopiedDeployCommand] = useState(false);

  useEffect(() => {
    if (activeTab === 'settings' && isSuperAdmin) {
      getSmsIpStatus().then(info => setIpStatusInfo(info));
    }
  }, [activeTab, isSuperAdmin]);

  // Real Database SMS Logs (filtered by branch isolation if not Super Admin)
  const availableSmsLogs = useMemo(() => {
    const rawLogs = db.smsLogs || [];
    if (isSuperAdmin) {
      return rawLogs;
    }
    // Branch isolation: staff only view their branch's SMS records
    const staffBranch = currentUser?.branchId;
    return rawLogs.filter(log => !log.branchId || log.branchId === staffBranch);
  }, [db.smsLogs, isSuperAdmin, currentUser?.branchId]);

  // KPI Metrics based strictly on verified database records (zero demo data)
  const totalSmsSent = availableSmsLogs.length;
  const successfulSmsCount = availableSmsLogs.filter(l => l.status === 'Sent' || l.status === 'Delivered').length;
  const failedSmsCount = availableSmsLogs.filter(l => l.status === 'Failed').length;
  const defaultSenderId = db.smsSettings?.defaultSenderId || 'MILEMARKET';

  // Segment calculation for Compose
  const composeCalculation = useMemo(() => {
    return calculateSmsSegments(composeMessage);
  }, [composeMessage]);

  // Segment calculation for Bulk
  const bulkCalculation = useMemo(() => {
    return calculateSmsSegments(bulkMessage);
  }, [bulkMessage]);

  // Available Customers (branch isolated where applicable)
  const availableCustomers = useMemo(() => {
    return db.customers.filter(c => c.status === 'Active' && c.phone && c.phone.trim().length > 0);
  }, [db.customers]);

  // Filtered Customers for Bulk Tab
  const filteredBulkCustomers = useMemo(() => {
    return availableCustomers.filter(c => {
      const matchesSearch =
        c.name.toLowerCase().includes(bulkSearchTerm.toLowerCase()) ||
        c.phone.includes(bulkSearchTerm) ||
        (c.city && c.city.toLowerCase().includes(bulkSearchTerm.toLowerCase()));
      return matchesSearch;
    });
  }, [availableCustomers, bulkSearchTerm]);

  // Filtered SMS History
  const filteredHistoryLogs = useMemo(() => {
    return availableSmsLogs.filter(log => {
      const matchesSearch =
        log.recipientPhone.includes(historySearchTerm) ||
        (log.recipientName && log.recipientName.toLowerCase().includes(historySearchTerm.toLowerCase())) ||
        log.message.toLowerCase().includes(historySearchTerm.toLowerCase()) ||
        log.initiatedByUserName.toLowerCase().includes(historySearchTerm.toLowerCase());

      const matchesStatus = historyStatusFilter === 'all' || log.status === historyStatusFilter;
      const matchesBranch = historyBranchFilter === 'all' || log.branchId === historyBranchFilter;

      return matchesSearch && matchesStatus && matchesBranch;
    });
  }, [availableSmsLogs, historySearchTerm, historyStatusFilter, historyBranchFilter]);

  // Handle selecting a customer from dropdown in Compose
  const handleSelectCustomerForCompose = (custId: string) => {
    setSelectedCustomerId(custId);
    const found = availableCustomers.find(c => c.id === custId);
    if (found) {
      setComposeRecipientPhone(found.phone);
      setComposeRecipientName(found.name);
    } else {
      setSelectedCustomerId('');
    }
  };

  // Quick message templates
  const applyPresetTemplate = (type: 'payment' | 'pickup' | 'promo' | 'thanks', target: 'compose' | 'bulk') => {
    let text = '';
    if (type === 'payment') {
      text = language === 'sw'
        ? 'Habari mteja wetu, tunakukumbusha malipo ya ankara yako ya milemarket. Tafadhali wasiliana nasi kwa uthibitisho. Asante!'
        : 'Dear valued customer, this is a reminder regarding your pending invoice at milemarket. Kindly contact us to confirm payment. Thank you!';
    } else if (type === 'pickup') {
      text = language === 'sw'
        ? 'Habari, mzigo/agizo lako lipo tayari kwa kuchukuliwa katika tawi letu la milemarket. Karibu tukuhudumie!'
        : 'Hello, your order is ready for pickup at our milemarket store. Welcome, we look forward to serving you!';
    } else if (type === 'promo') {
      text = language === 'sw'
        ? 'Habari! Tumepokea bidhaa mpya zenye punguzo maalum wiki hii katika milemarket. Karibu ujionee bidhaa zetu leo!'
        : 'Special notice: New quality arrivals with special discounts available this week at milemarket. Visit our branch today!';
    } else if (type === 'thanks') {
      text = language === 'sw'
        ? 'Asante sana kwa kufanya manunuzi katika milemarket. Tunathamini sana ushirikiano wako nawe!'
        : 'Thank you for shopping with milemarket. We sincerely appreciate your business and patronage!';
    }

    if (target === 'compose') {
      setComposeMessage(text);
    } else {
      setBulkMessage(text);
    }
  };

  // ---------------------------------------------------------------------------
  // SEND SINGLE SMS
  // ---------------------------------------------------------------------------
  const handleOpenConfirmSingle = () => {
    const norm = normalizePhoneNumber(composeRecipientPhone);
    if (!norm) {
      addToast(
        language === 'sw'
          ? 'Tafadhali weka nambari sahihi ya simu ya mpokeaji (mfano: 0712345678 au 255712345678)'
          : 'Please enter a valid destination phone number (e.g. 0712345678 or 255712345678)',
        'error'
      );
      return;
    }
    if (!composeMessage || composeMessage.trim().length === 0) {
      addToast(
        language === 'sw' ? 'Tafadhali andika ujumbe wa SMS' : 'Please enter message content',
        'error'
      );
      return;
    }
    setIsConfirmSingleOpen(true);
  };

  const handleExecuteSendSingle = async () => {
    setIsConfirmSingleOpen(false);
    const norm = normalizePhoneNumber(composeRecipientPhone);
    if (!norm) return;

    setIsSendingSingle(true);
    setSingleSendFeedback(null);

    const activeBranch = isSuperAdmin && activeBranchId !== 'all'
      ? activeBranchId
      : (currentUser?.branchId || db.branches[0]?.id || 'br-default');

    try {
      const response = await dispatchSms({
        recipient: norm,
        message: composeMessage.trim(),
        senderId: defaultSenderId,
        branchId: activeBranch,
        initiatedBy: {
          id: currentUser.id,
          name: currentUser.name
        }
      });

      // Save real audit record to database
      saveSmsLog({
        recipientPhone: norm,
        recipientName: composeRecipientName || undefined,
        message: composeMessage.trim(),
        segmentsCount: composeCalculation.segments,
        senderId: defaultSenderId,
        branchId: activeBranch,
        status: response.success ? 'Sent' : 'Failed',
        providerResponse: response.providerResponse,
        gatewayMessageId: response.messageId,
        errorMessage: response.error,
        initiatedByUserId: currentUser.id,
        initiatedByUserName: currentUser.name
      });

      setSingleSendFeedback({
        success: response.success,
        providerResponse: response.providerResponse,
        error: response.error
      });

      if (response.success) {
        addToast(
          language === 'sw'
            ? `SMS imetumwa kikamilifu kwa ${norm} (Gateway Response: ${response.providerResponse || 'Accepted'})`
            : `SMS successfully submitted to ${norm} (Gateway: ${response.providerResponse || 'Accepted'})`,
          'success'
        );
        // Clear message
        setComposeMessage('');
      } else {
        addToast(
          language === 'sw'
            ? `Hitilafu ya SMS: ${response.error || 'Server rejected SMS request'}`
            : `SMS submission failed: ${response.error || 'Gateway rejected SMS request'}`,
          'error'
        );
      }
    } catch (err: any) {
      addToast(err?.message || 'Error occurred while dispatching SMS', 'error');
    } finally {
      setIsSendingSingle(false);
    }
  };

  // ---------------------------------------------------------------------------
  // SEND BULK SMS
  // ---------------------------------------------------------------------------
  const handleToggleSelectAllBulk = () => {
    if (selectedCustomerIds.length === filteredBulkCustomers.length) {
      setSelectedCustomerIds([]);
    } else {
      setSelectedCustomerIds(filteredBulkCustomers.map(c => c.id));
    }
  };

  const handleToggleCustomerSelect = (id: string) => {
    setSelectedCustomerIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const handleOpenConfirmBulk = () => {
    if (selectedCustomerIds.length === 0) {
      addToast(
        language === 'sw'
          ? 'Tafadhali chagua angalau mteja mmoja kutuma ujumbe wa pamoja'
          : 'Please select at least one customer for bulk messaging',
        'error'
      );
      return;
    }
    if (!bulkMessage || bulkMessage.trim().length === 0) {
      addToast(
        language === 'sw' ? 'Tafadhali andika ujumbe wa kampeni' : 'Please enter message content for bulk campaign',
        'error'
      );
      return;
    }
    const dailyLimit = db.smsSettings?.dailyLimit || 500;
    if (selectedCustomerIds.length > dailyLimit) {
      addToast(
        language === 'sw'
          ? `Idadi ya wapokeaji (${selectedCustomerIds.length}) inazidi kikomo cha kila siku cha ${dailyLimit}`
          : `Selected recipient count (${selectedCustomerIds.length}) exceeds daily limit of ${dailyLimit}`,
        'warning'
      );
      return;
    }
    setIsConfirmBulkOpen(true);
  };

  const handleExecuteSendBulk = async () => {
    setIsConfirmBulkOpen(false);
    setIsSendingBulk(true);
    setBulkResultsSummary(null);

    const customersToSend = availableCustomers.filter(c => selectedCustomerIds.includes(c.id));
    const activeBranch = isSuperAdmin && activeBranchId !== 'all'
      ? activeBranchId
      : (currentUser?.branchId || db.branches[0]?.id || 'br-default');

    let successCount = 0;
    let failedCount = 0;
    const totalCount = customersToSend.length;
    setBulkProgress({ current: 0, total: totalCount });

    for (let i = 0; i < totalCount; i++) {
      const cust = customersToSend[i];
      const norm = normalizePhoneNumber(cust.phone);
      if (!norm) {
        failedCount++;
        continue;
      }

      setBulkProgress({ current: i + 1, total: totalCount });

      try {
        const res = await dispatchSms({
          recipient: norm,
          message: bulkMessage.trim(),
          senderId: defaultSenderId,
          branchId: activeBranch,
          initiatedBy: {
            id: currentUser.id,
            name: currentUser.name
          }
        });

        saveSmsLog({
          recipientPhone: norm,
          recipientName: cust.name,
          message: bulkMessage.trim(),
          segmentsCount: bulkCalculation.segments,
          senderId: defaultSenderId,
          branchId: activeBranch,
          status: res.success ? 'Sent' : 'Failed',
          providerResponse: res.providerResponse,
          gatewayMessageId: res.messageId,
          errorMessage: res.error,
          initiatedByUserId: currentUser.id,
          initiatedByUserName: currentUser.name
        });

        if (res.success) {
          successCount++;
        } else {
          failedCount++;
        }
      } catch (e: any) {
        failedCount++;
      }
    }

    setIsSendingBulk(false);
    setBulkProgress(null);
    setBulkResultsSummary({
      total: totalCount,
      success: successCount,
      failed: failedCount
    });

    addToast(
      language === 'sw'
        ? `Kampeni imekamilika: SMS ${successCount} zimetumwa, ${failedCount} zimeshindwa.`
        : `Campaign complete: ${successCount} succeeded, ${failedCount} failed.`,
      successCount > 0 ? 'success' : 'error'
    );
  };

  // ---------------------------------------------------------------------------
  // SETTINGS TAB ACTIONS
  // ---------------------------------------------------------------------------
  const handleSaveSettings = () => {
    saveSmsSettings({
      defaultSenderId: settingsSenderId.trim() || 'MILEMARKET',
      dailyLimit: Number(settingsDailyLimit) || 500,
      monthlyLimit: Number(settingsMonthlyLimit) || 10000,
      allowBranchManagerSend: settingsAllowManagerSend,
      allowCashierSend: settingsAllowCashierSend
    });
  };

  const handleRunConnectionTest = async () => {
    setIsTestingConnection(true);
    setTestConnectionResult(null);
    try {
      const result = await testSmsGatewayConnection();
      setTestConnectionResult(result);
      if (result.connected) {
        addToast(
          language === 'sw' ? 'Muunganisho na Gateway ya SMS upo hai!' : 'SMS Gateway connection live!',
          'success'
        );
      } else {
        addToast(
          language === 'sw' ? `Muunganisho umeshindwa: ${result.reason}` : `Connection failed: ${result.reason}`,
          'error'
        );
      }
    } finally {
      setIsTestingConnection(false);
    }
  };

  const handleRunLiveTestSend = async () => {
    const norm = normalizePhoneNumber(testPhoneNumber);
    if (!norm) {
      addToast(
        language === 'sw' ? 'Weka nambari sahihi ya simu ya majaribio' : 'Enter a valid test phone number',
        'error'
      );
      return;
    }

    setIsTestingSend(true);
    try {
      const res = await dispatchSms({
        recipient: norm,
        message: 'milemarket Smart Business SMS Test: System connection verified successfully.',
        senderId: settingsSenderId || 'MILEMARKET'
      });

      if (res.success) {
        addToast(
          language === 'sw'
            ? `SMS ya majaribio imetumwa kikamilifu kwa ${norm}!`
            : `Live test SMS successfully dispatched to ${norm}!`,
          'success'
        );
      } else {
        addToast(
          language === 'sw'
            ? `Majaribio yameshindwa: ${res.error || 'Gateway rejected SMS'}`
            : `Test failed: ${res.error || 'Gateway rejected SMS'}`,
          'error'
        );
      }
    } finally {
      setIsTestingSend(false);
    }
  };

  const handleCopyDeploySnippet = () => {
    const cmd = 'supabase functions deploy send-sms\nsupabase secrets set SMS_PROVIDER_USER=your_user SMS_PROVIDER_PWD=your_password SMS_DEFAULT_SENDER_ID=MILEMARKET';
    navigator.clipboard?.writeText(cmd);
    setCopiedDeployCommand(true);
    addToast('Deploy command copied to clipboard!', 'info');
    setTimeout(() => setCopiedDeployCommand(false), 3000);
  };

  const handleExportCsvHistory = () => {
    if (availableSmsLogs.length === 0) {
      addToast('No SMS records to export.', 'info');
      return;
    }
    const headers = ['Timestamp', 'Recipient', 'Name', 'SenderID', 'Segments', 'Status', 'GatewayResponse', 'InitiatedBy', 'Branch'];
    const rows = availableSmsLogs.map(l => [
      l.createdAt,
      l.recipientPhone,
      `"${(l.recipientName || '').replace(/"/g, '""')}"`,
      l.senderId,
      l.segmentsCount,
      l.status,
      `"${(l.providerResponse || l.errorMessage || '').replace(/"/g, '""')}"`,
      `"${l.initiatedByUserName}"`,
      l.branchId || 'HQ'
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `milemarket_sms_audit_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">
      {/* ------------------------------------------------------------------- */}
      {/* HEADER BANNER */}
      {/* ------------------------------------------------------------------- */}
      <div className="bg-gradient-to-r from-[#022c22] via-[#064e3b] to-[#047857] rounded-3xl p-6 text-white shadow-md flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border border-emerald-800/40">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-200 text-xs font-bold border border-emerald-400/20 flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5" />
              <span>{language === 'sw' ? 'Mawasiliano ya Wateja' : 'Customer Communications & SMS'}</span>
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 flex items-center gap-1">
              <Server className="w-3 h-3" />
              <span>Endpoint: 180.179.218.150/sendurlcomma.aspx</span>
            </span>
          </div>

          <h2 className="text-xl sm:text-2xl font-black mt-2 tracking-tight">
            {language === 'sw' ? 'Usimamizi wa Ujumbe wa SMS' : 'SMS Management & Broadcast Hub'}
          </h2>
          <p className="text-xs text-emerald-100/80 mt-1 max-w-xl">
            {language === 'sw'
              ? 'Tuma SMS za kibinafsi au za pamoja (Bulk SMS), simamia arifa za madeni na risiti, na fuatilia historia halisi ya utumaji kwa ukaguzi wa kiusalama.'
              : 'Compose direct customer SMS, broadcast targeted bulk announcements, track delivery audit history, and monitor telecom gateway status.'}
          </p>
        </div>

        {/* Quick Tab Selectors */}
        <div className="flex items-center gap-1.5 bg-black/20 p-1.5 rounded-2xl border border-emerald-500/30 backdrop-blur-xs">
          <button
            onClick={() => setActiveTab('compose')}
            className={`px-3 py-1.5 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'compose' ? 'bg-white text-emerald-950 shadow-sm' : 'text-emerald-200 hover:text-white'
            }`}
          >
            <Send className="w-3.5 h-3.5" />
            <span>{language === 'sw' ? 'Tuma SMS' : 'Compose'}</span>
          </button>
          <button
            onClick={() => setActiveTab('bulk')}
            className={`px-3 py-1.5 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'bulk' ? 'bg-white text-emerald-950 shadow-sm' : 'text-emerald-200 hover:text-white'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>{language === 'sw' ? 'Bulk SMS' : 'Bulk SMS'}</span>
          </button>
          <button
            onClick={() => setActiveTab('history')}
            className={`px-3 py-1.5 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'history' ? 'bg-white text-emerald-950 shadow-sm' : 'text-emerald-200 hover:text-white'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>{language === 'sw' ? 'Historia' : 'History'}</span>
          </button>
          {isSuperAdmin && (
            <button
              onClick={() => setActiveTab('settings')}
              className={`px-3 py-1.5 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'settings' ? 'bg-white text-emerald-950 shadow-sm' : 'text-emerald-200 hover:text-white'
              }`}
            >
              <Settings className="w-3.5 h-3.5" />
              <span>{language === 'sw' ? 'Mipangilio' : 'Gateway'}</span>
            </button>
          )}
        </div>
      </div>

      {/* ------------------------------------------------------------------- */}
      {/* 4 KPI METRIC CARDS */}
      {/* ------------------------------------------------------------------- */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-400 uppercase">
            {language === 'sw' ? 'Jumla ya SMS Zilizotumwa' : 'Total SMS Sent'}
          </div>
          <div className="text-xl font-black text-slate-900 mt-1 font-mono">{totalSmsSent}</div>
          <div className="text-[11px] text-slate-500 mt-1">Verified persistent records</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-400 uppercase">
            {language === 'sw' ? 'Zilizofanikiwa Gateway' : 'Successful Submissions'}
          </div>
          <div className="text-xl font-black text-emerald-800 mt-1 font-mono">{successfulSmsCount}</div>
          <div className="text-[11px] text-emerald-700 mt-1 font-semibold">Accepted by provider</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-400 uppercase">
            {language === 'sw' ? 'Zilizoshindwa' : 'Failed Submissions'}
          </div>
          <div className="text-xl font-black text-rose-800 mt-1 font-mono">{failedSmsCount}</div>
          <div className="text-[11px] text-slate-500 mt-1">Invalid or gateway rejected</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-400 uppercase">
            {language === 'sw' ? 'Kitambulisho (Sender ID)' : 'Active Sender ID'}
          </div>
          <div className="text-xl font-black text-purple-900 mt-1 font-mono truncate">{defaultSenderId}</div>
          <div className="text-[11px] text-slate-500 mt-1 truncate">Gateway: sendurlcomma.aspx</div>
        </div>
      </div>

      {/* ------------------------------------------------------------------- */}
      {/* TAB 1: COMPOSE SINGLE SMS */}
      {/* ------------------------------------------------------------------- */}
      {activeTab === 'compose' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column: Form & Presets (7 cols) */}
          <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 p-6 shadow-2xs space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-black text-slate-900 text-base">
                  {language === 'sw' ? 'Andika SMS ya Mteja' : 'Compose Customer SMS'}
                </h3>
                <p className="text-xs text-slate-500">
                  {language === 'sw'
                    ? 'Chagua mteja kutoka kwenye orodha au weka nambari ya simu mwenyewe'
                    : 'Select customer from database or enter a destination phone number manually'}
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-xl bg-emerald-50 text-emerald-800 text-xs font-bold border border-emerald-200 font-mono">
                Sender: {defaultSenderId}
              </span>
            </div>

            {/* Recipient Selection Section */}
            <div className="space-y-3">
              <label className="text-xs font-bold text-slate-700 block">
                {language === 'sw' ? 'Mpokeaji (Chagua au Weka Simu)' : 'Recipient Selection'}
              </label>

              {/* Customer Picker */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <select
                    value={selectedCustomerId}
                    onChange={e => handleSelectCustomerForCompose(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white"
                  >
                    <option value="">-- {language === 'sw' ? 'Chagua Mteja Aliyesajiliwa' : 'Select Customer from Database'} --</option>
                    {availableCustomers.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.phone})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <input
                    type="tel"
                    value={composeRecipientPhone}
                    onChange={e => {
                      setComposeRecipientPhone(e.target.value);
                      if (selectedCustomerId) {
                        setSelectedCustomerId('');
                        setComposeRecipientName('');
                      }
                    }}
                    placeholder={language === 'sw' ? 'Weka simu (mfano: 0712345678)...' : 'Manual phone (e.g. 0712345678)...'}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
                  />
                </div>
              </div>

              {/* Normalized phone indicator */}
              {composeRecipientPhone && (
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="text-slate-500 font-medium">Standardized Format:</span>
                  <span className="font-mono font-bold text-emerald-800 px-2 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200">
                    {normalizePhoneNumber(composeRecipientPhone) || 'Invalid phone format (must be 10-15 digits)'}
                  </span>
                  {composeRecipientName && (
                    <span className="text-slate-600 font-semibold truncate">
                      ({composeRecipientName})
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Quick Templates */}
            <div className="space-y-1.5 pt-2">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                {language === 'sw' ? 'Violezo vya Haraka (Templates)' : 'Quick Message Presets'}
              </span>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => applyPresetTemplate('payment', 'compose')}
                  className="px-2.5 py-1 rounded-lg text-xs bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 text-slate-700 font-semibold transition-colors cursor-pointer border border-slate-200"
                >
                  {language === 'sw' ? 'Kumbukumbu ya Malipo' : 'Payment Reminder'}
                </button>
                <button
                  type="button"
                  onClick={() => applyPresetTemplate('pickup', 'compose')}
                  className="px-2.5 py-1 rounded-lg text-xs bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 text-slate-700 font-semibold transition-colors cursor-pointer border border-slate-200"
                >
                  {language === 'sw' ? 'Mzigo Upo Tayari' : 'Order Ready'}
                </button>
                <button
                  type="button"
                  onClick={() => applyPresetTemplate('promo', 'compose')}
                  className="px-2.5 py-1 rounded-lg text-xs bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 text-slate-700 font-semibold transition-colors cursor-pointer border border-slate-200"
                >
                  {language === 'sw' ? 'Punguzo la Bei' : 'Promo / Sale'}
                </button>
                <button
                  type="button"
                  onClick={() => applyPresetTemplate('thanks', 'compose')}
                  className="px-2.5 py-1 rounded-lg text-xs bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 text-slate-700 font-semibold transition-colors cursor-pointer border border-slate-200"
                >
                  {language === 'sw' ? 'Shukrani' : 'Thank You'}
                </button>
              </div>
            </div>

            {/* Message Textarea */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700">
                  {language === 'sw' ? 'Ujumbe wa SMS' : 'SMS Message Body'}
                </label>
                <span className="text-[11px] font-mono text-slate-500">
                  {composeCalculation.charCount} {language === 'sw' ? 'herufi' : 'characters'} |{' '}
                  <strong className="text-emerald-800 font-bold">
                    {composeCalculation.segments} {composeCalculation.segments === 1 ? 'segment' : 'segments'}
                  </strong>{' '}
                  ({composeCalculation.isUnicode ? 'UCS-2 Unicode' : 'GSM 7-bit'})
                </span>
              </div>

              <textarea
                rows={5}
                value={composeMessage}
                onChange={e => setComposeMessage(e.target.value)}
                placeholder={
                  language === 'sw'
                    ? 'Andika ujumbe wako hapa...'
                    : 'Type your message text here...'
                }
                className="w-full p-3.5 rounded-2xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500 leading-relaxed font-sans"
              />

              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>
                  {composeCalculation.charsRemainingInSegment} characters remaining in current segment
                </span>
                {composeCalculation.segments > 1 && (
                  <span className="text-amber-700 font-semibold flex items-center gap-1">
                    <Info className="w-3 h-3" />
                    Multi-part SMS will consume {composeCalculation.segments} credits per recipient
                  </span>
                )}
              </div>
            </div>

            {/* Action Buttons */}
            <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setComposeMessage('');
                  setComposeRecipientPhone('');
                  setComposeRecipientName('');
                  setSelectedCustomerId('');
                }}
                className="px-4 py-2.5 rounded-xl text-slate-600 hover:bg-slate-100 text-xs font-bold transition-colors cursor-pointer"
              >
                {language === 'sw' ? 'Futa Yote' : 'Clear Form'}
              </button>

              <button
                type="button"
                disabled={isSendingSingle || !composeRecipientPhone || !composeMessage.trim()}
                onClick={handleOpenConfirmSingle}
                className="px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 active:scale-95 text-white font-bold text-xs shadow-md transition-all flex items-center gap-2 cursor-pointer disabled:opacity-40"
              >
                <Send className="w-4 h-4" />
                <span>{isSendingSingle ? 'Sending...' : language === 'sw' ? 'Tuma SMS Sasa' : 'Send SMS Now'}</span>
              </button>
            </div>

            {/* Feedback Banner if recently sent */}
            {singleSendFeedback && (
              <div
                className={`p-3.5 rounded-2xl border text-xs flex items-start gap-2.5 ${
                  singleSendFeedback.success
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    : 'bg-rose-50 border-rose-200 text-rose-950'
                }`}
              >
                {singleSendFeedback.success ? (
                  <CheckCircle className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
                )}
                <div className="space-y-1">
                  <div className="font-bold">
                    {singleSendFeedback.success ? 'Gateway Dispatch Accepted' : 'Submission Rejected'}
                  </div>
                  <div className="text-[11px] font-mono break-all opacity-90">
                    {singleSendFeedback.providerResponse || singleSendFeedback.error}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right Column: Live Smartphone Preview (5 cols) */}
          <div className="lg:col-span-5 flex flex-col items-center justify-start">
            <div className="w-full max-w-xs bg-slate-900 rounded-[40px] p-4 shadow-xl border-4 border-slate-800 text-slate-800 relative">
              {/* Speaker / Camera Notch */}
              <div className="w-24 h-4 bg-slate-800 rounded-full mx-auto mb-3 flex items-center justify-center">
                <div className="w-2 h-2 rounded-full bg-slate-950" />
              </div>

              {/* Screen Area */}
              <div className="bg-[#ECE5DD] rounded-[28px] overflow-hidden min-h-[420px] flex flex-col justify-between p-3 border border-slate-700/40">
                {/* Header */}
                <div className="bg-slate-800 text-white p-2.5 rounded-2xl flex items-center gap-2 shadow-xs">
                  <div className="w-7 h-7 rounded-full bg-emerald-600 flex items-center justify-center text-white font-bold text-xs">
                    {defaultSenderId.slice(0, 1)}
                  </div>
                  <div className="overflow-hidden">
                    <div className="text-xs font-black truncate">{defaultSenderId}</div>
                    <div className="text-[9px] text-emerald-300 font-mono">
                      To: {composeRecipientPhone || '07XXXXXXXX'}
                    </div>
                  </div>
                </div>

                {/* Message Bubble Container */}
                <div className="py-4 space-y-2 flex-1 flex flex-col justify-end">
                  <div className="bg-white p-3 rounded-2xl rounded-tl-none shadow-xs border border-slate-200 text-xs text-slate-800 space-y-1 max-w-[90%]">
                    <p className="whitespace-pre-wrap leading-relaxed font-sans break-words">
                      {composeMessage || (language === 'sw' ? 'Hakikisho la ujumbe wako litaonekana hapa...' : 'Your live message preview will appear here as you type...')}
                    </p>
                    <div className="text-[9px] text-right text-slate-400 font-mono flex items-center justify-end gap-1">
                      <span>{new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                      <Check className="w-3 h-3 text-emerald-600" />
                    </div>
                  </div>
                </div>

                {/* Bottom Bar indicator */}
                <div className="bg-white/80 backdrop-blur-xs p-2 rounded-xl text-[10px] text-slate-500 text-center font-mono">
                  {composeCalculation.charCount} chars • {composeCalculation.segments} segment(s)
                </div>
              </div>

              {/* Bottom Home Indicator */}
              <div className="w-28 h-1 bg-slate-700 rounded-full mx-auto mt-3" />
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------- */}
      {/* TAB 2: BULK SMS CAMPAIGN */}
      {/* ------------------------------------------------------------------- */}
      {activeTab === 'bulk' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Customer Selection Table (7 cols) */}
            <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 p-6 shadow-2xs space-y-4">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="font-black text-slate-900 text-base">
                    {language === 'sw' ? 'Chagua Wateja wa Kampeni' : 'Select Target Customers'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {selectedCustomerIds.length} of {filteredBulkCustomers.length} {language === 'sw' ? 'wateja wamechaguliwa' : 'customers selected'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleToggleSelectAllBulk}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs transition-colors cursor-pointer"
                >
                  {selectedCustomerIds.length === filteredBulkCustomers.length && filteredBulkCustomers.length > 0
                    ? (language === 'sw' ? 'Ondoa Wote' : 'Deselect All')
                    : (language === 'sw' ? 'Chagua Wote' : 'Select All')}
                </button>
              </div>

              {/* Search Bar */}
              <div className="relative">
                <Search className="absolute left-3.5 top-2.5 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  value={bulkSearchTerm}
                  onChange={e => setBulkSearchTerm(e.target.value)}
                  placeholder={language === 'sw' ? 'Tafuta mteja kwa jina, simu au mji...' : 'Search customer by name, phone or city...'}
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              {/* Table of Customers */}
              <div className="border border-slate-100 rounded-2xl overflow-hidden max-h-[360px] overflow-y-auto divide-y divide-slate-100">
                {filteredBulkCustomers.length === 0 ? (
                  <div className="p-8 text-center text-slate-400 text-xs">
                    {language === 'sw' ? 'Hakuna wateja waliopatikana wenye nambari za simu.' : 'No active customers with valid phone numbers found.'}
                  </div>
                ) : (
                  filteredBulkCustomers.map(customer => {
                    const isSelected = selectedCustomerIds.includes(customer.id);
                    return (
                      <div
                        key={customer.id}
                        onClick={() => handleToggleCustomerSelect(customer.id)}
                        className={`p-3 flex items-center justify-between gap-3 text-xs cursor-pointer transition-colors ${
                          isSelected ? 'bg-emerald-50/60' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => {}} // handled by parent div click
                            className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 pointer-events-none"
                          />
                          <div>
                            <div className="font-bold text-slate-900">{customer.name}</div>
                            <div className="text-[11px] font-mono text-slate-500">{customer.phone}</div>
                          </div>
                        </div>

                        {customer.city && (
                          <span className="text-[10px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-medium">
                            {customer.city}
                          </span>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right: Message & Campaign Action (5 cols) */}
            <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 p-6 shadow-2xs space-y-4">
              <div className="border-b border-slate-100 pb-3">
                <h3 className="font-black text-slate-900 text-base">
                  {language === 'sw' ? 'Ujumbe wa Pamoja (Broadcast)' : 'Broadcast Announcement'}
                </h3>
                <p className="text-xs text-slate-500">
                  {language === 'sw'
                    ? 'Ujumbe utatumwa kwa wateja wote waliochaguliwa'
                    : 'The message will be dispatched to all selected customers'}
                </p>
              </div>

              {/* Quick Presets */}
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => applyPresetTemplate('promo', 'bulk')}
                  className="px-2.5 py-1 rounded-lg text-xs bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 font-semibold cursor-pointer border border-slate-200"
                >
                  Promo Announcement
                </button>
                <button
                  type="button"
                  onClick={() => applyPresetTemplate('thanks', 'bulk')}
                  className="px-2.5 py-1 rounded-lg text-xs bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 font-semibold cursor-pointer border border-slate-200"
                >
                  Holiday Greeting
                </button>
              </div>

              {/* Textarea */}
              <div className="space-y-1.5">
                <textarea
                  rows={6}
                  value={bulkMessage}
                  onChange={e => setBulkMessage(e.target.value)}
                  placeholder={
                    language === 'sw'
                      ? 'Andika ujumbe wa tangazo kwa wateja hapa...'
                      : 'Type your broadcast announcement message here...'
                  }
                  className="w-full p-3 rounded-2xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500 leading-relaxed font-sans"
                />

                <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono">
                  <span>{bulkCalculation.charCount} characters</span>
                  <span>{bulkCalculation.segments} segment(s)</span>
                </div>
              </div>

              {/* Campaign Pre-flight calculation */}
              <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 text-xs space-y-2">
                <div className="flex items-center justify-between text-slate-700">
                  <span>{language === 'sw' ? 'Wapokeaji Waliochaguliwa:' : 'Target Recipients:'}</span>
                  <strong className="font-mono text-emerald-800">{selectedCustomerIds.length}</strong>
                </div>
                <div className="flex items-center justify-between text-slate-700">
                  <span>{language === 'sw' ? 'Jumla ya Gharama za SMS:' : 'Total SMS Units Required:'}</span>
                  <strong className="font-mono text-purple-900">
                    {selectedCustomerIds.length * (bulkCalculation.segments || 1)} units
                  </strong>
                </div>
                <div className="flex items-center justify-between text-slate-700">
                  <span>Sender ID:</span>
                  <strong className="font-mono">{defaultSenderId}</strong>
                </div>
              </div>

              {/* Progress Bar during active bulk sending */}
              {bulkProgress && (
                <div className="space-y-2 p-3 bg-emerald-50 rounded-2xl border border-emerald-200">
                  <div className="flex items-center justify-between text-xs font-bold text-emerald-950">
                    <span>Sending Campaign...</span>
                    <span>{bulkProgress.current} / {bulkProgress.total}</span>
                  </div>
                  <div className="w-full bg-emerald-200 rounded-full h-2.5 overflow-hidden">
                    <div
                      className="bg-emerald-600 h-2.5 transition-all duration-300"
                      style={{ width: `${(bulkProgress.current / bulkProgress.total) * 100}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Results summary after bulk execution */}
              {bulkResultsSummary && (
                <div className="p-3 bg-slate-100 rounded-2xl text-xs space-y-1">
                  <div className="font-bold text-slate-800">Campaign Execution Report:</div>
                  <div className="text-emerald-700">✓ Succeeded: {bulkResultsSummary.success}</div>
                  <div className="text-rose-700">✗ Failed: {bulkResultsSummary.failed}</div>
                </div>
              )}

              {/* Action */}
              <button
                type="button"
                disabled={isSendingBulk || selectedCustomerIds.length === 0 || !bulkMessage.trim()}
                onClick={handleOpenConfirmBulk}
                className="w-full py-3 rounded-2xl bg-emerald-700 hover:bg-emerald-800 active:scale-95 text-white font-black text-xs shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40"
              >
                <Zap className="w-4 h-4 text-emerald-300" />
                <span>
                  {isSendingBulk
                    ? 'Broadcasting Campaign...'
                    : language === 'sw'
                    ? `Anzisha Kampeni (${selectedCustomerIds.length} Wateja)`
                    : `Start Bulk Campaign (${selectedCustomerIds.length} Recipients)`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------- */}
      {/* TAB 3: SMS HISTORY & AUDIT TRAIL */}
      {/* ------------------------------------------------------------------- */}
      {activeTab === 'history' && (
        <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-2xs space-y-4 p-5">
          {/* Header & Filter Bar */}
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h3 className="font-black text-slate-900 text-base">
                {language === 'sw' ? 'Kumbukumbu na Ukaguzi wa SMS' : 'SMS Delivery Audit Trail'}
              </h3>
              <p className="text-xs text-slate-500">
                {language === 'sw'
                  ? 'Rekodi halisi za ujumbe uliotumwa kutoka kwenye mfumo bila kumbukumbu feki'
                  : 'Real verified message history from database (zero mock records)'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Search */}
              <div className="relative">
                <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400" />
                <input
                  type="text"
                  value={historySearchTerm}
                  onChange={e => setHistorySearchTerm(e.target.value)}
                  placeholder={language === 'sw' ? 'Tafuta nambari, ujumbe...' : 'Search phone, message...'}
                  className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              {/* Status Filter */}
              <select
                value={historyStatusFilter}
                onChange={e => setHistoryStatusFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs bg-white focus:outline-none"
              >
                <option value="all">All Statuses</option>
                <option value="Sent">Sent / Delivered</option>
                <option value="Failed">Failed</option>
              </select>

              {/* Export CSV */}
              <button
                type="button"
                onClick={handleExportCsvHistory}
                className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                title="Export audit logs to CSV"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          {/* Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px] tracking-wider border-y border-slate-200">
                <tr>
                  <th className="py-3 px-3">Timestamp</th>
                  <th className="py-3 px-3">Recipient</th>
                  <th className="py-3 px-3">Message Preview</th>
                  <th className="py-3 px-2 text-center">Units</th>
                  <th className="py-3 px-3">User & Branch</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3">Gateway Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredHistoryLogs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-400">
                      <MessageSquare className="w-10 h-10 mx-auto mb-2 opacity-30 text-emerald-600" />
                      <div className="font-bold text-slate-700">
                        {language === 'sw' ? 'Hakuna ujumbe wa SMS uliorekodiwa.' : 'No SMS messages recorded yet.'}
                      </div>
                      <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                        {language === 'sw'
                          ? 'Ujumbe wowote utakaoutuma kupitia Kaunta ya POS au ukurasa huu utatokea hapa mara moja.'
                          : 'Any messages dispatched will be persistently logged in this real database audit trail.'}
                      </p>
                    </td>
                  </tr>
                ) : (
                  filteredHistoryLogs.map(log => {
                    const isSuccess = log.status === 'Sent' || log.status === 'Delivered';
                    return (
                      <tr key={log.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                          {new Date(log.createdAt).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}
                          <br />
                          {new Date(log.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                        </td>

                        <td className="py-3 px-3">
                          <div className="font-mono font-bold text-slate-900">{log.recipientPhone}</div>
                          {log.recipientName && (
                            <div className="text-[11px] text-slate-500 truncate max-w-[140px]">
                              {log.recipientName}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-3 max-w-xs">
                          <p className="line-clamp-2 text-slate-700 font-sans" title={log.message}>
                            {log.message}
                          </p>
                        </td>

                        <td className="py-3 px-2 text-center font-mono font-bold text-slate-600">
                          {log.segmentsCount || 1}
                        </td>

                        <td className="py-3 px-3">
                          <div className="font-bold text-slate-800">{log.initiatedByUserName}</div>
                          <div className="text-[11px] text-slate-400">
                            {db.branches.find(b => b.id === log.branchId)?.name || log.branchId || 'HQ'}
                          </div>
                        </td>

                        <td className="py-3 px-3">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                              isSuccess
                                ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                : 'bg-rose-100 text-rose-800 border-rose-300'
                            }`}
                          >
                            {isSuccess ? <CheckCircle className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                            <span>{log.status}</span>
                          </span>
                        </td>

                        <td className="py-3 px-3 font-mono text-[10px] text-slate-500 max-w-xs truncate" title={log.providerResponse || log.errorMessage || ''}>
                          {log.providerResponse || log.errorMessage || 'Accepted'}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------- */}
      {/* TAB 4: GATEWAY CONFIGURATION & SETTINGS (Super Admin Only) */}
      {/* ------------------------------------------------------------------- */}
      {activeTab === 'settings' && isSuperAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column: Provider Settings & RBAC (7 cols) */}
          <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 p-6 shadow-2xs space-y-6">
            <div className="border-b border-slate-100 pb-3">
              <h3 className="font-black text-slate-900 text-base">
                {language === 'sw' ? 'Mipangilio ya Gateway & Idhini' : 'SMS Gateway Parameters & Permissions'}
              </h3>
              <p className="text-xs text-slate-500">
                {language === 'sw'
                  ? 'Weka kitambulisho cha mtumaji (Sender ID), mipaka ya utumaji na ruhusa za wafanyakazi'
                  : 'Configure default Sender ID, rate limits, and staff sending privileges'}
              </p>
            </div>

            {/* Provider Endpoint Notice */}
            <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-200 space-y-2">
              <div className="flex items-center gap-2 text-emerald-950 font-bold text-xs">
                <Server className="w-4 h-4 text-emerald-700" />
                <span>Configured Telecom Gateway Endpoint</span>
              </div>
              <div className="font-mono text-xs text-emerald-900 bg-white/70 p-2.5 rounded-xl border border-emerald-200 break-all select-all">
                http://180.179.218.150/sendurlcomma.aspx
              </div>
              <p className="text-[11px] text-emerald-800">
                Outbound requests route securely through the Supabase Edge Function or dedicated proxy. The SMS API password is encrypted on the backend and never exposed in the browser interface.
              </p>
            </div>

            {/* Sender ID & Rate Limits Form */}
            <div className="space-y-4">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Default Sender ID (Alphanumeric, max 11 chars)
                </label>
                <input
                  type="text"
                  maxLength={11}
                  value={settingsSenderId}
                  onChange={e => setSettingsSenderId(e.target.value.toUpperCase())}
                  placeholder="e.g. MILEMARKET"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500 uppercase"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Daily Sending Limit
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={settingsDailyLimit}
                    onChange={e => setSettingsDailyLimit(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Monthly Campaign Limit
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={settingsMonthlyLimit}
                    onChange={e => setSettingsMonthlyLimit(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              {/* RBAC Delegation Toggles */}
              <div className="pt-2 border-t border-slate-100 space-y-3">
                <span className="text-xs font-bold text-slate-700 block">
                  Role-Based Sending Permissions
                </span>

                <label className="flex items-center gap-3 p-3 bg-slate-50 rounded-2xl border border-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settingsAllowManagerSend}
                    onChange={e => setSettingsAllowManagerSend(e.target.checked)}
                    className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                  />
                  <div>
                    <div className="text-xs font-bold text-slate-900">Allow Branch Managers to Send SMS</div>
                    <div className="text-[11px] text-slate-500">
                      Permits branch supervisors to dispatch customer receipts and announcements for their branch
                    </div>
                  </div>
                </label>

                <label className="flex items-center gap-3 p-3 bg-slate-50 rounded-2xl border border-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settingsAllowCashierSend}
                    onChange={e => setSettingsAllowCashierSend(e.target.checked)}
                    className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                  />
                  <div>
                    <div className="text-xs font-bold text-slate-900">Allow Cashiers / Sales Staff to Send SMS</div>
                    <div className="text-[11px] text-slate-500">
                      Allows POS operators to send digital customer receipts directly after checkout
                    </div>
                  </div>
                </label>
              </div>

              <div className="pt-3 text-right">
                <button
                  type="button"
                  onClick={handleSaveSettings}
                  className="px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs shadow-md transition-all cursor-pointer"
                >
                  Save Configuration
                </button>
              </div>
            </div>
          </div>

          {/* Right Column: Connection Diagnostics & Live Test (5 cols) */}
          <div className="lg:col-span-5 space-y-6">
            {/* Live Connection Diagnostics */}
            <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-2xs space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="font-black text-slate-900 text-base">
                  Gateway Diagnostics
                </h3>
                <button
                  type="button"
                  disabled={isTestingConnection}
                  onClick={handleRunConnectionTest}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isTestingConnection ? 'animate-spin' : ''}`} />
                  <span>Test Connection</span>
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                  <span className="text-slate-600">Provider Status:</span>
                  <span className="font-bold text-slate-800">
                    {testConnectionResult
                      ? testConnectionResult.status
                      : (ipStatusInfo?.smsGatewayConfigStatus?.connectionStatus || 'Ready for check')}
                  </span>
                </div>

                <div className="flex items-center justify-between p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                  <span className="text-slate-600">Observed Public IPv4:</span>
                  <span className="font-mono font-bold text-emerald-800">
                    {ipStatusInfo?.outboundPublicIpv4 || 'Checking...'}
                  </span>
                </div>

                {testConnectionResult?.reason && (
                  <div className="p-3 bg-slate-100 rounded-xl text-[11px] font-mono text-slate-700 break-words">
                    {testConnectionResult.reason}
                  </div>
                )}
              </div>

              {/* Single Test SMS Widget */}
              <div className="pt-3 border-t border-slate-100 space-y-3">
                <div className="text-xs font-bold text-slate-900">Send Live Test Message</div>
                <div className="flex items-center gap-2">
                  <input
                    type="tel"
                    value={testPhoneNumber}
                    onChange={e => setTestPhoneNumber(e.target.value)}
                    placeholder="Enter phone (0712...)"
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-300 font-mono text-xs focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={isTestingSend || !testPhoneNumber}
                    onClick={handleRunLiveTestSend}
                    className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold cursor-pointer disabled:opacity-40"
                  >
                    {isTestingSend ? 'Sending...' : 'Test Send'}
                  </button>
                </div>
              </div>
            </div>

            {/* Supabase Edge Function Deployment Card */}
            <div className="bg-slate-900 text-white rounded-3xl p-6 shadow-md space-y-3 border border-slate-800">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-400">
                  <Zap className="w-4 h-4" />
                  <span>Supabase Edge Function: send-sms</span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyDeploySnippet}
                  className="text-slate-400 hover:text-white text-xs flex items-center gap-1 cursor-pointer"
                >
                  {copiedDeployCommand ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedDeployCommand ? 'Copied' : 'Copy Command'}</span>
                </button>
              </div>

              <p className="text-[11px] text-slate-300 leading-relaxed">
                The edge function is saved at <code className="text-emerald-300">supabase/functions/send-sms/index.ts</code>. Deploy it to your active Supabase project with your gateway credentials:
              </p>

              <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 font-mono text-[10px] text-emerald-300 overflow-x-auto select-all leading-relaxed">
                supabase functions deploy send-sms<br />
                supabase secrets set SMS_PROVIDER_USER=user SMS_PROVIDER_PWD=pass
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------- */}
      {/* CONFIRMATION MODAL: SINGLE SMS */}
      {/* ------------------------------------------------------------------- */}
      {isConfirmSingleOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fade-in"
          onClick={e => {
            if (e.target === e.currentTarget && !isSendingSingle) setIsConfirmSingleOpen(false);
          }}
        >
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200 flex flex-col">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Send className="w-5 h-5 text-emerald-400" />
                <h3 className="font-black text-sm sm:text-base">Confirm SMS Dispatch</h3>
              </div>
              <button
                onClick={() => setIsConfirmSingleOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 space-y-1.5 font-mono">
                <div className="flex justify-between">
                  <span className="text-slate-500">Destination:</span>
                  <span className="font-bold text-slate-900">{normalizePhoneNumber(composeRecipientPhone)}</span>
                </div>
                {composeRecipientName && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Customer:</span>
                    <span className="font-bold text-slate-900">{composeRecipientName}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-500">Sender ID:</span>
                  <span className="font-bold text-purple-900">{defaultSenderId}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Segments:</span>
                  <span className="font-bold text-emerald-800">{composeCalculation.segments} unit(s)</span>
                </div>
              </div>

              <div className="space-y-1">
                <span className="text-slate-500 font-bold">Message Preview:</span>
                <p className="p-3 bg-slate-100 rounded-xl text-slate-800 font-sans whitespace-pre-wrap leading-relaxed max-h-36 overflow-y-auto">
                  {composeMessage}
                </p>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsConfirmSingleOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isSendingSingle}
                  onClick={handleExecuteSendSingle}
                  className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold cursor-pointer shadow-md"
                >
                  Confirm & Send
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------- */}
      {/* CONFIRMATION MODAL: BULK SMS */}
      {/* ------------------------------------------------------------------- */}
      {isConfirmBulkOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fade-in"
          onClick={e => {
            if (e.target === e.currentTarget && !isSendingBulk) setIsConfirmBulkOpen(false);
          }}
        >
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200 flex flex-col">
            <div className="px-6 py-4 bg-purple-950 text-white flex items-center justify-between border-b border-purple-900">
              <div className="flex items-center gap-2">
                <Users className="w-5 h-5 text-purple-400" />
                <h3 className="font-black text-sm sm:text-base">Start Bulk SMS Campaign</h3>
              </div>
              <button
                onClick={() => setIsConfirmBulkOpen(false)}
                className="text-purple-300 hover:text-white cursor-pointer"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <div className="p-3 bg-purple-50 rounded-2xl border border-purple-200 space-y-2 text-purple-950">
                <div className="flex justify-between font-bold">
                  <span>Total Recipients:</span>
                  <span className="font-mono text-base">{selectedCustomerIds.length}</span>
                </div>
                <div className="flex justify-between">
                  <span>Segments per message:</span>
                  <span className="font-mono font-bold">{bulkCalculation.segments}</span>
                </div>
                <div className="flex justify-between">
                  <span>Total estimated SMS units:</span>
                  <span className="font-mono font-bold text-purple-900">
                    {selectedCustomerIds.length * (bulkCalculation.segments || 1)}
                  </span>
                </div>
              </div>

              <div className="space-y-1">
                <span className="text-slate-500 font-bold">Campaign Message:</span>
                <p className="p-3 bg-slate-100 rounded-xl text-slate-800 font-sans whitespace-pre-wrap leading-relaxed max-h-36 overflow-y-auto">
                  {bulkMessage}
                </p>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsConfirmBulkOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isSendingBulk}
                  onClick={handleExecuteSendBulk}
                  className="px-5 py-2 bg-purple-800 hover:bg-purple-900 text-white rounded-xl font-bold cursor-pointer shadow-md"
                >
                  Launch Campaign
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
