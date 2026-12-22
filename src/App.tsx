import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Gamepad2,
  Home,
  MessageCircle,
  Shield,
  TicketCheck,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthModal } from './components/AuthModal';
import { JoinMatchModal } from './components/JoinMatchModal';
import { InrAmount } from './components/InrAmount';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { PWASplashScreen } from './components/PWASplashScreen';
import { PWAUpdatePrompt } from './components/PWAUpdatePrompt';
import { ReferPopupModal } from './components/ReferPopupModal';
import { ASSETS, WHATSAPP_SUPPORT_URL } from './lib/constants';
import {
  buildRouteJsonLd,
  DEFAULT_PUBLIC_ORIGIN,
  normalizePathname,
  resolveSeoRoute,
} from './lib/seoConfig';
import {
  buildTournamentSeoPayload,
  extractTournamentSlugParam,
  findMatchByTournamentPath,
} from './lib/tournamentSeo';
import { HomePage } from './pages/HomePage';
import { NotificationsDrawer } from './pages/InfoPages';
import {
  getMatches,
  getPublicWinners,
  getUserJoinedMatches,
} from './services/localDatabase';
import type { MatchParticipant, PublicWinner, TournamentMatch } from './types';

const MatchesPage = lazy(() =>
  import('./pages/MatchesPage').then((m) => ({ default: m.MatchesPage }))
);
const MyMatchesPage = lazy(() =>
  import('./pages/MyMatchesPage').then((m) => ({ default: m.MyMatchesPage }))
);
const WalletPage = lazy(() =>
  import('./pages/WalletPage').then((m) => ({ default: m.WalletPage }))
);
const ProfilePage = lazy(() =>
  import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage }))
);
const AdminPage = lazy(() =>
  import('./pages/AdminPage').then((m) => ({ default: m.AdminPage }))
);
const TournamentHubPage = lazy(() =>
  import('./pages/SeoPages').then((m) => ({ default: m.TournamentHubPage }))
);
const TournamentResultsPage = lazy(() =>
  import('./pages/SeoPages').then((m) => ({ default: m.TournamentResultsPage }))
);
const LeaderboardPage = lazy(() =>
  import('./pages/SeoPages').then((m) => ({ default: m.LeaderboardPage }))
);
const HowToJoinPage = lazy(() =>
  import('./pages/SeoPages').then((m) => ({ default: m.HowToJoinPage }))
);
const BlogPage = lazy(() =>
  import('./pages/SeoPages').then((m) => ({ default: m.BlogPage }))
);
const TrustPolicyPage = lazy(() =>
  import('./pages/SeoPages').then((m) => ({ default: m.TrustPolicyPage }))
);
const NotFoundPage = lazy(() =>
  import('./pages/SeoPages').then((m) => ({ default: m.NotFoundPage }))
);
const TournamentDetailPage = lazy(() =>
  import('./pages/TournamentDetailPage').then((m) => ({ default: m.TournamentDetailPage }))
);

function mapTargetToPath(target: string): string {
  if (target.startsWith('/')) {
    return normalizePathname(target);
  }
  switch (target) {
    case 'home':
      return '/';
    case 'matches':
      return '/free-fire-india-tournaments';
    case 'wallet':
      return '/wallet';
    case 'my-matches':
      return '/my-matches';
    case 'profile':
      return '/profile';
    case 'rules':
      return '/terms-and-conditions';
    case 'support':
      return '/contact-us';
    case 'about':
      return '/about-us';
    case 'admin':
      return '/admin';
    default:
      return '/';
  }
}

function getInitialPathname(): string {
  if (typeof window === 'undefined') return '/';
  const path = normalizePathname(window.location.pathname);
  const hash = window.location.hash.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  if (hash === '#admin' || params.get('portal') === 'admin') {
    return '/admin';
  }
  return path;
}

