import {
  AlertTriangle,
  ArrowRight,
  Check,
  Clock,
  Crosshair,
  Flame,
  Lock,
  Radio,
  Trophy,
  Users,
} from 'lucide-react';
import { formatIstDateTime } from '../lib/constants';
import {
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
  if (displayStatus === 'open') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide bg-emerald-500/15 border border-emerald-500/45 text-emerald-300 whitespace-nowrap">
        OPEN
      </span>
    );
  }
  if (displayStatus === 'full') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase bg-amber-500/15 border border-amber-500/45 text-amber-300 whitespace-nowrap">
        FULL
      </span>
    );
  }
  if (displayStatus === 'cancelled') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase bg-red-500/15 border border-red-500/45 text-red-300 whitespace-nowrap">
        <AlertTriangle className="w-2.5 h-2.5" />
        CANCELLED
      </span>
    );
  }
  if (displayStatus === 'paused') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase bg-amber-500/15 border border-amber-500/45 text-amber-300 whitespace-nowrap">
        PAUSED
      </span>
    );
  }
  if (displayStatus === 'closed') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase bg-red-500/15 border border-red-500/45 text-red-300 whitespace-nowrap">
        CLOSED
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase bg-zinc-900 border border-zinc-700 text-zinc-300 whitespace-nowrap">
      <Lock className="w-2.5 h-2.5" />
      UPCOMING
    </span>
  );
}

