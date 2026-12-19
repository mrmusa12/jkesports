import React, { useEffect, useState } from 'react';
import { Copy, Flag, KeyRound, Lock, Trophy } from 'lucide-react';
import type { MatchParticipant, RoomSecret, TournamentMatch } from '../types';
import { formatCountdown, formatIstDateTime } from '../lib/constants';
import { fetchRoomSecret, submitPlayerReport } from '../services/localDatabase';
import { useAuth } from '../context/AuthContext';
import { InrAmount } from '../components/InrAmount';

interface MyMatchesPageProps {
  matches: TournamentMatch[];
  joinedMatches: MatchParticipant[];
  onNavigate: (tab: string) => void;
}

export function MyMatchesPage({
  matches,
  joinedMatches,
  onNavigate,
}: MyMatchesPageProps) {
  const { profile, setAuthModalOpen } = useAuth();
  const [nowMs, setNowMs] = useState(Date.now());
  const [secretsMap, setSecretsMap] = useState<Record<string, RoomSecret | 'locked' | 'pending'>>({});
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
    const res = await fetchRoomSecret(matchId, profile?.uid);
    if (res.locked) {
      setSecretsMap((prev) => ({ ...prev, [matchId]: 'locked' }));
    } else if (res.secret) {
      setSecretsMap((prev) => ({ ...prev, [matchId]: res.secret! }));
    } else {
      setSecretsMap((prev) => ({ ...prev, [matchId]: 'pending' }));
    }
  };

  // Auto-check unlocked matches once unlockAt has passed
  useEffect(() => {
    if (!profile) return;
    joinedMatches.forEach((jm) => {
      const m = matchById.get(jm.matchId);
      const cached = secretsMap[m?.id || ''];
      if (
        m &&
        m.hasRoomCredentials &&
        m.status !== 'cancelled' &&
        nowMs >= (m.unlockAt?.toMillis?.() || 0) &&
        (!cached || cached === 'locked')
      ) {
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
      <div className="py-12 text-center space-y-4">
        <KeyRound className="w-10 h-10 text-orange-400 mx-auto" />
        <h2 className="font-display text-2xl font-bold text-white">Sign in to View Joined Matches</h2>
        <p className="text-sm text-zinc-400 max-w-sm mx-auto">
          Your custom room IDs, passwords, countdown timers, and match results appear here.
        </p>
        <button
          onClick={() => setAuthModalOpen(true)}
          className="min-h-[48px] px-6 bg-gradient-to-r from-red-600 to-orange-500 text-white font-semibold text-sm rounded-xl"
        >
          Sign In
        </button>
      </div>
    );
  }

  const upcomingJoins = joinedMatches.filter((jm) => {
    const m = matchById.get(jm.matchId);
    return !m || m.status === 'upcoming' || m.status === 'live';
  });
  const pastJoins = joinedMatches.filter((jm) => {
    const m = matchById.get(jm.matchId);
    return m && (m.status === 'completed' || m.status === 'cancelled');
  });

  return (
    <div className="space-y-8 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-white">My Matches</h1>
          <p className="text-sm text-zinc-400 mt-1">
            Room ID &amp; Password unlock 10 minutes before match time
          </p>
        </div>
        <button
          onClick={() => setReportOpen((v) => !v)}
          className="min-h-[44px] px-4 bg-[#141418] border border-zinc-800 text-xs font-semibold text-zinc-200 rounded-xl inline-flex items-center gap-2 hover:border-zinc-700"
        >
          <Flag className="w-4 h-4 text-red-400" />
          Report Hacker / Issue
        </button>
      </div>

      {reportOpen && (
        <form
          onSubmit={handleSubmitReport}
          className="p-4 sm:p-5 rounded-2xl bg-[#141418] border border-zinc-800 space-y-4 min-w-0"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-xl font-bold text-white">Report Player or Issue</h3>
            <button
              type="button"
              onClick={() => setReportOpen(false)}
              className="min-h-[44px] px-3 rounded-lg text-xs font-semibold text-zinc-400 hover:text-white"
            >
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              placeholder="Suspected Player FF UID"
              value={reportedUid}
              onChange={(e) => setReportedUid(e.target.value)}
              className="min-h-[44px] px-3.5 bg-zinc-900 border border-zinc-800 rounded-xl text-base sm:text-sm text-white font-mono-num"
            />
            <input
              type="text"
              placeholder="Match Title (optional)"
              value={reportMatchTitle}
              onChange={(e) => setReportMatchTitle(e.target.value)}
              className="min-h-[44px] px-3.5 bg-zinc-900 border border-zinc-800 rounded-xl text-base sm:text-sm text-white"
            />
          </div>
          <textarea
            required
            rows={2}
            placeholder="Describe hacking, low level account, or teaming evidence..."
            value={reportReason}
            onChange={(e) => setReportReason(e.target.value)}
            className="w-full p-3.5 bg-zinc-900 border border-zinc-800 rounded-xl text-base sm:text-sm text-white"
          />
          {reportFeedback && <p className="text-xs text-orange-400">{reportFeedback}</p>}
          <button
            type="submit"
            className="w-full sm:w-auto min-h-[44px] px-5 bg-red-600 text-white text-xs font-semibold rounded-xl"
          >
            Submit Report
          </button>
        </form>
      )}

      {/* Upcoming Joined Matches */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-xl font-bold text-white">
            Upcoming Rooms{upcomingJoins.length > 0 ? ` (${upcomingJoins.length})` : ''}
          </h2>
        </div>
        {upcomingJoins.length === 0 ? (
          <div className="p-8 rounded-2xl bg-[#141418] border border-zinc-800 text-center space-y-3">
            <p className="text-sm text-zinc-400">You haven&apos;t joined an upcoming match yet.</p>
            <button
              onClick={() => onNavigate('matches')}
              className="min-h-[44px] px-5 bg-gradient-to-r from-red-600 to-orange-500 text-white text-xs font-semibold rounded-xl"
            >
              Browse Today&apos;s Matches
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {upcomingJoins.map((jm) => {
              const m = matchById.get(jm.matchId);
              const schedMs = m?.scheduledAt?.toMillis?.() || 0;
              const unlockMs = m?.unlockAt?.toMillis?.() || 0;
              const isUnlockedTime = m && unlockMs > 0 ? nowMs >= unlockMs : false;
              const secretState = secretsMap[jm.matchId];

              return (
                <div
                  key={jm.matchId}
                  className="p-5 rounded-2xl bg-[#141418] border border-zinc-800 space-y-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-orange-400 font-medium">
                        {jm.matchType} · {jm.rewardType === 'per_kill' ? 'Per Kill' : 'Top Prize'} ·
                        Joined ✅ ({jm.slotsBooked || 1} slot{(jm.slotsBooked || 1) > 1 ? 's' : ''})
                      </p>
                      <h3 className="font-display text-xl font-bold text-white mt-0.5 break-words">
                        {jm.matchTitle}
                      </h3>
                      {m && schedMs > 0 && (
                        <p className="text-xs text-zinc-400 mt-1">
                          {formatIstDateTime(m.scheduledAt.toDate())}
                        </p>
                      )}
                    </div>
                    <InrAmount
                      amount={jm.totalPaid || jm.entryFee}
                      className="text-sm font-bold text-zinc-200 shrink-0 tabular-nums"
                    />
                  </div>

                  {m && (
                    <div className="p-4 rounded-xl bg-zinc-900 border border-zinc-800 space-y-2.5">
                      {!isUnlockedTime ? (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs text-zinc-300">
                            <Lock className="w-4 h-4 text-orange-400 shrink-0" />
                            <span>Room ID available in</span>
                          </div>
                          <span className="font-mono-num text-base font-bold text-orange-400">
                            {formatCountdown(unlockMs, nowMs)}
                          </span>
                        </div>
                      ) : !m.hasRoomCredentials ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-amber-300">
                          <span>Match starting in {formatCountdown(schedMs, nowMs)}</span>
                          <span>Waiting for admin to post Room ID...</span>
                        </div>
                      ) : secretState && typeof secretState === 'object' ? (
                        <div className="space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-400 font-semibold">
                            <span>Room Credentials Unlocked</span>
                            <span>Starts in {formatCountdown(schedMs, nowMs)}</span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div className="p-2.5 rounded-lg bg-[#141418] border border-zinc-800 flex items-center justify-between gap-2 min-w-0">
                              <div className="min-w-0">
                                <p className="text-[11px] text-zinc-500">Room ID</p>
                                <p className="font-mono-num text-sm font-bold text-white break-all">
                                  {secretState.roomId}
                                </p>
                              </div>
                              <button
                                onClick={() => copyText(`id-${m.id}`, secretState.roomId)}
                                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg bg-zinc-800 text-zinc-200 hover:bg-zinc-700 shrink-0"
                                aria-label="Copy Room ID"
                              >
                                <Copy className="w-4 h-4" />
                              </button>
                            </div>
                            <div className="p-2.5 rounded-lg bg-[#141418] border border-zinc-800 flex items-center justify-between gap-2 min-w-0">
                              <div className="min-w-0">
                                <p className="text-[11px] text-zinc-500">Password</p>
                                <p className="font-mono-num text-sm font-bold text-white break-all">
                                  {secretState.roomPassword}
                                </p>
                              </div>
                              <button
                                onClick={() => copyText(`pw-${m.id}`, secretState.roomPassword)}
                                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg bg-zinc-800 text-zinc-200 hover:bg-zinc-700 shrink-0"
                                aria-label="Copy Room Password"
                              >
                                <Copy className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                          {copiedKey.endsWith(m.id) && (
                            <p className="text-[11px] text-emerald-400">Copied to clipboard</p>
                          )}
                        </div>
                      ) : (
                        <button
                          onClick={() => void handleCheckRoom(m.id)}
                          className="w-full min-h-[44px] bg-orange-500 text-zinc-950 font-semibold text-xs rounded-xl"
                        >
                          Reveal Room ID &amp; Password
                        </button>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
                    <span>FF UID: <span className="font-mono-num text-zinc-300">{jm.ffUid}</span></span>
                    <span>Mobile: <span className="font-mono-num text-zinc-300">{jm.mobileNumber}</span></span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Past Joined Matches */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-bold text-white">
          Past Matches &amp; Results{pastJoins.length > 0 ? ` (${pastJoins.length})` : ''}
        </h2>
        {pastJoins.length === 0 ? (
          <p className="text-sm text-zinc-500">No completed or cancelled matches yet.</p>
        ) : (
          <div className="space-y-3">
            {pastJoins.map((jm) => {
              const m = matchById.get(jm.matchId);
              return (
                <div
                  key={jm.matchId}
                  className="p-4 rounded-2xl bg-[#141418] border border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-white">
                      {jm.matchTitle} · {jm.matchType} ({jm.slotsBooked || 1} slot
                      {(jm.slotsBooked || 1) > 1 ? 's' : ''})
                    </p>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      {m?.status === 'cancelled'
                        ? 'Cancelled · Entry Refunded'
                        : jm.rewardType === 'per_kill'
                        ? `Confirmed Kills: ${jm.confirmedKills || 0}`
                        : jm.resultPosition > 0
                        ? `Finished #${jm.resultPosition}`
                        : 'Completed · Result recorded'}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {jm.prizeWon > 0 ? (
                      <span className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-400">
                        <Trophy className="w-4 h-4" />
                        Won <InrAmount amount={jm.prizeWon} />
                      </span>
                    ) : (
                      <span className="text-xs text-zinc-500">
                        {jm.paymentStatus === 'refunded' ? 'Refunded' : 'Participated'}
                      </span>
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
