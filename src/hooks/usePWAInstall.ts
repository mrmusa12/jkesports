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

function checkIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    (window.navigator as { standalone?: boolean }).standalone === true
  );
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
  const [isInstalled, setIsInstalled] = useState<boolean>(checkIsStandalone);
  const [{ isIOS, isIOSSafari, isAndroid }] = useState(detectDeviceContext);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (window.__jkDeferredInstallPrompt) {
      setDeferredPrompt(window.__jkDeferredInstallPrompt);
    }

    const mediaQuery = window.matchMedia('(display-mode: standalone)');
    const handleDisplayChange = () => setIsInstalled(checkIsStandalone());

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      const promptEvt = e as BeforeInstallPromptEvent;
      window.__jkDeferredInstallPrompt = promptEvt;
      setDeferredPrompt(promptEvt);
    };

    const handleAppInstalled = () => {
      window.__jkDeferredInstallPrompt = null;
      setDeferredPrompt(null);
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
      setIsInstalled(true);
      return true;
    }
    return false;
  }, [deferredPrompt]);

  return {
    canNativePrompt: Boolean(
      deferredPrompt || (typeof window !== 'undefined' && window.__jkDeferredInstallPrompt)
    ),
    isInstalled,
    isIOS,
    isIOSSafari,
    isAndroid,
    triggerNativeInstall,
  };
}
