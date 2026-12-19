import React, { useState } from 'react';
import { X, AlertCircle, Mail, Lock, UserRound } from 'lucide-react';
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
    if (!email.trim()) { setError('Enter your registered email address.'); return; }
    setLoading(true);
    void sendPasswordReset(email).then(() => setNotice('Password reset link sent. Check your inbox and spam folder.'))
      .catch(err => setError(err instanceof Error ? err.message : 'Could not send reset email.'))
      .finally(() => setLoading(false));
  };
  const close = () => { setError(''); setNotice(''); clearAuthError(); setAuthModalOpen(false); };

  return <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4">
    <div className="w-full sm:max-w-md bg-[#141418] border border-zinc-800 rounded-t-3xl sm:rounded-2xl p-6 space-y-5 max-h-[92vh] overflow-y-auto">
      <div className="w-10 h-1 bg-zinc-700 rounded-full mx-auto sm:hidden" />
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <img src={ASSETS.brandLogo} alt="JK ESPORTS" className="w-12 h-12 rounded-xl object-cover border border-orange-500/40"/>
          <div><h2 className="font-display text-2xl font-bold text-white">{mode === 'signup' ? 'Create Account' : mode === 'reset' ? 'Reset Password' : 'Welcome Back'}</h2>
          <p className="text-xs text-zinc-400 mt-1">JK ESPORTS · Free Fire Tournaments</p></div>
        </div>
        <button type="button" onClick={close} aria-label="Close" className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-zinc-400 hover:text-white"><X className="w-5 h-5"/></button>
      </div>

      {activeError && <div className="flex items-start gap-2 p-3 rounded-xl bg-red-950/50 border border-red-800/60 text-red-200 text-xs"><AlertCircle className="w-4 h-4 shrink-0"/><span>{activeError}</span></div>}
      {notice && <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-800/50 text-emerald-200 text-xs">{notice}</div>}

      {mode !== 'reset' && <button type="button" disabled={loading} onClick={() => void run(loginWithGoogle)} className="w-full min-h-[52px] bg-white text-zinc-950 font-semibold rounded-xl flex items-center justify-center gap-3 disabled:opacity-60"><GoogleMark/>Continue with Google</button>}
      {mode !== 'reset' && <div className="flex items-center gap-3 text-xs text-zinc-600"><span className="h-px bg-zinc-800 flex-1"/><span>OR</span><span className="h-px bg-zinc-800 flex-1"/></div>}

      <form onSubmit={submit} className="space-y-3">
        {mode === 'signup' && <label className="block text-xs text-zinc-400">Full name<div className="mt-1 flex items-center gap-2 bg-zinc-900 border border-zinc-700 rounded-xl px-3"><UserRound className="w-4 h-4"/><input required maxLength={60} value={name} onChange={e=>setName(e.target.value)} placeholder="Your name" className="w-full bg-transparent py-3 text-white outline-none"/></div></label>}
        <label className="block text-xs text-zinc-400">Email address<div className="mt-1 flex items-center gap-2 bg-zinc-900 border border-zinc-700 rounded-xl px-3"><Mail className="w-4 h-4"/><input required type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" className="w-full bg-transparent py-3 text-white outline-none"/></div></label>
        {mode !== 'reset' && <label className="block text-xs text-zinc-400">Password<div className="mt-1 flex items-center gap-2 bg-zinc-900 border border-zinc-700 rounded-xl px-3"><Lock className="w-4 h-4"/><input required minLength={6} type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 6 characters" className="w-full bg-transparent py-3 text-white outline-none"/></div></label>}
        <button disabled={loading} type="submit" className="w-full min-h-[52px] rounded-xl bg-orange-500 hover:bg-orange-400 text-black font-bold disabled:opacity-60">{loading ? 'Please wait...' : mode === 'signup' ? 'Create Account' : mode === 'reset' ? 'Send Reset Link' : 'Login'}</button>
      </form>

      <div className="text-center text-sm text-zinc-400 space-y-3">
        {mode === 'login' && <><button type="button" onClick={()=>{setMode('reset');setError('');setNotice('');}} className="text-orange-400">Forgot Password?</button><p>New player? <button type="button" onClick={()=>{setMode('signup');setError('');setNotice('');}} className="text-orange-400 font-semibold">Create Account</button></p></>}
        {mode === 'signup' && <p>Already registered? <button type="button" onClick={()=>{setMode('login');setError('');}} className="text-orange-400 font-semibold">Login</button></p>}
        {mode === 'reset' && <button type="button" onClick={()=>{setMode('login');setError('');setNotice('');}} className="text-orange-400">Back to Login</button>}
      </div>
      <p className="text-center text-[11px] text-zinc-600">No OTP required · Your session stays signed in on this device.</p>
    </div>
  </div>;
}
