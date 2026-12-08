import React, { useState } from 'react';
import {
  Camera,
  ShieldAlert,
  Smartphone,
  Laptop,
  RefreshCw,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Sparkles,
  CheckCircle2,
  Lock,
  Settings,
  HelpCircle
} from 'lucide-react';
import { CameraDiagnostic, detectUserPlatform, openStandaloneScanner } from '../../utils/cameraScanner';

interface BrowserCameraSettingsGuideProps {
  diagnostic: CameraDiagnostic | null;
  onRetry: () => void;
  isRetrying?: boolean;
  onTriggerNativePhoto?: () => void;
  onSelectTestBarcode?: (code: string) => void;
  testProducts?: Array<{ code: string; name?: string }>;
  showCompact?: boolean;
}

export const BrowserCameraSettingsGuide: React.FC<BrowserCameraSettingsGuideProps> = ({
  diagnostic,
  onRetry,
  isRetrying = false,
  onTriggerNativePhoto,
  onSelectTestBarcode,
  testProducts = [
    { code: 'PRD-001', name: 'Cement 50kg' },
    { code: 'PRD-002', name: 'Iron Sheet 30G' },
    { code: 'PRD-003', name: 'Paint White 20L' },
    { code: 'PRD-004', name: 'Water Pipe 1/2"' }
  ],
  showCompact = false
}) => {
  const detectedPlatform = detectUserPlatform();
  const [activeTab, setActiveTab] = useState<'ios' | 'android' | 'desktop'>(detectedPlatform);
  const [isGuideExpanded, setIsGuideExpanded] = useState<boolean>(true);

  const title = diagnostic?.title || 'Camera Currently Unavailable';
  const message = diagnostic?.message || 'Unable to connect to camera video stream. Please grant camera permission.';
  const isIframe = diagnostic?.isInIframe || false;
  const isPermissionDenied = diagnostic?.errorType === 'permission_denied';

  return (
    <div className="w-full bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden text-white shadow-xl animate-fade-in">
      {/* Header Banner */}
      <div className="p-4 sm:p-5 bg-gradient-to-r from-amber-950/70 via-slate-900 to-slate-900 border-b border-slate-800">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 flex-shrink-0">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-extrabold text-white text-sm sm:text-base tracking-tight">
                {title}
              </h3>
              <span className="text-[10px] uppercase font-mono font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                {diagnostic?.errorType === 'permission_denied'
                  ? 'Permission Blocked'
                  : diagnostic?.errorType === 'security_iframe'
                  ? 'Frame Restricted'
                  : 'Hardware Offline'}
              </span>
            </div>
            <p className="text-xs text-slate-300 mt-1 leading-relaxed">
              {message}
            </p>
          </div>
        </div>
      </div>

      <div className="p-4 sm:p-5 space-y-4">
        {/* Instant 100% Reliable Shutter Bypass */}
        {onTriggerNativePhoto && (
          <div className="p-3.5 bg-emerald-950/70 rounded-2xl border border-emerald-500/40 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-extrabold text-emerald-300 text-xs sm:text-sm flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-emerald-400" />
                <span>Instant Mobile Fix: Device Camera Shutter</span>
              </span>
              <span className="text-[10px] font-mono font-bold text-emerald-400 bg-emerald-900/80 px-2 py-0.5 rounded-full">
                100% Guaranteed
              </span>
            </div>
            <p className="text-[11px] text-emerald-200/90 leading-normal">
              Bypasses browser WebRTC stream blocks and permission dialogs by directly launching your phone's native camera shutter to scan the barcode.
            </p>
            <button
              type="button"
              onClick={onTriggerNativePhoto}
              className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-bold text-xs sm:text-sm rounded-xl flex items-center justify-center gap-2 shadow-md shadow-emerald-950/40 transition-all cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              <span>📸 Snap Barcode Photo with Mobile Camera</span>
            </button>
          </div>
        )}

        {/* Step-by-Step Browser Settings Guide */}
        <div className="bg-slate-950/80 border border-slate-800 rounded-2xl overflow-hidden">
          <button
            type="button"
            onClick={() => setIsGuideExpanded(!isGuideExpanded)}
            className="w-full px-4 py-3 bg-slate-900/90 hover:bg-slate-850 flex items-center justify-between text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <Settings className="w-4 h-4 text-indigo-400" />
              <span className="font-bold text-xs sm:text-sm text-slate-200">
                How to Enable Camera in Your Browser Settings
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <span>{isGuideExpanded ? 'Hide Guide' : 'Show Guide'}</span>
              {isGuideExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </div>
          </button>

          {isGuideExpanded && (
            <div className="p-4 space-y-3.5 border-t border-slate-800">
              {/* Device Selector Tabs */}
              <div className="flex items-center p-1 bg-slate-900 rounded-xl border border-slate-800 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setActiveTab('ios')}
                  className={`flex-1 py-1.5 px-2 rounded-lg flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    activeTab === 'ios'
                      ? 'bg-indigo-600 text-white font-bold shadow-xs'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>iPhone / iPad (Safari)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('android')}
                  className={`flex-1 py-1.5 px-2 rounded-lg flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    activeTab === 'android'
                      ? 'bg-indigo-600 text-white font-bold shadow-xs'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>Android (Chrome)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('desktop')}
                  className={`flex-1 py-1.5 px-2 rounded-lg flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    activeTab === 'desktop'
                      ? 'bg-indigo-600 text-white font-bold shadow-xs'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Laptop className="w-3.5 h-3.5" />
                  <span>Computer (PC/Mac)</span>
                </button>
              </div>

              {/* iOS Safari Instructions */}
              {activeTab === 'ios' && (
                <div className="space-y-2.5 text-xs text-slate-300">
                  <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-900/60 border border-slate-800/80">
                    <span className="w-5 h-5 rounded-full bg-indigo-900/80 text-indigo-300 font-bold flex items-center justify-center text-[10px] flex-shrink-0">
                      1
                    </span>
                    <div>
                      <strong className="text-white">Tap the "aA" or Page Settings Icon:</strong>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Look at your Safari URL address bar (at the top or bottom of the screen) and tap the <span className="font-mono text-indigo-300 font-bold">aA</span> icon.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-900/60 border border-slate-800/80">
                    <span className="w-5 h-5 rounded-full bg-indigo-900/80 text-indigo-300 font-bold flex items-center justify-center text-[10px] flex-shrink-0">
                      2
                    </span>
                    <div>
                      <strong className="text-white">Select "Website Settings":</strong>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        In the popup menu, tap <span className="font-semibold text-slate-200">"Website Settings" (Mipangilio ya Tovuti)</span>.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-900/60 border border-slate-800/80">
                    <span className="w-5 h-5 rounded-full bg-indigo-900/80 text-indigo-300 font-bold flex items-center justify-center text-[10px] flex-shrink-0">
                      3
                    </span>
                    <div>
                      <strong className="text-white">Change Camera to "Allow":</strong>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Tap <span className="font-semibold text-slate-200">Camera</span> and switch from <em>Deny</em> to <span className="text-emerald-400 font-bold">Allow</span> (or <em>Ask</em>).
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-900/60 border border-slate-800/80">
                    <span className="w-5 h-5 rounded-full bg-indigo-900/80 text-indigo-300 font-bold flex items-center justify-center text-[10px] flex-shrink-0">
                      4
                    </span>
                    <div>
                      <strong className="text-white">iOS Settings App (If Blocked Globally):</strong>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Open your iPhone's <span className="font-semibold text-slate-200">Settings app ⚙️</span> &gt; <span className="font-semibold text-slate-200">Safari</span> &gt; <span className="font-semibold text-slate-200">Camera</span> &gt; set to <span className="text-emerald-400 font-bold">Ask</span> or <span className="text-emerald-400 font-bold">Allow</span>.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Android Chrome Instructions */}
              {activeTab === 'android' && (
                <div className="space-y-2.5 text-xs text-slate-300">
                  <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-900/60 border border-slate-800/80">
                    <span className="w-5 h-5 rounded-full bg-indigo-900/80 text-indigo-300 font-bold flex items-center justify-center text-[10px] flex-shrink-0">
                      1
                    </span>
                    <div>
                      <strong className="text-white">Tap the Tune / Lock Icon:</strong>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        In Chrome, tap the <span className="font-mono text-indigo-300 font-bold">🔒 Lock</span> or <span className="font-mono text-indigo-300 font-bold">🎛️ Tune</span> icon directly next to the URL address bar.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-900/60 border border-slate-800/80">
                    <span className="w-5 h-5 rounded-full bg-indigo-900/80 text-indigo-300 font-bold flex items-center justify-center text-[10px] flex-shrink-0">
                      2
                    </span>
                    <div>
                      <strong className="text-white">Open "Permissions" or "Site Settings":</strong>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Tap <span className="font-semibold text-slate-200">Permissions</span> or <span className="font-semibold text-slate-200">Site settings</span>.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-900/60 border border-slate-800/80">
                    <span className="w-5 h-5 rounded-full bg-indigo-900/80 text-indigo-300 font-bold flex items-center justify-center text-[10px] flex-shrink-0">
                      3
                    </span>
                    <div>
                      <strong className="text-white">Toggle Camera to "Allow":</strong>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Find <span className="font-semibold text-slate-200">Camera</span> and switch the toggle to <span className="text-emerald-400 font-bold">Allowed</span> (Ruhusu).
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-900/60 border border-slate-800/80">
                    <span className="w-5 h-5 rounded-full bg-indigo-900/80 text-indigo-300 font-bold flex items-center justify-center text-[10px] flex-shrink-0">
                      4
                    </span>
                    <div>
                      <strong className="text-white">Android System App Permissions:</strong>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        If camera is still greyed out: Open phone <span className="font-semibold text-slate-200">Settings ⚙️</span> &gt; <span className="font-semibold text-slate-200">Apps</span> &gt; <span className="font-semibold text-slate-200">Chrome</span> &gt; <span className="font-semibold text-slate-200">Permissions</span> &gt; <span className="font-semibold text-slate-200">Camera</span> &gt; choose <span className="text-emerald-400 font-bold">"Allow only while using app"</span>.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Desktop Instructions */}
              {activeTab === 'desktop' && (
                <div className="space-y-2.5 text-xs text-slate-300">
                  <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-900/60 border border-slate-800/80">
                    <span className="w-5 h-5 rounded-full bg-indigo-900/80 text-indigo-300 font-bold flex items-center justify-center text-[10px] flex-shrink-0">
                      1
                    </span>
                    <div>
                      <strong className="text-white">Click the Address Bar Tune / Lock:</strong>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Click the <span className="font-mono text-indigo-300 font-bold">🔒 Lock</span> or <span className="font-mono text-indigo-300 font-bold">tune icon</span> on the left of the browser URL bar.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-900/60 border border-slate-800/80">
                    <span className="w-5 h-5 rounded-full bg-indigo-900/80 text-indigo-300 font-bold flex items-center justify-center text-[10px] flex-shrink-0">
                      2
                    </span>
                    <div>
                      <strong className="text-white">Switch Camera to "Allow":</strong>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Toggle the <span className="font-semibold text-slate-200">Camera</span> switch to <span className="text-emerald-400 font-bold">Allow</span>.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-900/60 border border-slate-800/80">
                    <span className="w-5 h-5 rounded-full bg-indigo-900/80 text-indigo-300 font-bold flex items-center justify-center text-[10px] flex-shrink-0">
                      3
                    </span>
                    <div>
                      <strong className="text-white">Reload or Re-Request:</strong>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Click the <span className="font-semibold text-indigo-300">"Request Permission Again"</span> button below.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Action Buttons: Retry Camera & Open Standalone */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onRetry}
            disabled={isRetrying}
            className="flex-1 min-w-[150px] py-2.5 px-3.5 bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRetrying ? 'animate-spin' : ''}`} />
            <span>{isRetrying ? 'Connecting to Camera...' : 'Request Permission / Retry Camera'}</span>
          </button>

          <button
            type="button"
            onClick={() => openStandaloneScanner()}
            className="py-2.5 px-3.5 bg-slate-800 hover:bg-slate-750 text-slate-200 border border-slate-700 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            title="Launch dedicated scanner in clean window outside preview"
          >
            <ExternalLink className="w-3.5 h-3.5 text-indigo-400" />
            <span>Open in New Tab</span>
          </button>
        </div>

        {/* 1-Click Test Barcodes for fast testing without hardware */}
        {testProducts && testProducts.length > 0 && onSelectTestBarcode && (
          <div className="pt-2 border-t border-slate-800/80">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1.5">
              Or Test Instantly with 1-Click Store Barcodes:
            </span>
            <div className="flex flex-wrap gap-1.5">
              {testProducts.map(prod => (
                <button
                  key={prod.code}
                  type="button"
                  onClick={() => onSelectTestBarcode(prod.code)}
                  className="px-2.5 py-1 bg-slate-800 hover:bg-emerald-950/60 border border-slate-700 hover:border-emerald-600 text-slate-300 hover:text-emerald-200 rounded-lg text-xs font-mono transition-colors cursor-pointer flex items-center gap-1"
                >
                  <span className="text-amber-400">⚡</span>
                  <span>{prod.code}</span>
                  {prod.name && <span className="text-slate-400 text-[10px]">({prod.name})</span>}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
