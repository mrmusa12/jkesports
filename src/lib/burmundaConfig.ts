import type {
  BurmundaEntryFee,
  MatchType,
  PrizeDisplayMode,
  RewardType,
  TournamentGroup,
} from '../types/index.ts';

export type ActiveMatchSectionId =
  | 'bermuda_per_kill'
  | 'bermuda_top_prize'
  | 'lone_wolf'
  | 'clash_squad_headshot';

export interface TournamentSectionMeta {
  id: ActiveMatchSectionId;
  title: string;
  subtitle: string;
  badge: string;
  note?: string;
}

export interface BurmundaPreset {
  key: string;
  id: string;
  title: string;
  tournamentGroup: ActiveMatchSectionId;
  mapName: string;
  matchType: MatchType;
  rewardType: RewardType;
  prizeMode: PrizeDisplayMode;
  entryFee: BurmundaEntryFee;
  perKillReward: number;
  winnerPerPlayer: number;
  fixedPrizes: Record<number, number>;
  allowedRanks: number[];
  prizePool: number;
  prizeBreakdown: string;
  rulesNote?: string;
  playersPerTeam: number;
  maxSlotsPerUser: number;
  maxSlots: number;
  teamCountLabel: string;
}

export const TOURNAMENT_SECTIONS: TournamentSectionMeta[] = [
  {
    id: 'bermuda_per_kill',
    title: 'BERMUDA CLASSIC: PER KILL',
    subtitle: 'Solo, Duo & Squad · Entry ₹30 (₹20/kill) or ₹60 (₹40/kill)',
    badge: 'Per Kill',
    note: 'Entry fees are per player. Duo/Squad totals calculate automatically.',
  },
  {
    id: 'bermuda_top_prize',
    title: 'BERMUDA CLASSIC: TOP PRIZE',
    subtitle: 'Solo, Duo & Squad · Entry ₹30 (₹1,000 top prize) or ₹60 (₹2,000 top prize)',
    badge: 'Top Prize',
    note: 'Prize goes to the 1st place player/team (shared in Duo/Squad).',
  },
  {
    id: 'lone_wolf',
    title: 'LONE WOLF',
    subtitle: '1v1 & 2v2 · Entry ₹30 (winner ₹50/player) or ₹60 (winner ₹100/player)',
    badge: '1v1 · 2v2',
    note: 'Entry fees are per player. In 2v2, winning duo shares the combined team prize.',
  },
  {
    id: 'clash_squad_headshot',
    title: 'CLASH SQUAD: HEADSHOT ONLY',
    subtitle: '4v4 Custom Room · Entry ₹120/player (₹480 squad) · Winning squad gets ₹750 total',
    badge: 'Headshot Only',
    note: 'Headshot only custom room rules apply. Winning squad splits ₹750 total (₹187.50/player).',
  },
];

export const ACTIVE_MATCH_MODES: MatchType[] = ['Solo', 'Duo', 'Squad', '1v1', '2v2', '4v4'];
export const BURMUNDA_MODES: MatchType[] = ['Solo', 'Duo', 'Squad'];
export const LONE_WOLF_MODES: MatchType[] = ['1v1', '2v2'];
export const BURMUNDA_REWARD_TYPES: RewardType[] = ['per_kill', 'top_prize'];
export const BURMUNDA_ENTRY_FEES: BurmundaEntryFee[] = [30, 60, 120];

export const MODE_TEAM_RULES: Record<
  MatchType,
  { playersPerTeam: number; maxSlotsPerUser: number; maxSlots: number; teamCountLabel: string }
