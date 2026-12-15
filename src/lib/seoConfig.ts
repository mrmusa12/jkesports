export type AppRouteKey =
  | 'home'
  | 'free-fire-india-tournaments'
  | 'solo-tournaments'
  | 'duo-tournaments'
  | 'squad-tournaments'
  | 'per-kill-matches'
  | 'tournament-results'
  | 'leaderboard'
  | 'how-to-join'
  | 'about-us'
  | 'contact-us'
  | 'privacy-policy'
  | 'terms-and-conditions'
  | 'refund-policy'
  | 'blog'
  | 'blog-post'
  | 'matches'
  | 'wallet'
  | 'my-matches'
  | 'profile'
  | 'rules'
  | 'support'
  | 'about'
  | 'admin'
  | 'not-found';

export interface SeoPageConfig {
  key: AppRouteKey;
  path: string;
  title: string;
  description: string;
  keywords: string;
  h1: string;
  robots: 'index, follow' | 'noindex, nofollow' | 'noindex, follow';
  priority?: string;
  changefreq?: 'daily' | 'weekly' | 'monthly';
  ogType?: 'website' | 'article';
  crawlerSummary: string;
  internalLinks: Array<{ href: string; label: string }>;
}

export const SITE_NAME = 'JK ESPORTS';
export const DEFAULT_PUBLIC_ORIGIN = 'https://jkesports.live';

export const CORE_KEYWORDS = [
  'Free Fire MAX tournaments India',
  'Free Fire tournaments Jammu Kashmir',
  'Free Fire custom room matches',
  'Free Fire Solo tournament',
  'Free Fire Duo tournament',
  'Free Fire Squad tournament',
  'Online gaming competitions India',
  'Esports tournaments India',
  'Free Fire per kill tournaments',
  'JK ESPORTS',
  'Daily Free Fire MAX tournaments',
  'Free Fire tournament registration India',
  'Free Fire India leaderboard',
  'Free Fire tournament results',
].join(', ');

export interface BlogArticleMeta {
  slug: string;
  path: string;
  title: string;
  seoTitle: string;
  description: string;
  keywords: string;
  publishedIso: string;
  updatedIso: string;
  readTime: string;
  category: string;
}

export const BLOG_ARTICLES_META: BlogArticleMeta[] = [
  {
    slug: 'how-to-join-free-fire-india-tournaments',
    path: '/blog/how-to-join-free-fire-india-tournaments',
    title: 'How to Join Free Fire India Tournaments',
    seoTitle: 'How to Join Free Fire India Tournaments | JK ESPORTS Guide',
    description:
      'Step-by-step Free Fire tournament registration India guide. Learn how to create an account, verify UID, add ₹ balance via UPI, and join custom rooms on JK ESPORTS.',
    keywords:
      'Free Fire tournament registration India, how to join Free Fire India tournaments, JK ESPORTS, Free Fire India custom room',
    publishedIso: '2026-12-01',
    updatedIso: '2026-12-08',
    readTime: '5 min read',
    category: 'Beginner Guide',
  },
  {
    slug: 'solo-vs-duo-vs-squad-free-fire-india',
    path: '/blog/solo-vs-duo-vs-squad-free-fire-india',
    title: 'Free Fire India Solo vs Duo vs Squad Tournaments',
    seoTitle: 'Free Fire India Solo vs Duo vs Squad Tournaments | JK ESPORTS',
    description:
      'Compare Free Fire India Solo tournament, Duo tournament and Squad tournament rules, slot limits, entry fees and prize strategies to pick your best mode.',
    keywords:
      'Free Fire India Solo tournament, Free Fire India Duo tournament, Free Fire India Squad tournament, Free Fire India tournaments',
    publishedIso: '2026-12-02',
    updatedIso: '2026-12-08',
    readTime: '6 min read',
    category: 'Formats & Strategy',
  },
  {
    slug: 'how-free-fire-india-custom-room-matches-work',
    path: '/blog/how-free-fire-india-custom-room-matches-work',
    title: 'How Free Fire India Custom Room Matches Work',
    seoTitle: 'How Free Fire India Custom Room Matches Work | JK ESPORTS',
    description:
      'Complete breakdown of Free Fire India custom room schedule in IST, 10-minute pre-match Room ID and Password unlock, level checks and result verification.',
    keywords:
      'Free Fire India custom room, Daily Free Fire tournaments, Free Fire India competition, JK ESPORTS',
    publishedIso: '2026-12-03',
    updatedIso: '2026-12-08',
    readTime: '5 min read',
    category: 'Custom Rooms',
  },
  {
    slug: 'free-fire-india-tournament-rules-and-guidelines',
    path: '/blog/free-fire-india-tournament-rules-and-guidelines',
    title: 'Free Fire India Tournament Rules and Guidelines',
    seoTitle: 'Free Fire India Tournament Rules & Fair Play Guide | JK ESPORTS',
    description:
      'Official JK ESPORTS fair play rules for Free Fire India tournaments: Level 30+ verification, anti-cheat ban policy, no teaming rule and refund eligibility.',
    keywords:
      'Free Fire India tournaments, Free Fire tournament website India, anti-cheat rules, Level 30 verification, JK ESPORTS',
    publishedIso: '2026-12-04',
    updatedIso: '2026-12-08',
    readTime: '6 min read',
    category: 'Rules & Fair Play',
  },
  {
    slug: 'tips-to-improve-your-free-fire-gaming-skills',
    path: '/blog/tips-to-improve-your-free-fire-gaming-skills',
    title: 'Tips to Improve Your Free Fire Gaming Skills',
    seoTitle: 'Tips to Improve Your Free Fire India Gaming Skills | JK ESPORTS',
    description:
      'Practical aim, gloo wall timing, rotation and communication tips to win more Free Fire India per kill matches and top prize custom rooms.',
    keywords:
      'Free Fire India per kill match, Free Fire India competition, Online gaming tournaments India, Free Fire India',
    publishedIso: '2026-12-05',
    updatedIso: '2026-12-08',
    readTime: '7 min read',
    category: 'Pro Gameplay',
  },
  {
    slug: 'how-free-fire-tournament-leaderboards-work',
    path: '/blog/how-free-fire-tournament-leaderboards-work',
    title: 'How Free Fire Tournament Leaderboards Work',
    seoTitle: 'How Free Fire India Tournament Leaderboards Work | JK ESPORTS',
    description:
      'Understand Free Fire India leaderboard points, verified kill counts, Top 1/2/3 rank tracking and transparent tournament result verification on JK ESPORTS.',
    keywords:
      'Free Fire India leaderboard, Free Fire tournament results, Free Fire India per kill match, JK ESPORTS',
    publishedIso: '2026-12-06',
    updatedIso: '2026-12-08',
    readTime: '5 min read',
    category: 'Rankings & Results',
  },
];

