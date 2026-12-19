import { useCallback, useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform?: string }>;
}

declare global {
  interface Window {
    __jkDeferredInstallPrompt?: BeforeInstallPromptEvent | null;
  }
}

const INSTALL_DISMISSED_KEY = 'jkesports_pwa_install_dismissed_at';
const INSTALL_COMPLETED_KEY = 'jkesports_pwa_installed';
const DISMISS_COOLDOWN_MS = 48 * 60 * 60 * 1000; // 48 hours

function checkIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    (window.navigator as { standalone?: boolean }).standalone === true
  );
}

function readMarkedInstalled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(INSTALL_COMPLETED_KEY) === '1';
  } catch {
    return false;
  }
}

function persistInstalled(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(INSTALL_COMPLETED_KEY, '1');
  } catch {
    // Ignore storage quota/privacy mode failures
  }
}

function readIsDismissed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(INSTALL_DISMISSED_KEY);
    if (!raw) return false;
    const dismissedAt = Number(raw);
    if (!Number.isFinite(dismissedAt)) return false;
    return Date.now() - dismissedAt < DISMISS_COOLDOWN_MS;
  } catch {
    return false;
  }
}

function persistDismissed(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(INSTALL_DISMISSED_KEY, String(Date.now()));
  } catch {
    // Ignore storage quota/privacy mode failures
  }
}

function detectDeviceContext() {
  if (typeof navigator === 'undefined') {
    return { isIOS: false, isIOSSafari: false, isAndroid: false };
  }
  const ua = navigator.userAgent || '';
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isIOSSafari =
    isIOS && /Safari/i.test(ua) && !/CriOS|FxiOS|OPiOS|EdgiOS|DuckDuckGo/i.test(ua);
  const isAndroid = /Android/i.test(ua);
  return { isIOS, isIOSSafari, isAndroid };
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() => {
    if (typeof window !== 'undefined' && window.__jkDeferredInstallPrompt) {
      return window.__jkDeferredInstallPrompt;
    }
    return null;
  });
  const [isInstalled, setIsInstalled] = useState<boolean>(
    () => checkIsStandalone() || readMarkedInstalled()
  );
  const [isDismissed, setIsDismissed] = useState<boolean>(readIsDismissed);
  const [{ isIOS, isIOSSafari, isAndroid }] = useState(detectDeviceContext);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (checkIsStandalone()) {
      persistInstalled();
      setIsInstalled(true);
    }

    if (window.__jkDeferredInstallPrompt) {
      setDeferredPrompt(window.__jkDeferredInstallPrompt);
    }

    const mediaQuery = window.matchMedia('(display-mode: standalone)');
    const handleDisplayChange = () => {
      if (checkIsStandalone()) {
        persistInstalled();
        setIsInstalled(true);
      } else {
        setIsInstalled(readMarkedInstalled());
      }
    };

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      const promptEvt = e as BeforeInstallPromptEvent;
      window.__jkDeferredInstallPrompt = promptEvt;
      setDeferredPrompt(promptEvt);
    };

    const handleAppInstalled = () => {
      window.__jkDeferredInstallPrompt = null;
      setDeferredPrompt(null);
      persistInstalled();
      setIsInstalled(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);
    mediaQuery.addEventListener?.('change', handleDisplayChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
      mediaQuery.removeEventListener?.('change', handleDisplayChange);
    };
  }, []);

  const dismissPrompt = useCallback(() => {
    persistDismissed();
    setIsDismissed(true);
  }, []);

  const triggerNativeInstall = useCallback(async (): Promise<boolean> => {
    const promptEvent =
      deferredPrompt ||
      (typeof window !== 'undefined' ? window.__jkDeferredInstallPrompt : null);
    if (!promptEvent) return false;
    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    if (outcome === 'accepted') {
      if (typeof window !== 'undefined') {
        window.__jkDeferredInstallPrompt = null;
      }
      setDeferredPrompt(null);
      persistInstalled();
      setIsInstalled(true);
      return true;
    }
    return false;
  }, [deferredPrompt]);

  const canNativePrompt = Boolean(
    deferredPrompt || (typeof window !== 'undefined' && window.__jkDeferredInstallPrompt)
  );

  return {
    canNativePrompt,
    isInstalled,
    isDismissed,
    shouldShowPrompt: !isInstalled && !isDismissed && (canNativePrompt || isIOS),
    isIOS,
    isIOSSafari,
    isAndroid,
    dismissPrompt,
    triggerNativeInstall,
  };
}
