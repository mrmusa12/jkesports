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
      <div className="py-8 text-center space-y-2.5">
        <KeyRound className="w-8 h-8 text-orange-400 mx-auto" />
        <h2 className="font-display text-xl font-bold text-white">Sign in to View Joined Matches</h2>
        <p className="text-[11px] text-zinc-400 max-w-xs mx-auto">
          Your custom room IDs, passwords, countdown timers, and match results appear here.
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
    return !m || m.status === 'upcoming' || m.status === 'live';
  });
  const pastJoins = joinedMatches.filter((jm) => {
    const m = matchById.get(jm.matchId);
    return m && (m.status === 'completed' || m.status === 'cancelled');
  });

  return (
    <div className="space-y-2.5 pb-4">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="font-display text-[20px] sm:text-2xl font-bold text-white leading-tight">
            My Rooms
          </h1>
          <p className="text-[11px] text-zinc-400 truncate">
            Room ID &amp; Password unlock 10 mins before start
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
          Upcoming Rooms{upcomingJoins.length > 0 ? ` (${upcomingJoins.length})` : ''}
        </h2>
        {upcomingJoins.length === 0 ? (
          <div className="p-5 rounded-[11px] bg-[#141418] border border-zinc-800 text-center space-y-2">
            <p className="text-[11px] text-zinc-400">You haven&apos;t joined an upcoming match yet.</p>
            <button
              onClick={() => onNavigate('matches')}
              className="h-8 px-4 bg-gradient-to-r from-red-600 to-orange-500 text-white text-[12px] font-semibold rounded-lg"
            >
              Browse Matches
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {upcomingJoins.map((jm) => {
              const m = matchById.get(jm.matchId);
              const schedMs = m?.scheduledAt?.toMillis?.() || 0;
              const unlockMs = m?.unlockAt?.toMillis?.() || 0;
              const isUnlockedTime = m && unlockMs > 0 ? nowMs >= unlockMs : false;
              const secretState = secretsMap[jm.matchId];

              return (
                <div
                  key={jm.matchId}
                  className="p-2.5 sm:p-3 rounded-[11px] bg-[#141418] border border-zinc-800 space-y-2 min-w-0"
                >
                  <div className="flex items-start justify-between gap-2 min-w-0">
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] text-orange-400 font-medium truncate">
                        {jm.matchType} · {jm.rewardType === 'per_kill' ? 'Per Kill' : 'Top Prize'} ·
                        Joined ({jm.slotsBooked || 1})
                      </p>
                      <h3 className="font-display text-[15px] font-bold text-white leading-tight truncate">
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
                      ) : !m.hasRoomCredentials ? (
                        <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-amber-300">
                          <span>Starts in {formatCountdown(schedMs, nowMs)}</span>
                          <span>Waiting for admin Room ID...</span>
                        </div>
                      ) : secretState && typeof secretState === 'object' ? (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-[10px] text-emerald-400 font-semibold">
                            <span>Room Unlocked</span>
                            <span>Starts in {formatCountdown(schedMs, nowMs)}</span>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <div className="px-2 py-1.5 rounded-md bg-[#141418] border border-zinc-800 flex items-center justify-between gap-1.5 min-w-0">
                              <div className="min-w-0">
                                <p className="text-[9px] text-zinc-500">Room ID</p>
                                <p className="font-mono-num text-[12px] font-bold text-white truncate">
                                  {secretState.roomId}
                                </p>
                              </div>
                              <button
                                onClick={() => copyText(`id-${m.id}`, secretState.roomId)}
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
                                  {secretState.roomPassword}
                                </p>
                              </div>
                              <button
                                onClick={() => copyText(`pw-${m.id}`, secretState.roomPassword)}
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
                      ) : (
                        <button
                          onClick={() => void handleCheckRoom(m.id)}
                          className="w-full h-8 bg-orange-500 text-zinc-950 font-semibold text-[11px] rounded-lg"
                        >
                          Reveal Room ID &amp; Password
                        </button>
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

      {/* Past Joined Matches */}
      <section className="space-y-1.5">
        <h2 className="font-display text-[15px] font-bold text-white">
          Past Matches{pastJoins.length > 0 ? ` (${pastJoins.length})` : ''}
        </h2>
        {pastJoins.length === 0 ? (
          <p className="text-[11px] text-zinc-500">No completed or cancelled matches yet.</p>
        ) : (
          <div className="rounded-[11px] bg-[#141418] border border-zinc-800 divide-y divide-zinc-800/70 overflow-hidden">
            {pastJoins.map((jm) => {
              const m = matchById.get(jm.matchId);
              return (
                <div
                  key={jm.matchId}
                  className="px-2.5 py-2 flex items-center justify-between gap-2 min-w-0"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold text-white truncate">
                      {jm.matchTitle} · {jm.matchType} ({jm.slotsBooked || 1})
                    </p>
                    <p className="text-[10px] text-zinc-400 truncate">
                      {m?.status === 'cancelled'
                        ? 'Cancelled · Refunded'
                        : jm.rewardType === 'per_kill'
                        ? `Kills: ${jm.confirmedKills || 0}`
                        : jm.resultPosition > 0
                        ? `Rank #${jm.resultPosition}`
                        : 'Completed'}
                    </p>
                  </div>
                  <div className="shrink-0">
                    {jm.prizeWon > 0 ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                        <Trophy className="w-3 h-3" />
                        <InrAmount amount={jm.prizeWon} />
                      </span>
                    ) : (
                      <span className="text-[10px] text-zinc-500">
                        {jm.paymentStatus === 'refunded' ? 'Refunded' : 'Played'}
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