export const SEO_PAGES: Record<string, SeoPageConfig> = {
  '/': {
    key: 'home',
    path: '/',
    title: 'JK ESPORTS – Free Fire MAX Tournaments in India | Solo, Duo & Squad',
    description:
      "Join JK ESPORTS, India's competitive esports tournament platform. Participate in Free Fire MAX Solo, Duo and Squad tournaments, compete with players and track live leaderboards.",
    keywords: CORE_KEYWORDS,
    h1: 'JK ESPORTS – Free Fire MAX Tournaments in India',
    robots: 'index, follow',
    priority: '1.0',
    changefreq: 'daily',
    ogType: 'website',
    crawlerSummary:
      'JK ESPORTS is an independent Indian online gaming competition platform serving players across India and Jammu & Kashmir for Free Fire MAX custom room tournaments in Solo, Duo, and Squad modes with verified results, ₹ INR wallet payouts, and live leaderboards.',
    internalLinks: [
      { href: '/free-fire-india-tournaments', label: 'All Free Fire India Tournaments' },
      { href: '/solo-tournaments', label: 'Solo Tournaments' },
      { href: '/duo-tournaments', label: 'Duo Tournaments' },
      { href: '/squad-tournaments', label: 'Squad Tournaments' },
      { href: '/per-kill-matches', label: 'Per Kill Matches' },
      { href: '/tournament-results', label: 'Tournament Results' },
      { href: '/leaderboard', label: 'Leaderboard' },
      { href: '/how-to-join', label: 'How to Join' },
      { href: '/blog', label: 'Esports Blog & Guides' },
    ],
  },
  '/free-fire-india-tournaments': {
    key: 'free-fire-india-tournaments',
    path: '/free-fire-india-tournaments',
    title: 'Free Fire India Tournaments Schedule & Registration | JK ESPORTS',
    description:
      'Browse daily Free Fire India custom room tournaments on JK ESPORTS. Register for Solo, Duo & Squad competitions in IST with transparent prizes and verified results.',
    keywords:
      'Free Fire India tournaments, Daily Free Fire tournaments, Free Fire tournament registration India, Free Fire India custom room, JK ESPORTS',
    h1: 'Free Fire India Tournaments — Daily Schedule & Rooms',
    robots: 'index, follow',
    priority: '0.9',
    changefreq: 'daily',
    crawlerSummary:
      'Explore all upcoming Free Fire India tournaments hosted in Indian Standard Time (IST) on JK ESPORTS. Filter across Solo, Duo, Squad, Per-Kill, and Top 1/2/3 prize formats.',
    internalLinks: [
      { href: '/solo-tournaments', label: 'Solo Tournaments' },
      { href: '/duo-tournaments', label: 'Duo Tournaments' },
      { href: '/squad-tournaments', label: 'Squad Tournaments' },
      { href: '/per-kill-matches', label: 'Per Kill Matches' },
      { href: '/how-to-join', label: 'How to Join' },
    ],
  },
  '/solo-tournaments': {
    key: 'solo-tournaments',
    path: '/solo-tournaments',
    title: 'Free Fire India Solo Tournaments | Custom Rooms | JK ESPORTS',
    description:
      'Compete in daily Free Fire India Solo tournament custom rooms on JK ESPORTS. Choose Per-Kill or Top 1, Top 2 & Top 3 prize rooms with verified solo payouts.',
    keywords:
      'Free Fire India Solo tournament, Free Fire India custom room, Daily Free Fire tournaments, JK ESPORTS',
    h1: 'Free Fire India Solo Tournaments',
    robots: 'index, follow',
    priority: '0.9',
    changefreq: 'daily',
    crawlerSummary:
      'Join 48-player Free Fire India Solo custom rooms on JK ESPORTS. Play individually in Per-Kill matches or win Top 1, Top 2, and Top 3 rank prizes.',
    internalLinks: [
      { href: '/duo-tournaments', label: 'Duo Tournaments' },
      { href: '/squad-tournaments', label: 'Squad Tournaments' },
      { href: '/per-kill-matches', label: 'Per Kill Matches' },
      { href: '/how-to-join', label: 'How to Join' },
    ],
  },
  '/duo-tournaments': {
    key: 'duo-tournaments',
    path: '/duo-tournaments',
    title: 'Free Fire India Duo Tournaments | 2-Player Rooms | JK ESPORTS',
    description:
      'Register your 2-player team for Free Fire India Duo tournament custom rooms on JK ESPORTS. Compete across 24 teams in IST for verified prizes.',
    keywords:
      'Free Fire India Duo tournament, Free Fire India tournaments, Free Fire India custom room, JK ESPORTS',
    h1: 'Free Fire India Duo Tournaments',
    robots: 'index, follow',
    priority: '0.9',
    changefreq: 'daily',
    crawlerSummary:
      'Team up with a partner in 24-team (48 slots) Free Fire India Duo custom rooms. Book 1 or 2 slots per player and compete in Per-Kill or Top Prize formats.',
    internalLinks: [
      { href: '/solo-tournaments', label: 'Solo Tournaments' },
      { href: '/squad-tournaments', label: 'Squad Tournaments' },
      { href: '/leaderboard', label: 'Leaderboard' },
      { href: '/how-to-join', label: 'How to Join' },
    ],
  },
  '/squad-tournaments': {
    key: 'squad-tournaments',
    path: '/squad-tournaments',
    title: 'Free Fire India Squad Tournaments | 4-Player Rooms | JK ESPORTS',
    description:
      'Enter 4-player Free Fire India Squad tournament custom rooms on JK ESPORTS. Book up to 4 squad slots and compete against 12 teams for Top 1 Booyah or Per-Kill payouts.',
    keywords:
      'Free Fire India Squad tournament, Free Fire tournament website India, Online gaming tournaments India, JK ESPORTS',
    h1: 'Free Fire India Squad Tournaments',
    robots: 'index, follow',
    priority: '0.9',
    changefreq: 'daily',
    crawlerSummary:
      'Lead your 4-player roster in 12-team (48 slots) Free Fire India Squad custom room competitions every evening in IST on JK ESPORTS.',
    internalLinks: [
      { href: '/solo-tournaments', label: 'Solo Tournaments' },
      { href: '/duo-tournaments', label: 'Duo Tournaments' },
      { href: '/tournament-results', label: 'Tournament Results' },
      { href: '/how-to-join', label: 'How to Join' },
    ],
  },
  '/per-kill-matches': {
    key: 'per-kill-matches',
    path: '/per-kill-matches',
    title: 'Free Fire India Per Kill Matches | Earn Per Verified Kill | JK ESPORTS',
    description:
      'Play Free Fire India per kill match custom rooms on JK ESPORTS. Every verified elimination earns instant ₹ INR rewards multiplied by the room per-kill rate.',
    keywords:
      'Free Fire India per kill match, Free Fire India tournaments, Online gaming tournaments India, JK ESPORTS',
    h1: 'Free Fire India Per Kill Matches',
    robots: 'index, follow',
    priority: '0.9',
    changefreq: 'daily',
    crawlerSummary:
      'In JK ESPORTS Per Kill matches, your final reward equals verified kills multiplied by the room per-kill rate (₹20, ₹40, or custom). Ideal for aggressive rushers.',
    internalLinks: [
      { href: '/free-fire-india-tournaments', label: 'All Tournaments' },
      { href: '/solo-tournaments', label: 'Solo Tournaments' },
      { href: '/leaderboard', label: 'Leaderboard' },
      { href: '/how-to-join', label: 'How to Join' },
    ],
  },
  '/tournament-results': {
    key: 'tournament-results',
    path: '/tournament-results',
    title: 'Free Fire India Tournament Results & Verified Winners | JK ESPORTS',
    description:
      'Check official Free Fire tournament results and verified Booyah & Per-Kill payouts from completed custom rooms on JK ESPORTS.',
    keywords:
      'Free Fire tournament results, Free Fire India competition, JK ESPORTS winners, Free Fire India leaderboard',
    h1: 'Free Fire India Tournament Results',
    robots: 'index, follow',
    priority: '0.8',
    changefreq: 'daily',
    crawlerSummary:
      'Transparent record of completed Free Fire India custom room matches and admin-verified ₹ INR payouts on JK ESPORTS.',
    internalLinks: [
      { href: '/leaderboard', label: 'Leaderboard' },
      { href: '/free-fire-india-tournaments', label: 'Upcoming Tournaments' },
      { href: '/blog/how-free-fire-tournament-leaderboards-work', label: 'How Results Work' },
    ],
  },
  '/leaderboard': {
    key: 'leaderboard',
    path: '/leaderboard',
    title: 'Free Fire India Leaderboard & Top Earners | JK ESPORTS',
    description:
      'View the verified Free Fire India leaderboard on JK ESPORTS featuring top-performing Solo, Duo and Squad players ranked by verified tournament winnings.',
    keywords:
      'Free Fire India leaderboard, Free Fire tournament results, Free Fire India tournaments, JK ESPORTS',
    h1: 'Free Fire India Tournament Leaderboard',
    robots: 'index, follow',
    priority: '0.8',
    changefreq: 'daily',
    crawlerSummary:
      'Live player standings compiled strictly from verified JK ESPORTS Free Fire India custom room results—no simulated or placeholder stats.',
    internalLinks: [
      { href: '/tournament-results', label: 'Tournament Results' },
      { href: '/free-fire-india-tournaments', label: 'Join Next Match' },
      { href: '/blog/how-free-fire-tournament-leaderboards-work', label: 'How Leaderboards Work' },
    ],
  },
  '/how-to-join': {
    key: 'how-to-join',
    path: '/how-to-join',
    title: 'How to Join Free Fire India Tournaments on JK ESPORTS (Step-by-Step)',
    description:
      'Complete guide to Free Fire tournament registration India on JK ESPORTS: account setup, Free Fire UID, UPI deposit, slot booking & Room ID unlock in IST.',
    keywords:
      'Free Fire tournament registration India, how to join Free Fire India tournaments, Free Fire India custom room, JK ESPORTS',
    h1: 'How to Join Free Fire India Tournaments',
    robots: 'index, follow',
    priority: '0.9',
    changefreq: 'weekly',
    crawlerSummary:
      'Simple 4-step guide (in English & Hinglish) to registering on JK ESPORTS, verifying your Free Fire UID (Level 30+), adding ₹ balance via UPI, and unlocking Custom Room IDs.',
    internalLinks: [
      { href: '/free-fire-india-tournaments', label: 'Browse Open Matches' },
      { href: '/refund-policy', label: 'Refund Policy' },
      { href: '/terms-and-conditions', label: 'Tournament Rules & Terms' },
      { href: '/contact-us', label: 'Contact Support' },
    ],
  },
  '/about-us': {
    key: 'about-us',
    path: '/about-us',
    title: 'About Us | JK ESPORTS Independent Free Fire India Platform',
    description:
      'Learn about JK ESPORTS, an independent Indian Free Fire India custom room tournament platform focused on fair play, verified results and transparent ₹ INR wallet payouts.',
    keywords:
      'About JK ESPORTS, Free Fire tournament website India, Online gaming tournaments India, Free Fire India',
    h1: 'About JK ESPORTS',
    robots: 'index, follow',
    priority: '0.7',
    changefreq: 'monthly',
    crawlerSummary:
      'JK ESPORTS is an independent community tournament organizer built for Indian Free Fire players, operating 12 daily custom room slots in IST with Level 30+ checks and transparent ₹ INR ledgers.',
    internalLinks: [
      { href: '/how-to-join', label: 'How to Join' },
      { href: '/contact-us', label: 'Contact Us' },
      { href: '/privacy-policy', label: 'Privacy Policy' },
      { href: '/terms-and-conditions', label: 'Terms & Conditions' },
      { href: '/refund-policy', label: 'Refund Policy' },
    ],
  },
  '/contact-us': {
    key: 'contact-us',
    path: '/contact-us',
    title: 'Contact Us & Player Support | JK ESPORTS India',
    description:
      'Contact JK ESPORTS player support on WhatsApp (+91 91497 99368) or email for Free Fire India custom room queries, UPI deposit UTR checks and anti-cheat reports.',
    keywords:
      'JK ESPORTS contact, Free Fire India tournament support, WhatsApp support India',
    h1: 'Contact JK ESPORTS Support',
    robots: 'index, follow',
    priority: '0.7',
    changefreq: 'monthly',
    crawlerSummary:
      'Reach JK ESPORTS tournament moderators via WhatsApp (+91 91497 99368) or Telegram for custom room support, UTR verification, and fair-play reporting.',
    internalLinks: [
      { href: '/how-to-join', label: 'How to Join' },
      { href: '/refund-policy', label: 'Refund Policy' },
      { href: '/about-us', label: 'About Us' },
    ],
  },
  '/privacy-policy': {
    key: 'privacy-policy',
    path: '/privacy-policy',
    title: 'Privacy Policy | JK ESPORTS Free Fire India Tournaments',
    description:
      'Read how JK ESPORTS collects, protects and uses your display name, Free Fire UID, mobile number, UPI ID and payment UTR records.',
    keywords: 'JK ESPORTS privacy policy, Free Fire India tournament website privacy',
    h1: 'Privacy Policy',
    robots: 'index, follow',
    priority: '0.5',
    changefreq: 'monthly',
    crawlerSummary:
      'Transparent privacy policy detailing what player information is collected on JK ESPORTS, why UID/UPI details are needed for payouts, and how data is kept private.',
    internalLinks: [
      { href: '/terms-and-conditions', label: 'Terms and Conditions' },
      { href: '/refund-policy', label: 'Refund Policy' },
      { href: '/contact-us', label: 'Contact Us' },
    ],
  },
  '/terms-and-conditions': {
    key: 'terms-and-conditions',
    path: '/terms-and-conditions',
    title: 'Terms & Conditions and Tournament Rules | JK ESPORTS',
    description:
      'Official JK ESPORTS terms and conditions covering Level 30+ Free Fire account rules, anti-cheat bans, Room ID discipline, entry fees and prize payouts.',
    keywords:
      'JK ESPORTS terms and conditions, Free Fire India tournament rules, anti-cheat policy',
    h1: 'Terms, Conditions & Tournament Rules',
    robots: 'index, follow',
    priority: '0.6',
    changefreq: 'monthly',
    crawlerSummary:
      'Mandatory terms governing participation in JK ESPORTS Free Fire India custom room competitions, including eligibility, fair play, wallet currency, and non-affiliation notice.',
    internalLinks: [
      { href: '/refund-policy', label: 'Refund Policy' },
      { href: '/privacy-policy', label: 'Privacy Policy' },
      { href: '/how-to-join', label: 'How to Join' },
    ],
  },
  '/refund-policy': {
    key: 'refund-policy',
    path: '/refund-policy',
    title: 'Refund & Cancellation Policy | JK ESPORTS',
    description:
      'Understand JK ESPORTS tournament refund rules: instant automatic ₹ INR refunds on cancelled rooms vs strict no-refund policy for hacking, teaming or sub-Level 30 accounts.',
    keywords:
      'JK ESPORTS refund policy, Free Fire tournament cancellation refund India',
    h1: 'Refund & Cancellation Policy',
    robots: 'index, follow',
    priority: '0.6',
    changefreq: 'monthly',
    crawlerSummary:
      'Clear explanation of when match entry fees (₹) are automatically refunded to your wallet and when rule violations forfeit entry fees.',
    internalLinks: [
      { href: '/terms-and-conditions', label: 'Terms & Conditions' },
      { href: '/contact-us', label: 'Contact Support' },
      { href: '/how-to-join', label: 'How to Join' },
    ],
  },
  '/blog': {
    key: 'blog',
    path: '/blog',
    title: 'Free Fire India Esports Blog, Rules & Pro Guides | JK ESPORTS',
    description:
      'Original Free Fire India tournament guides on JK ESPORTS: how to join custom rooms, Solo vs Duo vs Squad strategies, tournament rules, gameplay skills & leaderboards.',
    keywords:
      'Free Fire India blog, Free Fire India tournaments guide, Free Fire India custom room guide, JK ESPORTS',
    h1: 'JK ESPORTS Free Fire India Guides & Blog',
    robots: 'index, follow',
    priority: '0.8',
    changefreq: 'weekly',
    crawlerSummary:
      'Read six original guides for Indian Free Fire players covering tournament registration, Solo/Duo/Squad strategy, custom room workflow, anti-cheat rules, skills, and leaderboards.',
    internalLinks: BLOG_ARTICLES_META.map((a) => ({ href: a.path, label: a.title })),
  },
  // Compatibility aliases & Private routes
  '/wallet': {
    key: 'wallet',
    path: '/wallet',
    title: 'Wallet & Add Funds — JK ESPORTS',
    description: 'Manage your ₹ INR wallet balance, Razorpay Static QR deposits, and UPI withdrawals on JK ESPORTS.',
    keywords: 'Wallet, JK ESPORTS',
    h1: 'Wallet',
    robots: 'noindex, nofollow',
    crawlerSummary: 'Private player wallet dashboard.',
    internalLinks: [{ href: '/', label: 'Home' }],
  },
  '/my-matches': {
    key: 'my-matches',
    path: '/my-matches',
    title: 'My Matches & Room ID — JK ESPORTS',
    description: 'View booked custom room credentials and personal match history.',
    keywords: 'My Matches, JK ESPORTS',
    h1: 'My Matches',
    robots: 'noindex, nofollow',
    crawlerSummary: 'Private player match bookings dashboard.',
    internalLinks: [{ href: '/free-fire-india-tournaments', label: 'Tournaments' }],
  },
  '/profile': {
    key: 'profile',
    path: '/profile',
    title: 'Player Profile — JK ESPORTS',
    description: 'Manage your Free Fire UID, mobile number, and payout UPI ID.',
    keywords: 'Player Profile, JK ESPORTS',
    h1: 'Player Profile',
    robots: 'noindex, nofollow',
    crawlerSummary: 'Private player profile settings.',
    internalLinks: [{ href: '/', label: 'Home' }],
  },
  '/admin': {
    key: 'admin',
    path: '/admin',
    title: 'Console — JK ESPORTS',
    description: 'Private management console.',
    keywords: 'JK ESPORTS',
    h1: 'Management Console',
    robots: 'noindex, nofollow',
    crawlerSummary: 'Restricted administrative console.',
    internalLinks: [],
  },
};

