import type { BurmundaEntryFee, MatchType, RewardType } from '../types/index.ts';

export interface BurmundaPreset {
  key: string;
  id: string;
  title: string;
  matchType: MatchType;
  rewardType: RewardType;
  entryFee: BurmundaEntryFee;
  perKillReward: number;
  fixedPrizes: Record<number, number>;
  allowedRanks: number[];
  prizePool: number;
  prizeBreakdown: string;
  playersPerTeam: number;
  maxSlotsPerUser: number;
  maxSlots: number;
  teamCountLabel: string;
}

export const BURMUNDA_MODES: MatchType[] = ['Solo', 'Duo', 'Squad'];
export const BURMUNDA_REWARD_TYPES: RewardType[] = ['per_kill', 'top_prize'];
export const BURMUNDA_ENTRY_FEES: BurmundaEntryFee[] = [30, 60];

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
};

export const BURMUNDA_PRESETS: BurmundaPreset[] = [
  // CYCLE 1A: Solo -> Duo -> Squad (Per Kill ₹30)
  {
    key: 'Solo_per_kill_30',
    id: 'bc_solo_kill_30',
    title: 'Burmunda Classic Solo — Per Kill (₹30)',
    matchType: 'Solo',
    rewardType: 'per_kill',
    entryFee: 30,
    perKillReward: 20,
    fixedPrizes: {},
    allowedRanks: [],
    prizePool: 0,
    prizeBreakdown: '₹20 per confirmed kill · e.g. 10 kills = ₹200',
    ...MODE_TEAM_RULES.Solo,
  },
  {
    key: 'Duo_per_kill_30',
    id: 'bc_duo_kill_30',
    title: 'Burmunda Classic Duo — Per Kill (₹30)',
    matchType: 'Duo',
    rewardType: 'per_kill',
    entryFee: 30,
    perKillReward: 20,
    fixedPrizes: {},
    allowedRanks: [],
    prizePool: 0,
    prizeBreakdown: '₹20 per confirmed kill · Entry ₹30/player (max 2 slots)',
    ...MODE_TEAM_RULES.Duo,
  },
  {
    key: 'Squad_per_kill_30',
    id: 'bc_squad_kill_30',
    title: 'Burmunda Classic Squad — Per Kill (₹30)',
    matchType: 'Squad',
    rewardType: 'per_kill',
    entryFee: 30,
    perKillReward: 20,
    fixedPrizes: {},
    allowedRanks: [],
    prizePool: 0,
    prizeBreakdown: '₹20 per confirmed kill · Entry ₹30/player (max 4 slots)',
    ...MODE_TEAM_RULES.Squad,
  },

  // CYCLE 1B: Solo -> Duo -> Squad (Per Kill ₹60)
  {
    key: 'Solo_per_kill_60',
    id: 'bc_solo_kill_60',
    title: 'Burmunda Classic Solo — Per Kill (₹60)',
    matchType: 'Solo',
    rewardType: 'per_kill',
    entryFee: 60,
    perKillReward: 40,
    fixedPrizes: {},
    allowedRanks: [],
    prizePool: 0,
    prizeBreakdown: '₹40 per confirmed kill · e.g. 10 kills = ₹400',
    ...MODE_TEAM_RULES.Solo,
  },
  {
    key: 'Duo_per_kill_60',
    id: 'bc_duo_kill_60',
    title: 'Burmunda Classic Duo — Per Kill (₹60)',
    matchType: 'Duo',
    rewardType: 'per_kill',
    entryFee: 60,
    perKillReward: 40,
    fixedPrizes: {},
    allowedRanks: [],
    prizePool: 0,
    prizeBreakdown: '₹40 per confirmed kill · Entry ₹60/player (max 2 slots)',
    ...MODE_TEAM_RULES.Duo,
  },
  {
    key: 'Squad_per_kill_60',
    id: 'bc_squad_kill_60',
    title: 'Burmunda Classic Squad — Per Kill (₹60)',
    matchType: 'Squad',
    rewardType: 'per_kill',
    entryFee: 60,
    perKillReward: 40,
    fixedPrizes: {},
    allowedRanks: [],
    prizePool: 0,
    prizeBreakdown: '₹40 per confirmed kill · Entry ₹60/player (max 4 slots)',
    ...MODE_TEAM_RULES.Squad,
  },

  // CYCLE 1C: Solo -> Duo -> Squad (Top Prize ₹30)
  {
    key: 'Solo_top_prize_30',
    id: 'bc_solo_top_30',
    title: 'Burmunda Classic Solo — Top Prize (₹30)',
    matchType: 'Solo',
    rewardType: 'top_prize',
    entryFee: 30,
    perKillReward: 0,
    fixedPrizes: { 1: 700, 2: 200, 3: 100 },
    allowedRanks: [1, 2, 3],
    prizePool: 1000,
    prizeBreakdown: '1st: ₹700 · 2nd: ₹200 · 3rd: ₹100',
    ...MODE_TEAM_RULES.Solo,
  },
  {
    key: 'Duo_top_prize_30',
    id: 'bc_duo_top_30',
    title: 'Burmunda Classic Duo — Top Prize (₹30)',
    matchType: 'Duo',
    rewardType: 'top_prize',
    entryFee: 30,
    perKillReward: 0,
    fixedPrizes: { 1: 800, 2: 200 },
    allowedRanks: [1, 2],
    prizePool: 1000,
    prizeBreakdown: '1st: ₹800 · 2nd: ₹200 (No 3rd prize)',
    ...MODE_TEAM_RULES.Duo,
  },
  {
    key: 'Squad_top_prize_30',
    id: 'bc_squad_top_30',
    title: 'Burmunda Classic Squad — Top Prize (₹30)',
    matchType: 'Squad',
    rewardType: 'top_prize',
    entryFee: 30,
    perKillReward: 0,
    fixedPrizes: { 1: 1100 },
    allowedRanks: [1],
    prizePool: 1100,
    prizeBreakdown: '1st: ₹1,100 · No 2nd or 3rd prize',
    ...MODE_TEAM_RULES.Squad,
  },

  // CYCLE 1D: Solo -> Duo -> Squad (Top Prize ₹60)
  {
    key: 'Solo_top_prize_60',
    id: 'bc_solo_top_60',
    title: 'Burmunda Classic Solo — Top Prize (₹60)',
    matchType: 'Solo',
    rewardType: 'top_prize',
    entryFee: 60,
    perKillReward: 0,
    fixedPrizes: { 1: 1400, 2: 400, 3: 200 },
    allowedRanks: [1, 2, 3],
    prizePool: 2000,
    prizeBreakdown: '1st: ₹1,400 · 2nd: ₹400 · 3rd: ₹200',
    ...MODE_TEAM_RULES.Solo,
  },
  {
    key: 'Duo_top_prize_60',
    id: 'bc_duo_top_60',
    title: 'Burmunda Classic Duo — Top Prize (₹60)',
    matchType: 'Duo',
    rewardType: 'top_prize',
    entryFee: 60,
    perKillReward: 0,
    fixedPrizes: { 1: 1600, 2: 400 },
    allowedRanks: [1, 2],
    prizePool: 2000,
    prizeBreakdown: '1st: ₹1,600 · 2nd: ₹400 (No 3rd prize)',
    ...MODE_TEAM_RULES.Duo,
  },
  {
    key: 'Squad_top_prize_60',
    id: 'bc_squad_top_60',
    title: 'Burmunda Classic Squad — Top Prize (₹60)',
    matchType: 'Squad',
    rewardType: 'top_prize',
    entryFee: 60,
    perKillReward: 0,
    fixedPrizes: { 1: 2000 },
    allowedRanks: [1],
    prizePool: 2000,
    prizeBreakdown: '1st: ₹2,000 · No 2nd or 3rd prize',
    ...MODE_TEAM_RULES.Squad,
  },
];

