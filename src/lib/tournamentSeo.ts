import { DEFAULT_PUBLIC_ORIGIN, SITE_NAME } from './seoConfig.ts';

export interface TournamentSeoMatchInput {
  id: string;
  title: string;
  tournamentGroup?: string;
  matchType: 'Solo' | 'Duo' | 'Squad' | '1v1' | '2v2' | '4v4';
  rewardType: 'per_kill' | 'top_prize';
  prizeMode?: 'per_kill' | 'top_prize' | 'winner_per_player' | 'team_winner';
  winnerPerPlayer?: number;
  mapName: string;
  scheduledAtMs: number;
  entryFee: number;
  perKillReward: number;
  fixedPrizes?: Record<number, number>;
  playersPerTeam: number;
  maxSlotsPerUser: number;
  prizePool: number;
  prizeBreakdown: string;
  maxSlots: number;
  slotsFilled: number;
  status: 'upcoming' | 'live' | 'completed' | 'cancelled';
  registrationStatus?: string;
  winnersSummary?: string;
  isSpecialEvent?: boolean;
}

export interface TournamentSeoWinnerInput {
  id: string;
  matchId: string;
  matchTitle: string;
  matchType: 'Solo' | 'Duo' | 'Squad' | '1v1' | '2v2' | '4v4';
  playerName: string;
  position: number;
  prizeAmount: number;
}

function slugifySegment(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/₹/g, 'rs-')
    .replace(/&/g, '-and-')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
}

export function buildTournamentSlug(match: Pick<TournamentSeoMatchInput, 'id' | 'title'>): string {
  const cleanTitle = slugifySegment(match.title).slice(0, 68).replace(/-+$/, '');
  const cleanId = slugifySegment(match.id);
  if (!cleanTitle) return cleanId || 'match';
  if (cleanId && cleanTitle.endsWith(cleanId)) return cleanTitle;
  return cleanId ? `${cleanTitle}-${cleanId}` : cleanTitle;
}

export function getTournamentPath(match: Pick<TournamentSeoMatchInput, 'id' | 'title'>): string {
  return `/tournament/${buildTournamentSlug(match)}`;
}

export function extractTournamentSlugParam(rawPath: string): string | null {
  const clean = (rawPath.split('?')[0].split('#')[0] || '/').trim().replace(/\/+$/, '');
  if (!clean.toLowerCase().startsWith('/tournament/')) {
    return null;
  }
  const rest = clean.slice('/tournament/'.length);
  if (!rest || rest.includes('/')) return null;
  return rest.toLowerCase();
}

export function findMatchByTournamentPath<T extends Pick<TournamentSeoMatchInput, 'id' | 'title'>>(
  rawPath: string,
  matches: T[]
): T | undefined {
  const slugParam = extractTournamentSlugParam(rawPath);
  if (!slugParam) return undefined;

  return matches.find((m) => {
    const canonicalSlug = buildTournamentSlug(m);
    const idSlug = slugifySegment(m.id);
    return (
      slugParam === canonicalSlug ||
      slugParam === m.id.toLowerCase() ||
      slugParam === idSlug ||
      (idSlug.length > 0 && slugParam.endsWith(`-${idSlug}`))
    );
  });
}

export function isTournamentIndexable(match: TournamentSeoMatchInput): boolean {
  if (!match || !match.id || !match.title || match.title.trim().length < 3) {
    return false;
  }
  if (match.status === 'cancelled' || match.registrationStatus === 'cancelled') {
    return false;
  }
  if (!Number.isFinite(match.scheduledAtMs) || match.scheduledAtMs <= 0) {
    return false;
  }
  return true;
}

export function formatIstScheduleLabel(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return 'IST Schedule';
  return (
    new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(ms)) + ' IST'
  );
}