export function normalizePathname(rawPath: string): string {
  const withoutQuery = (rawPath.split('?')[0].split('#')[0] || '/').trim();
  const collapsed = withoutQuery.replace(/\/{2,}/g, '/');
  const trimmed =
    collapsed.length > 1 ? collapsed.replace(/\/+$/, '').toLowerCase() : collapsed.toLowerCase();
  const safe = trimmed || '/';
  if (safe === '/index.html' || safe === '/index.htm' || safe === '/default.html') {
    return '/';
  }
  return safe;
}

export function resolveSeoRoute(rawPath: string): {
  config: SeoPageConfig;
  blogArticle?: BlogArticleMeta;
  isNotFound: boolean;
} {
  const normalized = normalizePathname(rawPath);

  if (SEO_PAGES[normalized]) {
    return { config: SEO_PAGES[normalized], isNotFound: false };
  }

  // Legacy path compatibility redirects/mappings so zero links ever 404
  if (normalized === '/home') {
    return { config: SEO_PAGES['/'], isNotFound: false };
  }
  if (normalized === '/matches') {
    return { config: SEO_PAGES['/free-fire-india-tournaments'], isNotFound: false };
  }
  if (normalized === '/rules') {
    return { config: SEO_PAGES['/terms-and-conditions'], isNotFound: false };
  }
  if (normalized === '/support') {
    return { config: SEO_PAGES['/contact-us'], isNotFound: false };
  }
  if (normalized === '/about') {
    return { config: SEO_PAGES['/about-us'], isNotFound: false };
  }

  if (normalized.startsWith('/blog/')) {
    const slug = normalized.slice('/blog/'.length);
    const article = BLOG_ARTICLES_META.find((b) => b.slug === slug);
    if (article) {
      return {
        isNotFound: false,
        blogArticle: article,
        config: {
          key: 'blog-post',
          path: article.path,
          title: article.seoTitle,
          description: article.description,
          keywords: article.keywords,
          h1: article.title,
          robots: 'index, follow',
          priority: '0.7',
          changefreq: 'monthly',
          ogType: 'article',
          crawlerSummary: `${article.title} — ${article.description}`,
          internalLinks: [
            { href: '/blog', label: 'All Articles' },
            { href: '/free-fire-india-tournaments', label: 'Browse Free Fire India Tournaments' },
            { href: '/how-to-join', label: 'How to Join' },
          ],
        },
      };
    }
  }

  return {
    isNotFound: true,
    config: {
      key: 'not-found',
      path: normalized,
      title: 'Page Not Found (404) | JK ESPORTS',
      description: 'The requested JK ESPORTS page was not found. Browse Free Fire India tournaments, results and guides.',
      keywords: 'JK ESPORTS, Free Fire India tournaments',
      h1: '404 — Page Not Found',
      robots: 'noindex, follow',
      crawlerSummary: 'The requested URL could not be found on JK ESPORTS.',
      internalLinks: [
        { href: '/', label: 'Back to Home' },
        { href: '/free-fire-india-tournaments', label: 'Free Fire India Tournaments' },
        { href: '/blog', label: 'Read Guides & Blog' },
      ],
    },
  };
}

