import React, { useState, useRef, useEffect } from 'react';
import { useErp } from '../../context/ErpContext';
import {
  Sparkles,
  X,
  Send,
  Loader2,
  Maximize2,
  Trash2,
  Copy,
  Check,
  Building2,
  ShieldCheck,
  Bot,
  User,
  ChevronDown
} from 'lucide-react';

interface ChatMessage {
  role: 'user' | 'model';
  parts: { text: string }[];
  time?: string;
}

const MODEL_OPTIONS = [
  { id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash', tag: 'General', desc: 'Recommended • Fast & intelligent' },
  { id: 'gemini-3.1-flash-lite', name: 'Gemini 3.1 Flash Lite', tag: 'Fast', desc: 'Instant responses' },
  { id: 'gemini-4-argon', name: 'Gemini 4 Argon', tag: 'Complex', desc: 'Deep reasoning & analytics' },
];

const ROLES = [
  {
    id: 'pos',
    name: 'POS & Cashier',
    instruction: 'You are the milemarket Smart Business POS & Cashier Assistant. Focus on fast checkout, barcode scanning, thermal receipt layouts (58mm/80mm), manager discount approvals, and M-Pesa / card reconciliations.'
  },
  {
    id: 'stock',
    name: 'Stock & Inventory',
    instruction: 'You are the milemarket Smart Business Stock & Inventory Specialist. Guide on reorder safety stocks, warehouse transfers, dead-stock clearance, and supplier replenishment.'
  },
  {
    id: 'finance',
    name: 'TRA EFD & Finance',
    instruction: 'You are the milemarket Smart Business TRA Fiscalization & Accounting Advisor. Explain 18% VAT calculations, electronic fiscal receipts (TIN/VRN/EFD Serial), and cash till reconciliation.'
  },
  {
    id: 'swahili',
    name: 'Mshauri wa Kiswahili',
    instruction: 'Wewe ni Mshauri wa Biashara na Huduma ya POS kwa lugha ya Kiswahili fasaha. Saidia wauzaji na mameneja nchini Tanzania kuhusu mauzo, stoo na faida.'
  }
];

export const FloatingGeminiChatbot: React.FC = () => {
  const { language, formatCurrency, activeBranchId, getAiChatContext, getAiBranchInsightsSummary, setCurrentPage } = useErp();
  const [isOpen, setIsOpen] = useState(false);
  const [selectedModel, setSelectedModel] = useState('gemini-3.8-flash');
  const [selectedRole, setSelectedRole] = useState(ROLES[0].instruction);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  const aiContext = getAiChatContext();
  const branchName = aiContext.activeBranch ? aiContext.activeBranch.name : (language === 'sw' ? 'Matawi Yote' : 'All Branches');

  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      role: 'model',
      parts: [
        {
          text: language === 'sw'
            ? `Habari ${aiContext.currentUser?.name || 'Mtumiaji'}! Mimi ni Gemini AI Copilot kwa ajili ya milemarket Smart Business. Tawi la sasa: ${branchName}. Ninawezaje kukusaidia kuhusu mauzo, stoo, stakabadhi za TRA, au mfumo leo?`
            : `Hello ${aiContext.currentUser?.name || 'User'}! I am your Gemini AI Copilot for milemarket Smart Business. Active Branch: ${branchName}. How can I assist your sales, inventory, receipts, or operations right now?`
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
    if (isOpen) {
      scrollToBottom();
    }
  }, [messages, loading, isOpen]);

  const handleSend = async (queryText?: string) => {
    const text = queryText || input;
    if (!text.trim() || loading) return;

    const userMsg: ChatMessage = {
      role: 'user',
      parts: [{ text }],
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    const newMessages = [...messages, userMsg];
    setMessages(newMessages);
    setInput('');
    setLoading(true);

    try {
      const activeBranchInfo = aiContext.activeBranch
        ? `Active Branch: ${aiContext.activeBranch.name} (${aiContext.activeBranch.city}, Code: ${aiContext.activeBranch.code})`
        : 'Active Branch: All Branches (HQ Multi-Branch Overview)';

      const userInfo = aiContext.currentUser
        ? `User: ${aiContext.currentUser.name} (${aiContext.currentUser.role}, ${aiContext.currentUser.email})`
        : 'User: Staff';

      const branchMetrics = `Sales: ${formatCurrency(aiContext.branchStats.totalSales)}, Orders: ${aiContext.branchStats.totalOrders}, Products: ${aiContext.branchStats.totalProducts}, Low Stock Items: ${aiContext.branchStats.lowStockCount}`;
      const insights = getAiBranchInsightsSummary();

      const contextPayload = `${userInfo}\n${activeBranchInfo}\n${branchMetrics}\n${insights}\nStore: ${aiContext.businessSettings.businessName}`;

      const res = await fetch('/api/gemini/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: newMessages.map(m => ({ role: m.role, parts: m.parts })),
          model: selectedModel,
          systemInstruction: selectedRole,
          businessContext: contextPayload,
          activeBranchId,
          currentUser: aiContext.currentUser
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to connect to Gemini AI');
      }

      const modelReply: ChatMessage = {
        role: 'model',
        parts: [{ text: data.text || 'No response returned.' }],
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };

      setMessages(prev => [...prev, modelReply]);
    } catch (err: any) {
      const errorReply: ChatMessage = {
        role: 'model',
        parts: [{ text: `Gemini AI Error: ${err?.message || 'Could not complete request'}. Please try again.` }],
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };
      setMessages(prev => [...prev, errorReply]);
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
              ? `Mazungumzo yameanza upya. Mimi ni Gemini AI, nipo tayari kukusaidia kwenye mauzo, stoo na ripoti.`
              : `Conversation reset. I am your Gemini AI Copilot, ready to assist with POS, inventory, and analytics.`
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
    <>
      {/* Floating Launcher Button */}
      {!isOpen && (
        <button
          onClick={() => setIsOpen(true)}
          type="button"
          aria-label="Open Gemini AI Assistant"
          className="fixed bottom-5 right-5 z-40 flex items-center gap-2.5 px-4 py-3 bg-gradient-to-r from-[#005B3A] to-[#0A7349] hover:from-[#004D2E] hover:to-[#085E3B] text-white rounded-full shadow-xl hover:shadow-2xl transition-all duration-300 transform hover:scale-105 cursor-pointer border-2 border-emerald-400/40"
        >
          <div className="relative">
            <Sparkles className="w-5 h-5 text-amber-300 animate-pulse" />
            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-amber-400 rounded-full animate-ping" />
          </div>
          <span className="font-black text-sm tracking-wide">Gemini AI</span>
          <span className="text-[10px] bg-emerald-800/80 px-2 py-0.5 rounded-full font-mono text-emerald-200">
            3.8 Flash
          </span>
        </button>
      )}

      {/* Floating Chat Modal / Drawer */}
      {isOpen && (
        <div className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-50 w-[calc(100vw-2rem)] sm:w-[460px] h-[640px] max-h-[85vh] bg-white rounded-3xl shadow-2xl border-2 border-slate-200 flex flex-col overflow-hidden animate-in fade-in slide-in-from-bottom-5 duration-200">
          {/* Header */}
          <div className="bg-gradient-to-r from-[#005B3A] via-[#0B6541] to-[#01472B] text-white p-3.5 sm:p-4 flex items-center justify-between shadow-md">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center border border-white/20 flex-shrink-0">
                <Sparkles className="w-5 h-5 text-amber-300" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h3 className="font-black text-sm text-white truncate">Gemini AI Assistant</h3>
                  <span className="text-[10px] font-mono bg-amber-400 text-slate-900 font-extrabold px-1.5 py-0.2 rounded-md uppercase">
                    3.8 Flash
                  </span>
                </div>
                <p className="text-[11px] text-emerald-100/90 truncate flex items-center gap-1">
                  <Building2 className="w-3 h-3 text-amber-300" />
                  <span>{branchName}</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleClearChat}
                title={language === 'sw' ? 'Futa mazungumzo' : 'Clear chat'}
                className="p-1.5 text-emerald-100 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  setCurrentPage('ai-assistant');
                }}
                title={language === 'sw' ? 'Fungua skrini nzima' : 'Open full screen'}
                className="p-1.5 text-emerald-100 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                title="Close"
                className="p-1.5 text-emerald-100 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Controls Bar: Model & Role */}
          <div className="bg-slate-50 border-b border-slate-200 px-3 py-2 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1 min-w-0 flex-1">
              <span className="text-[11px] font-bold text-slate-500 flex-shrink-0">Model:</span>
              <select
                value={selectedModel}
                onChange={e => setSelectedModel(e.target.value)}
                className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#005B3A] truncate w-full"
              >
                {MODEL_OPTIONS.map(m => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.tag})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1 min-w-0 flex-1">
              <span className="text-[11px] font-bold text-slate-500 flex-shrink-0">Role:</span>
              <select
                value={selectedRole}
                onChange={e => setSelectedRole(e.target.value)}
                className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#005B3A] truncate w-full"
              >
                {ROLES.map(r => (
                  <option key={r.id} value={r.instruction}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Quick Context Chips */}
          <div className="bg-white border-b border-slate-100 px-3 py-2 flex gap-1.5 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => handleSend(language === 'sw' ? 'Nionyeshe bidhaa zenye upungufu wa stoo leo' : 'What products are low on stock in this branch?')}
              className="text-[11px] font-bold text-slate-700 bg-slate-100 hover:bg-emerald-50 hover:text-[#005B3A] px-2.5 py-1 rounded-full whitespace-nowrap transition-colors border border-slate-200 cursor-pointer"
            >
              📦 {language === 'sw' ? 'Stoo ya chini' : 'Low Stock'}
            </button>
            <button
              type="button"
              onClick={() => handleSend(language === 'sw' ? 'Jinsi ya kubadili stakabadhi ya risiti kuwa 58mm?' : 'How do I switch the thermal receipt layout to 58mm compact?')}
              className="text-[11px] font-bold text-slate-700 bg-slate-100 hover:bg-emerald-50 hover:text-[#005B3A] px-2.5 py-1 rounded-full whitespace-nowrap transition-colors border border-slate-200 cursor-pointer"
            >
              🧾 {language === 'sw' ? 'Risiti ya 58mm' : '58mm Receipt'}
            </button>
            <button
              type="button"
              onClick={() => handleSend(language === 'sw' ? 'Niambie kuhusu hesabu ya VAT 18% ya TRA' : 'Explain TRA EFD 18% inclusive VAT calculation')}
              className="text-[11px] font-bold text-slate-700 bg-slate-100 hover:bg-emerald-50 hover:text-[#005B3A] px-2.5 py-1 rounded-full whitespace-nowrap transition-colors border border-slate-200 cursor-pointer"
            >
              🏛️ {language === 'sw' ? 'Kodi ya TRA' : 'TRA VAT Info'}
            </button>
          </div>

          {/* Chat Messages Thread */}
          <div className="flex-1 p-3.5 overflow-y-auto space-y-3 bg-[#FAF9F7]">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`flex gap-2 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {m.role === 'model' && (
                  <div className="w-7 h-7 rounded-lg bg-[#005B3A] text-white flex items-center justify-center flex-shrink-0 shadow-2xs mt-0.5">
                    <Bot className="w-4 h-4 text-amber-300" />
                  </div>
                )}

                <div
                  className={`max-w-[85%] p-3 rounded-2xl text-xs sm:text-sm font-medium leading-relaxed whitespace-pre-wrap relative group ${
                    m.role === 'user'
                      ? 'bg-[#005B3A] text-white rounded-br-xs'
                      : 'bg-white border border-slate-200 text-slate-800 rounded-bl-xs shadow-2xs'
                  }`}
                >
                  <div>{m.parts[0]?.text}</div>

                  <div className="flex items-center justify-between gap-2 mt-1.5 pt-1 border-t border-slate-100/60">
                    {m.time && (
                      <span className={`text-[10px] font-mono ${m.role === 'user' ? 'text-emerald-100' : 'text-slate-400'}`}>
                        {m.time}
                      </span>
                    )}

                    {m.role === 'model' && (
                      <button
                        type="button"
                        onClick={() => handleCopy(m.parts[0]?.text || '', idx)}
                        title="Copy answer"
                        className="opacity-70 group-hover:opacity-100 text-slate-400 hover:text-slate-700 transition-opacity p-0.5 cursor-pointer ml-auto"
                      >
                        {copiedIndex === idx ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    )}
                  </div>
                </div>

                {m.role === 'user' && (
                  <div className="w-7 h-7 rounded-lg bg-slate-800 text-white flex items-center justify-center flex-shrink-0 shadow-2xs mt-0.5">
                    <User className="w-4 h-4" />
                  </div>
                )}
              </div>
            ))}

            {loading && (
              <div className="flex gap-2 justify-start items-center">
                <div className="w-7 h-7 rounded-lg bg-[#005B3A] text-white flex items-center justify-center flex-shrink-0 shadow-2xs">
                  <Bot className="w-4 h-4 text-amber-300 animate-pulse" />
                </div>
                <div className="p-3 rounded-2xl bg-white border border-slate-200 text-slate-500 text-xs font-semibold flex items-center gap-2 shadow-2xs">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#005B3A]" />
                  <span>{language === 'sw' ? 'Gemini inachakata jibu lako...' : 'Gemini 3.8 Flash is thinking...'}</span>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Chat Input Bar */}
          <div className="p-3 border-t border-slate-200 bg-white">
            <form
              onSubmit={e => {
                e.preventDefault();
                handleSend();
              }}
              className="flex items-center gap-1.5"
            >
              <input
                type="text"
                value={input}
                onChange={e => setInput(e.target.value)}
                disabled={loading}
                placeholder={language === 'sw' ? 'Uliza Gemini kuhusu mauzo, stoo...' : 'Ask Gemini about POS, inventory, TRA...'}
                className="flex-1 bg-slate-100 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-medium focus:outline-none focus:border-[#005B3A] focus:bg-white transition-all disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                aria-label="Send message"
                className="p-2.5 bg-[#005B3A] hover:bg-[#004D2E] disabled:bg-slate-300 text-white rounded-xl flex items-center justify-center transition-colors cursor-pointer shadow-xs"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
