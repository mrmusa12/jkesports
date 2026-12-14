import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  onIdTokenChanged,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import { Timestamp } from 'firebase/firestore';
import { ADMIN_BOOTSTRAP_EMAIL, DEFAULT_SETTINGS } from '../lib/constants';
import { auth, googleAuthProvider } from '../lib/firebase';
import { ensureUserProfile } from '../services/firestoreService';
import {
  exportLocalUserFinancialRecords,
  getClientSessionId,
  getCurrentUser,
  getPlatformSettings,
  getUserNotifications,
  setAdminTokenSession,
  setSessionUid,
  syncAuthenticatedAdminProfile,
  upsertGoogleUserLocal,
} from '../services/localDatabase';
import type {
  AppNotification,
  PlatformSettings,
  PlayerLevelName,
  UserProfile,
} from '../types';

interface AuthContextValue {
  authReady: boolean;
  profile: UserProfile | null;
  isAdmin: boolean;
  adminPasswordConfigured: boolean;
  adminFixedEmail: string;
  adminToken: string | null;
  settings: PlatformSettings;
  notifications: AppNotification[];
  unreadCount: number;
  latestLiveNotification: AppNotification | null;
  dismissLiveNotification: () => void;
  authModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;
  loginWithGoogle: () => Promise<UserProfile>;
  loginAsAdmin: (email: string, password: string) => Promise<void>;
  claimAdmin: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  refreshSettings: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  setProfileDirect: (p: UserProfile) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const adminTokenRef = useRef<string | null>(null);
  adminTokenRef.current = adminToken;

  const [adminPasswordConfigured, setAdminPasswordConfigured] = useState(true);
  const [adminFixedEmail, setAdminFixedEmail] = useState(ADMIN_BOOTSTRAP_EMAIL);
  const [settings, setSettings] = useState<PlatformSettings>({
    ...DEFAULT_SETTINGS,
    updatedAt: Timestamp.now(),
  });
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [latestLiveNotification, setLatestLiveNotification] = useState<AppNotification | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const migratedUidsRef = useRef<Set<string>>(new Set());

  const dismissLiveNotification = useCallback(() => {
    setLatestLiveNotification(null);
  }, []);

  const refreshSettings = useCallback(async () => {
    const s = await getPlatformSettings();
    setSettings(s);
  }, []);

