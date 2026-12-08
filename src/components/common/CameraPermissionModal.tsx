import React, { useState, useEffect } from 'react';
import {
  Camera,
  ShieldAlert,
  CameraOff,
  Smartphone,
  Laptop,
  RefreshCw,
  ExternalLink,
  X,
  Sparkles,
  Lock,
  Settings,
  HelpCircle,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import { CameraDiagnostic, detectUserPlatform, openStandaloneScanner } from '../../utils/cameraScanner';

export type CameraErrorType =
  | 'NotAllowedError'
  | 'NotFoundError'
  | 'SecurityError'
  | 'NotSupportedError'
  | 'Unknown';

interface CameraPermissionModalProps {
  isOpen: boolean;
  onClose: () => void;
  errorType: CameraErrorType | null;
  diagnostic?: CameraDiagnostic | null;
  onRetry: () => void;
  isRetrying?: boolean;
  onTriggerNativePhoto?: () => void;
  language?: 'en' | 'sw';
}

export const CameraPermissionModal: React.FC<CameraPermissionModalProps> = ({
  isOpen,
  onClose,
  errorType,
  diagnostic,
  onRetry,
  isRetrying = false,
  onTriggerNativePhoto,
  language = 'en'
}) => {
  const detectedPlatform = detectUserPlatform();
  const [activeTab, setActiveTab] = useState<'ios' | 'android' | 'desktop'>(detectedPlatform);

  useEffect(() => {
    setActiveTab(detectedPlatform);
  }, [detectedPlatform]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isNotAllowed = errorType === 'NotAllowedError' || diagnostic?.errorType === 'permission_denied';
  const isNotFound = errorType === 'NotFoundError' || diagnostic?.errorType === 'not_found';
  const isSecurity = errorType === 'SecurityError' || diagnostic?.errorType === 'security_iframe';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto animate-fade-in"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="camera-modal-title"
    >
      <div className="bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col my-auto text-white">
        {/* Modal Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-slate-900 via-slate-850 to-slate-900 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-2xl flex items-center justify-center shadow-md ${
                isNotFound
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                  : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
              }`}
            >
              {isNotFound ? <CameraOff className="w-5 h-5" /> : <ShieldAlert className="w-5 h-5" />}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 id="camera-modal-title" className="font-extrabold text-sm sm:text-base text-white tracking-tight">
                  {isNotFound
                    ? language === 'sw'
                      ? 'Kamera Haijapatikana'
                      : 'No Camera Hardware Detected'
                    : language === 'sw'
                    ? 'Ruhusa ya Kamera Imezuiwa'
                    : 'Camera Access Blocked in Browser'}
                </h3>
              </div>
              <p className="text-[11px] text-slate-400 font-mono">
                {errorType || (isNotFound ? 'NotFoundError' : 'NotAllowedError')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label="Close dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 sm:p-6 space-y-4 max-h-[80vh] overflow-y-auto">
          {/* Situation Notice */}
          <div
            className={`p-3.5 rounded-2xl border text-xs leading-relaxed space-y-1 ${
              isNotFound
                ? 'bg-amber-950/40 border-amber-500/30 text-amber-200'
                : 'bg-rose-950/40 border-rose-500/30 text-rose-200'
            }`}
          >
            <div className="font-bold flex items-center gap-1.5 text-xs sm:text-sm">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>
                {isNotFound
                  ? language === 'sw'
                    ? 'Hakuna kamera iliyopatikana kwenye kifaa chako'
                    : 'Your device did not report any active video camera'
                  : language === 'sw'
                  ? 'Kivinjari kimezuia upatikanaji wa kamera kwenye tovuti hii'
                  : 'Your browser denied camera streaming permissions'}
              </span>
            </div>
            <p className="text-[11px] text-slate-300 pt-0.5">
              {isNotFound
                ? language === 'sw'
                  ? 'Hakikisha kamera ya USB imeunganishwa vizuri au fungua pazia la kamera (shutter) kwenye laptop yako.'
                  : 'Check that an external webcam is connected, or check your device OS privacy settings to allow browser camera use.'
                : language === 'sw'
                ? 'Kwa sababu ruhusa ilizuiwa, kivinjari hakitauliza tena. Lazima ubadilishe kwenye "Mipangilio ya Tovuti" kwenye upau wa anwani (URL).'
                : 'Because permission was blocked, modern browsers will not prompt again automatically. You must grant permission in your browser address bar settings.'}
            </p>
          </div>

          {/* Instant 100% Reliable Fix: Native Photo Shutter */}
          {onTriggerNativePhoto && (
            <div className="p-3.5 bg-emerald-950/70 rounded-2xl border border-emerald-500/40 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-emerald-300 text-xs flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-emerald-400" />
                  <span>Instant Workaround: Device Camera Shutter</span>
                </span>
                <span className="text-[10px] font-mono text-emerald-400 bg-emerald-900/80 px-2 py-0.5 rounded-full font-bold">
                  100% Reliable
                </span>
              </div>
              <p className="text-[11px] text-emerald-200/90 leading-normal">
                Bypasses all browser WebRTC streaming restrictions by triggering your phone or computer's native camera shutter to snap and decode the barcode.
              </p>
              <button
                type="button"
                onClick={() => {
                  onTriggerNativePhoto();
                  onClose();
                }}
                className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-bold text-xs sm:text-sm rounded-xl flex items-center justify-center gap-2 shadow-md shadow-emerald-950/40 transition-all cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                <span>📸 Snap Barcode Photo with Mobile Camera</span>
              </button>
            </div>
          )}

          {/* Platform Step-by-Step Instructions */}
          <div className="bg-slate-950/90 border border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                <Settings className="w-3.5 h-3.5 text-indigo-400" />
                <span>Instructions to Enable in Browser Settings</span>
              </span>
            </div>

            {/* Platform Selector */}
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
                <span>iPhone / Safari</span>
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
                <span>Desktop (PC/Mac)</span>
              </button>
            </div>

            {/* iOS Instructions */}
            {activeTab === 'ios' && (
              <div className="space-y-2 text-xs text-slate-300">
                <div className="flex items-start gap-2.5 p-2 rounded-xl bg-slate-900/60 border border-slate-800/80">
                  <span className="w-5 h-5 rounded-full bg-indigo-900/80 text-indigo-300 font-bold flex items-center justify-center text-[10px] flex-shrink-0">
                    1
                  </span>
                  <div>
                    <strong className="text-white">Tap the "aA" Address Bar Icon:</strong>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      In Safari, look at the address bar (top or bottom) and tap the <span className="font-mono text-indigo-300 font-bold">aA</span> icon.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 p-2 rounded-xl bg-slate-900/60 border border-slate-800/80">
                  <span className="w-5 h-5 rounded-full bg-indigo-900/80 text-indigo-300 font-bold flex items-center justify-center text-[10px] flex-shrink-0">
                    2
                  </span>
                  <div>
                    <strong className="text-white">Select "Website Settings":</strong>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Tap <span className="font-semibold text-slate-200">"Website Settings"</span> in the menu.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 p-2 rounded-xl bg-slate-900/60 border border-slate-800/80">
                  <span className="w-5 h-5 rounded-full bg-indigo-900/80 text-indigo-300 font-bold flex items-center justify-center text-[10px] flex-shrink-0">
                    3
                  </span>
                  <div>
                    <strong className="text-white">Switch Camera to "Allow":</strong>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Tap <span className="font-semibold text-slate-200">Camera</span> and select <span className="text-emerald-400 font-bold">Allow</span>.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 p-2 rounded-xl bg-slate-900/60 border border-slate-800/80">
                  <span className="w-5 h-5 rounded-full bg-indigo-900/80 text-indigo-300 font-bold flex items-center justify-center text-[10px] flex-shrink-0">
                    4
                  </span>
                  <div>
                    <strong className="text-white">If Blocked Globally (iPhone Settings):</strong>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Open iOS <span className="font-semibold text-slate-200">Settings app ⚙️</span> &gt; <span className="font-semibold text-slate-200">Safari</span> &gt; <span className="font-semibold text-slate-200">Camera</span> &gt; set to <span className="text-emerald-400 font-bold">Ask</span> or <span className="text-emerald-400 font-bold">Allow</span>.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Android Instructions */}
            {activeTab === 'android' && (
              <div className="space-y-2 text-xs text-slate-300">
                <div className="flex items-start gap-2.5 p-2 rounded-xl bg-slate-900/60 border border-slate-800/80">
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

                <div className="flex items-start gap-2.5 p-2 rounded-xl bg-slate-900/60 border border-slate-800/80">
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

                <div className="flex items-start gap-2.5 p-2 rounded-xl bg-slate-900/60 border border-slate-800/80">
                  <span className="w-5 h-5 rounded-full bg-indigo-900/80 text-indigo-300 font-bold flex items-center justify-center text-[10px] flex-shrink-0">
                    3
                  </span>
                  <div>
                    <strong className="text-white">Set Camera to "Allow":</strong>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Toggle the <span className="font-semibold text-slate-200">Camera</span> switch to <span className="text-emerald-400 font-bold">Allowed</span>.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 p-2 rounded-xl bg-slate-900/60 border border-slate-800/80">
                  <span className="w-5 h-5 rounded-full bg-indigo-900/80 text-indigo-300 font-bold flex items-center justify-center text-[10px] flex-shrink-0">
                    4
                  </span>
                  <div>
                    <strong className="text-white">System App Permission Check:</strong>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Open Android <span className="font-semibold text-slate-200">Settings ⚙️</span> &gt; <span className="font-semibold text-slate-200">Apps</span> &gt; <span className="font-semibold text-slate-200">Chrome</span> &gt; <span className="font-semibold text-slate-200">Permissions</span> &gt; <span className="font-semibold text-slate-200">Camera</span> &gt; <span className="text-emerald-400 font-bold">"Allow only while using the app"</span>.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Desktop Instructions */}
            {activeTab === 'desktop' && (
              <div className="space-y-2 text-xs text-slate-300">
                <div className="flex items-start gap-2.5 p-2 rounded-xl bg-slate-900/60 border border-slate-800/80">
                  <span className="w-5 h-5 rounded-full bg-indigo-900/80 text-indigo-300 font-bold flex items-center justify-center text-[10px] flex-shrink-0">
                    1
                  </span>
                  <div>
                    <strong className="text-white">Click Address Bar Tune / Lock Icon:</strong>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Click the <span className="font-mono text-indigo-300 font-bold">🔒 Lock</span> or <span className="font-mono text-indigo-300 font-bold">tune icon</span> on the left of your URL bar.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 p-2 rounded-xl bg-slate-900/60 border border-slate-800/80">
                  <span className="w-5 h-5 rounded-full bg-indigo-900/80 text-indigo-300 font-bold flex items-center justify-center text-[10px] flex-shrink-0">
                    2
                  </span>
                  <div>
                    <strong className="text-white">Toggle Camera to "Allow":</strong>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Change the <span className="font-semibold text-slate-200">Camera</span> toggle from Block to <span className="text-emerald-400 font-bold">Allow</span>.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 p-2 rounded-xl bg-slate-900/60 border border-slate-800/80">
                  <span className="w-5 h-5 rounded-full bg-indigo-900/80 text-indigo-300 font-bold flex items-center justify-center text-[10px] flex-shrink-0">
                    3
                  </span>
                  <div>
                    <strong className="text-white">Physical Shutter / OS Check:</strong>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Ensure your laptop camera physical privacy shutter is open and OS camera privacy is enabled.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Modal Footer Actions */}
        <div className="p-4 sm:p-5 bg-slate-900/90 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => {
              openStandaloneScanner();
            }}
            className="py-2.5 px-3.5 bg-slate-800 hover:bg-slate-750 text-slate-200 border border-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Launch standalone scanner in new window"
          >
            <ExternalLink className="w-3.5 h-3.5 text-indigo-400" />
            <span>Open in New Window</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-slate-400 hover:text-white rounded-xl text-xs font-semibold hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Dismiss
            </button>

            <button
              type="button"
              onClick={() => {
                onRetry();
              }}
              disabled={isRetrying}
              className="py-2.5 px-4 bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-md transition-all cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRetrying ? 'animate-spin' : ''}`} />
              <span>{isRetrying ? 'Checking Access...' : 'Request Camera Access Again'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