export function getTournamentPrizeSummary(match: TournamentSeoMatchInput): string {
  if (match.rewardType === 'per_kill') {
    return `₹${match.perKillReward} per verified kill`;
  }
  const top1 = Math.max(0, Math.round(match.fixedPrizes?.[1] ?? 0));
  const top2 = Math.max(0, Math.round(match.fixedPrizes?.[2] ?? 0));
  const top3 = Math.max(0, Math.round(match.fixedPrizes?.[3] ?? 0));
  const totalPool = Math.max(0, Math.round(match.prizePool || top1 + top2 + top3));
  if (match.prizeMode === 'winner_per_player' && match.winnerPerPlayer) {
    return `Winner gets ₹${match.winnerPerPlayer} per player (₹${totalPool.toLocaleString('en-IN')} team total)`;
  }
  if (match.prizeMode === 'team_winner') {
    return `Winning squad gets ₹${totalPool.toLocaleString('en-IN')} total`;
  }
  if (top1 > 0 && top2 === 0 && top3 === 0) {
    return `1st Place Prize: ₹${top1.toLocaleString('en-IN')}${
      match.playersPerTeam > 1 ? ' (shared by team)' : ''
    }`;
  }
  if (top1 > 0) {
    return `₹${totalPool.toLocaleString('en-IN')} prize pool (Top 1: ₹${top1.toLocaleString('en-IN')}${
      top2 > 0 ? `, Top 2: ₹${top2.toLocaleString('en-IN')}` : ''
    }${top3 > 0 ? `, Top 3: ₹${top3.toLocaleString('en-IN')}` : ''})`;
  }
  return `₹${totalPool.toLocaleString('en-IN')} prize pool`;
}

