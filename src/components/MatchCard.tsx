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
  return '4v4 Squad';
}

function getLobbySlotSummary(match: TournamentMatch): string {
  const ppt = Math.max(1, match.playersPerTeam || getCharacterCount(match.matchType));
  if (ppt <= 1) return `${match.maxSlots} player slots`;
  const teams = Math.floor(match.maxSlots / ppt);
  return `${teams} team${teams === 1 ? '' : 's'} (${match.maxSlots} slots)`;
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
  const isLoneWolf = match.tournamentGroup === 'lone_wolf' || match.matchType === '1v1' || match.matchType === '2v2';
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
    ? 'Headshot Only'
    : isLoneWolf
    ? `Lone Wolf · ${match.matchType}`
    : isSingleTopPrize
    ? '1st Place Prize'
    : 'Top 1 · 2 · 3';

  const registrationStatusLabel = isJoined
    ? displayStatus === 'ongoing'
      ? `LIVE · Joined (${joinedBooking?.slotsBooked || 1})`
      : `Joined (${joinedBooking?.slotsBooked || 1} slot${(joinedBooking?.slotsBooked || 1) > 1 ? 's' : ''})`
    : displayStatus === 'ongoing'
    ? 'LIVE · ONGOING'
    : regState === 'cancelled'
    ? 'Cancelled'
    : regState === 'completed'
    ? 'Completed'
    : regState === 'full'
    ? 'FULL'
    : regState === 'paused'
    ? 'Paused'
    : regState === 'closed'
    ? 'Closed'
    : regState === 'locked'
    ? 'COMING SOON · LOCKED'
    : extraInfo.activeInWindow
    ? 'OPEN · +10m Extra Time'
    : extraInfo.pastStartExtended
    ? 'OPEN · Extended'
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
    ? 'text-zinc-300 border-zinc-700 bg-zinc-900/90'
    : 'text-emerald-300 border-emerald-500/45 bg-emerald-950/70';

  return (
    <article
      className={`bg-[#141418] border rounded-2xl overflow-hidden flex flex-col transition-colors ${
        regState === 'open'
          ? 'border-orange-500/50 hover:border-orange-400'
          : 'border-zinc-800/90 hover:border-zinc-700'
      }`}
    >
      {/* Mode Artwork Header */}
      <div className="relative aspect-[16/9] bg-zinc-950 overflow-hidden">
        {!imgFailed ? (
          <img
            src={artworkSrc}
            alt={`${match.title} Free Fire India tournament`}
            width={640}
            height={360}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className={`w-full h-full object-cover object-top ${
              regState === 'locked' ? 'opacity-65 grayscale-[25%]' : ''
            }`}
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-zinc-900 via-red-950/35 to-zinc-950 flex flex-col items-center justify-center gap-2">
            <div className="flex items-center justify-center gap-2.5 text-orange-400">
              {Array.from({ length: charCount }, (_, idx) => (
                <div
                  key={idx}
                  className="w-10 h-10 rounded-xl bg-zinc-900/90 border border-orange-500/40 flex items-center justify-center"
                >
                  <User className="w-5 h-5" />
                </div>
              ))}
            </div>
            <span className="text-xs font-semibold text-zinc-300">
              {getTeamLabel(match.matchType)} · {charCount} Player{charCount > 1 ? 's' : ''}
            </span>
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-[#141418] via-black/45 to-black/25" />

        {/* Top Bar Overlay */}
        <div className="absolute top-2.5 left-2.5 right-2.5 sm:top-3 sm:left-3 sm:right-3 flex flex-wrap items-center justify-between gap-1.5">
          <span
            className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-lg text-[11px] font-semibold border backdrop-blur-sm ${
              isPerKill
                ? 'bg-black/75 text-orange-300 border-orange-500/45'
                : isClashSquad
                ? 'bg-black/75 text-red-300 border-red-500/45'
                : isLoneWolf
                ? 'bg-black/75 text-cyan-200 border-cyan-500/45'
                : 'bg-black/75 text-amber-200 border-amber-500/45'
            }`}
          >
            {isPerKill ? (
              <Crosshair className="w-3 h-3 shrink-0" />
            ) : isClashSquad || isLoneWolf ? (
              <Swords className="w-3 h-3 shrink-0" />
            ) : (
              <Trophy className="w-3 h-3 shrink-0" />
            )}
            {badgeText}
          </span>

          <span
            className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-lg text-[11px] font-semibold border backdrop-blur-sm ${registrationTextClass}`}
          >
            {regState === 'locked' && <Lock className="w-3 h-3 shrink-0" />}
            {registrationStatusLabel}
          </span>
        </div>

        {/* Bottom Scrim Title & Mode Line */}
        <div className="absolute bottom-3 left-4 right-4">
          <p className="text-xs font-medium text-orange-400">
            {getTeamLabel(match.matchType)} ({playersPerTeam} player{playersPerTeam > 1 ? 's' : ''}/team) ·{' '}
            {match.mapName}
            {match.isSpecialEvent ? ' · Special Event' : ''}
          </p>
          <h3 className="font-display text-lg sm:text-xl font-bold text-white truncate mt-0.5">
            {match.title}
          </h3>
        </div>
      </div>

      {/* Card Body */}
      <div className="p-4 flex-1 flex flex-col justify-between space-y-4">
        <div className="space-y-3.5">
          {/* Date & Time + Entry Fee Row */}
          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5 text-xs border-b border-zinc-800/80 pb-3">
            <span className="inline-flex items-center gap-1.5 text-zinc-400 pt-0.5">
              <Clock className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
              <span>{formatIstDateTime(match.scheduledAt.toDate())}</span>
            </span>

            <div className="text-right shrink-0">
              <div>
                <span className="text-zinc-500 mr-1">Entry:</span>
                <span className="font-mono-num font-bold text-white text-sm">
                  {match.entryFee === 0 ? 'Free' : formatInrExact(match.entryFee)}
                </span>
                {match.entryFee > 0 && (
                  <span className="text-[11px] text-zinc-400 ml-0.5">/player</span>
                )}
              </div>
              {isTeamMode && match.entryFee > 0 && (
                <p className="text-[11px] font-mono-num text-orange-300 mt-0.5">
                  Team total: {formatInrExact(teamEntryTotal)}
                </p>
              )}
            </div>
          </div>

          {/* PRIZE SECTION */}
          {isPerKill ? (
            <div className="p-3.5 rounded-xl bg-gradient-to-br from-orange-950/35 to-zinc-900 border border-orange-500/35 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-medium text-zinc-400">Entry Fee</p>
                  <p className="font-mono-num text-base font-bold text-white mt-0.5">
                    {formatInrExact(match.entryFee)}
                    <span className="text-xs font-normal text-zinc-400 ml-1">/player</span>
                  </p>
                  {isTeamMode && (
                    <p className="text-[11px] font-mono-num text-orange-300">
                      {match.matchType} total: {formatInrExact(teamEntryTotal)}
                    </p>
                  )}
                </div>
                <div className="text-right">
                  <p className="text-[11px] font-medium text-orange-300">Per Kill Reward</p>
                  <p className="font-mono-num text-xl font-extrabold text-orange-400 mt-0.5">
                    ₹{match.perKillReward}{' '}
                    <span className="text-xs font-semibold text-orange-200">/kill</span>
                  </p>
                </div>
              </div>
              <p className="text-[11px] text-zinc-300 pt-2 border-t border-zinc-800/80">
                Reward = Verified Kills × ₹{match.perKillReward}
              </p>
            </div>
          ) : isWinnerPerPlayer ? (
            <div className="p-3.5 rounded-xl bg-gradient-to-br from-cyan-950/30 to-zinc-900 border border-cyan-500/35 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-semibold text-cyan-300">Winner Prize</p>
                  <p className="font-mono-num text-xl font-extrabold text-white mt-0.5">
                    {formatInrExact(perPlayerPrize)}{' '}
                    <span className="text-xs font-semibold text-cyan-200">/player</span>
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-zinc-400">
                    {isTeamMode ? 'Winning Duo Total' : 'Total Winner Payout'}
                  </p>
                  <p className="font-mono-num text-lg font-bold text-cyan-300 mt-0.5">
                    {formatInrExact(top1)}
                  </p>
                </div>
              </div>
              <p className="text-[11px] text-zinc-300 pt-2 border-t border-zinc-800/80">
                {match.rulesNote ||
                  `${match.matchType} custom room · Winner gets ${formatInrExact(perPlayerPrize)} per player`}
              </p>
            </div>
          ) : isTeamWinner ? (
            <div className="p-3.5 rounded-xl bg-gradient-to-br from-red-950/40 to-zinc-900 border border-red-500/40 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-semibold text-red-300">Winning Squad Prize</p>
                  <p className="font-mono-num text-2xl font-extrabold text-white mt-0.5">
                    {formatInrExact(top1)}{' '}
                    <span className="text-xs font-semibold text-red-200">total</span>
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-zinc-400">Per Player Share</p>
                  <p className="font-mono-num text-base font-bold text-orange-300 mt-0.5">
                    {formatInrExact(perPlayerPrize)}
                  </p>
                </div>
              </div>
              <p className="text-[11px] text-zinc-300 pt-2 border-t border-zinc-800/80">
                {match.rulesNote ||
                  `Headshot Only 4v4 custom room · Entry ${formatInrExact(match.entryFee)}/player (${formatInrExact(teamEntryTotal)} squad total)`}
              </p>
            </div>
          ) : isSingleTopPrize ? (
            <div className="p-3.5 rounded-xl bg-gradient-to-br from-amber-950/30 to-zinc-900 border border-amber-500/40 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-semibold text-amber-300">
                    🥇 1st Place Top Prize
                  </p>
                  <p className="font-mono-num text-2xl font-extrabold text-white mt-0.5">
                    {formatInrExact(top1)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-zinc-400">
                    {isTeamMode ? 'Shared Per Player' : 'Winner Takes'}
                  </p>
                  <p className="font-mono-num text-base font-bold text-amber-300 mt-0.5">
                    {isTeamMode ? formatInrExact(perPlayerPrize) : formatInrExact(top1)}
                  </p>
                </div>
              </div>
              <p className="text-[11px] text-zinc-300 pt-2 border-t border-zinc-800/80">
                {isTeamMode
                  ? `Prize goes to the 1st place ${match.matchType.toLowerCase()} team (shared equally across ${playersPerTeam} players).`
                  : 'Prize goes to the 1st place player.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-amber-300">
                  Position Prizes · {isTeamMode ? 'Winning Teams' : 'Individual Winners'}
                </span>
                <span className="font-mono-num text-zinc-400">
                  Pool {formatInrExact(match.prizePool || top1 + top2 + top3)}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                <div className="min-w-0 p-2 sm:p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/35 text-center space-y-1">
                  <p className="text-[11px] font-bold text-amber-300 leading-tight">🥇 Top 1</p>
                  <p className="font-mono-num text-sm sm:text-base font-extrabold text-white truncate">
                    {top1 > 0 ? formatInrExact(top1) : '—'}
                  </p>
                </div>
                <div className="min-w-0 p-2 sm:p-2.5 rounded-xl bg-zinc-900/90 border border-zinc-700/80 text-center space-y-1">
                  <p className="text-[11px] font-bold text-zinc-200 leading-tight">🥈 Top 2</p>
                  <p className="font-mono-num text-sm sm:text-base font-extrabold text-white truncate">
                    {top2 > 0 ? formatInrExact(top2) : '—'}
                  </p>
                </div>
                <div className="min-w-0 p-2 sm:p-2.5 rounded-xl bg-orange-950/25 border border-orange-800/40 text-center space-y-1">
                  <p className="text-[11px] font-bold text-orange-300 leading-tight">🥉 Top 3</p>
                  <p className="font-mono-num text-sm sm:text-base font-extrabold text-white truncate">
                    {top3 > 0 ? formatInrExact(top3) : '—'}
                  </p>
                </div>
              </div>
            </div>
          )}

          {isTeamMode && (
            <p className="text-[11px] text-zinc-400">
              {playersPerTeam} players/team · Entry {formatInrExact(match.entryFee)} × {playersPerTeam} ={' '}
              <span className="text-zinc-200 font-mono-num font-semibold">
                {formatInrExact(teamEntryTotal)}
              </span>{' '}
              team total · Max {match.maxSlotsPerUser} slots/booking
            </p>
          )}

          {regState === 'open' && (extraInfo.activeInWindow || extraInfo.pastStartExtended) && (
            <p className="text-[11px] text-emerald-300 bg-emerald-950/35 border border-emerald-700/40 rounded-lg px-2.5 py-1.5">
              +10m Extra Joining Window open — slots still available while match fills.
            </p>
          )}

          {match.status === 'completed' && match.winnersSummary && (
            <p className="text-xs text-emerald-300 bg-emerald-950/30 border border-emerald-800/40 rounded-lg px-3 py-2">
              Result: {match.winnersSummary}
            </p>
          )}
        </div>

        {/* Available Slots & Action CTA */}
        <div className="space-y-3 pt-1">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-400 inline-flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-zinc-500" />
                {getLobbySlotSummary(match)}
              </span>
              <span className="font-mono-num text-zinc-200 font-medium tabular-nums">
                {match.slotsFilled}/{match.maxSlots} ({availableSlots} left)
              </span>
            </div>
            <div className="h-1.5 w-full bg-zinc-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-red-600 to-orange-500 rounded-full transition-all duration-300"
                style={{ width: `${fillPct}%` }}
              />
            </div>
          </div>

          {isJoined ? (
            <button
              onClick={onViewRoomClick}
              className="w-full min-h-[44px] bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-semibold text-sm rounded-xl flex items-center justify-center gap-2 hover:bg-emerald-500/20 transition-colors"
            >
              <Check className="w-4 h-4" />
              Joined ✅ — View Room Info
            </button>
          ) : regState === 'cancelled' ? (
            <button
              disabled
              className="w-full min-h-[44px] bg-zinc-900 border border-zinc-800 text-zinc-500 font-semibold text-sm rounded-xl cursor-not-allowed"
            >
              Match Cancelled
            </button>
          ) : regState === 'completed' ? (
            <button
              disabled
              className="w-full min-h-[44px] bg-zinc-900 border border-zinc-800 text-zinc-400 font-semibold text-sm rounded-xl cursor-not-allowed"
            >
              Match Completed
            </button>
          ) : displayStatus === 'ongoing' ? (
            <button
              disabled
              className="w-full min-h-[44px] bg-emerald-950/40 border border-emerald-600/40 text-emerald-300 font-semibold text-sm rounded-xl cursor-not-allowed"
            >
              Match Ongoing (Live)
            </button>
          ) : regState === 'full' ? (
            <button
              disabled
              className="w-full min-h-[44px] bg-zinc-900 border border-amber-800/40 text-amber-300 font-semibold text-sm rounded-xl cursor-not-allowed"
            >
              FULL ({match.slotsFilled}/{match.maxSlots})
            </button>
          ) : regState === 'paused' ? (
            <button
              disabled
              className="w-full min-h-[44px] bg-zinc-900 border border-zinc-800 text-amber-300 font-semibold text-sm rounded-xl cursor-not-allowed"
            >
              Registration Paused
            </button>
          ) : regState === 'closed' ? (
            <button
              disabled
              className="w-full min-h-[44px] bg-zinc-900 border border-zinc-800 text-zinc-500 font-semibold text-sm rounded-xl cursor-not-allowed"
            >
              Registration Closed
            </button>
          ) : regState === 'locked' ? (
            <button
              disabled
              className="w-full min-h-[44px] py-2 bg-zinc-900 border border-zinc-800 text-zinc-400 font-semibold text-xs sm:text-sm rounded-xl cursor-not-allowed inline-flex items-center justify-center gap-2 px-3 text-center leading-tight"
            >
              <Lock className="w-3.5 h-3.5 shrink-0 text-zinc-500" />
              <span>COMING SOON · Opens After Current Match</span>
            </button>
          ) : (
            <button
              onClick={() => onJoinClick(match)}
              className="w-full min-h-[44px] bg-gradient-to-r from-red-600 to-orange-500 text-white font-semibold text-sm rounded-xl hover:opacity-95 active:scale-[0.99] transition-all"
            >
              JOIN NOW · {match.entryFee === 0 ? 'Free' : `${formatInrExact(match.entryFee)}/player`}
            </button>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
            <span className="text-zinc-500">
              {isClashSquad ? 'Headshot Only · Level 30+' : 'Level 30+ · Mobile Only'}
            </span>
            <a
              href={getTournamentPath(match)}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                window.dispatchEvent(
                  new CustomEvent('jk:navigate', { detail: getTournamentPath(match) })
                );
              }}
              className="min-h-[36px] text-orange-400 hover:text-orange-300 font-semibold inline-flex items-center gap-1"
            >
              Match Details <ArrowUpRight className="w-3 h-3" />
            </a>
          </div>
        </div>
      </div>
    </article>
  );
}