export function LiveSequenceBanner({
  matches,
  joinedMatchIds,
  joinedMatches = [],
  onJoinClick,
  onNavigate,
}: LiveSequenceBannerProps) {
  if (matches.length === 0) return null;

  const { activeMatch, nextMatch, upcomingQueue } = getTournamentSequenceOverview(matches);
  if (!activeMatch && !nextMatch) return null;

  const activeDisplay = activeMatch ? getMatchDisplayStatus(activeMatch) : null;
  const activeJoined = activeMatch ? joinedMatchIds.has(activeMatch.id) : false;
  const activeBooking = activeMatch
    ? joinedMatches.find((jm) => jm.matchId === activeMatch.id)
    : undefined;
  const availableSlots = activeMatch
    ? Math.max(0, activeMatch.maxSlots - activeMatch.slotsFilled)
    : 0;
  const fillPct = activeMatch
    ? Math.min(100, Math.round((activeMatch.slotsFilled / Math.max(1, activeMatch.maxSlots)) * 100))
    : 0;
  const previewCycle = upcomingQueue.slice(0, 6);

  return (
    <section
      aria-label="Live Tournament Sequence Tracker"
      className="rounded-[11px] bg-[#141418] border border-orange-500/35 p-2.5 sm:p-3 space-y-2"
    >
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-zinc-800/80 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <Flame className="w-4 h-4 text-orange-400 shrink-0" />
          <h2 className="font-display text-[14px] sm:text-[15px] font-bold text-white leading-tight truncate">
            Live Queue
          </h2>
        </div>
        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-300 bg-emerald-950/50 border border-emerald-700/40 px-2 py-0.5 rounded-md whitespace-nowrap shrink-0">
          <Radio className="w-2.5 h-2.5" />
          Real-time
        </span>
      </div>

      {/* Main Split: Active Match & Next Match */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2">
        {/* Active Match */}
        <div className="lg:col-span-7 p-2.5 rounded-lg bg-zinc-900/80 border border-zinc-800 space-y-2 min-w-0">
          {activeMatch && activeDisplay ? (
            <>
              <div className="flex items-start justify-between gap-2 min-w-0">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span className="px-1.5 py-0.5 rounded bg-orange-500/15 border border-orange-500/35 text-orange-300 font-semibold uppercase leading-none">
                      {activeMatch.matchType}
                    </span>
                    <span className="text-zinc-300 inline-flex items-center gap-0.5 font-medium">
                      {activeMatch.rewardType === 'per_kill' ? (
                        <Crosshair className="w-2.5 h-2.5 text-orange-400" />
                      ) : (
                        <Trophy className="w-2.5 h-2.5 text-amber-400" />
                      )}
                      {activeMatch.rewardType === 'per_kill'
                        ? `₹${activeMatch.perKillReward}/kill`
                        : `Pool ₹${(
                            activeMatch.prizePool ||
                            (activeMatch.fixedPrizes?.[1] ?? 0) +
                              (activeMatch.fixedPrizes?.[2] ?? 0) +
                              (activeMatch.fixedPrizes?.[3] ?? 0)
                          ).toLocaleString('en-IN')}`}
                    </span>
                  </div>
                  <h3 className="font-display text-[15px] sm:text-base font-bold text-white leading-tight truncate">
                    {activeMatch.title}
                  </h3>
                  <p className="text-[10px] text-zinc-400 inline-flex items-center gap-1 truncate max-w-full">
                    <Clock className="w-2.5 h-2.5 text-zinc-500 shrink-0" />
                    <span className="truncate">{formatIstDateTime(activeMatch.scheduledAt.toDate())}</span>
                    <span>·</span>
                    <span className="font-mono-num text-zinc-200 font-medium">
                      {activeMatch.entryFee === 0 ? 'Free' : `₹${activeMatch.entryFee}`}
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
                      {activeMatch.slotsFilled}/{activeMatch.maxSlots}
                    </strong>{' '}
                    joined
                  </span>
                  <span className="font-mono-num text-emerald-400 font-medium">
                    {availableSlots} left
                  </span>
                </div>
                <div className="h-1 w-full bg-zinc-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-red-600 to-orange-500 rounded-full transition-all duration-300"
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
                ) : activeDisplay === 'open' ? (
                  <button
                    type="button"
                    onClick={() => onJoinClick(activeMatch)}
                    className="flex-1 h-8 px-3 rounded-lg bg-gradient-to-r from-red-600 to-orange-500 text-white text-[12px] font-semibold hover:opacity-95 whitespace-nowrap"
                  >
                    Join Active · ₹{activeMatch.entryFee}
                  </button>
                ) : (
                  <span className="flex-1 h-8 px-3 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-400 text-[11px] font-medium inline-flex items-center justify-center truncate">
                    {activeDisplay === 'ongoing'
                      ? 'Match Live — Joining Closed'
                      : activeDisplay === 'full'
                      ? 'Lobby Full — Starting Soon'
                      : 'Unavailable'}
                  </span>
                )}

                <a
                  href={getTournamentPath(activeMatch)}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                    e.preventDefault();
                    onNavigate(getTournamentPath(activeMatch));
                  }}
                  className="h-8 px-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-200 text-[11px] font-medium inline-flex items-center gap-1 hover:border-zinc-700 whitespace-nowrap shrink-0"
                >
                  Details
                  <ArrowRight className="w-3 h-3" />
                </a>
              </div>
            </>
          ) : (
            <p className="text-[11px] text-zinc-400">
              All queued matches finished — next cycle preparing.
            </p>
          )}
        </div>

        {/* Next Match in Queue (Compact Card) */}
        <div className="lg:col-span-5 p-2.5 rounded-lg bg-zinc-900/60 border border-zinc-800 flex flex-col justify-between gap-1.5 min-w-0">
          {nextMatch ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Next in Queue
                </span>
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-700 text-[10px] font-semibold text-zinc-300">
                  <Lock className="w-2.5 h-2.5 text-zinc-400" />
                  LOCKED
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="min-w-0">
                  <h3 className="font-display text-[14px] font-bold text-white truncate">
                    {nextMatch.title}
                  </h3>
                  <p className="text-[10px] text-zinc-400 truncate">
                    {nextMatch.matchType} · ₹{nextMatch.entryFee}
                    {nextMatch.matchType !== 'Solo' ? '/pl' : ''} · {nextMatch.maxSlots} slots
                  </p>
                </div>
              </div>
              <p className="text-[10px] text-zinc-500 truncate">
                Auto-unlocks once current match completes.
              </p>
            </>
          ) : (
            <p className="text-[11px] text-zinc-400">
              Next cycle auto-generates on completion.
            </p>
          )}
        </div>
      </div>

      {/* Upcoming Queue Cycle Strip */}
      {previewCycle.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto jk-scrollbar-none">
          <span className="text-[10px] font-semibold text-zinc-500 shrink-0">Queue:</span>
          {previewCycle.map((qm, idx) => (
            <div
              key={qm.id}
              className="px-2 py-0.5 rounded-md bg-zinc-900/90 border border-zinc-800 text-[10px] text-zinc-300 whitespace-nowrap shrink-0 flex items-center gap-1"
            >
              <span className="font-mono-num text-zinc-500">#{idx + 1}</span>
              <span className="font-semibold text-orange-300">{qm.matchType}</span>
              <span className="font-mono-num">₹{qm.entryFee}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
