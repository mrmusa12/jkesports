import { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  Crosshair,
  Gamepad2,
  Lock,
  ShieldCheck,
  Trophy,
  Users,
} from 'lucide-react';
import { InrAmount } from '../components/InrAmount';
import { useAuth } from '../context/AuthContext';
import {
  formatIstDateTime,
  getMatchImage,
  OFFICIAL_NON_AFFILIATION_NOTICE,
} from '../lib/constants';
import {
  getMatchDisplayStatus,
  getMatchRegistrationState,
  isInExtraJoiningWindow,
} from '../lib/sequentialEngine';
import {
  getTournamentPath,
  getTournamentPrizeSummary,
  isTournamentIndexable,
} from '../lib/tournamentSeo';
import type { MatchParticipant, PublicWinner, TournamentMatch } from '../types';

interface TournamentDetailPageProps {
  match: TournamentMatch;
  allMatches: TournamentMatch[];
  winners: PublicWinner[];
  isJoined: boolean;
  joinedBooking?: MatchParticipant;
  onJoinClick: (match: TournamentMatch) => void;
  onNavigateUrl: (url: string) => void;
}

export function TournamentDetailPage({
  match,
  allMatches,
  winners,
  isJoined,
  joinedBooking,
  onJoinClick,
  onNavigateUrl,
}: TournamentDetailPageProps) {
  const { settings } = useAuth();
  const artworkSrc = getMatchImage(match.matchType, settings.modeArtwork, match.customImageUrl);
  const regState = getMatchRegistrationState(match);
  const displayStatus = getMatchDisplayStatus(match);
  const extraInfo = isInExtraJoiningWindow(match);
  const availableSlots = Math.max(0, match.maxSlots - match.slotsFilled);
  const fillPct = Math.min(100, Math.round((match.slotsFilled / Math.max(1, match.maxSlots)) * 100));
  const isPerKill = match.rewardType === 'per_kill';

  const top1 = Math.max(0, Math.round(match.fixedPrizes?.[1] ?? match.prizePool ?? 0));
  const top2 = Math.max(0, Math.round(match.fixedPrizes?.[2] ?? 0));
  const top3 = Math.max(0, Math.round(match.fixedPrizes?.[3] ?? 0));

  const modeHubHref =
    match.matchType === 'Solo'
      ? '/solo-tournaments'
      : match.matchType === 'Duo'
      ? '/duo-tournaments'
      : '/squad-tournaments';

  const matchWinners = useMemo(
    () => winners.filter((w) => w.matchId === match.id),
    [winners, match.id]
  );

  const relatedMatches = useMemo(
    () =>
      allMatches
        .filter((m) => m.id !== match.id && !m.isHidden && m.status !== 'cancelled')
        .slice(0, 3),
    [allMatches, match.id]
  );

  const indexable = isTournamentIndexable({
    id: match.id,
    title: match.title,
    matchType: match.matchType,
    rewardType: match.rewardType,
    mapName: match.mapName,
    scheduledAtMs: match.scheduledAt.toMillis(),
    entryFee: match.entryFee,
    perKillReward: match.perKillReward,
    fixedPrizes: match.fixedPrizes,
    playersPerTeam: match.playersPerTeam,
    maxSlotsPerUser: match.maxSlotsPerUser,
    prizePool: match.prizePool,
    prizeBreakdown: match.prizeBreakdown,
    maxSlots: match.maxSlots,
    slotsFilled: match.slotsFilled,
    status: match.status,
    registrationStatus: match.registrationStatus,
  });

  const prizeSummary = getTournamentPrizeSummary({
    id: match.id,
    title: match.title,
    matchType: match.matchType,
    rewardType: match.rewardType,
    mapName: match.mapName,
    scheduledAtMs: match.scheduledAt.toMillis(),
    entryFee: match.entryFee,
    perKillReward: match.perKillReward,
    fixedPrizes: match.fixedPrizes,
    playersPerTeam: match.playersPerTeam,
    maxSlotsPerUser: match.maxSlotsPerUser,
    prizePool: match.prizePool,
    prizeBreakdown: match.prizeBreakdown,
    maxSlots: match.maxSlots,
    slotsFilled: match.slotsFilled,
    status: match.status,
    registrationStatus: match.registrationStatus,
  });

  const statusText = isJoined
    ? displayStatus === 'ongoing'
      ? `LIVE · Joined (${joinedBooking?.slotsBooked || 1})`
      : `Joined (${joinedBooking?.slotsBooked || 1})`
    : displayStatus === 'ongoing'
    ? 'LIVE'
    : regState === 'cancelled'
    ? 'Cancelled'
    : regState === 'completed'
    ? 'Completed'
    : regState === 'full'
    ? 'Lobby Full'
    : regState === 'paused'
    ? 'Paused'
    : regState === 'closed'
    ? 'Closed'
    : regState === 'locked'
    ? 'Locked · Sequential'
    : extraInfo.activeInWindow
    ? 'Open (+10m)'
    : 'Open';

  const navClick = (href: string) => (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onNavigateUrl(href);
  };

  return (
    <div className="space-y-2.5 pb-4">
      {/* Compact Breadcrumbs */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[10px] text-zinc-400 overflow-x-auto jk-scrollbar-none whitespace-nowrap">
        <a href="/" onClick={navClick('/')} className="hover:text-orange-400">
          Home
        </a>
        <span className="text-zinc-600">/</span>
        <a href="/free-fire-india-tournaments" onClick={navClick('/free-fire-india-tournaments')} className="hover:text-orange-400">
          Tournaments
        </a>
        <span className="text-zinc-600">/</span>
        <a href={modeHubHref} onClick={navClick(modeHubHref)} className="hover:text-orange-400">
          {match.matchType}
        </a>
        <span className="text-zinc-600">/</span>
        <span className="text-zinc-200 font-medium truncate max-w-[180px]">{match.title}</span>
      </nav>

      {/* Compact Hero Header Card */}
      <section className="rounded-[11px] overflow-hidden bg-[#141418] border border-zinc-800 grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-4 relative h-28 sm:h-36 lg:h-auto lg:min-h-[180px] bg-zinc-950">
          <img
            src={artworkSrc}
            alt={`${match.title} Free Fire India ${match.matchType} custom room tournament banner`}
            width={640}
            height={360}
            loading="eager"
            decoding="async"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-top"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#141418] via-black/35 to-black/20" />
          <div className="absolute top-2 left-2 right-2 flex flex-wrap items-center justify-between gap-1.5">
            <span className="px-2 py-0.5 rounded-md bg-black/80 border border-orange-500/40 text-orange-300 text-[10px] font-semibold inline-flex items-center gap-1">
              {isPerKill ? <Crosshair className="w-3 h-3" /> : <Trophy className="w-3 h-3" />}
              {isPerKill ? 'Per Kill' : 'Top Prize'}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-black/80 border border-zinc-700 text-zinc-200 text-[10px] font-semibold">
              {statusText}
            </span>
          </div>
        </div>

        <div className="lg:col-span-8 p-3 sm:p-4 flex flex-col justify-between gap-2.5 min-w-0">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-orange-400 font-semibold">
              <span className="inline-flex items-center gap-1">
                <Gamepad2 className="w-3 h-3" /> Free Fire India
              </span>
              <span className="text-zinc-600">·</span>
              <span>{match.matchType}</span>
              <span className="text-zinc-600">·</span>
              <span>{match.mapName}</span>
            </div>

            <h1 className="font-display text-[19px] sm:text-2xl font-bold text-white leading-tight">
              {match.title} – {match.matchType}
            </h1>

            <p className="text-[11px] sm:text-xs text-zinc-300 leading-snug line-clamp-2">
              {prizeSummary}. Level 30+ mobile-only custom room on {match.mapName} in IST.
            </p>

            {!indexable && (
              <div className="p-2 rounded-lg bg-amber-950/35 border border-amber-700/40 text-[10px] text-amber-200 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>Cancelled tournament record (noindex). Browse active rooms for open lobbies.</span>
              </div>
            )}
          </div>

          {/* Tight 4-Cell Stats Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[11px]">
            <div className="p-2 rounded-lg bg-zinc-900/90 border border-zinc-800">
              <p className="text-[10px] text-zinc-500">Entry Fee</p>
              <p className="font-mono-num text-[12px] font-semibold text-white">
                {match.entryFee <= 0 ? 'Free' : `₹${match.entryFee}`}
                {match.matchType !== 'Solo' && match.entryFee > 0 ? '/pl' : ''}
              </p>
            </div>
            <div className="p-2 rounded-lg bg-zinc-900/90 border border-zinc-800">
              <p className="text-[10px] text-zinc-500">{isPerKill ? 'Per Kill' : 'Prize Pool'}</p>
              <p className="font-mono-num text-[12px] font-semibold text-orange-400">
                {isPerKill
                  ? `₹${match.perKillReward}/kill`
                  : `₹${Math.max(0, Math.round(match.prizePool || top1 + top2 + top3)).toLocaleString('en-IN')}`}
              </p>
            </div>
            <div className="p-2 rounded-lg bg-zinc-900/90 border border-zinc-800">
              <p className="text-[10px] text-zinc-500">Schedule (IST)</p>
              <p className="font-mono-num text-[10px] font-semibold text-zinc-100 leading-tight mt-0.5 truncate">
                {formatIstDateTime(match.scheduledAt.toDate())}
              </p>
            </div>
            <div className="p-2 rounded-lg bg-zinc-900/90 border border-zinc-800">
              <p className="text-[10px] text-zinc-500">Slots</p>
              <p className="font-mono-num text-[12px] font-semibold text-emerald-400">
                {match.slotsFilled}/{match.maxSlots}
              </p>
            </div>
          </div>

          {/* Slot Progress + Action Row */}
          <div className="space-y-2">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px]">
                <span className="text-zinc-400 inline-flex items-center gap-1">
                  <Users className="w-3 h-3 text-zinc-500" />
                  Availability
                </span>
                <span className="font-mono-num text-zinc-200 font-medium">
                  {availableSlots} left
                </span>
              </div>
              <div className="h-1.5 w-full bg-zinc-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-red-600 to-orange-500 rounded-full"
                  style={{ width: `${fillPct}%` }}
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              {isJoined ? (
                <button
                  type="button"
                  onClick={() => onNavigateUrl('/my-matches')}
                  className="flex-1 sm:flex-initial h-9 px-4 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-semibold text-[12px] inline-flex items-center justify-center gap-1.5 hover:bg-emerald-500/20"
                >
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  View Room Credentials
                </button>
              ) : regState === 'open' && displayStatus !== 'ongoing' ? (
                <button
                  type="button"
                  onClick={() => onJoinClick(match)}
                  className="flex-1 sm:flex-initial h-9 px-4 rounded-lg bg-gradient-to-r from-red-600 to-orange-500 text-white font-semibold text-[12px] hover:opacity-95"
                >
                  Join · {match.entryFee === 0 ? 'Free' : `₹${match.entryFee}`}
                  {match.matchType !== 'Solo' && match.entryFee > 0 ? '/pl' : ''}
                </button>
              ) : (
                <button
                  type="button"
                  disabled
                  className="flex-1 sm:flex-initial h-9 px-4 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-400 font-semibold text-[12px] cursor-not-allowed inline-flex items-center justify-center gap-1.5"
                >
                  {regState === 'locked' && <Lock className="w-3.5 h-3.5 shrink-0" />}
                  {statusText}
                </button>
              )}

              <a
                href={modeHubHref}
                onClick={navClick(modeHubHref)}
                className="h-9 px-3 rounded-lg bg-zinc-900 border border-zinc-700 text-zinc-200 text-[11px] font-medium inline-flex items-center gap-1 hover:border-zinc-600 whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3 h-3 shrink-0" />
                {match.matchType}
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Prize Distribution + Collapsible Rules */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-2">
        <div className="p-3 rounded-[11px] bg-[#141418] border border-zinc-800 space-y-2">
          <h2 className="font-display text-[15px] font-bold text-white flex items-center gap-1.5">
            <Trophy className="w-4 h-4 text-amber-400" />
            Prize Breakdown (₹ INR)
          </h2>

          {isPerKill ? (
            <div className="p-2.5 rounded-lg bg-orange-950/30 border border-orange-500/30 text-[11px] text-zinc-200 space-y-1">
              <p className="font-semibold text-orange-300">
                ₹{match.perKillReward} per verified elimination
              </p>
              <p className="text-zinc-300 leading-snug">
                5 kills = ₹{(match.perKillReward * 5).toLocaleString('en-IN')} · 10 kills = ₹
                {(match.perKillReward * 10).toLocaleString('en-IN')} credited to wallet.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-1.5 text-center">
              <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/35">
                <p className="text-[10px] font-semibold text-amber-300">1st Place</p>
                <p className="font-mono-num text-[13px] font-bold text-white">
                  {top1 > 0 ? `₹${top1.toLocaleString('en-IN')}` : '—'}
                </p>
              </div>
              <div className="p-2 rounded-lg bg-zinc-900 border border-zinc-700">
                <p className="text-[10px] font-semibold text-zinc-200">2nd Place</p>
                <p className="font-mono-num text-[13px] font-bold text-white">
                  {top2 > 0 ? `₹${top2.toLocaleString('en-IN')}` : '—'}
                </p>
              </div>
              <div className="p-2 rounded-lg bg-orange-950/30 border border-orange-800/40">
                <p className="text-[10px] font-semibold text-orange-300">3rd Place</p>
                <p className="font-mono-num text-[13px] font-bold text-white">
                  {top3 > 0 ? `₹${top3.toLocaleString('en-IN')}` : '—'}
                </p>
              </div>
            </div>
          )}

          {match.prizeBreakdown && (
            <p className="text-[10px] text-zinc-400 leading-snug">{match.prizeBreakdown}</p>
          )}
        </div>

        <details className="group rounded-[11px] bg-[#141418] border border-zinc-800 overflow-hidden" open>
          <summary className="px-3 py-2.5 flex items-center justify-between gap-2 cursor-pointer list-none select-none [&::-webkit-details-marker]:hidden">
            <span className="font-display text-[15px] font-bold text-white flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              Rules &amp; Room Unlock
            </span>
            <ChevronDown className="w-4 h-4 text-zinc-400 transition-transform group-open:rotate-180" />
          </summary>
          <div className="px-3 pb-3 pt-1 border-t border-zinc-800/80 space-y-1.5">
            <ul className="space-y-1 text-[11px] text-zinc-300 list-disc pl-4 leading-snug">
              <li>Level 30+ Free Fire accounts only (mobile only).</li>
              <li>
                {match.matchType} · {match.playersPerTeam} player{match.playersPerTeam > 1 ? 's' : ''}/team · max{' '}
                {match.maxSlotsPerUser} slot{match.maxSlotsPerUser > 1 ? 's' : ''}/booking.
              </li>
              <li>
                Room ID unlocks 15 mins before start ({formatIstDateTime(match.unlockAt.toDate())}).
              </li>
              <li>Zero tolerance for hacks, panels, emulators, or teaming.</li>
            </ul>
            <div className="flex flex-wrap gap-3 text-[10px] pt-1">
              <a href="/terms-and-conditions" onClick={navClick('/terms-and-conditions')} className="text-orange-400 hover:underline font-semibold">
                Full Rules
              </a>
              <a href="/refund-policy" onClick={navClick('/refund-policy')} className="text-zinc-300 hover:text-orange-400 underline">
                Refund Policy
              </a>
            </div>
          </div>
        </details>
      </section>

      {/* Historical / Verified Match Results when available */}
      {(match.status === 'completed' || matchWinners.length > 0 || match.winnersSummary) && (
        <section className="p-3 rounded-[11px] bg-[#141418] border border-emerald-800/40 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-[15px] font-bold text-white flex items-center gap-1.5">
              <Award className="w-4 h-4 text-emerald-400" />
              Verified Results
            </h2>
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-300">
              <CheckCircle2 className="w-3.5 h-3.5" /> Verified
            </span>
          </div>

          {match.winnersSummary && (
            <p className="text-[11px] text-emerald-200 bg-emerald-950/35 border border-emerald-800/40 rounded-lg px-2.5 py-1.5">
              {match.winnersSummary}
            </p>
          )}

          {matchWinners.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
              {matchWinners.map((w) => (
                <div
                  key={w.id}
                  className="p-2 rounded-lg bg-zinc-900/90 border border-zinc-800 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold text-amber-400">Rank #{w.position}</p>
                    <p className="text-[11px] font-semibold text-white truncate">{w.playerName}</p>
                  </div>
                  <InrAmount amount={w.prizeAmount} className="text-[12px] font-bold text-emerald-400" />
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Related Tournaments */}
      {relatedMatches.length > 0 && (
        <section className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-[15px] font-bold text-white flex items-center gap-1.5">
              <CalendarClock className="w-4 h-4 text-orange-400 shrink-0" />
              More Rooms Today
            </h2>
            <a
              href="/free-fire-india-tournaments"
              onClick={navClick('/free-fire-india-tournaments')}
              className="text-[11px] font-semibold text-orange-400 hover:text-orange-300 inline-flex items-center gap-0.5"
            >
              View All <ArrowRight className="w-3 h-3" />
            </a>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
            {relatedMatches.map((rm) => {
              const rmPath = getTournamentPath(rm);
              return (
                <a
                  key={rm.id}
                  href={rmPath}
                  onClick={navClick(rmPath)}
                  className="p-2.5 rounded-[11px] bg-[#141418] border border-zinc-800 hover:border-orange-500/50 transition-colors"
                >
                  <p className="text-[10px] font-semibold text-orange-400">
                    {rm.matchType} · ₹{rm.entryFee}
                  </p>
                  <h3 className="font-display text-[14px] font-bold text-white truncate">
                    {rm.title}
                  </h3>
                  <p className="text-[10px] text-zinc-400 truncate">
                    {formatIstDateTime(rm.scheduledAt.toDate())}
                  </p>
                </a>
              );
            })}
          </div>
        </section>
      )}

      <aside className="p-2.5 rounded-[11px] bg-zinc-900/60 border border-zinc-800 text-[10px] text-zinc-400 leading-snug">
        {OFFICIAL_NON_AFFILIATION_NOTICE}
      </aside>
    </div>
  );
}
