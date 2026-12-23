import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  ChevronDown,
  Clock,
  Crosshair,
  Flame,
  Gift,
  HelpCircle,
  MessageCircle,
  ShieldCheck,
  Smartphone,
  Trophy,
  Users,
  Wallet,
} from 'lucide-react';
import championshipPhoneImg from '../assets/images/championship_gaming_phone_1797079083168.webp';
import {
  ASSETS,
  formatIstDateTime,
  OFFICIAL_NON_AFFILIATION_NOTICE,
  REFERRAL_MIN_DEPOSIT,
  REFERRAL_MIN_MATCHES,
  REFERRAL_REWARD_INR,
  WHATSAPP_SUPPORT_URL,
} from '../lib/constants';
import { BLOG_ARTICLES_META, SEO_PAGES } from '../lib/seoConfig';
import { getChampionshipData } from '../services/localDatabase';
import type {
  ChampionshipConfig,
  ChampionshipStandingEntry,
  MatchParticipant,
  PublicWinner,
  TournamentMatch,
} from '../types';
import { BurmundaClassicSection } from '../components/BurmundaClassicSection';
import { LevelProgressCard } from '../components/LevelBadge';
import { LiveSequenceBanner } from '../components/LiveSequenceBanner';
import { MatchCard } from '../components/MatchCard';
import { InrAmount } from '../components/InrAmount';
import { TimetableSection } from '../components/TimetableSection';
import { useAuth } from '../context/AuthContext';

interface HomePageProps {
  matches: TournamentMatch[];
  joinedMatchIds: Set<string>;
  joinedMatches?: MatchParticipant[];
  winners: PublicWinner[];
  loading: boolean;
  onJoinClick: (match: TournamentMatch) => void;
  onNavigate: (tabOrPath: string) => void;
}

function HomeLink({
  href,
  onNavigate,
  className = '',
  children,
}: {
  href: string;
  onNavigate: (path: string) => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        onNavigate(href);
      }}
      className={className}
    >
      {children}
    </a>
  );
}

