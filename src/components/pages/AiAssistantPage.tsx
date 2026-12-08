import React, { useState, useRef, useEffect } from 'react';
import { useErp } from '../../context/ErpContext';
import {
  Sparkles,
  Send,
  TrendingUp,
  AlertTriangle,
  Lightbulb,
  User,
  Cpu,
  Loader2,
  Building2,
  ShieldCheck,
  Bot,
  Copy,
  Check,
  Trash2,
  Receipt,
  ShoppingCart,
  Boxes,
  MessageSquare
} from 'lucide-react';

interface ChatMessage {
  role: 'user' | 'model';
  parts: { text: string }[];
  time?: string;
}

const MODEL_OPTIONS = [
  {
    id: 'gemini-3.8-flash',
    name: 'Gemini 3.8 Flash',
    badge: 'General • Recommended',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    desc: 'Recommended default for general tasks, day-to-day POS guidance & stock insights.'
  },
  {
    id: 'gemini-3.1-flash-lite',
    name: 'Gemini 3.1 Flash Lite',
    badge: 'Fast',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-300',
    desc: 'Lightning-fast responses for quick checkout queries, shortcuts, and barcode checks.'
  },
  {
    id: 'gemini-4-argon',
    name: 'Gemini 4 Argon',
    badge: 'Complex Reasoning',
    badgeClass: 'bg-purple-100 text-purple-800 border-purple-300',
    desc: 'Advanced reasoning, deep multi-branch financial modeling, and strategic forecasts.'
  },
];

const ROLE_PRESETS = [
  {
    id: 'pos_cashier',
    name: 'POS & Cashier Assistant',
    desc: 'Fast checkout, thermal printing (58mm/80mm), manager approvals & payments',
    instruction: 'You are the milemarket Smart Business POS & Cashier Assistant. Focus on fast checkout shortcuts, thermal receipt printer configurations (58mm/80mm), discount rules, return handling, and payment processing (M-Pesa, Cash, Bank Cards).'
  },
  {
    id: 'inventory_supply',
    name: 'Stock & Inventory Strategist',
    desc: 'Reorder alerts, safety stocks, multi-branch transfers & product barcoding',
    instruction: 'You are the milemarket Smart Business Inventory & Supply Chain Specialist. Help with reorder point calculations, safety stock management, barcode generation, multi-branch stock transfers, and supplier catalog audits.'
  },
  {
    id: 'finance_tra',
    name: 'Finance & TRA EFD Advisor',
    desc: '18% VAT calculations, electronic fiscal receipts (TIN/VRN/EFD) & profit margins',
    instruction: 'You are the milemarket Smart Business Financial & TRA Fiscalization Advisor. Explain Tanzanian VAT 18% inclusive calculations, electronic fiscal receipts (TIN/VRN/EFD serial numbers), profit margins, and daily cash drawer reconciliation.'
  },
  {
    id: 'swahili_coach',
    name: 'Mshauri wa Kiswahili (Swahili)',
    desc: 'Ushauri kamili wa biashara ya Tanzania, usimamizi wa mauzo na wateja kwa Kiswahili',
    instruction: 'Wewe ni Mshauri Mtaalamu wa Biashara na Huduma ya POS kwa lugha ya Kiswahili fasaha. Saidia wauzaji, wenye maduka, na mameneja nchini Tanzania kuhusu uendeshaji bora wa mauzo, stoo, na faida.'
  }
];

