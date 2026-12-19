import { useState } from 'react';
import { Download, PlusSquare, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const {
    canNativePrompt,
    isInstalled,
    shouldShowPrompt,
    isIOS,
    isIOSSafari,
    dismissPrompt,
    triggerNativeInstall,
  } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  if (isInstalled || (!shouldShowPrompt && !guideOpen)) return null;

  const handleInstallClick = async () => {
    if (canNativePrompt) {
      await triggerNativeInstall();
      return;
    }
    if (isIOS) {
      setGuideOpen(true);
    }
  };

  return (
    <>
      {shouldShowPrompt && (
        <div
          role="region"
          aria-label="Install JK ESPORTS App"
          className="fixed bottom-20 md:bottom-5 right-3 sm:right-5 z-40 flex items-center gap-1 rounded-full bg-[#141418]/95 backdrop-blur-md border border-orange-500/45 shadow-lg shadow-black/50 p-1 pl-2 pr-1.5 animate-jk-in"
        >
          <button
            type="button"
            onClick={() => void handleInstallClick()}
            className="flex items-center gap-2 min-h-[36px] pr-2 text-xs font-semibold text-white hover:text-orange-200 transition-colors whitespace-nowrap"
          >
            <img
              src="/pwa-192x192.png"
              alt=""
              width={24}
              height={24}
              className="w-6 h-6 rounded-full object-cover border border-orange-500/40 shrink-0"
            />
            <Download className="w-3.5 h-3.5 text-orange-400 shrink-0" />
            <span>Install App</span>
          </button>

          <button
            type="button"
            onClick={dismissPrompt}
            aria-label="Dismiss install prompt"
            className="w-7 h-7 flex items-center justify-center rounded-full text-zinc-400 hover:text-white hover:bg-zinc-800/90 transition-colors shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {guideOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setGuideOpen(false);
          }}
        >
          <div className="w-full sm:max-w-sm bg-[#141418] border border-zinc-800 rounded-t-3xl sm:rounded-2xl p-5 pb-safe space-y-4">
            <div className="w-10 h-1 bg-zinc-700 rounded-full mx-auto sm:hidden" />

            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="JK ESPORTS App Icon"
                  width={44}
                  height={44}
                  className="w-11 h-11 rounded-xl object-cover border border-orange-500/40 shrink-0"
                />
                <div>
                  <h3 id="pwa-install-title" className="font-display text-lg font-bold text-white">
                    Add to Home Screen
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Install JK ESPORTS on your iPhone or iPad
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                aria-label="Close install instructions"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-800 shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 rounded-xl bg-zinc-900 border border-zinc-800 space-y-3 text-sm text-zinc-200">
              {!isIOSSafari && (
                <p className="text-xs text-amber-300 bg-amber-950/50 border border-amber-700/50 rounded-lg px-3 py-2">
                  Open <strong>jkesports.live</strong> in <strong>Safari</strong> first — Apple only allows Home Screen install from Safari.
                </p>
              )}
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 w-6 h-6 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center shrink-0">
                  <Share className="w-3.5 h-3.5 text-sky-400" />
                </span>
                <p className="leading-snug">
                  1. Tap <strong>Share</strong> (square with arrow icon) in Safari.
                </p>
              </div>
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 w-6 h-6 rounded-lg bg-orange-500/15 border border-orange-500/30 flex items-center justify-center shrink-0">
                  <PlusSquare className="w-3.5 h-3.5 text-orange-400" />
                </span>
                <p className="leading-snug">
                  2. Tap <strong>Add to Home Screen</strong> &rarr; <strong>Add</strong>.
                </p>
              </div>
            </div>

            <p className="text-[11px] text-zinc-400 leading-snug">
              Note: iOS keeps Home Screen app storage separate from Safari, so sign in once inside the installed app and you&apos;ll stay logged in automatically.
            </p>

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
