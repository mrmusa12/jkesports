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
    id: 'bermuda_per_kill',
    title: 'DAILY PER KILL MATCHES',
    subtitle: 'Solo (10:00 AM) · Duo (12:00 PM) · Squad (2:00 PM IST)',
    badge: 'Per Kill',
    note: 'Rooms confirm when all slots fill. Unfilled matches auto-cancel & refund 100% at deadline.',
  },
  {
    id: 'bermuda_top_prize',
    title: 'DAILY TOP PRIZE MATCHES',
    subtitle: 'Solo (4:00 PM) · Duo (6:00 PM) · Squad (8:00 PM IST)',
    badge: 'Top Prize',
    note: '1st place prize shared equally in Duo/Squad. Room ID & Password unlock 15 min before start.',
  },
];

export const ACTIVE_MATCH_MODES: MatchType[] = ['Solo', 'Duo', 'Squad'];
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
 * Exact 6-Match Daily Schedule (Asia/Kolkata IST)
 * 1. Solo Per Kill   — 10:00 AM IST
 * 2. Duo Per Kill    — 12:00 PM IST
 * 3. Squad Per Kill  —  2:00 PM IST
 * 4. Solo Top Prize  —  4:00 PM IST
 * 5. Duo Top Prize   —  6:00 PM IST
 * 6. Squad Top Prize —  8:00 PM IST
 */
export const BURMUNDA_PRESETS: BurmundaPreset[] = [
  {
    key: 'daily_solo_per_kill',
    id: 'daily_solo_per_kill',
    title: 'Solo — Per Kill (10:00 AM IST)',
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
    rulesNote: 'Fixed 10:00 AM IST start. Room ID & Password unlock 15 minutes before start for confirmed players.',
    startMinutesIst: 10 * 60, // 10:00 AM IST (600)
    joiningDeadlineOffsetMinutes: DEFAULT_JOINING_DEADLINE_OFFSET_MINUTES,
    roomReleaseOffsetMinutes: ROOM_RELEASE_LEAD_MINUTES,
    ...MODE_TEAM_RULES.Solo,
  },
  {
    key: 'daily_duo_per_kill',
    id: 'daily_duo_per_kill',
    title: 'Duo — Per Kill (12:00 PM IST)',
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
    rulesNote: 'Fixed 12:00 PM IST start. Room ID & Password unlock 15 minutes before start for confirmed players.',
    startMinutesIst: 12 * 60, // 12:00 PM IST (720)
    joiningDeadlineOffsetMinutes: DEFAULT_JOINING_DEADLINE_OFFSET_MINUTES,
    roomReleaseOffsetMinutes: ROOM_RELEASE_LEAD_MINUTES,
    ...MODE_TEAM_RULES.Duo,
  },
  {
    key: 'daily_squad_per_kill',
    id: 'daily_squad_per_kill',
    title: 'Squad — Per Kill (2:00 PM IST)',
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
    rulesNote: 'Fixed 2:00 PM IST start. Room ID & Password unlock 15 minutes before start for confirmed players.',
    startMinutesIst: 14 * 60, // 2:00 PM IST (840)
    joiningDeadlineOffsetMinutes: DEFAULT_JOINING_DEADLINE_OFFSET_MINUTES,
    roomReleaseOffsetMinutes: ROOM_RELEASE_LEAD_MINUTES,
    ...MODE_TEAM_RULES.Squad,
  },
  {
    key: 'daily_solo_top_prize',
    id: 'daily_solo_top_prize',
    title: 'Solo — Top Prize (4:00 PM IST)',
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
    rulesNote: 'Fixed 4:00 PM IST start. Prize goes to 1st place player. Room credentials unlock 15 minutes before start.',
    startMinutesIst: 16 * 60, // 4:00 PM IST (960)
    joiningDeadlineOffsetMinutes: DEFAULT_JOINING_DEADLINE_OFFSET_MINUTES,
    roomReleaseOffsetMinutes: ROOM_RELEASE_LEAD_MINUTES,
    ...MODE_TEAM_RULES.Solo,
  },
  {
    key: 'daily_duo_top_prize',
    id: 'daily_duo_top_prize',
    title: 'Duo — Top Prize (6:00 PM IST)',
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
    rulesNote: 'Fixed 6:00 PM IST start. Prize shared equally by 1st place duo. Room credentials unlock 15 minutes before start.',
    startMinutesIst: 18 * 60, // 6:00 PM IST (1080)
    joiningDeadlineOffsetMinutes: DEFAULT_JOINING_DEADLINE_OFFSET_MINUTES,
    roomReleaseOffsetMinutes: ROOM_RELEASE_LEAD_MINUTES,
    ...MODE_TEAM_RULES.Duo,
  },
  {
    key: 'daily_squad_top_prize',
    id: 'daily_squad_top_prize',
    title: 'Squad — Top Prize (8:00 PM IST)',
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
    rulesNote: 'Fixed 8:00 PM IST start. Prize shared equally by 1st place squad. Room credentials unlock 15 minutes before start.',
    startMinutesIst: 20 * 60, // 8:00 PM IST (1200)
    joiningDeadlineOffsetMinutes: DEFAULT_JOINING_DEADLINE_OFFSET_MINUTES,
    roomReleaseOffsetMinutes: ROOM_RELEASE_LEAD_MINUTES,
    ...MODE_TEAM_RULES.Squad,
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
  if (grp === 'bermuda_per_kill' || grp === 'bermuda_top_prize') {
    return grp;
  }
  if (grp === 'burmunda_classic') {
    return match.rewardType === 'per_kill' ? 'bermuda_per_kill' : 'bermuda_top_prize';
  }
  if (match.rewardType === 'per_kill') return 'bermuda_per_kill';
  if (match.rewardType === 'top_prize' && (match.matchType === 'Solo' || match.matchType === 'Duo' || match.matchType === 'Squad')) {
    return 'bermuda_top_prize';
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
