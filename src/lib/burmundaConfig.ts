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
  startMinutesIst: number;
  joiningDeadlineOffsetMinutes: number;
  roomReleaseOffsetMinutes: number;
}

export const ROOM_RELEASE_LEAD_MINUTES = 15;
export const ROOM_RELEASE_LEAD_MS = ROOM_RELEASE_LEAD_MINUTES * 60 * 1000;
export const DEFAULT_JOINING_DEADLINE_OFFSET_MINUTES = 15;

export const TOURNAMENT_SECTIONS: TournamentSectionMeta[] = [
  {
    id: 'clash_squad_headshot',
    title: 'CLASH SQUAD – CUSTOM ROOMS',
    subtitle: '8:00 PM Duo (₹30/pl · Win ₹100) · 9:00 PM 4v4 (₹60/pl · Win ₹400)',
    badge: 'CS Custom',
    note: 'Winning team prize shared per match (Duo ₹100 total · 4v4 ₹400 total). Room unlocks 15 min before start.',
  },
];

export const ACTIVE_MATCH_MODES: MatchType[] = ['2v2', '4v4'];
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

/**
 * Exact 2-Match Daily Schedule (Asia/Kolkata IST)
 * 1. Clash Squad – Duo Custom (2v2) — 8:00 PM IST | Entry ₹30/pl (₹60/team)  | Winning Team Prize ₹100/match
 * 2. Clash Squad – 4v4 Custom (4v4) — 9:00 PM IST | Entry ₹60/pl (₹240/team) | Winning Team Prize ₹400/match
 */
export const BURMUNDA_PRESETS: BurmundaPreset[] = [
  {
    key: 'daily_cs_duo_2000',
    id: 'daily_cs_duo_2000',
    title: 'Clash Squad – Duo Custom (8:00 PM IST)',
    tournamentGroup: 'clash_squad_headshot',
    mapName: 'Clash Squad',
    matchType: '2v2',
    rewardType: 'top_prize',
    prizeMode: 'team_winner',
    entryFee: 30,
    perKillReward: 0,
    winnerPerPlayer: 50,
    fixedPrizes: { 1: 100 },
    allowedRanks: [1],
    prizePool: 100,
    prizeBreakdown: 'Winning Team Prize: ₹100 per match (₹50/player shared)',
    rulesNote: 'Exactly 2 players per team required. Entry ₹30/player (₹60 total team). Winning team gets ₹100 total (₹50/player shared). Room unlocks 15 min before start.',
    startMinutesIst: 20 * 60, // 8:00 PM IST (1200)
    joiningDeadlineOffsetMinutes: DEFAULT_JOINING_DEADLINE_OFFSET_MINUTES,
    roomReleaseOffsetMinutes: ROOM_RELEASE_LEAD_MINUTES,
    ...MODE_TEAM_RULES['2v2'],
  },
  {
    key: 'daily_cs_4v4_2100',
    id: 'daily_cs_4v4_2100',
    title: 'Clash Squad – 4v4 Custom (9:00 PM IST)',
    tournamentGroup: 'clash_squad_headshot',
    mapName: 'Clash Squad',
    matchType: '4v4',
    rewardType: 'top_prize',
    prizeMode: 'team_winner',
    entryFee: 60,
    perKillReward: 0,
    winnerPerPlayer: 100,
    fixedPrizes: { 1: 400 },
    allowedRanks: [1],
    prizePool: 400,
    prizeBreakdown: 'Winning Team Prize: ₹400 per match (₹100/player shared)',
    rulesNote: 'Exactly 4 players per team required. Entry ₹60/player (₹240 total team). Winning team gets ₹400 total (₹100/player shared). Room unlocks 15 min before start.',
    startMinutesIst: 21 * 60, // 9:00 PM IST (1260)
    joiningDeadlineOffsetMinutes: DEFAULT_JOINING_DEADLINE_OFFSET_MINUTES,
    roomReleaseOffsetMinutes: ROOM_RELEASE_LEAD_MINUTES,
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
  if (grp === 'clash_squad_headshot' || match.matchType === '2v2' || match.matchType === '4v4') {
    return 'clash_squad_headshot';
  }
  return 'other';
}

export function getBurmundaPreset(
  matchType: MatchType,
  rewardType: RewardType,
  _entryFee?: BurmundaEntryFee
): BurmundaPreset {
  const found = BURMUNDA_PRESETS.find(
    (p) => p.matchType === matchType && p.rewardType === rewardType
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