  const refreshAdminStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/status');
      if (res.ok) {
        const data = (await res.json()) as {
          fixedEmail?: string;
          hasPasswordConfigured?: boolean;
        };
        if (data.fixedEmail) setAdminFixedEmail(data.fixedEmail);
        setAdminPasswordConfigured(Boolean(data.hasPasswordConfigured));
      }
    } catch {
      // Fallback safely if server unreachable
    }
  }, []);

  const refreshNotifications = useCallback(async () => {
    const current = await getCurrentUser();
    if (!current) {
      setNotifications([]);
      return;
    }
    const list = await getUserNotifications(current.uid);
    setNotifications(list);
  }, []);

  const refreshProfile = useCallback(async () => {
    const current = await getCurrentUser();
    if (current?.role === 'admin' && !adminTokenRef.current) {
      setAdminTokenSession(null);
      setSessionUid(null);
      setProfile(null);
      setNotifications([]);
      return;
    }

    if (auth.currentUser && !adminTokenRef.current) {
      try {
        const idToken = await auth.currentUser.getIdToken();
        const sessionId = getClientSessionId();
        const syncRes = await fetch('/api/users/sync', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ sessionId }),
        });
        if (syncRes.status === 403) {
          const errPayload = (await syncRes.json().catch(() => ({}))) as { revoked?: boolean };
          if (errPayload.revoked) {
            setSessionUid(null);
            setProfile(null);
            setNotifications([]);
            await signOut(auth).catch(() => undefined);
            return;
          }
        }
        if (syncRes.ok) {
          const payload = (await syncRes.json()) as {
            user?: {
              uid: string;
              displayName?: string;
              email?: string;
              photoURL?: string;
              role?: 'user' | 'admin';
              isBanned?: boolean;
              banReason?: string;
              ffUid?: string;
              mobileNumber?: string;
              upiId?: string;
              walletBalance?: number;
              totalDeposits?: number;
              totalWinnings?: number;
              totalSpent?: number;
              verifiedMatches?: number;
              verifiedKills?: number;
              playerLevel?: PlayerLevelName;
              highestLevelUnlocked?: PlayerLevelName;
              referralCode?: string;
              createdAtMs?: number;
            };
          };
          if (payload.user) {
            const refreshed = await upsertGoogleUserLocal({
              ...payload.user,
              authoritativeServer: true,
              updatedAtMs: Date.now(),
            });
            setProfile(refreshed);
            setNotifications(await getUserNotifications(refreshed.uid));
            return;
          }
        }
      } catch {
        // Fallback smoothly to cached local profile
      }
    }

    setProfile(current);
    if (current) {
      const list = await getUserNotifications(current.uid);
      setNotifications(list);
    } else {
      setNotifications([]);
    }
  }, []);

  const syncFirebaseUserToApp = useCallback(
    async (fbUser: FirebaseUser, referralCode?: string): Promise<UserProfile> => {
      let fsProfile: UserProfile | null = null;
      try {
        const res = await ensureUserProfile(fbUser, 'google');
        fsProfile = res.profile;
      } catch {
        // Fallback smoothly to backend + local sync if Firestore temporarily offline
      }

      type ServerSyncedUser = Partial<{
        uid: string;
        displayName: string;
        email: string;
        photoURL: string;
        role: 'user' | 'admin';
        isBanned: boolean;
        banReason: string;
        ffUid: string;
        mobileNumber: string;
        upiId: string;
        walletBalance: number;
        totalDeposits: number;
        totalWinnings: number;
        totalSpent: number;
        verifiedMatches: number;
        verifiedKills: number;
        playerLevel: PlayerLevelName;
        highestLevelUnlocked: PlayerLevelName;
        referralCode: string;
        createdAtMs: number;
        updatedAtMs: number;
      }>;

      let serverUser: ServerSyncedUser | null = null;
      const sessionId = getClientSessionId();

      try {
        const idToken = await fbUser.getIdToken();

        // One-time non-destructive migration of local financial history onto persistent backend
        if (!migratedUidsRef.current.has(fbUser.uid)) {
          migratedUidsRef.current.add(fbUser.uid);
          const migFlagKey = `jkesports_migrated_v1_${fbUser.uid}`;
          if (typeof localStorage === 'undefined' || !localStorage.getItem(migFlagKey)) {
            const localFin = exportLocalUserFinancialRecords(fbUser.uid);
            if (
              localFin.deposits.length > 0 ||
              localFin.withdrawals.length > 0 ||
              localFin.transactions.length > 0
            ) {
              await fetch('/api/sync/migrate-local', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${idToken}`,
                },
                body: JSON.stringify(localFin),
              }).catch(() => undefined);
            }
            if (typeof localStorage !== 'undefined') {
              localStorage.setItem(migFlagKey, '1');
            }
          }
        }

        const syncRes = await fetch('/api/users/sync', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            sessionId,
            displayName: fsProfile?.displayName || fbUser.displayName || '',
            ffUid: fsProfile?.ffUid,
            mobileNumber: fsProfile?.mobileNumber,
            upiId: fsProfile?.upiId,
          }),
        });
        if (syncRes.status === 403) {
          const errPayload = (await syncRes.json().catch(() => ({}))) as {
            revoked?: boolean;
            error?: string;
          };
          if (errPayload.revoked) {
            setSessionUid(null);
            setProfile(null);
            await signOut(auth).catch(() => undefined);
            throw new Error(errPayload.error || 'Session revoked. Please sign in again.');
          }
        }
        if (syncRes.ok) {
          const payload = (await syncRes.json()) as { user?: ServerSyncedUser };
          if (payload.user) serverUser = payload.user;
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes('revoked')) {
          throw err;
        }
      }

      const synced = await upsertGoogleUserLocal({
        uid: fbUser.uid,
        displayName:
          fsProfile?.displayName ||
          serverUser?.displayName ||
          fbUser.displayName ||
          fbUser.email?.split('@')[0] ||
          'FF Player',
        email: fbUser.email || serverUser?.email || fsProfile?.email || '',
        photoURL: fbUser.photoURL || serverUser?.photoURL || fsProfile?.photoURL || '',
        role:
          fsProfile?.role === 'admin' || serverUser?.role === 'admin' ? 'admin' : 'user',
        isBanned: Boolean(fsProfile?.isBanned || serverUser?.isBanned),
        banReason: fsProfile?.banReason || serverUser?.banReason || '',
        ffUid: serverUser?.ffUid || fsProfile?.ffUid || '',
        mobileNumber: serverUser?.mobileNumber || fsProfile?.mobileNumber || '',
        upiId: serverUser?.upiId || fsProfile?.upiId || '',
        walletBalance: serverUser
          ? serverUser.walletBalance ?? 0
          : fsProfile?.walletBalance || 0,
        totalDeposits: serverUser
          ? serverUser.totalDeposits ?? 0
          : fsProfile?.totalDeposits || 0,
        totalWinnings: serverUser
          ? serverUser.totalWinnings ?? 0
          : fsProfile?.totalWinnings || 0,
        totalSpent: serverUser ? serverUser.totalSpent ?? 0 : fsProfile?.totalSpent || 0,
        verifiedMatches: serverUser?.verifiedMatches ?? 0,
        verifiedKills: serverUser?.verifiedKills ?? 0,
        playerLevel: serverUser?.playerLevel,
        highestLevelUnlocked: serverUser?.highestLevelUnlocked,
        authoritativeServer: Boolean(serverUser),
        referralCode: serverUser?.referralCode || fsProfile?.referralCode,
        referralToApply: referralCode,
        createdAtMs:
          fsProfile?.createdAt?.toMillis?.() ||
          serverUser?.createdAtMs ||
          Date.now(),
        updatedAtMs: Date.now(),
      });

      setProfile(synced);
      setNotifications(await getUserNotifications(synced.uid));
      return synced;
    },
    []
  );

  // Persistent Auth Lifecycle + Background Return Refresh (never drops session on app minimize)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const ref = new URLSearchParams(window.location.search).get('ref');
      if (ref && ref.trim()) {
        sessionStorage.setItem('jkesports_pending_ref', ref.trim().toUpperCase());
      }
    }

    let unsubscribe: (() => void) | undefined;
    let initialResolved = false;

    void (async () => {
      await Promise.all([refreshSettings(), refreshProfile(), refreshAdminStatus()]);
      if (typeof auth.authStateReady === 'function') {
        await auth.authStateReady().catch(() => undefined);
      }

      unsubscribe = onIdTokenChanged(auth, async (fbUser) => {
        try {
          if (fbUser && !adminTokenRef.current) {
            const pendingRef =
              typeof sessionStorage !== 'undefined'
                ? sessionStorage.getItem('jkesports_pending_ref') || ''
                : '';
            await syncFirebaseUserToApp(fbUser, pendingRef);
            if (typeof sessionStorage !== 'undefined' && pendingRef) {
              sessionStorage.removeItem('jkesports_pending_ref');
            }
          }
        } catch {
          // Preserve cached session seamlessly if offline/transient network hiccup
        } finally {
          if (!initialResolved) {
            initialResolved = true;
            setAuthReady(true);
          }
        }
      });

      setTimeout(() => {
        if (!initialResolved) {
          initialResolved = true;
          setAuthReady(true);
        }
      }, 1500);
    })();

    const handleResume = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        if (auth.currentUser && !adminTokenRef.current) {
          void refreshProfile();
        }
      }
    };
    window.addEventListener('visibilitychange', handleResume);
    window.addEventListener('focus', handleResume);

    return () => {
      unsubscribe?.();
      window.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('focus', handleResume);
    };
  }, [refreshAdminStatus, refreshProfile, refreshSettings, syncFirebaseUserToApp]);

  // Real-Time Server-Sent Events (SSE) Notifications Stream (only real backend events)
  useEffect(() => {
    if (!authReady || !profile || typeof window === 'undefined' || typeof EventSource === 'undefined') {
      return;
    }

    let es: EventSource | null = null;
    let closed = false;
    let dismissTimer: number | undefined;

    void (async () => {
      const token =
        profile.role === 'admin' && adminToken
          ? adminToken
          : await auth.currentUser?.getIdToken().catch(() => null);
      if (!token || closed) return;

      es = new EventSource(`/api/notifications/stream?token=${encodeURIComponent(token)}`);
      es.addEventListener('notification', (event) => {
        try {
          const raw = JSON.parse((event as MessageEvent).data) as {
            id: string;
            userId: string;
            title: string;
            message: string;
            category: AppNotification['category'];
            isRead: boolean;
            createdAtMs: number;
          };
          const incoming: AppNotification = {
            id: raw.id,
            userId: raw.userId,
            title: raw.title,
            message: raw.message,
            category: raw.category,
            isRead: Boolean(raw.isRead),
            createdAt: Timestamp.fromMillis(raw.createdAtMs || Date.now()),
          };
          setNotifications((prev) => {
            if (prev.some((n) => n.id === incoming.id)) return prev;
            return [incoming, ...prev].slice(0, 80);
          });
          setLatestLiveNotification(incoming);
          if (dismissTimer) window.clearTimeout(dismissTimer);
          dismissTimer = window.setTimeout(() => setLatestLiveNotification(null), 6500);
          if (incoming.category === 'wallet') {
            void refreshProfile();
          }
        } catch {
          // Ignore malformed event payloads
        }
      });
    })();

    return () => {
      closed = true;
      es?.close();
      if (dismissTimer) window.clearTimeout(dismissTimer);
    };
  }, [authReady, profile?.uid, profile?.role, adminToken, refreshProfile]);

  const loginWithGoogle = useCallback(async (): Promise<UserProfile> => {
    const pendingRef =
      typeof sessionStorage !== 'undefined'
        ? sessionStorage.getItem('jkesports_pending_ref') || ''
        : '';

    let fbUser: FirebaseUser;
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      fbUser = cred.user;
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        throw new Error('Google sign-in was cancelled. Tap Continue with Google to try again.');
      }
      if (code === 'auth/popup-blocked') {
        throw new Error('Sign-in popup was blocked by your browser. Please allow popups and retry.');
      }
      throw new Error(err instanceof Error ? err.message : 'Google sign-in failed.');
    }

    setAdminToken(null);
    setAdminTokenSession(null);
    const synced = await syncFirebaseUserToApp(fbUser, pendingRef);
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem('jkesports_pending_ref');
    }
    setAuthModalOpen(false);
    return synced;
  }, [syncFirebaseUserToApp]);

  const loginAsAdmin = useCallback(async (email: string, password: string) => {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const data = (await res.json()) as { token?: string; email?: string; error?: string };
    if (!res.ok || !data.token || !data.email) {
      throw new Error(data.error || 'Invalid admin credentials.');
    }

    const user = await syncAuthenticatedAdminProfile(data.email);
    setAdminToken(data.token);
    setAdminTokenSession(data.token);
    setAdminPasswordConfigured(true);
    setProfile(user);
    setNotifications(await getUserNotifications(user.uid));
    setAuthModalOpen(false);
  }, []);

  const claimAdmin = useCallback(async (email: string, password: string) => {
    const res = await fetch('/api/admin/claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const data = (await res.json()) as { token?: string; email?: string; error?: string };
    if (!res.ok || !data.token || !data.email) {
      throw new Error(data.error || 'Could not set admin password.');
    }

    const user = await syncAuthenticatedAdminProfile(data.email);
    setAdminToken(data.token);
    setAdminTokenSession(data.token);
    setAdminPasswordConfigured(true);
    setProfile(user);
    setNotifications(await getUserNotifications(user.uid));
    setAuthModalOpen(false);
  }, []);

  const logout = useCallback(async () => {
    setAdminToken(null);
    setAdminTokenSession(null);
    setSessionUid(null);
    setProfile(null);
    setNotifications([]);
    setLatestLiveNotification(null);
    await signOut(auth).catch(() => undefined);
  }, []);

  const isAdmin = Boolean(profile?.role === 'admin' && adminToken);
  const unreadCount = isAdmin
    ? notifications.filter((n) => !n.isRead).length
    : notifications.filter((n) => !n.isRead && n.userId !== 'ALL').length;

  return (
    <AuthContext.Provider
      value={{
        authReady,
        profile,
        isAdmin,
        adminPasswordConfigured,
        adminFixedEmail,
        adminToken,
        settings,
        notifications,
        unreadCount,
        latestLiveNotification,
        dismissLiveNotification,
        authModalOpen,
        setAuthModalOpen,
        loginWithGoogle,
        loginAsAdmin,
        claimAdmin,
        logout,
        refreshProfile,
        refreshSettings,
        refreshNotifications,
        setProfileDirect: setProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
