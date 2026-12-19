import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { registerSW } from 'virtual:pwa-register';

export function PWAUpdatePrompt() {
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }

    if (!import.meta.env.PROD) {
      navigator.serviceWorker
        .getRegistrations()
        .then((registrations) => {
          for (const reg of registrations) {
            if (reg.active?.scriptURL?.includes('dev-sw.js') || reg.installing?.scriptURL?.includes('dev-sw.js')) {
              void reg.unregister();
            }
          }
        })
        .catch(() => undefined);
      return;
    }

    let updateInterval: number | undefined;
    let swRegistration: ServiceWorkerRegistration | undefined;
    let refreshing = false;
    const hadController = Boolean(navigator.serviceWorker.controller);

    const handleControllerChange = () => {
      if (!hadController || refreshing) return;
      refreshing = true;
      window.location.reload();
    };

    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);

    const updateSW = registerSW({
      immediate: true,
      onRegisteredSW(_swUrl, registration) {
        swRegistration = registration;
        if (registration) {
          // Check for new versions every 5 minutes and whenever app returns to foreground
          updateInterval = window.setInterval(() => {
            if (navigator.onLine) {
              void registration.update();
            }
          }, 5 * 60 * 1000);
        }
      },
      onNeedRefresh() {
        setUpdating(true);
        void updateSW(true);
      },
      onRegisterError(err) {
        console.warn('Service worker registration notice:', err);
      },
    });

    const handleVisibilityOrOnline = () => {
      if (document.visibilityState === 'visible' && navigator.onLine && swRegistration) {
        void swRegistration.update();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityOrOnline);
    window.addEventListener('online', handleVisibilityOrOnline);

    return () => {
      if (updateInterval) window.clearInterval(updateInterval);
      document.removeEventListener('visibilitychange', handleVisibilityOrOnline);
      window.removeEventListener('online', handleVisibilityOrOnline);
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
    };
  }, []);

  if (!updating) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 md:bottom-5 left-4 sm:left-auto right-4 z-50 flex items-center gap-2.5 rounded-xl bg-[#141418] border border-orange-500/60 px-4 py-2.5 text-xs font-semibold text-orange-200 shadow-xl shadow-black/60"
    >
      <RefreshCw className="w-3.5 h-3.5 text-orange-400 animate-spin shrink-0" />
      <span>Updating JK ESPORTS to the latest version...</span>
    </div>
  );
}
