import React, { useEffect, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, Lock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { completeInitialProfile } from '../services/localDatabase';

export function CompleteProfileModal({ onCompleted }: { onCompleted?: () => void }) {
  const { profile, setProfileDirect } = useAuth();
  const [mobileNumber, setMobileNumber] = useState(profile?.mobileNumber || '');
  const [ffUid, setFfUid] = useState(profile?.ffUid || '');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (profile) {
      setMobileNumber(profile.mobileNumber || '');
      setFfUid(profile.ffUid || '');
      setDisplayName(
        profile.displayName && profile.displayName !== profile.email?.split('@')[0]
          ? profile.displayName
          : ''
      );
      setPassword('');
      setError('');
    }
  }, [profile]);

  if (!profile || profile.role === 'admin' || profile.profileCompleted) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanMobile = mobileNumber.replace(/\D/g, '');
    const cleanFf = ffUid.trim();
    const cleanName = displayName.trim();

    if (!/^\d{10}$/.test(cleanMobile)) {
      setError('Enter a valid 10-digit WhatsApp Number.');
      return;
    }
    if (cleanFf.length < 5 || !/^\d+$/.test(cleanFf)) {
      setError('Enter a valid numeric Free Fire UID (at least 5 digits).');
      return;
    }
    if (cleanName.length < 2) {
      setError('Enter your Free Fire Name (in-game name).');
      return;
    }
    if (password.length < 6) {
      setError('Set Password must be at least 6 characters.');
      return;
    }

    setSaving(true);
    try {
      const updated = await completeInitialProfile(profile.uid, {
        mobileNumber: cleanMobile,
        ffUid: cleanFf,
        displayName: cleanName,
        password,
      });
      setProfileDirect(updated);
      onCompleted?.();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not save profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/85 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-md bg-[#141418] border border-zinc-800 rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 pb-safe space-y-5 max-h-[92vh] overflow-y-auto">
        <div className="w-10 h-1 bg-zinc-700 rounded-full mx-auto sm:hidden" />

        <div>
          <h2 className="font-display text-2xl font-bold text-white tracking-wide">
            Complete Your Profile
          </h2>
          <p className="text-sm text-zinc-400 mt-1">
            Quick one-time setup before entering JK ESPORTS tournaments.
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-950/50 border border-red-800/60 text-xs text-red-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">
              WhatsApp Number *
            </label>
            <input
              type="tel"
              inputMode="numeric"
              required
              maxLength={10}
              value={mobileNumber}
              onChange={(e) => setMobileNumber(e.target.value.replace(/\D/g, '').slice(0, 10))}
              placeholder="10-digit WhatsApp number"
              className="w-full min-h-[46px] px-3.5 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white font-mono-num focus:outline-none focus:border-orange-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">
              Free Fire UID *
            </label>
            <input
              type="text"
              inputMode="numeric"
              required
              maxLength={24}
              value={ffUid}
              onChange={(e) => setFfUid(e.target.value.replace(/\D/g, ''))}
              placeholder="e.g. 2481905412"
              className="w-full min-h-[46px] px-3.5 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white font-mono-num focus:outline-none focus:border-orange-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">
              Free Fire Name *
            </label>
            <input
              type="text"
              required
              maxLength={60}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Your in-game name"
              className="w-full min-h-[46px] px-3.5 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:border-orange-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">
              Set Password (min 6 characters) *
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Protects UPI ID, WhatsApp & Withdrawals"
                className="w-full min-h-[46px] pl-10 pr-12 bg-zinc-900 border border-zinc-800 rounded-xl text-base sm:text-sm text-white focus:outline-none focus:border-orange-500"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-white"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[48px] bg-gradient-to-r from-red-600 to-orange-500 text-white font-semibold text-sm rounded-xl flex items-center justify-center gap-2 hover:opacity-95 transition-opacity disabled:opacity-60"
          >
            <CheckCircle2 className="w-4 h-4" />
            {saving ? 'Saving Profile...' : 'Save & Continue'}
          </button>
        </form>
      </div>
    </div>
  );
}
