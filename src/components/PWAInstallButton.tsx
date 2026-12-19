import { useState } from 'react';
import {
  CheckCircle2,
  Download,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton({
  variant = 'header',
}: {
  variant?: 'header' | 'hero' | 'banner';
}) {
  const { canNativePrompt, isInstalled, isIOS, isIOSSafari, isAndroid, triggerNativeInstall } =
    usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);

  if (isInstalled) return null;

  const handleInstallClick = async () => {
    if (canNativePrompt) {
      const accepted = await triggerNativeInstall();
      if (accepted) return;
    }
    setGuideOpen(true);
  };

  if (variant === 'banner' && bannerDismissed) {
    return null;
  }

  return (
    <>
      {variant === 'header' ? (
        <button
          type="button"
          onClick={() => void handleInstallClick()}
          aria-label="Install JK ESPORTS App"
          className="min-h-[44px] px-3 rounded-xl bg-[#141418] border border-orange-500/40 text-orange-300 hover:bg-zinc-800 hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
        >
          <Download className="w-3.5 h-3.5 text-orange-400" />
          <span className="hidden sm:inline">Install App</span>
          <span className="sm:hidden">Install</span>
        </button>
      ) : variant === 'hero' ? (
        <button
          type="button"
          onClick={() => void handleInstallClick()}
          className="flex-1 sm:flex-initial min-h-[48px] px-4 sm:px-5 bg-[#141418] border border-orange-500/60 text-orange-200 font-semibold text-sm rounded-xl hover:bg-zinc-800 hover:border-orange-400 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shadow-sm shadow-orange-500/10"
        >
          <Download className="w-4 h-4 text-orange-400" />
          Install App
        </button>
      ) : (
        <section
          aria-label="Install JK ESPORTS App"
          className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-[#141418] via-zinc-900/90 to-orange-950/30 border border-orange-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-center gap-3.5">
            <img
              src="/pwa-192x192.png"
              alt="JK ESPORTS App Icon"
              width={48}
              height={48}
              className="w-12 h-12 rounded-xl object-cover border border-orange-500/50 shrink-0 shadow-md shadow-red-600/20"
            />
            <div className="space-y-0.5">
              <p className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                <span>Get the JK ESPORTS Mobile App</span>
                <span className="hidden sm:inline-block text-[11px] font-semibold px-2 py-0.5 rounded-md bg-orange-500/15 text-orange-300 border border-orange-500/30">
                  No Play Store Needed
                </span>
              </p>
              <p className="text-xs sm:text-sm text-zinc-400">
                {isIOS
                  ? 'Add to your iPhone Home Screen for full-screen custom rooms & instant ₹ wallet access.'
                  : 'Install directly for full-screen standalone mode, faster room loading & offline match schedule.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleInstallClick()}
              className="flex-1 sm:flex-initial min-h-[44px] px-5 bg-gradient-to-r from-red-600 to-orange-500 text-white font-semibold text-xs sm:text-sm rounded-xl hover:opacity-95 active:scale-[0.99] transition-all inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              Install App
            </button>
            <button
              type="button"
              onClick={() => setBannerDismissed(true)}
              aria-label="Dismiss install banner"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </section>
      )}

      {guideOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
        >
          <div className="w-full sm:max-w-md bg-[#141418] border border-zinc-800 rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 pb-safe space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="w-10 h-1 bg-zinc-700 rounded-full mx-auto sm:hidden" />

            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="JK ESPORTS App Icon"
                  width={48}
                  height={48}
                  className="w-12 h-12 rounded-xl object-cover border border-orange-500/40 shrink-0"
                />
                <div>
                  <h3 id="pwa-install-title" className="font-display text-xl font-bold text-white">
                    Install JK ESPORTS App
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Direct install — no Play Store or App Store download required
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                aria-label="Close install instructions"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-800 shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isIOS ? (
              <div className="p-4 rounded-xl bg-zinc-900 border border-zinc-800 space-y-3 text-sm text-zinc-200">
                <p className="font-semibold text-orange-400 text-xs uppercase tracking-wider">
                  iPhone / iPad (iOS Safari)
                </p>
                {!isIOSSafari && (
                  <p className="text-xs text-amber-300 bg-amber-950/50 border border-amber-700/50 rounded-lg px-3 py-2">
                    Open <strong>jkesports.live</strong> in <strong>Safari</strong> first — Apple only allows Home Screen installation from Safari.
                  </p>
                )}
                <p className="flex items-center gap-2.5">
                  <Share className="w-4 h-4 text-sky-400 shrink-0" />
                  <span>
                    1. Tap the <strong>Share</strong> icon in Safari&apos;s bottom toolbar.
                  </span>
                </p>
                <p className="flex items-center gap-2.5">
                  <PlusSquare className="w-4 h-4 text-orange-400 shrink-0" />
                  <span>
                    2. Scroll down and tap <strong>Add to Home Screen</strong>.
                  </span>
                </p>
                <p className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>
                    3. Tap <strong>Add</strong> in the top-right to launch JK ESPORTS as an app.
                  </span>
                </p>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-zinc-900 border border-zinc-800 space-y-3 text-sm text-zinc-200">
                <p className="font-semibold text-orange-400 text-xs uppercase tracking-wider">
                  {isAndroid ? 'Android Chrome' : 'Chrome / Edge / Desktop'}
                </p>
                <p className="flex items-center gap-2.5">
                  <MoreVertical className="w-4 h-4 text-orange-400 shrink-0" />
                  <span>
                    1. Tap the browser menu (<strong>⋮</strong> top-right or address bar install icon).
                  </span>
                </p>
                <p className="flex items-center gap-2.5">
                  <Smartphone className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>
                    2. Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                  </span>
                </p>
                <p className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-sky-400 shrink-0" />
                  <span>
                    3. Confirm <strong>Install</strong> to add JK ESPORTS to your home screen.
                  </span>
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-red-600 to-orange-500 text-white text-sm font-semibold"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
}
