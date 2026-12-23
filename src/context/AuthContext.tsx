import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  getRedirectResult,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  onIdTokenChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import { Timestamp } from 'firebase/firestore';
import {
  detectFirebaseAuthProvider,
  MIN_PASSWORD_LENGTH,
  normalizeEmail,
  validateEmailLoginInput,
  validateEmailSignupInput,
  validatePasswordResetEmail,
} from '../lib/authValidation';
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
  authError: string | null;
  clearAuthError: () => void;
  loginWithGoogle: () => Promise<UserProfile>;
  loginWithEmail: (email: string, password: string) => Promise<UserProfile>;
  registerWithEmail: (email: string, password: string, displayName: string) => Promise<UserProfile>;
  sendPasswordReset: (email: string) => Promise<void>;
  loginAsAdmin: (email: string, password: string) => Promise<void>;
  claimAdmin: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  refreshSettings: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  setProfileDirect: (p: UserProfile) => void;
}

function getPendingReferralCode(): string {
  try {
    const s = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('jkesports_pending_ref') : '';
    const l = typeof localStorage !== 'undefined' ? localStorage.getItem('jkesports_pending_ref') : '';
    return (s || l || '').trim().toUpperCase();
  } catch {
    return '';
  }
}

function savePendingReferralCode(code: string): void {
  const clean = code.trim().toUpperCase();
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.setItem('jkesports_pending_ref', clean);
    if (typeof localStorage !== 'undefined') localStorage.setItem('jkesports_pending_ref', clean);
  } catch {
    // Ignore storage restriction
  }
}

function clearPendingReferralCode(): void {
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem('jkesports_pending_ref');
    if (typeof localStorage !== 'undefined') localStorage.removeItem('jkesports_pending_ref');
  } catch {
    // Ignore storage restriction
  }
}

function formatGoogleAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  const hostname =
    typeof window !== 'undefined' && window.location?.hostname
      ? window.location.hostname
      : 'this domain';

  if (code === 'auth/unauthorized-domain') {
    const activeProject = auth?.app?.options?.projectId || 'your active Firebase project';
    return `Google sign-in is not authorized for "${hostname}" in Firebase project "${activeProject}". Add "${hostname}" under Firebase Console → Authentication → Settings → Authorized domains for "${activeProject}".`;
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Google sign-in was cancelled. Tap Continue with Google to try again.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Sign-in popup was blocked by your browser. Redirecting to Google Sign-In...';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error while connecting to Google Sign-In. Check your internet connection or disable strict ad-blockers and retry.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Google sign-in provider is disabled in Firebase Console. Enable Google under Authentication → Sign-in method.';
  }
  if (code === 'auth/user-disabled') {
    return 'This Google account has been disabled.';
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return 'An account already exists with the same email under a different sign-in method.';
  }
  return err instanceof Error ? err.message : 'Google sign-in failed.';
}

