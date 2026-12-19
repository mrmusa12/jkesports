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
import { isBurmundaClassicMatch } from '../lib/burmundaConfig';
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
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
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

  const activeMatches = matches.filter((m) => m.status === 'upcoming' || m.status === 'live');
  const liveMatches = matches.filter((m) => m.status === 'live');
  const upcomingMatches = matches.filter((m) => m.status === 'upcoming');
  const burmundaMatches = activeMatches.filter((m) =>
    isBurmundaClassicMatch(m.mapName, m.tournamentGroup)
  );
  const otherMatches = activeMatches.filter(
    (m) => !isBurmundaClassicMatch(m.mapName, m.tournamentGroup)
  );

  const homeFaqs = [
    {
      q: 'How do I register for Free Fire India custom rooms?',
      a: 'Sign in with Google, save your numeric Free Fire India UID (Level 30+ required) and active 10-digit mobile number in Profile, then tap Join on any open Solo, Duo, or Squad match using your ₹ INR wallet balance.',
    },
    {
      q: 'When do Custom Room ID and Password unlock?',
      a: 'Registered players automatically unlock the Custom Room ID and Password inside My Matches exactly 10 minutes before the scheduled IST match start.',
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
    <div className="space-y-12 pb-8">
      {/* Hero Banner */}
      <section className="relative rounded-2xl overflow-hidden border border-zinc-800 bg-[#141418]">
        <div className="relative min-h-[340px] sm:min-h-[410px] flex items-end">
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
              className="absolute inset-0 w-full h-full object-cover"
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-red-950/60 via-zinc-950 to-orange-950/40" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#09090B] via-[#09090B]/75 to-black/30" />

          <div className="relative z-10 p-4 sm:p-8 lg:p-10 max-w-3xl space-y-4 w-full min-w-0">
            <div className="flex items-center gap-3">
              <img
                src={ASSETS.brandLogo}
                alt="JK ESPORTS Free Fire India Emblem"
                width={52}
                height={52}
                loading="eager"
                decoding="async"
                referrerPolicy="no-referrer"
                className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl object-cover border border-orange-500/40 shrink-0"
              />
              <p className="text-xs sm:text-sm font-medium text-orange-400">
                India &amp; Jammu &amp; Kashmir · Daily IST Custom Rooms · ₹ INR Payouts
              </p>
            </div>
            <h1 className="font-display text-3xl sm:text-5xl lg:text-6xl font-extrabold text-white leading-[1.04] [text-wrap:balance]">
              {SEO_PAGES['/'].h1}
            </h1>
            <p className="text-sm sm:text-base text-zinc-300 max-w-2xl leading-relaxed">
              Independent Free Fire India custom room platform hosting daily Solo, Duo, Squad, and
              Per-Kill lobbies in IST. Fast ₹ INR wallet payouts, moderator-verified results, and
              strict Level 30+ mobile-only fair play.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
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
                className="w-full sm:w-auto min-h-[48px] px-6 bg-gradient-to-r from-red-600 to-orange-500 text-white font-semibold text-sm rounded-xl inline-flex items-center justify-center gap-2 hover:opacity-95 active:scale-[0.99] transition-all whitespace-nowrap"
              >
                <span>Join Today&apos;s Match</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
              <HomeLink
                href="/how-to-join"
                onNavigate={onNavigate}
                className="w-full sm:w-auto min-h-[48px] px-6 bg-zinc-900/90 border border-zinc-700 text-zinc-100 font-semibold text-sm rounded-xl hover:bg-zinc-800 hover:border-zinc-600 transition-colors inline-flex items-center justify-center whitespace-nowrap"
              >
                How It Works
              </HomeLink>
            </div>
          </div>
        </div>
      </section>

      {/* Why JK ESPORTS Trust Bar */}
      <section
        aria-label="Why players trust JK ESPORTS"
        className="rounded-2xl bg-[#141418] border border-zinc-800/90 grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-zinc-800/80"
      >
        {[
          {
            icon: ShieldCheck,
            title: 'Fair Play & Anti-Cheat',
            detail: 'Level 30+ mobile-only UID checks. Zero emulators or panels.',
          },
          {
            icon: Wallet,
            title: 'Transparent ₹ Payouts',
            detail: 'Clear entry fees, ledger history, UPI payouts from ₹101.',
          },
          {
            icon: Trophy,
            title: 'Verified Results',
            detail: 'Moderator-audited kills and winners. Zero fake statistics.',
          },
          {
            icon: MessageCircle,
            title: 'Fast Support',
            detail: 'Daily IST help desk on WhatsApp, Telegram & email.',
          },
        ].map((item, idx) => {
          const Icon = item.icon;
          return (
            <div
              key={item.title}
              className={`p-4 sm:p-5 flex items-start gap-3 min-w-0 ${
                idx % 2 === 1 ? 'border-l border-zinc-800/80 lg:border-l-0' : ''
              }`}
            >
              <Icon className="w-5 h-5 text-orange-400 shrink-0 mt-0.5" />
              <div className="min-w-0 space-y-0.5">
                <p className="text-xs sm:text-sm font-semibold text-white">{item.title}</p>
                <p className="text-[11px] sm:text-xs text-zinc-400 leading-snug">{item.detail}</p>
              </div>
            </div>
          );
        })}
      </section>

      {profile && profile.role !== 'admin' && (
        <LevelProgressCard
          compact
          verifiedMatches={profile.verifiedMatches}
          verifiedKills={profile.verifiedKills}
          highestLevel={profile.highestLevelUnlocked || profile.playerLevel}
        />
      )}

      {/* Easy Guided Next-Step Bar for Players */}
      {!profile ? (
        <section className="p-5 rounded-2xl bg-gradient-to-r from-zinc-900 via-[#141418] to-orange-950/30 border border-orange-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-orange-400">
              New Player? Start in 60 Seconds
            </p>
            <p className="text-sm text-zinc-200">
              1. Sign in with Google → 2. Save your Free Fire UID (Level 30+) → 3. Tap Join on any Free Fire India
              room below.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="min-h-[44px] px-5 bg-gradient-to-r from-red-600 to-orange-500 text-white font-semibold text-xs rounded-xl whitespace-nowrap shrink-0"
          >
            Sign In / Register Free
          </button>
        </section>
      ) : !profile.profileCompleted ? (
        <section className="p-5 rounded-2xl bg-amber-950/30 border border-amber-700/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-amber-400">
              Step 1 of 2 · Complete Profile
            </p>
            <p className="text-sm text-zinc-200">
              Save your numeric Free Fire UID and 10-digit mobile number to unlock match joining.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/profile')}
            className="min-h-[44px] px-5 bg-orange-500 text-zinc-950 font-semibold text-xs rounded-xl whitespace-nowrap shrink-0"
          >
            Complete Profile Now
          </button>
        </section>
      ) : profile.walletBalance < 30 ? (
        <section className="p-5 rounded-2xl bg-zinc-900/80 border border-orange-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-orange-400">
              Step 2 · Wallet Balance Required
            </p>
            <p className="text-sm text-zinc-200">
              Your wallet has{' '}
              <InrAmount amount={profile.walletBalance} className="font-bold text-white" />. Rooms
              require ₹30 or ₹60 wallet balance to join; view your wallet, referrals, or UPI payouts anytime.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/wallet')}
            className="min-h-[44px] px-5 bg-gradient-to-r from-red-600 to-orange-500 text-white font-semibold text-xs rounded-xl whitespace-nowrap shrink-0"
          >
            Open Wallet (₹)
          </button>
        </section>
      ) : null}

      {/* Dedicated Tournament Categories Quick Navigation (Crawlable Internal Links) */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Free Fire India Custom Room Categories
            </h2>
            <p className="text-sm text-zinc-400 mt-1">
              Apne gaming style ke hisaab se Solo, Duo, Squad ya Per-Kill category chunein.
            </p>
          </div>
          <HomeLink
            href="/how-to-join"
            onNavigate={onNavigate}
            className="text-xs font-semibold text-orange-400 hover:text-orange-300 inline-flex items-center gap-1"
          >
            First time playing? Read How to Join <ArrowRight className="w-3.5 h-3.5" />
          </HomeLink>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              href: '/solo-tournaments',
              title: 'Solo Tournaments',
              desc: '48-player individual custom rooms · Morning IST schedule · Per Kill & Top 1/2/3.',
              icon: Users,
            },
            {
              href: '/duo-tournaments',
              title: 'Duo Tournaments',
              desc: '24 two-player teams · Afternoon IST slots · Book 1 or 2 slots per player.',
              icon: Users,
            },
            {
              href: '/squad-tournaments',
              title: 'Squad Tournaments',
              desc: '12 four-player squads · Evening & night IST lobbies · Up to ₹2,000 Top 1 prize.',
              icon: Trophy,
            },
            {
              href: '/per-kill-matches',
              title: 'Per Kill Matches',
              desc: 'Earn ₹20 or ₹40 per verified elimination · Instant payout per confirmed kill.',
              icon: Crosshair,
            },
          ].map((cat) => {
            const Icon = cat.icon;
            return (
              <HomeLink
                key={cat.href}
                href={cat.href}
                onNavigate={onNavigate}
                className="p-5 rounded-2xl bg-[#141418] border border-zinc-800 hover:border-orange-500/50 transition-colors flex flex-col justify-between gap-3 group"
              >
                <div className="space-y-2.5">
                  <div className="w-10 h-10 rounded-xl bg-orange-500/15 text-orange-400 flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="font-display text-xl font-bold text-white group-hover:text-orange-300 transition-colors">
                    {cat.title}
                  </h3>
                  <p className="text-xs text-zinc-400 leading-relaxed">{cat.desc}</p>
                </div>
                <span className="text-xs font-semibold text-orange-400 inline-flex items-center gap-1">
                  Open Rooms <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </HomeLink>
            );
          })}
        </div>
      </section>

      {/* Live & Upcoming Free Fire India Tournaments Summary + BURMUNDA CLASSIC */}
      <section id="live-custom-rooms" className="space-y-5 scroll-mt-20">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1.5 text-xs font-semibold">
              <span className="px-2.5 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-300">
                {liveMatches.length > 0
                  ? `${liveMatches.length} Live Tournament${liveMatches.length > 1 ? 's' : ''}`
                  : 'Live Lobbies Tracked in IST'}
              </span>
              <span className="px-2.5 py-0.5 rounded-md bg-orange-500/15 border border-orange-500/35 text-orange-300">
                {upcomingMatches.length} Upcoming Match{upcomingMatches.length === 1 ? '' : 'es'}
              </span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Upcoming &amp; Live Free Fire India Tournaments (BURMUNDA CLASSIC)
            </h2>
            <p className="text-sm text-zinc-400 mt-1">
              Solo, Duo &amp; Squad · Per Kill Match &amp; Top Prize Match · Level 30+ accounts only
            </p>
          </div>
          <HomeLink
            href="/free-fire-india-tournaments"
            onNavigate={onNavigate}
            className="min-h-[44px] px-3 text-sm font-semibold text-orange-400 hover:text-orange-300 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            All Tournaments
            <ArrowRight className="w-4 h-4" />
          </HomeLink>
        </div>

        {!loading && (
          <LiveSequenceBanner
            matches={matches}
            joinedMatchIds={joinedMatchIds}
            joinedMatches={joinedMatches}
            onJoinClick={onJoinClick}
            onNavigate={onNavigate}
          />
        )}

        {liveMatches.length > 0 && (
          <div className="p-4 sm:p-5 rounded-2xl bg-emerald-950/25 border border-emerald-600/40 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-xl font-bold text-emerald-300">
                Live Custom Rooms Running Now
              </h3>
              <span className="text-xs text-emerald-200 font-mono-num">
                {liveMatches.length} Active
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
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
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-80 rounded-2xl bg-[#141418] border border-zinc-800 animate-pulse"
              />
            ))}
          </div>
        ) : burmundaMatches.length === 0 && otherMatches.length === 0 ? (
          <div className="p-8 rounded-2xl bg-[#141418] border border-zinc-800 text-center space-y-3">
            <Flame className="w-8 h-8 text-orange-500 mx-auto" />
            <h3 className="font-display text-xl font-bold text-white">
              Today&apos;s Schedule Preparing
            </h3>
            <p className="text-sm text-zinc-400 max-w-md mx-auto">
              Burmunda Classic rooms are published by our admin team. Check back shortly or view
              Results.
            </p>
          </div>
        ) : (
          <div className="space-y-8">
            <BurmundaClassicSection
              matches={burmundaMatches}
              joinedMap={joinedMap}
              onJoinClick={onJoinClick}
              onViewRoomClick={() => onNavigate('/my-matches')}
            />

            {otherMatches.length > 0 && (
              <div className="space-y-4">
                <h3 className="font-display text-2xl font-bold text-white">Other Tournaments</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {otherMatches.map((m) => (
                    <MatchCard
                      key={m.id}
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
          </div>
        )}
      </section>

      {/* 12-Match IST Timetable */}
      <TimetableSection
        matches={matches}
        joinedMap={joinedMap}
        onJoinClick={onJoinClick}
        onViewRoomClick={() => onNavigate('/my-matches')}
      />

      {/* Refer & Earn ₹50 Banner */}
      <section className="p-5 sm:p-6 rounded-2xl bg-gradient-to-r from-[#141418] via-[#1a1314] to-orange-950/30 border border-orange-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-orange-500/15 border border-orange-500/30 text-orange-400 flex items-center justify-center shrink-0">
            <Gift className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-bold text-white">
              Refer &amp; Earn ₹{REFERRAL_REWARD_INR} per Valid Referral
            </h2>
            <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
              Share your referral code. When a friend deposits ₹{REFERRAL_MIN_DEPOSIT}+ and joins{' '}
              {REFERRAL_MIN_MATCHES} matches, ₹{REFERRAL_REWARD_INR} auto-credits directly to your
              wallet.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => (profile ? onNavigate('/wallet') : setAuthModalOpen(true))}
          className="min-h-[44px] px-5 bg-gradient-to-r from-red-600 to-orange-500 text-white font-semibold text-xs rounded-xl whitespace-nowrap shrink-0"
        >
          {profile ? 'Get Referral Code' : 'Sign In & Earn'}
        </button>
      </section>

      {/* Three-Month Gaming Championship – Gaming Phone Prize Showcase */}
      <section className="p-5 sm:p-6 rounded-2xl jk-card-gold grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
        <div className="lg:col-span-4">
          <div className="relative rounded-xl overflow-hidden border border-amber-500/35 bg-[#09090B] aspect-[16/10]">
            <img
              src={championshipPhoneImg}
              alt={champBanner?.config.prizeName || 'Flagship Gaming Smartphone Grand Prize'}
              width={1376}
              height={768}
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
            <span className="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-md bg-amber-500 text-zinc-950 text-[11px] font-bold inline-flex items-center gap-1">
              <Smartphone className="w-3.5 h-3.5" />
              {champBanner?.config.prizeValueInr
                ? `Worth ₹${champBanner.config.prizeValueInr.toLocaleString('en-IN')}`
                : 'Gaming Phone Prize'}
            </span>
          </div>
        </div>
        <div className="lg:col-span-8 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[11px] font-bold uppercase tracking-wider">
              3-Month Mega Championship
            </span>
            {champBanner && (
              <span className="px-2.5 py-1 rounded-md bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[11px] font-semibold inline-flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {champBanner.config.isFrozen
                  ? 'Season Frozen for Audit'
                  : `${champBanner.daysRemaining} Days Left`}
              </span>
            )}
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
            {champBanner?.config.title || '3-Month Gaming Phone Championship'}
          </h2>
          <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
            Top the 90-day verified kills table to win a brand-new{' '}
            <strong className="text-amber-300">
              {champBanner?.config.prizeName || 'Flagship Gaming Smartphone'}
            </strong>
            . {champBanner?.leader ? (
              <span>
                Current #1 Leader:{' '}
                <strong className="text-white">{champBanner.leader.displayName}</strong> (
                <span className="font-mono-num text-amber-300">
                  {champBanner.leader.verifiedKills} kills
                </span>
                ).
              </span>
            ) : (
              'Every verified kill and match completion counts toward the live season standings.'
            )}
          </p>
          <div className="pt-1 flex flex-wrap gap-3">
            <HomeLink
              href="/leaderboard"
              onNavigate={onNavigate}
              className="min-h-[44px] px-5 bg-gradient-to-r from-amber-500 to-orange-500 text-zinc-950 font-bold text-xs rounded-xl inline-flex items-center gap-2"
            >
              View Championship Standings
              <ArrowRight className="w-4 h-4" />
            </HomeLink>
          </div>
        </div>
      </section>

      {/* How It Works (3 Steps) */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
              How JK ESPORTS Works
            </h2>
            <p className="text-sm text-zinc-400 mt-1">
              Three simple steps from Google sign-in to Booyah winnings
            </p>
          </div>
          <HomeLink
            href="/how-to-join"
            onNavigate={onNavigate}
            className="text-xs font-semibold text-orange-400 hover:text-orange-300 inline-flex items-center gap-1"
          >
            Full Step-by-Step Guide <ArrowRight className="w-3.5 h-3.5" />
          </HomeLink>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-5 rounded-2xl bg-[#141418] border border-zinc-800 space-y-3">
            <div className="w-10 h-10 rounded-xl bg-orange-500/15 text-orange-400 flex items-center justify-center">
              <Wallet className="w-5 h-5" />
            </div>
            <h3 className="font-display text-xl font-bold text-white">01. Setup Profile &amp; UID</h3>
            <p className="text-sm text-zinc-400 leading-relaxed">
              Sign in with Google, save your Level 30+ Free Fire UID, and track your ₹ INR wallet
              balance and referral rewards in one place.
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-[#141418] border border-zinc-800 space-y-3">
            <div className="w-10 h-10 rounded-xl bg-red-500/15 text-red-400 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <h3 className="font-display text-xl font-bold text-white">02. Join Match</h3>
            <p className="text-sm text-zinc-400 leading-relaxed">
              Pick Solo, Duo, or Squad on Bermuda Classic. Room ID &amp; Password unlock 10 minutes
              before match time for joined players.
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-[#141418] border border-zinc-800 space-y-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
              <Trophy className="w-5 h-5" />
            </div>
            <h3 className="font-display text-xl font-bold text-white">03. Win &amp; Withdraw</h3>
            <p className="text-sm text-zinc-400 leading-relaxed">
              Prizes credit straight to your wallet after result verification. Withdraw anytime
              from ₹101 directly to your UPI ID.
            </p>
          </div>
        </div>
      </section>

      {/* Tournament Prize Distribution & Rules Summary */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="p-6 rounded-2xl bg-[#141418] border border-zinc-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-2xl font-bold text-white">
              Tournament Prize Distribution (₹ INR)
            </h2>
            <HomeLink
              href="/blog/how-tournament-prize-distribution-works"
              onNavigate={onNavigate}
              className="text-xs font-semibold text-orange-400 hover:underline py-1"
            >
              Prize Guide
            </HomeLink>
          </div>
          <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
            Every custom room separates <strong>Per-Kill payouts</strong> from{' '}
            <strong>Top 1, Top 2 &amp; Top 3 position prizes</strong> so payouts stay transparent:
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-zinc-900/90 border border-zinc-800 space-y-1">
              <p className="font-semibold text-orange-300">Per-Kill Competitions</p>
              <p className="text-zinc-300">₹30 Entry → ₹20 per verified kill</p>
              <p className="text-zinc-300">₹60 Entry → ₹40 per verified kill</p>
            </div>
            <div className="p-3.5 rounded-xl bg-zinc-900/90 border border-zinc-800 space-y-1">
              <p className="font-semibold text-amber-300">Top 1 / 2 / 3 Rank Pools</p>
              <p className="text-zinc-300">Solo: Up to ₹1,400 / ₹400 / ₹200</p>
              <p className="text-zinc-300">Duo: Up to ₹1,600/₹400 · Squad: ₹2,000</p>
            </div>
          </div>
        </div>

        <div className="p-5 sm:p-6 rounded-2xl bg-[#141418] border border-zinc-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-2xl font-bold text-white">
              Tournament Rules &amp; Fair Play
            </h2>
            <HomeLink
              href="/terms-and-conditions"
              onNavigate={onNavigate}
              className="text-xs font-semibold text-orange-400 hover:underline"
            >
              Full Rulebook
            </HomeLink>
          </div>
          <ul className="space-y-2 text-xs sm:text-sm text-zinc-300 list-disc pl-5">
            <li>
              <strong>Level 30+ Required:</strong> Accounts below Free Fire Level 30 or with
              mismatched UIDs are removed before match launch without refund.
            </li>
            <li>
              <strong>Zero-Tolerance Anti-Cheat:</strong> Hacks, headshot panels, emulator bypasses,
              or Solo teaming result in permanent disqualification.
            </li>
            <li>
              <strong>10-Min Room Unlock &amp; Refunds:</strong> Room credentials unlock 10 mins
              before IST start; cancelled rooms refund 100% automatically to your wallet.
            </li>
          </ul>
        </div>
      </section>

      {/* Recent Winners & Leaderboard Preview */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Verified Tournament Results &amp; Leaderboard
            </h2>
            <p className="text-sm text-zinc-400 mt-1">
              Real ₹ INR payouts from completed Free Fire India custom rooms — zero simulated stats
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <HomeLink
              href="/tournament-results"
              onNavigate={onNavigate}
              className="min-h-[44px] px-4 rounded-xl bg-[#141418] border border-zinc-800 text-xs font-semibold text-zinc-200 hover:border-orange-500/50 inline-flex items-center gap-1.5"
            >
              Results <ArrowRight className="w-3.5 h-3.5" />
            </HomeLink>
            <HomeLink
              href="/leaderboard"
              onNavigate={onNavigate}
              className="min-h-[44px] px-4 rounded-xl bg-[#141418] border border-zinc-800 text-xs font-semibold text-orange-400 hover:border-orange-500/50 inline-flex items-center gap-1.5"
            >
              <Award className="w-3.5 h-3.5" /> Leaderboard
            </HomeLink>
          </div>
        </div>

        {winners.length === 0 ? (
          <div className="p-6 rounded-2xl bg-[#141418] border border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-white">No completed match winners published yet</p>
              <p className="text-xs sm:text-sm text-zinc-400">
                Real verified results appear here automatically after today&apos;s custom rooms finish.
              </p>
            </div>
            <HomeLink
              href="/tournament-results"
              onNavigate={onNavigate}
              className="min-h-[44px] px-4 rounded-xl bg-zinc-900 border border-zinc-700 text-xs font-semibold text-zinc-200 hover:border-orange-500/50 inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
            >
              View Results Archive <ArrowRight className="w-3.5 h-3.5" />
            </HomeLink>
          </div>
        ) : (
          <div className="rounded-2xl bg-[#141418] border border-zinc-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-zinc-900/90 text-zinc-400 border-b border-zinc-800">
                  <tr>
                    <th className="py-3 px-4 font-semibold whitespace-nowrap">Match ID</th>
                    <th className="py-3 px-4 font-semibold whitespace-nowrap">Date</th>
                    <th className="py-3 px-4 font-semibold whitespace-nowrap">Mode</th>
                    <th className="py-3 px-4 font-semibold whitespace-nowrap">Winner</th>
                    <th className="py-3 px-4 font-semibold whitespace-nowrap">Kills</th>
                    <th className="py-3 px-4 font-semibold text-right whitespace-nowrap">Prize</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/80">
                  {winners.slice(0, 6).map((w) => (
                    <tr key={w.id} className="hover:bg-zinc-900/40 transition-colors">
                      <td className="py-3 px-4 font-mono-num text-xs text-zinc-400 whitespace-nowrap">
                        #{w.matchId.slice(0, 8).toUpperCase()}
                      </td>
                      <td className="py-3 px-4 text-xs text-zinc-400 whitespace-nowrap">
                        {w.createdAt?.toDate ? formatIstDateTime(w.createdAt.toDate()) : '—'}
                      </td>
                      <td className="py-3 px-4 text-xs text-zinc-200 whitespace-nowrap">
                        {w.matchType}
                      </td>
                      <td className="py-3 px-4 font-semibold text-white whitespace-nowrap">
                        #{w.position} {w.playerName}
                      </td>
                      <td className="py-3 px-4 font-mono-num text-xs text-zinc-400 whitespace-nowrap">
                        Verified
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <InrAmount
                          amount={w.prizeAmount}
                          className="font-bold text-emerald-400 tabular-nums"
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

      {/* Guides & Pro Strategy Blog Preview */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Latest Free Fire India Esports Guides
            </h2>
            <p className="text-sm text-zinc-400 mt-1">
              Rules, custom room timings, Solo/Duo/Squad strategy, J&amp;K community aur Hinglish help guides
            </p>
          </div>
          <HomeLink
            href="/blog"
            onNavigate={onNavigate}
            className="min-h-[44px] px-1 text-xs font-semibold text-orange-400 hover:text-orange-300 inline-flex items-center gap-1 whitespace-nowrap"
          >
            <BookOpen className="w-3.5 h-3.5" /> All {BLOG_ARTICLES_META.length} Guides
          </HomeLink>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {BLOG_ARTICLES_META.slice(0, 6).map((post) => (
            <HomeLink
              key={post.slug}
              href={post.path}
              onNavigate={onNavigate}
              className="p-5 rounded-2xl bg-[#141418] border border-zinc-800 hover:border-orange-500/40 transition-colors space-y-2"
            >
              <span className="text-[11px] font-semibold text-orange-400">{post.category}</span>
              <h3 className="font-display text-lg font-bold text-white">{post.title}</h3>
              <p className="text-xs text-zinc-400 line-clamp-2 leading-relaxed">{post.description}</p>
            </HomeLink>
          ))}
        </div>
      </section>

      {/* Homepage FAQ Accordion */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <HelpCircle className="w-5 h-5 text-orange-400 shrink-0" />
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Frequently Asked Questions
            </h2>
          </div>
          <HomeLink
            href="/rules"
            onNavigate={onNavigate}
            className="text-xs font-semibold text-orange-400 hover:text-orange-300 inline-flex items-center gap-1"
          >
            Full Rules &amp; Fair Play <ArrowRight className="w-3.5 h-3.5" />
          </HomeLink>
        </div>
        <div className="rounded-2xl bg-[#141418] border border-zinc-800 divide-y divide-zinc-800/80 overflow-hidden">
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
                  className="w-full min-h-[56px] px-4 sm:px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-zinc-900/40 transition-colors"
                >
                  <h3 className="text-sm sm:text-base font-semibold text-white">{item.q}</h3>
                  <ChevronDown
                    className={`w-4 h-4 text-orange-400 shrink-0 transition-transform duration-200 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div id={panelId} className="px-4 sm:px-6 pb-5 pt-0.5">
                    <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed max-w-3xl">
                      {item.a}
                    </p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Crawl-Friendly SEO Footer with All Trust & Hub Links */}
      <footer className="pt-8 border-t border-zinc-800/80 space-y-6 text-xs text-zinc-400">
        <div className="p-4 rounded-xl bg-[#141418] border border-zinc-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-zinc-200">
              Serving Jammu &amp; Kashmir &amp; Nationwide Free Fire India Players
            </p>
            <p className="text-[11px] text-zinc-400">
              From Srinagar, Jammu, Baramulla &amp; Anantnag to players across every Indian state —
              fair IST custom rooms with genuine results.
            </p>
          </div>
          <HomeLink
            href="/blog/jammu-and-kashmir-free-fire-esports-community"
            onNavigate={onNavigate}
            className="text-xs font-semibold text-orange-400 hover:underline whitespace-nowrap shrink-0"
          >
            J&amp;K Esports Community →
          </HomeLink>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
          <div className="space-y-2.5 md:col-span-2">
            <div className="flex items-center gap-2.5">
              <img
                src={ASSETS.brandLogo}
                alt="JK ESPORTS Logo"
                width={28}
                height={28}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="w-7 h-7 rounded-md object-cover border border-orange-500/30 shrink-0"
              />
              <span className="font-display text-lg font-bold text-white tracking-wide">
                JK ESPORTS
              </span>
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed max-w-lg">
              Free Fire India Custom Room Tournaments in IST · Daily Solo, Duo &amp; Squad matches
              with Per-Kill and Top 1/2/3 prize formats. 100% ₹ INR payouts.
            </p>
            <p className="text-[11px] text-zinc-500 leading-relaxed max-w-lg">
              {OFFICIAL_NON_AFFILIATION_NOTICE}
            </p>
          </div>

          <div className="space-y-2">
            <p className="font-semibold text-zinc-200">Tournaments</p>
            <ul className="space-y-1">
              <li>
                <HomeLink href="/free-fire-india-tournaments" onNavigate={onNavigate} className="inline-flex items-center py-1 hover:text-orange-400">
                  Free Fire India Tournaments
                </HomeLink>
              </li>
              <li>
                <HomeLink href="/solo-tournaments" onNavigate={onNavigate} className="inline-flex items-center py-1 hover:text-orange-400">
                  Solo Tournaments
                </HomeLink>
              </li>
              <li>
                <HomeLink href="/duo-tournaments" onNavigate={onNavigate} className="inline-flex items-center py-1 hover:text-orange-400">
                  Duo Tournaments
                </HomeLink>
              </li>
              <li>
                <HomeLink href="/squad-tournaments" onNavigate={onNavigate} className="inline-flex items-center py-1 hover:text-orange-400">
                  Squad Tournaments
                </HomeLink>
              </li>
              <li>
                <HomeLink href="/per-kill-matches" onNavigate={onNavigate} className="inline-flex items-center py-1 hover:text-orange-400">
                  Per Kill Matches
                </HomeLink>
              </li>
              <li>
                <HomeLink href="/tournament-results" onNavigate={onNavigate} className="inline-flex items-center py-1 hover:text-orange-400">
                  Tournament Results
                </HomeLink>
              </li>
              <li>
                <HomeLink href="/leaderboard" onNavigate={onNavigate} className="inline-flex items-center py-1 hover:text-orange-400">
                  Leaderboard
                </HomeLink>
              </li>
            </ul>
          </div>

          <div className="space-y-2">
            <p className="font-semibold text-zinc-200">Guides &amp; Policies</p>
            <ul className="space-y-1">
              <li>
                <HomeLink href="/how-to-join" onNavigate={onNavigate} className="inline-flex items-center py-1 hover:text-orange-400">
                  How to Join
                </HomeLink>
              </li>
              <li>
                <HomeLink href="/blog" onNavigate={onNavigate} className="inline-flex items-center py-1 hover:text-orange-400">
                  Esports Blog
                </HomeLink>
              </li>
              <li>
                <HomeLink href="/about-us" onNavigate={onNavigate} className="inline-flex items-center py-1 hover:text-orange-400">
                  About Us
                </HomeLink>
              </li>
              <li>
                <HomeLink href="/contact-us" onNavigate={onNavigate} className="inline-flex items-center py-1 hover:text-orange-400">
                  Contact Us
                </HomeLink>
              </li>
              <li>
                <HomeLink href="/rules" onNavigate={onNavigate} className="inline-flex items-center py-1 hover:text-orange-400">
                  Rules &amp; Fair Play
                </HomeLink>
              </li>
              <li>
                <HomeLink href="/terms-and-conditions" onNavigate={onNavigate} className="inline-flex items-center py-1 hover:text-orange-400">
                  Terms &amp; Conditions
                </HomeLink>
              </li>
              <li>
                <HomeLink href="/privacy-policy" onNavigate={onNavigate} className="inline-flex items-center py-1 hover:text-orange-400">
                  Privacy Policy
                </HomeLink>
              </li>
              <li>
                <HomeLink href="/refund-policy" onNavigate={onNavigate} className="inline-flex items-center py-1 hover:text-orange-400">
                  Refund Policy
                </HomeLink>
              </li>
              <li>
                <a
                  href={settings.whatsappUrl || WHATSAPP_SUPPORT_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-emerald-400 hover:text-emerald-300 font-medium inline-flex items-center gap-1 py-1"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  WhatsApp Support
                </a>
              </li>
            </ul>
          </div>
        </div>
      </footer>
    </div>
  );
}
