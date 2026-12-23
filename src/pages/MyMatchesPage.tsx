import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Copy, Flag, KeyRound, Lock, RefreshCw, Trophy } from 'lucide-react';
import type { MatchParticipant, RoomSecret, TournamentMatch } from '../types';
import { formatCountdown, formatIstDateTime } from '../lib/constants';
import { fetchRoomSecret, submitPlayerReport } from '../services/localDatabase';
import { getEffectiveRoomReleaseMs, getMatchDisplayStatus } from '../lib/sequentialEngine';
import { useAuth } from '../context/AuthContext';
import { InrAmount } from '../components/InrAmount';

interface MyMatchesPageProps {
  matches: TournamentMatch[];
  joinedMatches: MatchParticipant[];
  onNavigate: (tab: string) => void;
}

type SecretEntry =
  | { kind: 'secret'; secret: RoomSecret }
  | { kind: 'locked'; message?: string }
  | { kind: 'missing'; message?: string };

export function MyMatchesPage({
  matches,
  joinedMatches,
  onNavigate,
}: MyMatchesPageProps) {
  const { profile, setAuthModalOpen } = useAuth();
  const [nowMs, setNowMs] = useState(Date.now());
  const [secretsMap, setSecretsMap] = useState<Record<string, SecretEntry>>({});
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState('');
  const [reportOpen, setReportOpen] = useState(false);
  const [reportedUid, setReportedUid] = useState('');
  const [reportMatchTitle, setReportMatchTitle] = useState('');
  const [reportReason, setReportReason] = useState('');
  const [reportFeedback, setReportFeedback] = useState('');

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const matchById = new Map<string, TournamentMatch>();
  matches.forEach((m) => matchById.set(m.id, m));

  const handleCheckRoom = async (matchId: string) => {
    setCheckingId(matchId);
    try {
      const res = await fetchRoomSecret(matchId, profile?.uid);
      if (res.secret) {
        setSecretsMap((prev) => ({ ...prev, [matchId]: { kind: 'secret', secret: res.secret! } }));
      } else if (res.code === 'CREDENTIALS_NOT_SET') {
        setSecretsMap((prev) => ({
          ...prev,
          [matchId]: { kind: 'missing', message: res.message || 'Room credentials are being prepared by admin.' },
        }));
      } else {
        setSecretsMap((prev) => ({
          ...prev,
          [matchId]: { kind: 'locked', message: res.message || 'Room credentials are still locked.' },
        }));
      }
    } finally {
      setCheckingId(null);
    }
  };

  // Auto-fetch room credentials once exact 15-minute unlock window is reached for confirmed matches
  useEffect(() => {
    if (!profile) return;
    joinedMatches.forEach((jm) => {
      if (jm.paymentStatus === 'refunded') return;
      const m = matchById.get(jm.matchId);
      if (!m || m.status === 'cancelled' || !m.hasRoomCredentials) return;
      const schedMs = m.scheduledAt?.toMillis?.() || 0;
      const unlockMs = m.unlockAt?.toMillis?.() || getEffectiveRoomReleaseMs(schedMs);
      const cached = secretsMap[m.id];
      if (nowMs >= unlockMs && (!cached || cached.kind === 'locked')) {
        void handleCheckRoom(m.id);
      }
    });
  }, [joinedMatches, matches, nowMs, profile]);

  const copyText = (key: string, val: string) => {
    void navigator.clipboard.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1800);
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    try {
      await submitPlayerReport(profile, reportedUid, reportReason, reportMatchTitle);
      setReportFeedback('Report submitted to JK ESPORTS admin review.');
      setReportedUid('');
      setReportMatchTitle('');
      setReportReason('');
    } catch (err: unknown) {
      setReportFeedback(err instanceof Error ? err.message : 'Failed to submit report.');
    }
  };

  if (!profile) {
    return (
      <div className="py-8 text-center space-y-2.5">
        <KeyRound className="w-8 h-8 text-orange-400 mx-auto" />
        <h2 className="font-display text-xl font-bold text-white">Sign in to View Joined Matches</h2>
        <p className="text-[11px] text-zinc-400 max-w-xs mx-auto">
          Your custom room IDs, passwords, refund status, countdown timers, and match results appear here.
        </p>
        <button
          onClick={() => setAuthModalOpen(true)}
          className="h-9 px-5 bg-gradient-to-r from-red-600 to-orange-500 text-white font-semibold text-[12px] rounded-lg"
        >
          Sign In
        </button>
      </div>
    );
  }

  const upcomingJoins = joinedMatches.filter((jm) => {
    const m = matchById.get(jm.matchId);
    return (!m || m.status === 'upcoming' || m.status === 'live') && jm.paymentStatus !== 'refunded';
  });
  const pastJoins = joinedMatches.filter((jm) => {
    const m = matchById.get(jm.matchId);
    return jm.paymentStatus === 'refunded' || (m && (m.status === 'completed' || m.status === 'cancelled'));
  });

  const getRefundBadge = (jm: MatchParticipant) => {
    if (jm.refundStatus === 'failed') {
      return { label: 'REFUND FAILED', cls: 'text-red-300 border-red-500/45 bg-red-950/75' };
    }
    if (jm.refundStatus === 'processing' || jm.refundStatus === 'pending') {
      return { label: 'REFUND PROCESSING', cls: 'text-orange-300 border-orange-500/45 bg-orange-950/70' };
    }
    return { label: 'REFUNDED', cls: 'text-emerald-300 border-emerald-500/45 bg-emerald-950/75' };
  };

  return (
    <div className="space-y-2.5 pb-4">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="font-display text-[20px] sm:text-2xl font-bold text-white leading-tight">
            My Rooms
          </h1>
          <p className="text-[11px] text-zinc-400 truncate">
            Room ID &amp; Password unlock strictly 15 mins before start
          </p>
        </div>
        <button
          onClick={() => setReportOpen((v) => !v)}
          className="h-8 px-2.5 bg-[#141418] border border-zinc-800 text-[11px] font-medium text-zinc-200 rounded-lg inline-flex items-center gap-1.5 hover:border-zinc-700 whitespace-nowrap shrink-0"
        >
          <Flag className="w-3.5 h-3.5 text-red-400" />
          Report
        </button>
      </div>

      {reportOpen && (
        <form
          onSubmit={handleSubmitReport}
          className="p-2.5 sm:p-3 rounded-[11px] bg-[#141418] border border-zinc-800 space-y-2 min-w-0"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-[15px] font-bold text-white">Report Player or Issue</h3>
            <button
              type="button"
              onClick={() => setReportOpen(false)}
              className="h-7 px-2 rounded text-[11px] font-medium text-zinc-400 hover:text-white"
            >
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            <input
              type="text"
              required
              placeholder="Suspected Player FF UID"
              value={reportedUid}
              onChange={(e) => setReportedUid(e.target.value)}
              className="h-9 px-2.5 bg-zinc-900 border border-zinc-800 rounded-lg text-[12px] text-white font-mono-num"
            />
            <input
              type="text"
              placeholder="Match Title (optional)"
              value={reportMatchTitle}
              onChange={(e) => setReportMatchTitle(e.target.value)}
              className="h-9 px-2.5 bg-zinc-900 border border-zinc-800 rounded-lg text-[12px] text-white"
            />
          </div>
          <textarea
            required
            rows={2}
            placeholder="Describe hacking, low level account, or teaming evidence..."
            value={reportReason}
            onChange={(e) => setReportReason(e.target.value)}
            className="w-full p-2.5 bg-zinc-900 border border-zinc-800 rounded-lg text-[12px] text-white"
          />
          {reportFeedback && <p className="text-[11px] text-orange-400">{reportFeedback}</p>}
          <button
            type="submit"
            className="w-full sm:w-auto h-8 px-4 bg-red-600 text-white text-[12px] font-semibold rounded-lg"
          >
            Submit Report
          </button>
        </form>
      )}

      {/* Upcoming Joined Matches */}
      <section className="space-y-1.5">
        <h2 className="font-display text-[15px] font-bold text-white">
          Active &amp; Upcoming Rooms{upcomingJoins.length > 0 ? ` (${upcomingJoins.length})` : ''}
        </h2>
        {upcomingJoins.length === 0 ? (
          <div className="p-5 rounded-[11px] bg-[#141418] border border-zinc-800 text-center space-y-2">
            <p className="text-[11px] text-zinc-400">You haven&apos;t joined an upcoming match yet.</p>
            <button
              onClick={() => onNavigate('matches')}
              className="h-8 px-4 bg-gradient-to-r from-red-600 to-orange-500 text-white text-[12px] font-semibold rounded-lg"
            >
              Browse Daily Matches
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {upcomingJoins.map((jm) => {
              const m = matchById.get(jm.matchId);
              const schedMs = m?.scheduledAt?.toMillis?.() || 0;
              const unlockMs = m?.unlockAt?.toMillis?.() || (schedMs ? getEffectiveRoomReleaseMs(schedMs) : 0);
              const isUnlockedTime = unlockMs > 0 ? nowMs >= unlockMs : false;
              const secretState = secretsMap[jm.matchId];
              const displayStatus = m ? getMatchDisplayStatus(m, nowMs) : 'open';
              const isConfirmed =
                displayStatus === 'confirmed' ||
                displayStatus === 'room_released' ||
                displayStatus === 'ongoing';

              return (
                <div
                  key={jm.matchId}
                  className={`p-2.5 sm:p-3 rounded-[11px] bg-[#141418] border space-y-2 min-w-0 ${
                    isConfirmed ? 'border-emerald-500/45' : 'border-orange-500/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 min-w-0">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                        <span
                          className={`px-1.5 py-0.5 rounded border font-semibold ${
                            isConfirmed
                              ? 'bg-emerald-950/75 border-emerald-500/45 text-emerald-300'
                              : 'bg-orange-950/70 border-orange-500/45 text-orange-300'
                          }`}
                        >
                          {displayStatus === 'ongoing'
                            ? 'LIVE'
                            : displayStatus === 'room_released'
                            ? 'ROOM READY'
                            : isConfirmed
                            ? 'CONFIRMED'
                            : 'JOINING'}
                        </span>
                        <span className="text-zinc-400">
                          {jm.matchType} · {jm.slotsBooked || 1} slot{(jm.slotsBooked || 1) > 1 ? 's' : ''}
                        </span>
                      </div>
                      <h3 className="font-display text-[15px] font-bold text-white leading-tight truncate mt-0.5">
                        {jm.matchTitle}
                      </h3>
                      {m && schedMs > 0 && (
                        <p className="text-[10px] text-zinc-400 truncate">
                          {formatIstDateTime(m.scheduledAt.toDate())}
                        </p>
                      )}
                    </div>
                    <InrAmount
                      amount={jm.totalPaid || jm.entryFee}
                      className="text-[12px] font-semibold text-zinc-200 shrink-0 tabular-nums"
                    />
                  </div>

                  {m && (
                    <div className="p-2 rounded-lg bg-zinc-900 border border-zinc-800 space-y-1.5">
                      {!isUnlockedTime ? (
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-[11px] text-zinc-300">
                            <Lock className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                            <span>Room ID unlocks in</span>
                          </div>
                          <span className="font-mono-num text-[13px] font-bold text-orange-400">
                            {formatCountdown(unlockMs, nowMs)}
                          </span>
                        </div>
                      ) : secretState?.kind === 'secret' ? (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-[10px] text-emerald-400 font-semibold">
                            <span className="inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" />
                              Room Unlocked
                            </span>
                            <span>Starts in {formatCountdown(schedMs, nowMs)}</span>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <div className="px-2 py-1.5 rounded-md bg-[#141418] border border-zinc-800 flex items-center justify-between gap-1.5 min-w-0">
                              <div className="min-w-0">
                                <p className="text-[9px] text-zinc-500">Room ID</p>
                                <p className="font-mono-num text-[12px] font-bold text-white truncate">
                                  {secretState.secret.roomId}
                                </p>
                              </div>
                              <button
                                onClick={() => copyText(`id-${m.id}`, secretState.secret.roomId)}
                                className="h-7 w-7 flex items-center justify-center rounded bg-zinc-800 text-zinc-200 hover:bg-zinc-700 shrink-0"
                                aria-label="Copy Room ID"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <div className="px-2 py-1.5 rounded-md bg-[#141418] border border-zinc-800 flex items-center justify-between gap-1.5 min-w-0">
                              <div className="min-w-0">
                                <p className="text-[9px] text-zinc-500">Password</p>
                                <p className="font-mono-num text-[12px] font-bold text-white truncate">
                                  {secretState.secret.roomPassword}
                                </p>
                              </div>
                              <button
                                onClick={() => copyText(`pw-${m.id}`, secretState.secret.roomPassword)}
                                className="h-7 w-7 flex items-center justify-center rounded bg-zinc-800 text-zinc-200 hover:bg-zinc-700 shrink-0"
                                aria-label="Copy Room Password"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          {copiedKey.endsWith(m.id) && (
                            <p className="text-[10px] text-emerald-400">Copied</p>
                          )}
                        </div>
                      ) : secretState?.kind === 'missing' ? (
                        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px] text-amber-300">
                          <span className="inline-flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            {secretState.message}
                          </span>
                          <button
                            onClick={() => void handleCheckRoom(m.id)}
                            className="h-6 px-2 rounded bg-zinc-800 text-zinc-200 text-[10px] inline-flex items-center gap-1"
                          >
                            <RefreshCw className="w-2.5 h-2.5" />
                            Retry
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          {secretState?.kind === 'locked' && secretState.message && (
                            <p className="text-[10px] text-zinc-400">{secretState.message}</p>
                          )}
                          <button
                            disabled={checkingId === m.id}
                            onClick={() => void handleCheckRoom(m.id)}
                            className="w-full h-8 bg-orange-500 text-zinc-950 font-semibold text-[11px] rounded-lg disabled:opacity-60"
                          >
                            {checkingId === m.id ? 'Checking server...' : 'Reveal Room ID & Password'}
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-zinc-500">
                    <span>UID: <span className="font-mono-num text-zinc-300">{jm.ffUid}</span></span>
                    <span>Mob: <span className="font-mono-num text-zinc-300">{jm.mobileNumber}</span></span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Past / Cancelled & Refunded Matches */}
      <section className="space-y-1.5">
        <h2 className="font-display text-[15px] font-bold text-white">
          History &amp; Refunds{pastJoins.length > 0 ? ` (${pastJoins.length})` : ''}
        </h2>
        {pastJoins.length === 0 ? (
          <p className="text-[11px] text-zinc-500">No completed, cancelled, or refunded matches yet.</p>
        ) : (
          <div className="rounded-[11px] bg-[#141418] border border-zinc-800 divide-y divide-zinc-800/70 overflow-hidden">
            {pastJoins.map((jm) => {
              const m = matchById.get(jm.matchId);
              const isRefund = jm.paymentStatus === 'refunded' || m?.status === 'cancelled';
              const refundBadge = getRefundBadge(jm);
              return (
                <div
                  key={jm.matchId}
                  className="px-2.5 py-2 flex items-start justify-between gap-2 min-w-0"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-[11px] font-semibold text-white truncate">
                      {jm.matchTitle} · {jm.matchType} ({jm.slotsBooked || 1})
                    </p>
                    <p className="text-[10px] text-zinc-400 truncate">
                      {isRefund
                        ? m?.cancellationReason || 'Match cancelled — full entry refunded'
                        : jm.rewardType === 'per_kill'
                        ? `Kills: ${jm.confirmedKills || 0}`
                        : jm.resultPosition > 0
                        ? `Rank #${jm.resultPosition}`
                        : 'Completed'}
                    </p>
                    {jm.refundTransactionId && (
                      <p className="text-[9px] font-mono-num text-zinc-500 truncate">
                        Refund Tx: {jm.refundTransactionId}
                      </p>
                    )}
                  </div>
                  <div className="shrink-0 text-right space-y-0.5">
                    {jm.prizeWon > 0 ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                        <Trophy className="w-3 h-3" />
                        <InrAmount amount={jm.prizeWon} />
                      </span>
                    ) : isRefund ? (
                      <span className={`inline-flex px-1.5 py-0.5 rounded border text-[9px] font-semibold ${refundBadge.cls}`}>
                        {refundBadge.label}
                      </span>
                    ) : (
                      <span className="text-[10px] text-zinc-500">Played</span>
                    )}
                    {isRefund && (
                      <p className="text-[10px] font-mono-num text-emerald-300">
                        +₹{jm.totalPaid || jm.entryFee}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
