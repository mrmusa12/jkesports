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
  | 'tournament-detail'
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
  'Free Fire India tournament',
  'Free Fire tournament India',
  'Free Fire esports India',
  'Free Fire India competitions',
  'Online Free Fire tournaments',
  'Free Fire solo tournament',
  'Free Fire duo tournament',
  'Free Fire squad tournament',
  'Free Fire custom room tournament',
  'Free Fire paid tournament',
  'Free Fire per kill tournament',
  'Free Fire tournament today',
  'Free Fire tournament registration',
  'Free Fire leaderboard India',
  'Free Fire tournament results',
  'Free Fire tournament Kashmir',
  'Free Fire tournament Jammu',
  'Free Fire tournament Jammu Kashmir',
  'Free Fire custom room Kashmir',
  'JK ESPORTS',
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
    seoTitle: 'How to Join Free Fire India Tournaments | JK ESPORTS',
    description:
      'Step-by-step Free Fire tournament registration guide for India. Create an account, verify your Level 30+ UID, manage your ₹ INR wallet & join custom rooms on JK ESPORTS.',
    keywords:
      'Free Fire tournament registration, how to join Free Fire India tournaments, Free Fire custom room tournament, JK ESPORTS',
    publishedIso: '2026-12-01',
    updatedIso: '2026-12-15',
    readTime: '6 min read',
    category: 'Beginner Guide',
  },
  {
    slug: 'how-free-fire-india-custom-room-matches-work',
    path: '/blog/how-free-fire-india-custom-room-matches-work',
    title: 'Free Fire India Custom Room Tournament Guide',
    seoTitle: 'Free Fire India Custom Room Tournament Guide (IST) | JK ESPORTS',
    description:
      'Complete Free Fire India custom room tournament guide: 17-match daily IST lineup across Bermuda Classic, Lone Wolf & Clash Squad, 10-minute Room ID unlock & verified payouts.',
    keywords:
      'Free Fire custom room tournament, Free Fire India competitions, Free Fire tournament today, JK ESPORTS custom room',
    publishedIso: '2026-12-03',
    updatedIso: '2026-12-15',
    readTime: '6 min read',
    category: 'Custom Rooms',
  },
  {
    slug: 'solo-vs-duo-vs-squad-free-fire-india',
    path: '/blog/solo-vs-duo-vs-squad-free-fire-india',
    title: 'Solo vs Duo vs Squad Tournament Differences',
    seoTitle: 'Solo vs Duo vs Squad Free Fire Tournament Differences | JK ESPORTS',
    description:
      'Compare Free Fire solo tournament, duo tournament and squad tournament formats: slot sizes, team strategy, entry fees in ₹ INR and Top 1/2/3 vs Per-Kill prizes.',
    keywords:
      'Free Fire solo tournament, Free Fire duo tournament, Free Fire squad tournament, Free Fire India tournament',
    publishedIso: '2026-12-02',
    updatedIso: '2026-12-15',
    readTime: '6 min read',
    category: 'Formats & Strategy',
  },
  {
    slug: 'how-per-kill-tournaments-work',
    path: '/blog/how-per-kill-tournaments-work',
    title: 'How Per Kill Tournaments Work',
    seoTitle: 'How Free Fire Per Kill Tournaments Work in India | JK ESPORTS',
    description:
      'Learn how Free Fire per kill tournament payouts work on JK ESPORTS. Earn ₹20 or ₹40 for every verified kill on ₹30 and ₹60 entry custom rooms in India.',
    keywords:
      'Free Fire per kill tournament, Free Fire paid tournament, Online Free Fire tournaments, JK ESPORTS per kill',
    publishedIso: '2026-12-10',
    updatedIso: '2026-12-15',
    readTime: '5 min read',
    category: 'Prize Formats',
  },
  {
    slug: 'free-fire-india-tournament-rules-and-guidelines',
    path: '/blog/free-fire-india-tournament-rules-and-guidelines',
    title: 'Free Fire Tournament Rules and Fair Play',
    seoTitle: 'Free Fire Tournament Rules & Fair Play Policy | JK ESPORTS',
    description:
      'Official Free Fire tournament rules and fair play guide on JK ESPORTS: Level 30+ UID check, anti-cheat ban rules, no teaming policy and refund eligibility.',
    keywords:
      'Free Fire tournament rules, Free Fire esports India fair play, anti-cheat policy, Level 30 verification, JK ESPORTS',
    publishedIso: '2026-12-04',
    updatedIso: '2026-12-15',
    readTime: '6 min read',
    category: 'Rules & Fair Play',
  },
  {
    slug: 'how-free-fire-tournament-leaderboards-work',
    path: '/blog/how-free-fire-tournament-leaderboards-work',
    title: 'Understanding Tournament Leaderboards',
    seoTitle: 'Understanding Free Fire Tournament Leaderboards | JK ESPORTS',
    description:
      'Understand the Free Fire leaderboard India rankings on JK ESPORTS: verified kills tracking, 10-match unlock progress, 90-day Championship standings and audit checks.',
    keywords:
      'Free Fire leaderboard India, Free Fire tournament results, Free Fire India tournament, JK ESPORTS leaderboard',
    publishedIso: '2026-12-06',
    updatedIso: '2026-12-15',
    readTime: '5 min read',
    category: 'Rankings & Results',
  },
  {
    slug: 'tips-to-improve-your-free-fire-gaming-skills',
    path: '/blog/tips-to-improve-your-free-fire-gaming-skills',
    title: 'Free Fire India Competitive Gameplay Tips',
    seoTitle: 'Free Fire India Competitive Gameplay Tips for Custom Rooms | JK ESPORTS',
    description:
      'Practical aim consistency, gloo wall placement, Bermuda rotation and utility timing tips to win more Free Fire India custom room tournaments.',
    keywords:
      'Free Fire India competitions, Free Fire India tournament, custom room gameplay tips, Free Fire esports India',
    publishedIso: '2026-12-05',
    updatedIso: '2026-12-15',
    readTime: '7 min read',
    category: 'Pro Gameplay',
  },
  {
    slug: 'how-tournament-prize-distribution-works',
    path: '/blog/how-tournament-prize-distribution-works',
    title: 'How Tournament Prize Distribution Works',
    seoTitle: 'How Free Fire Tournament Prize Distribution Works (₹ INR) | JK ESPORTS',
    description:
      'Transparent breakdown of JK ESPORTS ₹ INR prize distribution across Top 1/2/3 rank matches, Per-Kill rooms, verification timelines and UPI withdrawals from ₹101.',
    keywords:
      'Free Fire paid tournament, Free Fire tournament prize pool India, UPI withdrawal Free Fire tournament, JK ESPORTS',
    publishedIso: '2026-12-11',
    updatedIso: '2026-12-15',
    readTime: '5 min read',
    category: 'Prize Formats',
  },
  {
    slug: 'free-fire-tournament-results-and-match-reports',
    path: '/blog/free-fire-tournament-results-and-match-reports',
    title: 'Free Fire Tournament Results and Match Reports',
    seoTitle: 'Free Fire Tournament Results & Match Reports Guide | JK ESPORTS',
    description:
      'See how JK ESPORTS publishes verified Free Fire tournament results, kill counts, Booyah summaries and transparent historical match archives without fake stats.',
    keywords:
      'Free Fire tournament results, Free Fire leaderboard India, verified custom room winners, JK ESPORTS',
    publishedIso: '2026-12-12',
    updatedIso: '2026-12-15',
    readTime: '5 min read',
    category: 'Rankings & Results',
  },
  {
    slug: 'jammu-and-kashmir-free-fire-esports-community',
    path: '/blog/jammu-and-kashmir-free-fire-esports-community',
    title: 'Jammu & Kashmir Free Fire Esports Community',
    seoTitle: 'Jammu & Kashmir Free Fire Esports Community & Rooms | JK ESPORTS',
    description:
      'Discover how players across Srinagar, Jammu, Baramulla, Anantnag & all of J&K compete in fair daily Free Fire custom room Kashmir tournaments in IST on JK ESPORTS.',
    keywords:
      'Free Fire tournament Kashmir, Free Fire tournament Jammu, Free Fire tournament Jammu Kashmir, Free Fire custom room Kashmir',
    publishedIso: '2026-12-13',
    updatedIso: '2026-12-15',
    readTime: '6 min read',
    category: 'Regional Spotlight',
  },
];