export function buildTournamentSeoPayload(
  match: TournamentSeoMatchInput,
  winners: TournamentSeoWinnerInput[] = []
) {
  const canonicalPath = getTournamentPath(match);
  const canonicalUrl = `${DEFAULT_PUBLIC_ORIGIN}${canonicalPath}`;
  const indexable = isTournamentIndexable(match);
  const robots: 'index, follow' | 'noindex, follow' = indexable
    ? 'index, follow'
    : 'noindex, follow';
  const scheduleIst = formatIstScheduleLabel(match.scheduledAtMs);
  const prizeSummary = getTournamentPrizeSummary(match);
  const entryLabel =
    match.entryFee <= 0
      ? 'Free entry'
      : `₹${match.entryFee}${match.matchType !== 'Solo' ? '/player' : ''} entry`;
  const slotsLeft = Math.max(0, match.maxSlots - match.slotsFilled);

  const shortTitle = `${match.title} – Free Fire India ${match.matchType} | ${SITE_NAME}`;
  const title = shortTitle.length <= 72 ? shortTitle : `${match.title} | ${SITE_NAME}`;
  const description = `Join ${match.title} (${match.matchType}, ${match.mapName}) on JK ESPORTS. ${entryLabel}, ${prizeSummary}, ${scheduleIst}. ${
    match.status === 'completed'
      ? 'View verified match results and payout details.'
      : `${slotsLeft} of ${match.maxSlots} slots available for Free Fire India Level 30+ players.`
  }`;
  const keywords = [
    match.title,
    `Free Fire India ${match.matchType} tournament`,
    `Free Fire ${match.matchType.toLowerCase()} custom room India`,
    match.rewardType === 'per_kill' ? 'Free Fire per kill tournament' : 'Free Fire paid tournament',
    'JK ESPORTS',
    'Free Fire tournament Jammu Kashmir',
  ].join(', ');

  const startDateIso = new Date(match.scheduledAtMs).toISOString();
  const endDateIso = new Date(match.scheduledAtMs + 60 * 60 * 1000).toISOString();
  const eventStatus =
    match.status === 'cancelled'
      ? 'https://schema.org/EventCancelled'
      : 'https://schema.org/EventScheduled';

  const modeHubPath =
    match.matchType === 'Solo' || match.matchType === '1v1'
      ? '/solo-tournaments'
      : match.matchType === 'Duo' || match.matchType === '2v2'
      ? '/duo-tournaments'
      : '/squad-tournaments';
  const modeHubLabel =
    match.matchType === '1v1' || match.matchType === '2v2'
      ? 'Lone Wolf Tournaments'
      : match.matchType === '4v4'
      ? 'Clash Squad Tournaments'
      : `${match.matchType} Tournaments`;

  const graph: Array<Record<string, unknown>> = [
    {
      '@type': 'WebPage',
      '@id': canonicalUrl,
      url: canonicalUrl,
      name: title,
      description,
      inLanguage: 'en-IN',
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Home',
          item: `${DEFAULT_PUBLIC_ORIGIN}/`,
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: 'Free Fire India Tournaments',
          item: `${DEFAULT_PUBLIC_ORIGIN}/free-fire-india-tournaments`,
        },
        {
          '@type': 'ListItem',
          position: 3,
          name: modeHubLabel,
          item: `${DEFAULT_PUBLIC_ORIGIN}${modeHubPath}`,
        },
        {
          '@type': 'ListItem',
          position: 4,
          name: match.title,
          item: canonicalUrl,
        },
      ],
    },
  ];

  // Emit SportsEvent strictly for eligible, genuine matches with accurate details
  if (indexable) {
    graph.push({
      '@type': 'SportsEvent',
      '@id': `${canonicalUrl}#event`,
      name: match.title,
      sport: 'Free Fire India Esports',
      description,
      url: canonicalUrl,
      image: `${DEFAULT_PUBLIC_ORIGIN}/og-banner.jpg`,
      startDate: startDateIso,
      endDate: endDateIso,
      eventStatus,
      eventAttendanceMode: 'https://schema.org/OnlineEventAttendanceMode',
      location: {
        '@type': 'VirtualLocation',
        url: canonicalUrl,
        name: `JK ESPORTS Custom Room (${match.mapName} · India IST)`,
      },
      organizer: {
        '@type': 'SportsOrganization',
        name: 'JK ESPORTS',
        url: DEFAULT_PUBLIC_ORIGIN,
      },
      offers: {
        '@type': 'Offer',
        price: String(Math.max(0, Math.round(match.entryFee))),
        priceCurrency: 'INR',
        availability:
          match.status === 'completed'
            ? 'https://schema.org/SoldOut'
            : slotsLeft > 0
            ? 'https://schema.org/InStock'
            : 'https://schema.org/SoldOut',
        url: canonicalUrl,
        validFrom: startDateIso,
      },
    });
  }

  const matchWinners = winners.filter((w) => w.matchId === match.id);
  const winnersHtml =
    matchWinners.length > 0
      ? `<ul>${matchWinners
          .map(
            (w) =>
              `<li>#${w.position} ${escapeSimpleHtml(w.playerName)} — ₹${Math.round(
                w.prizeAmount
              ).toLocaleString('en-IN')}</li>`
          )
          .join('')}</ul>`
      : match.winnersSummary
      ? `<p>${escapeSimpleHtml(match.winnersSummary)}</p>`
      : '';

  const ssrBodyHtml = `<main id="ssr-seo-fallback" style="max-width:960px;margin:0 auto;padding:24px;color:#f4f4f5;font-family:sans-serif">
  <nav aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/free-fire-india-tournaments">Free Fire India Tournaments</a> / <a href="${modeHubPath}">${modeHubLabel}</a> / ${escapeSimpleHtml(match.title)}</nav>
  <h1>${escapeSimpleHtml(match.title)} – Free Fire India ${match.matchType} Tournament</h1>
  <p>${escapeSimpleHtml(description)}</p>
  <ul>
    <li>Game: Free Fire India (Custom Room · ${escapeSimpleHtml(match.mapName)})</li>
    <li>Mode: ${match.matchType} (${match.playersPerTeam} player${match.playersPerTeam > 1 ? 's' : ''} per team)</li>
    <li>Schedule: ${escapeSimpleHtml(scheduleIst)}</li>
    <li>Entry Fee: ${escapeSimpleHtml(entryLabel)}</li>
    <li>Prize Structure: ${escapeSimpleHtml(prizeSummary)}</li>
    <li>Slots: ${match.slotsFilled} / ${match.maxSlots} filled (${slotsLeft} left)</li>
    <li>Eligibility: Free Fire account Level 30+, numeric UID verification, zero cheats or teaming</li>
  </ul>
  ${winnersHtml}
  <p><small>JK ESPORTS is an independent Free Fire India tournament platform and is not affiliated with Garena.</small></p>
</main>`;

  return {
    canonicalPath,
    canonicalUrl,
    indexable,
    robots,
    title,
    description,
    keywords,
    h1: `${match.title} – Free Fire India ${match.matchType}`,
    jsonLd: JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': graph,
    }),
    ssrBodyHtml,
  };
}

function escapeSimpleHtml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
