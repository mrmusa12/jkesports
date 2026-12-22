import { useEffect, useState } from 'react';
import { ArrowUpRight, Check, Clock, Crosshair, Lock, Swords, Trophy, User, Users } from 'lucide-react';
import type { MatchParticipant, MatchType, TournamentMatch } from '../types';
import {
  formatInrExact,
  getPerPlayerPrizeShare,
  getTeamEntryTotal,
} from '../lib/burmundaConfig';
import { formatIstDateTime, getMatchImage } from '../lib/constants';
import {
  getMatchDisplayStatus,
  getMatchRegistrationState,
  isInExtraJoiningWindow,
} from '../lib/sequentialEngine';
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

  useEffect(() => {
    setImgFailed(false);
  }, [artworkSrc]);

  const charCount = getCharacterCount(match.matchType);
  const playersPerTeam = Math.max(1, match.playersPerTeam || charCount);
  const isTeamMode = playersPerTeam > 1;
  const teamEntryTotal = getTeamEntryTotal(match.entryFee, playersPerTeam);
  const availableSlots = Math.max(0, match.maxSlots - match.slotsFilled);
  const regState = getMatchRegistrationState(match);
  const displayStatus = getMatchDisplayStatus(match);
  const extraInfo = isInExtraJoiningWindow(match);
  const fillPct = Math.min(100, Math.round((match.slotsFilled / Math.max(1, match.maxSlots)) * 100));
  const isPerKill = match.rewardType === 'per_kill';
  const isWinnerPerPlayer = match.prizeMode === 'winner_per_player';
  const isTeamWinner = match.prizeMode === 'team_winner';
  const isLoneWolf =
    match.tournamentGroup === 'lone_wolf' || match.matchType === '1v1' || match.matchType === '2v2';
  const isClashSquad =
    match.tournamentGroup === 'clash_squad_headshot' || match.matchType === '4v4';

  const top1 = Math.max(0, Math.round(match.fixedPrizes?.[1] ?? match.prizePool ?? 0));
  const top2 = Math.max(0, Math.round(match.fixedPrizes?.[2] ?? 0));
  const top3 = Math.max(0, Math.round(match.fixedPrizes?.[3] ?? 0));
  const isSingleTopPrize = !isPerKill && top2 === 0 && top3 === 0;
  const perPlayerPrize =
    match.winnerPerPlayer && match.winnerPerPlayer > 0
      ? match.winnerPerPlayer
      : getPerPlayerPrizeShare(top1, playersPerTeam);

  const badgeText = isPerKill
    ? 'Per Kill'
    : isClashSquad
    ? 'Headshot'
    : isLoneWolf
    ? 'Lone Wolf'
    : isSingleTopPrize
    ? 'Top Prize'
    : 'Top 1·2·3';

  const registrationStatusLabel = isJoined
    ? displayStatus === 'ongoing'
      ? 'LIVE · Joined'
      : `Joined (${joinedBooking?.slotsBooked || 1})`
    : displayStatus === 'ongoing'
    ? 'LIVE'
    : regState === 'cancelled'
    ? 'Cancelled'
    : regState === 'completed'
    ? 'Done'
    : regState === 'full'
    ? 'FULL'
    : regState === 'paused'
    ? 'Paused'
    : regState === 'closed'
    ? 'Closed'
    : regState === 'locked'
    ? 'LOCKED'
    : extraInfo.activeInWindow
    ? 'OPEN +10m'
    : extraInfo.pastStartExtended
    ? 'OPEN+'
    : 'OPEN';

  const registrationTextClass = isJoined
    ? 'text-emerald-300 border-emerald-500/40 bg-emerald-950/75'
    : displayStatus === 'ongoing'
    ? 'text-emerald-300 border-emerald-400/50 bg-emerald-950/85'
    : regState === 'cancelled' || regState === 'closed'
    ? 'text-red-300 border-red-500/40 bg-red-950/75'
    : regState === 'completed'
    ? 'text-zinc-300 border-zinc-700 bg-zinc-900/85'
    : regState === 'full' || regState === 'paused'
    ? 'text-amber-300 border-amber-500/40 bg-amber-950/75'
    : regState === 'locked'
    ? 'text-zinc-400 border-zinc-700 bg-zinc-900/90'
    : 'text-emerald-300 border-emerald-500/45 bg-emerald-950/70';

  const handleOpenDetails = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    window.dispatchEvent(new CustomEvent('jk:navigate', { detail: getTournamentPath(match) }));
  };

  return (
    <article
      className={`bg-[#141418] border rounded-[11px] p-2.5 flex flex-col justify-between gap-2 transition-colors min-w-0 ${
        regState === 'open'
          ? 'border-orange-500/45 hover:border-orange-400'
          : 'border-zinc-800/90 hover:border-zinc-700'
      }`}
    >
      {/* Top Row: Compact Thumbnail + Title + Mode/Status */}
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
                regState === 'locked' ? 'opacity-60 grayscale-[30%]' : ''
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
              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-semibold border whitespace-nowrap shrink-0 leading-none ${registrationTextClass}`}
            >
              {regState === 'locked' && <Lock className="w-2.5 h-2.5 shrink-0" />}
              {registrationStatusLabel}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] text-zinc-400">
            <span
              className={`inline-flex items-center gap-0.5 font-semibold ${
                isPerKill
                  ? 'text-orange-300'
                  : isClashSquad
                  ? 'text-red-300'
                  : isLoneWolf
                  ? 'text-cyan-300'
                  : 'text-amber-300'
              }`}
            >
              {isPerKill ? (
                <Crosshair className="w-2.5 h-2.5 shrink-0" />
              ) : isClashSquad || isLoneWolf ? (
                <Swords className="w-2.5 h-2.5 shrink-0" />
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

      {/* Compact 2-Column Info Grid: Entry Fee | Reward / Prize */}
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
              : isWinnerPerPlayer
              ? 'bg-cyan-950/25 border-cyan-500/30'
              : isTeamWinner
              ? 'bg-red-950/30 border-red-500/30'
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
            </>
          ) : isWinnerPerPlayer ? (
            <>
              <p className="text-[10px] text-cyan-300 leading-tight">Winner Prize</p>
              <p className="font-mono-num text-[12px] font-semibold text-white leading-tight mt-0.5 truncate">
                {formatInrExact(perPlayerPrize)}
                <span className="text-[10px] font-normal text-cyan-200">/pl</span>
              </p>
              {isTeamMode && (
                <p className="text-[10px] font-mono-num text-cyan-300/90 leading-tight truncate">
                  Duo total: {formatInrExact(top1)}
                </p>
              )}
            </>
          ) : isTeamWinner ? (
            <>
              <p className="text-[10px] text-red-300 leading-tight">Winning Squad</p>
              <p className="font-mono-num text-[12px] font-semibold text-white leading-tight mt-0.5 truncate">
                {formatInrExact(top1)}
              </p>
              <p className="text-[10px] font-mono-num text-orange-300/90 leading-tight truncate">
                {formatInrExact(perPlayerPrize)}/pl
              </p>
            </>
          ) : isSingleTopPrize ? (
            <>
              <p className="text-[10px] text-amber-300 leading-tight">1st Place Prize</p>
              <p className="font-mono-num text-[12px] font-semibold text-white leading-tight mt-0.5 truncate">
                {formatInrExact(top1)}
              </p>
              {isTeamMode && (
                <p className="text-[10px] font-mono-num text-amber-300/90 leading-tight truncate">
                  {formatInrExact(perPlayerPrize)}/pl
                </p>
              )}
            </>
          ) : (
            <>
              <p className="text-[10px] text-amber-300 leading-tight">
                Pool {formatInrExact(match.prizePool || top1 + top2 + top3)}
              </p>
              <p className="font-mono-num text-[10px] text-zinc-200 leading-tight mt-0.5 truncate">
                1:{top1 > 0 ? formatInrExact(top1) : '—'} · 2:{top2 > 0 ? formatInrExact(top2) : '—'} · 3:{top3 > 0 ? formatInrExact(top3) : '—'}
              </p>
            </>
          )}
        </div>
      </div>

      {/* Compact Slots Bar */}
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
            className="h-full bg-gradient-to-r from-red-600 to-orange-500 rounded-full transition-all duration-300"
            style={{ width: `${fillPct}%` }}
          />
        </div>
      </div>

      {regState === 'open' && (extraInfo.activeInWindow || extraInfo.pastStartExtended) && (
        <p className="text-[10px] text-emerald-300 bg-emerald-950/35 border border-emerald-700/40 rounded-md px-2 py-1 leading-tight">
          +10m extra joining window open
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
            className="flex-1 h-[34px] bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-semibold text-[12px] rounded-lg flex items-center justify-center gap-1.5 hover:bg-emerald-500/20 transition-colors px-2 whitespace-nowrap"
          >
            <Check className="w-3.5 h-3.5 shrink-0" />
            View Room
          </button>
        ) : regState === 'cancelled' ? (
          <button
            type="button"
            disabled
            className="flex-1 h-[34px] bg-zinc-900 border border-zinc-800 text-zinc-500 font-semibold text-[12px] rounded-lg cursor-not-allowed"
          >
            Cancelled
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
        ) : regState === 'full' ? (
          <button
            type="button"
            disabled
            className="flex-1 h-[34px] bg-zinc-900 border border-amber-800/40 text-amber-300 font-semibold text-[12px] rounded-lg cursor-not-allowed"
          >
            Full ({match.slotsFilled}/{match.maxSlots})
          </button>
        ) : regState === 'paused' ? (
          <button
            type="button"
            disabled
            className="flex-1 h-[34px] bg-zinc-900 border border-zinc-800 text-amber-300 font-semibold text-[12px] rounded-lg cursor-not-allowed"
          >
            Paused
          </button>
        ) : regState === 'closed' ? (
          <button
            type="button"
            disabled
            className="flex-1 h-[34px] bg-zinc-900 border border-zinc-800 text-zinc-500 font-semibold text-[12px] rounded-lg cursor-not-allowed"
          >
            Closed
          </button>
        ) : regState === 'locked' ? (
          <button
            type="button"
            disabled
            className="flex-1 h-[34px] bg-zinc-900 border border-zinc-800 text-zinc-400 font-medium text-[11px] rounded-lg cursor-not-allowed inline-flex items-center justify-center gap-1 px-2 truncate"
          >
            <Lock className="w-3 h-3 shrink-0 text-zinc-500" />
            <span className="truncate">Opens After Current</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onJoinClick(match)}
            className="flex-1 h-[34px] bg-gradient-to-r from-red-600 to-orange-500 text-white font-semibold text-[12px] rounded-lg hover:opacity-95 active:scale-[0.99] transition-all px-2.5 whitespace-nowrap"
          >
            Join · {match.entryFee === 0 ? 'Free' : formatInrExact(match.entryFee)}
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