export const AiAssistantPage: React.FC = () => {
  const { db, language, formatCurrency, activeBranchId, getAiChatContext, getAiBranchInsightsSummary } = useErp();
  const aiContext = getAiChatContext();

  const totalSales = aiContext.branchStats.totalSales;
  const lowStockCount = aiContext.branchStats.lowStockCount;
  const branchName = aiContext.activeBranch ? aiContext.activeBranch.name : (language === 'sw' ? 'Matawi Yote (HQ)' : 'All Branches (HQ)');

  const [selectedModel, setSelectedModel] = useState('gemini-3.8-flash');
  const [selectedRole, setSelectedRole] = useState(ROLE_PRESETS[0].instruction);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'model',
      parts: [
        {
          text: language === 'sw'
            ? `Habari ${aiContext.currentUser?.name || 'Mtumiaji'}! Karibu kwenye Gemini AI Copilot ya milemarket Smart Business.\n\n• Tawi la sasa: **${branchName}**\n• Mauzo yaliyokamilika: **${formatCurrency(totalSales)}**\n• Bidhaa za stoo ya chini: **${lowStockCount}**\n\nNinawezaje kukusaidia leo kuhusu uendeshaji wa mauzo, risiti za 58mm/80mm, au stoo yako?`
            : `Hello ${aiContext.currentUser?.name || 'User'}! Welcome to your Gemini AI Copilot for milemarket Smart Business.\n\n• Active Branch: **${branchName}**\n• Recorded Sales: **${formatCurrency(totalSales)}**\n• Low Stock Alerts: **${lowStockCount}**\n\nHow can I support your retail checkout, thermal receipt printing, stock replenishment, or financial audit today?`
        }
      ],
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    }
  ]);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    if (typeof messagesEndRef.current?.scrollIntoView === 'function') {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading]);

  const handleSend = async (textToSend?: string) => {
    const query = textToSend || input;
    if (!query.trim() || loading) return;

    const userMessage: ChatMessage = {
      role: 'user',
      parts: [{ text: query }],
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    const updatedMessages = [...messages, userMessage];
    setMessages(updatedMessages);
    setInput('');
    setLoading(true);

    try {
      const payloadMessages = updatedMessages.map(m => ({
        role: m.role,
        parts: m.parts
      }));

      const activeBranchInfo = aiContext.activeBranch
        ? `Active Branch: ${aiContext.activeBranch.name} (Code: ${aiContext.activeBranch.code}, City: ${aiContext.activeBranch.city}, Manager: ${aiContext.activeBranch.managerName || 'N/A'})`
        : 'Active Branch Context: All Branches (Multi-branch Overview)';

      const userInfo = aiContext.currentUser
        ? `Logged-in User Session: ${aiContext.currentUser.name} (${aiContext.currentUser.role}, Email: ${aiContext.currentUser.email})`
        : 'Logged-in User Session: None';

      const branchPerformanceInfo = `Branch Performance Stats: Total Sales = ${formatCurrency(aiContext.branchStats.totalSales)}, Completed Orders = ${aiContext.branchStats.totalOrders}, Total Products Catalog = ${aiContext.branchStats.totalProducts}, Low Stock Items = ${aiContext.branchStats.lowStockCount}, Out of Stock Items = ${aiContext.branchStats.outOfStockCount}`;
      const insightsSummary = getAiBranchInsightsSummary();

      const businessContext = `${userInfo}\n${activeBranchInfo}\n${branchPerformanceInfo}\n${insightsSummary}\nBusiness Name: ${aiContext.businessSettings.businessName} (${aiContext.businessSettings.currency})`;

      const res = await fetch('/api/gemini/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: payloadMessages,
          model: selectedModel,
          systemInstruction: selectedRole,
          businessContext,
          activeBranchId,
          currentUser: aiContext.currentUser
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to get Gemini AI response');
      }

      const aiMessage: ChatMessage = {
        role: 'model',
        parts: [{ text: data.text }],
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };

      setMessages(prev => [...prev, aiMessage]);
    } catch (err: any) {
      const errorMsg: ChatMessage = {
        role: 'model',
        parts: [{ text: `Gemini AI Assistant Error: ${err?.message || 'Unknown network error'}. Please try again.` }],
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };
      setMessages(prev => [...prev, errorMsg]);
    } finally {
      setLoading(false);
    }
  };

  const handleClearChat = () => {
    setMessages([
      {
        role: 'model',
        parts: [
          {
            text: language === 'sw'
              ? `Mazungumzo yamefutwa. Ninawezaje kukusaidia sasa hivi kwenye mauzo, stoo au ripoti?`
              : `Chat history cleared. How can I assist you with POS sales, stock, or reports now?`
          }
        ],
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      }
    ]);
  };

  const handleCopy = (text: string, idx: number) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(idx);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  return (
    <div className="max-w-5xl mx-auto w-full flex flex-col flex-1 space-y-4 pb-12 px-3 sm:px-0 min-h-[calc(100vh-80px)]">
      {/* Top Banner & Model Selector */}
      <div className="bg-white rounded-3xl border-2 border-slate-200/90 p-4 sm:p-6 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#005B3A] to-[#0A7349] text-white flex items-center justify-center shadow-md">
            <Sparkles className="w-6 h-6 text-amber-300 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-black text-slate-900">
                {language === 'sw' ? 'Gemini AI Mshauri wa Biashara' : 'Gemini AI Business & POS Copilot'}
              </h1>
              <span className="text-xs font-mono font-extrabold px-2 py-0.5 rounded-full bg-emerald-100 text-[#005B3A] border border-emerald-300">
                {selectedModel}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-500 font-semibold flex flex-wrap items-center gap-2 mt-1">
              <span className="flex items-center gap-1 text-[#005B3A] font-bold">
                <Building2 className="w-3.5 h-3.5" />
                {branchName}
              </span>
              <span className="text-slate-300">•</span>
              <span className="flex items-center gap-1 text-slate-600">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                {aiContext.currentUser?.name} ({aiContext.currentUser?.role})
              </span>
            </p>
          </div>
        </div>

        {/* Model Picker */}
        <div className="w-full md:w-auto flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="flex flex-col">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
              {language === 'sw' ? 'Chagua Muundo wa Gemini:' : 'Gemini AI Model:'}
            </span>
            <select
              value={selectedModel}
              onChange={e => setSelectedModel(e.target.value)}
              className="bg-slate-50 border-2 border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 focus:outline-none focus:border-[#005B3A] cursor-pointer"
            >
              {MODEL_OPTIONS.map(m => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.badge})
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleClearChat}
            className="self-end sm:self-auto sm:mt-4 px-3 py-2 text-xs font-bold text-slate-600 hover:text-rose-600 bg-slate-100 hover:bg-rose-50 border border-slate-200 rounded-xl transition-colors cursor-pointer flex items-center gap-1.5"
            title="Reset conversation"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{language === 'sw' ? 'Anza Upya' : 'Clear Chat'}</span>
          </button>
        </div>
      </div>

      {/* Role / Persona Selector */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-2">
        <label className="text-xs font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
          <Cpu className="w-3.5 h-3.5 text-[#005B3A]" />
          {language === 'sw' ? 'Chagua Wajibu wa Gemini (Specialized Persona):' : 'Select Gemini Assistant Role Preset:'}
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {ROLE_PRESETS.map(role => (
            <button
              key={role.id}
              type="button"
              onClick={() => setSelectedRole(role.instruction)}
              className={`p-3 rounded-xl border text-left text-xs transition-all cursor-pointer flex flex-col gap-1 ${
                selectedRole === role.instruction
                  ? 'border-[#005B3A] bg-emerald-50/70 text-[#005B3A] shadow-xs ring-1 ring-[#005B3A]'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <span className="font-black text-sm">{role.name}</span>
              <span className="text-[11px] text-slate-500 line-clamp-2">{role.desc}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Suggested Quick Prompts */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={() => handleSend(language === 'sw' ? 'Nionyeshe bidhaa zenye upungufu mkubwa wa stoo katika tawi langu la sasa' : 'Which products are below safety reorder stock levels in this active branch?')}
          className="p-3 bg-white rounded-2xl border border-slate-200 hover:border-[#005B3A] text-left text-xs font-bold text-slate-800 flex items-center gap-2.5 transition-all cursor-pointer shadow-2xs group"
        >
          <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center flex-shrink-0 group-hover:scale-105 transition-transform">
            <AlertTriangle className="w-4 h-4" />
          </div>
          <span className="truncate">{language === 'sw' ? 'Bidhaa za kuagiza haraka' : 'Low stock reorder audit'}</span>
        </button>

        <button
          type="button"
          onClick={() => handleSend(language === 'sw' ? 'Jinsi ya kubadili stakabadhi za POS kati ya 80mm, 58mm compact na detailed with logo?' : 'Explain how to configure thermal receipt layouts (80mm vs 58mm vs TRA detailed logo) in the POS')}
          className="p-3 bg-white rounded-2xl border border-slate-200 hover:border-[#005B3A] text-left text-xs font-bold text-slate-800 flex items-center gap-2.5 transition-all cursor-pointer shadow-2xs group"
        >
          <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center flex-shrink-0 group-hover:scale-105 transition-transform">
            <Receipt className="w-4 h-4" />
          </div>
          <span className="truncate">{language === 'sw' ? 'Mipangilio ya risiti (58mm/80mm)' : 'Thermal receipt layouts guide'}</span>
        </button>

        <button
          type="button"
          onClick={() => handleSend(language === 'sw' ? 'Eleza taratibu za kisheria za TRA EFD risiti ya kodi na 18% VAT' : 'Explain TRA EFD fiscal verification rules and 18% VAT calculations')}
          className="p-3 bg-white rounded-2xl border border-slate-200 hover:border-[#005B3A] text-left text-xs font-bold text-slate-800 flex items-center gap-2.5 transition-all cursor-pointer shadow-2xs group"
        >
          <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center flex-shrink-0 group-hover:scale-105 transition-transform">
            <Lightbulb className="w-4 h-4" />
          </div>
          <span className="truncate">{language === 'sw' ? 'Kodi ya TRA na stakabadhi' : 'TRA EFD fiscal compliance'}</span>
        </button>
      </div>

      {/* Chat Thread Container */}
      <div className="bg-white rounded-3xl border-2 border-slate-200/90 shadow-sm flex flex-col flex-1 min-h-[520px]">
        {/* Messages Scrollable Thread */}
        <div className="flex-1 p-4 sm:p-6 overflow-y-auto space-y-4">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`flex gap-3 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {m.role === 'model' && (
                <div className="w-9 h-9 rounded-2xl bg-[#005B3A] text-white flex items-center justify-center flex-shrink-0 shadow-xs mt-0.5">
                  <Bot className="w-5 h-5 text-amber-300" />
                </div>
              )}

              <div
                className={`max-w-[88%] sm:max-w-[78%] p-4 rounded-3xl text-sm leading-relaxed whitespace-pre-wrap relative group ${
                  m.role === 'user'
                    ? 'bg-gradient-to-r from-[#005B3A] to-[#085E3B] text-white rounded-br-xs font-medium'
                    : 'bg-slate-50 border border-slate-200 text-slate-800 rounded-bl-xs shadow-2xs'
                }`}
              >
                <div>{m.parts[0]?.text}</div>

                <div className="flex items-center justify-between gap-2 mt-2 pt-1.5 border-t border-slate-200/60">
                  {m.time && (
                    <span className={`text-[10px] font-mono ${m.role === 'user' ? 'text-emerald-100' : 'text-slate-400'}`}>
                      {m.time}
                    </span>
                  )}

                  {m.role === 'model' && (
                    <button
                      type="button"
                      onClick={() => handleCopy(m.parts[0]?.text || '', idx)}
                      title="Copy response"
                      className="text-slate-400 hover:text-slate-700 transition-colors p-1 cursor-pointer ml-auto flex items-center gap-1 text-[11px]"
                    >
                      {copiedIndex === idx ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span className="text-emerald-600 font-bold">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>

              {m.role === 'user' && (
                <div className="w-9 h-9 rounded-2xl bg-slate-800 text-white flex items-center justify-center flex-shrink-0 shadow-xs mt-0.5">
                  <User className="w-5 h-5" />
                </div>
              )}
            </div>
          ))}

          {loading && (
            <div className="flex gap-3 justify-start items-center">
              <div className="w-9 h-9 rounded-2xl bg-[#005B3A] text-white flex items-center justify-center flex-shrink-0 shadow-xs">
                <Bot className="w-5 h-5 text-amber-300 animate-pulse" />
              </div>
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-slate-600 text-sm font-semibold flex items-center gap-2 shadow-2xs">
                <Loader2 className="w-4 h-4 animate-spin text-[#005B3A]" />
                <span>
                  {language === 'sw'
                    ? `Gemini inachakata taarifa za tawi lako...`
                    : `Gemini (${selectedModel}) is analyzing retail data...`}
                </span>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input Bar */}
        <div className="p-3 sm:p-4 border-t border-slate-200 bg-slate-50/70 rounded-b-3xl">
          <form
            onSubmit={e => {
              e.preventDefault();
              handleSend();
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={e => setInput(e.target.value)}
              disabled={loading}
              placeholder={language === 'sw' ? 'Uliza Gemini kuhusu mauzo, stoo, risiti za TRA, au huduma...' : 'Ask Gemini about POS sales, stock levels, 58mm receipts, or TRA EFD...'}
              className="flex-1 bg-white border-2 border-slate-200 rounded-2xl px-4 py-3 text-sm sm:text-base font-semibold focus:outline-none focus:border-[#005B3A] min-h-[52px] disabled:opacity-60 shadow-2xs"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="px-5 py-3 bg-[#005B3A] hover:bg-[#004D2E] disabled:bg-slate-300 text-white font-black text-sm rounded-2xl flex items-center justify-center gap-2 transition-colors cursor-pointer min-h-[52px] shadow-sm"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
