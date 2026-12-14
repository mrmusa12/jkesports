export type PlayerLevelName =
  | 'Bronze'
  | 'Silver'
  | 'Gold'
  | 'Diamond'
  | 'Heroic'
  | 'Master'
  | 'Grand Master';

export interface PlayerLevelTier {
  name: PlayerLevelName;
  order: number;
  minMatches: number;
  badgeColor: string;
  borderColor: string;
  bgGradient: string;
  textColor: string;
  accentHex: string;
  tagline: string;
}

export const PLAYER_LEVEL_TIERS: PlayerLevelTier[] = [
  {
    name: 'Bronze',
    order: 0,
    minMatches: 0,
    badgeColor: 'bg-amber-900/35 text-amber-300 border-amber-700/50',
    borderColor: 'border-amber-700/50',
    bgGradient: 'from-amber-950/60 via-[#141418] to-zinc-900',
    textColor: 'text-amber-300',
    accentHex: '#B45309',
    tagline: 'Rookie Contender',
  },
  {
    name: 'Silver',
    order: 1,
    minMatches: 5,
    badgeColor: 'bg-slate-400/15 text-slate-200 border-slate-400/40',
    borderColor: 'border-slate-400/40',
    bgGradient: 'from-slate-800/40 via-[#141418] to-zinc-900',
    textColor: 'text-slate-200',
    accentHex: '#CBD5E1',
    tagline: 'Arena Regular',
  },
  {
    name: 'Gold',
    order: 2,
    minMatches: 15,
    badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-400/50',
    borderColor: 'border-amber-400/50',
    bgGradient: 'from-amber-900/40 via-[#141418] to-zinc-900',
    textColor: 'text-amber-300',
    accentHex: '#F59E0B',
    tagline: 'Clutch Challenger',
  },
  {
    name: 'Diamond',
    order: 3,
    minMatches: 25,
    badgeColor: 'bg-blue-500/20 text-blue-300 border-blue-400/50',
    borderColor: 'border-blue-400/50',
    bgGradient: 'from-blue-950/50 via-[#141418] to-zinc-900',
    textColor: 'text-blue-300',
    accentHex: '#3B82F6',
    tagline: 'Elite Marksman',
  },
  {
    name: 'Heroic',
    order: 4,
    minMatches: 50,
    badgeColor: 'bg-red-500/20 text-red-300 border-red-400/50',
    borderColor: 'border-red-400/50',
    bgGradient: 'from-red-950/50 via-[#141418] to-zinc-900',
    textColor: 'text-red-300',
    accentHex: '#EF4444',
    tagline: 'Heroic Survivor',
  },
  {
    name: 'Master',
    order: 5,
    minMatches: 70,
    badgeColor: 'bg-purple-500/20 text-purple-300 border-purple-400/50',
    borderColor: 'border-purple-400/50',
    bgGradient: 'from-purple-950/55 via-[#141418] to-zinc-900',
    textColor: 'text-purple-300',
    accentHex: '#8B5CF6',
    tagline: 'Arena Tactician',
  },
  {
    name: 'Grand Master',
    order: 6,
    minMatches: 100,
    badgeColor: 'bg-gradient-to-r from-amber-500/25 via-purple-500/25 to-blue-500/25 text-amber-200 border-amber-400/60',
    borderColor: 'border-amber-400/60',
    bgGradient: 'from-amber-900/45 via-purple-950/45 to-blue-950/40',
    textColor: 'text-amber-200',
    accentHex: '#FBBF24',
    tagline: 'Apex Grand Master',
  },
];

export const LEVEL_ORDER_BY_NAME: Record<PlayerLevelName, number> = {
  Bronze: 0,
  Silver: 1,
  Gold: 2,
  Diamond: 3,
  Heroic: 4,
  Master: 5,
  'Grand Master': 6,
};

export function normalizeLevelName(raw?: string | null): PlayerLevelName {
  if (!raw) return 'Bronze';
  const match = PLAYER_LEVEL_TIERS.find(
    (t) => t.name.toLowerCase() === raw.trim().toLowerCase()
  );
  return match ? match.name : 'Bronze';
}

export function getLevelTier(name?: string | null): PlayerLevelTier {
  const normalized = normalizeLevelName(name);
  return PLAYER_LEVEL_TIERS.find((t) => t.name === normalized) || PLAYER_LEVEL_TIERS[0];
}

export function getLevelFromMatches(verifiedMatches: number): PlayerLevelTier {
  const count = Math.max(0, Math.floor(Number(verifiedMatches) || 0));
  let resolved = PLAYER_LEVEL_TIERS[0];
  for (const tier of PLAYER_LEVEL_TIERS) {
    if (count >= tier.minMatches) {
      resolved = tier;
    }
  }
  return resolved;
}

/**
 * Monotonic progression: never downgrades a player's unlocked tier once reached.
 */
export function resolveMonotonicLevel(
  verifiedMatches: number,
  highestLevelUnlocked?: string | null
): PlayerLevelTier {
  const earned = getLevelFromMatches(verifiedMatches);
  const previous = getLevelTier(highestLevelUnlocked);
  return previous.order > earned.order ? previous : earned;
}

export function getNextLevelProgress(
  verifiedMatches: number,
  highestLevelUnlocked?: string | null
): {
  currentTier: PlayerLevelTier;
  nextTier: PlayerLevelTier | null;
  verifiedMatches: number;
  matchesToNext: number;
  progressPercent: number;
} {
  const cleanMatches = Math.max(0, Math.floor(Number(verifiedMatches) || 0));
  const currentTier = resolveMonotonicLevel(cleanMatches, highestLevelUnlocked);
  const nextTier =
    PLAYER_LEVEL_TIERS.find((t) => t.order === currentTier.order + 1) || null;

  if (!nextTier) {
    return {
      currentTier,
      nextTier: null,
      verifiedMatches: cleanMatches,
      matchesToNext: 0,
      progressPercent: 100,
    };
  }

  const floorMatches = currentTier.minMatches;
  const span = Math.max(1, nextTier.minMatches - floorMatches);
  const progressed = Math.max(0, cleanMatches - floorMatches);
  const progressPercent = Math.min(100, Math.max(0, Math.round((progressed / span) * 100)));
  const matchesToNext = Math.max(0, nextTier.minMatches - cleanMatches);

  return {
    currentTier,
    nextTier,
    verifiedMatches: cleanMatches,
    matchesToNext,
    progressPercent,
  };
}

export const LEADERBOARD_UNLOCK_MATCHES = 10;
