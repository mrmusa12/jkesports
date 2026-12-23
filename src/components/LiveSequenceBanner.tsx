import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Clock,
  Crosshair,
  Flame,
  KeyRound,
  Radio,
  Trophy,
  Users,
} from 'lucide-react';
import { formatIstDateTime } from '../lib/constants';
import {
  getEffectiveJoiningDeadlineMs,
  getMatchDisplayStatus,
  getTournamentSequenceOverview,
} from '../lib/sequentialEngine';
import { getTournamentPath } from '../lib/tournamentSeo';
import type { MatchParticipant, TournamentMatch } from '../types';

interface LiveSequenceBannerProps {
  matches: TournamentMatch[];
  joinedMatchIds: Set<string>;
  joinedMatches?: MatchParticipant[];
  onJoinClick: (match: TournamentMatch) => void;
  onNavigate: (target: string) => void;
}

function StatusChip({
  displayStatus,
}: {
  displayStatus: ReturnType<typeof getMatchDisplayStatus>;
}) {
  if (displayStatus === 'ongoing') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 whitespace-nowrap">
        <Radio className="w-2.5 h-2.5 animate-pulse" />
        LIVE
      </span>
    );
  }
  if (displayStatus === 'confirmed' || displayStatus === 'room_released') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide bg-emerald-500/15 border border-emerald-500/45 text-emerald-300 whitespace-nowrap">
        {displayStatus === 'room_released' ? 'ROOM READY' : 'CONFIRMED'}
      </span>
    );
  }
  if (displayStatus === 'cancelled' || displayStatus === 'refund_processing' || displayStatus === 'refunded') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase bg-red-500/15 border border-red-500/45 text-red-300 whitespace-nowrap">
        <AlertTriangle className="w-2.5 h-2.5" />
        {displayStatus === 'refunded'
          ? 'REFUNDED'
          : displayStatus === 'refund_processing'
          ? 'REFUNDING'
          : 'CANCELLED'}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase bg-orange-500/15 border border-orange-500/45 text-orange-300 whitespace-nowrap">
      {displayStatus === 'open' ? 'JOINING' : 'UPCOMING'}
    </span>
  );
}

