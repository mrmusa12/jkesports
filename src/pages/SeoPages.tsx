import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Crosshair,
  ExternalLink,
  FileText,
  HelpCircle,
  Lock,
  Mail,
  MessageCircle,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trophy,
  Users,
  Wallet,
} from 'lucide-react';
import championshipPhoneImg from '../assets/images/championship_gaming_phone_1797079083168.webp';
import { getTournamentPath } from '../lib/tournamentSeo';
import { BurmundaClassicSection } from '../components/BurmundaClassicSection';
import { InrAmount } from '../components/InrAmount';
import { LevelBadge } from '../components/LevelBadge';
import { MatchCard } from '../components/MatchCard';
import { TimetableSection } from '../components/TimetableSection';
import { useAuth } from '../context/AuthContext';
import { BLOG_ARTICLES, getFullBlogArticle } from '../lib/blogContent';
import { isBurmundaClassicMatch } from '../lib/burmundaConfig';
import {
  formatIstDateTime,
  OFFICIAL_NON_AFFILIATION_NOTICE,
  REFERRAL_MIN_DEPOSIT,
  REFERRAL_MIN_MATCHES,
  REFERRAL_REWARD_INR,
  WHATSAPP_SUPPORT_NUMBER,
  WHATSAPP_SUPPORT_URL,
} from '../lib/constants';
import { SEO_PAGES, type AppRouteKey } from '../lib/seoConfig';
import {
  getChampionshipData,
  getLeaderboardData,
  type LeaderboardGateResponse,
} from '../services/localDatabase';
import type {
  ChampionshipConfig,
  ChampionshipStandingEntry,
  MatchParticipant,
  MatchType,
  PublicWinner,
  RewardType,
  TournamentMatch,
} from '../types';

interface NavLinkProps {
  href: string;
  onNavigateUrl: (url: string) => void;
  className?: string;
  children: React.ReactNode;
}

function SpaAnchor({ href, onNavigateUrl, className = '', children }: NavLinkProps) {
  return (
    <a
      href={href}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        onNavigateUrl(href);
      }}
      className={className}
    >
      {children}
    </a>
  );
}

