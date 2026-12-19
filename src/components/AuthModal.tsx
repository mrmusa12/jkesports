import React, { useState } from 'react';
import { X, AlertCircle, Mail, Lock, UserRound, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ASSETS } from '../lib/constants';
import type { UserProfile } from '../types';

function GoogleMark() {
  return <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
    <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65Z"/>
    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.11A12 12 0 0 0 12 24Z"/>
    <path fill="#FBBC05" d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.8.14-1.57.38-2.29V6.6H1.28A12 12 0 0 0 1.28 17.4l4-3.11Z"/>
    <path fill="#EA4335" d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.6l4 3.11c.95-2.84 3.6-4.95 6.72-4.95Z"/>
  </svg>;
}

export function AuthModal({ onLoginSuccess }: { onLoginSuccess?: (user: UserProfile) => void }) {
  const { authModalOpen, setAuthModalOpen, authError, clearAuthError, loginWithGoogle, loginWithEmail, registerWithEmail, sendPasswordReset } = useAuth();
  const [mode, setMode] = useState<'login' | 'signup' | 'reset'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  if (!authModalOpen) return null;
  const activeError = error || authError || '';

  const run = async (action: () => Promise<UserProfile>) => {
    setError(''); setNotice(''); clearAuthError(); setLoading(true);
    try { const user = await action(); onLoginSuccess?.(user); }
    catch (err) { setError(err instanceof Error ? err.message : 'Authentication failed.'); }
    finally { setLoading(false); }
  };
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (mode === 'signup') return void run(() => registerWithEmail(email, password, name));
    if (mode === 'login') return void run(() => loginWithEmail(email, password));
    setError('');
    setNotice('');
    if (!email.trim()) { setError('Enter your registered email address.'); return; }
    setLoading(true);
    void sendPasswordReset(email).then(() => setNotice('Password reset link sent. Check your inbox and spam folder.'))
      .catch(err => setError(err instanceof Error ? err.message : 'Could not send reset email.'))
      .finally(() => setLoading(false));
  };
  const close = () => { setError(''); setNotice(''); clearAuthError(); setAuthModalOpen(false); };

  return <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4">
    <div className="w-full sm:max-w-md bg-[#141418] border border-zinc-800 rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 pb-safe space-y-5 max-h-[92vh] overflow-y-auto">
      <div className="w-10 h-1 bg-zinc-700 rounded-full mx-auto sm:hidden" />
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <img src={ASSETS.brandLogo} alt="JK ESPORTS" className="w-12 h-12 rounded-xl object-cover border border-orange-500/40 shrink-0"/>
          <div className="min-w-0"><h2 className="font-display text-2xl font-bold text-white">{mode === 'signup' ? 'Create Account' : mode === 'reset' ? 'Reset Password' : 'Welcome Back'}</h2>
          <p className="text-xs text-zinc-400 mt-0.5 truncate">JK ESPORTS · Free Fire Tournaments</p></div>
        </div>
        <button type="button" onClick={close} aria-label="Close" className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-zinc-400 hover:text-white shrink-0"><X className="w-5 h-5"/></button>
      </div>

      {activeError && <div role="alert" className="flex items-start gap-2 p-3 rounded-xl bg-red-950/50 border border-red-800/60 text-red-200 text-xs leading-relaxed"><AlertCircle className="w-4 h-4 shrink-0 mt-0.5"/><span>{activeError}</span></div>}
      {notice && <div role="status" className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-800/50 text-emerald-200 text-xs leading-relaxed">{notice}</div>}

      {mode !== 'reset' && <button type="button" disabled={loading} onClick={() => void run(loginWithGoogle)} className="w-full min-h-[50px] bg-white hover:bg-zinc-100 text-zinc-950 font-semibold text-sm rounded-xl flex items-center justify-center gap-3 disabled:opacity-60 transition-colors"><GoogleMark/>Continue with Google</button>}
      {mode !== 'reset' && <div className="flex items-center gap-3 text-xs text-zinc-600"><span className="h-px bg-zinc-800 flex-1"/><span>OR</span><span className="h-px bg-zinc-800 flex-1"/></div>}

      <form onSubmit={submit} className="space-y-3.5">
        {mode === 'signup' && <label className="block text-xs text-zinc-400">Full name<div className="mt-1 flex items-center gap-2 bg-zinc-900 border border-zinc-700 focus-within:border-orange-500 rounded-xl px-3 transition-colors"><UserRound className="w-4 h-4 shrink-0"/><input required maxLength={60} autoComplete="name" value={name} onChange={e=>setName(e.target.value)} placeholder="Your name" className="w-full min-w-0 bg-transparent py-3 text-base sm:text-sm text-white outline-none"/></div></label>}
        <label className="block text-xs text-zinc-400">Email address<div className="mt-1 flex items-center gap-2 bg-zinc-900 border border-zinc-700 focus-within:border-orange-500 rounded-xl px-3 transition-colors"><Mail className="w-4 h-4 shrink-0"/><input required type="email" inputMode="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" className="w-full min-w-0 bg-transparent py-3 text-base sm:text-sm text-white outline-none"/></div></label>
        {mode !== 'reset' && <label className="block text-xs text-zinc-400">Password<div className="mt-1 flex items-center gap-2 bg-zinc-900 border border-zinc-700 focus-within:border-orange-500 rounded-xl pl-3 pr-1 transition-colors"><Lock className="w-4 h-4 shrink-0"/><input required minLength={6} type={showPassword ? 'text' : 'password'} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 6 characters" className="w-full min-w-0 bg-transparent py-3 text-base sm:text-sm text-white outline-none"/><button type="button" onClick={()=>setShowPassword(v=>!v)} aria-label={showPassword ? 'Hide password' : 'Show password'} className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-white shrink-0">{showPassword ? <EyeOff className="w-4 h-4"/> : <Eye className="w-4 h-4"/>}</button></div></label>}
        <button disabled={loading} type="submit" className="w-full min-h-[50px] rounded-xl bg-gradient-to-r from-red-600 to-orange-500 hover:opacity-95 text-white font-bold text-sm disabled:opacity-60 transition-opacity">{loading ? 'Please wait...' : mode === 'signup' ? 'Create Account' : mode === 'reset' ? 'Send Reset Link' : 'Login'}</button>
      </form>

      <div className="text-center text-sm text-zinc-400 space-y-1">
        {mode === 'login' && <><button type="button" onClick={()=>{setMode('reset');setError('');setNotice('');clearAuthError();}} className="min-h-[44px] px-3 inline-flex items-center text-orange-400 hover:text-orange-300 font-medium">Forgot Password?</button><p className="flex items-center justify-center gap-1 flex-wrap"><span>New player?</span><button type="button" onClick={()=>{setMode('signup');setError('');setNotice('');clearAuthError();}} className="min-h-[44px] px-2 inline-flex items-center text-orange-400 hover:text-orange-300 font-semibold">Create Account</button></p></>}
        {mode === 'signup' && <p className="flex items-center justify-center gap-1 flex-wrap"><span>Already registered?</span><button type="button" onClick={()=>{setMode('login');setError('');setNotice('');clearAuthError();}} className="min-h-[44px] px-2 inline-flex items-center text-orange-400 hover:text-orange-300 font-semibold">Login</button></p>}
        {mode === 'reset' && <button type="button" onClick={()=>{setMode('login');setError('');setNotice('');clearAuthError();}} className="min-h-[44px] px-3 inline-flex items-center text-orange-400 hover:text-orange-300 font-medium">Back to Login</button>}
      </div>
      <p className="text-center text-[11px] text-zinc-500">No OTP required · Your session stays signed in on this device.</p>
    </div>
  </div>;
}
