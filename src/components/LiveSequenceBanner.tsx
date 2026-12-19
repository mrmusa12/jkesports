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
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase tracking-wide bg-emerald-500/20 border border-emerald-400/50 text-emerald-300">
        <Radio className="w-3.5 h-3.5 animate-pulse" />
        LIVE · ONGOING
      </span>
    );
  }
  if (displayStatus === 'open') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase tracking-wide bg-emerald-500/15 border border-emerald-500/45 text-emerald-300">
        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
        REGISTRATION OPEN
      </span>
    );
  }
  if (displayStatus === 'full') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase tracking-wide bg-amber-500/15 border border-amber-500/45 text-amber-300">
        FULL · AWAITING START
      </span>
    );
  }
  if (displayStatus === 'cancelled') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase tracking-wide bg-red-500/15 border border-red-500/45 text-red-300">
        <AlertTriangle className="w-3.5 h-3.5" />
        CANCELLED · ADMIN RECOVERY
      </span>
    );
  }
  if (displayStatus === 'paused') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase tracking-wide bg-amber-500/15 border border-amber-500/45 text-amber-300">
        PAUSED
      </span>
    );
  }
  if (displayStatus === 'closed') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase tracking-wide bg-red-500/15 border border-red-500/45 text-red-300">
        CLOSED
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase tracking-wide bg-zinc-900 border border-zinc-700 text-zinc-300">
      <Lock className="w-3 h-3" />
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
      className="rounded-2xl bg-[#141418] border border-orange-500/35 p-4 sm:p-6 space-y-5"
    >
      {/* Top Sequence Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-zinc-800/90">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-red-600/25 to-orange-500/20 border border-orange-500/40 flex items-center justify-center text-orange-400 shrink-0">
            <Flame className="w-4 h-4" />
          </div>
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white leading-tight">
              Live Tournament Queue
            </h2>
            <p className="text-xs text-zinc-400">
              Automatic sequential rotation: Solo → Duo → Squad · One open room at a time
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300 bg-emerald-950/50 border border-emerald-700/40 px-2.5 py-1 rounded-lg self-start sm:self-auto">
          <Radio className="w-3.5 h-3.5" />
          Live Updates Active
        </span>
      </div>

      {/* Main 2-Column Split: Active Match & Next Match */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Current Active Match */}
        <div className="lg:col-span-7 p-4 sm:p-5 rounded-xl bg-zinc-900/80 border border-zinc-800 flex flex-col justify-between gap-4">
          {activeMatch && activeDisplay ? (
            <>
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-1 rounded-lg bg-orange-500/15 border border-orange-500/40 text-orange-300 text-xs font-bold uppercase">
                      {activeMatch.matchType} Mode
                    </span>
                    <span className="text-xs text-zinc-400 inline-flex items-center gap-1">
                      {activeMatch.rewardType === 'per_kill' ? (
                        <Crosshair className="w-3.5 h-3.5 text-orange-400" />
                      ) : (
                        <Trophy className="w-3.5 h-3.5 text-amber-400" />
                      )}
                      {activeMatch.rewardType === 'per_kill'
                        ? `₹${activeMatch.perKillReward}/Kill`
                        : `Pool ₹${(
                            activeMatch.prizePool ||
                            (activeMatch.fixedPrizes?.[1] ?? 0) +
                              (activeMatch.fixedPrizes?.[2] ?? 0) +
                              (activeMatch.fixedPrizes?.[3] ?? 0)
                          ).toLocaleString('en-IN')}`}
                    </span>
                  </div>
                  <StatusChip displayStatus={activeDisplay} />
                </div>

                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                    Current Active Match
                    {activeMatch.cycleNumber ? ` · Cycle ${activeMatch.cycleNumber}` : ''}
                  </p>
                  <h3 className="font-display text-2xl font-bold text-white mt-0.5">
                    {activeMatch.title}
                  </h3>
                  <p className="text-xs text-zinc-400 mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1">
                    <Clock className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                    <span>{formatIstDateTime(activeMatch.scheduledAt.toDate())}</span>
                    <span>· Entry</span>
                    <span className="font-mono-num text-zinc-200 font-semibold">
                      {activeMatch.entryFee === 0 ? 'Free' : `₹${activeMatch.entryFee}`}
                    </span>
                    {activeMatch.matchType !== 'Solo' && activeMatch.entryFee > 0 ? '/player' : ''}
                  </p>
                </div>

                {/* Joined Players & Available Slots Bar */}
                <div className="space-y-1.5 pt-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-zinc-400 inline-flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-orange-400" />
                      Joined:{' '}
                      <strong className="font-mono-num text-white">
                        {activeMatch.slotsFilled}/{activeMatch.maxSlots}
                      </strong>
                    </span>
                    <span className="font-mono-num font-semibold text-emerald-400">
                      {availableSlots} slot{availableSlots === 1 ? '' : 's'} available
                    </span>
                  </div>
                  <div className="h-2 w-full bg-zinc-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-red-600 to-orange-500 rounded-full transition-all duration-300"
                      style={{ width: `${fillPct}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                {activeJoined ? (
                  <button
                    type="button"
                    onClick={() => onNavigate('/my-matches')}
                    className="min-h-[44px] px-4 rounded-xl bg-emerald-500/15 border border-emerald-500/45 text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-emerald-500/20"
                  >
                    <Check className="w-4 h-4" />
                    Joined ({activeBooking?.slotsBooked || 1}) · View Room
                  </button>
                ) : activeDisplay === 'open' ? (
                  <button
                    type="button"
                    onClick={() => onJoinClick(activeMatch)}
                    className="min-h-[44px] px-5 rounded-xl bg-gradient-to-r from-red-600 to-orange-500 text-white text-xs font-semibold hover:opacity-95"
                  >
                    Join Active Match · ₹{activeMatch.entryFee}
                  </button>
                ) : (
                  <span className="min-h-[44px] px-4 rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-400 text-xs font-semibold inline-flex items-center">
                    {activeDisplay === 'ongoing'
                      ? 'Match Live Now — Joining Closed'
                      : activeDisplay === 'full'
                      ? 'Lobby Full — Waiting for Start & Completion'
                      : activeDisplay === 'cancelled'
                      ? 'Cancelled — Awaiting Admin Queue Recovery'
                      : 'Registration Temporarily Unavailable'}
                  </span>
                )}

                <a
                  href={getTournamentPath(activeMatch)}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                    e.preventDefault();
                    onNavigate(getTournamentPath(activeMatch));
                  }}
                  className="min-h-[44px] px-4 rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-200 text-xs font-semibold inline-flex items-center gap-1.5 hover:border-zinc-700"
                >
                  Match Details
                  <ArrowRight className="w-3.5 h-3.5" />
                </a>
              </div>
            </>
          ) : (
            <p className="text-sm text-zinc-400">
              All queued matches finished — next sequence cycle preparing.
            </p>
          )}
        </div>

        {/* Next Match in Queue */}
        <div className="lg:col-span-5 p-4 sm:p-5 rounded-xl bg-zinc-900/60 border border-zinc-800 flex flex-col justify-between gap-4">
          {nextMatch ? (
            <>
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Next Match in Sequence
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-950 border border-zinc-700 text-[10px] font-bold text-zinc-300">
                    <Lock className="w-3 h-3 text-zinc-400" />
                    LOCKED · UPCOMING
                  </span>
                </div>

                <div>
                  <span className="inline-flex px-2 py-0.5 rounded bg-orange-500/10 border border-orange-500/30 text-orange-300 text-[11px] font-semibold">
                    {nextMatch.matchType} Mode
                  </span>
                  <h3 className="font-display text-xl font-bold text-white mt-1.5">
                    {nextMatch.title}
                  </h3>
                  <p className="text-xs text-zinc-400 mt-1">
                    Entry:{' '}
                    <span className="font-mono-num text-zinc-200 font-semibold">
                      ₹{nextMatch.entryFee}
                    </span>
                    {nextMatch.matchType !== 'Solo' ? '/player' : ''} ·{' '}
                    <span className="font-mono-num">{nextMatch.maxSlots}</span> max slots
                  </p>
                </div>
              </div>

              <div className="p-3 rounded-lg bg-zinc-950/90 border border-zinc-800 text-[11px] text-zinc-400 leading-relaxed">
                Automatically unlocks immediately after{' '}
                <span className="text-zinc-200 font-semibold">
                  {activeMatch?.title || 'the current match'}
                </span>{' '}
                is marked <span className="text-emerald-300 font-semibold">COMPLETED</span>.
              </div>
            </>
          ) : (
            <div className="space-y-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Next Match in Sequence
              </span>
              <p className="text-sm text-zinc-300">
                Next Solo → Duo → Squad cycle auto-generates upon match completion.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Upcoming Queue Cycle Strip */}
      {previewCycle.length > 0 && (
        <div className="pt-1 flex items-center gap-2 overflow-x-auto pb-1">
          <span className="text-[11px] font-semibold text-zinc-500 shrink-0 mr-1">
            Up Next:
          </span>
          {previewCycle.map((qm, idx) => (
            <div
              key={qm.id}
              className="px-3 py-1.5 rounded-lg bg-zinc-900/90 border border-zinc-800 text-[11px] text-zinc-300 whitespace-nowrap shrink-0 flex items-center gap-1.5"
            >
              <span className="font-mono-num text-zinc-500">#{idx + 1}</span>
              <span className="font-semibold text-orange-300">{qm.matchType}</span>
              <span className="text-zinc-500">·</span>
              <span className="font-mono-num">₹{qm.entryFee}</span>
              {idx === 0 && (
                <span className="text-[10px] text-amber-300 font-semibold ml-0.5">(Next)</span>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
