import { useEffect, useState } from 'react';

function isStandaloneLaunch(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    (window.navigator as { standalone?: boolean }).standalone === true
  );
}

export function PWASplashScreen() {
  const [visible, setVisible] = useState(() => {
    if (typeof window === 'undefined') return false;
    if (!isStandaloneLaunch()) return false;
    try {
      return !sessionStorage.getItem('jk_pwa_splash_shown');
    } catch {
      return false;
    }
  });
  const [fading, setFading] = useState(false);

  useEffect(() => {
    if (!visible) return;
    try {
      sessionStorage.setItem('jk_pwa_splash_shown', '1');
    } catch {
      // Ignore storage errors
    }

    const fadeTimer = window.setTimeout(() => setFading(true), 320);
    const hideTimer = window.setTimeout(() => setVisible(false), 580);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(hideTimer);
    };
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      className={`fixed inset-0 z-[100] bg-[#09090B] flex flex-col items-center justify-center gap-4 transition-opacity duration-250 pointer-events-none ${
        fading ? 'opacity-0' : 'opacity-100'
      }`}
    >
      <img
        src="/pwa-192x192.png"
        alt=""
        width={96}
        height={96}
        className="w-24 h-24 rounded-2xl object-cover border border-orange-500/60 shadow-2xl shadow-red-600/30"
      />
      <div className="text-center space-y-1">
        <p className="font-display text-3xl font-extrabold tracking-wider text-white">
          <span className="text-orange-500">JK</span> ESPORTS
        </p>
        <p className="text-xs font-medium tracking-widest uppercase text-zinc-400">
          Free Fire India Arena
        </p>
      </div>
    </div>
  );
}