function BreadcrumbBar({
  items,
  onNavigateUrl,
}: {
  items: Array<{ href?: string; label: string }>;
  onNavigateUrl: (url: string) => void;
}) {
  return (
    <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
      <SpaAnchor href="/" onNavigateUrl={onNavigateUrl} className="hover:text-orange-400 transition-colors">
        Home
      </SpaAnchor>
      {items.map((item, idx) => (
        <span key={`${item.label}-${idx}`} className="inline-flex items-center gap-2">
          <span className="text-zinc-600">/</span>
          {item.href ? (
            <SpaAnchor
              href={item.href}
              onNavigateUrl={onNavigateUrl}
              className="hover:text-orange-400 transition-colors"
            >
              {item.label}
            </SpaAnchor>
          ) : (
            <span className="text-zinc-200 font-medium">{item.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}

function DisclaimerFooterBox({
  onNavigateUrl,
}: {
  onNavigateUrl: (url: string) => void;
}) {
  return (
    <aside className="p-4 rounded-xl bg-zinc-900/60 border border-zinc-800/90 text-xs text-zinc-400 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <p className="leading-relaxed">{OFFICIAL_NON_AFFILIATION_NOTICE}</p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 shrink-0">
        <SpaAnchor
          href="/about-us"
          onNavigateUrl={onNavigateUrl}
          className="text-zinc-300 hover:text-orange-400 underline underline-offset-2"
        >
          About
        </SpaAnchor>
        <SpaAnchor
          href="/contact-us"
          onNavigateUrl={onNavigateUrl}
          className="text-zinc-300 hover:text-orange-400 underline underline-offset-2"
        >
          Contact
        </SpaAnchor>
        <SpaAnchor
          href="/rules"
          onNavigateUrl={onNavigateUrl}
          className="text-zinc-300 hover:text-orange-400 underline underline-offset-2"
        >
          Rules &amp; Fair Play
        </SpaAnchor>
        <SpaAnchor
          href="/terms-and-conditions"
          onNavigateUrl={onNavigateUrl}
          className="text-zinc-300 hover:text-orange-400 underline underline-offset-2"
        >
          Terms
        </SpaAnchor>
        <SpaAnchor
          href="/refund-policy"
          onNavigateUrl={onNavigateUrl}
          className="text-zinc-300 hover:text-orange-400 underline underline-offset-2"
        >
          Refund Policy
        </SpaAnchor>
        <SpaAnchor
          href="/privacy-policy"
          onNavigateUrl={onNavigateUrl}
          className="text-zinc-300 hover:text-orange-400 underline underline-offset-2"
        >
          Privacy Policy
        </SpaAnchor>
      </div>
    </aside>
  );
}

interface TournamentHubProps {
  routePath:
    | '/free-fire-india-tournaments'
    | '/solo-tournaments'
    | '/duo-tournaments'
    | '/squad-tournaments'
    | '/per-kill-matches';
  matches: TournamentMatch[];
  joinedMatchIds: Set<string>;
  joinedMatches: MatchParticipant[];
  onJoinClick: (match: TournamentMatch) => void;
  onNavigateUrl: (url: string) => void;
}

const HUB_DETAILS: Record<
  TournamentHubProps['routePath'],
  {
    breadcrumb: string;
    fixedMode: 'All' | MatchType;
    fixedReward: 'All' | RewardType;
    lead: string;
    hinglishNote: string;
    highlights: Array<{ title: string; body: string }>;
  }
> = {
  '/free-fire-india-tournaments': {
    breadcrumb: 'Free Fire India Tournaments',
    fixedMode: 'All',
    fixedReward: 'All',
    lead: 'Join daily Free Fire India custom room competitions on JK ESPORTS. Compete across Solo (48 players), Duo (24 teams), and Squad (12 teams) lobbies scheduled in Indian Standard Time (IST) from 6:00 AM to 11:00 PM.',
    hinglishNote:
      'Har roz 12 structured custom rooms IST timing par chalte hain — Level 30+ Free Fire UID aur ₹ INR wallet ke saath turant join karein.',
    highlights: [
      {
        title: 'Two Distinct Reward Systems',
        body: 'Per-Kill matches pay for every verified elimination (₹20/kill on ₹30 entry, ₹40/kill on ₹60 entry), while Top Prize matches award fixed Top 1, Top 2 & Top 3 rank prizes.',
      },
      {
        title: 'Automatic 10-Min Room Unlock',
        body: 'Joined players receive the Custom Room ID and Password directly inside My Matches exactly 10 minutes before match start in IST.',
      },
      {
        title: 'Verified ₹ INR Wallet Ledger',
        body: 'Track every ₹ entry fee, verified prize win, referral bonus, and UPI withdrawal starting at ₹101 with transparent ledger tracking.',
      },
    ],
  },
  '/solo-tournaments': {
    breadcrumb: 'Solo Tournaments',
    fixedMode: 'Solo',
    fixedReward: 'All',
    lead: 'Test your individual aim, zone rotation, and 1v1 gloo wall speed in 48-player Free Fire India Solo custom rooms on JK ESPORTS. Choose ₹30 or ₹60 entry rooms in either Per-Kill or Top 1/2/3 prize format.',
    hinglishNote:
      'Solo custom rooms me har player akele khelta hai — teaming bilkul mana hai. Morning 6:00 AM, 7:30 AM, 9:00 AM aur 10:30 AM IST slots open hain.',
    highlights: [
      {
        title: 'Solo Per-Kill Format',
        body: '₹30 entry pays ₹20 per verified kill; ₹60 entry pays ₹40 per verified kill. Example: 10 kills at ₹40/kill = ₹400 straight to your wallet.',
      },
      {
        title: 'Solo Top Prize Format',
        body: '₹30 entry rewards Top 1 ₹700, Top 2 ₹200, Top 3 ₹100. ₹60 entry doubles prizes to Top 1 ₹1,400, Top 2 ₹400, Top 3 ₹200.',
      },
      {
        title: 'Strict No-Teaming Enforcement',
        body: 'Moderators spectate Solo lobbies. Solo teaming results in disqualification and permanent ban with no refund.',
      },
    ],
  },
  '/duo-tournaments': {
    breadcrumb: 'Duo Tournaments',
    fixedMode: 'Duo',
    fixedReward: 'All',
    lead: 'Bring your best partner into 24-team (48-slot) Free Fire India Duo tournaments on JK ESPORTS. Book 1 or 2 slots per account at ₹30 or ₹60 per player and compete every afternoon in IST.',
    hinglishNote:
      'Duo rooms 12:00 PM, 1:30 PM, 3:00 PM aur 4:30 PM IST par start hote hain. Ek player apni aur partner ki UID daal kar maximum 2 slots book kar sakta hai.',
    highlights: [
      {
        title: '2 Players Per Team · Max 2 Slots',
        body: 'Entry fee is charged per player (₹30 or ₹60). Book your own slot or reserve both slots for your duo roster.',
      },
      {
        title: 'Duo Top Prize & Per-Kill Options',
        body: 'Duo Top Prize offers 1st Place ₹800 / 2nd ₹200 (₹30 entry) or 1st ₹1,600 / 2nd ₹400 (₹60 entry). Per-Kill pays ₹20 or ₹40 per confirmed kill.',
      },
      {
        title: 'Synchronized Room Entry',
        body: 'Both teammates must hold Free Fire Level 30+ accounts matching their registered UIDs inside the custom room.',
      },
    ],
  },
  '/squad-tournaments': {
    breadcrumb: 'Squad Tournaments',
    fixedMode: 'Squad',
    fixedReward: 'All',
    lead: 'Lead your 4-player esports lineup in 12-team (48-slot) Free Fire India Squad custom room tournaments on JK ESPORTS. Compete against top Indian IGLs every evening in IST for up to ₹2,000 Top 1 Booyah prizes.',
    hinglishNote:
      'Squad rooms shaam 6:00 PM, 7:30 PM, 9:00 PM aur 10:30 PM IST me chalte hain. Full 4-player team ek saath max 4 slots book kar sakti hai.',
    highlights: [
      {
        title: '4 Players Per Team · Max 4 Slots',
        body: 'Entry fee applies per player. Captains can book up to 4 slots together and list teammate Free Fire UIDs.',
      },
      {
        title: 'Squad Booyah & Per-Kill Rewards',
        body: 'Squad Top Prize rewards 1st Place ₹1,100 (₹30/player) or ₹2,000 (₹60/player). Squad Per-Kill rewards ₹20 or ₹40 for every verified elimination.',
      },
      {
        title: 'Fair Moderator Oversight',
        body: 'All 4 roster members undergo manual Level 30+ and emulator-check verification inside the custom lobby.',
      },
    ],
  },
  '/per-kill-matches': {
    breadcrumb: 'Per Kill Matches',
    fixedMode: 'All',
    fixedReward: 'per_kill',
    lead: 'Love aggressive hot-drops and high elimination games? Free Fire India Per Kill matches on JK ESPORTS reward you for every single verified kill—even if another team takes Booyah later.',
    hinglishNote:
      'Per Kill format me aapka final reward = Confirmed Kills × Per-Kill Rate (₹20 ya ₹40). Jitne zyada kills, utni badi ₹ INR jeet.',
    highlights: [
      {
        title: 'Simple Formula: Kills × Per-Kill Rate',
        body: 'Score 10 verified kills in a ₹30 room (₹20/kill) to earn ₹200, or 10 kills in a ₹60 room (₹40/kill) to earn ₹400.',
      },
      {
        title: 'Available in Solo, Duo & Squad',
        body: 'Per-Kill custom rooms run across all three modes throughout the daily 12-match IST schedule.',
      },
      {
        title: 'Clean Separation From Rank Prizes',
        body: 'Per-Kill lobbies never mix Top 1/2/3 payouts with kill rewards—everything goes straight to kill rates so rewards stay predictable.',
      },
    ],
  },
};

export function TournamentHubPage({
  routePath,
  matches,
  joinedMatchIds,
  joinedMatches,
  onJoinClick,
  onNavigateUrl,
}: TournamentHubProps) {
  const seo = SEO_PAGES[routePath];
  const info = HUB_DETAILS[routePath];

  const joinedMap = useMemo(() => {
    const map = new Map<string, MatchParticipant>();
    joinedMatches.forEach((jm) => map.set(jm.matchId, jm));
    return map;
  }, [joinedMatches]);

  const activeMatches = matches.filter((m) => m.status === 'upcoming' || m.status === 'live');
  const burmundaMatches = activeMatches.filter((m) =>
    isBurmundaClassicMatch(m.mapName, m.tournamentGroup)
  );
  const otherMatches = activeMatches.filter(
    (m) =>
      !isBurmundaClassicMatch(m.mapName, m.tournamentGroup) &&
      (info.fixedMode === 'All' || m.matchType === info.fixedMode) &&
      (info.fixedReward === 'All' || m.rewardType === info.fixedReward)
  );

  const hasMatchingBurmunda = burmundaMatches.some(
    (m) =>
      (info.fixedMode === 'All' || m.matchType === info.fixedMode) &&
      (info.fixedReward === 'All' || m.rewardType === info.fixedReward)
  );

  return (
    <div className="space-y-8 pb-10">
      <BreadcrumbBar items={[{ label: info.breadcrumb }]} onNavigateUrl={onNavigateUrl} />

      {/* SEO Hero Header */}
      <section className="p-4 sm:p-8 rounded-2xl bg-gradient-to-br from-[#141418] via-[#121216] to-orange-950/20 border border-zinc-800 space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-orange-400">
          <span className="px-2.5 py-1 rounded-lg bg-orange-500/10 border border-orange-500/30">
            Free Fire India
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-300">
            IST Schedule · 100% ₹ INR Payouts
          </span>
        </div>

        <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-extrabold text-white leading-tight">
          {seo.h1}
        </h1>

        <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">{info.lead}</p>

        <p className="text-xs sm:text-sm text-orange-200/90 bg-orange-500/10 border border-orange-500/25 rounded-xl px-4 py-3 max-w-3xl">
          <strong className="text-orange-300">Hinglish Summary:</strong> {info.hinglishNote}
        </p>

        {/* Cross-links between Tournament Category Hubs */}
        <div className="flex flex-wrap items-center gap-2 pt-2">
          {[
            { href: '/free-fire-india-tournaments', label: 'All Tournaments' },
            { href: '/solo-tournaments', label: 'Solo' },
            { href: '/duo-tournaments', label: 'Duo' },
            { href: '/squad-tournaments', label: 'Squad' },
            { href: '/per-kill-matches', label: 'Per Kill' },
            { href: '/how-to-join', label: 'How to Join' },
          ].map((tab) => {
            const isActive = tab.href === routePath;
            return (
              <SpaAnchor
                key={tab.href}
                href={tab.href}
                onNavigateUrl={onNavigateUrl}
                className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center border transition-colors ${
                  isActive
                    ? 'bg-gradient-to-r from-red-600 to-orange-500 text-white border-transparent'
                    : 'bg-zinc-900/90 border-zinc-800 text-zinc-300 hover:border-zinc-700 hover:text-white'
                }`}
              >
                {tab.label}
              </SpaAnchor>
            );
          })}
        </div>
      </section>

      {/* Live Match Cards for This Hub */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Open {info.breadcrumb}
            </h2>
            <p className="text-sm text-zinc-400">
              Select an upcoming room below to book your slot using your wallet balance.
            </p>
          </div>
          <SpaAnchor
            href="/how-to-join"
            onNavigateUrl={onNavigateUrl}
            className="min-h-[44px] text-xs font-semibold text-orange-400 hover:text-orange-300 inline-flex items-center gap-1"
          >
            New player? Read How to Join <ArrowRight className="w-3.5 h-3.5" />
          </SpaAnchor>
        </div>

        {!hasMatchingBurmunda && otherMatches.length === 0 ? (
          <div className="p-6 sm:p-8 rounded-2xl bg-[#141418] border border-zinc-800 text-center space-y-3">
            <Calendar className="w-8 h-8 text-zinc-500 mx-auto" />
            <h3 className="font-display text-xl font-bold text-white">
              No active {info.breadcrumb.toLowerCase()} open right now
            </h3>
            <p className="text-sm text-zinc-400 max-w-md mx-auto">
              Check all open rooms or review today&apos;s 12-match IST timetable below.
            </p>
            <SpaAnchor
              href="/free-fire-india-tournaments"
              onNavigateUrl={onNavigateUrl}
              className="inline-flex min-h-[44px] px-5 rounded-xl bg-gradient-to-r from-red-600 to-orange-500 text-white text-xs font-semibold items-center"
            >
              View All Open Rooms
            </SpaAnchor>
          </div>
        ) : (
          <div className="space-y-8">
            {hasMatchingBurmunda && (
              <BurmundaClassicSection
                matches={burmundaMatches}
                joinedMap={joinedMap}
                modeFilter={info.fixedMode}
                rewardFilter={info.fixedReward}
                onJoinClick={onJoinClick}
                onViewRoomClick={() => onNavigateUrl('/my-matches')}
              />
            )}

            {otherMatches.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {otherMatches.map((m) => (
                  <MatchCard
                    key={m.id}
                    match={m}
                    isJoined={joinedMatchIds.has(m.id)}
                    joinedBooking={joinedMap.get(m.id)}
                    onJoinClick={onJoinClick}
                    onViewRoomClick={() => onNavigateUrl('/my-matches')}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Format Rules & Highlights */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {info.highlights.map((h) => (
          <div key={h.title} className="p-5 rounded-2xl bg-[#141418] border border-zinc-800 space-y-2">
            <h3 className="font-display text-lg font-bold text-white">{h.title}</h3>
            <p className="text-sm text-zinc-400 leading-relaxed">{h.body}</p>
          </div>
        ))}
      </section>

      <TimetableSection
        matches={matches}
        joinedMap={joinedMap}
        onJoinClick={onJoinClick}
        onViewRoomClick={() => onNavigateUrl('/my-matches')}
      />

      <DisclaimerFooterBox onNavigateUrl={onNavigateUrl} />
    </div>
  );
}

export function TournamentResultsPage({
  matches,
  winners,
  onNavigateUrl,
}: {
  matches: TournamentMatch[];
  winners: PublicWinner[];
  onNavigateUrl: (url: string) => void;
}) {
  const completedMatches = useMemo(
    () =>
      matches
        .filter((m) => m.status === 'completed')
        .sort((a, b) => b.scheduledAt.toMillis() - a.scheduledAt.toMillis()),
    [matches]
  );

  return (
    <div className="space-y-8 pb-10">
      <BreadcrumbBar items={[{ label: 'Tournament Results' }]} onNavigateUrl={onNavigateUrl} />

      <section className="p-4 sm:p-8 rounded-2xl bg-[#141418] border border-zinc-800 space-y-3">
        <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-400">
          <Trophy className="w-4 h-4" />
          <span>Admin-Verified Free Fire India Results</span>
        </div>
        <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white">
          {SEO_PAGES['/tournament-results'].h1}
        </h1>
        <p className="text-sm text-zinc-300 max-w-3xl leading-relaxed">
          Every match result listed below comes strictly from completed custom rooms verified by JK
          ESPORTS moderators. We never display simulated winners or fabricated payout banners.
        </p>
      </section>

      {/* Verified Winners Feed */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-2xl font-bold text-white">Verified Winner Payouts</h2>
          <SpaAnchor
            href="/leaderboard"
            onNavigateUrl={onNavigateUrl}
            className="min-h-[44px] text-xs font-semibold text-orange-400 hover:text-orange-300 inline-flex items-center gap-1"
          >
            View Leaderboard <ArrowRight className="w-3.5 h-3.5" />
          </SpaAnchor>
        </div>

        {winners.length === 0 ? (
          <div className="p-8 rounded-2xl bg-[#141418] border border-zinc-800 text-center space-y-2">
            <Award className="w-8 h-8 text-zinc-500 mx-auto" />
            <h3 className="font-display text-xl font-bold text-white">
              No completed match payouts published yet
            </h3>
            <p className="text-sm text-zinc-400 max-w-md mx-auto">
              Once today&apos;s custom rooms finish and moderators verify lobby screenshots, real
              winner payouts will appear here automatically.
            </p>
          </div>
        ) : (
          <div className="rounded-2xl bg-[#141418] border border-zinc-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-zinc-900/90 text-zinc-400 border-b border-zinc-800">
                  <tr>
                    <th className="py-3.5 px-4 font-semibold whitespace-nowrap">Match ID</th>
                    <th className="py-3.5 px-4 font-semibold whitespace-nowrap">Date (IST)</th>
                    <th className="py-3.5 px-4 font-semibold whitespace-nowrap">Mode</th>
                    <th className="py-3.5 px-4 font-semibold whitespace-nowrap">Winner</th>
                    <th className="py-3.5 px-4 font-semibold whitespace-nowrap">Kills</th>
                    <th className="py-3.5 px-4 font-semibold text-right whitespace-nowrap">Prize</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/80">
                  {winners.map((w) => (
                    <tr key={w.id} className="hover:bg-zinc-900/40 transition-colors">
                      <td className="py-3.5 px-4 font-mono-num text-xs text-zinc-400 whitespace-nowrap">
                        #{w.matchId.slice(0, 8).toUpperCase()}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-zinc-400 whitespace-nowrap">
                        {w.createdAt?.toDate ? formatIstDateTime(w.createdAt.toDate()) : '—'}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-zinc-200 whitespace-nowrap">
                        {w.matchType}
                      </td>
                      <td className="py-3.5 px-4 min-w-[160px]">
                        <p className="font-semibold text-white">
                          #{w.position} · {w.playerName}
                        </p>
                        <p className="text-[11px] text-zinc-500 truncate">{w.matchTitle}</p>
                      </td>
                      <td className="py-3.5 px-4 font-mono-num text-xs text-zinc-400 whitespace-nowrap">
                        Verified
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <InrAmount
                          amount={w.prizeAmount}
                          className="text-sm sm:text-base font-bold text-emerald-400 tabular-nums"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Completed Matches History */}
      <section className="space-y-4">
        <h2 className="font-display text-2xl font-bold text-white">Completed Rooms Archive</h2>
        {completedMatches.length === 0 ? (
          <div className="p-6 rounded-2xl bg-[#141418] border border-zinc-800 text-sm text-zinc-400">
            No completed rooms yet.{' '}
            <SpaAnchor
              href="/free-fire-india-tournaments"
              onNavigateUrl={onNavigateUrl}
              className="text-orange-400 hover:underline font-medium"
            >
              Browse upcoming Free Fire India tournaments
            </SpaAnchor>
            .
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {completedMatches.map((m) => (
              <div
                key={m.id}
                className="p-5 rounded-2xl bg-[#141418] border border-zinc-800 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-lg font-bold text-white min-w-0">
                    <SpaAnchor
                      href={getTournamentPath(m)}
                      onNavigateUrl={onNavigateUrl}
                      className="hover:text-orange-400 transition-colors break-words"
                    >
                      {m.title}
                    </SpaAnchor>
                  </h3>
                  <span className="px-2.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 text-xs font-semibold shrink-0">
                    {m.matchType}
                  </span>
                </div>
                <p className="text-xs text-zinc-400">
                  {formatIstDateTime(m.scheduledAt.toDate())} · {m.mapName}
                </p>
                {m.winnersSummary && (
                  <p className="text-xs text-emerald-300 bg-emerald-950/30 border border-emerald-800/40 rounded-lg px-3 py-2">
                    {m.winnersSummary}
                  </p>
                )}
                <div className="pt-1">
                  <SpaAnchor
                    href={getTournamentPath(m)}
                    onNavigateUrl={onNavigateUrl}
                    className="text-xs font-semibold text-orange-400 hover:text-orange-300 inline-flex items-center gap-1"
                  >
                    View Match Report <ArrowRight className="w-3.5 h-3.5" />
                  </SpaAnchor>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <DisclaimerFooterBox onNavigateUrl={onNavigateUrl} />
    </div>
  );
}

export function LeaderboardPage({
  winners,
  onNavigateUrl,
}: {
  winners: PublicWinner[];
  onNavigateUrl: (url: string) => void;
}) {
  const { profile, setAuthModalOpen } = useAuth();
  const [gateData, setGateData] = useState<LeaderboardGateResponse | null>(null);
  const [championship, setChampionship] = useState<{
    config: ChampionshipConfig;
    daysRemaining: number;
    msRemaining: number;
    topThree: ChampionshipStandingEntry[];
    standings: ChampionshipStandingEntry[];
  } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void Promise.allSettled([getLeaderboardData(), getChampionshipData()])
      .then(([lbRes, chRes]) => {
        if (!active) return;
        if (lbRes.status === 'fulfilled') {
          setGateData(lbRes.value);
        }
        if (chRes.status === 'fulfilled') {
          setChampionship(chRes.value);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [winners, profile?.uid, profile?.verifiedMatches, profile?.role]);

  const requiredMatches = gateData?.requiredMatches ?? 10;
  const completedMatches = gateData?.completedMatches ?? (profile?.verifiedMatches || 0);
  const remainingMatches = Math.max(0, requiredMatches - completedMatches);
  const progressPct = Math.min(100, Math.round((completedMatches / Math.max(1, requiredMatches)) * 100));
  const isLocked = gateData ? gateData.locked : true;
  const entries = gateData?.entries || [];

  return (
    <div className="space-y-8 pb-10">
      <BreadcrumbBar items={[{ label: 'Leaderboard' }]} onNavigateUrl={onNavigateUrl} />

      <section className="p-4 sm:p-8 rounded-2xl jk-card-surface space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-amber-400">
            <Award className="w-4 h-4" />
            <span>Verified Free Fire India Standings</span>
          </div>
          {profile && (
            <div className="flex items-center gap-2">
              <LevelBadge
                level={gateData?.playerLevel || profile.playerLevel}
                size="sm"
              />
              <span className="text-[11px] font-mono-num text-zinc-400">
                {completedMatches} Verified Matches
              </span>
            </div>
          )}
        </div>
        <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white">
          {SEO_PAGES['/leaderboard'].h1}
        </h1>
        <p className="text-sm text-zinc-300 max-w-3xl leading-relaxed">
          Live standings unlock once you complete 10 verified custom room matches. Standings
          track genuine verified eliminations, completed rooms, and settled ₹ INR prizes. Read{' '}
          <SpaAnchor
            href="/blog/how-free-fire-tournament-leaderboards-work"
            onNavigateUrl={onNavigateUrl}
            className="text-orange-400 hover:underline"
          >
            how Free Fire tournament leaderboards work
          </SpaAnchor>{' '}
          for calculation details.
        </p>
      </section>

      {/* Live Leaderboard Section (Gated until 10 Verified Matches) */}
      <section className="rounded-2xl jk-card-surface overflow-hidden">
        {loading ? (
          <div className="p-8 text-sm text-zinc-400">Loading verified player standings...</div>
        ) : isLocked ? (
          <div className="p-6 sm:p-10 text-center space-y-5 max-w-xl mx-auto">
            <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/35 text-amber-400 flex items-center justify-center mx-auto">
              <Lock className="w-7 h-7" />
            </div>
            <div className="space-y-2">
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
                Leaderboard Unlocks After 10 Matches
              </h2>
              <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                {profile
                  ? `Complete ${remainingMatches} more verified tournament match${remainingMatches === 1 ? '' : 'es'} to unlock full live leaderboard rankings.`
                  : 'Sign in with Google and complete 10 verified tournament matches to unlock the live global leaderboard.'}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-zinc-900/90 border border-zinc-800 space-y-2.5 text-left">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-400 font-medium">Unlock Progress</span>
                <span className="font-mono-num font-bold text-amber-400">
                  {completedMatches} / {requiredMatches} Matches
                </span>
              </div>
              <div className="h-2.5 rounded-full bg-zinc-950 border border-zinc-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-500 via-orange-500 to-violet-500 transition-[width] duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <p className="text-[11px] text-zinc-500">
                Verified matches update automatically after admin publishes match results.
              </p>
            </div>

            <div className="flex flex-wrap justify-center gap-3 pt-1">
              {!profile && (
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-zinc-950 text-xs font-bold inline-flex items-center justify-center gap-2"
                >
                  Sign In with Google
                </button>
              )}
              <SpaAnchor
                href="/free-fire-india-tournaments"
                onNavigateUrl={onNavigateUrl}
                className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-gradient-to-r from-red-600 to-orange-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2"
              >
                Join Active Tournament
                <ArrowRight className="w-4 h-4 shrink-0" />
              </SpaAnchor>
            </div>
          </div>
        ) : entries.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <Trophy className="w-9 h-9 text-zinc-500 mx-auto" />
            <h2 className="font-display text-xl font-bold text-white">
              Leaderboard Awaiting Verified Results
            </h2>
            <p className="text-sm text-zinc-400 max-w-md mx-auto">
              Standings strictly reflect real verified match completions and kills. Join a Solo, Duo,
              or Squad custom room to claim Rank #1.
            </p>
            <div className="pt-2 flex flex-wrap justify-center gap-3">
              <SpaAnchor
                href="/free-fire-india-tournaments"
                onNavigateUrl={onNavigateUrl}
                className="min-h-[44px] px-5 rounded-xl bg-gradient-to-r from-red-600 to-orange-500 text-white text-xs font-semibold inline-flex items-center"
              >
                Join Next Match
              </SpaAnchor>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-zinc-900/90 text-zinc-400 border-b border-zinc-800">
                <tr>
                  <th className="py-3.5 px-4">Rank</th>
                  <th className="py-3.5 px-4">Player &amp; Tier</th>
                  <th className="py-3.5 px-4">Verified Matches</th>
                  <th className="py-3.5 px-4">Verified Kills</th>
                  <th className="py-3.5 px-4">Podiums</th>
                  <th className="py-3.5 px-4 text-right">Total Won</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/80">
                {entries.map((row) => (
                  <tr
                    key={`${row.rank}-${row.uid || row.playerName}`}
                    className={`hover:bg-zinc-900/40 ${
                      profile?.uid && row.uid === profile.uid ? 'bg-amber-500/5' : ''
                    }`}
                  >
                    <td className="py-3.5 px-4 font-display font-bold text-amber-400 tabular-nums">
                      #{row.rank}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {row.photoURL ? (
                          <img
                            src={row.photoURL}
                            alt={row.playerName}
                            width={32}
                            height={32}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            className="w-8 h-8 rounded-lg object-cover border border-zinc-700 shrink-0"
                          />
                        ) : (
                          <div className="w-8 h-8 rounded-lg bg-zinc-800 border border-zinc-700 text-xs font-bold text-zinc-200 flex items-center justify-center shrink-0">
                            {(row.playerName || 'P').charAt(0).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0 flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-white truncate">{row.playerName}</span>
                          {row.playerLevel && <LevelBadge level={row.playerLevel} size="xs" />}
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono-num text-zinc-300 tabular-nums">
                      {row.matchesPlayed}
                    </td>
                    <td className="py-3.5 px-4 font-mono-num text-zinc-200 font-semibold tabular-nums">
                      {row.totalKills}
                    </td>
                    <td className="py-3.5 px-4 font-mono-num text-zinc-300 tabular-nums">
                      {row.winsCount || 0}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <InrAmount
                        amount={row.totalWinnings}
                        className="font-bold text-emerald-400 tabular-nums"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* THREE-MONTH GAMING CHAMPIONSHIP – GAMING PHONE PRIZE */}
      {championship && (
        <section id="championship" className="space-y-6">
          <div className="rounded-2xl jk-card-gold overflow-hidden p-5 sm:p-7">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              <div className="lg:col-span-5">
                <div className="relative rounded-2xl overflow-hidden border border-amber-500/35 bg-[#09090B] aspect-[4/3]">
                  <img
                    src={championshipPhoneImg}
                    alt={`${championship.config.prizeName} Grand Prize`}
                    width={1376}
                    height={768}
                    decoding="async"
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                  <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="px-2.5 py-1 rounded-lg bg-amber-500 text-zinc-950 text-[11px] font-bold inline-flex items-center gap-1">
                      <Smartphone className="w-3.5 h-3.5" />
                      #1 Grand Prize
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-zinc-900/90 border border-zinc-700 text-xs font-bold text-amber-300 font-mono-num">
                      Worth ₹{championship.config.prizeValueInr.toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7 space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-1 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[11px] font-bold uppercase tracking-wider">
                    90-Day Mega Season
                  </span>
                  <span
                    className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 ${
                      championship.config.isFrozen
                        ? 'bg-violet-500/15 border-violet-500/40 text-violet-300'
                        : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    }`}
                  >
                    <Clock className="w-3 h-3" />
                    {championship.config.isFrozen
                      ? 'Standings Frozen for Verification'
                      : `${championship.daysRemaining} Days Remaining`}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
                    {championship.config.title}
                  </h2>
                  <p className="text-base font-bold text-amber-300">
                    Prize: {championship.config.prizeName}
                  </p>
                  <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                    {championship.config.prizeSpecs}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-zinc-900/90 border border-zinc-800">
                    <p className="text-zinc-500">Season Window</p>
                    <p className="font-mono-num text-zinc-200 font-semibold mt-0.5">
                      {new Date(championship.config.startAtMs).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                      })}{' '}
                      –{' '}
                      {new Date(championship.config.endAtMs).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-zinc-900/90 border border-zinc-800">
                    <p className="text-zinc-500">Ranking Primary</p>
                    <p className="text-white font-semibold mt-0.5">Highest Verified Kills</p>
                  </div>
                  <div className="p-3 rounded-xl bg-zinc-900/90 border border-zinc-800">
                    <p className="text-zinc-500">Tie-Breaker</p>
                    <p className="text-white font-semibold mt-0.5">Verified Matches Played</p>
                  </div>
                </div>

                {championship.config.winnerVerified && championship.config.winnerName && (
                  <div className="p-3.5 rounded-xl bg-emerald-950/50 border border-emerald-600/50 flex items-center gap-3">
                    <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                    <div className="text-xs">
                      <p className="font-bold text-emerald-300">
                        Verified Championship Winner: {championship.config.winnerName}
                      </p>
                      <p className="text-zinc-300">
                        {championship.config.prizeName} confirmed by Admin after fair-play audit.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Top 3 Championship Spotlight */}
          {championship.topThree.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {championship.topThree.map((entry) => (
                <div
                  key={entry.uid}
                  className={`p-5 rounded-2xl border space-y-3 ${
                    entry.rank === 1
                      ? 'jk-card-gold'
                      : 'bg-[#141418] border-zinc-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`font-display text-lg font-extrabold ${
                        entry.rank === 1
                          ? 'text-amber-400'
                          : entry.rank === 2
                          ? 'text-zinc-200'
                          : 'text-orange-400'
                      }`}
                    >
                      #{entry.rank} {entry.rank === 1 ? '· Phone Leader' : ''}
                    </span>
                    <LevelBadge level={entry.playerLevel} size="xs" />
                  </div>
                  <div className="flex items-center gap-3">
                    {entry.photoURL ? (
                      <img
                        src={entry.photoURL}
                        alt={entry.displayName}
                        width={40}
                        height={40}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-xl object-cover border border-zinc-700 shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-xl bg-zinc-800 border border-zinc-700 font-bold text-zinc-200 flex items-center justify-center shrink-0">
                        {entry.displayName.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-white truncate">{entry.displayName}</p>
                      <p className="text-[11px] font-mono-num text-zinc-400">
                        {entry.verifiedKills} Kills · {entry.verifiedMatches} Matches
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Full Championship Standings */}
          <div className="rounded-2xl jk-card-surface overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-xl font-bold text-white">
                  3-Month Championship Live Standings
                </h3>
                <p className="text-xs text-zinc-400">
                  Sorted by verified kills first, then verified completed matches. Abnormal spikes flagged for audit.
                </p>
              </div>
              <span className="text-xs font-mono-num text-amber-400">
                {championship.standings.length} Ranked Players
              </span>
            </div>

            {championship.standings.length === 0 ? (
              <div className="p-8 text-center text-sm text-zinc-400">
                No verified seasonal matches recorded yet. Join a tournament to claim #1 for the{' '}
                {championship.config.prizeName}.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-zinc-900/90 text-zinc-400 border-b border-zinc-800">
                    <tr>
                      <th className="py-3 px-4">Pos</th>
                      <th className="py-3 px-4">Player</th>
                      <th className="py-3 px-4">Verified Kills</th>
                      <th className="py-3 px-4">Matches</th>
                      <th className="py-3 px-4 text-right">Audit Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/80">
                    {championship.standings.map((row) => (
                      <tr
                        key={row.uid}
                        className={`hover:bg-zinc-900/40 ${
                          row.rank === 1 ? 'bg-amber-500/5' : ''
                        }`}
                      >
                        <td className="py-3 px-4 font-display font-bold text-amber-400 tabular-nums">
                          #{row.rank}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-semibold text-white truncate">
                              {row.displayName}
                            </span>
                            <LevelBadge level={row.playerLevel} size="xs" />
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono-num font-bold text-white tabular-nums">
                          {row.verifiedKills}
                        </td>
                        <td className="py-3 px-4 font-mono-num text-zinc-300 tabular-nums">
                          {row.verifiedMatches}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {row.anomalyFlag ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-[11px] font-semibold text-amber-300">
                              <AlertTriangle className="w-3 h-3" />
                              Review
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400 font-medium">
                              <CheckCircle2 className="w-3 h-3" />
                              Verified
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}

      <DisclaimerFooterBox onNavigateUrl={onNavigateUrl} />
    </div>
  );
}

export function HowToJoinPage({
  onNavigateUrl,
  onOpenAuth,
}: {
  onNavigateUrl: (url: string) => void;
  onOpenAuth: () => void;
}) {
  const { profile } = useAuth();

  const steps = [
    {
      num: '01',
      title: 'Create Account & Save Free Fire UID (Level 30+)',
      en: 'Continue with Google to sign in. Open your Profile and enter your exact numeric Free Fire UID along with an active 10-digit WhatsApp mobile number.',
      hi: 'Apna Free Fire UID aur active mobile number Profile me save karein. Room join karne ke liye Free Fire ID kam se kam Level 30+ honi chahiye.',
      icon: Users,
    },
    {
      num: '02',
      title: 'Check Your ₹ INR Wallet & Referral Bonus',
      en: 'Open Wallet to view your existing ₹ INR balance, invite friends with your referral code for ₹50 rewards, or request a UPI payout once your balance reaches ₹101+.',
      hi: 'Wallet me apna ₹ INR balance check karein, doston ko refer karke ₹50 bonus paayein, aur ₹101+ hone par UPI withdrawal request karein.',
      icon: Wallet,
    },
    {
      num: '03',
      title: 'Choose Solo, Duo, Squad or Per-Kill Match',
      en: 'Browse open rooms on our schedule (6:00 AM – 11:00 PM IST). Check entry fee, available slots, and reward format (Per Kill vs Top 1/2/3), then tap Join Match.',
      hi: 'Apni pasand ka mode select karein — ₹30 ya ₹60 entry fee wale Per Kill ya Top Prize match me slot confirm karein.',
      icon: Crosshair,
    },
    {
      num: '04',
      title: 'Unlock Room ID & Password 10 Minutes Early',
      en: 'Open My Matches 10 minutes before match time in IST to view and copy your Custom Room ID & Password. Join your slot before drop and play fair.',
      hi: 'Match start hone se theek 10 minute pehle My Matches tab me Room ID aur Password show ho jayega. Lobby me samay par enter karein.',
      icon: Lock,
    },
  ];

  return (
    <div className="space-y-8 pb-10">
      <BreadcrumbBar items={[{ label: 'How to Join' }]} onNavigateUrl={onNavigateUrl} />

      <section className="p-4 sm:p-8 rounded-2xl bg-gradient-to-br from-[#141418] to-orange-950/20 border border-zinc-800 space-y-4">
        <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white">
          {SEO_PAGES['/how-to-join'].h1}
        </h1>
        <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
          Complete beginner guide (English + Hinglish) for Free Fire tournament registration in India
          on JK ESPORTS. Follow these 4 clear steps to join your first custom room safely.
        </p>
        <div className="flex flex-wrap gap-3 pt-1">
          {!profile ? (
            <button
              type="button"
              onClick={onOpenAuth}
              className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-gradient-to-r from-red-600 to-orange-500 text-white text-xs font-semibold"
            >
              Sign In / Create Player Account
            </button>
          ) : (
            <SpaAnchor
              href="/wallet"
              onNavigateUrl={onNavigateUrl}
              className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-gradient-to-r from-red-600 to-orange-500 text-white text-xs font-semibold inline-flex items-center justify-center"
            >
              Open Wallet
            </SpaAnchor>
          )}
          <SpaAnchor
            href="/free-fire-india-tournaments"
            onNavigateUrl={onNavigateUrl}
            className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-zinc-900 border border-zinc-700 text-zinc-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
          >
            Browse Open Tournaments <ArrowRight className="w-3.5 h-3.5 shrink-0" />
          </SpaAnchor>
        </div>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {steps.map((s) => {
          const Icon = s.icon;
          return (
            <div key={s.num} className="p-6 rounded-2xl bg-[#141418] border border-zinc-800 space-y-3">
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-orange-500/15 text-orange-400 flex items-center justify-center">
                  <Icon className="w-5 h-5" />
                </div>
                <span className="font-mono-num text-xs font-bold text-orange-400">STEP {s.num}</span>
              </div>
              <h2 className="font-display text-xl font-bold text-white">{s.title}</h2>
              <div className="rounded-xl bg-zinc-950/90 border border-dashed border-zinc-800 px-3.5 py-3 flex items-center justify-between gap-2 text-[11px] text-zinc-400">
                <span>Preview Screenshot Frame · Step {s.num}</span>
                <span className="font-mono-num text-zinc-500">Mobile 16:9</span>
              </div>
              <p className="text-sm text-zinc-300 leading-relaxed">{s.en}</p>
              <p className="text-xs text-zinc-400 bg-zinc-900/80 border border-zinc-800 rounded-xl px-3.5 py-2.5 leading-relaxed">
                <strong className="text-orange-300">Hindi/Hinglish:</strong> {s.hi}
              </p>
            </div>
          );
        })}
      </section>

      {/* Referral & Eligibility Reminders */}
      <section className="p-6 rounded-2xl bg-[#141418] border border-zinc-800 space-y-3">
        <h2 className="font-display text-2xl font-bold text-white">
          Eligibility, Fair Play &amp; Refer ₹{REFERRAL_REWARD_INR} Checklist
        </h2>
        <ul className="space-y-2 text-sm text-zinc-300 list-disc pl-5">
          <li>
            <strong>Level 30+ &amp; Mobile Only (No Emulators):</strong> Moderator room start hone se
            pehle player level aur device check karta hai. Emulators, scripts, panels ya Level 30 se
            kam ID bina refund ke kick kar di jayegi.
          </li>
          <li>
            <strong>State Eligibility:</strong> Open to eligible players across Jammu &amp; Kashmir
            and permitted Indian states. Check local state laws regarding skill-based contests before joining.
          </li>
          <li>
            <strong>Exact UID Required:</strong> Lobby me aapki Free Fire India UID saved profile UID se
            match honi chahiye.
          </li>
          <li>
            <strong>Refer &amp; Earn:</strong> Apna referral code share karein. Jab dost ₹
            {REFERRAL_MIN_DEPOSIT}+ deposit kare aur {REFERRAL_MIN_MATCHES} paid matches join kare, ₹
            {REFERRAL_REWARD_INR} auto-credit ho jata hai.
          </li>
        </ul>
      </section>

      <DisclaimerFooterBox onNavigateUrl={onNavigateUrl} />
    </div>
  );
}

export function BlogPage({
  slug,
  onNavigateUrl,
}: {
  slug?: string;
  onNavigateUrl: (url: string) => void;
}) {
  if (slug) {
    const article = getFullBlogArticle(slug);
    if (!article) {
      return <NotFoundPage onNavigateUrl={onNavigateUrl} />;
    }

    return (
      <article className="space-y-8 pb-10 max-w-4xl">
        <BreadcrumbBar
          items={[{ href: '/blog', label: 'Blog' }, { label: article.title }]}
          onNavigateUrl={onNavigateUrl}
        />

        <header className="p-4 sm:p-8 rounded-2xl bg-[#141418] border border-zinc-800 space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="px-2.5 py-1 rounded-lg bg-orange-500/15 text-orange-300 font-semibold">
              {article.category}
            </span>
            <span className="text-zinc-400">{article.readTime}</span>
            <span className="text-zinc-600">·</span>
            <span className="text-zinc-400">Updated {article.updatedIso}</span>
          </div>

          <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white leading-tight">
            {article.title}
          </h1>

          <p className="text-sm sm:text-base text-zinc-300 leading-relaxed">{article.intro}</p>

          <div className="p-4 rounded-xl bg-orange-500/10 border border-orange-500/25 text-xs sm:text-sm text-orange-100">
            <strong className="text-orange-300">Quick Hinglish Takeaway:</strong>{' '}
            {article.hinglishSummary}
          </div>
        </header>

        <div className="space-y-6">
          {article.sections.map((sec) => (
            <section
              key={sec.heading}
              className="p-4 sm:p-6 rounded-2xl bg-[#141418] border border-zinc-800 space-y-3"
            >
              <h2 className="font-display text-2xl font-bold text-white">{sec.heading}</h2>
              {sec.paragraphs.map((p, idx) => (
                <p key={idx} className="text-sm sm:text-base text-zinc-300 leading-relaxed">
                  {p}
                </p>
              ))}
              {sec.bullets && (
                <ul className="space-y-2 pt-1 text-sm text-zinc-300 list-disc pl-5">
                  {sec.bullets.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>

        <section className="p-4 sm:p-5 rounded-2xl bg-zinc-900/70 border border-zinc-800 space-y-3">
          <h3 className="font-display text-lg font-bold text-white">Continue Reading &amp; Competing</h3>
          <div className="flex flex-wrap gap-2.5">
            {article.relatedLinks.map((link) => (
              <SpaAnchor
                key={link.href}
                href={link.href}
                onNavigateUrl={onNavigateUrl}
                className="min-h-[44px] px-4 rounded-xl bg-[#141418] border border-zinc-700 text-xs font-semibold text-zinc-200 hover:border-orange-500/60 hover:text-orange-300 inline-flex items-center gap-1.5"
              >
                {link.label} <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </SpaAnchor>
            ))}
            <SpaAnchor
              href="/blog"
              onNavigateUrl={onNavigateUrl}
              className="min-h-[44px] px-4 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-semibold text-zinc-400 hover:text-white inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> All Guides
            </SpaAnchor>
          </div>
        </section>

        <DisclaimerFooterBox onNavigateUrl={onNavigateUrl} />
      </article>
    );
  }

  return (
    <div className="space-y-8 pb-10">
      <BreadcrumbBar items={[{ label: 'Blog & Guides' }]} onNavigateUrl={onNavigateUrl} />

      <section className="p-4 sm:p-8 rounded-2xl bg-[#141418] border border-zinc-800 space-y-3">
        <div className="inline-flex items-center gap-2 text-xs font-semibold text-orange-400">
          <BookOpen className="w-4 h-4" />
          <span>Original Free Fire India Strategy &amp; Rules Library</span>
        </div>
        <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white">
          {SEO_PAGES['/blog'].h1}
        </h1>
        <p className="text-sm text-zinc-300 max-w-3xl leading-relaxed">
          Practical guides written for Indian custom room competitors—covering tournament
          registration, Solo vs Duo vs Squad tactics, room timings in IST, fair play rules, skill
          drills, and verified leaderboard mechanics.
        </p>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {BLOG_ARTICLES.map((post) => (
          <article
            key={post.slug}
            className="p-6 rounded-2xl bg-[#141418] border border-zinc-800 flex flex-col justify-between gap-4 hover:border-orange-500/40 transition-colors"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="px-2.5 py-0.5 rounded-md bg-orange-500/15 text-orange-300 font-semibold">
                  {post.category}
                </span>
                <span className="text-zinc-500">{post.readTime}</span>
              </div>
              <h2 className="font-display text-xl font-bold text-white leading-snug">
                <SpaAnchor
                  href={post.path}
                  onNavigateUrl={onNavigateUrl}
                  className="hover:text-orange-400 transition-colors"
                >
                  {post.title}
                </SpaAnchor>
              </h2>
              <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">{post.description}</p>
            </div>
            <SpaAnchor
              href={post.path}
              onNavigateUrl={onNavigateUrl}
              className="text-xs font-semibold text-orange-400 hover:text-orange-300 inline-flex items-center gap-1 pt-2"
            >
              Read Full Guide <ArrowRight className="w-3.5 h-3.5" />
            </SpaAnchor>
          </article>
        ))}
      </div>

      <DisclaimerFooterBox onNavigateUrl={onNavigateUrl} />
    </div>
  );
}

export function TrustPolicyPage({
  routeKey,
  onNavigateUrl,
}: {
  routeKey: Extract<
    AppRouteKey,
    'about-us' | 'contact-us' | 'privacy-policy' | 'terms-and-conditions' | 'refund-policy'
  >;
  onNavigateUrl: (url: string) => void;
}) {
  const { settings } = useAuth();

  if (routeKey === 'about-us') {
    return (
      <div className="space-y-8 pb-10 max-w-4xl">
        <BreadcrumbBar items={[{ label: 'About Us' }]} onNavigateUrl={onNavigateUrl} />

        <section className="p-4 sm:p-8 rounded-2xl bg-[#141418] border border-zinc-800 space-y-4">
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white">
            {SEO_PAGES['/about-us'].h1}
          </h1>
          <p className="text-sm sm:text-base text-zinc-300 leading-relaxed">
            JK ESPORTS is an independent Indian online gaming competition platform built for Free
            Fire India custom room players across India, with strong community roots in Jammu &amp;
            Kashmir. We run a predictable 12-match daily schedule between 6:00 AM IST and 11:00 PM
            IST across Solo, Duo, and Squad categories.
          </p>
          <p className="text-sm text-zinc-400 leading-relaxed">
            Whether you compete from Srinagar, Jammu, Baramulla, Anantnag, or anywhere in India,
            every JK ESPORTS room enforces verified Level 30+ UIDs, locked 10-minute Room ID
            reveals, and auditable ₹ INR prize accounting.
          </p>
          <p className="text-xs sm:text-sm text-orange-200/90 bg-orange-500/10 border border-orange-500/25 rounded-xl px-4 py-3">
            {OFFICIAL_NON_AFFILIATION_NOTICE}
          </p>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-5 rounded-2xl bg-[#141418] border border-zinc-800 space-y-2">
            <ShieldCheck className="w-5 h-5 text-orange-400" />
            <h2 className="font-display text-lg font-bold text-white">Fair Play Verification</h2>
            <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
              Every participant must hold Free Fire Level 30+. Rooms are moderated live to remove
              unregistered UIDs, cheaters, or emulator bypasses.
            </p>
          </div>
          <div className="p-5 rounded-2xl bg-[#141418] border border-zinc-800 space-y-2">
            <Wallet className="w-5 h-5 text-emerald-400" />
            <h2 className="font-display text-lg font-bold text-white">Transparent ₹ INR Ledger</h2>
            <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
              Every rupee is tracked transparently in Indian Rupees (₹ INR). Deposits, room entry fees, cancellations, referral
              credits, and winnings are logged cleanly in your wallet history.
            </p>
          </div>
          <div className="p-5 rounded-2xl bg-[#141418] border border-zinc-800 space-y-2">
            <Trophy className="w-5 h-5 text-amber-400" />
            <h2 className="font-display text-lg font-bold text-white">Real Results Only</h2>
            <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
              Our Results &amp; Leaderboard pages show strictly verified outcomes from finished custom
              rooms—zero synthetic data or fake testimonials.
            </p>
          </div>
        </section>

        <section className="p-6 rounded-2xl bg-[#141418] border border-zinc-800 space-y-3">
          <h2 className="font-display text-2xl font-bold text-white">Organizer Transparency &amp; Operations</h2>
          <ul className="space-y-2 text-sm text-zinc-300 list-disc pl-5">
            <li>
              <strong>Platform Name &amp; Official Domain:</strong> JK ESPORTS (https://jkesports.live)
            </li>
            <li>
              <strong>Operating Hours:</strong> Daily tournaments from 6:00 AM to 11:00 PM IST; Player
              Support Desk active 9:00 AM to 11:00 PM IST via WhatsApp ({WHATSAPP_SUPPORT_NUMBER}).
            </li>
            <li>
              <strong>Community Partnerships:</strong> Open to legitimate Indian gaming creators,
              Jammu &amp; Kashmir collegiate squads, and custom room collaborators via{' '}
              <SpaAnchor
                href="/contact-us"
                onNavigateUrl={onNavigateUrl}
                className="text-orange-400 hover:underline font-medium"
              >
                Contact Us
              </SpaAnchor>
              .
            </li>
          </ul>
        </section>

        <DisclaimerFooterBox onNavigateUrl={onNavigateUrl} />
      </div>
    );
  }

  if (routeKey === 'contact-us') {
    return (
      <div className="space-y-8 pb-10 max-w-4xl">
        <BreadcrumbBar items={[{ label: 'Contact Us' }]} onNavigateUrl={onNavigateUrl} />

        <section className="p-4 sm:p-8 rounded-2xl bg-[#141418] border border-zinc-800 space-y-3">
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white">
            {SEO_PAGES['/contact-us'].h1}
          </h1>
          <p className="text-sm sm:text-base text-zinc-300 leading-relaxed">
            Need help with a wallet withdrawal, custom room ID timing,
            creator tournament collaboration, or reporting a suspicious player? Reach our Indian
            support team directly using the official channels below (9:00 AM – 11:00 PM IST).
          </p>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <a
            href={settings.whatsappUrl || WHATSAPP_SUPPORT_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="p-5 rounded-2xl bg-[#141418] border border-emerald-700/40 hover:border-emerald-500 transition-colors space-y-2"
          >
            <div className="flex items-center justify-between text-emerald-400">
              <MessageCircle className="w-5 h-5" />
              <ExternalLink className="w-4 h-4" />
            </div>
            <h2 className="font-display text-lg font-bold text-white">WhatsApp Support</h2>
            <p className="text-xs font-mono-num text-emerald-300">{WHATSAPP_SUPPORT_NUMBER}</p>
            <p className="text-xs text-zinc-400">
              Fastest response for UPI payout updates and live match issues.
            </p>
          </a>

          <a
            href={settings.telegramUrl || 'https://t.me/jkesportsindia'}
            target="_blank"
            rel="noopener noreferrer"
            className="p-5 rounded-2xl bg-[#141418] border border-sky-800/40 hover:border-sky-500 transition-colors space-y-2"
          >
            <div className="flex items-center justify-between text-sky-400">
              <Send className="w-5 h-5" />
              <ExternalLink className="w-4 h-4" />
            </div>
            <h2 className="font-display text-lg font-bold text-white">Telegram Updates</h2>
            <p className="text-xs text-sky-300">@jkesportsindia</p>
            <p className="text-xs text-zinc-400">Room announcements, timings &amp; result notices.</p>
          </a>

          <div className="p-5 rounded-2xl bg-[#141418] border border-zinc-800 space-y-2">
            <Mail className="w-5 h-5 text-orange-400" />
            <h2 className="font-display text-lg font-bold text-white">Email Desk</h2>
            <p className="text-xs text-orange-300 break-all">{settings.supportEmail || 'support@jkesports.in'}</p>
            <p className="text-xs text-zinc-400">Account disputes, creator partnerships &amp; privacy requests.</p>
          </div>
        </section>

        <DisclaimerFooterBox onNavigateUrl={onNavigateUrl} />
      </div>
    );
  }

  if (routeKey === 'privacy-policy') {
    return (
      <div className="space-y-6 pb-10 max-w-4xl">
        <BreadcrumbBar items={[{ label: 'Privacy Policy' }]} onNavigateUrl={onNavigateUrl} />
        <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white">
          {SEO_PAGES['/privacy-policy'].h1}
        </h1>
        <div className="p-4 sm:p-6 rounded-2xl bg-[#141418] border border-zinc-800 space-y-5 text-sm text-zinc-300 leading-relaxed">
          <section className="space-y-2">
            <h2 className="font-display text-xl font-bold text-white">1. Information We Collect</h2>
            <p>
              To operate Free Fire India custom room tournaments fairly, JK ESPORTS collects only
              essential account details: Display Name, Sign-in contact (Email or Mobile Number),
              Free Fire UID, optional payout UPI ID, and tournament wallet transaction references.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="font-display text-xl font-bold text-white">2. How Player Data Is Used</h2>
            <p>
              Your Free Fire UID is used solely to verify custom room slot ownership and match kills.
              Your mobile number and email help recover accounts and verify payout
              ownership. Public leaderboards and results show only your player display name and
              match score—never phone numbers, emails, or UPI IDs.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="font-display text-xl font-bold text-white">3. Local Storage &amp; Data Requests</h2>
            <p>
              Session preferences and wallet records may be cached locally in your browser for speed.
              Contact{' '}
              <SpaAnchor
                href="/contact-us"
                onNavigateUrl={onNavigateUrl}
                className="text-orange-400 hover:underline"
              >
                JK ESPORTS Support
              </SpaAnchor>{' '}
              anytime to request profile updates or account deletion.
            </p>
          </section>
        </div>
        <DisclaimerFooterBox onNavigateUrl={onNavigateUrl} />
      </div>
    );
  }

  if (routeKey === 'terms-and-conditions') {
    return (
      <div className="space-y-6 pb-10 max-w-4xl">
        <BreadcrumbBar items={[{ label: 'Terms & Conditions' }]} onNavigateUrl={onNavigateUrl} />
        <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white">
          {SEO_PAGES['/terms-and-conditions'].h1}
        </h1>

        <div className="p-5 rounded-2xl bg-red-950/35 border border-red-800/60 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
          <p className="text-sm text-red-100 leading-relaxed">
            Free Fire account Level 30+ is strictly mandatory. Cheating, scripts, headshot panels,
            emulator bypass, or Solo teaming results in an immediate permanent ban with zero refund.
          </p>
        </div>

        <div className="p-4 sm:p-6 rounded-2xl bg-[#141418] border border-zinc-800 space-y-5 text-sm text-zinc-300 leading-relaxed">
          <section className="space-y-2">
            <h2 className="font-display text-xl font-bold text-white">1. Independent Platform Notice</h2>
            <p>{OFFICIAL_NON_AFFILIATION_NOTICE}</p>
          </section>
          <section className="space-y-2">
            <h2 className="font-display text-xl font-bold text-white">2. Rulebook &amp; Lobby Discipline</h2>
            <div className="whitespace-pre-line">{settings.rulesText}</div>
          </section>
          <section className="space-y-2">
            <h2 className="font-display text-xl font-bold text-white">3. ₹ INR Wallet &amp; Payout Rules</h2>
            <p>
              All match entry fees, prize payouts, and withdrawals are processed strictly in Indian Rupees (₹ INR). UPI QR deposits to mir-mohsin@ptyes remain Pending until UTR and actual bank payment verification; minimum withdrawal is ₹101 directly
              to your saved UPI ID.
            </p>
          </section>
        </div>
        <DisclaimerFooterBox onNavigateUrl={onNavigateUrl} />
      </div>
    );
  }

  // refund-policy
  return (
    <div className="space-y-6 pb-10 max-w-4xl">
      <BreadcrumbBar items={[{ label: 'Refund Policy' }]} onNavigateUrl={onNavigateUrl} />
      <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white">
        {SEO_PAGES['/refund-policy'].h1}
      </h1>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="p-6 rounded-2xl bg-[#141418] border border-emerald-800/50 space-y-3">
          <div className="flex items-center gap-2 text-emerald-400 font-semibold">
            <CheckCircle2 className="w-5 h-5" />
            <span>When Refunds ARE Issued (Automatic)</span>
          </div>
          <ul className="space-y-2 text-sm text-zinc-300 list-disc pl-5">
            <li>
              <strong>Organizer Match Cancellation:</strong> If any scheduled custom room is
              cancelled by JK ESPORTS admin, 100% of your paid ₹ entry fee is refunded back to your
              wallet immediately.
            </li>
            <li>
              <strong>Duplicate / Failed Booking Prevention:</strong> Wallet deductions occur
              atomically per confirmed booking.
            </li>
          </ul>
        </div>

        <div className="p-6 rounded-2xl bg-[#141418] border border-red-800/50 space-y-3">
          <div className="flex items-center gap-2 text-red-400 font-semibold">
            <ShieldAlert className="w-5 h-5" />
            <span>Strict No-Refund Violations</span>
          </div>
          <ul className="space-y-2 text-sm text-zinc-300 list-disc pl-5">
            <li>Joining a room with a Free Fire account below Level 30.</li>
            <li>Entering with an unregistered or mismatched Free Fire UID.</li>
            <li>Missing match start time after Room ID &amp; Password unlock (10 mins prior).</li>
            <li>Leaking Room ID/Password, cheating, third-party panels, or Solo teaming.</li>
          </ul>
        </div>
      </div>

      <div className="p-5 rounded-2xl bg-[#141418] border border-zinc-800 flex items-start gap-3 text-sm text-zinc-300">
        <RefreshCw className="w-5 h-5 text-orange-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          If a room refund, prize payout, or wallet ledger adjustment requires review, submit support details via{' '}
          <SpaAnchor
            href="/contact-us"
            onNavigateUrl={onNavigateUrl}
            className="text-orange-400 hover:underline font-medium"
          >
            Contact Support
          </SpaAnchor>{' '}
          with your registered account email and transaction reference so moderators can assist.
        </p>
      </div>

      <DisclaimerFooterBox onNavigateUrl={onNavigateUrl} />
    </div>
  );
}

export function NotFoundPage({
  onNavigateUrl,
}: {
  onNavigateUrl: (url: string) => void;
}) {
  return (
    <div className="py-16 max-w-xl mx-auto text-center space-y-5">
      <div className="w-14 h-14 rounded-2xl bg-orange-500/15 border border-orange-500/30 text-orange-400 flex items-center justify-center mx-auto">
        <HelpCircle className="w-7 h-7" />
      </div>
      <h1 className="font-display text-4xl font-extrabold text-white">404 — Page Not Found</h1>
      <p className="text-sm text-zinc-400 leading-relaxed">
        The tournament page or guide URL you requested does not exist on JK ESPORTS. Use the links
        below to return to active Free Fire India matches.
      </p>
      <div className="flex flex-wrap justify-center gap-3 pt-2">
        <SpaAnchor
          href="/"
          onNavigateUrl={onNavigateUrl}
          className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-gradient-to-r from-red-600 to-orange-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2"
        >
          Back to Home
        </SpaAnchor>
        <SpaAnchor
          href="/free-fire-india-tournaments"
          onNavigateUrl={onNavigateUrl}
          className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-zinc-900 border border-zinc-700 text-zinc-200 text-xs font-semibold inline-flex items-center justify-center gap-2"
        >
          <FileText className="w-4 h-4 shrink-0" /> Browse Tournaments
        </SpaAnchor>
        <SpaAnchor
          href="/blog"
          onNavigateUrl={onNavigateUrl}
          className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-zinc-900 border border-zinc-700 text-zinc-200 text-xs font-semibold inline-flex items-center justify-center gap-2"
        >
          <BookOpen className="w-4 h-4 shrink-0" /> Guides &amp; Blog
        </SpaAnchor>
      </div>
    </div>
  );
}
