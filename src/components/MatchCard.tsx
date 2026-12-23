import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  Clock,
  Crosshair,
  KeyRound,
  Trophy,
  User,
  Users,
} from 'lucide-react';
import type { MatchParticipant, MatchType, TournamentMatch } from '../types';
import {
  formatInrExact,
  getPerPlayerPrizeShare,
  getTeamEntryTotal,
} from '../lib/burmundaConfig';
import { formatIstDateTime, getMatchImage } from '../lib/constants';
import {
  getEffectiveJoiningDeadlineMs,
  getEffectiveRoomReleaseMs,
  getMatchDisplayStatus,
  getMatchRegistrationState,
} from '../lib/sequentialEngine';
import { getLifecycleBadgeLabel } from '../lib/tournamentAutomation';
import { getTournamentPath } from '../lib/tournamentSeo';
import { useAuth } from '../context/AuthContext';

interface MatchCardProps {
  match: TournamentMatch;
  isJoined: boolean;
  joinedBooking?: MatchParticipant;
  onJoinClick: (match: TournamentMatch) => void;
  onViewRoomClick?: () => void;
}

function getCharacterCount(mode: MatchType): 1 | 2 | 4 {
  if (mode === 'Solo' || mode === '1v1') return 1;
  if (mode === 'Duo' || mode === '2v2') return 2;
  return 4;
}

function getTeamLabel(mode: MatchType): string {
  if (mode === 'Solo') return 'Solo';
  if (mode === 'Duo') return 'Duo';
  if (mode === 'Squad') return 'Squad';
  if (mode === '1v1') return '1v1';
  if (mode === '2v2') return '2v2';
  return '4v4';
}

function getLobbySlotSummary(match: TournamentMatch): string {
  const ppt = Math.max(1, match.playersPerTeam || getCharacterCount(match.matchType));
  if (ppt <= 1) return `${match.maxSlots} slots`;
  const teams = Math.floor(match.maxSlots / ppt);
  return `${teams} teams (${match.maxSlots})`;
}