function updateMetaTag(selector: string, attr: 'name' | 'property', key: string, content: string) {
  if (typeof document === 'undefined') return;
  let el = document.querySelector<HTMLMetaElement>(selector);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function RouteFallback() {
  return (
    <div className="py-4 space-y-2.5">
      <div className="h-20 rounded-[11px] bg-[#141418] border border-zinc-800 animate-pulse" />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        <div className="h-28 rounded-[11px] bg-[#141418] border border-zinc-800 animate-pulse" />
        <div className="h-28 rounded-[11px] bg-[#141418] border border-zinc-800 animate-pulse" />
      </div>
    </div>
  );
}

function ArenaShell() {
  const {
    authReady,
    profile,
    isAdmin,
    settings,
    unreadCount,
    latestLiveNotification,
    dismissLiveNotification,
    setAuthModalOpen,
  } = useAuth();

  const [currentPath, setCurrentPath] = useState<string>(getInitialPathname);
  const [matches, setMatches] = useState<TournamentMatch[]>([]);
  const [winners, setWinners] = useState<PublicWinner[]>([]);
  const [joinedMatches, setJoinedMatches] = useState<MatchParticipant[]>([]);
  const [loadingMatches, setLoadingMatches] = useState(true);
  const [selectedJoinMatch, setSelectedJoinMatch] = useState<TournamentMatch | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);

  const isTournamentPath = useMemo(
    () => extractTournamentSlugParam(currentPath) !== null,
    [currentPath]
  );

  const matchedTournament = useMemo(
    () => (isTournamentPath ? findMatchByTournamentPath(currentPath, matches) : undefined),
    [isTournamentPath, currentPath, matches]
  );

  const resolvedRoute = useMemo(() => resolveSeoRoute(currentPath), [currentPath]);

  useEffect(() => {
    const rawPathname = window.location.pathname || '/';
    const normalized = normalizePathname(rawPathname);
    const canonicalPath = normalized === '/home' ? '/' : normalized;
    if (canonicalPath === '/' && rawPathname !== '/') {
      window.history.replaceState(
        {},
        '',
        `/${window.location.search}${window.location.hash}`
      );
      setCurrentPath(getInitialPathname());
    }

    const syncFromBrowser = () => {
      setCurrentPath(getInitialPathname());
    };
    const handleSpaNavigateEvent = (ev: Event) => {
      const customEv = ev as CustomEvent<string>;
      if (typeof customEv.detail === 'string' && customEv.detail) {
        const nextPath = mapTargetToPath(customEv.detail);
        const curNorm = normalizePathname(window.location.pathname);
        if (nextPath !== curNorm || window.location.hash) {
          window.history.pushState({}, '', nextPath);
        }
        setCurrentPath(nextPath);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    };
    window.addEventListener('popstate', syncFromBrowser);
    window.addEventListener('hashchange', syncFromBrowser);
    window.addEventListener('jk:navigate', handleSpaNavigateEvent);
    return () => {
      window.removeEventListener('popstate', syncFromBrowser);
      window.removeEventListener('hashchange', syncFromBrowser);
      window.removeEventListener('jk:navigate', handleSpaNavigateEvent);
    };
  }, []);

  useEffect(() => {
    const origin = DEFAULT_PUBLIC_ORIGIN;

    if (isTournamentPath && matchedTournament) {
      const tSeo = buildTournamentSeoPayload(
        {
          id: matchedTournament.id,
          title: matchedTournament.title,
          tournamentGroup: matchedTournament.tournamentGroup,
          matchType: matchedTournament.matchType,
          rewardType: matchedTournament.rewardType,
          mapName: matchedTournament.mapName,
          scheduledAtMs: matchedTournament.scheduledAt.toMillis(),
          entryFee: matchedTournament.entryFee,
          perKillReward: matchedTournament.perKillReward,
          fixedPrizes: matchedTournament.fixedPrizes,
          playersPerTeam: matchedTournament.playersPerTeam,
          maxSlotsPerUser: matchedTournament.maxSlotsPerUser,
          prizePool: matchedTournament.prizePool,
          prizeBreakdown: matchedTournament.prizeBreakdown,
          maxSlots: matchedTournament.maxSlots,
          slotsFilled: matchedTournament.slotsFilled,
          status: matchedTournament.status,
          registrationStatus: matchedTournament.registrationStatus,
          winnersSummary: matchedTournament.winnersSummary,
          isSpecialEvent: matchedTournament.isSpecialEvent,
        },
        winners.map((w) => ({
          id: w.id,
          matchId: w.matchId,
          matchTitle: w.matchTitle,
          matchType: w.matchType,
          playerName: w.playerName,
          position: w.position,
          prizeAmount: w.prizeAmount,
        }))
      );

      document.title = tSeo.title;
      updateMetaTag('meta[name="description"]', 'name', 'description', tSeo.description);
      updateMetaTag('meta[name="keywords"]', 'name', 'keywords', tSeo.keywords);
      updateMetaTag('meta[name="robots"]', 'name', 'robots', tSeo.robots);

      updateMetaTag('meta[property="og:type"]', 'property', 'og:type', 'website');
      updateMetaTag('meta[property="og:title"]', 'property', 'og:title', tSeo.title);
      updateMetaTag('meta[property="og:description"]', 'property', 'og:description', tSeo.description);
      updateMetaTag('meta[property="og:url"]', 'property', 'og:url', tSeo.canonicalUrl);

      updateMetaTag('meta[name="twitter:title"]', 'name', 'twitter:title', tSeo.title);
      updateMetaTag(
        'meta[name="twitter:description"]',
        'name',
        'twitter:description',
        tSeo.description
      );

      let canonicalLink = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
      if (!canonicalLink) {
        canonicalLink = document.createElement('link');
        canonicalLink.setAttribute('rel', 'canonical');
        document.head.appendChild(canonicalLink);
      }
      canonicalLink.setAttribute('href', tSeo.canonicalUrl);

      let ldScript = document.getElementById('dynamic-seo-ld') as HTMLScriptElement | null;
      if (!ldScript) {
        ldScript = document.createElement('script');
        ldScript.id = 'dynamic-seo-ld';
        ldScript.type = 'application/ld+json';
        document.head.appendChild(ldScript);
      }
      ldScript.textContent = tSeo.jsonLd;
      return;
    }

    if (isTournamentPath && loadingMatches) {
      return;
    }

    const { config, blogArticle } = resolvedRoute;
    const canonicalUrl = `${origin}${config.path}`;

    document.title = config.title;
    updateMetaTag('meta[name="description"]', 'name', 'description', config.description);
    updateMetaTag('meta[name="keywords"]', 'name', 'keywords', config.keywords);
    updateMetaTag('meta[name="robots"]', 'name', 'robots', config.robots);

    updateMetaTag('meta[property="og:type"]', 'property', 'og:type', config.ogType || 'website');
    updateMetaTag('meta[property="og:title"]', 'property', 'og:title', config.title);
    updateMetaTag('meta[property="og:description"]', 'property', 'og:description', config.description);
    updateMetaTag('meta[property="og:url"]', 'property', 'og:url', canonicalUrl);

    updateMetaTag('meta[name="twitter:title"]', 'name', 'twitter:title', config.title);
    updateMetaTag(
      'meta[name="twitter:description"]',
      'name',
      'twitter:description',
      config.description
    );

    let canonicalLink = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonicalLink) {
      canonicalLink = document.createElement('link');
      canonicalLink.setAttribute('rel', 'canonical');
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.setAttribute('href', canonicalUrl);

    let ldScript = document.getElementById('dynamic-seo-ld') as HTMLScriptElement | null;
    if (!ldScript) {
      ldScript = document.createElement('script');
      ldScript.id = 'dynamic-seo-ld';
      ldScript.type = 'application/ld+json';
      document.head.appendChild(ldScript);
    }
    ldScript.textContent = buildRouteJsonLd(config, origin, blogArticle);
  }, [resolvedRoute, isTournamentPath, matchedTournament, loadingMatches, winners]);

  const loadArenaData = useCallback(async (silent = false) => {
    if (!silent) {
      setLoadingMatches(true);
    }
    try {
      const [mList, wList] = await Promise.all([getMatches(), getPublicWinners()]);
      setMatches(mList);
      setWinners(wList);
    } catch (e) {
      console.error('Failed to load arena data:', e);
    } finally {
      if (!silent) {
        setLoadingMatches(false);
      }
    }
  }, []);

  const activeUid = profile?.uid || '';

  const loadJoined = useCallback(async () => {
    if (!activeUid) {
      setJoinedMatches([]);
      return;
    }
    try {
      const list = await getUserJoinedMatches(activeUid);
      setJoinedMatches(list);
    } catch (e) {
      console.error('Failed loading joined matches:', e);
    }
  }, [activeUid]);

  useEffect(() => {
    void loadArenaData();
  }, [loadArenaData]);

  useEffect(() => {
    if (authReady) {
      void loadJoined();
    }
  }, [authReady, loadJoined]);

  useEffect(() => {
    if (authReady && activeUid && resolvedRoute.config.key === 'my-matches') {
      void loadJoined();
    }
  }, [authReady, activeUid, resolvedRoute.config.key, loadJoined]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof EventSource === 'undefined') return;
    let source: EventSource | null = null;
    let openedOnce = false;
    try {
      source = new EventSource('/api/tournaments/stream');
      source.addEventListener('open', () => {
        if (openedOnce) {
          void loadArenaData(true);
          if (activeUid) {
            void loadJoined();
          }
        } else {
          openedOnce = true;
        }
      });
      source.addEventListener('matches_updated', () => {
        void loadArenaData(true);
        if (activeUid) {
          void loadJoined();
        }
      });
    } catch {
      // Ignore SSE fallback issues cleanly
    }
    return () => {
      source?.close();
    };
  }, [loadArenaData, loadJoined, activeUid]);

  const joinedMatchIds = useMemo(
    () => new Set(joinedMatches.map((j) => j.matchId)),
    [joinedMatches]
  );

  const navigate = useCallback((target: string) => {
    const nextPath = mapTargetToPath(target);
    const currentNormalized = normalizePathname(window.location.pathname);
    if (nextPath !== currentNormalized || window.location.hash) {
      window.history.pushState({}, '', nextPath);
    }
    setCurrentPath(nextPath);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const routeKey = resolvedRoute.config.key;

  const renderMainRoute = () => {
    if (isTournamentPath) {
      if (matchedTournament) {
        return (
          <TournamentDetailPage
            match={matchedTournament}
            allMatches={matches}
            winners={winners}
            isJoined={joinedMatchIds.has(matchedTournament.id)}
            joinedBooking={joinedMatches.find((jm) => jm.matchId === matchedTournament.id)}
            onJoinClick={(m) => setSelectedJoinMatch(m)}
            onNavigateUrl={navigate}
          />
        );
      }
      if (loadingMatches) {
        return <RouteFallback />;
      }
      return <NotFoundPage onNavigateUrl={navigate} />;
    }

    if (routeKey === 'home') {
      return (
        <HomePage
          matches={matches}
          joinedMatchIds={joinedMatchIds}
          joinedMatches={joinedMatches}
          winners={winners}
          loading={loadingMatches}
          onJoinClick={(m) => setSelectedJoinMatch(m)}
          onNavigate={navigate}
        />
      );
    }

    if (
      routeKey === 'free-fire-india-tournaments' ||
      routeKey === 'solo-tournaments' ||
      routeKey === 'duo-tournaments' ||
      routeKey === 'squad-tournaments' ||
      routeKey === 'per-kill-matches'
    ) {
      return (
        <TournamentHubPage
          routePath={`/${routeKey}` as
            | '/free-fire-india-tournaments'
            | '/solo-tournaments'
            | '/duo-tournaments'
            | '/squad-tournaments'
            | '/per-kill-matches'}
          matches={matches}
          joinedMatchIds={joinedMatchIds}
          joinedMatches={joinedMatches}
          onJoinClick={(m) => setSelectedJoinMatch(m)}
          onNavigateUrl={navigate}
        />
      );
    }

    if (routeKey === 'tournament-results') {
      return (
        <TournamentResultsPage
          matches={matches}
          winners={winners}
          onNavigateUrl={navigate}
        />
      );
    }

    if (routeKey === 'leaderboard') {
      return <LeaderboardPage winners={winners} onNavigateUrl={navigate} />;
    }

    if (routeKey === 'how-to-join') {
      return (
        <HowToJoinPage
          onNavigateUrl={navigate}
          onOpenAuth={() => setAuthModalOpen(true)}
        />
      );
    }

    if (routeKey === 'blog' || routeKey === 'blog-post') {
      return (
        <BlogPage
          slug={resolvedRoute.blogArticle?.slug}
          onNavigateUrl={navigate}
        />
      );
    }

    if (
      routeKey === 'about-us' ||
      routeKey === 'contact-us' ||
      routeKey === 'privacy-policy' ||
      routeKey === 'terms-and-conditions' ||
      routeKey === 'refund-policy'
    ) {
      return <TrustPolicyPage routeKey={routeKey} onNavigateUrl={navigate} />;
    }

    if (routeKey === 'matches') {
      return (
        <MatchesPage
          matches={matches}
          joinedMatchIds={joinedMatchIds}
          joinedMatches={joinedMatches}
          onJoinClick={(m) => setSelectedJoinMatch(m)}
          onNavigate={navigate}
        />
      );
    }

    if (routeKey === 'wallet') {
      return <WalletPage onNavigate={navigate} />;
    }

    if (routeKey === 'my-matches') {
      return (
        <MyMatchesPage
          matches={matches}
          joinedMatches={joinedMatches}
          onNavigate={navigate}
        />
      );
    }

    if (routeKey === 'profile') {
      return (
        <ProfilePage
          onNavigate={navigate}
          onOpenAdmin={() => navigate('/admin')}
        />
      );
    }

    if (routeKey === 'admin') {
      return (
        <AdminPage
          matches={matches}
          onReloadMatches={loadArenaData}
          onExitAdmin={() => navigate('/')}
        />
      );
    }

    return <NotFoundPage onNavigateUrl={navigate} />;
  };

  const navItems = [
    { href: '/', label: 'Home', matchKeys: ['home'] },
    {
      href: '/free-fire-india-tournaments',
      label: 'Tournaments',
      matchKeys: [
        'free-fire-india-tournaments',
        'solo-tournaments',
        'duo-tournaments',
        'squad-tournaments',
        'per-kill-matches',
      ],
    },
    { href: '/tournament-results', label: 'Results', matchKeys: ['tournament-results'] },
    { href: '/leaderboard', label: 'Leaderboard', matchKeys: ['leaderboard'] },
    { href: '/how-to-join', label: 'How to Join', matchKeys: ['how-to-join'] },
    { href: '/blog', label: 'Blog', matchKeys: ['blog', 'blog-post'] },
  ];

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 flex flex-col overflow-x-clip min-w-0">
      <PWASplashScreen />
      <PWAUpdatePrompt />
      <OfflineIndicator />

      {/* Sticky Top Bar */}
      <header className="sticky top-0 z-30 pt-safe bg-[#09090B]/95 backdrop-blur-md border-b border-zinc-800/80">
        <div className="max-w-7xl mx-auto h-12 md:h-[52px] px-2.5 sm:px-4 flex items-center justify-between gap-2 min-w-0">
          {/* Zone 1: Brand Emblem & Wordmark */}
          <a
            href="/"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
              e.preventDefault();
              navigate('/');
            }}
            className="font-display text-[17px] sm:text-xl font-bold tracking-wide text-white whitespace-nowrap shrink-0 flex items-center gap-1.5"
          >
            <img
              src={ASSETS.brandLogo}
              alt="JK ESPORTS Free Fire India Emblem"
              width={28}
              height={28}
              loading="eager"
              decoding="async"
              referrerPolicy="no-referrer"
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg object-cover border border-orange-500/40 shrink-0"
            />
            <span className="flex items-center gap-0.5">
              <span className="text-orange-500">JK</span>
              <span className="max-[359px]:hidden">ESPORTS</span>
            </span>
          </a>

          {/* Zone 2: Desktop Single-Line Crawlable Nav Links */}
          <nav
            aria-label="Main navigation"
            className="hidden lg:flex items-center gap-4 text-xs font-medium text-zinc-400"
          >
            {navItems.map((item) => {
              const isActive = item.matchKeys.includes(routeKey);
              return (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                    e.preventDefault();
                    navigate(item.href);
                  }}
                  className={`whitespace-nowrap shrink-0 transition-colors py-1 border-b-2 ${
                    isActive
                      ? 'text-white border-orange-500'
                      : 'border-transparent hover:text-zinc-100'
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>

          {/* Zone 3: Actions */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <a
              href={settings.whatsappUrl || WHATSAPP_SUPPORT_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Contact Support on WhatsApp"
              title="Contact Support (+91 91497 99368)"
              className="h-8 w-8 sm:w-auto sm:px-2.5 rounded-lg bg-emerald-950/50 border border-emerald-700/40 text-emerald-300 hover:bg-emerald-900/50 text-xs font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0 transition-colors"
            >
              <MessageCircle className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="hidden xl:inline">Support</span>
            </a>

            {profile && (
              <button
                type="button"
                onClick={() => navigate('/my-matches')}
                className={`hidden md:inline-flex h-8 px-2.5 rounded-lg border text-xs font-semibold items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  routeKey === 'my-matches'
                    ? 'bg-zinc-800 border-orange-500/50 text-white'
                    : 'bg-[#141418] border-zinc-800 text-zinc-300 hover:text-white'
                }`}
              >
                <TicketCheck className="w-3.5 h-3.5 text-orange-400" />
                My Rooms
              </button>
            )}

            {profile && (
              <button
                type="button"
                onClick={() => setNotifOpen(true)}
                aria-label="Open notifications"
                className="relative h-8 w-8 flex items-center justify-center rounded-lg bg-[#141418] border border-zinc-800 text-zinc-300 hover:text-white shrink-0"
              >
                <Bell className="w-3.5 h-3.5" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-red-600 text-[9px] font-bold text-white flex items-center justify-center">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </button>
            )}

            {/* Admin button is NEVER shown to guests or regular players */}
            {isAdmin && (
              <button
                type="button"
                onClick={() => navigate('/admin')}
                aria-label="Open Admin Console"
                className="h-8 px-2 sm:px-2.5 rounded-lg bg-zinc-900 border border-orange-500/40 text-orange-300 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 hover:bg-zinc-800"
              >
                <Shield className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Admin</span>
              </button>
            )}

            {profile ? (
              <button
                type="button"
                onClick={() => navigate('/wallet')}
                aria-label="Open wallet"
                className="h-8 px-2.5 sm:px-3 rounded-lg bg-gradient-to-r from-red-600 to-orange-500 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Wallet className="w-3.5 h-3.5 hidden sm:inline shrink-0" />
                <InrAmount amount={profile.walletBalance} className="text-white font-bold tabular-nums" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="h-8 px-3 rounded-lg bg-gradient-to-r from-red-600 to-orange-500 text-white text-xs font-semibold whitespace-nowrap shrink-0 hover:opacity-95"
              >
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full min-w-0 max-w-7xl mx-auto px-2 sm:px-4 pt-2 sm:pt-3 pb-[66px] md:pb-6">
        <Suspense fallback={<RouteFallback />}>{renderMainRoute()}</Suspense>
      </main>

      {/* Mobile Fixed Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#09090B]/95 backdrop-blur-md border-t border-zinc-800 pb-safe"
      >
        <div className="grid grid-cols-5 h-[52px] items-stretch">
          {[
            { href: '/', label: 'Home', icon: Home, activeKeys: ['home'] },
            {
              href: '/free-fire-india-tournaments',
              label: 'Matches',
              icon: Gamepad2,
              activeKeys: [
                'free-fire-india-tournaments',
                'solo-tournaments',
                'duo-tournaments',
                'squad-tournaments',
                'per-kill-matches',
              ],
            },
            { href: '/wallet', label: 'Wallet', icon: Wallet, activeKeys: ['wallet'] },
            {
              href: '/my-matches',
              label: 'My Rooms',
              icon: TicketCheck,
              activeKeys: ['my-matches'],
            },
            { href: '/profile', label: 'Profile', icon: User, activeKeys: ['profile'] },
          ].map((item) => {
            const Icon = item.icon;
            const active = item.activeKeys.includes(routeKey);
            return (
              <a
                key={item.href}
                href={item.href}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                  e.preventDefault();
                  navigate(item.href);
                }}
                aria-current={active ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center gap-0.5 px-1 transition-colors ${
                  active ? 'text-orange-400' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {active && (
                  <span className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-0.5 rounded-full bg-orange-500" />
                )}
                <Icon className="w-[17px] h-[17px] shrink-0" />
                <span className="text-[10px] leading-none font-medium tracking-tight whitespace-nowrap">
                  {item.label}
                </span>
              </a>
            );
          })}
        </div>
      </nav>

      {/* Modals */}
      <AuthModal
        onLoginSuccess={(u) =>
          navigate(u.role === 'admin' ? '/admin' : '/free-fire-india-tournaments')
        }
      />
      <JoinMatchModal
        match={selectedJoinMatch}
        onClose={() => setSelectedJoinMatch(null)}
        onJoined={(participant) => {
          setJoinedMatches((prev) => {
            const next = prev.filter((item) => item.matchId !== participant.matchId);
            return [participant, ...next];
          });
          void loadArenaData(true);
          void loadJoined();
        }}
        onViewMyMatches={() => {
          setSelectedJoinMatch(null);
          navigate('/my-matches');
        }}
        onGoToWallet={() => navigate('/wallet')}
        onGoToProfile={() => navigate('/profile')}
      />
      <NotificationsDrawer open={notifOpen} onClose={() => setNotifOpen(false)} />
      <ReferPopupModal onOpenWalletRefer={() => navigate('/wallet')} />
      <PWAInstallButton />

      {latestLiveNotification && (
        <div
          role="status"
          className="fixed top-14 right-3 z-50 w-[min(340px,calc(100vw-1.5rem))] rounded-[11px] jk-card-gold p-2.5 shadow-2xl animate-jk-in"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-400 flex items-center justify-center shrink-0 mt-0.5">
                <Bell className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate">
                  {latestLiveNotification.title}
                </p>
                <p className="text-xs text-zinc-300 mt-0.5 leading-snug">
                  {latestLiveNotification.message}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    dismissLiveNotification();
                    setNotifOpen(true);
                  }}
                  className="mt-2 text-[11px] font-semibold text-amber-400 hover:underline"
                >
                  Open Alerts
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={dismissLiveNotification}
              aria-label="Dismiss notification"
              className="p-1 text-zinc-400 hover:text-white shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ArenaShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
