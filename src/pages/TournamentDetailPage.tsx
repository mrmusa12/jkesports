import { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  CalendarClock,
  Check,
  CheckCircle2,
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

  const top1 = Math.max(0, Math.round(match.fixedPrizes?.[1] ?? 0));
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
        .filter((m) => m.id !== match.id && m.status !== 'cancelled')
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
      : `Joined (${joinedBooking?.slotsBooked || 1} slot${(joinedBooking?.slotsBooked || 1) > 1 ? 's' : ''})`
    : displayStatus === 'ongoing'
    ? 'LIVE · Ongoing Match'
    : regState === 'cancelled'
    ? 'Cancelled'
    : regState === 'completed'
    ? 'Completed'
    : regState === 'full'
    ? 'Lobby Full · Awaiting Start'
    : regState === 'paused'
    ? 'Registration Paused'
    : regState === 'closed'
    ? 'Registration Closed'
    : regState === 'locked'
    ? 'Coming Soon · Sequential Unlock'
    : extraInfo.activeInWindow
    ? 'Registration Open (+10m Extra Time)'
    : 'Registration Open';

  return (
    <div className="space-y-8 pb-10">
      {/* Breadcrumbs */}
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
        <a
          href="/"
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            e.preventDefault();
            onNavigateUrl('/');
          }}
          className="hover:text-orange-400 transition-colors"
        >
          Home
        </a>
        <span className="text-zinc-600">/</span>
        <a
          href="/free-fire-india-tournaments"
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            e.preventDefault();
            onNavigateUrl('/free-fire-india-tournaments');
          }}
          className="hover:text-orange-400 transition-colors"
        >
          Tournaments
        </a>
        <span className="text-zinc-600">/</span>
        <a
          href={modeHubHref}
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            e.preventDefault();
            onNavigateUrl(modeHubHref);
          }}
          className="hover:text-orange-400 transition-colors"
        >
          {match.matchType}
        </a>
        <span className="text-zinc-600">/</span>
        <span className="text-zinc-200 font-medium truncate max-w-[260px]">{match.title}</span>
      </nav>

      {/* Hero Header Card */}
      <section className="rounded-2xl overflow-hidden bg-[#141418] border border-zinc-800 grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-5 relative aspect-[16/10] lg:aspect-auto bg-zinc-950">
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
          <div className="absolute top-3 left-3 flex flex-wrap gap-2">
            <span className="px-2.5 py-1 rounded-lg bg-black/80 border border-orange-500/40 text-orange-300 text-xs font-semibold inline-flex items-center gap-1.5">
              {isPerKill ? <Crosshair className="w-3.5 h-3.5" /> : <Trophy className="w-3.5 h-3.5" />}
              {isPerKill ? 'Per Kill Match' : 'Top 1 · 2 · 3 Prize'}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-black/80 border border-zinc-700 text-zinc-200 text-xs font-semibold">
              {statusText}
            </span>
          </div>
        </div>

        <div className="lg:col-span-7 p-4 sm:p-8 flex flex-col justify-between gap-5 min-w-0">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-orange-400 font-semibold">
              <span className="inline-flex items-center gap-1">
                <Gamepad2 className="w-4 h-4" /> Free Fire India
              </span>
              <span className="text-zinc-600">·</span>
              <span>{match.matchType} Custom Room</span>
              <span className="text-zinc-600">·</span>
              <span>{match.mapName}</span>
            </div>

            <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white leading-tight">
              {match.title} – Free Fire India {match.matchType}
            </h1>

            <p className="text-sm text-zinc-300 leading-relaxed">
              Official JK ESPORTS {match.matchType} competition on {match.mapName} scheduled in
              Indian Standard Time (IST). {prizeSummary}. Open to verified Level 30+ players across
              India &amp; Jammu &amp; Kashmir.
            </p>

            {!indexable && (
              <div className="p-3 rounded-xl bg-amber-950/35 border border-amber-700/40 text-xs text-amber-200 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  This tournament record is cancelled and marked noindex; browse active rooms for open
                  custom lobbies.
                </span>
              </div>
            )}
          </div>

          {/* Core Stats Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-zinc-900/90 border border-zinc-800">
              <p className="text-zinc-500">Entry Fee</p>
              <p className="font-mono-num text-base font-bold text-white mt-0.5">
                {match.entryFee <= 0 ? 'Free' : `₹${match.entryFee}`}
                {match.matchType !== 'Solo' && match.entryFee > 0 ? '/player' : ''}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-zinc-900/90 border border-zinc-800">
              <p className="text-zinc-500">{isPerKill ? 'Per Kill Rate' : 'Total Prize Pool'}</p>
              <p className="font-mono-num text-base font-bold text-orange-400 mt-0.5">
                {isPerKill
                  ? `₹${match.perKillReward}/kill`
                  : `₹${Math.max(0, Math.round(match.prizePool || top1 + top2 + top3)).toLocaleString('en-IN')}`}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-zinc-900/90 border border-zinc-800">
              <p className="text-zinc-500">Schedule (IST)</p>
              <p className="font-mono-num text-xs font-bold text-zinc-100 mt-1">
                {formatIstDateTime(match.scheduledAt.toDate())}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-zinc-900/90 border border-zinc-800">
              <p className="text-zinc-500">Slots</p>
              <p className="font-mono-num text-base font-bold text-emerald-400 mt-0.5">
                {match.slotsFilled}/{match.maxSlots}
              </p>
            </div>
          </div>

          {/* Slot Progress + Action CTA */}
          <div className="space-y-3 pt-1">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-400 inline-flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-zinc-500" />
                  Registration Availability
                </span>
                <span className="font-mono-num text-zinc-200 font-medium">
                  {availableSlots} slot{availableSlots === 1 ? '' : 's'} remaining
                </span>
              </div>
              <div className="h-2 w-full bg-zinc-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-red-600 to-orange-500 rounded-full"
                  style={{ width: `${fillPct}%` }}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {isJoined ? (
                <button
                  type="button"
                  onClick={() => onNavigateUrl('/my-matches')}
                  className="w-full sm:w-auto min-h-[48px] px-6 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-semibold text-sm inline-flex items-center justify-center gap-2 hover:bg-emerald-500/20"
                >
                  <Check className="w-4 h-4 shrink-0" />
                  Joined — View Room ID &amp; Password
                </button>
              ) : regState === 'open' && displayStatus !== 'ongoing' ? (
                <button
                  type="button"
                  onClick={() => onJoinClick(match)}
                  className="w-full sm:w-auto min-h-[48px] px-6 rounded-xl bg-gradient-to-r from-red-600 to-orange-500 text-white font-semibold text-sm hover:opacity-95"
                >
                  JOIN MATCH · {match.entryFee === 0 ? 'Free' : `₹${match.entryFee}`}
                  {match.matchType !== 'Solo' && match.entryFee > 0 ? '/player' : ''}
                </button>
              ) : (
                <button
                  type="button"
                  disabled
                  className="w-full sm:w-auto min-h-[48px] px-6 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-400 font-semibold text-sm cursor-not-allowed inline-flex items-center justify-center gap-2"
                >
                  {regState === 'locked' && <Lock className="w-4 h-4 shrink-0" />}
                  {statusText}
                </button>
              )}

              <a
                href={modeHubHref}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                  e.preventDefault();
                  onNavigateUrl(modeHubHref);
                }}
                className="w-full sm:w-auto min-h-[46px] px-5 rounded-xl bg-zinc-900 border border-zinc-700 text-zinc-200 text-xs font-semibold inline-flex items-center justify-center gap-2 hover:border-zinc-600"
              >
                <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                All {match.matchType} Tournaments
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Prize Distribution & Schedule Breakdown */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="p-6 rounded-2xl bg-[#141418] border border-zinc-800 space-y-4">
          <h2 className="font-display text-2xl font-bold text-white flex items-center gap-2">
            <Trophy className="w-5 h-5 text-amber-400" />
            Prize Pool &amp; Distribution (₹ INR)
          </h2>

          {isPerKill ? (
            <div className="p-4 rounded-xl bg-orange-950/30 border border-orange-500/35 space-y-2 text-sm text-zinc-200">
              <p className="font-semibold text-orange-300">
                Per-Kill Payout: ₹{match.perKillReward} per verified elimination
              </p>
              <p className="text-xs text-zinc-300 leading-relaxed">
                Your payout is calculated strictly as <strong>Verified Kills × ₹{match.perKillReward}</strong>.
                Score 5 kills to earn ₹{(match.perKillReward * 5).toLocaleString('en-IN')}, or 10 kills to earn ₹
                {(match.perKillReward * 10).toLocaleString('en-IN')} credited directly to your wallet.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-3">
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/35 text-center space-y-1">
                <p className="text-xs font-bold text-amber-300">1st Place</p>
                <p className="font-mono-num text-lg font-extrabold text-white">
                  {top1 > 0 ? `₹${top1.toLocaleString('en-IN')}` : '—'}
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-zinc-900 border border-zinc-700 text-center space-y-1">
                <p className="text-xs font-bold text-zinc-200">2nd Place</p>
                <p className="font-mono-num text-lg font-extrabold text-white">
                  {top2 > 0 ? `₹${top2.toLocaleString('en-IN')}` : '—'}
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-orange-950/30 border border-orange-800/40 text-center space-y-1">
                <p className="text-xs font-bold text-orange-300">3rd Place</p>
                <p className="font-mono-num text-lg font-extrabold text-white">
                  {top3 > 0 ? `₹${top3.toLocaleString('en-IN')}` : '—'}
                </p>
              </div>
            </div>
          )}

          {match.prizeBreakdown && (
            <p className="text-xs text-zinc-400 leading-relaxed">{match.prizeBreakdown}</p>
          )}
        </div>

        <div className="p-6 rounded-2xl bg-[#141418] border border-zinc-800 space-y-4">
          <h2 className="font-display text-2xl font-bold text-white flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
            Eligibility, Rules &amp; Room Timing
          </h2>
          <ul className="space-y-2.5 text-xs sm:text-sm text-zinc-300 list-disc pl-5">
            <li>
              <strong>Free Fire Account Level 30+:</strong> Mandatory check in waiting lobby. Sub-Level 30
              accounts are kicked without refund.
            </li>
            <li>
              <strong>Team Structure:</strong> {match.matchType} ({match.playersPerTeam} player
              {match.playersPerTeam > 1 ? 's' : ''} per team, max {match.maxSlotsPerUser} slot
              {match.maxSlotsPerUser > 1 ? 's' : ''} per booking).
            </li>
            <li>
              <strong>Room ID &amp; Password Unlock:</strong> Automatically revealed in{' '}
              <span className="text-orange-300 font-semibold">My Matches</span> exactly 10 minutes
              before match start ({formatIstDateTime(match.unlockAt.toDate())}).
            </li>
            <li>
              <strong>Anti-Cheat Zero Tolerance:</strong> Hacks, headshot panels, emulator bypass, or Solo
              teaming leads to permanent ban with zero refund.
            </li>
          </ul>
          <div className="flex flex-wrap gap-3 text-xs pt-1">
            <a
              href="/terms-and-conditions"
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                onNavigateUrl('/terms-and-conditions');
              }}
              className="text-orange-400 hover:underline font-semibold"
            >
              Read Full Tournament Rules
            </a>
            <a
              href="/refund-policy"
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                onNavigateUrl('/refund-policy');
              }}
              className="text-zinc-300 hover:text-orange-400 underline"
            >
              Refund Policy
            </a>
          </div>
        </div>
      </section>

      {/* Historical / Verified Match Results when available */}
      {(match.status === 'completed' || matchWinners.length > 0 || match.winnersSummary) && (
        <section className="p-6 rounded-2xl bg-[#141418] border border-emerald-800/40 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-2xl font-bold text-white flex items-center gap-2">
              <Award className="w-5 h-5 text-emerald-400" />
              Verified Match Results
            </h2>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-300">
              <CheckCircle2 className="w-4 h-4" /> Admin Verified
            </span>
          </div>

          {match.winnersSummary && (
            <p className="text-sm text-emerald-200 bg-emerald-950/35 border border-emerald-800/40 rounded-xl px-4 py-3">
              {match.winnersSummary}
            </p>
          )}

          {matchWinners.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {matchWinners.map((w) => (
                <div
                  key={w.id}
                  className="p-4 rounded-xl bg-zinc-900/90 border border-zinc-800 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-amber-400">Rank #{w.position}</p>
                    <p className="text-sm font-semibold text-white truncate">{w.playerName}</p>
                  </div>
                  <InrAmount amount={w.prizeAmount} className="text-base font-bold text-emerald-400" />
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-zinc-400">
              Match completed — detailed verified winners appear on{' '}
              <a
                href="/tournament-results"
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                  e.preventDefault();
                  onNavigateUrl('/tournament-results');
                }}
                className="text-orange-400 hover:underline"
              >
                Tournament Results
              </a>
              .
            </p>
          )}
        </section>
      )}

      {/* Related Tournaments (Crawlable Internal Links) */}
      {relatedMatches.length > 0 && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-2xl font-bold text-white flex items-center gap-2">
              <CalendarClock className="w-5 h-5 text-orange-400 shrink-0" />
              More Free Fire India Rooms Today
            </h2>
            <a
              href="/free-fire-india-tournaments"
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                onNavigateUrl('/free-fire-india-tournaments');
              }}
              className="min-h-[40px] text-xs font-semibold text-orange-400 hover:text-orange-300 inline-flex items-center gap-1"
            >
              View All <ArrowRight className="w-3.5 h-3.5" />
            </a>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {relatedMatches.map((rm) => {
              const rmPath = getTournamentPath(rm);
              return (
                <a
                  key={rm.id}
                  href={rmPath}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                    e.preventDefault();
                    onNavigateUrl(rmPath);
                  }}
                  className="p-4 rounded-xl bg-[#141418] border border-zinc-800 hover:border-orange-500/50 transition-colors space-y-1.5"
                >
                  <p className="text-[11px] font-semibold text-orange-400">
                    {rm.matchType} · ₹{rm.entryFee} Entry
                  </p>
                  <h3 className="font-display text-lg font-bold text-white truncate">{rm.title}</h3>
                  <p className="text-xs text-zinc-400">
                    {formatIstDateTime(rm.scheduledAt.toDate())}
                  </p>
                </a>
              );
            })}
          </div>
        </section>
      )}

      <aside className="p-4 rounded-xl bg-zinc-900/60 border border-zinc-800 text-xs text-zinc-400">
        {OFFICIAL_NON_AFFILIATION_NOTICE}
      </aside>
    </div>
  );
}