> = {
  Solo: {
    playersPerTeam: 1,
    maxSlotsPerUser: 1,
    maxSlots: 48,
    teamCountLabel: '48 players · 1 player per team',
  },
  Duo: {
    playersPerTeam: 2,
    maxSlotsPerUser: 2,
    maxSlots: 48,
    teamCountLabel: '24 teams (48 slots) · 2 players per team',
  },
  Squad: {
    playersPerTeam: 4,
    maxSlotsPerUser: 4,
    maxSlots: 48,
    teamCountLabel: '12 teams (48 slots) · 4 players per team',
  },
  '1v1': {
    playersPerTeam: 1,
    maxSlotsPerUser: 1,
    maxSlots: 2,
    teamCountLabel: '2 players (1v1 duel) · 1 player per team',
  },
  '2v2': {
    playersPerTeam: 2,
    maxSlotsPerUser: 2,
    maxSlots: 4,
    teamCountLabel: '2 teams (4 slots) · 2 players per team',
  },
  '4v4': {
    playersPerTeam: 4,
    maxSlotsPerUser: 4,
    maxSlots: 8,
    teamCountLabel: '2 squads (8 slots) · 4 players per squad',
  },
};

export function formatInrExact(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const rounded = Math.round(safe * 100) / 100;
  if (Number.isInteger(rounded)) {
    return `₹${rounded.toLocaleString('en-IN')}`;
  }
  return `₹${rounded.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function getTeamEntryTotal(entryFeePerPlayer: number, playersPerTeam: number): number {
  const safeFee = Number.isFinite(entryFeePerPlayer) ? Math.max(0, entryFeePerPlayer) : 0;
  const safePlayers = Number.isFinite(playersPerTeam) ? Math.max(1, Math.floor(playersPerTeam)) : 1;
  return safeFee * safePlayers;
}

export function getPerPlayerPrizeShare(totalPrize: number, playersPerTeam: number): number {
  const safeTotal = Number.isFinite(totalPrize) ? Math.max(0, totalPrize) : 0;
  const safePlayers = Number.isFinite(playersPerTeam) ? Math.max(1, Math.floor(playersPerTeam)) : 1;
  return Math.round((safeTotal / safePlayers) * 100) / 100;
}

export const BURMUNDA_PRESETS: BurmundaPreset[] = [
  // 1. BERMUDA CLASSIC: PER KILL (Solo, Duo, Squad × ₹30/₹60)
  {
    key: 'bm_Solo_per_kill_30',
    id: 'bm_solo_kill_30',
    title: 'Bermuda Classic Solo — Per Kill (₹30)',
    tournamentGroup: 'bermuda_per_kill',
    mapName: 'Bermuda Classic',
    matchType: 'Solo',
    rewardType: 'per_kill',
    prizeMode: 'per_kill',
    entryFee: 30,
    perKillReward: 20,
    winnerPerPlayer: 0,
    fixedPrizes: {},
    allowedRanks: [],
    prizePool: 0,
    prizeBreakdown: '₹20 per confirmed kill · Entry ₹30/player',
    ...MODE_TEAM_RULES.Solo,
  },
  {
    key: 'bm_Solo_per_kill_60',
    id: 'bm_solo_kill_60',
    title: 'Bermuda Classic Solo — Per Kill (₹60)',
    tournamentGroup: 'bermuda_per_kill',
    mapName: 'Bermuda Classic',
    matchType: 'Solo',
    rewardType: 'per_kill',
    prizeMode: 'per_kill',
    entryFee: 60,
    perKillReward: 40,
    winnerPerPlayer: 0,
    fixedPrizes: {},
    allowedRanks: [],
    prizePool: 0,
    prizeBreakdown: '₹40 per confirmed kill · Entry ₹60/player',
    ...MODE_TEAM_RULES.Solo,
  },
  {
    key: 'bm_Duo_per_kill_30',
    id: 'bm_duo_kill_30',
    title: 'Bermuda Classic Duo — Per Kill (₹30)',
    tournamentGroup: 'bermuda_per_kill',
    mapName: 'Bermuda Classic',
    matchType: 'Duo',
    rewardType: 'per_kill',
    prizeMode: 'per_kill',
    entryFee: 30,
    perKillReward: 20,
    winnerPerPlayer: 0,
    fixedPrizes: {},
    allowedRanks: [],
    prizePool: 0,
    prizeBreakdown: '₹20 per confirmed kill · Entry ₹30/player (₹60/duo)',
    ...MODE_TEAM_RULES.Duo,
  },
  {
    key: 'bm_Duo_per_kill_60',
    id: 'bm_duo_kill_60',
    title: 'Bermuda Classic Duo — Per Kill (₹60)',
    tournamentGroup: 'bermuda_per_kill',
    mapName: 'Bermuda Classic',
    matchType: 'Duo',
    rewardType: 'per_kill',
    prizeMode: 'per_kill',
    entryFee: 60,
    perKillReward: 40,
    winnerPerPlayer: 0,
    fixedPrizes: {},
    allowedRanks: [],
    prizePool: 0,
    prizeBreakdown: '₹40 per confirmed kill · Entry ₹60/player (₹120/duo)',
    ...MODE_TEAM_RULES.Duo,
  },
  {
    key: 'bm_Squad_per_kill_30',
    id: 'bm_squad_kill_30',
    title: 'Bermuda Classic Squad — Per Kill (₹30)',
    tournamentGroup: 'bermuda_per_kill',
    mapName: 'Bermuda Classic',
    matchType: 'Squad',
    rewardType: 'per_kill',
    prizeMode: 'per_kill',
    entryFee: 30,
    perKillReward: 20,
    winnerPerPlayer: 0,
    fixedPrizes: {},
    allowedRanks: [],
    prizePool: 0,
    prizeBreakdown: '₹20 per confirmed kill · Entry ₹30/player (₹120/squad)',
    ...MODE_TEAM_RULES.Squad,
  },
  {
    key: 'bm_Squad_per_kill_60',
    id: 'bm_squad_kill_60',
    title: 'Bermuda Classic Squad — Per Kill (₹60)',
    tournamentGroup: 'bermuda_per_kill',
    mapName: 'Bermuda Classic',
    matchType: 'Squad',
    rewardType: 'per_kill',
    prizeMode: 'per_kill',
    entryFee: 60,
    perKillReward: 40,
    winnerPerPlayer: 0,
    fixedPrizes: {},
    allowedRanks: [],
    prizePool: 0,
    prizeBreakdown: '₹40 per confirmed kill · Entry ₹60/player (₹240/squad)',
    ...MODE_TEAM_RULES.Squad,
  },

  // 2. BERMUDA CLASSIC: TOP PRIZE (Solo, Duo, Squad × ₹30/₹60 — 1st place only, shared in Duo/Squad)
  {
    key: 'bm_Solo_top_prize_30',
    id: 'bm_solo_top_30',
    title: 'Bermuda Classic Solo — Top Prize (₹30)',
    tournamentGroup: 'bermuda_top_prize',
    mapName: 'Bermuda Classic',
    matchType: 'Solo',
    rewardType: 'top_prize',
    prizeMode: 'top_prize',
    entryFee: 30,
    perKillReward: 0,
    winnerPerPlayer: 1000,
    fixedPrizes: { 1: 1000 },
    allowedRanks: [1],
    prizePool: 1000,
    prizeBreakdown: '1st Place: ₹1,000',
    rulesNote: 'Prize goes to the 1st place player.',
    ...MODE_TEAM_RULES.Solo,
  },
  {
    key: 'bm_Solo_top_prize_60',
    id: 'bm_solo_top_60',
    title: 'Bermuda Classic Solo — Top Prize (₹60)',
    tournamentGroup: 'bermuda_top_prize',
    mapName: 'Bermuda Classic',
    matchType: 'Solo',
    rewardType: 'top_prize',
    prizeMode: 'top_prize',
    entryFee: 60,
    perKillReward: 0,
    winnerPerPlayer: 2000,
    fixedPrizes: { 1: 2000 },
    allowedRanks: [1],
    prizePool: 2000,
    prizeBreakdown: '1st Place: ₹2,000',
    rulesNote: 'Prize goes to the 1st place player.',
    ...MODE_TEAM_RULES.Solo,
  },
  {
    key: 'bm_Duo_top_prize_30',
    id: 'bm_duo_top_30',
    title: 'Bermuda Classic Duo — Top Prize (₹30)',
    tournamentGroup: 'bermuda_top_prize',
    mapName: 'Bermuda Classic',
    matchType: 'Duo',
    rewardType: 'top_prize',
    prizeMode: 'top_prize',
    entryFee: 30,
    perKillReward: 0,
    winnerPerPlayer: 500,
    fixedPrizes: { 1: 1000 },
    allowedRanks: [1],
    prizePool: 1000,
    prizeBreakdown: '1st Place Team: ₹1,000 total (₹500/player)',
    rulesNote: 'Prize goes to the 1st place duo team (shared equally).',
    ...MODE_TEAM_RULES.Duo,
  },
  {
    key: 'bm_Duo_top_prize_60',
    id: 'bm_duo_top_60',
    title: 'Bermuda Classic Duo — Top Prize (₹60)',
    tournamentGroup: 'bermuda_top_prize',
    mapName: 'Bermuda Classic',
    matchType: 'Duo',
    rewardType: 'top_prize',
    prizeMode: 'top_prize',
    entryFee: 60,
    perKillReward: 0,
    winnerPerPlayer: 1000,
    fixedPrizes: { 1: 2000 },
    allowedRanks: [1],
    prizePool: 2000,
    prizeBreakdown: '1st Place Team: ₹2,000 total (₹1,000/player)',
    rulesNote: 'Prize goes to the 1st place duo team (shared equally).',
    ...MODE_TEAM_RULES.Duo,
  },
  {
    key: 'bm_Squad_top_prize_30',
    id: 'bm_squad_top_30',
    title: 'Bermuda Classic Squad — Top Prize (₹30)',
    tournamentGroup: 'bermuda_top_prize',
    mapName: 'Bermuda Classic',
    matchType: 'Squad',
    rewardType: 'top_prize',
    prizeMode: 'top_prize',
    entryFee: 30,
    perKillReward: 0,
    winnerPerPlayer: 250,
    fixedPrizes: { 1: 1000 },
    allowedRanks: [1],
    prizePool: 1000,
    prizeBreakdown: '1st Place Squad: ₹1,000 total (₹250/player)',
    rulesNote: 'Prize goes to the 1st place squad (shared equally).',
    ...MODE_TEAM_RULES.Squad,
  },
  {
    key: 'bm_Squad_top_prize_60',
    id: 'bm_squad_top_60',
    title: 'Bermuda Classic Squad — Top Prize (₹60)',
    tournamentGroup: 'bermuda_top_prize',
    mapName: 'Bermuda Classic',
    matchType: 'Squad',
    rewardType: 'top_prize',
    prizeMode: 'top_prize',
    entryFee: 60,
    perKillReward: 0,
    winnerPerPlayer: 500,
    fixedPrizes: { 1: 2000 },
    allowedRanks: [1],
    prizePool: 2000,
    prizeBreakdown: '1st Place Squad: ₹2,000 total (₹500/player)',
    rulesNote: 'Prize goes to the 1st place squad (shared equally).',
    ...MODE_TEAM_RULES.Squad,
  },

  // 3. LONE WOLF (1v1, 2v2 × ₹30/₹60)
  {
    key: 'lw_1v1_30',
    id: 'lw_1v1_30',
    title: 'Lone Wolf 1v1 (₹30)',
    tournamentGroup: 'lone_wolf',
    mapName: 'Iron Cage (Lone Wolf)',
    matchType: '1v1',
    rewardType: 'top_prize',
    prizeMode: 'winner_per_player',
    entryFee: 30,
    perKillReward: 0,
    winnerPerPlayer: 50,
    fixedPrizes: { 1: 50 },
    allowedRanks: [1],
    prizePool: 50,
    prizeBreakdown: 'Winner gets ₹50 per player (₹50 total)',
    rulesNote: '1v1 custom room duel. Winner takes ₹50.',
    ...MODE_TEAM_RULES['1v1'],
  },
  {
    key: 'lw_1v1_60',
    id: 'lw_1v1_60',
    title: 'Lone Wolf 1v1 (₹60)',
    tournamentGroup: 'lone_wolf',
    mapName: 'Iron Cage (Lone Wolf)',
    matchType: '1v1',
    rewardType: 'top_prize',
    prizeMode: 'winner_per_player',
    entryFee: 60,
    perKillReward: 0,
    winnerPerPlayer: 100,
    fixedPrizes: { 1: 100 },
    allowedRanks: [1],
    prizePool: 100,
    prizeBreakdown: 'Winner gets ₹100 per player (₹100 total)',
    rulesNote: '1v1 custom room duel. Winner takes ₹100.',
    ...MODE_TEAM_RULES['1v1'],
  },
  {
    key: 'lw_2v2_30',
    id: 'lw_2v2_30',
    title: 'Lone Wolf 2v2 (₹30)',
    tournamentGroup: 'lone_wolf',
    mapName: 'Iron Cage (Lone Wolf)',
    matchType: '2v2',
    rewardType: 'top_prize',
    prizeMode: 'winner_per_player',
    entryFee: 30,
    perKillReward: 0,
    winnerPerPlayer: 50,
    fixedPrizes: { 1: 100 },
    allowedRanks: [1],
    prizePool: 100,
    prizeBreakdown: 'Winner gets ₹50 per player (₹100 team total)',
    rulesNote: '2v2 custom room. Entry ₹30/player (₹60/duo). Winning duo gets ₹100 total.',
    ...MODE_TEAM_RULES['2v2'],
  },
  {
    key: 'lw_2v2_60',
    id: 'lw_2v2_60',
    title: 'Lone Wolf 2v2 (₹60)',
    tournamentGroup: 'lone_wolf',
    mapName: 'Iron Cage (Lone Wolf)',
    matchType: '2v2',
    rewardType: 'top_prize',
    prizeMode: 'winner_per_player',
    entryFee: 60,
    perKillReward: 0,
    winnerPerPlayer: 100,
    fixedPrizes: { 1: 200 },
    allowedRanks: [1],
    prizePool: 200,
    prizeBreakdown: 'Winner gets ₹100 per player (₹200 team total)',
    rulesNote: '2v2 custom room. Entry ₹60/player (₹120/duo). Winning duo gets ₹200 total.',
    ...MODE_TEAM_RULES['2v2'],
  },

  // 4. CLASH SQUAD: HEADSHOT ONLY (4v4 custom room)
  {
    key: 'cs_hs_4v4_120',
    id: 'cs_hs_4v4_120',
    title: 'Clash Squad 4v4 — Headshot Only (₹120)',
    tournamentGroup: 'clash_squad_headshot',
    mapName: 'Clash Squad Custom Room',
    matchType: '4v4',
    rewardType: 'top_prize',
    prizeMode: 'team_winner',
    entryFee: 120,
    perKillReward: 0,
    winnerPerPlayer: 187.5,
    fixedPrizes: { 1: 750 },
    allowedRanks: [1],
    prizePool: 750,
    prizeBreakdown: 'Winning squad gets ₹750 total (₹187.50/player)',
    rulesNote: 'Headshot Only 4v4 custom room. Entry ₹120/player (₹480 squad total).',
    ...MODE_TEAM_RULES['4v4'],
  },
];

export const ACTIVE_PRESET_IDS = new Set(BURMUNDA_PRESETS.map((p) => p.id));

export function getTournamentSectionId(match: {
  tournamentGroup?: TournamentGroup | string;
  rewardType?: RewardType;
  matchType?: MatchType;
  mapName?: string;
}): ActiveMatchSectionId | 'other' {
  const grp = match.tournamentGroup;
  if (
    grp === 'bermuda_per_kill' ||
    grp === 'bermuda_top_prize' ||
    grp === 'lone_wolf' ||
    grp === 'clash_squad_headshot'
  ) {
    return grp;
  }
  if (match.matchType === '1v1' || match.matchType === '2v2') {
    return 'lone_wolf';
  }
  if (match.matchType === '4v4') {
    return 'clash_squad_headshot';
  }
  const cleanMap = (match.mapName || '').trim().toLowerCase();
  if (cleanMap.includes('lone wolf')) return 'lone_wolf';
  if (cleanMap.includes('clash squad')) return 'clash_squad_headshot';
  if (grp === 'burmunda_classic' || cleanMap === 'burmunda classic' || cleanMap === 'bermuda classic') {
    return match.rewardType === 'per_kill' ? 'bermuda_per_kill' : 'bermuda_top_prize';
  }
  return 'other';
}

export function getBurmundaPreset(
  matchType: MatchType,
  rewardType: RewardType,
  entryFee: BurmundaEntryFee
): BurmundaPreset {
  const found = BURMUNDA_PRESETS.find(
    (p) => p.matchType === matchType && p.rewardType === rewardType && p.entryFee === entryFee
  );
  if (found) return found;
  const fallbackByMode = BURMUNDA_PRESETS.find((p) => p.matchType === matchType);
  if (fallbackByMode) return fallbackByMode;
  return BURMUNDA_PRESETS[0];
}

export function isBurmundaClassicMatch(mapName: string, tournamentGroup?: string): boolean {
  if (
    tournamentGroup === 'burmunda_classic' ||
    tournamentGroup === 'bermuda_per_kill' ||
    tournamentGroup === 'bermuda_top_prize'
  ) {
    return true;
  }
  const clean = (mapName || '').trim().toLowerCase();
  return clean === 'burmunda classic' || clean === 'bermuda classic';
}

export function calculatePerKillReward(confirmedKills: number, perKillReward: number): number {
  const safeKills = Number.isFinite(confirmedKills) ? Math.max(0, Math.floor(confirmedKills)) : 0;
  const safeRate = Number.isFinite(perKillReward) ? Math.max(0, Math.floor(perKillReward)) : 0;
  return safeKills * safeRate;
}

export function calculateBookingFee(entryFeePerPlayer: number, slotsBooked: number): number {
  const safeFee = Number.isFinite(entryFeePerPlayer) ? Math.max(0, Math.floor(entryFeePerPlayer)) : 0;
  const safeSlots = Number.isFinite(slotsBooked) ? Math.max(1, Math.floor(slotsBooked)) : 1;
  return safeFee * safeSlots;
}

export function formatPrizeBreakdown(
  rewardType: RewardType,
  perKillReward: number,
  fixedPrizes?: Record<number, number>
): string {
  if (rewardType === 'per_kill') {
    const rate = Math.max(0, Math.round(perKillReward));
    return `₹${rate} per confirmed kill`;
  }
  const t1 = Math.max(0, Math.round(fixedPrizes?.[1] ?? 0));
  const t2 = Math.max(0, Math.round(fixedPrizes?.[2] ?? 0));
  const t3 = Math.max(0, Math.round(fixedPrizes?.[3] ?? 0));
  const parts: string[] = [];
  if (t1 > 0) parts.push(`1st Place: ₹${t1.toLocaleString('en-IN')}`);
  if (t2 > 0) parts.push(`2nd Place: ₹${t2.toLocaleString('en-IN')}`);
  if (t3 > 0) parts.push(`3rd Place: ₹${t3.toLocaleString('en-IN')}`);
  return parts.length > 0 ? parts.join(' · ') : 'Winner Prize';
}
