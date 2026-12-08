import React, { useState } from 'react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import {
  Download,
  Smartphone,
  Monitor,
  Tablet,
  CheckCircle2,
  X,
  ExternalLink,
  ShieldCheck,
  Zap,
  ArrowRight
} from 'lucide-react';

interface PWAInstallButtonProps {
  className?: string;
  variant?: 'button' | 'banner' | 'link';
  showText?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  className = '',
  variant = 'button',
  showText = true
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [modalOpen, setModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'android' | 'pc' | 'ios'>('android');
  const [downloading, setDownloading] = useState(false);

  const handleApkDownload = () => {
    setDownloading(true);
    const link = document.createElement('a');
    link.href = '/download/MilePOS-app-debug.apk';
    link.setAttribute('download', 'MilePOS-app-debug.apk');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => setDownloading(false), 2000);
  };

  const handleInstallClick = async () => {
    if (isInstallable) {
      try {
        await install();
      } catch {
        setModalOpen(true);
      }
    } else {
      setModalOpen(true);
    }
  };

  if (variant === 'link') {
    return (
      <>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className={`inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 hover:text-emerald-950 transition-colors cursor-pointer ${className}`}
        >
          <Download className="w-3.5 h-3.5 text-emerald-700" />
          <span>Install App / Download APK</span>
        </button>
        {renderModal()}
      </>
    );
  }

