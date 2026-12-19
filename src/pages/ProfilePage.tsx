import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  BookOpen,
  HelpCircle,
  Info,
  Laptop,
  LogOut,
  Save,
  Shield,
  ShieldCheck,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { LevelBadge, LevelProgressCard } from '../components/LevelBadge';
import { ReferAndEarnCard } from '../components/ReferAndEarnCard';
import { formatIstDateTime } from '../lib/constants';
import {
  getClientSessionId,
  getUserSessions,
  revokeUserSession,
  updateUserProfile,
} from '../services/localDatabase';
import type { UserSessionRecord } from '../types';

export function ProfilePage({
  onNavigate,
  onOpenAdmin,
}: {
  onNavigate: (tab: string) => void;
  onOpenAdmin: () => void;
}) {
  const { profile, isAdmin, setAuthModalOpen, setProfileDirect, logout } = useAuth();
  const [displayName, setDisplayName] = useState('');
  const [ffUid, setFfUid] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [upiId, setUpiId] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [sessions, setSessions] = useState<UserSessionRecord[]>([]);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const currentSessionId = getClientSessionId();

  const loadSessions = useCallback(async () => {
    if (!profile || isAdmin) return;
    try {
      const list = await getUserSessions();
      setSessions(list);
    } catch {
      // Ignore network hiccup
    }
  }, [profile, isAdmin]);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName || '');
      setFfUid(profile.ffUid || '');
      setMobileNumber(profile.mobileNumber || '');
      setUpiId(profile.upiId || '');
    }
  }, [profile]);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  if (!profile) {
    return (
      <div className="py-12 text-center space-y-4">
        <User className="w-10 h-10 text-amber-400 mx-auto" />
        <h2 className="font-display text-2xl font-bold text-white">Player Profile</h2>
        <p className="text-sm text-zinc-400 max-w-sm mx-auto">
          Continue with Google to manage your Free Fire UID, WhatsApp Number, and payout UPI ID.
        </p>
        <button
          onClick={() => setAuthModalOpen(true)}
          className="min-h-[48px] px-6 bg-gradient-to-r from-red-600 to-orange-500 text-white font-semibold text-sm rounded-xl"
        >
          Continue with Google
        </button>
      </div>
    );
  }

  const cleanDraftMobile = mobileNumber.replace(/\D/g, '');
  const cleanDraftUpi = upiId.trim();

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    if (ffUid.trim().length < 5) {
      setMessage({ type: 'err', text: 'Free Fire UID must be at least 5 digits.' });
      return;
    }
    if (cleanDraftMobile.length !== 10) {
      setMessage({ type: 'err', text: 'Enter a valid 10-digit WhatsApp Number.' });
      return;
    }

    setSaving(true);
    try {
      const updated = await updateUserProfile(profile.uid, profile, {
        displayName,
        ffUid,
        mobileNumber: cleanDraftMobile,
        upiId: cleanDraftUpi,
      });
      setProfileDirect(updated);
      setMessage({ type: 'ok', text: 'Profile updated successfully.' });
    } catch (err: unknown) {
      setMessage({ type: 'err', text: err instanceof Error ? err.message : 'Update failed.' });
    } finally {
      setSaving(false);
    }
  };

  const handleRevoke = async (sessionId?: string, allOther = false) => {
    setRevokingId(allOther ? 'ALL_OTHER' : sessionId || '');
    try {
      const next = await revokeUserSession(sessionId, allOther);
      setSessions(next);
      if (sessionId && sessionId === currentSessionId) {
        await logout();
      }
    } catch {
      // Ignore transient failure
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <div className="space-y-6 pb-8 max-w-3xl mx-auto animate-jk-in">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          {profile.photoURL ? (
            <img
              src={profile.photoURL}
              alt={profile.displayName}
              referrerPolicy="no-referrer"
              className="w-14 h-14 rounded-2xl object-cover border border-amber-500/40 shrink-0"
            />
          ) : (
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-red-600 to-orange-500 text-white font-display text-2xl font-bold flex items-center justify-center shrink-0">
              {(profile.displayName || profile.email || 'P').charAt(0).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-3xl font-bold text-white truncate">
                {profile.displayName || 'Profile & Settings'}
              </h1>
              {!isAdmin && <LevelBadge level={profile.playerLevel} size="sm" />}
            </div>
            <p className="text-sm text-zinc-400 mt-0.5 truncate">
              {profile.email || profile.mobileNumber} ·{' '}
              {profile.authProvider === 'google' ? 'Persistent Google Session' : 'Persistent Account Session'}
            </p>
            <p className="text-[11px] font-mono-num text-zinc-500 mt-0.5 truncate">
              UID: {profile.uid}
            </p>
          </div>
        </div>

        <button
          onClick={() => void logout()}
          className="w-full sm:w-auto justify-center min-h-[44px] px-4 bg-[#141418] border border-zinc-800 text-xs font-semibold text-zinc-300 rounded-xl inline-flex items-center gap-2 hover:text-white"
        >
          <LogOut className="w-4 h-4" />
          Sign Out
        </button>
      </div>

      {profile.isBanned && (
        <div className="p-5 rounded-2xl bg-red-950/50 border border-red-800/70 space-y-2">
          <div className="flex items-center gap-2 text-red-400 font-semibold text-sm">
            <Ban className="w-5 h-5" />
            <span>Account Suspended</span>
          </div>
          <p className="text-xs text-red-200 leading-relaxed">
            Reason: {profile.banReason || 'Violated tournament anti-cheat or level rules.'}{' '}
            Banned accounts cannot join matches or withdraw funds.
          </p>
        </div>
      )}

      {!isAdmin && (
        <LevelProgressCard
          verifiedMatches={profile.verifiedMatches || 0}
          verifiedKills={profile.verifiedKills || 0}
          highestLevel={profile.highestLevelUnlocked || profile.playerLevel}
        />
      )}

      {isAdmin && (
        <div className="p-5 rounded-2xl bg-gradient-to-r from-red-950/60 to-orange-950/40 border border-orange-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Shield className="w-6 h-6 text-orange-400 shrink-0 mt-0.5" />
            <div>
              <h2 className="font-display text-xl font-bold text-white">Admin Access Active</h2>
              <p className="text-xs text-zinc-300 mt-0.5">
                Review wallet history, process UPI payouts, manage Bermuda rooms, leaderboard stats, and championship awards.
              </p>
            </div>
          </div>
          <button
            onClick={onOpenAdmin}
            className="min-h-[44px] px-5 bg-gradient-to-r from-red-600 to-orange-500 text-white text-xs font-semibold rounded-xl whitespace-nowrap shrink-0"
          >
            Open Admin Panel
          </button>
        </div>
      )}

      <form
        onSubmit={handleSave}
        className="p-6 rounded-2xl jk-card-surface space-y-4"
      >
        <h2 className="font-display text-xl font-bold text-white">Edit Player Details</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">
              {profile.authProvider === 'google' ? 'Google Email (Read-only)' : 'Account Email (Read-only)'}
            </label>
            <input
              type="email"
              readOnly
              value={profile.email || ''}
              className="w-full min-h-[44px] px-3.5 bg-zinc-900/60 border border-zinc-800 rounded-xl text-sm text-zinc-400 cursor-not-allowed"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">
              Account UID (Read-only)
            </label>
            <input
              type="text"
              readOnly
              value={profile.uid}
              className="w-full min-h-[44px] px-3.5 bg-zinc-900/60 border border-zinc-800 rounded-xl text-xs font-mono-num text-zinc-400 cursor-not-allowed"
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
              className="w-full min-h-[44px] px-3.5 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">
              Free Fire UID *
            </label>
            <input
              type="text"
              required
              maxLength={24}
              value={ffUid}
              onChange={(e) => setFfUid(e.target.value.replace(/\D/g, ''))}
              className="w-full min-h-[44px] px-3.5 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">
              WhatsApp Number *
            </label>
            <input
              type="tel"
              required
              maxLength={10}
              value={mobileNumber}
              onChange={(e) => setMobileNumber(e.target.value.replace(/\D/g, '').slice(0, 10))}
              className="w-full min-h-[44px] px-3.5 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">
              UPI ID (for Withdrawals)
            </label>
            <input
              type="text"
              maxLength={80}
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              placeholder="e.g. player@okicici"
              className="w-full min-h-[44px] px-3.5 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white"
            />
          </div>
        </div>

        {message && (
          <p className={`text-xs ${message.type === 'ok' ? 'text-emerald-400' : 'text-red-400'}`}>
            {message.text}
          </p>
        )}

        <button
          type="submit"
          disabled={saving}
          className="min-h-[46px] px-6 bg-gradient-to-r from-red-600 to-orange-500 text-white text-sm font-semibold rounded-xl inline-flex items-center gap-2 disabled:opacity-60"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Saving...' : 'Save Changes'}
        </button>
      </form>

      {!isAdmin && sessions.length > 0 && (
        <section className="p-6 rounded-2xl jk-card-surface space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-5 h-5 text-emerald-400" />
              <div>
                <h2 className="font-display text-xl font-bold text-white">
                  Active Sessions &amp; Security
                </h2>
                <p className="text-xs text-zinc-400">
                  Persistent login keeps your account active across browser &amp; app switches until you revoke a session.
                </p>
              </div>
            </div>
            {sessions.filter((s) => !s.revoked && s.sessionId !== currentSessionId).length > 0 && (
              <button
                type="button"
                disabled={revokingId === 'ALL_OTHER'}
                onClick={() => void handleRevoke(undefined, true)}
                className="min-h-[44px] px-4 rounded-xl bg-zinc-900 border border-zinc-700 text-xs font-semibold text-zinc-200 hover:text-white"
              >
                {revokingId === 'ALL_OTHER' ? 'Revoking...' : 'Sign Out Other Devices'}
              </button>
            )}
          </div>

          <div className="space-y-2.5">
            {sessions.slice(0, 6).map((s) => {
              const isCurrent = s.sessionId === currentSessionId;
              return (
                <div
                  key={s.sessionId}
                  className="p-3.5 rounded-xl bg-zinc-900/80 border border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Laptop className="w-4 h-4 text-zinc-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-xs font-semibold text-white">{s.deviceLabel}</p>
                        {isCurrent && (
                          <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[10px] font-semibold">
                            This Device
                          </span>
                        )}
                        {s.riskFlagged && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px] font-semibold">
                            <AlertTriangle className="w-3 h-3" />
                            IP Switch Logged
                          </span>
                        )}
                        {s.revoked && (
                          <span className="px-2 py-0.5 rounded bg-red-500/15 text-red-300 border border-red-500/30 text-[10px] font-semibold">
                            Revoked
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] font-mono-num text-zinc-400 mt-0.5 break-words">
                        Network: {s.ipMasked} · Last active {formatIstDateTime(new Date(s.lastActiveMs))}
                      </p>
                    </div>
                  </div>

                  {!s.revoked && (
                    <button
                      type="button"
                      disabled={revokingId === s.sessionId}
                      onClick={() => void handleRevoke(s.sessionId, false)}
                      className="min-h-[44px] px-4 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-zinc-200 shrink-0 w-full sm:w-auto"
                    >
                      {revokingId === s.sessionId
                        ? 'Revoking...'
                        : isCurrent
                        ? 'Revoke & Sign Out'
                        : 'Revoke'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      <ReferAndEarnCard />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <button
          onClick={() => onNavigate('rules')}
          className="p-4 rounded-2xl bg-[#141418] border border-zinc-800 text-left hover:border-zinc-700 transition-colors space-y-1.5"
        >
          <BookOpen className="w-5 h-5 text-amber-400" />
          <p className="text-sm font-semibold text-white">Rules &amp; Anti-Cheat</p>
          <p className="text-xs text-zinc-400">Level 30+ policy &amp; fair play</p>
        </button>
        <button
          onClick={() => onNavigate('support')}
          className="p-4 rounded-2xl bg-[#141418] border border-zinc-800 text-left hover:border-zinc-700 transition-colors space-y-1.5"
        >
          <HelpCircle className="w-5 h-5 text-amber-400" />
          <p className="text-sm font-semibold text-white">Support &amp; FAQ</p>
          <p className="text-xs text-zinc-400">WhatsApp, Telegram &amp; help</p>
        </button>
        <button
          onClick={() => onNavigate('about')}
          className="p-4 rounded-2xl bg-[#141418] border border-zinc-800 text-left hover:border-zinc-700 transition-colors space-y-1.5"
        >
          <Info className="w-5 h-5 text-amber-400" />
          <p className="text-sm font-semibold text-white">About JK ESPORTS</p>
          <p className="text-xs text-zinc-400">Daily schedule &amp; payouts</p>
        </button>
      </div>
    </div>
  );
}