export const SEO_PAGES: Record<string, SeoPageConfig> = {
  '/': {
    key: 'home',
    path: '/',
    title: 'JK ESPORTS – Daily Free Fire India Custom Rooms in IST',
    description:
      'Play daily Free Fire India custom rooms on JK ESPORTS across India & Jammu & Kashmir. ₹ INR wallet payouts, verified match results, and fair Level 30+ lobbies.',
    keywords: CORE_KEYWORDS,
    h1: 'Play Daily Free Fire India Custom Rooms in J&K & Pan-India',
    robots: 'index, follow',
    priority: '1.0',
    changefreq: 'daily',
    ogType: 'website',
    crawlerSummary:
      'JK ESPORTS is an independent Free Fire India esports tournament platform serving India and Jammu & Kashmir. Join daily Solo, Duo, Squad and Per-Kill custom rooms in IST with transparent ₹ INR wallet payouts, verified tournament results, and live player leaderboards.',
    internalLinks: [
      { href: '/free-fire-india-tournaments', label: 'Daily Schedule & Rules Hub' },
      { href: '/solo-tournaments', label: 'Solo Tournaments' },
      { href: '/duo-tournaments', label: 'Duo Tournaments' },
      { href: '/squad-tournaments', label: 'Squad Tournaments' },
      { href: '/per-kill-matches', label: 'Per Kill Matches' },
      { href: '/tournament-results', label: 'Tournament Results' },
      { href: '/leaderboard', label: 'Leaderboard India' },
      { href: '/how-to-join', label: 'How to Join' },
      { href: '/blog', label: 'Esports Blog & Guides' },
      { href: '/rules', label: 'Rules & Fair Play' },
      { href: '/about-us', label: 'About JK ESPORTS' },
      { href: '/contact-us', label: 'Contact Support' },
    ],
  },
  '/free-fire-india-tournaments': {
    key: 'free-fire-india-tournaments',
    path: '/free-fire-india-tournaments',
    title: 'Free Fire India Tournament Schedule & Entry Rules | JK ESPORTS',
    description:
      'Browse the complete 17-match daily IST Free Fire India lineup on JK ESPORTS. Compare Bermuda Classic (Per Kill & Top Prize), Lone Wolf (1v1/2v2) & Clash Squad Headshot Only (4v4).',
    keywords:
      'Free Fire tournament schedule IST, Free Fire tournament registration, Free Fire India tournaments hub, Free Fire custom room rules, JK ESPORTS',
    h1: 'Free Fire India Tournament Schedule & Entry Rules',
    robots: 'index, follow',
    priority: '0.9',
    changefreq: 'daily',
    crawlerSummary:
      'Explore the full daily IST schedule for online Free Fire India tournaments on JK ESPORTS. Filter Solo, Duo, Squad, Per-Kill, and Top 1/2/3 rooms with clear entry fees and eligibility rules.',
    internalLinks: [
      { href: '/solo-tournaments', label: 'Solo Tournaments' },
      { href: '/duo-tournaments', label: 'Duo Tournaments' },
      { href: '/squad-tournaments', label: 'Squad Tournaments' },
      { href: '/per-kill-matches', label: 'Per Kill Matches' },
      { href: '/how-to-join', label: 'How to Join' },
      { href: '/tournament-results', label: 'Tournament Results' },
    ],
  },
  '/solo-tournaments': {
    key: 'solo-tournaments',
    path: '/solo-tournaments',
    title: 'Free Fire Solo Tournament India | Daily Custom Rooms | JK ESPORTS',
    description:
      'Play daily Free Fire solo tournament custom rooms in India on JK ESPORTS. Compete across 48-player Bermuda lobbies in Per-Kill or Top 1, Top 2 & Top 3 ₹ INR prize rooms.',
    keywords:
      'Free Fire solo tournament, Free Fire custom room tournament, Free Fire India competitions, Free Fire paid tournament, JK ESPORTS',
    h1: 'Free Fire India Solo Tournaments',
    robots: 'index, follow',
    priority: '0.9',
    changefreq: 'daily',
    crawlerSummary:
      'Join 48-player Free Fire India Solo custom rooms on JK ESPORTS. Compete individually in Per-Kill rooms (₹20 or ₹40 per kill) or Top Prize rooms (₹1,000 or ₹2,000 1st place).',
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
    title: 'Free Fire Duo Tournament India | 2-Player Custom Rooms | JK ESPORTS',
    description:
      'Register your 2-player team for daily Free Fire duo tournament custom rooms in India. Compete across 24 teams in IST on JK ESPORTS for verified Top 1/2 & Per-Kill prizes.',
    keywords:
      'Free Fire duo tournament, Free Fire custom room tournament, Free Fire tournament registration, Online Free Fire tournaments, JK ESPORTS',
    h1: 'Free Fire India Duo Tournaments',
    robots: 'index, follow',
    priority: '0.9',
    changefreq: 'daily',
    crawlerSummary:
      'Team up with your partner in 24-team (48 slots) Free Fire India Duo custom rooms. Book 1 or 2 slots per player and compete in Per-Kill or Top Prize formats.',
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
    title: 'Free Fire Squad Tournament India | 4-Player Rooms | JK ESPORTS',
    description:
      'Enter 4-player Free Fire squad tournament custom rooms on JK ESPORTS. Book up to 4 squad slots and compete against 12 Indian squads in IST for up to ₹2,000 Top 1 Booyah prizes.',
    keywords:
      'Free Fire squad tournament, Free Fire esports India, Free Fire India tournament, Free Fire custom room Kashmir, JK ESPORTS',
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
    title: 'Free Fire Per Kill Tournament India | Paid Rooms | JK ESPORTS',
    description:
      'Join Free Fire per kill tournament custom rooms on JK ESPORTS. Earn ₹20 or ₹40 per verified kill across Solo, Duo & Squad paid matches in India with transparent ₹ payouts.',
    keywords:
      'Free Fire per kill tournament, Free Fire paid tournament, Free Fire tournament today, Online Free Fire tournaments, JK ESPORTS',
    h1: 'Free Fire India Per Kill Tournaments',
    robots: 'index, follow',
    priority: '0.9',
    changefreq: 'daily',
    crawlerSummary:
      'In JK ESPORTS Per Kill competitions, your reward equals verified kills multiplied by the room per-kill rate (₹20 or ₹40 per kill). Built for aggressive rushers.',
    internalLinks: [
      { href: '/free-fire-india-tournaments', label: 'All Tournaments' },
      { href: '/solo-tournaments', label: 'Solo Tournaments' },
      { href: '/blog/how-per-kill-tournaments-work', label: 'How Per Kill Works' },
      { href: '/how-to-join', label: 'How to Join' },
    ],
  },
  '/tournament-results': {
    key: 'tournament-results',
    path: '/tournament-results',
    title: 'Free Fire Tournament Results & Verified Winners India | JK ESPORTS',
    description:
      'Check verified Free Fire tournament results, match reports and Booyah or Per-Kill payouts from completed India & Jammu Kashmir custom rooms on JK ESPORTS.',
    keywords:
      'Free Fire tournament results, Free Fire leaderboard India, Free Fire India competitions, JK ESPORTS results',
    h1: 'Free Fire India Tournament Results & Match Reports',
    robots: 'index, follow',
    priority: '0.8',
    changefreq: 'daily',
    crawlerSummary:
      'Transparent record of completed Free Fire India custom room matches and moderator-verified ₹ INR payouts on JK ESPORTS—zero simulated or fabricated winners.',
    internalLinks: [
      { href: '/leaderboard', label: 'Leaderboard India' },
      { href: '/free-fire-india-tournaments', label: 'Upcoming Tournaments' },
      { href: '/blog/free-fire-tournament-results-and-match-reports', label: 'Match Reports Guide' },
    ],
  },
  '/leaderboard': {
    key: 'leaderboard',
    path: '/leaderboard',
    title: 'Free Fire Leaderboard India & Season Standings | JK ESPORTS',
    description:
      'Explore the verified Free Fire leaderboard India standings on JK ESPORTS. Track confirmed kills, completed matches, ₹ INR winnings and the 90-day Championship.',
    keywords:
      'Free Fire leaderboard India, Free Fire tournament results, Free Fire esports India, JK ESPORTS',
    h1: 'Free Fire India Leaderboard',
    robots: 'index, follow',
    priority: '0.8',
    changefreq: 'daily',
    crawlerSummary:
      'Player rankings compiled strictly from verified JK ESPORTS Free Fire India custom room results and seasonal kill standings—never fake or placeholder statistics.',
    internalLinks: [
      { href: '/tournament-results', label: 'Tournament Results' },
      { href: '/free-fire-india-tournaments', label: 'Join Next Match' },
      { href: '/blog/how-free-fire-tournament-leaderboards-work', label: 'How Leaderboards Work' },
    ],
  },
  '/how-to-join': {
    key: 'how-to-join',
    path: '/how-to-join',
    title: 'Free Fire Tournament Registration India (How to Join) | JK ESPORTS',
    description:
      'Complete English + Hinglish Free Fire tournament registration guide on JK ESPORTS: Google login, Free Fire UID (Level 30+), ₹ INR wallet & 10-min Room ID unlock.',
    keywords:
      'Free Fire tournament registration, Free Fire custom room tournament, Free Fire India tournament, how to join JK ESPORTS',
    h1: 'How to Join Free Fire India Tournaments on JK ESPORTS',
    robots: 'index, follow',
    priority: '0.9',
    changefreq: 'weekly',
    crawlerSummary:
      'Clear 4-step registration guide (English + Hinglish) for joining Free Fire India custom room tournaments on JK ESPORTS.',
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
    title: 'About JK ESPORTS | Free Fire Esports India & Jammu Kashmir',
    description:
      'About JK ESPORTS: an independent Free Fire India tournament platform serving India and Jammu & Kashmir with verified custom rooms, Level 30+ checks and ₹ INR payouts.',
    keywords:
      'JK ESPORTS, Free Fire tournament Jammu Kashmir, Free Fire tournament Kashmir, Free Fire esports India',
    h1: 'About JK ESPORTS — India & Jammu & Kashmir Esports Platform',
    robots: 'index, follow',
    priority: '0.7',
    changefreq: 'monthly',
    crawlerSummary:
      'JK ESPORTS is an independent community esports tournament organizer serving Free Fire India players across India and Jammu & Kashmir with structured IST schedules, anti-cheat checks, and ₹ INR wallet transparency.',
    internalLinks: [
      { href: '/how-to-join', label: 'How to Join' },
      { href: '/contact-us', label: 'Contact Us' },
      { href: '/blog/jammu-and-kashmir-free-fire-esports-community', label: 'J&K Esports Community' },
      { href: '/terms-and-conditions', label: 'Rules & Terms' },
      { href: '/refund-policy', label: 'Refund Policy' },
    ],
  },
  '/contact-us': {
    key: 'contact-us',
    path: '/contact-us',
    title: 'Contact JK ESPORTS Support | WhatsApp, Telegram & Email India',
    description:
      'Contact JK ESPORTS player support on WhatsApp (+91 91497 99368), Telegram (@jkesportsindia) or email for custom room queries, UPI payout checks & fair-play reporting.',
    keywords:
      'JK ESPORTS contact, Free Fire tournament support India, Free Fire tournament Jammu support',
    h1: 'Contact JK ESPORTS Support Desk',
    robots: 'index, follow',
    priority: '0.7',
    changefreq: 'monthly',
    crawlerSummary:
      'Official player support channels for JK ESPORTS in India (WhatsApp +91 91497 99368, Telegram @jkesportsindia, and support@jkesports.in) for wallet payout checks, Room ID help, and anti-cheat reports.',
    internalLinks: [
      { href: '/how-to-join', label: 'How to Join' },
      { href: '/refund-policy', label: 'Refund Policy' },
      { href: '/about-us', label: 'About Us' },
    ],
  },
  '/privacy-policy': {
    key: 'privacy-policy',
    path: '/privacy-policy',
    title: 'Privacy Policy | JK ESPORTS Free Fire India',
    description:
      'Read how JK ESPORTS collects, secures and uses your display name, Free Fire UID, mobile number, payout UPI ID and tournament wallet ledger records.',
    keywords: 'JK ESPORTS privacy policy, Free Fire tournament privacy India',
    h1: 'Privacy Policy — JK ESPORTS',
    robots: 'index, follow',
    priority: '0.5',
    changefreq: 'monthly',
    crawlerSummary:
      'Transparent privacy policy explaining what player information JK ESPORTS collects for tournament fairness and UPI payouts, and how player privacy is protected.',
    internalLinks: [
      { href: '/terms-and-conditions', label: 'Terms and Conditions' },
      { href: '/refund-policy', label: 'Refund Policy' },
      { href: '/contact-us', label: 'Contact Us' },
    ],
  },
  '/terms-and-conditions': {
    key: 'terms-and-conditions',
    path: '/terms-and-conditions',
    title: 'Tournament Rules, Fair Play & Terms | JK ESPORTS India',
    description:
      'Official JK ESPORTS tournament rules, anti-cheat policy and terms: Level 30+ Free Fire UID verification, zero-tolerance ban rules, IST room discipline & ₹ INR wallet terms.',
    keywords:
      'Free Fire tournament rules, anti-cheat policy, JK ESPORTS terms and conditions, Free Fire custom room rules',
    h1: 'Tournament Rules, Anti-Cheat Policy & Terms',
    robots: 'index, follow',
    priority: '0.6',
    changefreq: 'monthly',
    crawlerSummary:
      'Official rules and terms governing JK ESPORTS Free Fire India tournaments, including Level 30+ checks, anti-cheat enforcement, ₹ INR payouts, and non-affiliation disclosure.',
    internalLinks: [
      { href: '/refund-policy', label: 'Refund Policy' },
      { href: '/privacy-policy', label: 'Privacy Policy' },
      { href: '/how-to-join', label: 'How to Join' },
    ],
  },
  '/refund-policy': {
    key: 'refund-policy',
    path: '/refund-policy',
    title: 'Refund & Cancellation Policy | JK ESPORTS India',
    description:
      'Learn when ₹ INR match entry fees are automatically refunded on cancelled rooms vs strict no-refund rules for sub-Level 30 accounts, teaming or cheating on JK ESPORTS.',
    keywords:
      'JK ESPORTS refund policy, Free Fire tournament cancellation refund India, wallet refund dispute',
    h1: 'Refund & Cancellation Policy — JK ESPORTS',
    robots: 'index, follow',
    priority: '0.6',
    changefreq: 'monthly',
    crawlerSummary:
      'Clear policy covering automatic wallet refunds for cancelled custom rooms and strict forfeiture rules for Level 30 violations, late arrivals, or cheating.',
    internalLinks: [
      { href: '/terms-and-conditions', label: 'Terms & Conditions' },
      { href: '/contact-us', label: 'Contact Support' },
      { href: '/how-to-join', label: 'How to Join' },
    ],
  },
  '/blog': {
    key: 'blog',
    path: '/blog',
    title: 'Free Fire India Esports Blog, Guides & Rules | JK ESPORTS',
    description:
      'Read 10 original Free Fire India guides on JK ESPORTS: tournament registration, custom rooms, Solo/Duo/Squad & Per Kill formats, fair play rules, results & J&K esports.',
    keywords:
      'Free Fire India esports blog, Free Fire tournament Kashmir guide, Free Fire custom room guide, JK ESPORTS blog',
    h1: 'JK ESPORTS Free Fire India Guides & Esports Blog',
    robots: 'index, follow',
    priority: '0.8',
    changefreq: 'weekly',
    crawlerSummary:
      'Ten original, fact-checked guides for Jammu & Kashmir and nationwide Free Fire India players covering registration, custom room etiquette, formats, Per-Kill strategy, prize distribution, results, and community growth.',
    internalLinks: BLOG_ARTICLES_META.map((a) => ({ href: a.path, label: a.title })),
  },
  // Private / Console routes (never indexed)
  '/wallet': {
    key: 'wallet',
    path: '/wallet',
    title: 'Wallet & UPI Withdrawals — JK ESPORTS',
    description: 'Manage your ₹ INR wallet balance, referral bonuses, and UPI withdrawals on JK ESPORTS.',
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

  // Legacy path compatibility mappings
  if (normalized === '/home') {
    return { config: SEO_PAGES['/'], isNotFound: false };
  }
  if (normalized === '/matches') {
    return { config: SEO_PAGES['/free-fire-india-tournaments'], isNotFound: false };
  }
  if (normalized === '/rules') {
    return { config: SEO_PAGES['/terms-and-conditions'], isNotFound: false };
  }
  if (normalized === '/terms') {
    return { config: SEO_PAGES['/terms-and-conditions'], isNotFound: false };
  }
  if (normalized === '/support' || normalized === '/contact') {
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
            { href: '/blog', label: 'All 10 Esports Guides' },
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
      description:
        'The requested JK ESPORTS page was not found. Browse Free Fire India tournaments, results and esports guides.',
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
  const today = '2026-12-18';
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

export function buildSitemapXml(
  baseUrl: string,
  extraEntries: Array<{
    path: string;
    priority: string;
    changefreq: string;
    lastmod: string;
  }> = []
): string {
  const cleanOrigin = normalizeHttpsOrigin(baseUrl);
  const baseEntries = getAllIndexableEntries();
  const seen = new Set(baseEntries.map((e) => e.path));
  const combined = [...baseEntries];

  for (const extra of extraEntries) {
    const p = extra.path.startsWith('/') ? extra.path : `/${extra.path}`;
    if (!seen.has(p)) {
      seen.add(p);
      combined.push({ ...extra, path: p });
    }
  }

  const urls = combined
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
Allow: /og-banner.jpg
Disallow: /admin
Disallow: /wallet
Disallow: /my-matches
Disallow: /profile
Disallow: /api/
Disallow: /__/

User-agent: Googlebot-Image
Allow: /
Allow: /favicon.ico
Allow: /favicon.png
Allow: /apple-touch-icon.png
Allow: /pwa-192x192.png
Allow: /pwa-512x512.png
Allow: /og-banner.jpg
Disallow: /api/

User-agent: *
Allow: /
Disallow: /admin
Disallow: /wallet
Disallow: /my-matches
Disallow: /profile
Disallow: /api/
Disallow: /__/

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
      alternateName: 'JK ESPORTS India',
      url: cleanOrigin,
      inLanguage: 'en-IN',
      description:
        "Independent Free Fire India esports tournament platform for Solo, Duo, Squad and Per-Kill custom room matches across India and Jammu & Kashmir.",
      publisher: {
        '@id': `${cleanOrigin}/#organization`,
      },
    },
    {
      '@type': ['Organization', 'SportsOrganization'],
      '@id': `${cleanOrigin}/#organization`,
      name: 'JK ESPORTS',
      url: cleanOrigin,
      description:
        'Independent Free Fire India custom room tournament platform serving players in India and Jammu & Kashmir. Not affiliated with Garena.',
      logo: {
        '@type': 'ImageObject',
        url: `${cleanOrigin}/pwa-512x512.png`,
        width: 512,
        height: 512,
      },
      sameAs: ['https://t.me/jkesportsindia'],
      sport: 'Free Fire India Esports',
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
        email: 'support@jkesports.in',
        areaServed: 'IN',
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
      isPartOf: {
        '@id': `${cleanOrigin}/#website`,
      },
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
          name: 'How do I join a Free Fire India tournament on JK ESPORTS?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Sign in with Google on JK ESPORTS, save your Free Fire UID (Level 30+ required) and mobile number in Profile, and join any Solo, Duo or Squad custom room with your ₹ INR wallet balance. Room ID and Password unlock 10 minutes before match time (IST).',
          },
        },
        {
          '@type': 'Question',
          name: 'When do Custom Room ID and Password unlock?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Registered players automatically receive the Custom Room ID and Password inside My Matches exactly 10 minutes before the scheduled IST match start.',
          },
        },
        {
          '@type': 'Question',
          name: 'Are emulators or low-level accounts allowed?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'No. Only mobile players with verified Free Fire India Level 30+ accounts may compete. Emulators, scripts, headshot panels, and Solo teaming result in immediate disqualification without refund.',
          },
        },
        {
          '@type': 'Question',
          name: 'How do wallet balances, UPI withdrawals, and refunds work?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'All entry fees, prize winnings, and withdrawals operate strictly in Indian Rupees (₹ INR). Deposits (₹50–₹1,999) are verified via UPI transfer with UTR check, cancelled rooms refund 100% automatically to your wallet, and winnings from ₹101 can be withdrawn to your saved UPI ID.',
          },
        },
        {
          '@type': 'Question',
          name: 'Can players from Jammu & Kashmir join JK ESPORTS custom rooms?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Yes. JK ESPORTS welcomes eligible Level 30+ mobile players from Jammu, Kashmir, and permitted Indian states to join daily IST custom room matches.',
          },
        },
        {
          '@type': 'Question',
          name: 'Is JK ESPORTS an official Garena website?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'No. JK ESPORTS is an independent Free Fire India tournament platform and is not an official Garena website.',
          },
        },
      ],
    });
  }

  if (
    config.key === 'home' ||
    config.key === 'free-fire-india-tournaments' ||
    config.key === 'solo-tournaments' ||
    config.key === 'duo-tournaments' ||
    config.key === 'squad-tournaments' ||
    config.key === 'per-kill-matches'
  ) {
    const modeTemplates: Array<{
      slug: string;
      name: string;
      description: string;
      price: string;
      startTimeIst: string;
      endTimeIst: string;
    }> =
      config.key === 'solo-tournaments'
        ? [
            {
              slug: 'solo-per-kill',
              name: 'JK ESPORTS Daily Free Fire India Solo Per-Kill Room',
              description:
                '48-player Bermuda Classic Solo custom room. ₹30 entry pays ₹20 per verified kill (Level 30+, mobile only).',
              price: '30',
              startTimeIst: '2026-12-19T06:00:00+05:30',
              endTimeIst: '2026-12-19T07:00:00+05:30',
            },
            {
              slug: 'solo-top-prize',
              name: 'JK ESPORTS Daily Free Fire India Solo Top Prize Room',
              description:
                '48-player Bermuda Classic Solo Top Prize custom room. ₹60 entry with ₹2,000 1st place Booyah prize.',
              price: '60',
              startTimeIst: '2026-12-19T09:00:00+05:30',
              endTimeIst: '2026-12-19T10:00:00+05:30',
            },
          ]
        : config.key === 'duo-tournaments'
        ? [
            {
              slug: 'duo-per-kill',
              name: 'JK ESPORTS Daily Free Fire India Duo Per-Kill Room',
              description:
                '24-team Duo Bermuda Classic custom room. ₹30 per player entry paying ₹20 per verified kill.',
              price: '30',
              startTimeIst: '2026-12-19T12:00:00+05:30',
              endTimeIst: '2026-12-19T13:00:00+05:30',
            },
          ]
        : config.key === 'squad-tournaments'
        ? [
            {
              slug: 'squad-top-prize',
              name: 'JK ESPORTS Daily Free Fire India Squad Top Prize Room',
              description:
                '12-squad evening Bermuda Classic custom room. ₹60 per player entry competing for ₹2,000 Top 1 Booyah prize.',
              price: '60',
              startTimeIst: '2026-12-19T18:00:00+05:30',
              endTimeIst: '2026-12-19T19:00:00+05:30',
            },
          ]
        : [
            {
              slug: 'solo-custom-room',
              name: 'JK ESPORTS Free Fire India Solo Custom Room (IST)',
              description:
                'Daily 48-player Solo Bermuda Classic room in IST. Per-Kill (₹20/kill) and Top Prize formats.',
              price: '30',
              startTimeIst: '2026-12-19T06:00:00+05:30',
              endTimeIst: '2026-12-19T07:00:00+05:30',
            },
            {
              slug: 'squad-custom-room',
              name: 'JK ESPORTS Free Fire India Squad Custom Room (IST)',
              description:
                'Daily 12-team Squad Bermuda Classic room in IST with verified ₹ INR wallet payouts.',
              price: '60',
              startTimeIst: '2026-12-19T18:00:00+05:30',
              endTimeIst: '2026-12-19T19:00:00+05:30',
            },
          ];

    for (const evt of modeTemplates) {
      graph.push({
        '@type': 'SportsEvent',
        '@id': `${cleanOrigin}${config.path === '/' ? '' : config.path}#event-${evt.slug}`,
        name: evt.name,
        description: evt.description,
        sport: 'Free Fire India Esports',
        startDate: evt.startTimeIst,
        endDate: evt.endTimeIst,
        eventAttendanceMode: 'https://schema.org/OnlineEventAttendanceMode',
        eventStatus: 'https://schema.org/EventScheduled',
        location: {
          '@type': 'VirtualLocation',
          url: `${cleanOrigin}/free-fire-india-tournaments`,
        },
        organizer: {
          '@id': `${cleanOrigin}/#organization`,
        },
        image: [`${cleanOrigin}/og-banner.jpg`],
        offers: {
          '@type': 'Offer',
          url: `${cleanOrigin}${config.path === '/' ? '/free-fire-india-tournaments' : config.path}`,
          price: evt.price,
          priceCurrency: 'INR',
          availability: 'https://schema.org/InStock',
        },
      });
    }
  }

  if (blogArticle) {
    graph.push({
      '@type': 'Article',
      headline: blogArticle.title,
      description: blogArticle.description,
      image: `${cleanOrigin}/og-banner.jpg`,
      datePublished: blogArticle.publishedIso,
      dateModified: blogArticle.updatedIso,
      inLanguage: 'en-IN',
      mainEntityOfPage: pageUrl,
      author: {
        '@type': 'Organization',
        name: 'JK ESPORTS Editorial Team',
        url: cleanOrigin,
      },
      publisher: {
        '@id': `${cleanOrigin}/#organization`,
      },
    });
  }

  return JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': graph,
  });
}

function escapeCrawlerHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildCrawlerPreRenderHtml(
  config: SeoPageConfig,
  blogArticle?: BlogArticleMeta,
  dynamicLinksHtml = ''
): string {
  if (config.robots === 'noindex, nofollow') {
    return '<main id="ssr-seo-fallback"><h1>JK ESPORTS</h1></main>';
  }
  const linksHtml = config.internalLinks
    .map((l) => `<a href="${escapeCrawlerHtml(l.href)}">${escapeCrawlerHtml(l.label)}</a>`)
    .join(' | ');
  return `<main id="ssr-seo-fallback" style="max-width:960px;margin:0 auto;padding:24px;color:#f4f4f5;font-family:sans-serif">
  <h1>${escapeCrawlerHtml(config.h1)}</h1>
  <p>${escapeCrawlerHtml(config.description)}</p>
  <p>${escapeCrawlerHtml(config.crawlerSummary)}</p>
  ${blogArticle ? `<p>Category: ${escapeCrawlerHtml(blogArticle.category)} · Updated: ${escapeCrawlerHtml(blogArticle.updatedIso)}</p>` : ''}
  <nav aria-label="SEO Internal Links">${linksHtml}</nav>
  ${dynamicLinksHtml}
  <p><small>JK ESPORTS is an independent Free Fire India tournament platform and is not an official Garena website.</small></p>
</main>`;
}