function formatCompactCountdown(targetMs: number, nowMs: number): string {
  const diff = Math.max(0, targetMs - nowMs);
  if (diff <= 0) return '00:00';
  const totalSec = Math.floor(diff / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) return `${hrs}h ${String(mins).padStart(2, '0')}m`;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function MatchCard({
  match,
  isJoined,
  joinedBooking,
  onJoinClick,
  onViewRoomClick,
}: MatchCardProps) {
  const { settings } = useAuth();
  const artworkSrc = getMatchImage(match.matchType, settings.modeArtwork, match.customImageUrl);
  const [imgFailed, setImgFailed] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    setImgFailed(false);
  }, [artworkSrc]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const charCount = getCharacterCount(match.matchType);
  const playersPerTeam = Math.max(1, match.playersPerTeam || charCount);
  const isTeamMode = playersPerTeam > 1;
  const teamEntryTotal = getTeamEntryTotal(match.entryFee, playersPerTeam);
  const availableSlots = Math.max(0, match.maxSlots - match.slotsFilled);
  const regState = getMatchRegistrationState(match, nowMs);
  const displayStatus = getMatchDisplayStatus(match, nowMs);
  const fillPct = Math.min(100, Math.round((match.slotsFilled / Math.max(1, match.maxSlots)) * 100));
  const isPerKill = match.rewardType === 'per_kill';
  const paidPaused = settings.paidTournamentsEnabled === false && match.entryFee > 0;

  const scheduledAtMs = match.scheduledAt.toMillis();
  const joiningDeadlineMs = getEffectiveJoiningDeadlineMs({
    scheduledAtMs,
    joiningDeadlineMs: match.joiningDeadline?.toMillis(),
  });
  const roomReleaseMs = match.unlockAt?.toMillis() ?? getEffectiveRoomReleaseMs(scheduledAtMs);
  const deadlinePassed = nowMs >= joiningDeadlineMs;

  const top1 = Math.max(0, Math.round(match.fixedPrizes?.[1] ?? match.prizePool ?? 0));
  const perPlayerPrize =
    match.winnerPerPlayer && match.winnerPerPlayer > 0
      ? match.winnerPerPlayer
      : getPerPlayerPrizeShare(top1, playersPerTeam);

  const badgeText = isPerKill ? 'Per Kill' : 'Top Prize';

  const lifecycle = match.lifecycleStatus;
  const isCancelledFamily =
    regState === 'cancelled' ||
    displayStatus === 'cancelled' ||
    displayStatus === 'refund_processing' ||
    displayStatus === 'refunded' ||
    lifecycle === 'CANCELLED' ||
    lifecycle === 'REFUND_PROCESSING' ||
    lifecycle === 'REFUNDED';
  const isConfirmedFamily =
    displayStatus === 'confirmed' ||
    displayStatus === 'room_released' ||
    displayStatus === 'ongoing' ||
    lifecycle === 'CONFIRMED' ||
    lifecycle === 'ROOM_DETAILS_RELEASED' ||
    lifecycle === 'LIVE' ||
    lifecycle === 'FULL';

  const statusLabel = isCancelledFamily
    ? lifecycle === 'REFUND_PROCESSING'
      ? 'REFUNDING'
      : lifecycle === 'REFUNDED' || match.refundStatus === 'completed'
      ? 'REFUNDED'
      : 'CANCELLED'
    : displayStatus === 'ongoing'
    ? 'LIVE'
    : displayStatus === 'room_released'
    ? 'ROOM READY'
    : isConfirmedFamily
    ? 'CONFIRMED'
    : regState === 'completed'
    ? 'COMPLETED'
    : regState === 'paused'
    ? 'PAUSED'
    : regState === 'closed' || deadlinePassed
    ? 'CLOSED'
    : isJoined
    ? `JOINED (${joinedBooking?.slotsBooked || 1})`
    : lifecycle
    ? getLifecycleBadgeLabel(lifecycle)
    : 'JOINING';

  // Color system: Green = confirmed/live/room ready, Orange = upcoming/joining, Red = cancelled/refunded
  const statusBadgeClass = isCancelledFamily
    ? 'text-red-300 border-red-500/45 bg-red-950/75'
    : isConfirmedFamily || isJoined
    ? 'text-emerald-300 border-emerald-500/45 bg-emerald-950/80'
    : regState === 'completed'
    ? 'text-zinc-300 border-zinc-700 bg-zinc-900/85'
    : regState === 'closed' || deadlinePassed
    ? 'text-red-300 border-red-500/40 bg-red-950/65'
    : 'text-orange-300 border-orange-500/45 bg-orange-950/70';

  const cardBorderClass = isCancelledFamily
    ? 'border-red-500/40 hover:border-red-400/60'
    : isConfirmedFamily
    ? 'border-emerald-500/45 hover:border-emerald-400/70'
    : regState === 'open' && !deadlinePassed
    ? 'border-orange-500/45 hover:border-orange-400'
    : 'border-zinc-800/90 hover:border-zinc-700';

  const handleOpenDetails = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    window.dispatchEvent(new CustomEvent('jk:navigate', { detail: getTournamentPath(match) }));
  };

  const canJoin =
    !isJoined &&
    !isCancelledFamily &&
    !isConfirmedFamily &&
    !paidPaused &&
    regState === 'open' &&
    !deadlinePassed &&
    availableSlots > 0;

  return (
    <article
      className={`bg-[#141418] border rounded-[11px] p-2.5 flex flex-col justify-between gap-2 transition-colors min-w-0 ${cardBorderClass}`}
    >
      {/* Top Row: Compact Thumbnail + Title + Status */}
      <div className="flex items-start gap-2.5 min-w-0">
        <a
          href={getTournamentPath(match)}
          onClick={handleOpenDetails}
          className="relative w-16 h-[58px] rounded-lg overflow-hidden bg-zinc-950 border border-zinc-800/80 shrink-0 block"
          tabIndex={-1}
          aria-hidden="true"
        >
          {!imgFailed ? (
            <img
              src={artworkSrc}
              alt={`${match.title} Free Fire India tournament`}
              width={128}
              height={116}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className={`w-full h-full object-cover object-top ${
                isCancelledFamily ? 'opacity-50 grayscale-[45%]' : ''
              }`}
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-zinc-900 via-red-950/40 to-zinc-950 flex flex-col items-center justify-center gap-0.5 text-orange-400">
              <User className="w-4 h-4" />
              <span className="text-[9px] font-semibold text-zinc-300">
                {getTeamLabel(match.matchType)}
              </span>
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
          <span className="absolute bottom-0.5 left-0.5 right-0.5 text-center text-[9px] font-bold text-white leading-tight truncate px-0.5 bg-black/55 rounded">
            {getTeamLabel(match.matchType)}
          </span>
        </a>

        <div className="flex-1 min-w-0 space-y-1">
          <div className="flex items-start justify-between gap-1.5 min-w-0">
            <h3 className="font-display text-[14px] sm:text-[15px] font-bold text-white leading-tight truncate">
              <a
                href={getTournamentPath(match)}
                onClick={handleOpenDetails}
                className="hover:text-orange-300 transition-colors"
              >
                {match.title}
              </a>
            </h3>
            <span
              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-semibold border whitespace-nowrap shrink-0 leading-none ${statusBadgeClass}`}
            >
              {isCancelledFamily && <AlertTriangle className="w-2.5 h-2.5 shrink-0" />}
              {statusLabel}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] text-zinc-400">
            <span
              className={`inline-flex items-center gap-0.5 font-semibold ${
                isPerKill ? 'text-orange-300' : 'text-amber-300'
              }`}
            >
              {isPerKill ? (
                <Crosshair className="w-2.5 h-2.5 shrink-0" />
              ) : (
                <Trophy className="w-2.5 h-2.5 shrink-0" />
              )}
              {badgeText}
            </span>
            <span className="text-zinc-600">·</span>
            <span className="truncate">{match.mapName}</span>
            {isTeamMode && (
              <>
                <span className="text-zinc-600">·</span>
                <span>{playersPerTeam}P</span>
              </>
            )}
          </div>

          <p className="inline-flex items-center gap-1 text-[10px] text-zinc-400 truncate max-w-full">
            <Clock className="w-2.5 h-2.5 text-zinc-500 shrink-0" />
            <span className="truncate">{formatIstDateTime(match.scheduledAt.toDate())}</span>
          </p>
        </div>
      </div>

      {/* Compact 2-Column Info Grid: Entry Fee | Reward */}
      <div className="grid grid-cols-2 gap-1.5">
        <div className="min-w-0 rounded-lg bg-zinc-900/85 border border-zinc-800/80 px-2 py-1.5 flex flex-col justify-center">
          <p className="text-[10px] text-zinc-400 leading-tight">Entry Fee</p>
          <p className="font-mono-num text-[12px] font-semibold text-white leading-tight mt-0.5 truncate">
            {match.entryFee === 0 ? 'Free' : `${formatInrExact(match.entryFee)}`}
            {match.entryFee > 0 && (
              <span className="text-[10px] font-normal text-zinc-400">/pl</span>
            )}
          </p>
          {isTeamMode && match.entryFee > 0 && (
            <p className="text-[10px] font-mono-num text-orange-300/90 leading-tight truncate">
              Team: {formatInrExact(teamEntryTotal)}
            </p>
          )}
        </div>

        <div
          className={`min-w-0 rounded-lg border px-2 py-1.5 flex flex-col justify-center ${
            isPerKill
              ? 'bg-orange-950/25 border-orange-500/30'
              : 'bg-amber-950/20 border-amber-500/30'
          }`}
        >
          {isPerKill ? (
            <>
              <p className="text-[10px] text-orange-300 leading-tight">Per Kill Reward</p>
              <p className="font-mono-num text-[12px] font-semibold text-orange-400 leading-tight mt-0.5 truncate">
                ₹{match.perKillReward}
                <span className="text-[10px] font-normal text-orange-200">/kill</span>
              </p>
              <p className="text-[10px] text-orange-200/80 leading-tight truncate">
                Verified kills
              </p>
            </>
          ) : (
            <>
              <p className="text-[10px] text-amber-300 leading-tight">
                {match.prizeMode === 'team_winner' ? 'Winning Team Prize' : '1st Place Prize'}
              </p>
              <p className="font-mono-num text-[12px] font-semibold text-white leading-tight mt-0.5 truncate">
                {formatInrExact(top1)}
                {match.prizeMode === 'team_winner' && (
                  <span className="text-[10px] font-normal text-amber-200">/match</span>
                )}
              </p>
              {isTeamMode && (
                <p className="text-[10px] font-mono-num text-amber-300/90 leading-tight truncate">
                  {formatInrExact(perPlayerPrize)}/pl share
                </p>
              )}
            </>
          )}
        </div>
      </div>

      {/* Compact Slots Progress Bar */}
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2 text-[10px]">
          <span className="text-zinc-400 inline-flex items-center gap-1 truncate">
            <Users className="w-3 h-3 text-zinc-500 shrink-0" />
            {getLobbySlotSummary(match)}
          </span>
          <span className="font-mono-num text-zinc-200 font-medium tabular-nums shrink-0">
            {match.slotsFilled}/{match.maxSlots}{' '}
            <span className="text-zinc-400">({availableSlots} left)</span>
          </span>
        </div>
        <div className="h-1 w-full bg-zinc-800 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              isCancelledFamily
                ? 'bg-red-500'
                : isConfirmedFamily
                ? 'bg-emerald-500'
                : 'bg-gradient-to-r from-red-600 to-orange-500'
            }`}
            style={{ width: `${fillPct}%` }}
          />
        </div>
      </div>

      {/* Compact Countdown Row: Joining Deadline | Room Release (15m before) */}
      {!isCancelledFamily && regState !== 'completed' && (
        <div className="grid grid-cols-2 gap-1.5 text-[10px]">
          <div className="rounded-md bg-zinc-900/75 border border-zinc-800/80 px-1.5 py-1 flex items-center justify-between gap-1 min-w-0">
            <span className="text-zinc-400 truncate">Join Closes</span>
            <span
              className={`font-mono-num font-semibold shrink-0 ${
                deadlinePassed ? 'text-red-300' : 'text-orange-300'
              }`}
            >
              {deadlinePassed ? 'Closed' : formatCompactCountdown(joiningDeadlineMs, nowMs)}
            </span>
          </div>
          <div className="rounded-md bg-zinc-900/75 border border-zinc-800/80 px-1.5 py-1 flex items-center justify-between gap-1 min-w-0">
            <span className="text-zinc-400 inline-flex items-center gap-0.5 truncate">
              <KeyRound className="w-2.5 h-2.5 shrink-0" />
              Room
            </span>
            <span
              className={`font-mono-num font-semibold shrink-0 ${
                nowMs >= roomReleaseMs && isConfirmedFamily
                  ? 'text-emerald-300'
                  : 'text-zinc-200'
              }`}
            >
              {nowMs >= roomReleaseMs
                ? isConfirmedFamily
                  ? 'Released'
                  : 'Pending'
                : formatCompactCountdown(roomReleaseMs, nowMs)}
            </span>
          </div>
        </div>
      )}

      {isCancelledFamily && (
        <p className="text-[10px] text-red-300 bg-red-950/35 border border-red-800/45 rounded-md px-2 py-1 leading-tight truncate">
          {match.cancellationReason || 'Match cancelled — full entry fee refunded automatically.'}
        </p>
      )}

      {match.status === 'completed' && match.winnersSummary && (
        <p className="text-[10px] text-emerald-300 bg-emerald-950/30 border border-emerald-800/40 rounded-md px-2 py-1 truncate">
          Result: {match.winnersSummary}
        </p>
      )}

      {/* Action Row */}
      <div className="flex items-center gap-1.5">
        {isJoined ? (
          <button
            type="button"
            onClick={onViewRoomClick}
            className={`flex-1 h-[34px] font-semibold text-[12px] rounded-lg flex items-center justify-center gap-1.5 transition-colors px-2 whitespace-nowrap border ${
              isCancelledFamily
                ? 'bg-red-500/15 border-red-500/40 text-red-300 hover:bg-red-500/20'
                : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/20'
            }`}
          >
            <Check className="w-3.5 h-3.5 shrink-0" />
            {isCancelledFamily ? 'Refund Status' : 'View Room'}
          </button>
        ) : isCancelledFamily ? (
          <button
            type="button"
            disabled
            className="flex-1 h-[34px] bg-red-950/40 border border-red-800/50 text-red-300 font-semibold text-[12px] rounded-lg cursor-not-allowed"
          >
            {statusLabel}
          </button>
        ) : regState === 'completed' ? (
          <button
            type="button"
            disabled
            className="flex-1 h-[34px] bg-zinc-900 border border-zinc-800 text-zinc-400 font-semibold text-[12px] rounded-lg cursor-not-allowed"
          >
            Completed
          </button>
        ) : displayStatus === 'ongoing' ? (
          <button
            type="button"
            disabled
            className="flex-1 h-[34px] bg-emerald-950/40 border border-emerald-600/40 text-emerald-300 font-semibold text-[12px] rounded-lg cursor-not-allowed"
          >
            Live Now
          </button>
        ) : isConfirmedFamily || availableSlots === 0 ? (
          <button
            type="button"
            disabled
            className="flex-1 h-[34px] bg-emerald-950/35 border border-emerald-700/45 text-emerald-300 font-semibold text-[12px] rounded-lg cursor-not-allowed"
          >
            Confirmed · Full
          </button>
        ) : paidPaused ? (
          <button
            type="button"
            disabled
            className="flex-1 h-[34px] bg-zinc-900 border border-zinc-800 text-amber-300 font-semibold text-[11px] rounded-lg cursor-not-allowed"
          >
            Paused (Compliance)
          </button>
        ) : regState === 'paused' ? (
          <button
            type="button"
            disabled
            className="flex-1 h-[34px] bg-zinc-900 border border-zinc-800 text-orange-300 font-semibold text-[12px] rounded-lg cursor-not-allowed"
          >
            Paused
          </button>
        ) : deadlinePassed || regState === 'closed' ? (
          <button
            type="button"
            disabled
            className="flex-1 h-[34px] bg-zinc-900 border border-red-900/45 text-red-300 font-semibold text-[12px] rounded-lg cursor-not-allowed"
          >
            Deadline Passed
          </button>
        ) : canJoin ? (
          <button
            type="button"
            onClick={() => onJoinClick(match)}
            className="flex-1 h-[34px] bg-gradient-to-r from-red-600 to-orange-500 text-white font-semibold text-[12px] rounded-lg hover:opacity-95 active:scale-[0.99] transition-all px-2.5 whitespace-nowrap"
          >
            Join · {match.entryFee === 0 ? 'Free' : formatInrExact(match.entryFee)}
          </button>
        ) : (
          <button
            type="button"
            disabled
            className="flex-1 h-[34px] bg-zinc-900 border border-zinc-800 text-zinc-400 font-semibold text-[12px] rounded-lg cursor-not-allowed"
          >
            Unavailable
          </button>
        )}

        <a
          href={getTournamentPath(match)}
          onClick={handleOpenDetails}
          className="h-[34px] px-2.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-orange-300 hover:border-zinc-700 text-[11px] font-medium inline-flex items-center gap-0.5 whitespace-nowrap shrink-0 transition-colors"
        >
          Details
          <ArrowUpRight className="w-3 h-3 shrink-0" />
        </a>
      </div>
    </article>
  );
}
