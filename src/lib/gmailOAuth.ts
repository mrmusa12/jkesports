import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { GMAIL_MONITOR_EMAIL } from './razorpayGmailVerifier';

export const GMAIL_READONLY_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
const MONITOR_APP_NAME = 'jkGmailMonitorAuth';

function getMonitorAuth() {
  const existing = getApps().find((a) => a.name === MONITOR_APP_NAME);
  const monitorApp = existing || initializeApp(firebaseConfig, MONITOR_APP_NAME);
  return getAuth(monitorApp);
}

/**
 * Requests a read-only Gmail OAuth access token via a secondary Firebase Auth popup
 * so the primary JK ESPORTS Admin/Player session is never overwritten.
 * Token stays strictly in JS memory and is sent via HTTPS header to the backend.
 */
export async function requestGmailMonitorOAuthToken(): Promise<{
  accessToken: string;
  email: string;
}> {
  const monitorAuth = getMonitorAuth();
  const provider = new GoogleAuthProvider();
  provider.addScope(GMAIL_READONLY_SCOPE);
  provider.setCustomParameters({
    prompt: 'consent select_account',
    login_hint: GMAIL_MONITOR_EMAIL,
  });

  try {
    const result = await signInWithPopup(monitorAuth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken || '';
    const email = (result.user?.email || '').trim().toLowerCase();

    if (!accessToken) {
      throw new Error('Google did not return a Gmail read-only OAuth access token.');
    }
    if (email && email !== GMAIL_MONITOR_EMAIL.toLowerCase()) {
      throw new Error(
        `Wrong Gmail selected (${email}). Connect only ${GMAIL_MONITOR_EMAIL}.`
      );
    }

    return { accessToken, email: email || GMAIL_MONITOR_EMAIL };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error('Gmail authorization popup was closed. Please try connecting again.');
    }
    if (code === 'auth/popup-blocked') {
      throw new Error('Browser blocked the Gmail OAuth popup. Allow popups and retry.');
    }
    throw err instanceof Error ? err : new Error('Failed to authorize Gmail read-only access.');
  } finally {
    await signOut(monitorAuth).catch(() => undefined);
    // Keep primary app untouched
    void getApp();
  }
}
