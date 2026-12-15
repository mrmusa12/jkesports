import React, { useState } from 'react';
import { X, AlertCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ASSETS } from '../lib/constants';
import type { UserProfile } from '../types';

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.11A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.8.14-1.57.38-2.29V6.6H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.4l4-3.11Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.6l4 3.11c.95-2.84 3.6-4.95 6.72-4.95Z"
      />
    </svg>
  );
}

export function AuthModal({
  onLoginSuccess,
}: {
  onLoginSuccess?: (user: UserProfile) => void;
}) {
  const { authModalOpen, setAuthModalOpen, authError, clearAuthError, loginWithGoogle } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!authModalOpen) return null;

  const activeError = error || authError || '';

  const handleGoogleSignIn = async () => {
    setError('');
    clearAuthError();
    setLoading(true);
    try {
      const user = await loginWithGoogle();
      onLoginSuccess?.(user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    setError('');
    clearAuthError();
    setAuthModalOpen(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-md bg-[#141418] border border-zinc-800 rounded-t-3xl sm:rounded-2xl p-6 space-y-6 max-h-[92vh] overflow-y-auto">
        <div className="w-10 h-1 bg-zinc-700 rounded-full mx-auto sm:hidden" />

        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src={ASSETS.brandLogo}
              alt="JK ESPORTS Logo"
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-xl object-cover border border-orange-500/40 shrink-0"
            />
            <div>
              <h2 className="font-display text-2xl font-bold text-white tracking-wide">
                Sign In to JK ESPORTS
              </h2>
              <p className="text-xs sm:text-sm text-zinc-400 mt-0.5">
                Instant Google sign-in for Free Fire MAX India tournaments.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close sign in"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {activeError && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-950/50 border border-red-800/60 text-red-200 text-xs leading-relaxed">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
            <span>{activeError}</span>
          </div>
        )}

        <div className="space-y-3 py-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleGoogleSignIn()}
            className="w-full min-h-[54px] px-5 bg-white text-zinc-950 font-semibold text-base rounded-2xl flex items-center justify-center gap-3 shadow-lg hover:bg-zinc-100 active:scale-[0.99] transition-all disabled:opacity-60"
          >
            <GoogleMark />
            <span>{loading ? 'Signing in with Google...' : 'Continue with Google'}</span>
          </button>
          <p className="text-center text-xs text-zinc-500">
            No passwords or OTP required. Returning players are signed in automatically.
          </p>
        </div>
      </div>
    </div>
  );
}
