import React from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { RefreshCw, X } from 'lucide-react';

export const ServiceWorkerUpdateBanner: React.FC = () => {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegistered(r: ServiceWorkerRegistration | undefined) {
      console.log('SW Registered:', r);
    },
    onRegisterError(error: any) {
      console.log('SW registration error', error);
    },
  });

  if (!needRefresh) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex items-center gap-3.5 rounded-2xl bg-gradient-to-r from-emerald-950 via-[#0B3B24] to-emerald-900 px-5 py-4 text-white shadow-2xl border border-emerald-500/30 animate-slide-up max-w-md">
      <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center shrink-0">
        <RefreshCw className="w-5 h-5 text-emerald-300 animate-spin" />
      </div>
      <div className="flex-1">
        <div className="text-xs font-black uppercase tracking-wider text-emerald-300">
          App Update Available
        </div>
        <div className="text-xs sm:text-sm font-bold text-white">
          A new version of milemarket is ready with latest cached assets.
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => updateServiceWorker(true)}
          className="rounded-xl bg-emerald-500 hover:bg-emerald-600 px-3.5 py-2 text-xs font-black text-white shadow-md transition cursor-pointer"
        >
          Update
        </button>
        <button
          type="button"
          onClick={() => setNeedRefresh(false)}
          className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition cursor-pointer"
          title="Dismiss"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