function formatTimer(targetMs: number, nowMs: number): string {
  const diff = Math.max(0, targetMs - nowMs);
  if (diff <= 0) return 'Closed';
  const totalSec = Math.floor(diff / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function LiveSequenceBanner({
  matches,
  joinedMatchIds,
  joinedMatches = [],
  onJoinClick,
  onNavigate,
}: LiveSequenceBannerProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  if (matches.length === 0) return null;

  const { activeMatch, nextMatch, upcomingQueue } = getTournamentSequenceOverview(matches);
  const featured = activeMatch || matches[0];
  if (!featured) return null;

  const activeDisplay = getMatchDisplayStatus(featured, nowMs);
  const activeJoined = joinedMatchIds.has(featured.id);
  const activeBooking = joinedMatches.find((jm) => jm.matchId === featured.id);
  const availableSlots = Math.max(0, featured.maxSlots - featured.slotsFilled);
  const fillPct = Math.min(100, Math.round((featured.slotsFilled / Math.max(1, featured.maxSlots)) * 100));
  const deadlineMs = getEffectiveJoiningDeadlineMs({
    scheduledAtMs: featured.scheduledAt.toMillis(),
    joiningDeadlineMs: featured.joiningDeadline?.toMillis(),
  });
  const deadlinePassed = nowMs >= deadlineMs;
  const previewCycle = upcomingQueue.slice(0, 6);

  return (
    <section
      aria-label="Daily Match Status Tracker"
      className="rounded-[11px] bg-[#141418] border border-orange-500/35 p-2.5 sm:p-3 space-y-2"
    >
      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-zinc-800/80 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <Flame className="w-4 h-4 text-orange-400 shrink-0" />
          <h2 className="font-display text-[14px] sm:text-[15px] font-bold text-white leading-tight truncate">
            Next Daily Match
          </h2>
        </div>
        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-300 bg-emerald-950/50 border border-emerald-700/40 px-2 py-0.5 rounded-md whitespace-nowrap shrink-0">
          <KeyRound className="w-2.5 h-2.5" />
          Room 15m before
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2">
        <div className="lg:col-span-7 p-2.5 rounded-lg bg-zinc-900/80 border border-zinc-800 space-y-2 min-w-0">
          <div className="flex items-start justify-between gap-2 min-w-0">
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                <span className="px-1.5 py-0.5 rounded bg-orange-500/15 border border-orange-500/35 text-orange-300 font-semibold uppercase leading-none">
                  {featured.matchType}
                </span>
                <span className="text-zinc-300 inline-flex items-center gap-0.5 font-medium">
                  {featured.rewardType === 'per_kill' ? (
                    <Crosshair className="w-2.5 h-2.5 text-orange-400" />
                  ) : (
                    <Trophy className="w-2.5 h-2.5 text-amber-400" />
                  )}
                  {featured.rewardType === 'per_kill'
                    ? `₹${featured.perKillReward}/kill`
                    : `Top ₹${(featured.fixedPrizes?.[1] ?? featured.prizePool ?? 1000).toLocaleString('en-IN')}`}
                </span>
              </div>
              <h3 className="font-display text-[15px] sm:text-base font-bold text-white leading-tight truncate">
                {featured.title}
              </h3>
              <p className="text-[10px] text-zinc-400 inline-flex items-center gap-1 truncate max-w-full">
                <Clock className="w-2.5 h-2.5 text-zinc-500 shrink-0" />
                <span className="truncate">{formatIstDateTime(featured.scheduledAt.toDate())}</span>
                <span>·</span>
                <span className="font-mono-num text-orange-300 font-medium">
                  Join closes: {formatTimer(deadlineMs, nowMs)}
                </span>
              </p>
            </div>
            <StatusChip displayStatus={activeDisplay} />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-zinc-400 inline-flex items-center gap-1">
                <Users className="w-3 h-3 text-orange-400" />
                <strong className="font-mono-num text-white">
                  {featured.slotsFilled}/{featured.maxSlots}
                </strong>{' '}
                joined
              </span>
              <span className="font-mono-num text-emerald-400 font-medium">
                {availableSlots} left
              </span>
            </div>
            <div className="h-1 w-full bg-zinc-800 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  activeDisplay === 'confirmed' || activeDisplay === 'room_released' || activeDisplay === 'ongoing'
                    ? 'bg-emerald-500'
                    : 'bg-gradient-to-r from-red-600 to-orange-500'
                }`}
                style={{ width: `${fillPct}%` }}
              />
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {activeJoined ? (
              <button
                type="button"
                onClick={() => onNavigate('/my-matches')}
                className="flex-1 h-8 px-3 rounded-lg bg-emerald-500/15 border border-emerald-500/45 text-emerald-300 text-[12px] font-semibold inline-flex items-center justify-center gap-1 hover:bg-emerald-500/20 whitespace-nowrap"
              >
                <Check className="w-3.5 h-3.5" />
                Joined ({activeBooking?.slotsBooked || 1}) · Room
              </button>
            ) : activeDisplay === 'open' && !deadlinePassed && availableSlots > 0 ? (
              <button
                type="button"
                onClick={() => onJoinClick(featured)}
                className="flex-1 h-8 px-3 rounded-lg bg-gradient-to-r from-red-600 to-orange-500 text-white text-[12px] font-semibold hover:opacity-95 whitespace-nowrap"
              >
                Join Match · ₹{featured.entryFee}
              </button>
            ) : (
              <span className="flex-1 h-8 px-3 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-400 text-[11px] font-medium inline-flex items-center justify-center truncate">
                {activeDisplay === 'ongoing'
                  ? 'Match Live — Joining Closed'
                  : activeDisplay === 'confirmed' || activeDisplay === 'room_released'
                  ? 'Confirmed — Lobby Full'
                  : 'Joining Closed'}
              </span>
            )}

            <a
              href={getTournamentPath(featured)}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                onNavigate(getTournamentPath(featured));
              }}
              className="h-8 px-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-200 text-[11px] font-medium inline-flex items-center gap-1 hover:border-zinc-700 whitespace-nowrap shrink-0"
            >
              Details
              <ArrowRight className="w-3 h-3" />
            </a>
          </div>
        </div>

        <div className="lg:col-span-5 p-2.5 rounded-lg bg-zinc-900/60 border border-zinc-800 flex flex-col justify-between gap-1.5 min-w-0">
          {nextMatch ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Following Slot
                </span>
                <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-orange-950/60 border border-orange-500/40 text-[10px] font-semibold text-orange-300">
                  OPEN
                </span>
              </div>
              <div className="min-w-0">
                <h3 className="font-display text-[14px] font-bold text-white truncate">
                  {nextMatch.title}
                </h3>
                <p className="text-[10px] text-zinc-400 truncate">
                  {nextMatch.matchType} · ₹{nextMatch.entryFee}
                  {nextMatch.matchType !== 'Solo' ? '/pl' : ''} · {nextMatch.slotsFilled}/{nextMatch.maxSlots} slots
                </p>
              </div>
              <p className="text-[10px] text-zinc-400 truncate">
                {formatIstDateTime(nextMatch.scheduledAt.toDate())} · Auto-refund if unfilled at deadline.
              </p>
            </>
          ) : (
            <p className="text-[11px] text-zinc-400">
              All 2 daily Clash Squad matches (8:00 PM Duo &amp; 9:00 PM 4v4 IST) reset automatically each day.
            </p>
          )}
        </div>
      </div>

      {previewCycle.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto jk-scrollbar-none">
          <span className="text-[10px] font-semibold text-zinc-500 shrink-0">Today:</span>
          {previewCycle.map((qm, idx) => (
            <div
              key={qm.id}
              className="px-2 py-0.5 rounded-md bg-zinc-900/90 border border-zinc-800 text-[10px] text-zinc-300 whitespace-nowrap shrink-0 flex items-center gap-1"
            >
              <span className="font-mono-num text-zinc-500">M{idx + 1}</span>
              <span className="font-semibold text-orange-300">{qm.matchType}</span>
              <span className="font-mono-num">₹{qm.entryFee}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