  if (variant === 'banner') {
    return (
      <>
        <div
          onClick={() => setModalOpen(true)}
          className={`p-3.5 rounded-2xl bg-gradient-to-r from-emerald-900 via-[#0B3B24] to-emerald-950 text-white cursor-pointer hover:shadow-md transition-all flex items-center justify-between gap-3 ${className}`}
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5 text-emerald-300" />
            </div>
            <div>
              <div className="text-xs font-black uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                <span>Android APK & PC App Ready</span>
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              </div>
              <div className="text-xs sm:text-sm font-bold text-white">
                Install milemarket on Mobile, PC or Tablet
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1 text-xs font-extrabold bg-white text-[#0B3B24] px-3 py-1.5 rounded-xl shadow-xs shrink-0">
            <span>Install</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </div>
        </div>
        {renderModal()}
      </>
    );
  }

  // Standard Header / Navbar Button
  return (
    <>
      <button
        type="button"
        onClick={() => setModalOpen(true)}
        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-extrabold border shadow-xs bg-emerald-50 text-emerald-950 border-emerald-300 hover:bg-emerald-100 transition-all cursor-pointer min-h-[38px] ${className}`}
        title="Install milemarket Smart Business App (Android APK, PC Desktop & Tablet)"
      >
        <Download className="w-3.5 h-3.5 text-emerald-700" />
        {showText && (
          <span className="hidden sm:inline font-bold">
            Install App / APK
          </span>
        )}
      </button>

      {renderModal()}
    </>
  );

  function renderModal() {
    if (!modalOpen) return null;

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs animate-fade-in">
        <div className="w-full max-w-lg rounded-3xl bg-white shadow-2xl border border-slate-100 text-slate-900 overflow-hidden flex flex-col max-h-[92vh]">
          {/* Modal Header */}
          <div className="bg-gradient-to-r from-emerald-950 via-[#0B3B24] to-emerald-900 p-5 text-white flex items-start justify-between">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center">
                <Zap className="w-6 h-6 text-emerald-300" />
              </div>
              <div>
                <h3 className="text-base sm:text-lg font-black tracking-tight">
                  Install milemarket
                </h3>
                <p className="text-xs text-emerald-200/90 font-medium">
                  Optimized for Mobile Phones, Tablets & Desktop PC
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Device Category Selector Tabs */}
          <div className="grid grid-cols-3 p-1.5 bg-slate-100 border-b border-slate-200 text-xs font-bold">
            <button
              type="button"
              onClick={() => setActiveTab('android')}
              className={`py-2 px-3 rounded-xl flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'android'
                  ? 'bg-white text-emerald-950 shadow-xs font-black'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Smartphone className="w-4 h-4 text-emerald-700" />
              <span>Android (APK)</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('pc')}
              className={`py-2 px-3 rounded-xl flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'pc'
                  ? 'bg-white text-emerald-950 shadow-xs font-black'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Monitor className="w-4 h-4 text-emerald-700" />
              <span>PC / Laptop</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('ios')}
              className={`py-2 px-3 rounded-xl flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'ios'
                  ? 'bg-white text-emerald-950 shadow-xs font-black'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Tablet className="w-4 h-4 text-emerald-700" />
              <span>iPad / iOS</span>
            </button>
          </div>

          {/* Modal Body */}
          <div className="p-5 overflow-y-auto space-y-4 text-xs">
            {/* TAB 1: ANDROID PHONE & TABLET */}
            {activeTab === 'android' && (
              <div className="space-y-4 animate-fade-in">
                {/* Primary APK Direct Download Action */}
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-black text-emerald-950 text-sm flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-700" />
                      <span>Native Android APK Package</span>
                    </span>
                    <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-200/80 text-emerald-900">
                      v1.0.0 · 1.3 MB
                    </span>
                  </div>
                  <p className="text-slate-600 mb-3.5 leading-relaxed">
                    Download the standalone APK directly to install on any Android smartphone, POS handheld terminal, or Android tablet.
                  </p>
                  <button
                    type="button"
                    onClick={handleApkDownload}
                    disabled={downloading}
                    className="w-full py-3 px-4 rounded-xl bg-[#0B3B24] hover:bg-[#072919] text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer"
                  >
                    <Download className={`w-4 h-4 ${downloading ? 'animate-bounce' : ''}`} />
                    <span>{downloading ? 'Starting APK Download...' : 'Download Android APK (Direct File)'}</span>
                  </button>
                </div>

                {/* Sideload & Installation Steps */}
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-2.5">
                  <div className="font-black text-slate-800 text-xs uppercase tracking-wider">
                    Installation Steps on Android:
                  </div>
                  <ol className="list-decimal list-inside space-y-1.5 text-slate-600 font-medium">
                    <li>Tap the <strong className="text-slate-900">Download Android APK</strong> button above.</li>
                    <li>Open the downloaded <code className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-800 font-mono text-[11px]">MilePOS-app-debug.apk</code> file.</li>
                    <li>When prompted by Android, allow installation from your browser (e.g. Chrome).</li>
                    <li>Tap <strong className="text-slate-900">Install</strong>. The app will appear on your home screen and app launcher.</li>
                  </ol>
                </div>

                {/* PWA Alternative */}
                {isInstallable && (
                  <div className="p-3.5 rounded-xl border border-dashed border-emerald-300 bg-white flex items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-slate-900">Or Install via Browser (Instant PWA)</div>
                      <div className="text-[11px] text-slate-500">Adds an instant icon to your Android home screen without APK downloads.</div>
                    </div>
                    <button
                      type="button"
                      onClick={handleInstallClick}
                      className="px-3.5 py-2 rounded-xl bg-emerald-700 text-white font-bold text-xs hover:bg-emerald-800 transition-colors cursor-pointer shrink-0"
                    >
                      Install PWA
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: PC & LAPTOP (Windows, Mac, Linux) */}
            {activeTab === 'pc' && (
              <div className="space-y-4 animate-fade-in">
                <div className="p-4 rounded-2xl bg-blue-50 border border-blue-200">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-black text-blue-950 text-sm flex items-center gap-1.5">
                      <Monitor className="w-4 h-4 text-blue-700" />
                      <span>Desktop Application (Windows / Mac / Linux)</span>
                    </span>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-200 text-blue-900">
                      Standalone Window
                    </span>
                  </div>
                  <p className="text-slate-600 mb-3.5 leading-relaxed">
                    Install milemarket Smart Business as a native desktop application on your PC. It launches in a clean, dedicated window with offline database sync, barcode scanner support, and receipt printer integration.
                  </p>
                  <button
                    type="button"
                    onClick={handleInstallClick}
                    className="w-full py-3 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Install milemarket Desktop App</span>
                  </button>
                </div>

                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-2.5">
                  <div className="font-black text-slate-800 text-xs uppercase tracking-wider">
                    How to Install on PC (Google Chrome or Microsoft Edge):
                  </div>
                  <ol className="list-decimal list-inside space-y-1.5 text-slate-600 font-medium">
                    <li>Look at your browser's address bar (top right).</li>
                    <li>Click the <strong className="text-slate-900">Install App</strong> icon (a computer monitor with a small down arrow).</li>
                    <li>Click <strong className="text-slate-900">Install</strong>. milemarket will be pinned to your Taskbar / Desktop!</li>
                  </ol>
                </div>

                {/* Sideload APK on Windows 11 / BlueStacks note */}
                <div className="p-3.5 rounded-xl bg-slate-100 border border-slate-200 text-slate-600">
                  <div className="font-bold text-slate-800 mb-1">Android Emulator on PC:</div>
                  <p className="leading-relaxed">
                    You can also download the <button type="button" onClick={handleApkDownload} className="text-emerald-700 font-bold underline cursor-pointer">APK file</button> and drag-and-drop it into BlueStacks, LDPlayer, or Windows Subsystem for Android (WSA) on Windows 11.
                  </p>
                </div>
              </div>
            )}

            {/* TAB 3: IPAD & IOS TABLET */}
            {activeTab === 'ios' && (
              <div className="space-y-4 animate-fade-in">
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-black text-amber-950 text-sm flex items-center gap-1.5">
                      <Tablet className="w-4 h-4 text-amber-700" />
                      <span>iPad & iPhone Web App</span>
                    </span>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-200 text-amber-900">
                      Fullscreen POS
                    </span>
                  </div>
                  <p className="text-slate-600 leading-relaxed">
                    Apple iOS and iPadOS support fullscreen standalone web applications directly through Safari with offline cash register and camera scanning support.
                  </p>
                </div>

                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-2.5">
                  <div className="font-black text-slate-800 text-xs uppercase tracking-wider">
                    Safari Instructions for iPad / iPhone:
                  </div>
                  <ol className="list-decimal list-inside space-y-2 text-slate-600 font-medium">
                    <li>Open this URL in <strong className="text-slate-900">Safari</strong> on your iPad or iPhone.</li>
                    <li>Tap the <strong className="text-slate-900">Share</strong> button (the square with an arrow pointing upward).</li>
                    <li>Scroll down and tap <strong className="text-slate-900">Add to Home Screen</strong>.</li>
                    <li>Tap <strong className="text-slate-900">Add</strong> in the top-right corner.</li>
                  </ol>
                </div>
              </div>
            )}
          </div>

          {/* Modal Footer */}
          <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>Full Offline Storage & Cloud Synchronization</span>
            </div>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold text-xs transition-colors cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    );
  }
};