export function getBurmundaPreset(
  matchType: MatchType,
  rewardType: RewardType,
  entryFee: BurmundaEntryFee
): BurmundaPreset {
  const found = BURMUNDA_PRESETS.find(
    (p) => p.matchType === matchType && p.rewardType === rewardType && p.entryFee === entryFee
  );
  if (!found) {
    throw new Error(`Invalid Burmunda Classic config: ${matchType} / ${rewardType} / ₹${entryFee}`);
  }
  return found;
}

export function isBurmundaClassicMatch(mapName: string, tournamentGroup?: string): boolean {
  if (tournamentGroup === 'burmunda_classic') return true;
  const clean = mapName.trim().toLowerCase();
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
    return `₹${rate} per confirmed kill · e.g. 10 kills = ₹${(rate * 10).toLocaleString('en-IN')}`;
  }
  const t1 = Math.max(0, Math.round(fixedPrizes?.[1] ?? 0));
  const t2 = Math.max(0, Math.round(fixedPrizes?.[2] ?? 0));
  const t3 = Math.max(0, Math.round(fixedPrizes?.[3] ?? 0));
  const parts: string[] = [];
  if (t1 > 0) parts.push(`Top 1: ₹${t1.toLocaleString('en-IN')}`);
  if (t2 > 0) parts.push(`Top 2: ₹${t2.toLocaleString('en-IN')}`);
  if (t3 > 0) parts.push(`Top 3: ₹${t3.toLocaleString('en-IN')}`);
  return parts.length > 0 ? parts.join(' · ') : 'Position-Based Top Prizes';
}
