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
      <div className="py-8 text-center space-y-2.5">
        <User className="w-8 h-8 text-amber-400 mx-auto" />
        <h2 className="font-display text-xl font-bold text-white">Player Profile</h2>
        <p className="text-[11px] text-zinc-400 max-w-xs mx-auto">
          Continue with Google to manage your Free Fire UID, WhatsApp Number, and payout UPI ID.
        </p>
        <button
          onClick={() => setAuthModalOpen(true)}
          className="h-9 px-5 bg-gradient-to-r from-red-600 to-orange-500 text-white font-semibold text-[12px] rounded-lg"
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
    <div className="space-y-2.5 pb-4 max-w-3xl mx-auto animate-jk-in">
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          {profile.photoURL ? (
            <img
              src={profile.photoURL}
              alt={profile.displayName}
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-xl object-cover border border-amber-500/40 shrink-0"
            />
          ) : (
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-red-600 to-orange-500 text-white font-display text-lg font-bold flex items-center justify-center shrink-0">
              {(profile.displayName || profile.email || 'P').charAt(0).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h1 className="font-display text-[19px] sm:text-xl font-bold text-white truncate leading-tight">
                {profile.displayName || 'Profile & Settings'}
              </h1>
              {!isAdmin && <LevelBadge level={profile.playerLevel} size="xs" />}
            </div>
            <p className="text-[11px] text-zinc-400 truncate">
              {profile.email || profile.mobileNumber}
            </p>
          </div>
        </div>

        <button
          onClick={() => void logout()}
          className="h-8 px-2.5 bg-[#141418] border border-zinc-800 text-[11px] font-medium text-zinc-300 rounded-lg inline-flex items-center gap-1.5 hover:text-white shrink-0 whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Sign Out</span>
        </button>
      </div>

      {profile.isBanned && (
        <div className="p-2.5 rounded-[11px] bg-red-950/50 border border-red-800/70 space-y-1">
          <div className="flex items-center gap-1.5 text-red-400 font-semibold text-[12px]">
            <Ban className="w-4 h-4" />
            <span>Account Suspended</span>
          </div>
          <p className="text-[11px] text-red-200 leading-snug">
            {profile.banReason || 'Violated tournament anti-cheat or level rules.'}
          </p>
        </div>
      )}

      {!isAdmin && (
        <LevelProgressCard
          compact
          verifiedMatches={profile.verifiedMatches || 0}
          verifiedKills={profile.verifiedKills || 0}
          highestLevel={profile.highestLevelUnlocked || profile.playerLevel}
        />
      )}

      {isAdmin && (
        <div className="p-2.5 sm:p-3 rounded-[11px] bg-gradient-to-r from-red-950/60 to-orange-950/40 border border-orange-500/40 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <Shield className="w-4 h-4 text-orange-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display text-[15px] font-bold text-white truncate">Admin Console</h2>
              <p className="text-[10px] text-zinc-300 truncate">
                Manage payouts, rooms, results &amp; awards
              </p>
            </div>
          </div>
          <button
            onClick={onOpenAdmin}
            className="h-8 px-3 bg-gradient-to-r from-red-600 to-orange-500 text-white text-[11px] font-semibold rounded-lg whitespace-nowrap shrink-0"
          >
            Open Admin
          </button>
        </div>
      )}

      <form onSubmit={handleSave} className="p-3 rounded-[11px] jk-card-surface space-y-2.5">
        <h2 className="font-display text-[15px] font-bold text-white">Edit Player Details</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div>
            <label className="block text-[10px] font-medium text-zinc-400 mb-1">
              {profile.authProvider === 'google' ? 'Google Email' : 'Account Email'}
            </label>
            <input
              type="email"
              readOnly
              value={profile.email || ''}
              className="w-full h-9 px-2.5 bg-zinc-900/60 border border-zinc-800 rounded-lg text-[12px] text-zinc-400 cursor-not-allowed"
            />
          </div>
          <div>
            <label className="block text-[10px] font-medium text-zinc-400 mb-1">Account UID</label>
            <input
              type="text"
              readOnly
              value={profile.uid}
              className="w-full h-9 px-2.5 bg-zinc-900/60 border border-zinc-800 rounded-lg text-[11px] font-mono-num text-zinc-400 cursor-not-allowed"
            />
          </div>
          <div>
            <label className="block text-[10px] font-medium text-zinc-400 mb-1">Free Fire Name *</label>
            <input
              type="text"
              required
              maxLength={60}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full h-9 px-2.5 bg-zinc-900 border border-zinc-800 rounded-lg text-[12px] text-white"
            />
          </div>
          <div>
            <label className="block text-[10px] font-medium text-zinc-400 mb-1">Free Fire UID *</label>
            <input
              type="text"
              required
              maxLength={24}
              value={ffUid}
              onChange={(e) => setFfUid(e.target.value.replace(/\D/g, ''))}
              className="w-full h-9 px-2.5 bg-zinc-900 border border-zinc-800 rounded-lg text-[12px] text-white font-mono-num"
            />
          </div>
          <div>
            <label className="block text-[10px] font-medium text-zinc-400 mb-1">WhatsApp Number *</label>
            <input
              type="tel"
              required
              maxLength={10}
              value={mobileNumber}
              onChange={(e) => setMobileNumber(e.target.value.replace(/\D/g, '').slice(0, 10))}
              className="w-full h-9 px-2.5 bg-zinc-900 border border-zinc-800 rounded-lg text-[12px] text-white font-mono-num"
            />
          </div>
          <div>
            <label className="block text-[10px] font-medium text-zinc-400 mb-1">
              UPI ID (Withdrawals)
            </label>
            <input
              type="text"
              maxLength={80}
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              placeholder="e.g. player@okicici"
              className="w-full h-9 px-2.5 bg-zinc-900 border border-zinc-800 rounded-lg text-[12px] text-white"
            />
          </div>
        </div>

        {message && (
          <p className={`text-[11px] ${message.type === 'ok' ? 'text-emerald-400' : 'text-red-400'}`}>
            {message.text}
          </p>
        )}

        <button
          type="submit"
          disabled={saving}
          className="h-9 px-4 bg-gradient-to-r from-red-600 to-orange-500 text-white text-[12px] font-semibold rounded-lg inline-flex items-center gap-1.5 disabled:opacity-60"
        >
          <Save className="w-3.5 h-3.5" />
          {saving ? 'Saving...' : 'Save Changes'}
        </button>
      </form>

      {!isAdmin && sessions.length > 0 && (
        <section className="p-3 rounded-[11px] jk-card-surface space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <h2 className="font-display text-[15px] font-bold text-white truncate">
                Active Sessions ({sessions.length})
              </h2>
            </div>
            {sessions.filter((s) => !s.revoked && s.sessionId !== currentSessionId).length > 0 && (
              <button
                type="button"
                disabled={revokingId === 'ALL_OTHER'}
                onClick={() => void handleRevoke(undefined, true)}
                className="h-7 px-2.5 rounded-md bg-zinc-900 border border-zinc-700 text-[10px] font-semibold text-zinc-200 hover:text-white shrink-0"
              >
                Sign Out Others
              </button>
            )}
          </div>

          <div className="divide-y divide-zinc-800/70">
            {sessions.slice(0, 6).map((s) => {
              const isCurrent = s.sessionId === currentSessionId;
              return (
                <div key={s.sessionId} className="py-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Laptop className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-[11px] font-semibold text-white truncate">{s.deviceLabel}</p>
                        {isCurrent && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[9px] font-semibold">
                            This Device
                          </span>
                        )}
                        {s.riskFlagged && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[9px] font-semibold">
                            <AlertTriangle className="w-2.5 h-2.5" />
                            IP Switch
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] font-mono-num text-zinc-400 truncate">
                        {s.ipMasked} · {formatIstDateTime(new Date(s.lastActiveMs))}
                      </p>
                    </div>
                  </div>

                  {!s.revoked && (
                    <button
                      type="button"
                      disabled={revokingId === s.sessionId}
                      onClick={() => void handleRevoke(s.sessionId, false)}
                      className="h-7 px-2.5 rounded-md bg-zinc-800 hover:bg-zinc-700 text-[10px] font-semibold text-zinc-200 shrink-0"
                    >
                      {revokingId === s.sessionId ? '...' : isCurrent ? 'Sign Out' : 'Revoke'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      <ReferAndEarnCard />

      <div className="grid grid-cols-3 gap-1.5">
        <button
          onClick={() => onNavigate('rules')}
          className="p-2.5 rounded-[11px] bg-[#141418] border border-zinc-800 text-left hover:border-zinc-700 transition-colors space-y-1"
        >
          <BookOpen className="w-4 h-4 text-amber-400" />
          <p className="text-[11px] font-semibold text-white truncate">Rules</p>
          <p className="text-[10px] text-zinc-400 truncate">Fair play</p>
        </button>
        <button
          onClick={() => onNavigate('support')}
          className="p-2.5 rounded-[11px] bg-[#141418] border border-zinc-800 text-left hover:border-zinc-700 transition-colors space-y-1"
        >
          <HelpCircle className="w-4 h-4 text-amber-400" />
          <p className="text-[11px] font-semibold text-white truncate">Support</p>
          <p className="text-[10px] text-zinc-400 truncate">WhatsApp</p>
        </button>
        <button
          onClick={() => onNavigate('about')}
          className="p-2.5 rounded-[11px] bg-[#141418] border border-zinc-800 text-left hover:border-zinc-700 transition-colors space-y-1"
        >
          <Info className="w-4 h-4 text-amber-400" />
          <p className="text-[11px] font-semibold text-white truncate">About</p>
          <p className="text-[10px] text-zinc-400 truncate">Payouts</p>
        </button>
      </div>
    </div>
  );
}
