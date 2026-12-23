import React, { useState } from 'react';
import { X, AlertCircle, Mail, Lock, UserRound, Eye, EyeOff, Loader2, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  MIN_PASSWORD_LENGTH,
  validateEmailLoginInput,
  validateEmailSignupInput,
  validatePasswordResetEmail,
} from '../lib/authValidation';
import { ASSETS } from '../lib/constants';
import type { UserProfile } from '../types';

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.11A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.8.14-1.57.38-2.29V6.6H1.28A12 12 0 0 0 1.28 17.4l4-3.11Z" />
      <path fill="#EA4335" d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.6l4 3.11c.95-2.84 3.6-4.95 6.72-4.95Z" />
    </svg>
  );
}

type AuthViewMode = 'login' | 'signup' | 'reset';

export function AuthModal({ onLoginSuccess }: { onLoginSuccess?: (user: UserProfile) => void }) {
  const {
    authModalOpen,
    setAuthModalOpen,
    authError,
    clearAuthError,
    loginWithGoogle,
    loginWithEmail,
    registerWithEmail,
    sendPasswordReset,
  } = useAuth();

  const [mode, setMode] = useState<AuthViewMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loadingAction, setLoadingAction] = useState<'google' | 'submit' | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  if (!authModalOpen) return null;

  const loading = loadingAction !== null;
  const activeError = error || authError || '';

  const switchMode = (nextMode: AuthViewMode) => {
    setMode(nextMode);
    setError('');
    setNotice('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
    clearAuthError();
  };

  const resetAndClose = () => {
    setError('');
    setNotice('');
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
    setMode('login');
    clearAuthError();
    setAuthModalOpen(false);
  };

  const runAuthAction = async (
    actionType: 'google' | 'submit',
    action: () => Promise<UserProfile>
  ) => {
    setError('');
    setNotice('');
    clearAuthError();
    setLoadingAction(actionType);
    try {
      const user = await action();
      setPassword('');
      setConfirmPassword('');
      onLoginSuccess?.(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed. Please try again.');
    } finally {
      setLoadingAction(null);
    }
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setNotice('');
    clearAuthError();

    if (mode === 'signup') {
      const validationError = validateEmailSignupInput({
        fullName: name,
        email,
        password,
        confirmPassword,
      });
      if (validationError) {
        setError(validationError);
        return;
      }
      void runAuthAction('submit', () => registerWithEmail(email, password, name));
      return;
    }

    if (mode === 'login') {
      const validationError = validateEmailLoginInput(email, password);
      if (validationError) {
        setError(validationError);
        return;
      }
      void runAuthAction('submit', () => loginWithEmail(email, password));
      return;
    }

    const resetError = validatePasswordResetEmail(email);
    if (resetError) {
      setError(resetError);
      return;
    }
    setLoadingAction('submit');
    void sendPasswordReset(email)
      .then(() => {
        setNotice(
          'If an account exists with this email, a password reset link has been sent. Please check your inbox and spam folder.'
        );
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Could not send password reset email.');
      })
      .finally(() => setLoadingAction(null));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-md bg-[#141418] border border-zinc-800 rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 pb-safe space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="w-10 h-1 bg-zinc-700 rounded-full mx-auto sm:hidden" />

        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={ASSETS.brandLogo}
              alt="JK ESPORTS"
              className="w-11 h-11 rounded-xl object-cover border border-orange-500/40 shrink-0"
            />
            <div className="min-w-0">
              <h2 className="font-display text-2xl font-bold text-white leading-tight">
                {mode === 'signup'
                  ? 'Sign Up'
                  : mode === 'reset'
                  ? 'Forgot Password'
                  : 'Login'}
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5 truncate">
                JK ESPORTS · Free Fire India Tournaments
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={resetAndClose}
            aria-label="Close"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-zinc-400 hover:text-white shrink-0 disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {activeError && (
          <div
            role="alert"
            className="flex items-start gap-2 p-3 rounded-xl bg-red-950/50 border border-red-800/60 text-red-200 text-xs leading-relaxed"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
            <span>{activeError}</span>
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="flex items-start gap-2 p-3 rounded-xl bg-emerald-950/40 border border-emerald-800/50 text-emerald-200 text-xs leading-relaxed"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
            <span>{notice}</span>
          </div>
        )}

        {mode !== 'reset' && (
          <>
            <button
              type="button"
              disabled={loading}
              onClick={() => void runAuthAction('google', loginWithGoogle)}
              className="w-full min-h-[48px] bg-white hover:bg-zinc-100 text-zinc-950 font-semibold text-sm rounded-xl flex items-center justify-center gap-3 disabled:opacity-60 transition-colors"
            >
              {loadingAction === 'google' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>Connecting to Google...</span>
                </>
              ) : (
                <>
                  <GoogleMark />
                  <span>Continue with Google</span>
                </>
              )}
            </button>

            <div className="flex items-center gap-3 text-[11px] font-medium text-zinc-500">
              <span className="h-px bg-zinc-800 flex-1" />
              <span>OR</span>
              <span className="h-px bg-zinc-800 flex-1" />
            </div>
          </>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-3">
          {mode === 'signup' && (
            <label className="block text-xs text-zinc-300 font-medium">
              Full name
              <div className="mt-1 flex items-center gap-2 bg-zinc-900 border border-zinc-700 focus-within:border-orange-500 rounded-xl px-3 transition-colors">
                <UserRound className="w-4 h-4 text-zinc-400 shrink-0" />
                <input
                  type="text"
                  maxLength={60}
                  autoComplete="name"
                  disabled={loading}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter your full name"
                  className="w-full min-w-0 bg-transparent py-2.5 text-base sm:text-sm text-white placeholder:text-zinc-500 outline-none disabled:opacity-60"
                />
              </div>
            </label>
          )}

          <label className="block text-xs text-zinc-300 font-medium">
            Email address
            <div className="mt-1 flex items-center gap-2 bg-zinc-900 border border-zinc-700 focus-within:border-orange-500 rounded-xl px-3 transition-colors">
              <Mail className="w-4 h-4 text-zinc-400 shrink-0" />
              <input
                type="email"
                inputMode="email"
                autoComplete="email"
                disabled={loading}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full min-w-0 bg-transparent py-2.5 text-base sm:text-sm text-white placeholder:text-zinc-500 outline-none disabled:opacity-60"
              />
            </div>
          </label>

          {mode !== 'reset' && (
            <label className="block text-xs text-zinc-300 font-medium">
              Password
              <div className="mt-1 flex items-center gap-2 bg-zinc-900 border border-zinc-700 focus-within:border-orange-500 rounded-xl pl-3 pr-1 transition-colors">
                <Lock className="w-4 h-4 text-zinc-400 shrink-0" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  disabled={loading}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    mode === 'signup'
                      ? `Minimum ${MIN_PASSWORD_LENGTH} characters`
                      : 'Enter your password'
                  }
                  className="w-full min-w-0 bg-transparent py-2.5 text-base sm:text-sm text-white placeholder:text-zinc-500 outline-none disabled:opacity-60"
                />
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-white shrink-0"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </label>
          )}

          {mode === 'signup' && (
            <label className="block text-xs text-zinc-300 font-medium">
              Confirm password
              <div className="mt-1 flex items-center gap-2 bg-zinc-900 border border-zinc-700 focus-within:border-orange-500 rounded-xl pl-3 pr-1 transition-colors">
                <Lock className="w-4 h-4 text-zinc-400 shrink-0" />
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  disabled={loading}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your password"
                  className="w-full min-w-0 bg-transparent py-2.5 text-base sm:text-sm text-white placeholder:text-zinc-500 outline-none disabled:opacity-60"
                />
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => setShowConfirmPassword((v) => !v)}
                  aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-white shrink-0"
                >
                  {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </label>
          )}

          {mode === 'login' && (
            <div className="flex justify-end -mt-1">
              <button
                type="button"
                disabled={loading}
                onClick={() => switchMode('reset')}
                className="text-xs text-orange-400 hover:text-orange-300 font-medium py-1"
              >
                Forgot Password?
              </button>
            </div>
          )}

          <button
            disabled={loading}
            type="submit"
            className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-red-600 to-orange-500 hover:opacity-95 text-white font-bold text-sm inline-flex items-center justify-center gap-2 disabled:opacity-60 transition-opacity"
          >
            {loadingAction === 'submit' ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>
                  {mode === 'signup'
                    ? 'Creating Account...'
                    : mode === 'reset'
                    ? 'Sending Reset Email...'
                    : 'Logging In...'}
                </span>
              </>
            ) : (
              <span>
                {mode === 'signup'
                  ? 'Sign Up'
                  : mode === 'reset'
                  ? 'Send Reset Email'
                  : 'Login'}
              </span>
            )}
          </button>
        </form>

        <div className="text-center text-sm text-zinc-400">
          {mode === 'login' && (
            <p className="flex items-center justify-center gap-1 flex-wrap">
              <span>New player?</span>
              <button
                type="button"
                disabled={loading}
                onClick={() => switchMode('signup')}
                className="min-h-[40px] px-1.5 inline-flex items-center text-orange-400 hover:text-orange-300 font-semibold"
              >
                Sign Up
              </button>
            </p>
          )}
          {mode === 'signup' && (
            <p className="flex items-center justify-center gap-1 flex-wrap">
              <span>Already have an account?</span>
              <button
                type="button"
                disabled={loading}
                onClick={() => switchMode('login')}
                className="min-h-[40px] px-1.5 inline-flex items-center text-orange-400 hover:text-orange-300 font-semibold"
              >
                Login
              </button>
            </p>
          )}
          {mode === 'reset' && (
            <button
              type="button"
              disabled={loading}
              onClick={() => switchMode('login')}
              className="min-h-[40px] px-3 inline-flex items-center text-orange-400 hover:text-orange-300 font-medium"
            >
              Back to Login
            </button>
          )}
        </div>

        <p className="text-center text-[11px] text-zinc-500">
          Instant access after sign up · Your session stays signed in on this device.
        </p>
      </div>
    </div>
  );
}