export function getAllIndexableEntries(): Array<{
  path: string;
  priority: string;
  changefreq: string;
  lastmod: string;
}> {
  const today = '2026-12-15';
  const seen = new Set<string>();
  const list: Array<{ path: string; priority: string; changefreq: string; lastmod: string }> = [];

  for (const cfg of Object.values(SEO_PAGES)) {
    if (cfg.robots === 'index, follow' && !seen.has(cfg.path)) {
      seen.add(cfg.path);
      list.push({
        path: cfg.path,
        priority: cfg.priority || '0.7',
        changefreq: cfg.changefreq || 'weekly',
        lastmod: today,
      });
    }
  }

  for (const article of BLOG_ARTICLES_META) {
    if (!seen.has(article.path)) {
      seen.add(article.path);
      list.push({
        path: article.path,
        priority: '0.7',
        changefreq: 'monthly',
        lastmod: article.updatedIso,
      });
    }
  }

  return list;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function normalizeHttpsOrigin(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return DEFAULT_PUBLIC_ORIGIN;
  if (/^http:\/\//i.test(trimmed)) {
    return trimmed.replace(/^http:\/\//i, 'https://');
  }
  if (!/^https:\/\//i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

export function buildSitemapXml(baseUrl: string): string {
  const cleanOrigin = normalizeHttpsOrigin(baseUrl);
  const entries = getAllIndexableEntries();
  const urls = entries
    .map((item) => {
      const normalizedPath = item.path.startsWith('/') ? item.path : `/${item.path}`;
      const loc = escapeXml(`${cleanOrigin}${normalizedPath}`);
      return `  <url>
    <loc>${loc}</loc>
    <lastmod>${escapeXml(item.lastmod)}</lastmod>
    <changefreq>${escapeXml(item.changefreq)}</changefreq>
    <priority>${escapeXml(item.priority)}</priority>
  </url>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;
}

export function buildRobotsTxt(baseUrl: string): string {
  const cleanOrigin = normalizeHttpsOrigin(baseUrl);
  return `User-agent: Googlebot
Allow: /
Allow: /favicon.ico
Allow: /favicon.png
Allow: /apple-touch-icon.png
Allow: /pwa-192x192.png
Allow: /pwa-512x512.png
Disallow: /admin
Disallow: /wallet
Disallow: /my-matches
Disallow: /profile
Disallow: /api/

User-agent: Googlebot-Image
Allow: /
Allow: /favicon.ico
Allow: /favicon.png
Allow: /apple-touch-icon.png
Allow: /pwa-192x192.png
Allow: /pwa-512x512.png
Disallow: /api/

User-agent: *
Allow: /
Disallow: /admin
Disallow: /wallet
Disallow: /my-matches
Disallow: /profile
Disallow: /api/

Sitemap: ${cleanOrigin}/sitemap.xml
`;
}

export function buildRouteJsonLd(
  config: SeoPageConfig,
  _origin: string,
  blogArticle?: BlogArticleMeta
): string {
  const cleanOrigin = DEFAULT_PUBLIC_ORIGIN;
  const pageUrl = `${cleanOrigin}${config.path}`;

  const graph: Array<Record<string, unknown>> = [
    {
      '@type': 'WebSite',
      '@id': `${cleanOrigin}/#website`,
      name: 'JK ESPORTS',
      url: cleanOrigin,
      inLanguage: 'en-IN',
      description:
        "India's competitive Free Fire MAX esports tournament platform for Solo, Duo, Squad and Per-Kill custom room matches.",
    },
    {
      '@type': 'SportsOrganization',
      '@id': `${cleanOrigin}/#organization`,
      name: 'JK ESPORTS',
      url: cleanOrigin,
      logo: {
        '@type': 'ImageObject',
        url: `${cleanOrigin}/pwa-512x512.png`,
      },
      sport: 'Free Fire MAX Esports',
      areaServed: [
        {
          '@type': 'Country',
          name: 'India',
        },
        {
          '@type': 'AdministrativeArea',
          name: 'Jammu and Kashmir',
        },
      ],
      contactPoint: {
        '@type': 'ContactPoint',
        contactType: 'customer support',
        telephone: '+91-9149799368',
        availableLanguage: ['English', 'Hindi'],
      },
    },
    {
      '@type': 'WebPage',
      '@id': pageUrl,
      url: pageUrl,
      name: config.title,
      description: config.description,
      inLanguage: 'en-IN',
    },
  ];

  if (config.path !== '/') {
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Home',
          item: `${cleanOrigin}/`,
        },
        ...(blogArticle
          ? [
              {
                '@type': 'ListItem',
                position: 2,
                name: 'Blog',
                item: `${cleanOrigin}/blog`,
              },
              {
                '@type': 'ListItem',
                position: 3,
                name: blogArticle.title,
                item: pageUrl,
              },
            ]
          : [
              {
                '@type': 'ListItem',
                position: 2,
                name: config.h1,
                item: pageUrl,
              },
            ]),
      ],
    });
  }

  if (config.key === 'home' || config.key === 'how-to-join' || config.key === 'contact-us') {
    graph.push({
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: 'How do I join a Free Fire India custom room on JK ESPORTS?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Sign in on JK ESPORTS, save your Free Fire UID (Level 30+) and mobile number, add ₹ balance via UPI, and join any Solo, Duo or Squad match. Room ID & Password unlock 10 minutes before match time (IST).',
          },
        },
        {
          '@type': 'Question',
          name: 'Is JK ESPORTS an official Garena website?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'No. JK ESPORTS is an independent Free Fire India community tournament platform and is not affiliated with or endorsed by Garena.',
          },
        },
        {
          '@type': 'Question',
          name: 'How long does UPI deposit verification take?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Manual UPI deposits using your 12-digit UTR number are verified and credited within 10 to 30 minutes.',
          },
        },
      ],
    });
  }

  if (blogArticle) {
    graph.push({
      '@type': 'BlogPosting',
      headline: blogArticle.title,
      description: blogArticle.description,
      datePublished: blogArticle.publishedIso,
      dateModified: blogArticle.updatedIso,
      inLanguage: 'en-IN',
      mainEntityOfPage: pageUrl,
      author: {
        '@type': 'Organization',
        name: 'JK ESPORTS Editorial Team',
      },
      publisher: {
        '@type': 'Organization',
        name: 'JK ESPORTS',
      },
    });
  }

  return JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': graph,
  });
}

export function buildCrawlerPreRenderHtml(
  config: SeoPageConfig,
  blogArticle?: BlogArticleMeta
): string {
  if (config.robots === 'noindex, nofollow') {
    return '<main id="ssr-seo-fallback"><h1>JK ESPORTS</h1></main>';
  }
  const linksHtml = config.internalLinks
    .map((l) => `<a href="${l.href}">${l.label}</a>`)
    .join(' | ');
  return `<main id="ssr-seo-fallback" style="max-width:960px;margin:0 auto;padding:24px;color:#f4f4f5;font-family:sans-serif">
  <h1>${config.h1}</h1>
  <p>${config.description}</p>
  <p>${config.crawlerSummary}</p>
  ${blogArticle ? `<p>Category: ${blogArticle.category} · Updated: ${blogArticle.updatedIso}</p>` : ''}
  <nav aria-label="SEO Internal Links">${linksHtml}</nav>
  <p><small>JK ESPORTS is an independent Free Fire India tournament platform and is not an official Garena website.</small></p>
</main>`;
}