function formatEmailAuthError(err: unknown, fallback: string): string {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
      return 'Incorrect email or password. Please check and try again.';
    case 'auth/user-not-found':
      return 'No account found with this email. Tap Sign Up to create an account.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Please log in or use Forgot Password.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/missing-password':
      return 'Please enter your password.';
    case 'auth/weak-password':
      return `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`;
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes and try again.';
    case 'auth/network-request-failed':
      return 'Network error. Check your internet connection and retry.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Contact support.';
    case 'auth/operation-not-allowed':
      return 'Email/password sign-in is not enabled yet in Firebase Console. Enable Email/Password under Authentication → Sign-in method.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized in Firebase Authentication settings.';
    default:
      return err instanceof Error ? err.message : fallback;
  }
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
  const [authError, setAuthError] = useState<string | null>(null);
  const migratedUidsRef = useRef<Set<string>>(new Set());
  const syncInFlightRef = useRef<{ uid: string; promise: Promise<UserProfile> } | null>(null);
  const suppressAuthSyncRef = useRef(false);

  const clearAuthError = useCallback(() => setAuthError(null), []);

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
    async (
      fbUser: FirebaseUser,
      referralCode?: string,
      authProviderOverride?: 'google' | 'mobile' | 'email',
      displayNameOverride?: string
    ): Promise<UserProfile> => {
      if (syncInFlightRef.current && syncInFlightRef.current.uid === fbUser.uid) {
        return syncInFlightRef.current.promise;
      }
      const detectedProvider =
        authProviderOverride ||
        detectFirebaseAuthProvider((fbUser.providerData || []).map((p) => p?.providerId));
      const cleanNameOverride = (displayNameOverride || '').trim().slice(0, 60);

      const runPromise = (async (): Promise<UserProfile> => {
        let fsProfile: UserProfile | null = null;
      try {
        const res = await ensureUserProfile(fbUser, detectedProvider);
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
            displayName: cleanNameOverride || fsProfile?.displayName || fbUser.displayName || '',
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
        } else {
          console.warn(`Backend user sync returned status ${syncRes.status}`);
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes('revoked')) {
          throw err;
        }
        console.warn('Backend user sync notice:', err);
      }

      const synced = await upsertGoogleUserLocal({
        uid: fbUser.uid,
        displayName:
          cleanNameOverride ||
          fsProfile?.displayName ||
          serverUser?.displayName ||
          fbUser.displayName ||
          fbUser.email?.split('@')[0] ||
          'FF Player',
        email: fbUser.email || serverUser?.email || fsProfile?.email || '',
        photoURL: fbUser.photoURL || serverUser?.photoURL || fsProfile?.photoURL || '',
        authProvider: detectedProvider,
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
      })();

      syncInFlightRef.current = { uid: fbUser.uid, promise: runPromise };
      try {
        return await runPromise;
      } finally {
        if (syncInFlightRef.current?.promise === runPromise) {
          syncInFlightRef.current = null;
        }
      }
    },
    []
  );

  // Persistent Auth Lifecycle + Redirect Result + Background Return Refresh
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const ref = new URLSearchParams(window.location.search).get('ref');
      if (ref && ref.trim()) {
        savePendingReferralCode(ref);
      }
    }

    let unsubscribe: (() => void) | undefined;
    let initialResolved = false;

    void (async () => {
      await Promise.all([refreshSettings(), refreshProfile(), refreshAdminStatus()]);
      if (typeof auth.authStateReady === 'function') {
        await auth.authStateReady().catch(() => undefined);
      }

      try {
        const redirectResult = await getRedirectResult(auth);
        if (redirectResult?.user && !adminTokenRef.current) {
          const pendingRef = getPendingReferralCode();
          setAdminToken(null);
          setAdminTokenSession(null);
          await syncFirebaseUserToApp(redirectResult.user, pendingRef);
          if (pendingRef) clearPendingReferralCode();
          setAuthError(null);
          setAuthModalOpen(false);
        }
      } catch (err) {
        const friendly = formatGoogleAuthError(err);
        console.error('Firebase redirect sign-in error:', err);
        setAuthError(friendly);
        setAuthModalOpen(true);
      }

      unsubscribe = onIdTokenChanged(auth, async (fbUser) => {
        try {
          if (suppressAuthSyncRef.current) {
            return;
          }
          if (fbUser && !adminTokenRef.current) {
            const pendingRef = getPendingReferralCode();
            await syncFirebaseUserToApp(fbUser, pendingRef);
            if (pendingRef) clearPendingReferralCode();
          } else if (!fbUser && !adminTokenRef.current && initialResolved) {
            setSessionUid(null);
            setProfile(null);
            setNotifications([]);
          }
        } catch (err) {
          console.warn('Auth state sync notice:', err);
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
    const pendingRef = getPendingReferralCode();
    setAuthError(null);

    let fbUser: FirebaseUser;
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      fbUser = cred.user;
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-blocked') {
        // Fallback seamlessly to full-page redirect on browsers blocking popups
        await signInWithRedirect(auth, googleAuthProvider);
        throw new Error('Redirecting to Google Sign-In...');
      }
      const friendly = formatGoogleAuthError(err);
      if (code === 'auth/unauthorized-domain') {
        console.error('Firebase Auth unauthorized domain error:', {
          hostname: typeof window !== 'undefined' ? window.location.hostname : '',
          authDomain: auth.app.options.authDomain,
          projectId: auth.app.options.projectId,
        });
      }
      setAuthError(friendly);
      throw new Error(friendly);
    }

    setAdminToken(null);
    setAdminTokenSession(null);
    const synced = await syncFirebaseUserToApp(fbUser, pendingRef);
    clearPendingReferralCode();
    setAuthError(null);
    setAuthModalOpen(false);
    return synced;
  }, [syncFirebaseUserToApp]);

  const loginWithEmail = useCallback(async (email: string, password: string): Promise<UserProfile> => {
    setAuthError(null);
    const validationError = validateEmailLoginInput(email, password);
    if (validationError) {
      setAuthError(validationError);
      throw new Error(validationError);
    }
    const cleanEmail = normalizeEmail(email);
    let credential;
    suppressAuthSyncRef.current = true;
    try {
      credential = await signInWithEmailAndPassword(auth, cleanEmail, password);
      setAdminToken(null);
      setAdminTokenSession(null);
      const user = await syncFirebaseUserToApp(credential.user, getPendingReferralCode(), 'email');
      clearPendingReferralCode();
      setAuthModalOpen(false);
      return user;
    } catch (err) {
      const msg = formatEmailAuthError(err, 'Could not sign in with email and password.');
      setAuthError(msg);
      throw new Error(msg);
    } finally {
      suppressAuthSyncRef.current = false;
    }
  }, [syncFirebaseUserToApp]);

  const registerWithEmail = useCallback(async (email: string, password: string, displayName: string): Promise<UserProfile> => {
    setAuthError(null);
    const validationError = validateEmailSignupInput({
      fullName: displayName,
      email,
      password,
      confirmPassword: password,
    });
    if (validationError) {
      setAuthError(validationError);
      throw new Error(validationError);
    }
    const cleanEmail = normalizeEmail(email);
    const cleanName = displayName.trim().slice(0, 60);
    suppressAuthSyncRef.current = true;
    try {
      // Create Firebase account immediately and sign in right away (NO email verification).
      const credential = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      await updateProfile(credential.user, { displayName: cleanName }).catch(() => undefined);
      await credential.user.getIdToken(true).catch(() => undefined);
      setAdminToken(null);
      setAdminTokenSession(null);
      const user = await syncFirebaseUserToApp(
        credential.user,
        getPendingReferralCode(),
        'email',
        cleanName
      );
      clearPendingReferralCode();
      setAuthModalOpen(false);
      return user;
    } catch (err) {
      const msg = formatEmailAuthError(err, 'Could not create account.');
      setAuthError(msg);
      throw new Error(msg);
    } finally {
      suppressAuthSyncRef.current = false;
    }
  }, [syncFirebaseUserToApp]);

  const sendPasswordReset = useCallback(async (email: string): Promise<void> => {
    const validationError = validatePasswordResetEmail(email);
    if (validationError) {
      throw new Error(validationError);
    }
    try {
      await sendPasswordResetEmail(auth, normalizeEmail(email));
    } catch (err) {
      throw new Error(formatEmailAuthError(err, 'Could not send password reset email.'));
    }
  }, []);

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
        authError,
        clearAuthError,
        loginWithGoogle,
        loginWithEmail,
        registerWithEmail,
        sendPasswordReset,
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