export function HomePage({
  matches,
  joinedMatchIds,
  joinedMatches = [],
  winners,
  loading,
  onJoinClick,
  onNavigate,
}: HomePageProps) {
  const { settings, profile, setAuthModalOpen } = useAuth();
  const [heroError, setHeroError] = useState(false);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(null);
  const [champBanner, setChampBanner] = useState<{
    config: ChampionshipConfig;
    daysRemaining: number;
    leader?: ChampionshipStandingEntry;
  } | null>(null);

  useEffect(() => {
    let active = true;
    void getChampionshipData()
      .then((res) => {
        if (!active) return;
        setChampBanner({
          config: res.config,
          daysRemaining: res.daysRemaining,
          leader: res.topThree?.[0],
        });
      })
      .catch(() => {
        // Non-fatal if offline
      });
    return () => {
      active = false;
    };
  }, []);

  const joinedMap = useMemo(() => {
    const map = new Map<string, MatchParticipant>();
    joinedMatches.forEach((jm) => map.set(jm.matchId, jm));
    return map;
  }, [joinedMatches]);

  const visibleMatches = matches.filter((m) => !m.isHidden);
  const activeMatches = visibleMatches.filter((m) => m.status === 'upcoming' || m.status === 'live');
  const liveMatches = visibleMatches.filter((m) => m.status === 'live');
  const upcomingMatches = visibleMatches.filter((m) => m.status === 'upcoming');
  const burmundaMatches = activeMatches;

  const homeFaqs = [
    {
      q: 'How do I register for Free Fire India custom rooms?',
      a: 'Sign in with Google, save your numeric Free Fire India UID (Level 30+ required) and active 10-digit mobile number in Profile, then tap Join on any open Solo, Duo, or Squad match using your ₹ INR wallet balance.',
    },
    {
      q: 'When do Custom Room ID and Password unlock?',
      a: 'Registered players automatically unlock the Custom Room ID and Password inside My Matches exactly 15 minutes before the scheduled IST match start.',
    },
    {
      q: 'What is the emulator and Level 30+ policy?',
      a: 'Only mobile players with verified Free Fire India Level 30+ accounts may join. Emulators, scripts, headshot panels, mismatched UIDs, and Solo teaming result in immediate disqualification without refund.',
    },
    {
      q: 'How do refunds work if a match is cancelled?',
      a: 'If JK ESPORTS cancels a scheduled room for any reason, 100% of your paid ₹ entry fee is automatically refunded to your wallet ledger. Violations such as sub-Level 30 IDs or missed start times are non-refundable.',
    },
    {
      q: 'Can players from Jammu & Kashmir and other Indian states join?',
      a: 'Yes. Eligible Level 30+ mobile players from Srinagar, Jammu, Baramulla, Anantnag, and permitted Indian states compete together daily in IST custom rooms. Please ensure paid skill-gaming contests are permitted in your state.',
    },
    {
      q: 'How do wallet payouts and UPI withdrawals work?',
      a: 'All entry fees and prizes operate in Indian Rupees (₹ INR). Top Prize rooms reward fixed Top 1/2/3 payouts, Per-Kill rooms pay ₹20 or ₹40 per verified kill, and winnings from ₹101 can be withdrawn directly to your saved UPI ID.',
    },
  ];

  return (
    <div className="space-y-3 pb-4">
      {/* Compact Hero Banner */}
      <section className="relative rounded-[11px] overflow-hidden border border-zinc-800 bg-[#141418]">
        <div className="relative min-h-[144px] sm:min-h-[178px] flex items-end">
          {!heroError ? (
            <img
              src={ASSETS.heroBanner}
              alt="JK ESPORTS Free Fire India custom room tournament arena"
              width={1280}
              height={720}
              loading="eager"
              decoding="async"
              fetchPriority="high"
              referrerPolicy="no-referrer"
              onError={() => setHeroError(true)}
              className="absolute inset-0 w-full h-full object-cover object-center"
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-red-950/60 via-zinc-950 to-orange-950/40" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#09090B] via-[#09090B]/78 to-black/35" />

          <div className="relative z-10 p-3 sm:p-4 max-w-3xl space-y-2 w-full min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <img
                src={ASSETS.brandLogo}
                alt="JK ESPORTS Free Fire India Emblem"
                width={32}
                height={32}
                loading="eager"
                decoding="async"
                referrerPolicy="no-referrer"
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg object-cover border border-orange-500/40 shrink-0"
              />
              <p className="text-[10px] sm:text-[11px] font-medium text-orange-400 truncate">
                India &amp; J&amp;K · Daily IST Custom Rooms · ₹ INR Payouts
              </p>
            </div>
            <h1 className="font-display text-[20px] sm:text-3xl font-bold text-white leading-[1.08] [text-wrap:balance]">
              {SEO_PAGES['/'].h1}
            </h1>
            <p className="text-[11px] sm:text-xs text-zinc-300 max-w-2xl leading-snug line-clamp-2">
              2 daily Clash Squad custom rooms (8 PM Duo · ₹30/pl · Win ₹100 · 9 PM 4v4 · ₹60/pl · Win ₹400) with
              15-minute Room ID release and ₹ INR wallet payouts.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => {
                  const target = document.getElementById('live-custom-rooms');
                  if (target) {
                    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  } else {
                    onNavigate('/free-fire-india-tournaments');
                  }
                }}
                className="h-[34px] px-3.5 bg-gradient-to-r from-red-600 to-orange-500 text-white font-semibold text-[12px] rounded-lg inline-flex items-center justify-center gap-1.5 hover:opacity-95 active:scale-[0.99] transition-all whitespace-nowrap"
              >
                <span>Join Match</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </button>
              <HomeLink
                href="/how-to-join"
                onNavigate={onNavigate}
                className="h-[34px] px-3.5 bg-zinc-900/90 border border-zinc-700 text-zinc-100 font-medium text-[12px] rounded-lg hover:bg-zinc-800 hover:border-zinc-600 transition-colors inline-flex items-center justify-center whitespace-nowrap"
              >
                How It Works
              </HomeLink>
            </div>
          </div>
        </div>
      </section>

      {/* Compact Horizontal Category Chips (Crawlable Internal Links) */}
      <nav
        aria-label="Quick tournament categories"
        className="flex items-center gap-1.5 overflow-x-auto jk-scrollbar-none"
      >
        {[
          { href: '/solo-tournaments', label: 'Solo', icon: Users },
          { href: '/duo-tournaments', label: 'Duo', icon: Users },
          { href: '/squad-tournaments', label: 'Squad', icon: Trophy },
          { href: '/per-kill-matches', label: 'Per Kill', icon: Crosshair },
          { href: '/tournament-results', label: 'Results', icon: Award },
          { href: '/leaderboard', label: 'Leaderboard', icon: Flame },
        ].map((cat) => {
          const Icon = cat.icon;
          return (
            <HomeLink
              key={cat.href}
              href={cat.href}
              onNavigate={onNavigate}
              className="h-8 px-2.5 rounded-lg bg-[#141418] border border-zinc-800 hover:border-orange-500/50 text-[11px] font-medium text-zinc-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <Icon className="w-3.5 h-3.5 text-orange-400 shrink-0" />
              {cat.label}
            </HomeLink>
          );
        })}
      </nav>

      {/* Compact Onboarding Strip */}
      {!profile ? (
        <section className="px-3 py-2 rounded-[11px] bg-gradient-to-r from-zinc-900 via-[#141418] to-orange-950/25 border border-orange-500/30 flex items-center justify-between gap-2 min-w-0">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-orange-400 truncate">
              New Player? Start in 60s
            </p>
            <p className="text-[10px] text-zinc-300 truncate">
              Sign in → Save Level 30+ FF UID → Join any room.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="h-8 px-3 bg-gradient-to-r from-red-600 to-orange-500 text-white font-semibold text-[11px] rounded-lg whitespace-nowrap shrink-0"
          >
            Sign In Free
          </button>
        </section>
      ) : !profile.profileCompleted ? (
        <section className="px-3 py-2 rounded-[11px] bg-amber-950/30 border border-amber-700/50 flex items-center justify-between gap-2 min-w-0">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-amber-400 truncate">
              Complete Profile to Join
            </p>
            <p className="text-[10px] text-zinc-300 truncate">
              Save your FF UID &amp; 10-digit WhatsApp number.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/profile')}
            className="h-8 px-3 bg-orange-500 text-zinc-950 font-semibold text-[11px] rounded-lg whitespace-nowrap shrink-0"
          >
            Complete
          </button>
        </section>
      ) : profile.walletBalance < 30 ? (
        <section className="px-3 py-2 rounded-[11px] bg-zinc-900/80 border border-orange-500/30 flex items-center justify-between gap-2 min-w-0">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-orange-400 truncate">
              Low Balance:{' '}
              <InrAmount amount={profile.walletBalance} className="font-bold text-white" />
            </p>
            <p className="text-[10px] text-zinc-300 truncate">
              Add funds via UPI to join ₹30+ rooms.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/wallet')}
            className="h-8 px-3 bg-gradient-to-r from-red-600 to-orange-500 text-white font-semibold text-[11px] rounded-lg whitespace-nowrap shrink-0"
          >
            Open Wallet
          </button>
        </section>
      ) : null}

      {profile && profile.role !== 'admin' && (
        <LevelProgressCard
          compact
          verifiedMatches={profile.verifiedMatches}
          verifiedKills={profile.verifiedKills}
          highestLevel={profile.highestLevelUnlocked || profile.playerLevel}
        />
      )}

      {settings.paidTournamentsEnabled === false && (
        <div className="rounded-[11px] bg-amber-950/35 border border-amber-500/45 px-3 py-2 text-[11px] text-amber-200">
          <strong className="text-amber-300">Paid-Entry Matches Paused:</strong>{' '}
          {settings.complianceNote || 'Paid-entry tournaments are temporarily paused for compliance review.'}
        </div>
      )}

      {/* Live & Upcoming Custom Rooms */}
      <section id="live-custom-rooms" className="space-y-2.5 scroll-mt-14">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 mb-0.5 text-[10px] font-semibold">
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 whitespace-nowrap">
                {liveMatches.length > 0 ? `${liveMatches.length} Live` : 'IST Live'}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-orange-500/15 border border-orange-500/30 text-orange-300 whitespace-nowrap">
                {upcomingMatches.length} Upcoming
              </span>
            </div>
            <h2 className="font-display text-[17px] sm:text-xl font-bold text-white leading-tight truncate">
              Upcoming &amp; Live Tournaments
            </h2>
          </div>
          <HomeLink
            href="/free-fire-india-tournaments"
            onNavigate={onNavigate}
            className="h-8 px-2 text-[11px] font-semibold text-orange-400 hover:text-orange-300 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            All Matches
            <ArrowRight className="w-3.5 h-3.5" />
          </HomeLink>
        </div>

        {!loading && (
          <LiveSequenceBanner
            matches={visibleMatches}
            joinedMatchIds={joinedMatchIds}
            joinedMatches={joinedMatches}
            onJoinClick={onJoinClick}
            onNavigate={onNavigate}
          />
        )}

        {liveMatches.length > 0 && (
          <div className="p-2.5 sm:p-3 rounded-[11px] bg-emerald-950/25 border border-emerald-600/40 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-[14px] font-bold text-emerald-300">
                Live Custom Rooms Now
              </h3>
              <span className="text-[10px] text-emerald-200 font-mono-num">
                {liveMatches.length} Active
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 sm:gap-2">
              {liveMatches.map((m) => (
                <MatchCard
                  key={`live-${m.id}`}
                  match={m}
                  isJoined={joinedMatchIds.has(m.id)}
                  joinedBooking={joinedMap.get(m.id)}
                  onJoinClick={onJoinClick}
                  onViewRoomClick={() => onNavigate('/my-matches')}
                />
              ))}
            </div>
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-44 rounded-[11px] bg-[#141418] border border-zinc-800 animate-pulse"
              />
            ))}
          </div>
        ) : burmundaMatches.length === 0 ? (
          <div className="p-5 rounded-[11px] bg-[#141418] border border-zinc-800 text-center space-y-1.5">
            <Flame className="w-6 h-6 text-orange-500 mx-auto" />
            <h3 className="font-display text-base font-bold text-white">
              Today&apos;s Schedule Preparing
            </h3>
            <p className="text-[11px] text-zinc-400 max-w-md mx-auto">
              Custom rooms are published by our admin team. Check back shortly or view Results.
            </p>
          </div>
        ) : (
          <BurmundaClassicSection
            matches={burmundaMatches}
            joinedMap={joinedMap}
            onJoinClick={onJoinClick}
            onViewRoomClick={() => onNavigate('/my-matches')}
          />
        )}
      </section>

      {/* Compact IST Timetable */}
      <TimetableSection
        matches={visibleMatches}
        joinedMap={joinedMap}
        onJoinClick={onJoinClick}
        onViewRoomClick={() => onNavigate('/my-matches')}
      />

      {/* Compact Refer + Championship 2-Column Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        <section className="p-2.5 sm:p-3 rounded-[11px] bg-gradient-to-r from-[#141418] to-orange-950/25 border border-orange-500/30 flex items-center justify-between gap-2.5 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-orange-500/15 border border-orange-500/30 text-orange-400 flex items-center justify-center shrink-0">
              <Gift className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-[14px] sm:text-[15px] font-bold text-white leading-tight truncate">
                Refer &amp; Earn ₹{REFERRAL_REWARD_INR}
              </h2>
              <p className="text-[10px] text-zinc-400 truncate">
                Friend deposits ₹{REFERRAL_MIN_DEPOSIT}+ &amp; plays {REFERRAL_MIN_MATCHES} matches
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => (profile ? onNavigate('/wallet') : setAuthModalOpen(true))}
            className="h-8 px-2.5 bg-gradient-to-r from-red-600 to-orange-500 text-white font-semibold text-[11px] rounded-lg whitespace-nowrap shrink-0"
          >
            {profile ? 'Invite' : 'Sign In'}
          </button>
        </section>

        <section className="p-2.5 sm:p-3 rounded-[11px] jk-card-gold flex items-center justify-between gap-2.5 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={championshipPhoneImg}
              alt={champBanner?.config.prizeName || 'Gaming Phone Prize'}
              width={96}
              height={64}
              loading="lazy"
              decoding="async"
              className="w-12 h-10 rounded-lg object-cover border border-amber-500/35 shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1 text-[10px] text-amber-300 font-semibold">
                <Smartphone className="w-3 h-3 shrink-0" />
                <span className="truncate">
                  {champBanner?.config.isFrozen
                    ? 'Audit Frozen'
                    : champBanner
                    ? `${champBanner.daysRemaining}d left`
                    : '90-Day Season'}
                </span>
              </div>
              <h2 className="font-display text-[14px] sm:text-[15px] font-bold text-white leading-tight truncate">
                {champBanner?.config.title || 'Gaming Phone Championship'}
              </h2>
              {champBanner?.leader && (
                <p className="text-[10px] text-zinc-400 truncate">
                  #1 {champBanner.leader.displayName} · {champBanner.leader.verifiedKills} kills
                </p>
              )}
            </div>
          </div>
          <HomeLink
            href="/leaderboard"
            onNavigate={onNavigate}
            className="h-8 px-2.5 bg-gradient-to-r from-amber-500 to-orange-500 text-zinc-950 font-semibold text-[11px] rounded-lg inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            Standings
          </HomeLink>
        </section>
      </div>

      {/* Compact Trust Strip (2x2 mobile, 4-col desktop) */}
      <section
        aria-label="Why players trust JK ESPORTS"
        className="rounded-[11px] bg-[#141418] border border-zinc-800/90 grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-zinc-800/80"
      >
        {[
          {
            icon: ShieldCheck,
            title: 'Level 30+ Anti-Cheat',
            detail: 'Mobile-only UID verification.',
          },
          {
            icon: Wallet,
            title: '₹ INR UPI Payouts',
            detail: 'Withdraw winnings from ₹101.',
          },
          {
            icon: Trophy,
            title: 'Verified Results',
            detail: 'Moderator-audited kills.',
          },
          {
            icon: MessageCircle,
            title: 'IST Help Desk',
            detail: 'Daily WhatsApp & Telegram.',
          },
        ].map((item, idx) => {
          const Icon = item.icon;
          return (
            <div
              key={item.title}
              className={`p-2 sm:p-2.5 flex items-center gap-2 min-w-0 ${
                idx % 2 === 1 ? 'border-l border-zinc-800/80 lg:border-l-0' : ''
              }`}
            >
              <Icon className="w-4 h-4 text-orange-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-white truncate">{item.title}</p>
                <p className="text-[10px] text-zinc-400 truncate">{item.detail}</p>
              </div>
            </div>
          );
        })}
      </section>

      {/* Compact Recent Winners */}
      <section className="rounded-[11px] bg-[#141418] border border-zinc-800 p-2.5 sm:p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-[15px] font-bold text-white truncate">
            Recent Verified Winners
          </h2>
          <div className="flex items-center gap-1.5 shrink-0">
            <HomeLink
              href="/tournament-results"
              onNavigate={onNavigate}
              className="text-[11px] font-semibold text-orange-400 hover:underline"
            >
              Results
            </HomeLink>
            <span className="text-zinc-700">·</span>
            <HomeLink
              href="/leaderboard"
              onNavigate={onNavigate}
              className="text-[11px] font-semibold text-zinc-300 hover:text-orange-400"
            >
              Leaderboard
            </HomeLink>
          </div>
        </div>

        {winners.length === 0 ? (
          <p className="text-[11px] text-zinc-400">
            Verified winners appear here automatically after completed custom rooms.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-zinc-800/80">
            <table className="w-full text-left text-[11px]">
              <thead className="bg-zinc-900/90 text-zinc-400 border-b border-zinc-800 text-[10px]">
                <tr>
                  <th className="py-1.5 px-2 font-semibold whitespace-nowrap">Winner</th>
                  <th className="py-1.5 px-2 font-semibold whitespace-nowrap">Mode</th>
                  <th className="py-1.5 px-2 font-semibold whitespace-nowrap hidden sm:table-cell">Date</th>
                  <th className="py-1.5 px-2 font-semibold text-right whitespace-nowrap">Prize</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {winners.slice(0, 5).map((w) => (
                  <tr key={w.id}>
                    <td className="py-1.5 px-2 font-medium text-white truncate max-w-[160px]">
                      #{w.position} {w.playerName}
                    </td>
                    <td className="py-1.5 px-2 text-zinc-300 whitespace-nowrap">{w.matchType}</td>
                    <td className="py-1.5 px-2 text-zinc-400 whitespace-nowrap hidden sm:table-cell">
                      {w.createdAt?.toDate ? formatIstDateTime(w.createdAt.toDate()) : '—'}
                    </td>
                    <td className="py-1.5 px-2 text-right whitespace-nowrap">
                      <InrAmount
                        amount={w.prizeAmount}
                        className="font-semibold text-emerald-400 tabular-nums"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Expandable Rules, Prize Info & How It Works (keeps DOM crawlable, drastically cuts mobile scroll) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        <details className="group rounded-[11px] bg-[#141418] border border-zinc-800 overflow-hidden">
          <summary className="px-3 py-2 flex items-center justify-between gap-2 cursor-pointer list-none select-none [&::-webkit-details-marker]:hidden">
            <span className="font-display text-[14px] font-bold text-white flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              How It Works, Rules &amp; Prizes
            </span>
            <ChevronDown className="w-4 h-4 text-zinc-400 shrink-0 transition-transform group-open:rotate-180" />
          </summary>
          <div className="px-3 pb-3 pt-1 border-t border-zinc-800/80 space-y-2 text-[11px] text-zinc-300 leading-snug">
            <p>
              <strong className="text-white">3 Steps:</strong> 1. Sign in with Google &amp; save Level 30+ FF UID · 2. Join any open daily room before the 15-min deadline · 3. Room ID unlocks 15 mins before IST start; winnings from ₹101 withdraw to UPI.
            </p>
            <div className="grid grid-cols-2 gap-1.5 text-[10px]">
              <div className="p-2 rounded-lg bg-zinc-900 border border-zinc-800">
                <p className="font-semibold text-orange-300">Per Kill (10 AM–2 PM)</p>
                <p className="text-zinc-400">Solo / Duo / Squad · ₹20/kill</p>
              </div>
              <div className="p-2 rounded-lg bg-zinc-900 border border-zinc-800">
                <p className="font-semibold text-amber-300">Top Prize (4 PM–8 PM)</p>
                <p className="text-zinc-400">Solo / Duo / Squad · ₹1,000 Top</p>
              </div>
            </div>
            <p className="text-zinc-400">
              No emulators, hacks, panels, or teaming. Cancelled rooms refund 100% automatically to your wallet.
            </p>
            <div className="flex flex-wrap gap-3 text-[11px]">
              <HomeLink href="/how-to-join" onNavigate={onNavigate} className="text-orange-400 font-semibold hover:underline">
                How to Join
              </HomeLink>
              <HomeLink href="/terms-and-conditions" onNavigate={onNavigate} className="text-zinc-300 hover:text-orange-400">
                Full Rulebook
              </HomeLink>
              <HomeLink href="/blog/how-tournament-prize-distribution-works" onNavigate={onNavigate} className="text-zinc-300 hover:text-orange-400">
                Prize Guide
              </HomeLink>
            </div>
          </div>
        </details>

        <details className="group rounded-[11px] bg-[#141418] border border-zinc-800 overflow-hidden">
          <summary className="px-3 py-2 flex items-center justify-between gap-2 cursor-pointer list-none select-none [&::-webkit-details-marker]:hidden">
            <span className="font-display text-[14px] font-bold text-white flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-orange-400 shrink-0" />
              Esports Guides ({BLOG_ARTICLES_META.length})
            </span>
            <ChevronDown className="w-4 h-4 text-zinc-400 shrink-0 transition-transform group-open:rotate-180" />
          </summary>
          <div className="px-3 pb-3 pt-1.5 border-t border-zinc-800/80 space-y-1.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {BLOG_ARTICLES_META.slice(0, 6).map((post) => (
                <HomeLink
                  key={post.slug}
                  href={post.path}
                  onNavigate={onNavigate}
                  className="p-2 rounded-lg bg-zinc-900/80 border border-zinc-800 hover:border-orange-500/40 transition-colors min-w-0"
                >
                  <span className="text-[10px] font-medium text-orange-400 block truncate">
                    {post.category}
                  </span>
                  <span className="text-[11px] font-semibold text-white line-clamp-1">
                    {post.title}
                  </span>
                </HomeLink>
              ))}
            </div>
            <HomeLink
              href="/blog"
              onNavigate={onNavigate}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-orange-400 hover:underline pt-0.5"
            >
              View All {BLOG_ARTICLES_META.length} Guides <ArrowRight className="w-3 h-3" />
            </HomeLink>
          </div>
        </details>
      </div>

      {/* Compact Collapsible FAQ Accordion */}
      <section className="rounded-[11px] bg-[#141418] border border-zinc-800 overflow-hidden">
        <div className="px-3 py-2 border-b border-zinc-800/80 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <HelpCircle className="w-3.5 h-3.5 text-orange-400 shrink-0" />
            <h2 className="font-display text-[14px] font-bold text-white">FAQs</h2>
          </div>
          <HomeLink
            href="/rules"
            onNavigate={onNavigate}
            className="text-[11px] font-semibold text-orange-400 hover:underline"
          >
            Rules →
          </HomeLink>
        </div>
        <div className="divide-y divide-zinc-800/70">
          {homeFaqs.map((item, idx) => {
            const isOpen = openFaqIdx === idx;
            const panelId = `home-faq-panel-${idx}`;
            return (
              <div key={item.q}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                  className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-zinc-900/40 transition-colors"
                >
                  <span className="text-[11px] sm:text-xs font-medium text-zinc-100 leading-snug">
                    {item.q}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-orange-400 shrink-0 transition-transform duration-150 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div id={panelId} className="px-3 pb-2.5">
                    <p className="text-[11px] text-zinc-400 leading-snug">{item.a}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Compact Crawl-Friendly SEO Footer */}
      <footer className="pt-3 border-t border-zinc-800/80 space-y-2.5 text-[11px] text-zinc-400">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src={ASSETS.brandLogo}
              alt="JK ESPORTS Logo"
              width={22}
              height={22}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              className="w-5 h-5 rounded object-cover border border-orange-500/30 shrink-0"
            />
            <span className="font-display text-sm font-bold text-white tracking-wide">
              JK ESPORTS
            </span>
            <span className="text-zinc-500 truncate text-[10px]">
              · Free Fire India Custom Rooms (J&amp;K &amp; India)
            </span>
          </div>
          <a
            href={settings.whatsappUrl || WHATSAPP_SUPPORT_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-emerald-400 hover:text-emerald-300 font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            WhatsApp Support
          </a>
        </div>

        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px]">
          <HomeLink href="/free-fire-india-tournaments" onNavigate={onNavigate} className="hover:text-orange-400">Tournaments</HomeLink>
          <HomeLink href="/solo-tournaments" onNavigate={onNavigate} className="hover:text-orange-400">Solo</HomeLink>
          <HomeLink href="/duo-tournaments" onNavigate={onNavigate} className="hover:text-orange-400">Duo</HomeLink>
          <HomeLink href="/squad-tournaments" onNavigate={onNavigate} className="hover:text-orange-400">Squad</HomeLink>
          <HomeLink href="/per-kill-matches" onNavigate={onNavigate} className="hover:text-orange-400">Per Kill</HomeLink>
          <HomeLink href="/tournament-results" onNavigate={onNavigate} className="hover:text-orange-400">Results</HomeLink>
          <HomeLink href="/leaderboard" onNavigate={onNavigate} className="hover:text-orange-400">Leaderboard</HomeLink>
          <HomeLink href="/how-to-join" onNavigate={onNavigate} className="hover:text-orange-400">How to Join</HomeLink>
          <HomeLink href="/blog" onNavigate={onNavigate} className="hover:text-orange-400">Blog</HomeLink>
          <HomeLink href="/about-us" onNavigate={onNavigate} className="hover:text-orange-400">About</HomeLink>
          <HomeLink href="/contact-us" onNavigate={onNavigate} className="hover:text-orange-400">Contact</HomeLink>
          <HomeLink href="/rules" onNavigate={onNavigate} className="hover:text-orange-400">Rules</HomeLink>
          <HomeLink href="/terms-and-conditions" onNavigate={onNavigate} className="hover:text-orange-400">Terms</HomeLink>
          <HomeLink href="/privacy-policy" onNavigate={onNavigate} className="hover:text-orange-400">Privacy</HomeLink>
          <HomeLink href="/refund-policy" onNavigate={onNavigate} className="hover:text-orange-400">Refunds</HomeLink>
        </div>

        <p className="text-[10px] text-zinc-500 leading-snug">
          {OFFICIAL_NON_AFFILIATION_NOTICE}
        </p>
      </footer>
    </div>
  );
}
