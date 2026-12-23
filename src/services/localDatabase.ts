import { Timestamp } from 'firebase/firestore';
import {
  ACTIVE_PRESET_IDS,
  BURMUNDA_PRESETS,
  calculateBookingFee,
  calculatePerKillReward,
  formatPrizeBreakdown,
  isBurmundaClassicMatch,
  MODE_TEAM_RULES,
} from '../lib/burmundaConfig';
import {
  ADMIN_BOOTSTRAP_EMAIL,
  DEFAULT_SETTINGS,
  MERCHANT_UPI_ID,
  MERCHANT_UPI_NAME,
  REFERRAL_MIN_DEPOSIT,
  REFERRAL_MIN_MATCHES,
  REFERRAL_REWARD_INR,
  WHATSAPP_SUPPORT_DIGITS,
  WHATSAPP_SUPPORT_URL,
} from '../lib/constants';
import {
  DEFAULT_TIMETABLE_SLOTS,
  getIstDayEpochMs,
  getNextIstSlotEpochMs,
  validateTimetableSlots,
} from '../lib/timetableConfig';
import {
  DEFAULT_JOINING_DEADLINE_LEAD_MS,
  EXTRA_JOINING_WINDOW_MS,
  getEffectiveJoiningDeadlineMs,
  reconcileSequentialLocks,
  ROOM_RELEASE_LEAD_MS,
  sortChronologicalIds,
} from '../lib/sequentialEngine';
import {
  buildSixDailyMatches,
  cancelRefundAndArchiveOldMatches,
  type AutomatableMatch,
  type AutomatableParticipant,
} from '../lib/tournamentAutomation';
import {
  resolveMonotonicLevel,
  LEADERBOARD_UNLOCK_MATCHES,
} from '../lib/levels';
import type {
  AppNotification,
  ArchivedMatchSummary,
  AuditLogEntry,
  AutomationJobLog,
  ChampionshipConfig,
  ChampionshipStandingEntry,
  DepositRequest,
  MatchLifecycleStatus,
  MatchParticipant,
  MatchType,
  PlatformSettings,
  PlayerLevelName,
  PlayerReport,
  ProfileChangeLog,
  PublicWinner,
  ReferralRecord,
  RefundRecord,
  RefundStatus,
  RegistrationStatus,
  RewardType,
  RoomSecret,
  SecurityAlert,
  TimetableSlot,
  TournamentGroup,
  TournamentMatch,
  UserProfile,
  UserSessionRecord,
  PublicDepositConfig,
  WalletTransaction,
  WithdrawalRequest,
} from '../types';
import { auth } from '../lib/firebase';
import {
  adminAdjustUserBalance as firestoreAdminAdjustUserBalance,
  adminGetAllUsers as firestoreAdminGetAllUsers,
  adminToggleBanUser as firestoreAdminToggleBanUser,
  isVerifiedAdminEmail,
  updateUserProfile as firestoreUpdateUserProfile,
} from './firestoreService';

/**
 * Clean localStorage persistence layer structured with repository methods
 * so each method can be swapped 1:1 with Supabase / PostgreSQL calls later.
 */
const STORAGE_KEY = 'jkesports_db_v2';
const SESSION_KEY = 'jkesports_session_uid_v2';
const memoryFallbackStorage = new Map<string, string>();

function readStorageItem(key: string): string | null {
  if (typeof localStorage !== 'undefined') {
    return localStorage.getItem(key);
  }
  return memoryFallbackStorage.get(key) ?? null;
}

function writeStorageItem(key: string, value: string): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(key, value);
    return;
  }
  memoryFallbackStorage.set(key, value);
}

function removeStorageItem(key: string): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(key);
    return;
  }
  memoryFallbackStorage.delete(key);
}

interface StoredUser extends Omit<UserProfile, 'createdAt' | 'updatedAt'> {
  createdAtMs: number;
  updatedAtMs: number;
  passwordHash: string;
  passwordSalt?: string;
}

interface StoredDeposit extends Omit<DepositRequest, 'createdAt' | 'updatedAt'> {
  createdAtMs: number;
  updatedAtMs: number;
}

interface StoredWithdrawal extends Omit<WithdrawalRequest, 'createdAt' | 'updatedAt'> {
  createdAtMs: number;
  updatedAtMs: number;
}

interface StoredMatch
  extends Omit<
    TournamentMatch,
    | 'scheduledAt'
    | 'joiningDeadline'
    | 'unlockAt'
    | 'unlockedAt'
    | 'extraWindowEnd'
    | 'confirmedAt'
    | 'cancelledAt'
    | 'roomCredentialsReleasedAt'
    | 'startedAt'
    | 'completedAt'
    | 'createdAt'
    | 'updatedAt'
  > {
  scheduledAtMs: number;
  joiningDeadlineMs?: number;
  unlockAtMs: number;
  unlockedAtMs?: number;
  extraWindowEndMs?: number;
  confirmedAtMs?: number;
  cancelledAtMs?: number;
  roomCredentialsReleasedAtMs?: number;
  roomCredentialsReleased?: boolean;
  scheduleDateIst?: string;
  lifecycleStatus?: MatchLifecycleStatus;
  refundStatus?: RefundStatus;
  cancellationReason?: string;
  missingRoomAlertSentAtMs?: number;
  startedAtMs?: number;
  completedAtMs?: number;
  createdAtMs: number;
  updatedAtMs: number;
}

interface StoredParticipant extends Omit<MatchParticipant, 'joinedAt' | 'refundedAt'> {
  joinedAtMs: number;
  refundedAtMs?: number;
}

interface StoredTransaction extends Omit<WalletTransaction, 'createdAt'> {
  createdAtMs: number;
}

interface StoredNotification extends Omit<AppNotification, 'createdAt'> {
  createdAtMs: number;
}

interface StoredWinner extends Omit<PublicWinner, 'createdAt'> {
  createdAtMs: number;
}

interface StoredReport extends Omit<PlayerReport, 'createdAt'> {
  createdAtMs: number;
}

interface StoredProfileChange extends Omit<ProfileChangeLog, 'changedAt'> {
  changedAtMs: number;
}

interface StoredSettings extends Omit<PlatformSettings, 'updatedAt'> {
  updatedAtMs: number;
}

interface StoredReferral {
  id: string;
  referrerUid: string;
  referredUid: string;
  referredName: string;
  status: 'pending' | 'credited' | 'flagged' | 'revoked';
  rewardAmount: number;
  flagReason?: string;
  createdAtMs: number;
  creditedAtMs?: number;
}

interface LocalDbState {
  burmundaSeedVersion?: number;
  users: StoredUser[];
  settings: StoredSettings;
  deposits: StoredDeposit[];
  withdrawals: StoredWithdrawal[];
  matches: StoredMatch[];
  timetable?: TimetableSlot[];
  roomSecrets: Record<string, { roomId: string; roomPassword: string; updatedAtMs: number }>;
  participants: StoredParticipant[];
  transactions: StoredTransaction[];
  notifications: StoredNotification[];
  publicWinners: StoredWinner[];
  reports: StoredReport[];
  profileChanges: StoredProfileChange[];
  referrals?: StoredReferral[];
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function generateReferralCode(existingUsers: StoredUser[]): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const taken = new Set(existingUsers.map((u) => (u.referralCode || '').toUpperCase()));
  for (let attempt = 0; attempt < 25; attempt++) {
    let body = '';
    for (let i = 0; i < 6; i++) {
      body += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    const candidate = `JK${body}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `JK${Date.now().toString(36).toUpperCase().slice(-6)}`;
}

function countDistinctPaidMatches(uid: string, participants: StoredParticipant[]): number {
  const uniqueMatches = new Set<string>();
  for (const p of participants) {
    if (p.uid === uid && p.paymentStatus === 'paid') {
      uniqueMatches.add(p.matchId);
    }
  }
  return uniqueMatches.size;
}

function linkReferralInDb(db: LocalDbState, targetUser: StoredUser, rawCode?: string): void {
  const cleanCode = (rawCode || '').trim().toUpperCase();
  if (!cleanCode) return;
  if (targetUser.referredByUid) return;

  const referrer = db.users.find(
    (u) =>
      u.role !== 'admin' &&
      u.uid !== targetUser.uid &&
      (u.referralCode || '').toUpperCase() === cleanCode
  );
  if (!referrer) {
    throw new Error('Invalid referral code. Check the code and try again.');
  }

  db.referrals = db.referrals || [];
  if (db.referrals.some((r) => r.referredUid === targetUser.uid)) {
    return;
  }

  targetUser.referredByCode = referrer.referralCode;
  targetUser.referredByUid = referrer.uid;

  db.referrals.unshift({
    id: makeId('ref'),
    referrerUid: referrer.uid,
    referredUid: targetUser.uid,
    referredName: targetUser.displayName,
    status: 'pending',
    rewardAmount: REFERRAL_REWARD_INR,
    createdAtMs: Date.now(),
  });
}

function evaluateAndCreditReferral(referredUid: string, db: LocalDbState): boolean {
  db.referrals = db.referrals || [];
  const refIdx = db.referrals.findIndex(
    (r) => r.referredUid === referredUid && r.status === 'pending'
  );
  if (refIdx === -1) return false;

  const refRecord = db.referrals[refIdx];
  const refUser = db.users.find((u) => u.uid === referredUid);
  const referrerIdx = db.users.findIndex((u) => u.uid === refRecord.referrerUid);
  if (!refUser || referrerIdx === -1 || refUser.isBanned) return false;

  const paidMatches = countDistinctPaidMatches(referredUid, db.participants);
  const deposited = refUser.totalDeposits || 0;

  if (deposited < REFERRAL_MIN_DEPOSIT || paidMatches < REFERRAL_MIN_MATCHES) {
    return false;
  }

  const now = Date.now();
  const reward = refRecord.rewardAmount || REFERRAL_REWARD_INR;

  db.referrals[refIdx] = {
    ...refRecord,
    status: 'credited',
    creditedAtMs: now,
  };

  db.users[referrerIdx] = {
    ...db.users[referrerIdx],
    walletBalance: db.users[referrerIdx].walletBalance + reward,
    totalWinnings: db.users[referrerIdx].totalWinnings + reward,
    updatedAtMs: now,
  };

  db.transactions.unshift({
    id: makeId('tx'),
    userId: db.users[referrerIdx].uid,
    userName: db.users[referrerIdx].displayName,
    type: 'referral',
    amount: reward,
    status: 'completed',
    description: `Referral Bonus: ${refUser.displayName} deposited ₹${REFERRAL_MIN_DEPOSIT}+ & joined ${REFERRAL_MIN_MATCHES} matches`,
    referenceId: refRecord.id,
    createdAtMs: now,
  });

  db.notifications.unshift({
    id: makeId('notif'),
    userId: db.users[referrerIdx].uid,
    title: `Referral Bonus Credited! +₹${reward}`,
    message: `${refUser.displayName} completed ₹${REFERRAL_MIN_DEPOSIT}+ deposit and ${REFERRAL_MIN_MATCHES} matches. ₹${reward} auto-credited to your wallet.`,
    category: 'wallet',
    isRead: false,
    createdAtMs: now,
  });

  return true;
}

function simpleHash(input: string): string {
  // Legacy fallback hash
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `h_${(h >>> 0).toString(16)}`;
}

let inMemoryAdminToken: string | null = null;

export function setAdminTokenSession(token: string | null): void {
  inMemoryAdminToken = token;
}

export function getClientSessionId(): string {
  const key = 'jkesports_session_id';
  const existing = readStorageItem(key);
  if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
    return existing;
  }
  const fresh = `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  writeStorageItem(key, fresh);
  return fresh;
}

async function getFirebaseIdTokenSafe(): Promise<string | null> {
  if (typeof window === 'undefined' || !auth.currentUser) return null;
  try {
    return await auth.currentUser.getIdToken();
  } catch {
    return null;
  }
}

function generateSaltHex(): string {
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.getRandomValues) {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 10)}`;
}

async function hashPasswordStrong(
  password: string,
  saltHex?: string
): Promise<{ hash: string; salt: string }> {
  const salt = saltHex || generateSaltHex();
  const payload = `${salt}:${password}:jkesports_v1`;
  const subtle = globalThis.crypto?.subtle;
  if (subtle && typeof TextEncoder !== 'undefined') {
    let data = new TextEncoder().encode(payload);
    for (let i = 0; i < 128; i++) {
      const digest = await subtle.digest('SHA-256', data);
      data = new Uint8Array(digest);
    }
    const hex = Array.from(data, (b) => b.toString(16).padStart(2, '0')).join('');
    return { hash: `sha256_${hex}`, salt };
  }
  return { hash: simpleHash(payload), salt };
}

function constantTimeStringMatch(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifyUserPassword(uid: string, password: string): Promise<boolean> {
  if (!password) return false;
  const db = loadDb();
  const user = db.users.find((u) => u.uid === uid);
  if (!user) return false;
  if (user.passwordSalt && user.passwordHash.startsWith('sha256_')) {
    const derived = await hashPasswordStrong(password, user.passwordSalt);
    return constantTimeStringMatch(derived.hash, user.passwordHash);
  }
  if (user.passwordSalt) {
    const derived = simpleHash(`${user.passwordSalt}:${password}:jkesports_v1`);
    return constantTimeStringMatch(derived, user.passwordHash);
  }
  return constantTimeStringMatch(simpleHash(password), user.passwordHash);
}

function buildBurmundaInitialMatches(
  now: number,
  timetable: TimetableSlot[] = DEFAULT_TIMETABLE_SLOTS
): StoredMatch[] {
  const built = buildSixDailyMatches(now, timetable);
  return built.map((m) => ({
    ...m,
    fixedPrizes: { ...(m.fixedPrizes || {}) },
  })) as StoredMatch[];
}

function createInitialDb(): LocalDbState {
  const now = Date.now();
  const initialTimetable = DEFAULT_TIMETABLE_SLOTS.map((s) => ({ ...s }));
  const initialMatches = buildBurmundaInitialMatches(now, initialTimetable);

  return {
    burmundaSeedVersion: 13,
    users: [],
    settings: {
      ...DEFAULT_SETTINGS,
      paidTournamentsEnabled: true,
      complianceNote: '',
      updatedAtMs: now,
    },
    deposits: [],
    withdrawals: [],
    matches: initialMatches,
    timetable: initialTimetable,
    roomSecrets: {},
    participants: [],
    transactions: [],
    notifications: [
      {
        id: 'notif_welcome',
        userId: 'ALL',
        title: 'Welcome to JK ESPORTS',
        message: '2 daily Free Fire India Clash Squad custom rooms live (8 PM Duo · 9 PM 4v4)! Room ID & Password unlock 15 minutes before match start.',
        category: 'system',
        isRead: false,
        createdAtMs: now - 3600 * 1000,
      },
    ],
    publicWinners: [],
    reports: [],
    profileChanges: [],
    referrals: [],
  };
}

const LEGACY_DEMO_UIDS = new Set(['admin_jk', 'user_rohit', 'user_vikram']);
const LEGACY_DEMO_RECORD_IDS = new Set([
  'dep_demo_pending',
  'dep_demo_approved',
  'wd_demo_1',
  'tx_demo_approved_dep',
  'tx_demo_win_1',
  'win_demo_1',
  'win_demo_2',
]);

function migrateDbNonDestructively(db: LocalDbState): boolean {
  let changed = false;
  const bookedMatchIds = new Set(db.participants.map((p) => p.matchId));

  // Backfill new fields on existing participants safely
  db.participants = db.participants.map((p) => {
    if (p.slotsBooked !== undefined && p.totalPaid !== undefined && p.confirmedKills !== undefined) {
      return p;
    }
    changed = true;
    return {
      ...p,
      slotsBooked: p.slotsBooked || 1,
      totalPaid: p.totalPaid ?? p.entryFee,
      confirmedKills: p.confirmedKills || 0,
      rewardType: p.rewardType || 'top_prize',
      prizePaid: p.prizePaid ?? p.prizeWon > 0,
    };
  });

  // Backfill new fields on existing matches safely
  db.matches = db.matches.map((m) => {
    if (m.rewardType && m.playersPerTeam && m.maxSlotsPerUser && m.totalCollected !== undefined) {
      return m;
    }
    changed = true;
    const teamRule = MODE_TEAM_RULES[m.matchType] || MODE_TEAM_RULES.Solo;
    const group = isBurmundaClassicMatch(m.mapName, m.tournamentGroup) ? 'burmunda_classic' : 'other';
    return {
      ...m,
      tournamentGroup: m.tournamentGroup || group,
      rewardType: m.rewardType || 'top_prize',
      perKillReward: m.perKillReward ?? 0,
      fixedPrizes: m.fixedPrizes ?? {},
      playersPerTeam: m.playersPerTeam || teamRule.playersPerTeam,
      maxSlotsPerUser: m.maxSlotsPerUser || teamRule.maxSlotsPerUser,
      totalCollected: m.totalCollected ?? m.slotsFilled * m.entryFee,
      totalPayout: m.totalPayout ?? 0,
    };
  });

  if ((db.burmundaSeedVersion || 0) < 3) {
    // Strip legacy demo users & demo financial placeholders without deleting real user data
    const prevUsersLen = db.users.length;
    db.users = db.users.filter((u) => !LEGACY_DEMO_UIDS.has(u.uid));
    if (db.users.length !== prevUsersLen) changed = true;

    db.deposits = db.deposits.filter((d) => !LEGACY_DEMO_RECORD_IDS.has(d.id));
    db.withdrawals = db.withdrawals.filter((w) => !LEGACY_DEMO_RECORD_IDS.has(w.id));
    db.transactions = db.transactions.filter((t) => !LEGACY_DEMO_RECORD_IDS.has(t.id));
    db.publicWinners = db.publicWinners.filter((w) => !LEGACY_DEMO_RECORD_IDS.has(w.id));

    const curSession = getSessionUid();
    if (curSession && LEGACY_DEMO_UIDS.has(curSession)) {
      setSessionUid(null);
    }
    // Strip any locally cached admin password hash from browser storage
    db.users = db.users.map((u) =>
      u.role === 'admin' ? { ...u, passwordHash: '' } : u
    );

    // Only remove untouched legacy placeholder matches with ZERO real user bookings
    const legacyIds = new Set([
      'demo_solo_1',
      'demo_solo_2',
      'demo_duo_1',
      'demo_duo_2',
      'demo_squad_1',
    ]);
    db.matches = db.matches.filter((m) => !legacyIds.has(m.id) || bookedMatchIds.has(m.id));

    const existingIds = new Set(db.matches.map((m) => m.id));
    const seeded = buildBurmundaInitialMatches(Date.now());
    for (const sm of seeded) {
      if (!existingIds.has(sm.id)) {
        db.matches.push(sm);
      } else {
        // Reset synthetic initial slot counts on untouched bc_* matches with 0 real participants
        const idx = db.matches.findIndex((x) => x.id === sm.id);
        if (idx !== -1 && !bookedMatchIds.has(sm.id)) {
          db.matches[idx].slotsFilled = 0;
          db.matches[idx].totalCollected = 0;
        }
      }
    }
    db.burmundaSeedVersion = 3;
    changed = true;
  }

  if ((db.burmundaSeedVersion || 0) < 4) {
    if (
      !db.settings.whatsappUrl ||
      db.settings.whatsappUrl === 'https://wa.me/919999999999'
    ) {
      db.settings.whatsappUrl = WHATSAPP_SUPPORT_URL;
      changed = true;
    }
    db.burmundaSeedVersion = 4;
    changed = true;
  }

  if (!db.referrals) {
    db.referrals = [];
    changed = true;
  }

  for (const u of db.users) {
    if (u.role !== 'admin' && !u.referralCode) {
      u.referralCode = generateReferralCode(db.users);
      changed = true;
    }
  }

  if ((db.burmundaSeedVersion || 0) < 5) {
    const now = Date.now();
    db.timetable =
      db.timetable && db.timetable.length === 12
        ? db.timetable
        : DEFAULT_TIMETABLE_SLOTS.map((s) => ({ ...s }));
    const slotMap = new Map(db.timetable.map((s) => [s.matchId, s]));
    for (const m of db.matches) {
      const slot = slotMap.get(m.id);
      if (slot && m.status === 'upcoming') {
        const schedMs = getIstDayEpochMs(now, slot.startMinutesIst);
        m.scheduledAtMs = schedMs;
        m.unlockAtMs = schedMs - 10 * 60 * 1000;
      }
    }
    db.burmundaSeedVersion = 5;
    changed = true;
  }

  if ((db.burmundaSeedVersion || 0) < 6) {
    // Non-destructively replace legacy KMR / k display strings with ₹ INR in cached settings & matches
    for (const m of db.matches) {
      if (m.tournamentGroup === 'burmunda_classic') {
        const preset = BURMUNDA_PRESETS.find((p) => p.id === m.id);
        if (preset) {
          m.prizeBreakdown = preset.prizeBreakdown;
        }
      } else if (m.prizeBreakdown && (/\bk\d/i.test(m.prizeBreakdown) || m.prizeBreakdown.includes('₭'))) {
        m.prizeBreakdown = formatPrizeBreakdown(m.rewardType, m.perKillReward, m.fixedPrizes);
      }
      if (m.winnersSummary && (/\bk\d/i.test(m.winnersSummary) || m.winnersSummary.includes('₭'))) {
        m.winnersSummary = m.winnersSummary
          .replace(/₭\s*([\d,]+)/g, '₹$1')
          .replace(/\bk(\d[\d,]*)/gi, '₹$1');
      }
    }
    if (db.settings.heroNotice && /kmr/i.test(db.settings.heroNotice)) {
      db.settings.heroNotice = DEFAULT_SETTINGS.heroNotice;
    }
    if (db.settings.dailyScheduleNote && /kmr/i.test(db.settings.dailyScheduleNote)) {
      db.settings.dailyScheduleNote = db.settings.dailyScheduleNote
        .replace(/₭\s*([\d,]+)/g, '₹$1')
        .replace(/\bk(\d[\d,]*)/gi, '₹$1')
        .replace(/\bKMR\b/gi, '₹');
    }
    if (db.settings.rulesText && /kmr/i.test(db.settings.rulesText)) {
      db.settings.rulesText = db.settings.rulesText.replace(/\bKMR\s*wallet/gi, '₹ wallet').replace(/\bKMR\b/gi, '₹');
    }
    if (typeof db.settings.prizeTemplates === 'string' && (/kmr|₭|\bk\d/i.test(db.settings.prizeTemplates))) {
      db.settings.prizeTemplates = db.settings.prizeTemplates
        .replace(/₭\s*([\d,]+)/g, '₹$1')
        .replace(/\bk(\d[\d,]*)/gi, '₹$1')
        .replace(/\bKMR\b/gi, '₹');
    }
    db.burmundaSeedVersion = 6;
    changed = true;
  }

  if ((db.burmundaSeedVersion || 0) < 9) {
    const legacySettings = db.settings as unknown as Record<string, unknown>;
    for (const legacyKey of [
      'adminUpiId',
      'adminUpiName',
      'razorpayQrId',
      'razorpayQrImageUrl',
      'qrDestinationVerified',
      'qrVerifiedPayeeName',
      'qrVerifiedUpiDestination',
    ]) {
      if (legacyKey in legacySettings) {
        delete legacySettings[legacyKey];
        changed = true;
      }
    }
    if (Array.isArray(db.notifications)) {
      db.notifications = db.notifications.map((n) => {
        if (
          n.id === 'notif_welcome' ||
          (n.message && /pay deposits only to|razorpay|merchant qr/i.test(n.message))
        ) {
          changed = true;
          return {
            ...n,
            message:
              'Burmunda Classic rooms live! Join Solo, Duo & Squad Free Fire India matches and track prizes in your Wallet.',
          };
        }
        return n;
      });
    }
    db.burmundaSeedVersion = 9;
    changed = true;
  }

  if ((db.burmundaSeedVersion || 0) < 10) {
    const now = Date.now();
    const presetIdxById = new Map(BURMUNDA_PRESETS.map((p, idx) => [p.id, idx]));
    const allUntouchedBc =
      db.matches.length > 0 &&
      db.matches.every(
        (m) => presetIdxById.has(m.id) && m.slotsFilled === 0 && m.status === 'upcoming'
      );

    if (allUntouchedBc) {
      db.timetable = DEFAULT_TIMETABLE_SLOTS.map((s) => ({ ...s }));
      const slotByMatchId = new Map(db.timetable.map((s) => [s.matchId, s]));
      db.matches = db.matches.map((m) => {
        const idx = presetIdxById.get(m.id) ?? 0;
        const slot = slotByMatchId.get(m.id) || DEFAULT_TIMETABLE_SLOTS[idx];
        const schedMs = slot ? getIstDayEpochMs(now, slot.startMinutesIst) : m.scheduledAtMs;
        return {
          ...m,
          sequenceOrder: idx + 1,
          cycleNumber: 1,
          recoveryResolved: false,
          scheduledAtMs: schedMs,
          unlockAtMs: schedMs - 10 * 60 * 1000,
          extraWindowEndMs: schedMs + EXTRA_JOINING_WINDOW_MS,
          registrationStatus: idx === 0 ? 'open' : 'locked',
          unlockedAtMs: idx === 0 ? m.unlockedAtMs || now : undefined,
          updatedAtMs: now,
        };
      });
      db.matches = reconcileSequentialLocks(db.matches, { now, preferMatchId: BURMUNDA_PRESETS[0]?.id });
    } else {
      db.matches = db.matches.map((m, idx) => {
        const pIdx = presetIdxById.get(m.id);
        return {
          ...m,
          sequenceOrder: m.sequenceOrder ?? (pIdx !== undefined ? pIdx + 1 : 1000 + idx),
          cycleNumber: m.cycleNumber ?? 1,
          recoveryResolved: m.recoveryResolved ?? (m.status === 'cancelled'),
        };
      });
    }
    db.burmundaSeedVersion = 10;
    changed = true;
  }

  if ((db.burmundaSeedVersion || 0) < 11) {
    const now = Date.now();
    const preservedLegacy: StoredMatch[] = [];
    for (const m of db.matches) {
      if (ACTIVE_PRESET_IDS.has(m.id)) {
        preservedLegacy.push(m);
        continue;
      }
      const hasActivity =
        bookedMatchIds.has(m.id) ||
        (m.slotsFilled || 0) > 0 ||
        (m.totalCollected || 0) > 0 ||
        (m.totalPayout || 0) > 0 ||
        m.status === 'live' ||
        m.status === 'completed';
      if (hasActivity) {
        preservedLegacy.push({
          ...m,
          isHidden: true,
          archivedReason: 'Archived legacy match — bookings and payment history preserved.',
          updatedAtMs: now,
        });
      }
    }
    const seededNew = buildBurmundaInitialMatches(now, DEFAULT_TIMETABLE_SLOTS);
    const existingNewIds = new Set(preservedLegacy.map((m) => m.id));
    const combined = [
      ...preservedLegacy,
      ...seededNew.filter((sm) => !existingNewIds.has(sm.id)),
    ];
    db.timetable = DEFAULT_TIMETABLE_SLOTS.map((s) => ({ ...s }));
    db.matches = reconcileSequentialLocks(combined, { now });
    db.burmundaSeedVersion = 11;
    changed = true;
  }

  if ((db.burmundaSeedVersion || 0) < 12) {
    const now = Date.now();
    const preservedLegacy: StoredMatch[] = [];
    for (const m of db.matches) {
      if (ACTIVE_PRESET_IDS.has(m.id) && !m.isHidden) {
        const schedMs = m.scheduledAtMs;
        preservedLegacy.push({
          ...m,
          joiningDeadlineMs: m.joiningDeadlineMs ?? schedMs - DEFAULT_JOINING_DEADLINE_LEAD_MS,
          unlockAtMs: schedMs - ROOM_RELEASE_LEAD_MS,
          extraWindowEndMs: schedMs,
          updatedAtMs: now,
        });
        continue;
      }
      const hasActivity =
        bookedMatchIds.has(m.id) ||
        (m.slotsFilled || 0) > 0 ||
        (m.totalCollected || 0) > 0 ||
        (m.totalPayout || 0) > 0 ||
        m.status === 'live' ||
        m.status === 'completed';
      if (hasActivity) {
        preservedLegacy.push({
          ...m,
          isHidden: true,
          archivedReason: m.archivedReason || 'Archived prior to 6-match daily schedule upgrade.',
          updatedAtMs: now,
        });
      }
    }
    const seededDaily = buildBurmundaInitialMatches(now, DEFAULT_TIMETABLE_SLOTS);
    const existingActiveIds = new Set(preservedLegacy.filter((m) => !m.isHidden).map((m) => m.id));
    const combined = [
      ...preservedLegacy,
      ...seededDaily.filter((sm) => !existingActiveIds.has(sm.id)),
    ];
    db.timetable = DEFAULT_TIMETABLE_SLOTS.map((s) => ({ ...s }));
    db.matches = reconcileSequentialLocks(combined, { now });
    db.settings = {
      ...db.settings,
      paidTournamentsEnabled: db.settings.paidTournamentsEnabled !== false,
      complianceNote: db.settings.complianceNote || '',
    };
    db.burmundaSeedVersion = 12;
    changed = true;
  }

  if ((db.burmundaSeedVersion || 0) < 13) {
    const now = Date.now();
    const localRefundRecords: RefundRecord[] = [];
    const localJobs: AutomationJobLog[] = [];
    const mig = cancelRefundAndArchiveOldMatches({
      existingMatches: db.matches as unknown as AutomatableMatch[],
      existingArchived: [],
      participants: db.participants as unknown as AutomatableParticipant[],
      users: db.users,
      transactions: db.transactions,
      refundRecords: localRefundRecords,
      jobLogs: localJobs,
      now,
      timetable: DEFAULT_TIMETABLE_SLOTS,
      makeTxId: () => makeId('tx'),
      makeRefundId: () => makeId('refd'),
      makeJobId: () => makeId('job'),
    });
    for (const n of mig.notifications) {
      db.notifications.unshift({
        id: makeId('notif'),
        userId: n.userId,
        title: n.title,
        message: n.message,
        category: n.category,
        isRead: false,
        createdAtMs: now,
      });
    }
    const keptArchivedWithActivity = mig.archivedMatches.filter(
      (m) =>
        bookedMatchIds.has(m.id) ||
        (m.slotsFilled || 0) > 0 ||
        (m.totalCollected || 0) > 0 ||
        (m.totalPayout || 0) > 0 ||
        m.status === 'completed' ||
        m.status === 'cancelled'
    ) as StoredMatch[];
    db.timetable = DEFAULT_TIMETABLE_SLOTS.map((s) => ({ ...s }));
    db.matches = reconcileSequentialLocks(
      [...keptArchivedWithActivity, ...(mig.activeMatches as StoredMatch[])],
      { now }
    );
    db.burmundaSeedVersion = 13;
    changed = true;
  }

  return changed;
}

function loadDb(): LocalDbState {
  try {
    const raw = readStorageItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LocalDbState;
      if (migrateDbNonDestructively(parsed)) {
        saveDb(parsed);
      }
      return parsed;
    }
  } catch (e) {
    console.error('Failed to read localStorage:', e);
  }
  const initial = createInitialDb();
  saveDb(initial);
  return initial;
}

function saveDb(db: LocalDbState): void {
  writeStorageItem(STORAGE_KEY, JSON.stringify(db));
}

function toUserProfile(u: StoredUser): UserProfile {
  const { passwordHash, passwordSalt: _salt, createdAtMs, updatedAtMs, ...rest } = u;
  const verifiedMatches = Math.max(0, Math.floor(u.verifiedMatches || 0));
  const verifiedKills = Math.max(0, Math.floor(u.verifiedKills || 0));
  const level = resolveMonotonicLevel(verifiedMatches, u.highestLevelUnlocked || u.playerLevel).name;
  return {
    ...rest,
    verifiedMatches,
    verifiedKills,
    playerLevel: level,
    highestLevelUnlocked: level,
    hasPassword: Boolean(u.hasPassword || passwordHash),
    createdAt: Timestamp.fromMillis(createdAtMs),
    updatedAt: Timestamp.fromMillis(updatedAtMs),
  };
}

function toDeposit(d: StoredDeposit): DepositRequest {
  const { createdAtMs, updatedAtMs, ...rest } = d;
  return {
    ...rest,
    createdAt: Timestamp.fromMillis(createdAtMs),
    updatedAt: Timestamp.fromMillis(updatedAtMs),
  };
}

function toWithdrawal(w: StoredWithdrawal): WithdrawalRequest {
  const { createdAtMs, updatedAtMs, ...rest } = w;
  return {
    ...rest,
    createdAt: Timestamp.fromMillis(createdAtMs),
    updatedAt: Timestamp.fromMillis(updatedAtMs),
  };
}

function toMatch(m: StoredMatch): TournamentMatch {
  const {
    scheduledAtMs,
    joiningDeadlineMs,
    unlockAtMs,
    unlockedAtMs,
    extraWindowEndMs,
    confirmedAtMs,
    cancelledAtMs,
    roomCredentialsReleasedAtMs,
    startedAtMs,
    completedAtMs,
    createdAtMs,
    updatedAtMs,
    ...rest
  } = m;
  const effectiveUnlockMs = unlockAtMs ?? scheduledAtMs - ROOM_RELEASE_LEAD_MS;
  const effectiveDeadlineMs = joiningDeadlineMs ?? scheduledAtMs - DEFAULT_JOINING_DEADLINE_LEAD_MS;
  return {
    ...rest,
    scheduledAt: Timestamp.fromMillis(scheduledAtMs),
    joiningDeadline: Timestamp.fromMillis(effectiveDeadlineMs),
    unlockAt: Timestamp.fromMillis(effectiveUnlockMs),
    unlockedAt: unlockedAtMs ? Timestamp.fromMillis(unlockedAtMs) : undefined,
    extraWindowEnd: Timestamp.fromMillis(extraWindowEndMs ?? scheduledAtMs + EXTRA_JOINING_WINDOW_MS),
    confirmedAt: confirmedAtMs ? Timestamp.fromMillis(confirmedAtMs) : undefined,
    cancelledAt: cancelledAtMs ? Timestamp.fromMillis(cancelledAtMs) : undefined,
    roomCredentialsReleasedAt: roomCredentialsReleasedAtMs
      ? Timestamp.fromMillis(roomCredentialsReleasedAtMs)
      : undefined,
    startedAt: startedAtMs ? Timestamp.fromMillis(startedAtMs) : undefined,
    completedAt: completedAtMs ? Timestamp.fromMillis(completedAtMs) : undefined,
    createdAt: Timestamp.fromMillis(createdAtMs),
    updatedAt: Timestamp.fromMillis(updatedAtMs),
  };
}

function toParticipant(p: StoredParticipant): MatchParticipant {
  const { joinedAtMs, ...rest } = p;
  return {
    ...rest,
    joinedAt: Timestamp.fromMillis(joinedAtMs),
  };
}

function toTransaction(t: StoredTransaction): WalletTransaction {
  const { createdAtMs, ...rest } = t;
  return {
    ...rest,
    createdAt: Timestamp.fromMillis(createdAtMs),
  };
}

function toNotification(n: StoredNotification): AppNotification {
  const { createdAtMs, ...rest } = n;
  return {
    ...rest,
    createdAt: Timestamp.fromMillis(createdAtMs),
  };
}

function toWinner(w: StoredWinner): PublicWinner {
  const { createdAtMs, ...rest } = w;
  return {
    ...rest,
    createdAt: Timestamp.fromMillis(createdAtMs),
  };
}

function toReport(r: StoredReport): PlayerReport {
  const { createdAtMs, ...rest } = r;
  return {
    ...rest,
    createdAt: Timestamp.fromMillis(createdAtMs),
  };
}

// --- Session & Auth ---

export function getSessionUid(): string | null {
  return readStorageItem(SESSION_KEY);
}

export function setSessionUid(uid: string | null): void {
  if (uid) {
    writeStorageItem(SESSION_KEY, uid);
  } else {
    removeStorageItem(SESSION_KEY);
  }
}

export async function getCurrentUser(): Promise<UserProfile | null> {
  const uid = getSessionUid();
  if (!uid) return null;
  const db = loadDb();
  const found = db.users.find((u) => u.uid === uid);
  return found ? toUserProfile(found) : null;
}

export async function syncAuthenticatedAdminProfile(email: string): Promise<UserProfile> {
  const db = loadDb();
  const cleanEmail = email.trim().toLowerCase();
  const now = Date.now();
  const existingIdx = db.users.findIndex(
    (u) => u.role === 'admin' || u.email?.toLowerCase() === cleanEmail
  );

  if (existingIdx !== -1) {
    db.users[existingIdx] = {
      ...db.users[existingIdx],
      email: cleanEmail,
      role: 'admin',
      profileCompleted: true,
      passwordHash: '',
      updatedAtMs: now,
    };
    saveDb(db);
    setSessionUid(db.users[existingIdx].uid);
    return toUserProfile(db.users[existingIdx]);
  }

  const adminUser: StoredUser = {
    uid: makeId('admin'),
    displayName: 'JK Admin',
    email: cleanEmail,
    authProvider: 'mobile',
    ffUid: '',
    mobileNumber: '',
    upiId: '',
    profileCompleted: true,
    role: 'admin',
    isBanned: false,
    banReason: '',
    walletBalance: 0,
    totalDeposits: 0,
    totalWinnings: 0,
    totalSpent: 0,
    createdAtMs: now,
    updatedAtMs: now,
    passwordHash: '',
  };
  db.users.push(adminUser);
  saveDb(db);
  setSessionUid(adminUser.uid);
  return toUserProfile(adminUser);
}

export async function loginWithCredentials(
  identifier: string,
  password: string
): Promise<UserProfile> {
  const db = loadDb();
  const clean = identifier.trim().toLowerCase();
  const digits = identifier.replace(/\D/g, '');
  const hash = simpleHash(password);

  if (!clean || clean === ADMIN_BOOTSTRAP_EMAIL.toLowerCase()) {
    throw new Error('Invalid email/mobile or password.');
  }

  const found = db.users.find(
    (u) =>
      u.role !== 'admin' &&
      (u.email?.toLowerCase() === clean ||
        (digits.length >= 10 && u.mobileNumber === digits) ||
        u.displayName.toLowerCase() === clean) &&
      u.passwordHash === hash
  );

  if (!found) {
    throw new Error('Invalid email/mobile or password.');
  }
  setSessionUid(found.uid);
  return toUserProfile(found);
}

export async function registerPlayerAccount(input: {
  mobileNumber?: string;
  password: string;
  displayName?: string;
  authProvider?: 'google' | 'apple' | 'mobile' | 'email';
  email?: string;
  referralCode?: string;
}): Promise<UserProfile> {
  const db = loadDb();
  const digits = (input.mobileNumber || '').replace(/\D/g, '');
  const cleanEmail = (input.email || '').trim().toLowerCase();

  if (cleanEmail && cleanEmail === ADMIN_BOOTSTRAP_EMAIL.toLowerCase()) {
    throw new Error('This email cannot be used for a player account.');
  }
  if (!cleanEmail && digits.length < 10) {
    throw new Error('Enter a valid email address or 10-digit mobile number.');
  }
  if (cleanEmail && db.users.some((u) => u.email?.toLowerCase() === cleanEmail)) {
    throw new Error('This email is already registered. Please Sign In instead.');
  }
  if (digits && db.users.some((u) => u.mobileNumber === digits)) {
    throw new Error('This mobile number is already registered. Please Sign In instead.');
  }

  const now = Date.now();
  const fallbackName = cleanEmail
    ? cleanEmail.split('@')[0].slice(0, 24)
    : `Player_${digits.slice(-4)}`;

  const user: StoredUser = {
    uid: makeId('user'),
    displayName: input.displayName?.trim().slice(0, 60) || fallbackName || 'FF Warrior',
    email: cleanEmail,
    authProvider: input.authProvider || (cleanEmail ? 'email' : 'mobile'),
    ffUid: '',
    mobileNumber: digits,
    upiId: '',
    profileCompleted: false,
    role: 'user',
    isBanned: false,
    banReason: '',
    walletBalance: 0,
    totalDeposits: 0,
    totalWinnings: 0,
    totalSpent: 0,
    referralCode: generateReferralCode(db.users),
    createdAtMs: now,
    updatedAtMs: now,
    passwordHash: simpleHash(input.password),
  };

  if (input.referralCode && input.referralCode.trim()) {
    linkReferralInDb(db, user, input.referralCode);
  }

  db.users.push(user);
  saveDb(db);
  setSessionUid(user.uid);
  return toUserProfile(user);
}

export function getRememberedGoogleUsers(): Array<{
  uid: string;
  email: string;
  displayName: string;
  profileCompleted: boolean;
}> {
  const db = loadDb();
  return db.users
    .filter((u) => u.role !== 'admin' && u.authProvider === 'google' && Boolean(u.email))
    .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
    .map((u) => ({
      uid: u.uid,
      email: u.email || '',
      displayName: u.displayName,
      profileCompleted: Boolean(u.profileCompleted),
    }));
}

export async function upsertGoogleUserLocal(input: {
  uid: string;
  displayName?: string;
  email?: string;
  photoURL?: string;
  authProvider?: 'google' | 'apple' | 'mobile' | 'email';
  role?: 'user' | 'admin';
  isBanned?: boolean;
  banReason?: string;
  ffUid?: string;
  mobileNumber?: string;
  upiId?: string;
  walletBalance?: number;
  totalDeposits?: number;
  totalWinnings?: number;
  totalSpent?: number;
  verifiedMatches?: number;
  verifiedKills?: number;
  playerLevel?: PlayerLevelName;
  highestLevelUnlocked?: PlayerLevelName;
  authoritativeServer?: boolean;
  referralCode?: string;
  referralToApply?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}): Promise<UserProfile> {
  const db = loadDb();
  const now = Date.now();
  const cleanEmail = (input.email || '').trim().toLowerCase();
  const idx = db.users.findIndex(
    (u) => u.uid === input.uid || (cleanEmail && u.email?.toLowerCase() === cleanEmail)
  );

  if (idx !== -1) {
    const existing = db.users[idx];
    const oldUid = existing.uid;
    const targetUid = input.uid || oldUid;

    if (oldUid !== targetUid) {
      db.deposits.forEach((d) => {
        if (d.userId === oldUid) d.userId = targetUid;
      });
      db.withdrawals.forEach((w) => {
        if (w.userId === oldUid) w.userId = targetUid;
      });
      db.participants.forEach((p) => {
        if (p.uid === oldUid) p.uid = targetUid;
      });
      db.transactions.forEach((t) => {
        if (t.userId === oldUid) t.userId = targetUid;
      });
      db.notifications.forEach((n) => {
        if (n.userId === oldUid) n.userId = targetUid;
      });
      db.profileChanges.forEach((c) => {
        if (c.uid === oldUid) c.uid = targetUid;
      });
      (db.referrals || []).forEach((r) => {
        if (r.referrerUid === oldUid) r.referrerUid = targetUid;
        if (r.referredUid === oldUid) r.referredUid = targetUid;
      });
    }

    const nextDisplay =
      existing.displayName && !existing.displayName.startsWith('Player_')
        ? existing.displayName
        : input.displayName?.trim().slice(0, 60) ||
          existing.displayName ||
          (cleanEmail ? cleanEmail.split('@')[0].slice(0, 24) : 'FF Player');

    const nextMatches = input.authoritativeServer
      ? Math.max(0, Math.floor(input.verifiedMatches ?? existing.verifiedMatches ?? 0))
      : Math.max(existing.verifiedMatches || 0, input.verifiedMatches || 0);
    const nextKills = input.authoritativeServer
      ? Math.max(0, Math.floor(input.verifiedKills ?? existing.verifiedKills ?? 0))
      : Math.max(existing.verifiedKills || 0, input.verifiedKills || 0);
    const nextLevel = resolveMonotonicLevel(
      nextMatches,
      input.highestLevelUnlocked || existing.highestLevelUnlocked || input.playerLevel || existing.playerLevel
    ).name;

    const updated: StoredUser = {
      ...existing,
      uid: targetUid,
      displayName: nextDisplay,
      email: cleanEmail || existing.email || '',
      photoURL: (input.photoURL || existing.photoURL || '').slice(0, 500),
      authProvider: existing.authProvider || input.authProvider || 'google',
      ffUid: input.ffUid || existing.ffUid || '',
      mobileNumber: input.mobileNumber || existing.mobileNumber || '',
      upiId: input.upiId || existing.upiId || '',
      profileCompleted: true,
      role: input.role || existing.role || 'user',
      isBanned: input.isBanned !== undefined ? Boolean(input.isBanned) : existing.isBanned,
      banReason: input.banReason !== undefined ? input.banReason : existing.banReason,
      walletBalance: input.authoritativeServer
        ? Math.max(0, Number(input.walletBalance ?? existing.walletBalance ?? 0))
        : Math.max(existing.walletBalance || 0, input.walletBalance ?? 0),
      totalDeposits: input.authoritativeServer
        ? Math.max(0, Number(input.totalDeposits ?? existing.totalDeposits ?? 0))
        : Math.max(existing.totalDeposits || 0, input.totalDeposits ?? 0),
      totalWinnings: input.authoritativeServer
        ? Math.max(0, Number(input.totalWinnings ?? existing.totalWinnings ?? 0))
        : Math.max(existing.totalWinnings || 0, input.totalWinnings ?? 0),
      totalSpent: input.authoritativeServer
        ? Math.max(0, Number(input.totalSpent ?? existing.totalSpent ?? 0))
        : Math.max(existing.totalSpent || 0, input.totalSpent ?? 0),
      verifiedMatches: nextMatches,
      verifiedKills: nextKills,
      playerLevel: nextLevel,
      highestLevelUnlocked: nextLevel,
      referralCode:
        existing.referralCode || input.referralCode || generateReferralCode(db.users),
      createdAtMs: existing.createdAtMs || input.createdAtMs || now,
      updatedAtMs: now,
    };

    db.users[idx] = updated;
    saveDb(db);
    setSessionUid(updated.uid);
    return toUserProfile(updated);
  }

  const fallbackName =
    input.displayName?.trim().slice(0, 60) ||
    (cleanEmail ? cleanEmail.split('@')[0].slice(0, 24) : 'FF Player');
  const startMatches = Math.max(0, Math.floor(input.verifiedMatches || 0));
  const startLevel = resolveMonotonicLevel(startMatches, input.highestLevelUnlocked || input.playerLevel).name;

  const newUser: StoredUser = {
    uid: input.uid,
    displayName: fallbackName,
    email: cleanEmail,
    photoURL: (input.photoURL || '').slice(0, 500),
    authProvider: input.authProvider || 'google',
    ffUid: input.ffUid || '',
    mobileNumber: input.mobileNumber || '',
    upiId: input.upiId || '',
    hasPassword: false,
    profileCompleted: true,
    role: input.role || 'user',
    isBanned: Boolean(input.isBanned),
    banReason: input.banReason || '',
    walletBalance: Math.max(0, input.walletBalance ?? 0),
    totalDeposits: Math.max(0, input.totalDeposits ?? 0),
    totalWinnings: Math.max(0, input.totalWinnings ?? 0),
    totalSpent: Math.max(0, input.totalSpent ?? 0),
    verifiedMatches: startMatches,
    verifiedKills: Math.max(0, Math.floor(input.verifiedKills || 0)),
    playerLevel: startLevel,
    highestLevelUnlocked: startLevel,
    referralCode: input.referralCode || generateReferralCode(db.users),
    createdAtMs: input.createdAtMs || now,
    updatedAtMs: input.updatedAtMs || now,
    passwordHash: '',
  };

  if (input.referralToApply && input.referralToApply.trim()) {
    try {
      linkReferralInDb(db, newUser, input.referralToApply);
    } catch {
      // Ignore invalid pending referral code so Google sign-in succeeds cleanly
    }
  }

  db.users.push(newUser);
  saveDb(db);
  setSessionUid(newUser.uid);
  return toUserProfile(newUser);
}

export async function loginOrRegisterSocial(input: {
  provider: 'google' | 'apple';
  email?: string;
  displayName?: string;
  referralCode?: string;
}): Promise<UserProfile> {
  const db = loadDb();
  let cleanEmail = (input.email || '').trim().toLowerCase();

  // One-tap Google fallback: reuse remembered Google account on device, or provision clean new Google session
  if (!cleanEmail) {
    const remembered = db.users
      .filter((u) => u.role !== 'admin' && u.authProvider === 'google' && Boolean(u.email))
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs)[0];
    if (remembered) {
      setSessionUid(remembered.uid);
      return toUserProfile(remembered);
    }
    cleanEmail = `player.${Math.random().toString(36).slice(2, 7)}@gmail.com`;
  }

  if (!cleanEmail.includes('@')) {
    throw new Error('Please enter a valid Google email address.');
  }

  if (cleanEmail === ADMIN_BOOTSTRAP_EMAIL.toLowerCase()) {
    throw new Error('Please use a player email to sign in as a player.');
  }

  const existing = db.users.find((u) => u.email?.toLowerCase() === cleanEmail);
  if (existing) {
    if (existing.role === 'admin') {
      throw new Error('Please use a player email to sign in.');
    }
    setSessionUid(existing.uid);
    return toUserProfile(existing);
  }

  const now = Date.now();
  const fallbackName = cleanEmail.split('@')[0].slice(0, 24) || 'Player';
  const newUser: StoredUser = {
    uid: makeId('user'),
    displayName: input.displayName?.trim().slice(0, 60) || fallbackName,
    email: cleanEmail,
    authProvider: input.provider,
    ffUid: '',
    mobileNumber: '',
    upiId: '',
    hasPassword: false,
    profileCompleted: true,
    role: 'user',
    isBanned: false,
    banReason: '',
    walletBalance: 0,
    totalDeposits: 0,
    totalWinnings: 0,
    totalSpent: 0,
    referralCode: generateReferralCode(db.users),
    createdAtMs: now,
    updatedAtMs: now,
    passwordHash: '',
  };

  if (input.referralCode && input.referralCode.trim()) {
    linkReferralInDb(db, newUser, input.referralCode);
  }

  db.users.push(newUser);
  saveDb(db);
  setSessionUid(newUser.uid);
  return toUserProfile(newUser);
}

export async function completeInitialProfile(
  uid: string,
  input: {
    mobileNumber: string;
    ffUid: string;
    displayName: string;
    password: string;
  }
): Promise<UserProfile> {
  const cleanMobile = input.mobileNumber.replace(/\D/g, '');
  const cleanFf = input.ffUid.trim();
  const cleanName = input.displayName.trim().slice(0, 60);
  const rawPassword = input.password;

  if (!/^\d{10}$/.test(cleanMobile)) {
    throw new Error('Enter a valid 10-digit WhatsApp Number.');
  }
  if (cleanFf.length < 5 || !/^\d+$/.test(cleanFf)) {
    throw new Error('Enter a valid numeric Free Fire UID (at least 5 digits).');
  }
  if (cleanName.length < 2) {
    throw new Error('Enter your Free Fire Name (in-game name).');
  }
  if (!rawPassword || rawPassword.length < 6) {
    throw new Error('Set Password must be at least 6 characters.');
  }

  const { hash, salt } = await hashPasswordStrong(rawPassword);
  const db = loadDb();
  const idx = db.users.findIndex((u) => u.uid === uid);
  if (idx === -1) throw new Error('Player session not found. Please sign in again.');

  const now = Date.now();
  db.users[idx] = {
    ...db.users[idx],
    displayName: cleanName,
    ffUid: cleanFf,
    mobileNumber: cleanMobile,
    passwordHash: hash,
    passwordSalt: salt,
    hasPassword: true,
    profileCompleted: true,
    updatedAtMs: now,
  };
  saveDb(db);
  return toUserProfile(db.users[idx]);
}

export async function applyReferralCode(uid: string, code: string): Promise<void> {
  const idToken = await getFirebaseIdTokenSafe();
  if (idToken) {
    const res = await fetch('/api/referrals/apply', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ code: code.trim().toUpperCase() }),
    });
    const payload = (await res.json()) as { error?: string };
    if (!res.ok) {
      throw new Error(payload.error || 'Could not apply referral code.');
    }
    const db = loadDb();
    const uIdx = db.users.findIndex((u) => u.uid === uid);
    if (uIdx !== -1) {
      db.users[uIdx].referredByCode = code.trim().toUpperCase();
      saveDb(db);
    }
    return;
  }

  const db = loadDb();
  const user = db.users.find((u) => u.uid === uid && u.role !== 'admin');
  if (!user) throw new Error('Player account not found.');
  if (user.referredByUid) {
    throw new Error('A referral code is already applied to your account.');
  }
  linkReferralInDb(db, user, code);
  evaluateAndCreditReferral(uid, db);
  saveDb(db);
}

export async function getUserReferrals(uid: string): Promise<{
  referralCode: string;
  referredByCode?: string;
  referrals: ReferralRecord[];
  totalEarned: number;
  validCount: number;
}> {
  const idToken = await getFirebaseIdTokenSafe();
  if (idToken) {
    try {
      const res = await fetch('/api/referrals', {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (res.ok) {
        const payload = (await res.json()) as {
          referralCode: string;
          referredByCode?: string;
          referrals: Array<{
            id: string;
            referrerUid: string;
            referredUid: string;
            referredName: string;
            status: 'pending' | 'credited' | 'flagged' | 'revoked';
            rewardAmount: number;
            matchesJoined: number;
            depositedAmount: number;
            flagReason?: string;
            createdAtMs: number;
            creditedAtMs?: number;
          }>;
          totalEarned: number;
          validCount: number;
        };
        return {
          referralCode: payload.referralCode || '',
          referredByCode: payload.referredByCode,
          referrals: (payload.referrals || []).map((r) => ({
            id: r.id,
            referrerUid: r.referrerUid,
            referredUid: r.referredUid,
            referredName: r.referredName,
            status: r.status,
            rewardAmount: r.rewardAmount,
            matchesJoined: r.matchesJoined || 0,
            depositedAmount: r.depositedAmount || 0,
            flagReason: r.flagReason,
            createdAt: Timestamp.fromMillis(r.createdAtMs || Date.now()),
            creditedAt: r.creditedAtMs ? Timestamp.fromMillis(r.creditedAtMs) : undefined,
          })),
          totalEarned: payload.totalEarned || 0,
          validCount: payload.validCount || 0,
        };
      }
    } catch {
      // Fallback to local if offline
    }
  }

  const db = loadDb();
  const user = db.users.find((u) => u.uid === uid);
  if (user && user.role !== 'admin' && !user.referralCode) {
    user.referralCode = generateReferralCode(db.users);
    saveDb(db);
  }

  const rawRefs = (db.referrals || [])
    .filter((r) => r.referrerUid === uid)
    .sort((a, b) => b.createdAtMs - a.createdAtMs);

  const referrals: ReferralRecord[] = rawRefs.map((r) => {
    const invited = db.users.find((u) => u.uid === r.referredUid);
    return {
      id: r.id,
      referrerUid: r.referrerUid,
      referredUid: r.referredUid,
      referredName: invited?.displayName || r.referredName,
      status: r.status,
      rewardAmount: r.rewardAmount,
      flagReason: r.flagReason,
      matchesJoined: countDistinctPaidMatches(r.referredUid, db.participants),
      depositedAmount: invited?.totalDeposits || 0,
      createdAt: Timestamp.fromMillis(r.createdAtMs),
      creditedAt: r.creditedAtMs ? Timestamp.fromMillis(r.creditedAtMs) : undefined,
    };
  });

  const credited = referrals.filter((r) => r.status === 'credited');
  const totalEarned = credited.reduce((sum, r) => sum + r.rewardAmount, 0);

  return {
    referralCode: user?.referralCode || '',
    referredByCode: user?.referredByCode,
    referrals,
    totalEarned,
    validCount: credited.length,
  };
}

export async function updateUserProfile(
  uid: string,
  current: UserProfile,
  updates: {
    displayName: string;
    ffUid: string;
    mobileNumber: string;
    upiId: string;
    currentPassword?: string;
  }
): Promise<UserProfile> {
  const db = loadDb();
  const idx = db.users.findIndex((u) => u.uid === uid);
  if (idx === -1) throw new Error('User not found.');
  const cur = db.users[idx];
  const now = Date.now();

  const cleanDisplay = updates.displayName.trim().slice(0, 60);
  const cleanFf = updates.ffUid.trim().slice(0, 24);
  const cleanMobile = updates.mobileNumber.replace(/\D/g, '').slice(0, 15);
  const cleanUpi = updates.upiId.trim().slice(0, 80);

  const tracked: Array<['displayName' | 'ffUid' | 'mobileNumber' | 'upiId', string, string]> = [
    ['displayName', cur.displayName || '', cleanDisplay],
    ['ffUid', cur.ffUid || '', cleanFf],
    ['mobileNumber', cur.mobileNumber || '', cleanMobile],
    ['upiId', cur.upiId || '', cleanUpi],
  ];

  for (const [field, oldValue, newValue] of tracked) {
    if (oldValue !== newValue) {
      db.profileChanges.unshift({
        id: makeId('chg'),
        uid,
        field,
        oldValue,
        newValue,
        changedAtMs: now,
      });
    }
  }

  db.users[idx] = {
    ...cur,
    displayName: cleanDisplay || cur.displayName,
    ffUid: cleanFf,
    mobileNumber: cleanMobile,
    upiId: cleanUpi,
    profileCompleted: true,
    updatedAtMs: now,
  };
  saveDb(db);

  // Sync updated player profile to Firestore & central backend when signed into Google
  if (auth.currentUser && auth.currentUser.uid === uid) {
    try {
      await firestoreUpdateUserProfile(uid, current, {
        displayName: cleanDisplay || cur.displayName,
        ffUid: cleanFf,
        mobileNumber: cleanMobile,
        upiId: cleanUpi,
      });
    } catch {
      // Non-fatal Firestore sync
    }
    try {
      const idToken = await auth.currentUser.getIdToken();
      await fetch('/api/users/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          displayName: cleanDisplay || cur.displayName,
          ffUid: cleanFf,
          mobileNumber: cleanMobile,
          upiId: cleanUpi,
        }),
      });
    } catch {
      // Non-fatal server sync
    }
  }

  return toUserProfile(db.users[idx]);
}

export async function changeUserPassword(
  uid: string,
  currentPassword: string,
  newPassword: string
): Promise<void> {
  if (!newPassword || newPassword.length < 6) {
    throw new Error('New password must be at least 6 characters.');
  }
  const db = loadDb();
  const idx = db.users.findIndex((u) => u.uid === uid);
  if (idx === -1) throw new Error('Account not found.');
  const cur = db.users[idx];

  if (cur.hasPassword || Boolean(cur.passwordHash)) {
    const ok = await verifyUserPassword(uid, currentPassword);
    if (!ok) {
      throw new Error('Current password is incorrect.');
    }
  }

  const { hash, salt } = await hashPasswordStrong(newPassword);
  db.users[idx] = {
    ...cur,
    passwordHash: hash,
    passwordSalt: salt,
    hasPassword: true,
    updatedAtMs: Date.now(),
  };
  saveDb(db);
}

// --- Settings ---

export async function getPlatformSettings(): Promise<PlatformSettings> {
  const db = loadDb();
  if (typeof window !== 'undefined' && typeof fetch === 'function') {
    try {
      const res = await fetch('/api/settings/public');
      if (res.ok) {
        const srv = (await res.json()) as {
          minDepositInr?: number;
          paidTournamentsEnabled?: boolean;
          complianceNote?: string;
        };
        if (Number.isFinite(Number(srv.minDepositInr)) && Number(srv.minDepositInr) >= 1) {
          db.settings.minDeposit = Math.round(Number(srv.minDepositInr));
        }
        if (typeof srv.paidTournamentsEnabled === 'boolean') {
          db.settings.paidTournamentsEnabled = srv.paidTournamentsEnabled;
        }
        if (typeof srv.complianceNote === 'string') {
          db.settings.complianceNote = srv.complianceNote;
        }
        saveDb(db);
      }
    } catch {
      // Fallback cleanly to cached local settings
    }
  }
  const { updatedAtMs, ...rest } = db.settings;
  return {
    ...rest,
    paidTournamentsEnabled: rest.paidTournamentsEnabled !== false,
    complianceNote: rest.complianceNote || '',
    updatedAt: Timestamp.fromMillis(updatedAtMs),
  };
}

export async function savePlatformSettings(
  updates: Omit<PlatformSettings, 'updatedAt'>
): Promise<void> {
  const db = loadDb();
  db.settings = {
    ...db.settings,
    ...updates,
    updatedAtMs: Date.now(),
  };
  saveDb(db);

  if (typeof window !== 'undefined' && typeof fetch === 'function' && inMemoryAdminToken) {
    try {
      await fetch('/api/admin/settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${inMemoryAdminToken}`,
        },
        body: JSON.stringify({
          minDepositInr: db.settings.minDeposit,
          paidTournamentsEnabled: db.settings.paidTournamentsEnabled !== false,
          complianceNote: db.settings.complianceNote || '',
        }),
      });
    } catch {
      // Non-fatal fallback
    }
  }
}

export async function saveModeArtwork(
  mode: MatchType,
  imageUrlOrDataUrl: string | null
): Promise<void> {
  const db = loadDb();
  const nextArtwork = { ...(db.settings.modeArtwork || {}) };
  const clean = imageUrlOrDataUrl?.trim();
  if (clean) {
    nextArtwork[mode] = clean;
  } else {
    delete nextArtwork[mode];
  }
  db.settings = {
    ...db.settings,
    modeArtwork: nextArtwork,
    updatedAtMs: Date.now(),
  };
  saveDb(db);
}

// --- Manual UPI Deposits & Verification ---

export async function getPublicDepositConfig(): Promise<PublicDepositConfig> {
  if (typeof window !== 'undefined' && typeof fetch === 'function') {
    try {
      const res = await fetch('/api/settings/public');
      if (res.ok) {
        const data = (await res.json()) as Partial<PublicDepositConfig>;
        const minDep = Number.isFinite(Number(data.minDepositInr))
          ? Math.max(50, Math.round(Number(data.minDepositInr)))
          : 50;
        const maxDep = Number.isFinite(Number(data.maxDepositInr))
          ? Math.max(minDep, Math.min(1999, Math.round(Number(data.maxDepositInr))))
          : 1999;
        return {
          minDepositInr: minDep,
          maxDepositInr: maxDep,
          merchantUpiId: data.merchantUpiId || MERCHANT_UPI_ID,
          merchantUpiName: data.merchantUpiName || MERCHANT_UPI_NAME,
          whatsappSupportPhone: data.whatsappSupportPhone || WHATSAPP_SUPPORT_DIGITS,
          paymentGatewaysEnabled: Boolean(data.paymentGatewaysEnabled),
          paidTournamentsEnabled: data.paidTournamentsEnabled !== false,
          complianceNote: typeof data.complianceNote === 'string' ? data.complianceNote : '',
        };
      }
    } catch {
      // Safe defaults if unreachable
    }
  }
  return {
    minDepositInr: 50,
    maxDepositInr: 1999,
    merchantUpiId: MERCHANT_UPI_ID,
    merchantUpiName: MERCHANT_UPI_NAME,
    whatsappSupportPhone: WHATSAPP_SUPPORT_DIGITS,
    paymentGatewaysEnabled: false,
    paidTournamentsEnabled: true,
    complianceNote: '',
  };
}

export async function submitManualUpiDeposit(input: {
  orderId?: string;
  amount?: number;
  utrNumber: string;
  idempotencyKey?: string;
}): Promise<DepositRequest> {
  const idToken = await getFirebaseIdTokenSafe();
  if (!idToken) {
    throw new Error('Please sign in with Google first.');
  }
  const idem =
    input.idempotencyKey?.trim() || `utr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const res = await fetch('/api/deposits/upi', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      orderId: input.orderId?.trim() || undefined,
      amount: input.amount ? Math.round(input.amount) : undefined,
      utrNumber: input.utrNumber.trim(),
      idempotencyKey: idem,
    }),
  });
  const data = (await res.json()) as { error?: string; deposit?: StoredDeposit };
  if (!res.ok || !data.deposit) {
    throw new Error(data.error || 'Could not submit UTR reference.');
  }
  const db = loadDb();
  const idx = db.deposits.findIndex((d) => d.id === data.deposit!.id);
  if (idx !== -1) {
    db.deposits[idx] = data.deposit;
  } else {
    db.deposits.unshift(data.deposit);
  }
  saveDb(db);
  return toDeposit(data.deposit);
}

export async function getUserDeposits(uid: string): Promise<DepositRequest[]> {
  const idToken = await getFirebaseIdTokenSafe();
  if (idToken) {
    try {
      const res = await fetch('/api/deposits', {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { deposits?: StoredDeposit[] };
        if (Array.isArray(data.deposits)) {
          return data.deposits.map(toDeposit);
        }
      }
    } catch {
      // Fallback to local
    }
  }
  const db = loadDb();
  return db.deposits
    .filter((d) => d.userId === uid)
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .map(toDeposit);
}

export async function adminGetAllDeposits(): Promise<DepositRequest[]> {
  if (typeof window !== 'undefined' && typeof fetch === 'function' && inMemoryAdminToken) {
    try {
      const res = await fetch('/api/admin/deposits', {
        headers: { Authorization: `Bearer ${inMemoryAdminToken}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { deposits?: StoredDeposit[] };
        if (Array.isArray(data.deposits)) {
          return data.deposits.map(toDeposit);
        }
      }
    } catch {
      // Fallback safely
    }
  }
  const db = loadDb();
  return [...db.deposits]
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .map(toDeposit);
}

export async function adminApproveDeposit(
  deposit: DepositRequest,
  adminUid: string
): Promise<void> {
  if (!inMemoryAdminToken) {
    throw new Error('Admin login required.');
  }
  const res = await fetch(`/api/admin/deposits/${encodeURIComponent(deposit.id)}/verify`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${inMemoryAdminToken}`,
    },
    body: JSON.stringify({ decision: 'approve' }),
  });
  const data = (await res.json()) as {
    error?: string;
    deposit?: StoredDeposit;
    user?: RawServerUserPayload;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Could not approve deposit.');
  }
  const db = loadDb();
  const depIdx = db.deposits.findIndex((d) => d.id === deposit.id);
  if (data.deposit) {
    if (depIdx !== -1) {
      db.deposits[depIdx] = data.deposit;
    } else {
      db.deposits.unshift(data.deposit);
    }
  } else if (depIdx !== -1) {
    db.deposits[depIdx].status = 'approved';
    db.deposits[depIdx].settlementState = 'RECONCILED';
    db.deposits[depIdx].reviewedBy = adminUid;
    db.deposits[depIdx].updatedAtMs = Date.now();
  }
  if (data.user) {
    const syncedUser = serverUserToStored(data.user);
    const uIdx = db.users.findIndex((u) => u.uid === syncedUser.uid);
    if (uIdx !== -1) {
      db.users[uIdx] = {
        ...db.users[uIdx],
        walletBalance: syncedUser.walletBalance,
        totalDeposits: syncedUser.totalDeposits,
        updatedAtMs: syncedUser.updatedAtMs,
      };
    }
  }
  saveDb(db);
}

export async function adminRejectDeposit(
  deposit: DepositRequest,
  reason: string,
  adminUid: string
): Promise<void> {
  if (!inMemoryAdminToken) {
    throw new Error('Admin login required.');
  }
  const res = await fetch(`/api/admin/deposits/${encodeURIComponent(deposit.id)}/verify`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${inMemoryAdminToken}`,
    },
    body: JSON.stringify({ decision: 'reject', reason: reason.trim() }),
  });
  const data = (await res.json()) as { error?: string; deposit?: StoredDeposit };
  if (!res.ok) {
    throw new Error(data.error || 'Could not reject deposit.');
  }
  const db = loadDb();
  const depIdx = db.deposits.findIndex((d) => d.id === deposit.id);
  if (data.deposit) {
    if (depIdx !== -1) {
      db.deposits[depIdx] = data.deposit;
    } else {
      db.deposits.unshift(data.deposit);
    }
    saveDb(db);
  } else if (depIdx !== -1) {
    db.deposits[depIdx].status = 'rejected';
    db.deposits[depIdx].settlementState = 'FAILED';
    db.deposits[depIdx].rejectionReason = reason.trim();
    db.deposits[depIdx].reviewedBy = adminUid;
    db.deposits[depIdx].updatedAtMs = Date.now();
    saveDb(db);
  }
}

export async function adminExportServerBackup(): Promise<{
  exportedAtIso: string;
  sha256: string;
  files: Record<string, unknown>;
}> {
  if (!inMemoryAdminToken) throw new Error('Admin login required.');
  const res = await fetch('/api/admin/backup/export', {
    headers: { Authorization: `Bearer ${inMemoryAdminToken}` },
  });
  if (!res.ok) {
    throw new Error('Could not export server backup.');
  }
  return (await res.json()) as {
    exportedAtIso: string;
    sha256: string;
    files: Record<string, unknown>;
  };
}

// --- Withdrawals (Unlimited & Balance-Safe Pending Hold) ---

export async function submitWithdrawalRequest(
  user: UserProfile,
  amount: number,
  upiId: string,
  idempotencyKey = ''
): Promise<void> {
  const db = loadDb();
  const cleanAmt = Math.round(amount);
  const minWd = db.settings.minWithdrawal || 101;
  if (!Number.isFinite(cleanAmt) || cleanAmt < minWd) {
    throw new Error(`Minimum withdrawal is ₹${minWd}.`);
  }
  const cleanUpi = upiId.trim();
  if (!cleanUpi || !cleanUpi.includes('@')) {
    throw new Error('Please save a valid UPI ID (e.g. name@okicici) in Profile first.');
  }

  const idToken = await getFirebaseIdTokenSafe();
  if (idToken) {
    const res = await fetch('/api/withdrawals', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        amount: cleanAmt,
        upiId: cleanUpi,
        idempotencyKey: idempotencyKey || makeId('idem'),
      }),
    });
    const data = (await res.json()) as { error?: string; withdrawal?: StoredWithdrawal };
    if (!res.ok) {
      throw new Error(data.error || 'Could not submit withdrawal request.');
    }
    if (data.withdrawal) {
      const existing = db.withdrawals.some((w) => w.id === data.withdrawal!.id);
      if (!existing) {
        db.withdrawals.unshift(data.withdrawal);
        saveDb(db);
      }
    }
    return;
  }

  const uIdx = db.users.findIndex((u) => u.uid === user.uid);
  if (uIdx === -1) throw new Error('Account not found.');
  const curUser = db.users[uIdx];
  if (curUser.isBanned) throw new Error('Suspended accounts cannot request withdrawals.');

  const pendingHeld = db.withdrawals
    .filter((w) => w.userId === user.uid && w.status === 'pending')
    .reduce((sum, w) => sum + w.amount, 0);
  const available = Math.max(0, curUser.walletBalance - pendingHeld);

  if (cleanAmt > available) {
    throw new Error(
      `Insufficient available balance. Available after ₹${pendingHeld} pending hold is ₹${available}.`
    );
  }

  const now = Date.now();
  db.withdrawals.unshift({
    id: makeId('wd'),
    userId: user.uid,
    userName: user.displayName,
    amount: cleanAmt,
    upiId: cleanUpi,
    status: 'pending',
    createdAtMs: now,
    updatedAtMs: now,
  });
  saveDb(db);
}

export async function getWithdrawalSummary(uid: string): Promise<{
  withdrawals: WithdrawalRequest[];
  walletBalance: number;
  pendingHeld: number;
  availableToWithdraw: number;
}> {
  const idToken = await getFirebaseIdTokenSafe();
  if (idToken) {
    try {
      const res = await fetch('/api/withdrawals', {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (res.ok) {
        const data = (await res.json()) as {
          withdrawals?: StoredWithdrawal[];
          walletBalance?: number;
          pendingHeld?: number;
          availableToWithdraw?: number;
        };
        const list = Array.isArray(data.withdrawals) ? data.withdrawals.map(toWithdrawal) : [];
        return {
          withdrawals: list,
          walletBalance: Number(data.walletBalance) || 0,
          pendingHeld: Number(data.pendingHeld) || 0,
          availableToWithdraw: Number(data.availableToWithdraw) || 0,
        };
      }
    } catch {
      // Fallback to local
    }
  }

  const db = loadDb();
  const user = db.users.find((u) => u.uid === uid);
  const list = db.withdrawals
    .filter((w) => w.userId === uid)
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .map(toWithdrawal);
  const pendingHeld = list
    .filter((w) => w.status === 'pending')
    .reduce((sum, w) => sum + w.amount, 0);
  const walletBalance = user?.walletBalance || 0;
  return {
    withdrawals: list,
    walletBalance,
    pendingHeld,
    availableToWithdraw: Math.max(0, walletBalance - pendingHeld),
  };
}

export async function getUserWithdrawals(uid: string): Promise<WithdrawalRequest[]> {
  const summary = await getWithdrawalSummary(uid);
  return summary.withdrawals;
}

export async function adminGetAllWithdrawals(): Promise<WithdrawalRequest[]> {
  if (typeof window !== 'undefined' && typeof fetch === 'function' && inMemoryAdminToken) {
    try {
      const res = await fetch('/api/admin/withdrawals', {
        headers: { Authorization: `Bearer ${inMemoryAdminToken}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { withdrawals?: StoredWithdrawal[] };
        if (Array.isArray(data.withdrawals)) {
          return data.withdrawals.map(toWithdrawal);
        }
      }
    } catch {
      // Fallback safely
    }
  }
  const db = loadDb();
  return [...db.withdrawals]
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .map(toWithdrawal);
}

export async function adminApproveWithdrawal(
  withdrawal: WithdrawalRequest,
  adminUid: string
): Promise<void> {
  if (typeof window !== 'undefined' && typeof fetch === 'function' && inMemoryAdminToken) {
    const res = await fetch(`/api/admin/withdrawals/${encodeURIComponent(withdrawal.id)}/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${inMemoryAdminToken}`,
      },
      body: JSON.stringify({ decision: 'approve' }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      throw new Error(data.error || 'Could not approve withdrawal.');
    }
    const db = loadDb();
    const wdIdx = db.withdrawals.findIndex((w) => w.id === withdrawal.id);
    if (wdIdx !== -1) {
      db.withdrawals[wdIdx].status = 'approved';
      db.withdrawals[wdIdx].reviewedBy = adminUid;
      db.withdrawals[wdIdx].updatedAtMs = Date.now();
    }
    const uIdx = db.users.findIndex((u) => u.uid === withdrawal.userId);
    if (uIdx !== -1) {
      db.users[uIdx].walletBalance = Math.max(0, db.users[uIdx].walletBalance - withdrawal.amount);
      db.users[uIdx].updatedAtMs = Date.now();
    }
    saveDb(db);
    return;
  }

  const db = loadDb();
  const wdIdx = db.withdrawals.findIndex((w) => w.id === withdrawal.id);
  const userIdx = db.users.findIndex((u) => u.uid === withdrawal.userId);
  if (wdIdx === -1 || userIdx === -1) throw new Error('Record not found.');
  if (db.withdrawals[wdIdx].status !== 'pending') {
    throw new Error('Withdrawal has already been processed.');
  }
  if (db.users[userIdx].walletBalance < withdrawal.amount) {
    throw new Error('User wallet balance is lower than withdrawal amount.');
  }
  const now = Date.now();
  db.users[userIdx].walletBalance -= withdrawal.amount;
  db.users[userIdx].updatedAtMs = now;
  db.withdrawals[wdIdx] = {
    ...db.withdrawals[wdIdx],
    status: 'approved',
    reviewedBy: adminUid,
    updatedAtMs: now,
  };
  db.transactions.unshift({
    id: makeId('tx'),
    userId: withdrawal.userId,
    userName: withdrawal.userName,
    type: 'withdraw',
    amount: withdrawal.amount,
    status: 'completed',
    description: `UPI Payout Sent to ${withdrawal.upiId}`,
    referenceId: withdrawal.id,
    createdAtMs: now,
  });
  db.notifications.unshift({
    id: makeId('notif'),
    userId: withdrawal.userId,
    title: 'Withdrawal Paid',
    message: `₹${withdrawal.amount} transferred to ${withdrawal.upiId}.`,
    category: 'wallet',
    isRead: false,
    createdAtMs: now,
  });
  saveDb(db);
}

export async function adminRejectWithdrawal(
  withdrawal: WithdrawalRequest,
  reason: string,
  adminUid: string
): Promise<void> {
  const cleanReason = reason.trim() || 'Verification issue';
  if (typeof window !== 'undefined' && typeof fetch === 'function' && inMemoryAdminToken) {
    const res = await fetch(`/api/admin/withdrawals/${encodeURIComponent(withdrawal.id)}/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${inMemoryAdminToken}`,
      },
      body: JSON.stringify({ decision: 'reject', reason: cleanReason }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      throw new Error(data.error || 'Could not reject withdrawal.');
    }
    const db = loadDb();
    const wdIdx = db.withdrawals.findIndex((w) => w.id === withdrawal.id);
    if (wdIdx !== -1) {
      db.withdrawals[wdIdx].status = 'rejected';
      db.withdrawals[wdIdx].rejectionReason = cleanReason;
      db.withdrawals[wdIdx].reviewedBy = adminUid;
      db.withdrawals[wdIdx].updatedAtMs = Date.now();
      saveDb(db);
    }
    return;
  }

  const db = loadDb();
  const wdIdx = db.withdrawals.findIndex((w) => w.id === withdrawal.id);
  if (wdIdx === -1) throw new Error('Withdrawal not found.');
  if (db.withdrawals[wdIdx].status !== 'pending') {
    throw new Error('Withdrawal has already been processed.');
  }
  const now = Date.now();
  db.withdrawals[wdIdx] = {
    ...db.withdrawals[wdIdx],
    status: 'rejected',
    rejectionReason: cleanReason,
    reviewedBy: adminUid,
    updatedAtMs: now,
  };
  db.notifications.unshift({
    id: makeId('notif'),
    userId: withdrawal.userId,
    title: 'Withdrawal Rejected',
    message: `Your withdrawal of ₹${withdrawal.amount} was rejected. Reason: ${cleanReason}`,
    category: 'wallet',
    isRead: false,
    createdAtMs: now,
  });
  saveDb(db);
}

// --- Matches, Sequential Unlock Sync, Room Unlock, Transactions, Users, Reports ---

function mergeServerMatchesIntoLocal(db: LocalDbState, serverMatches: StoredMatch[]): void {
  const hiddenPreserved = db.matches.filter((m) => m.isHidden && !serverMatches.some((s) => s.id === m.id));
  db.matches = [...reconcileSequentialLocks(serverMatches), ...hiddenPreserved];
}

export async function getMatches(): Promise<TournamentMatch[]> {
  const db = loadDb();
  if (typeof window !== 'undefined' && typeof fetch === 'function') {
    try {
      const res = await fetch('/api/tournaments');
      if (res.ok) {
        const data = (await res.json()) as {
          matches?: StoredMatch[];
          paidTournamentsEnabled?: boolean;
          complianceNote?: string;
        };
        if (typeof data.paidTournamentsEnabled === 'boolean') {
          db.settings.paidTournamentsEnabled = data.paidTournamentsEnabled;
        }
        if (typeof data.complianceNote === 'string') {
          db.settings.complianceNote = data.complianceNote;
        }
        if (Array.isArray(data.matches) && data.matches.length > 0) {
          mergeServerMatchesIntoLocal(db, data.matches);
          saveDb(db);
          return sortChronologicalIds(data.matches.filter((m) => !m.isHidden)).map(toMatch);
        }
      }
    } catch {
      // Fallback cleanly to reconciled localStorage matches if server offline
    }
  }
  db.matches = reconcileSequentialLocks(db.matches);
  return sortChronologicalIds(db.matches.filter((m) => !m.isHidden && ACTIVE_PRESET_IDS.has(m.id))).map(toMatch);
}

export async function getPublicWinners(): Promise<PublicWinner[]> {
  const db = loadDb();
  return [...db.publicWinners]
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .map(toWinner);
}

function upsertLocalParticipant(
  db: LocalDbState,
  incoming: Partial<StoredParticipant> & { uid: string; matchId: string }
): StoredParticipant {
  const existingIdx = db.participants.findIndex(
    (p) => p.matchId === incoming.matchId && p.uid === incoming.uid
  );
  const prev = existingIdx !== -1 ? db.participants[existingIdx] : undefined;
  const merged: StoredParticipant = {
    uid: incoming.uid,
    matchId: incoming.matchId,
    matchTitle: incoming.matchTitle || prev?.matchTitle || 'Tournament Match',
    matchType: incoming.matchType || prev?.matchType || 'Solo',
    rewardType: incoming.rewardType || prev?.rewardType || 'top_prize',
    displayName: incoming.displayName || prev?.displayName || 'Player',
    ffUid: incoming.ffUid || prev?.ffUid || '',
    mobileNumber: incoming.mobileNumber || prev?.mobileNumber || '',
    slotsBooked: Math.max(1, incoming.slotsBooked || prev?.slotsBooked || 1),
    teammateUids: Array.isArray(incoming.teammateUids)
      ? incoming.teammateUids
      : prev?.teammateUids || [],
    entryFee: incoming.entryFee ?? prev?.entryFee ?? 0,
    totalPaid: incoming.totalPaid ?? prev?.totalPaid ?? incoming.entryFee ?? prev?.entryFee ?? 0,
    paymentStatus: incoming.paymentStatus || prev?.paymentStatus || 'paid',
    refundStatus: incoming.refundStatus ?? prev?.refundStatus,
    refundTransactionId: incoming.refundTransactionId ?? prev?.refundTransactionId,
    refundedAtMs: incoming.refundedAtMs ?? prev?.refundedAtMs,
    confirmedKills: incoming.confirmedKills ?? prev?.confirmedKills ?? 0,
    resultPosition: incoming.resultPosition ?? prev?.resultPosition ?? 0,
    prizeWon: incoming.prizeWon ?? prev?.prizeWon ?? 0,
    prizePaid: incoming.prizePaid ?? prev?.prizePaid ?? false,
    joinedAtMs:
      typeof incoming.joinedAtMs === 'number' && Number.isFinite(incoming.joinedAtMs)
        ? incoming.joinedAtMs
        : prev?.joinedAtMs || Date.now(),
  };

  if (existingIdx !== -1) {
    db.participants[existingIdx] = merged;
  } else {
    db.participants.unshift(merged);
  }
  return merged;
}

export async function getUserJoinedMatches(uid: string): Promise<MatchParticipant[]> {
  if (!uid) return [];
  const db = loadDb();

  if (typeof window !== 'undefined' && typeof fetch === 'function') {
    const idToken =
      auth.currentUser && auth.currentUser.uid === uid
        ? await getFirebaseIdTokenSafe()
        : null;
    if (idToken) {
      try {
        const res = await fetch('/api/tournaments/my-matches', {
          headers: { Authorization: `Bearer ${idToken}` },
        });
        if (res.ok) {
          const data = (await res.json()) as {
            participants?: Array<Partial<StoredParticipant> & { uid: string; matchId: string }>;
          };
          if (Array.isArray(data.participants)) {
            const otherParticipants = db.participants.filter((p) => p.uid !== uid);
            const freshByMatch = new Map<string, StoredParticipant>();
            for (const sp of data.participants) {
              if (!sp || sp.uid !== uid || !sp.matchId) continue;
              const prev = freshByMatch.get(sp.matchId);
              if (!prev || (sp.joinedAtMs || 0) >= (prev.joinedAtMs || 0)) {
                const tempDb: LocalDbState = { ...db, participants: otherParticipants.slice() };
                upsertLocalParticipant(tempDb, sp);
                const normalized = tempDb.participants.find(
                  (p: StoredParticipant) => p.uid === uid && p.matchId === sp.matchId
                );
                if (normalized) {
                  freshByMatch.set(sp.matchId, normalized);
                }
              }
            }
            db.participants = [...Array.from(freshByMatch.values()), ...otherParticipants];
            saveDb(db);
          }
        }
      } catch {
        // Fallback smoothly to cached localStorage bookings when offline
      }
    }
  }

  const deduped = new Map<string, StoredParticipant>();
  for (const p of db.participants) {
    if (p.uid !== uid || !p.matchId) continue;
    const prev = deduped.get(p.matchId);
    if (!prev || (p.joinedAtMs || 0) >= (prev.joinedAtMs || 0)) {
      deduped.set(p.matchId, p);
    }
  }
  return Array.from(deduped.values())
    .sort((a, b) => (b.joinedAtMs || 0) - (a.joinedAtMs || 0))
    .map(toParticipant);
}

export async function joinMatch(
  user: UserProfile,
  match: TournamentMatch,
  slotsRequested = 1,
  teammateUids: string[] = []
): Promise<MatchParticipant> {
  const db = loadDb();
  db.matches = reconcileSequentialLocks(db.matches);
  const uIdx = db.users.findIndex((u) => u.uid === user.uid);
  const mIdx = db.matches.findIndex((m) => m.id === match.id);
  if (uIdx === -1 || mIdx === -1) throw new Error('Match or user not found.');
  const curUser = db.users[uIdx];
  const curMatch = db.matches[mIdx];

  if (curUser.isBanned) throw new Error('Your account is suspended.');
  if (
    !curUser.ffUid ||
    curUser.ffUid.length < 5 ||
    !curUser.mobileNumber ||
    curUser.mobileNumber.length < 10
  ) {
    throw new Error('Please complete your Free Fire UID and WhatsApp Number in Profile first.');
  }

  // Prevent duplicate bookings for the same match
  if (
    db.participants.some(
      (p) => p.matchId === curMatch.id && p.uid === curUser.uid && p.paymentStatus === 'paid'
    )
  ) {
    throw new Error('You have already booked slots for this match. Duplicate bookings are blocked.');
  }

  const slots = Math.floor(slotsRequested);
  const maxAllowed = curMatch.maxSlotsPerUser || MODE_TEAM_RULES[curMatch.matchType].maxSlotsPerUser;
  if (curMatch.matchType === '2v2') {
    if (!Number.isFinite(slots) || slots !== 2) {
      throw new Error(
        'Clash Squad Duo (2v2) requires exactly 2 players per team (₹30/player · ₹60 total team entry).'
      );
    }
  } else if (curMatch.matchType === '4v4') {
    if (!Number.isFinite(slots) || slots !== 4) {
      throw new Error(
        'Clash Squad 4v4 requires exactly 4 players per team (₹60/player · ₹240 total team entry).'
      );
    }
  } else if (!Number.isFinite(slots) || slots < 1 || slots > maxAllowed) {
    throw new Error(
      `For ${curMatch.matchType} matches, you can book between 1 and ${maxAllowed} slot(s).`
    );
  }

  const nowCheck = Date.now();
  const effectiveDeadline = getEffectiveJoiningDeadlineMs({
    scheduledAtMs: curMatch.scheduledAtMs,
    joiningDeadlineMs: curMatch.joiningDeadlineMs,
  });
  if (db.settings.paidTournamentsEnabled === false && curMatch.entryFee > 0) {
    throw new Error(
      db.settings.complianceNote || 'Paid-entry tournaments are currently paused for compliance review.'
    );
  }
  const regState = curMatch.registrationStatus || 'open';
  if (regState === 'paused') {
    throw new Error('Registration is temporarily paused by admin.');
  }
  if (regState === 'closed' || curMatch.status === 'cancelled' || curMatch.lifecycleStatus === 'CANCELLED' || curMatch.lifecycleStatus === 'REFUND_PROCESSING' || curMatch.lifecycleStatus === 'REFUNDED') {
    throw new Error('Registration is closed for this match.');
  }
  if (regState === 'full' || curMatch.slotsFilled >= curMatch.maxSlots) {
    throw new Error('All slots in this tournament are FULL.');
  }
  if (curMatch.status !== 'upcoming') {
    throw new Error(
      curMatch.status === 'live'
        ? 'This match has already started (Live) and registration is closed.'
        : 'This match is no longer open for joining.'
    );
  }
  if (nowCheck >= effectiveDeadline) {
    throw new Error('Joining deadline for this match has passed.');
  }
  if (curMatch.slotsFilled + slots > curMatch.maxSlots) {
    throw new Error('Not enough available slots left in this match.');
  }

  const totalFee = calculateBookingFee(curMatch.entryFee, slots);
  if (curUser.walletBalance < totalFee) {
    throw new Error(
      `Insufficient wallet balance. Need ₹${totalFee} (${slots} × ₹${curMatch.entryFee}). Please add money first.`
    );
  }

  const cleanTeammates = teammateUids
    .map((id) => id.trim().slice(0, 24))
    .filter(Boolean)
    .slice(0, Math.max(0, slots - 1));

  if (curMatch.matchType === '2v2') {
    if (cleanTeammates.length !== 1) {
      throw new Error(
        'Clash Squad Duo (2v2) requires your teammate Free Fire UID (2 distinct players total).'
      );
    }
    const uidPattern = /^\d{5,20}$/;
    const captainUid = (curUser.ffUid || '').trim();
    if (!uidPattern.test(captainUid) || !uidPattern.test(cleanTeammates[0])) {
      throw new Error(
        'Both Free Fire UIDs (captain + teammate) must be valid numeric IDs (5–20 digits).'
      );
    }
    if (captainUid === cleanTeammates[0]) {
      throw new Error(
        'Duplicate Free Fire UID detected. Captain and teammate must be unique.'
      );
    }
  } else if (curMatch.matchType === '4v4') {
    if (cleanTeammates.length !== 3) {
      throw new Error(
        'Clash Squad 4v4 requires all 3 teammate Free Fire UIDs (4 distinct players total).'
      );
    }
    const uidPattern = /^\d{5,20}$/;
    const captainUid = (curUser.ffUid || '').trim();
    if (!uidPattern.test(captainUid) || cleanTeammates.some((t) => !uidPattern.test(t))) {
      throw new Error(
        'All 4 Free Fire UIDs (captain + 3 teammates) must be valid numeric IDs (5–20 digits).'
      );
    }
    if (new Set([captainUid, ...cleanTeammates]).size !== 4) {
      throw new Error(
        'Duplicate Free Fire UID detected. Captain and all 3 teammates must be unique.'
      );
    }
  }

  // Authoritative backend atomic booking lock when running in browser
  let serverMatchesSnapshot: StoredMatch[] | null = null;
  let serverParticipantSnapshot: (Partial<StoredParticipant> & { uid: string; matchId: string }) | null = null;
  if (typeof window !== 'undefined' && typeof fetch === 'function') {
    const idToken = await getFirebaseIdTokenSafe();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (idToken) headers.Authorization = `Bearer ${idToken}`;
    const res = await fetch('/api/tournaments/join', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        matchId: curMatch.id,
        uid: curUser.uid,
        displayName: curUser.displayName,
        ffUid: curUser.ffUid,
        mobileNumber: curUser.mobileNumber,
        slotsRequested: slots,
        teammateUids: cleanTeammates,
      }),
    });
    const payload = (await res.json()) as {
      error?: string;
      matches?: StoredMatch[];
      participant?: Partial<StoredParticipant> & { uid: string; matchId: string };
    };
    if (!res.ok) {
      throw new Error(payload.error || 'Unable to lock tournament slot.');
    }
    if (Array.isArray(payload.matches)) {
      serverMatchesSnapshot = payload.matches;
    }
    if (payload.participant && payload.participant.matchId && payload.participant.uid) {
      serverParticipantSnapshot = payload.participant;
    }
  }

  const now = Date.now();
  curUser.walletBalance -= totalFee;
  curUser.totalSpent += totalFee;
  curUser.updatedAtMs = now;
  curMatch.slotsFilled += slots;
  curMatch.totalCollected = (curMatch.totalCollected || 0) + totalFee;
  curMatch.updatedAtMs = now;

  if (curMatch.slotsFilled >= curMatch.maxSlots) {
    curMatch.registrationStatus = 'full';
    curMatch.lifecycleStatus = 'CONFIRMED';
    curMatch.confirmedAtMs = curMatch.confirmedAtMs || now;
  }

  if (serverMatchesSnapshot) {
    mergeServerMatchesIntoLocal(db, serverMatchesSnapshot);
  } else {
    db.matches = reconcileSequentialLocks(db.matches, {
      now,
      allowAutoUnlock: false,
    });
  }

  const savedParticipant = upsertLocalParticipant(db, {
    uid: curUser.uid,
    matchId: curMatch.id,
    matchTitle: curMatch.title,
    matchType: curMatch.matchType,
    rewardType: curMatch.rewardType,
    displayName: curUser.displayName,
    ffUid: curUser.ffUid || '',
    mobileNumber: curUser.mobileNumber || '',
    slotsBooked: slots,
    teammateUids: cleanTeammates,
    entryFee: curMatch.entryFee,
    totalPaid: totalFee,
    paymentStatus: 'paid',
    confirmedKills: 0,
    resultPosition: 0,
    prizeWon: 0,
    prizePaid: false,
    joinedAtMs: now,
    ...(serverParticipantSnapshot || {}),
  });

  db.transactions.unshift({
    id: makeId('tx'),
    userId: curUser.uid,
    userName: curUser.displayName,
    type: 'spend',
    amount: totalFee,
    status: 'completed',
    description: `Joined ${curMatch.title} (${curMatch.matchType} · ${slots} slot${slots > 1 ? 's' : ''})`,
    referenceId: curMatch.id,
    createdAtMs: now,
  });

  // Auto-check referral bonus (₹250+ deposited & 4 matches joined)
  evaluateAndCreditReferral(curUser.uid, db);

  saveDb(db);
  return toParticipant(savedParticipant);
}

// --- 3-Match Daily IST Schedule ---

export async function getTimetable(): Promise<TimetableSlot[]> {
  const db = loadDb();
  const list =
    db.timetable && db.timetable.length === DEFAULT_TIMETABLE_SLOTS.length
      ? db.timetable
      : DEFAULT_TIMETABLE_SLOTS;
  return [...list].sort((a, b) => a.slotNumber - b.slotNumber);
}

export async function adminSaveTimetable(slots: TimetableSlot[]): Promise<void> {
  const validationError = validateTimetableSlots(slots);
  if (validationError) {
    throw new Error(validationError);
  }

  const db = loadDb();
  const now = Date.now();
  const normalized = slots.map((s, idx) => ({
    ...s,
    slotNumber: idx + 1,
    gapAfterMinutes:
      idx < slots.length - 1
        ? slots[idx + 1].startMinutesIst - (s.startMinutesIst + s.durationMinutes)
        : 0,
  }));

  db.timetable = normalized;

  // Sync the 2 daily IST Clash Squad matches' scheduled timestamps & 15m joining/room deadlines cleanly
  for (const slot of normalized) {
    const mIdx = db.matches.findIndex((m) => m.id === slot.matchId);
    if (mIdx !== -1 && db.matches[mIdx].status === 'upcoming') {
      const schedMs = getNextIstSlotEpochMs(now, slot.startMinutesIst);
      db.matches[mIdx].scheduledAtMs = schedMs;
      db.matches[mIdx].joiningDeadlineMs = schedMs - DEFAULT_JOINING_DEADLINE_LEAD_MS;
      db.matches[mIdx].unlockAtMs = schedMs - ROOM_RELEASE_LEAD_MS;
      db.matches[mIdx].extraWindowEndMs = schedMs;
      db.matches[mIdx].updatedAtMs = now;
    }
  }

  if (typeof window !== 'undefined' && typeof fetch === 'function' && inMemoryAdminToken) {
    try {
      const res = await fetch('/api/tournaments/sync-timetable', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${inMemoryAdminToken}`,
        },
        body: JSON.stringify({ slots: normalized }),
      });
      if (res.ok) {
        const data = (await res.json()) as { matches?: StoredMatch[] };
        if (Array.isArray(data.matches)) {
          mergeServerMatchesIntoLocal(db, data.matches);
        }
      }
    } catch {
      // Fall back to local reconcile
    }
  }

  db.matches = reconcileSequentialLocks(db.matches, { now });
  saveDb(db);
}

export async function fetchRoomSecret(
  matchId: string,
  _uid?: string
): Promise<{
  locked: boolean;
  code?: string;
  message?: string;
  unlockAtMs?: number;
  secret?: RoomSecret;
}> {
  if (typeof window !== 'undefined' && typeof fetch === 'function') {
    const idToken = await getFirebaseIdTokenSafe();
    if (!idToken) {
      return {
        locked: true,
        code: 'AUTH_REQUIRED',
        message: 'Sign in with your player account to view room credentials.',
      };
    }
    try {
      const res = await fetch(`/api/tournaments/${encodeURIComponent(matchId)}/room-credentials`, {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        code?: string;
        unlockAtMs?: number;
        roomId?: string;
        roomPassword?: string;
        updatedAtMs?: number;
      };
      if (res.ok && data.roomId && data.roomPassword) {
        return {
          locked: false,
          unlockAtMs: data.unlockAtMs,
          secret: {
            roomId: data.roomId,
            roomPassword: data.roomPassword,
            updatedAt: Timestamp.fromMillis(data.updatedAtMs || Date.now()),
          },
        };
      }
      return {
        locked: data.code !== 'CREDENTIALS_NOT_SET',
        code: data.code || (res.status === 404 ? 'CREDENTIALS_NOT_SET' : 'LOCKED'),
        message: data.error || 'Room credentials are not yet available.',
        unlockAtMs: data.unlockAtMs,
      };
    } catch {
      return {
        locked: true,
        code: 'NETWORK_ERROR',
        message: 'Unable to reach server to check room credentials.',
      };
    }
  }
  return { locked: true, code: 'LOCKED' };
}

export async function getUserTransactions(uid: string): Promise<WalletTransaction[]> {
  const idToken = await getFirebaseIdTokenSafe();
  if (idToken) {
    try {
      const res = await fetch('/api/transactions', {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { transactions?: StoredTransaction[] };
        if (Array.isArray(data.transactions)) {
          return data.transactions.map(toTransaction);
        }
      }
    } catch {
      // Fallback to local
    }
  }
  const db = loadDb();
  return db.transactions
    .filter((t) => t.userId === uid)
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .map(toTransaction);
}

export async function getUserNotifications(uid: string): Promise<AppNotification[]> {
  const token = inMemoryAdminToken || (await getFirebaseIdTokenSafe());
  if (token) {
    try {
      const res = await fetch('/api/notifications', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { notifications?: StoredNotification[] };
        if (Array.isArray(data.notifications)) {
          return data.notifications.map(toNotification);
        }
      }
    } catch {
      // Fallback safely
    }
  }
  const db = loadDb();
  const user = db.users.find((u) => u.uid === uid);

  if (user?.role === 'admin') {
    return db.notifications
      .filter((n) => n.userId === 'ADMIN_DEPOSITS')
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .map(toNotification);
  }

  return db.notifications
    .filter((n) => n.userId === uid || n.userId === 'ALL')
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .map(toNotification);
}

export async function markNotificationRead(notifId: string): Promise<void> {
  const db = loadDb();
  const found = db.notifications.find((n) => n.id === notifId);
  if (found) {
    found.isRead = true;
    saveDb(db);
  }
  const token = inMemoryAdminToken || (await getFirebaseIdTokenSafe());
  if (token) {
    try {
      await fetch(`/api/notifications/${encodeURIComponent(notifId)}/read`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch {
      // Non-fatal
    }
  }
}

export async function submitPlayerReport(
  user: UserProfile,
  reportedFfUid: string,
  reason: string,
  matchTitle?: string
): Promise<void> {
  const db = loadDb();
  db.reports.unshift({
    id: makeId('rep'),
    reporterUid: user.uid,
    reporterName: user.displayName,
    reportedFfUid: reportedFfUid.trim(),
    matchTitle: (matchTitle || '').trim(),
    reason: reason.trim(),
    status: 'open',
    createdAtMs: Date.now(),
  });
  saveDb(db);
}

export type AdminTournamentControlAction =
  | 'open_registration'
  | 'close_registration'
  | 'pause_registration'
  | 'start_match'
  | 'unlock_next'
  | 'mark_full'
  | 'mark_completed'
  | 'set_capacity'
  | 'recover_unlock_next'
  | 'recover_recreate_slot';

export async function adminTournamentAction(
  matchId: string,
  action: AdminTournamentControlAction,
  payload?: { maxSlots?: number }
): Promise<TournamentMatch[]> {
  const db = loadDb();
  const now = Date.now();

  if (typeof window !== 'undefined' && typeof fetch === 'function' && inMemoryAdminToken) {
    const res = await fetch(`/api/tournaments/${encodeURIComponent(matchId)}/admin-action`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${inMemoryAdminToken}`,
      },
      body: JSON.stringify({ action, ...(payload || {}) }),
    });
    const data = (await res.json()) as { error?: string; matches?: StoredMatch[] };
    if (!res.ok) {
      throw new Error(data.error || 'Could not update tournament registration status.');
    }
    if (Array.isArray(data.matches)) {
      mergeServerMatchesIntoLocal(db, data.matches);
      saveDb(db);
      return sortChronologicalIds(db.matches).map(toMatch);
    }
  }

  const mIdx = db.matches.findIndex((m) => m.id === matchId);
  if (mIdx === -1) throw new Error('Match not found.');
  const cur = db.matches[mIdx];
  let preferMatchId: string | undefined;
  let allowAutoUnlock = false;

  if (action === 'open_registration') {
    if (cur.status === 'completed' || cur.status === 'cancelled' || cur.status === 'live') {
      throw new Error('Cannot open registration on a live, completed, or cancelled match.');
    }
    if (cur.slotsFilled >= cur.maxSlots) {
      throw new Error('Match slots are full. Increase capacity first.');
    }
    cur.registrationStatus = 'open';
    cur.unlockedAtMs = now;
    preferMatchId = cur.id;
  } else if (action === 'pause_registration') {
    cur.registrationStatus = 'paused';
  } else if (action === 'close_registration') {
    cur.registrationStatus = 'closed';
  } else if (action === 'start_match') {
    if (cur.status === 'completed' || cur.status === 'cancelled') {
      throw new Error('Cannot start a completed or cancelled match.');
    }
    cur.status = 'live';
    cur.startedAtMs = cur.startedAtMs || now;
    cur.registrationStatus = cur.slotsFilled >= cur.maxSlots ? 'full' : 'closed';
  } else if (action === 'mark_full') {
    cur.registrationStatus = 'full';
    if (cur.slotsFilled < cur.maxSlots) {
      cur.maxSlots = Math.max(cur.slotsFilled, 1);
    }
    // Next match strictly stays locked until this match is COMPLETED.
  } else if (action === 'mark_completed') {
    cur.status = 'completed';
    cur.registrationStatus = 'completed';
    cur.lifecycleStatus = 'COMPLETED';
    cur.completedAtMs = now;
  } else if (action === 'unlock_next' || action === 'recover_unlock_next') {
    cur.registrationStatus = 'open';
    cur.unlockedAtMs = now;
  } else if (action === 'recover_recreate_slot') {
    if (cur.status !== 'cancelled') {
      throw new Error('Only a cancelled match can be re-created.');
    }
    cur.recoveryResolved = true;
    const schedMs = now + 45 * 60 * 1000;
    const deadlineMs = schedMs - DEFAULT_JOINING_DEADLINE_LEAD_MS;
    cur.scheduledAtMs = schedMs;
    cur.joiningDeadlineMs = deadlineMs;
    cur.unlockAtMs = schedMs - ROOM_RELEASE_LEAD_MS;
    cur.extraWindowEndMs = schedMs;
    cur.slotsFilled = 0;
    cur.totalCollected = 0;
    cur.totalPayout = 0;
    cur.status = 'upcoming';
    cur.registrationStatus = 'open';
    cur.lifecycleStatus = 'JOINING';
    cur.confirmedAtMs = undefined;
    cur.cancelledAtMs = undefined;
    cur.cancellationReason = undefined;
    cur.refundStatus = undefined;
    cur.roomCredentialsReleased = false;
    cur.roomCredentialsReleasedAtMs = undefined;
    cur.hasRoomCredentials = false;
    cur.startedAtMs = undefined;
    cur.completedAtMs = undefined;
    cur.winnersSummary = '';
  } else if (action === 'set_capacity') {
    const cap = Math.round(Number(payload?.maxSlots));
    if (!Number.isFinite(cap) || cap < Math.max(2, cur.slotsFilled) || cap > 200) {
      throw new Error(
        `Capacity must be between ${Math.max(2, cur.slotsFilled)} and 200.`
      );
    }
    cur.maxSlots = cap;
    if (cur.slotsFilled >= cap && cur.status !== 'completed' && cur.status !== 'cancelled') {
      cur.registrationStatus = 'full';
    } else if (cur.registrationStatus === 'full' && cur.slotsFilled < cap) {
      cur.registrationStatus = 'locked';
    }
  }

  cur.updatedAtMs = now;
  db.matches = reconcileSequentialLocks(db.matches, {
    now,
    preferMatchId,
    allowAutoUnlock,
  });
  saveDb(db);
  return sortChronologicalIds(db.matches).map(toMatch);
}

export async function adminSaveMatch(input: {
  id?: string;
  title: string;
  tournamentGroup?: TournamentGroup;
  matchType: MatchType;
  rewardType: RewardType;
  mapName: string;
  scheduledDate: Date;
  joiningDeadlineDate?: Date;
  entryFee: number;
  perKillReward?: number;
  fixedPrizes?: Record<number, number>;
  prizePool?: number;
  prizeBreakdown?: string;
  maxSlots: number;
  isSpecialEvent: boolean;
  customImageUrl?: string;
}): Promise<string> {
  const db = loadDb();
  const now = Date.now();
  const schedMs = input.scheduledDate.getTime();
  const unlockMs = schedMs - ROOM_RELEASE_LEAD_MS;
  const joiningDeadlineMs = input.joiningDeadlineDate
    ? Math.min(schedMs - 60_000, input.joiningDeadlineDate.getTime())
    : schedMs - DEFAULT_JOINING_DEADLINE_LEAD_MS;

  const isBurmunda =
    input.tournamentGroup === 'burmunda_classic' ||
    isBurmundaClassicMatch(input.mapName, input.tournamentGroup);

  const teamRules = MODE_TEAM_RULES[input.matchType];
  const resolvedFee = Math.max(0, Math.round(input.entryFee));
  const resolvedMaxSlots = Math.max(2, Math.round(input.maxSlots || teamRules.maxSlots));
  const cleanCustomImage = input.customImageUrl?.trim() || undefined;

  let resolvedPerKill = 0;
  let resolvedFixedPrizes: Record<number, number> = {};
  let resolvedPool = 0;
  let resolvedBreakdown = (input.prizeBreakdown || '').trim();

  if (input.rewardType === 'per_kill') {
    resolvedPerKill = Math.max(1, Math.round(input.perKillReward || 20));
    resolvedFixedPrizes = {};
    resolvedPool = 0;
    resolvedBreakdown = resolvedBreakdown || formatPrizeBreakdown('per_kill', resolvedPerKill);
  } else {
    resolvedPerKill = 0;
    const rawFixed = input.fixedPrizes || {};
    const top1 = Math.max(0, Math.round(rawFixed[1] || 0));
    const top2 = Math.max(0, Math.round(rawFixed[2] || 0));
    const top3 = Math.max(0, Math.round(rawFixed[3] || 0));
    if (top1 > 0) resolvedFixedPrizes[1] = top1;
    if (top2 > 0) resolvedFixedPrizes[2] = top2;
    if (top3 > 0) resolvedFixedPrizes[3] = top3;
    const sumFixed = top1 + top2 + top3;
    resolvedPool = sumFixed > 0 ? sumFixed : Math.max(0, Math.round(input.prizePool || 0));
    resolvedBreakdown =
      resolvedBreakdown || formatPrizeBreakdown('top_prize', 0, resolvedFixedPrizes);
  }

  let savedId = input.id;
  if (typeof window !== 'undefined' && typeof fetch === 'function' && inMemoryAdminToken) {
    try {
      const res = await fetch('/api/tournaments/save', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${inMemoryAdminToken}`,
        },
        body: JSON.stringify({
          id: input.id,
          title: input.title.trim(),
          tournamentGroup: input.tournamentGroup || (isBurmunda ? 'bermuda_per_kill' : 'other'),
          matchType: input.matchType,
          rewardType: input.rewardType,
          mapName: isBurmunda ? 'Burmunda Classic' : input.mapName.trim(),
          scheduledAtMs: schedMs,
          joiningDeadlineMs,
          unlockAtMs: unlockMs,
          entryFee: resolvedFee,
          perKillReward: resolvedPerKill,
          fixedPrizes: resolvedFixedPrizes,
          prizePool: resolvedPool,
          prizeBreakdown: resolvedBreakdown,
          maxSlots: resolvedMaxSlots,
          isSpecialEvent: input.isSpecialEvent,
          customImageUrl: cleanCustomImage,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { id?: string; matches?: StoredMatch[] };
        if (data.id) savedId = data.id;
        if (Array.isArray(data.matches)) {
          mergeServerMatchesIntoLocal(db, data.matches);
          saveDb(db);
          return savedId || '';
        }
      }
    } catch {
      // Fallback to local
    }
  }

  if (savedId) {
    const idx = db.matches.findIndex((m) => m.id === savedId);
    if (idx !== -1) {
      db.matches[idx] = {
        ...db.matches[idx],
        title: input.title.trim(),
        tournamentGroup: isBurmunda ? 'burmunda_classic' : 'other',
        matchType: input.matchType,
        rewardType: input.rewardType,
        mapName: isBurmunda ? 'Burmunda Classic' : input.mapName.trim(),
        scheduledAtMs: schedMs,
        joiningDeadlineMs,
        unlockAtMs: unlockMs,
        extraWindowEndMs: schedMs + EXTRA_JOINING_WINDOW_MS,
        entryFee: resolvedFee,
        perKillReward: resolvedPerKill,
        fixedPrizes: resolvedFixedPrizes,
        playersPerTeam: teamRules.playersPerTeam,
        maxSlotsPerUser: teamRules.maxSlotsPerUser,
        prizePool: resolvedPool,
        prizeBreakdown: resolvedBreakdown,
        maxSlots: resolvedMaxSlots,
        isSpecialEvent: input.isSpecialEvent,
        customImageUrl: cleanCustomImage,
        updatedAtMs: now,
      };
      db.matches = reconcileSequentialLocks(db.matches, { now });
      saveDb(db);
      return savedId;
    }
  }

  const id = savedId || makeId('match');
  db.matches.push({
    id,
    title: input.title.trim(),
    tournamentGroup: isBurmunda ? 'burmunda_classic' : 'other',
    matchType: input.matchType,
    rewardType: input.rewardType,
    mapName: isBurmunda ? 'Burmunda Classic' : input.mapName.trim(),
    scheduledAtMs: schedMs,
    joiningDeadlineMs,
    unlockAtMs: unlockMs,
    extraWindowEndMs: schedMs + EXTRA_JOINING_WINDOW_MS,
    entryFee: resolvedFee,
    perKillReward: resolvedPerKill,
    fixedPrizes: resolvedFixedPrizes,
    playersPerTeam: teamRules.playersPerTeam,
    maxSlotsPerUser: teamRules.maxSlotsPerUser,
    prizePool: resolvedPool,
    prizeBreakdown: resolvedBreakdown,
    maxSlots: resolvedMaxSlots,
    slotsFilled: 0,
    totalCollected: 0,
    totalPayout: 0,
    status: 'upcoming',
    registrationStatus: 'open',
    lifecycleStatus: 'JOINING',
    hasRoomCredentials: false,
    winnersSummary: '',
    isSpecialEvent: input.isSpecialEvent,
    customImageUrl: cleanCustomImage,
    createdAtMs: now,
    updatedAtMs: now,
  });
  db.matches = reconcileSequentialLocks(db.matches, { now });
  saveDb(db);
  return id;
}

export async function adminDeleteMatch(matchId: string): Promise<void> {
  const db = loadDb();
  if (typeof window !== 'undefined' && typeof fetch === 'function' && inMemoryAdminToken) {
    try {
      const res = await fetch(`/api/tournaments/${encodeURIComponent(matchId)}/admin-action`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${inMemoryAdminToken}`,
        },
        body: JSON.stringify({ action: 'delete_match' }),
      });
      if (res.ok) {
        const data = (await res.json()) as { matches?: StoredMatch[] };
        if (Array.isArray(data.matches)) {
          mergeServerMatchesIntoLocal(db, data.matches);
          saveDb(db);
          return;
        }
      }
    } catch {
      // Local fallback
    }
  }
  db.matches = reconcileSequentialLocks(db.matches.filter((m) => m.id !== matchId));
  saveDb(db);
}

export async function adminGetMatchParticipants(matchId: string): Promise<MatchParticipant[]> {
  const db = loadDb();
  const local = db.participants.filter((p) => p.matchId === matchId).map(toParticipant);
  if (typeof window !== 'undefined' && typeof fetch === 'function' && inMemoryAdminToken) {
    try {
      const res = await fetch(`/api/tournaments/${encodeURIComponent(matchId)}/participants`, {
        headers: { Authorization: `Bearer ${inMemoryAdminToken}` },
      });
      if (res.ok) {
        const data = (await res.json()) as {
          participants?: Array<
            Omit<MatchParticipant, 'joinedAt'> & { joinedAtMs: number; confirmedKills?: number; resultPosition?: number; prizeWon?: number }
          >;
        };
        if (Array.isArray(data.participants)) {
          const byUid = new Map<string, MatchParticipant>();
          for (const lp of local) byUid.set(lp.uid, lp);
          for (const sp of data.participants) {
            if (!byUid.has(sp.uid)) {
              byUid.set(sp.uid, {
                ...sp,
                confirmedKills: sp.confirmedKills || 0,
                resultPosition: sp.resultPosition || 0,
                prizeWon: sp.prizeWon || 0,
                joinedAt: Timestamp.fromMillis(sp.joinedAtMs || Date.now()),
              });
            }
          }
          return Array.from(byUid.values());
        }
      }
    } catch {
      // Fallback safely
    }
  }
  return local;
}

export async function adminPublishRoomCredentials(
  match: TournamentMatch,
  roomId: string,
  roomPassword: string
): Promise<void> {
  const cleanRoomId = roomId.trim();
  const cleanPass = roomPassword.trim();
  if (!cleanRoomId || !cleanPass) {
    throw new Error('Room ID and Room Password are both required.');
  }

  if (typeof window !== 'undefined' && typeof fetch === 'function' && inMemoryAdminToken) {
    const res = await fetch(`/api/tournaments/${encodeURIComponent(match.id)}/room-credentials`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${inMemoryAdminToken}`,
      },
      body: JSON.stringify({ roomId: cleanRoomId, roomPassword: cleanPass }),
    });
    const payload = (await res.json().catch(() => ({}))) as { error?: string; matches?: StoredMatch[] };
    if (!res.ok) {
      throw new Error(payload.error || 'Could not save room credentials on server.');
    }
    const db = loadDb();
    if (Array.isArray(payload.matches)) {
      mergeServerMatchesIntoLocal(db, payload.matches);
    } else {
      const mIdx = db.matches.findIndex((m) => m.id === match.id);
      if (mIdx !== -1) {
        db.matches[mIdx].hasRoomCredentials = true;
        db.matches[mIdx].updatedAtMs = Date.now();
      }
    }
    saveDb(db);
    return;
  }

  throw new Error('Admin session token missing. Please re-authenticate as admin.');
}

/**
 * Authoritative Per-Kill Reward Processor:
 * Computes reward strictly as (confirmedKills * perKillReward). Never combines top rank prizes.
 */
export async function adminPublishPerKillResults(
  matchId: string,
  entries: Array<{ uid: string; confirmedKills: number }>,
  adminUid: string
): Promise<number> {
  const db = loadDb();
  const adminUser = db.users.find((u) => u.uid === adminUid && u.role === 'admin');
  if (!adminUser) throw new Error('Admin authorization required.');

  const mIdx = db.matches.findIndex((m) => m.id === matchId);
  if (mIdx === -1) throw new Error('Match not found.');
  const curMatch = db.matches[mIdx];

  if (curMatch.rewardType !== 'per_kill') {
    throw new Error('This match is configured as Top Prize, not Per Kill.');
  }
  if (curMatch.status === 'completed') {
    throw new Error('Rewards have already been processed for this match.');
  }
  if (curMatch.perKillReward <= 0) {
    throw new Error('Invalid per-kill reward configuration.');
  }

  const seenUids = new Set<string>();
  const now = Date.now();
  let totalPaidOut = 0;
  const summaryParts: string[] = [];

  for (const entry of entries) {
    if (!entry.uid || seenUids.has(entry.uid)) continue;
    seenUids.add(entry.uid);

    const pIdx = db.participants.findIndex(
      (p) => p.matchId === matchId && p.uid === entry.uid && p.paymentStatus === 'paid'
    );
    if (pIdx === -1) continue;
    if (db.participants[pIdx].prizePaid) continue;

    const kills = Math.max(0, Math.floor(entry.confirmedKills));
    const reward = calculatePerKillReward(kills, curMatch.perKillReward);

    db.participants[pIdx].confirmedKills = kills;
    db.participants[pIdx].resultPosition = 0;
    db.participants[pIdx].prizeWon = reward;
    db.participants[pIdx].prizePaid = true;

    if (reward > 0) {
      totalPaidOut += reward;
      const participant = db.participants[pIdx];
      summaryParts.push(`${participant.displayName}: ${kills} kills (₹${reward})`);

      const uIdx = db.users.findIndex((u) => u.uid === participant.uid);
      if (uIdx !== -1) {
        db.users[uIdx].walletBalance += reward;
        db.users[uIdx].totalWinnings += reward;
        db.users[uIdx].updatedAtMs = now;
      }

      db.transactions.unshift({
        id: makeId('tx'),
        userId: participant.uid,
        userName: participant.displayName,
        type: 'win',
        amount: reward,
        status: 'completed',
        description: `Per-Kill Reward (${kills} kills × ₹${curMatch.perKillReward}) in ${curMatch.title}`,
        referenceId: curMatch.id,
        createdAtMs: now,
      });

      db.publicWinners.unshift({
        id: makeId('win'),
        matchId: curMatch.id,
        matchTitle: curMatch.title,
        matchType: curMatch.matchType,
        playerName: participant.displayName,
        position: kills,
        prizeAmount: reward,
        createdAtMs: now,
      });

      db.notifications.unshift({
        id: makeId('notif'),
        userId: participant.uid,
        title: 'Per-Kill Prize Credited',
        message: `${kills} confirmed kills × ₹${curMatch.perKillReward} = ₹${reward} credited for ${curMatch.title}.`,
        category: 'match',
        isRead: false,
        createdAtMs: now,
      });
    }
  }

  const summary =
    summaryParts.length > 0 ? summaryParts.join(' · ') : 'Completed (0 paid kills)';
  db.matches[mIdx].status = 'completed';
  db.matches[mIdx].registrationStatus = 'completed';
  db.matches[mIdx].completedAtMs = now;
  db.matches[mIdx].totalPayout = (db.matches[mIdx].totalPayout || 0) + totalPaidOut;
  db.matches[mIdx].lifecycleStatus = 'COMPLETED';
  db.matches[mIdx].winnersSummary = summary;
  db.matches[mIdx].updatedAtMs = now;
  db.matches = reconcileSequentialLocks(db.matches, { now });

  if (typeof window !== 'undefined' && typeof fetch === 'function' && inMemoryAdminToken) {
    try {
      const res = await fetch(`/api/tournaments/${encodeURIComponent(matchId)}/admin-action`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${inMemoryAdminToken}`,
        },
        body: JSON.stringify({
          action: 'mark_completed',
          winnersSummary: summary,
          totalPayout: db.matches[mIdx].totalPayout,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { matches?: StoredMatch[] };
        if (Array.isArray(data.matches)) {
          mergeServerMatchesIntoLocal(db, data.matches);
        }
      }

      const verifiedEntries = entries.map((e) => ({
        uid: e.uid,
        confirmedKills: Math.max(0, Math.floor(e.confirmedKills)),
        prizeAmount: calculatePerKillReward(
          Math.max(0, Math.floor(e.confirmedKills)),
          curMatch.perKillReward
        ),
      }));
      await fetch(`/api/admin/tournaments/${encodeURIComponent(matchId)}/record-results`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${inMemoryAdminToken}`,
        },
        body: JSON.stringify({ entries: verifiedEntries }),
      });
    } catch {
      // Already reconciled locally
    }
  }

  saveDb(db);
  return totalPaidOut;
}

/**
 * Authoritative Top-Prize Processor:
 * Pays strictly according to final rank from the match's fixed prize table. Never combines per-kill rewards.
 */
export async function adminPublishTopPrizeResults(
  matchId: string,
  rankings: Array<{ uid: string; position: number; customPrizeAmount?: number }>,
  adminUid: string
): Promise<number> {
  const db = loadDb();
  const adminUser = db.users.find((u) => u.uid === adminUid && u.role === 'admin');
  if (!adminUser) throw new Error('Admin authorization required.');

  const mIdx = db.matches.findIndex((m) => m.id === matchId);
  if (mIdx === -1) throw new Error('Match not found.');
  const curMatch = db.matches[mIdx];

  if (curMatch.rewardType !== 'top_prize') {
    throw new Error('This match is configured as Per Kill, not Top Prize.');
  }
  if (curMatch.status === 'completed') {
    throw new Error('Rewards have already been processed for this match.');
  }

  const isBurmunda = isBurmundaClassicMatch(curMatch.mapName, curMatch.tournamentGroup);
  const fixedTable = curMatch.fixedPrizes || {};
  const seenUids = new Set<string>();
  const seenRanks = new Set<number>();
  const now = Date.now();
  let totalPaidOut = 0;
  const summaryParts: string[] = [];

  for (const row of rankings) {
    if (!row.uid) continue;
    const rank = Math.floor(row.position);
    if (rank < 1) throw new Error('Rank must be 1 or greater.');
    if (seenUids.has(row.uid)) throw new Error('Same player/team cannot be assigned multiple ranks.');
    if (seenRanks.has(rank)) throw new Error(`Duplicate rank #${rank} is not allowed.`);
    seenUids.add(row.uid);
    seenRanks.add(rank);

    const pIdx = db.participants.findIndex(
      (p) => p.matchId === matchId && p.uid === row.uid && p.paymentStatus === 'paid'
    );
    if (pIdx === -1) throw new Error('Selected winner is not a paid participant in this match.');
    if (db.participants[pIdx].prizePaid) continue;

    let prizeAmount = 0;
    if (fixedTable[rank] !== undefined && fixedTable[rank] > 0) {
      prizeAmount = fixedTable[rank];
    } else if (!isBurmunda || Object.keys(fixedTable).length === 0) {
      prizeAmount = Math.max(0, Math.round(row.customPrizeAmount ?? 0));
    } else {
      throw new Error(
        `Rank #${rank} has no prize configured for ${curMatch.title} (${curMatch.prizeBreakdown}).`
      );
    }

    db.participants[pIdx].confirmedKills = 0;
    db.participants[pIdx].resultPosition = rank;
    db.participants[pIdx].prizeWon = prizeAmount;
    db.participants[pIdx].prizePaid = true;

    const participant = db.participants[pIdx];
    summaryParts.push(`#${rank} ${participant.displayName} (₹${prizeAmount})`);

    if (prizeAmount > 0) {
      totalPaidOut += prizeAmount;
      const uIdx = db.users.findIndex((u) => u.uid === participant.uid);
      if (uIdx !== -1) {
        db.users[uIdx].walletBalance += prizeAmount;
        db.users[uIdx].totalWinnings += prizeAmount;
        db.users[uIdx].updatedAtMs = now;
      }

      db.transactions.unshift({
        id: makeId('tx'),
        userId: participant.uid,
        userName: participant.displayName,
        type: 'win',
        amount: prizeAmount,
        status: 'completed',
        description: `Top Prize #${rank} in ${curMatch.title}`,
        referenceId: curMatch.id,
        createdAtMs: now,
      });

      db.publicWinners.unshift({
        id: makeId('win'),
        matchId: curMatch.id,
        matchTitle: curMatch.title,
        matchType: curMatch.matchType,
        playerName: participant.displayName,
        position: rank,
        prizeAmount,
        createdAtMs: now,
      });

      db.notifications.unshift({
        id: makeId('notif'),
        userId: participant.uid,
        title: 'Match Prize Credited',
        message: `Congrats! You placed #${rank} in ${curMatch.title} and won ₹${prizeAmount}.`,
        category: 'match',
        isRead: false,
        createdAtMs: now,
      });
    }
  }

  if (summaryParts.length === 0) {
    throw new Error('Select at least one valid ranked winner before publishing.');
  }

  const summary = summaryParts.join(' · ');
  db.matches[mIdx].status = 'completed';
  db.matches[mIdx].registrationStatus = 'completed';
  db.matches[mIdx].completedAtMs = now;
  db.matches[mIdx].totalPayout = (db.matches[mIdx].totalPayout || 0) + totalPaidOut;
  db.matches[mIdx].lifecycleStatus = 'COMPLETED';
  db.matches[mIdx].winnersSummary = summary;
  db.matches[mIdx].updatedAtMs = now;
  db.matches = reconcileSequentialLocks(db.matches, { now });

  if (typeof window !== 'undefined' && typeof fetch === 'function' && inMemoryAdminToken) {
    try {
      const res = await fetch(`/api/tournaments/${encodeURIComponent(matchId)}/admin-action`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${inMemoryAdminToken}`,
        },
        body: JSON.stringify({
          action: 'mark_completed',
          winnersSummary: summary,
          totalPayout: db.matches[mIdx].totalPayout,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { matches?: StoredMatch[] };
        if (Array.isArray(data.matches)) {
          mergeServerMatchesIntoLocal(db, data.matches);
        }
      }

      const paidParticipants = db.participants.filter(
        (p) => p.matchId === matchId && p.paymentStatus === 'paid'
      );
      const verifiedEntries = paidParticipants.map((p) => {
        const rankMatch = rankings.find((r) => r.uid === p.uid);
        return {
          uid: p.uid,
          confirmedKills: 0,
          resultPosition: rankMatch ? Math.floor(rankMatch.position) : 0,
          prizeAmount: p.prizeWon || 0,
        };
      });
      if (verifiedEntries.length > 0) {
        await fetch(`/api/admin/tournaments/${encodeURIComponent(matchId)}/record-results`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${inMemoryAdminToken}`,
          },
          body: JSON.stringify({ entries: verifiedEntries }),
        });
      }
    } catch {
      // Already reconciled locally
    }
  }

  saveDb(db);
  return totalPaidOut;
}

export async function adminCancelMatchWithRefund(
  match: TournamentMatch,
  reason = 'Cancelled by admin'
): Promise<number> {
  const cleanReason = reason.trim().slice(0, 200) || 'Cancelled by admin';
  const db = loadDb();

  if (typeof window !== 'undefined' && typeof fetch === 'function' && inMemoryAdminToken) {
    const res = await fetch(`/api/tournaments/${encodeURIComponent(match.id)}/admin-action`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${inMemoryAdminToken}`,
      },
      body: JSON.stringify({ action: 'cancel_match', reason: cleanReason }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
      matches?: StoredMatch[];
      refundedCount?: number;
    };
    if (!res.ok) {
      throw new Error(data.error || 'Could not cancel match on server.');
    }
    if (Array.isArray(data.matches)) {
      mergeServerMatchesIntoLocal(db, data.matches);
    }
    saveDb(db);
    return data.refundedCount ?? 0;
  }

  const now = Date.now();
  const mIdx = db.matches.findIndex((m) => m.id === match.id);
  if (mIdx !== -1) {
    db.matches[mIdx].status = 'cancelled';
    db.matches[mIdx].registrationStatus = 'cancelled';
    db.matches[mIdx].lifecycleStatus = 'REFUNDED';
    db.matches[mIdx].cancelledAtMs = now;
    db.matches[mIdx].cancellationReason = cleanReason;
    db.matches[mIdx].updatedAtMs = now;
  }
  let count = 0;
  for (const p of db.participants) {
    if (p.matchId === match.id && p.paymentStatus === 'paid') {
      p.paymentStatus = 'refunded';
      p.refundStatus = 'completed';
      count++;
      const refundAmount = p.totalPaid || p.entryFee;
      const uIdx = db.users.findIndex((u) => u.uid === p.uid);
      if (uIdx !== -1 && refundAmount > 0) {
        db.users[uIdx].walletBalance += refundAmount;
        db.transactions.unshift({
          id: makeId('tx'),
          userId: p.uid,
          userName: p.displayName,
          type: 'refund',
          amount: refundAmount,
          status: 'completed',
          description: `Match Cancelled Refund: ${match.title} (${cleanReason})`,
          referenceId: match.id,
          createdAtMs: now,
        });
      }
      db.notifications.unshift({
        id: makeId('notif'),
        userId: p.uid,
        title: 'Match Cancelled — Refunded',
        message: `${match.title} was cancelled (${cleanReason}). ₹${refundAmount} refunded to your wallet.`,
        category: 'match',
        isRead: false,
        createdAtMs: now,
      });
    }
  }
  saveDb(db);
  return count;
}

export interface AdminTournamentOverview {
  matches: TournamentMatch[];
  archivedMatches: ArchivedMatchSummary[];
  refundRecords: RefundRecord[];
  automationJobs: AutomationJobLog[];
  missingRoomAlerts: Array<{ matchId: string; title: string; scheduledAtMs: number }>;
  paidTournamentsEnabled: boolean;
  complianceNote: string;
  serverTimeMs: number;
}

export async function adminGetTournamentOverview(): Promise<AdminTournamentOverview> {
  if (!inMemoryAdminToken) {
    throw new Error('Admin session token missing.');
  }
  const res = await fetch('/api/admin/tournaments/overview', {
    headers: { Authorization: `Bearer ${inMemoryAdminToken}` },
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    matches?: StoredMatch[];
    archivedMatches?: ArchivedMatchSummary[];
    refundRecords?: RefundRecord[];
    automationJobs?: AutomationJobLog[];
    missingRoomAlerts?: Array<{ matchId: string; title: string; scheduledAtMs: number }>;
    paidTournamentsEnabled?: boolean;
    complianceNote?: string;
    serverTimeMs?: number;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Could not load tournament automation overview.');
  }
  const rawMatches = Array.isArray(data.matches) ? data.matches : [];
  if (rawMatches.length > 0) {
    const db = loadDb();
    mergeServerMatchesIntoLocal(db, rawMatches);
    saveDb(db);
  }
  return {
    matches: rawMatches.map(toMatch),
    archivedMatches: Array.isArray(data.archivedMatches) ? data.archivedMatches : [],
    refundRecords: Array.isArray(data.refundRecords) ? data.refundRecords : [],
    automationJobs: Array.isArray(data.automationJobs) ? data.automationJobs : [],
    missingRoomAlerts: Array.isArray(data.missingRoomAlerts) ? data.missingRoomAlerts : [],
    paidTournamentsEnabled: data.paidTournamentsEnabled !== false,
    complianceNote: data.complianceNote || '',
    serverTimeMs: data.serverTimeMs || Date.now(),
  };
}

export async function adminRunTournamentAutomation(): Promise<{
  summary: Record<string, unknown>;
  matches: TournamentMatch[];
}> {
  if (!inMemoryAdminToken) throw new Error('Admin session token missing.');
  const res = await fetch('/api/admin/tournaments/run-automation', {
    method: 'POST',
    headers: { Authorization: `Bearer ${inMemoryAdminToken}` },
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    summary?: Record<string, unknown>;
    matches?: StoredMatch[];
  };
  if (!res.ok) throw new Error(data.error || 'Automation run failed.');
  const rawMatches = Array.isArray(data.matches) ? data.matches : [];
  if (rawMatches.length > 0) {
    const db = loadDb();
    mergeServerMatchesIntoLocal(db, rawMatches);
    saveDb(db);
  }
  return { summary: data.summary || {}, matches: rawMatches.map(toMatch) };
}

export async function adminArchiveOldMatches(): Promise<{
  archivedCount: number;
  refundedParticipantsCount: number;
  totalRefundedInr: number;
  failedRefundsCount: number;
  matches: TournamentMatch[];
}> {
  if (!inMemoryAdminToken) throw new Error('Admin session token missing.');
  const res = await fetch('/api/admin/tournaments/archive-and-reset', {
    method: 'POST',
    headers: { Authorization: `Bearer ${inMemoryAdminToken}` },
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    archivedCount?: number;
    newlyArchivedCount?: number;
    refundedParticipantsCount?: number;
    totalRefundedInr?: number;
    failedRefundsCount?: number;
    matches?: StoredMatch[];
  };
  if (!res.ok) throw new Error(data.error || 'Archive sync failed.');
  const rawMatches = Array.isArray(data.matches) ? data.matches : [];
  const db = loadDb();
  mergeServerMatchesIntoLocal(db, rawMatches);
  saveDb(db);
  return {
    archivedCount: data.newlyArchivedCount ?? data.archivedCount ?? 0,
    refundedParticipantsCount: data.refundedParticipantsCount || 0,
    totalRefundedInr: data.totalRefundedInr || 0,
    failedRefundsCount: data.failedRefundsCount || 0,
    matches: rawMatches.map(toMatch),
  };
}

export async function adminRetryFailedRefunds(matchId: string): Promise<{
  refundedCount: number;
  failedCount: number;
  skippedCount: number;
}> {
  if (!inMemoryAdminToken) throw new Error('Admin session token missing.');
  const res = await fetch(`/api/admin/tournaments/${encodeURIComponent(matchId)}/retry-refunds`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${inMemoryAdminToken}` },
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    refundedCount?: number;
    failedCount?: number;
    skippedCount?: number;
  };
  if (!res.ok) throw new Error(data.error || 'Could not retry failed refunds.');
  return {
    refundedCount: data.refundedCount || 0,
    failedCount: data.failedCount || 0,
    skippedCount: data.skippedCount || 0,
  };
}

export async function adminConfirmMatch(matchId: string): Promise<TournamentMatch[]> {
  if (!inMemoryAdminToken) throw new Error('Admin session token missing.');
  const res = await fetch(`/api/admin/tournaments/${encodeURIComponent(matchId)}/confirm`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${inMemoryAdminToken}` },
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    matches?: StoredMatch[];
  };
  if (!res.ok) throw new Error(data.error || 'Could not confirm match.');
  const rawMatches = Array.isArray(data.matches) ? data.matches : [];
  if (rawMatches.length > 0) {
    const db = loadDb();
    mergeServerMatchesIntoLocal(db, rawMatches);
    saveDb(db);
  }
  return rawMatches.map(toMatch);
}

export async function adminSaveComplianceSettings(
  paidTournamentsEnabled: boolean,
  complianceNote: string
): Promise<void> {
  if (!inMemoryAdminToken) throw new Error('Admin session token missing.');
  const res = await fetch('/api/admin/settings', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${inMemoryAdminToken}`,
    },
    body: JSON.stringify({
      paidTournamentsEnabled,
      complianceNote: complianceNote.trim().slice(0, 240),
    }),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Could not update compliance setting.');
  }
  const db = loadDb();
  db.settings.paidTournamentsEnabled = paidTournamentsEnabled;
  db.settings.complianceNote = complianceNote.trim().slice(0, 240);
  db.settings.updatedAtMs = Date.now();
  saveDb(db);
}

interface RawServerUserPayload {
  uid: string;
  displayName: string;
  email?: string;
  photoURL?: string;
  authProvider?: 'google' | 'apple' | 'mobile' | 'email';
  ffUid?: string;
  mobileNumber?: string;
  upiId?: string;
  profileCompleted?: boolean;
  role?: 'user' | 'admin';
  isBanned?: boolean;
  banReason?: string;
  walletBalance?: number;
  totalDeposits?: number;
  totalWinnings?: number;
  totalSpent?: number;
  verifiedMatches?: number;
  verifiedKills?: number;
  playerLevel?: PlayerLevelName;
  highestLevelUnlocked?: PlayerLevelName;
  referralCode?: string;
  referredByCode?: string;
  referredByUid?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

function serverUserToStored(u: RawServerUserPayload): StoredUser {
  const now = Date.now();
  const matches = Math.max(0, Math.floor(Number(u.verifiedMatches) || 0));
  const level = resolveMonotonicLevel(matches, u.highestLevelUnlocked || u.playerLevel).name;
  return {
    uid: u.uid,
    displayName: u.displayName || 'FF Player',
    email: (u.email || '').toLowerCase(),
    photoURL: u.photoURL || '',
    authProvider: u.authProvider || 'google',
    ffUid: u.ffUid || '',
    mobileNumber: u.mobileNumber || '',
    upiId: u.upiId || '',
    hasPassword: false,
    profileCompleted: u.profileCompleted ?? true,
    role: u.role === 'admin' ? 'admin' : 'user',
    isBanned: Boolean(u.isBanned),
    banReason: u.banReason || '',
    walletBalance: Math.max(0, Number(u.walletBalance) || 0),
    totalDeposits: Math.max(0, Number(u.totalDeposits) || 0),
    totalWinnings: Math.max(0, Number(u.totalWinnings) || 0),
    totalSpent: Math.max(0, Number(u.totalSpent) || 0),
    verifiedMatches: matches,
    verifiedKills: Math.max(0, Math.floor(Number(u.verifiedKills) || 0)),
    playerLevel: level,
    highestLevelUnlocked: level,
    referralCode: u.referralCode,
    referredByCode: u.referredByCode,
    referredByUid: u.referredByUid,
    createdAtMs: u.createdAtMs || now,
    updatedAtMs: u.updatedAtMs || now,
    passwordHash: '',
  };
}

export async function adminGetAllUsers(): Promise<UserProfile[]> {
  const db = loadDb();
  const byKey = new Map<string, StoredUser>();

  const putUser = (candidate: StoredUser) => {
    const emailKey = candidate.email ? candidate.email.trim().toLowerCase() : '';
    const existingByUid = byKey.get(candidate.uid);
    let existing = existingByUid;
    let mapKey = candidate.uid;

    if (!existing && emailKey) {
      for (const [k, v] of byKey.entries()) {
        if (v.email && v.email.trim().toLowerCase() === emailKey) {
          existing = v;
          mapKey = k;
          break;
        }
      }
    }

    if (!existing) {
      byKey.set(candidate.uid, candidate);
      return;
    }

    const merged: StoredUser = {
      ...existing,
      ...candidate,
      uid: candidate.uid || existing.uid,
      displayName: candidate.displayName || existing.displayName,
      email: candidate.email || existing.email,
      photoURL: candidate.photoURL || existing.photoURL,
      ffUid: candidate.ffUid || existing.ffUid,
      mobileNumber: candidate.mobileNumber || existing.mobileNumber,
      upiId: candidate.upiId || existing.upiId,
      walletBalance: Math.max(existing.walletBalance || 0, candidate.walletBalance || 0),
      totalDeposits: Math.max(existing.totalDeposits || 0, candidate.totalDeposits || 0),
      totalWinnings: Math.max(existing.totalWinnings || 0, candidate.totalWinnings || 0),
      totalSpent: Math.max(existing.totalSpent || 0, candidate.totalSpent || 0),
      isBanned: Boolean(candidate.isBanned || existing.isBanned),
      banReason: candidate.banReason || existing.banReason,
      createdAtMs: Math.min(
        existing.createdAtMs || Date.now(),
        candidate.createdAtMs || Date.now()
      ),
      updatedAtMs: Math.max(existing.updatedAtMs || 0, candidate.updatedAtMs || 0),
      passwordHash: existing.passwordHash || candidate.passwordHash || '',
      passwordSalt: existing.passwordSalt || candidate.passwordSalt,
    };

    if (mapKey !== merged.uid) {
      byKey.delete(mapKey);
    }
    byKey.set(merged.uid, merged);
  };

  for (const lu of db.users) {
    putUser(lu);
  }

  let serverUsers: RawServerUserPayload[] = [];
  if (typeof window !== 'undefined' && typeof fetch === 'function' && inMemoryAdminToken) {
    try {
      const res = await fetch('/api/admin/users', {
        headers: { Authorization: `Bearer ${inMemoryAdminToken}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { users?: RawServerUserPayload[] };
        if (Array.isArray(data.users)) {
          serverUsers = data.users;
          for (const su of data.users) {
            putUser(serverUserToStored(su));
          }
        }
      }
    } catch {
      // Non-fatal network fallback
    }
  }

  // Also pull Firestore users when signed into Firebase as verified admin
  if (auth.currentUser && isVerifiedAdminEmail(auth.currentUser)) {
    try {
      const fsUsers = await firestoreAdminGetAllUsers();
      for (const fu of fsUsers) {
        putUser({
          ...fu,
          createdAtMs: fu.createdAt?.toMillis?.() || Date.now(),
          updatedAtMs: fu.updatedAt?.toMillis?.() || Date.now(),
          passwordHash: '',
        });
      }
    } catch {
      // Ignore if admin portal was opened via password without Firebase Google Auth
    }
  }

  const combined = Array.from(byKey.values()).sort(
    (a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0)
  );

  // Non-destructively sync any local/Firestore users missing from server state so they persist globally
  if (
    typeof window !== 'undefined' &&
    typeof fetch === 'function' &&
    inMemoryAdminToken &&
    combined.length > 0
  ) {
    const serverUids = new Set(serverUsers.map((u) => u.uid));
    const serverEmails = new Set(
      serverUsers.map((u) => (u.email || '').trim().toLowerCase()).filter(Boolean)
    );
    const missingOnServer = combined.filter(
      (u) =>
        !serverUids.has(u.uid) &&
        (!u.email || !serverEmails.has(u.email.trim().toLowerCase()))
    );
    if (missingOnServer.length > 0) {
      try {
        await fetch('/api/admin/users/import-existing', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${inMemoryAdminToken}`,
          },
          body: JSON.stringify({
            users: missingOnServer.map(({ passwordHash: _ph, passwordSalt: _ps, ...rest }) => rest),
          }),
        });
      } catch {
        // Non-fatal background import
      }
    }
  }

  db.users = combined;
  saveDb(db);
  return combined.map(toUserProfile);
}

export async function adminGetUserProfileChanges(uid: string): Promise<ProfileChangeLog[]> {
  const db = loadDb();
  return db.profileChanges
    .filter((c) => c.uid === uid)
    .map((c) => ({
      id: c.id,
      uid: c.uid,
      field: c.field,
      oldValue: c.oldValue,
      newValue: c.newValue,
      changedAt: Timestamp.fromMillis(c.changedAtMs),
    }));
}

export async function adminAdjustUserBalance(
  user: UserProfile,
  delta: number,
  reason: string
): Promise<void> {
  const db = loadDb();
  let uIdx = db.users.findIndex((u) => u.uid === user.uid);
  const now = Date.now();
  if (uIdx === -1) {
    db.users.unshift({
      ...user,
      createdAtMs: user.createdAt?.toMillis?.() || now,
      updatedAtMs: now,
      passwordHash: '',
    });
    uIdx = 0;
  }
  const prev = db.users[uIdx].walletBalance;
  const next = Math.max(0, Math.round(prev + delta));
  const actualDelta = next - prev;
  db.users[uIdx].walletBalance = next;
  db.users[uIdx].updatedAtMs = now;
  db.transactions.unshift({
    id: makeId('tx'),
    userId: user.uid,
    userName: user.displayName,
    type: 'admin_adjust',
    amount: Math.abs(actualDelta),
    status: 'completed',
    description: `${actualDelta >= 0 ? 'Admin Credit' : 'Admin Debit'}: ${reason.trim()}`,
    createdAtMs: now,
  });
  db.notifications.unshift({
    id: makeId('notif'),
    userId: user.uid,
    title: 'Wallet Adjusted',
    message: `Admin updated your wallet by ${actualDelta >= 0 ? '+' : '-'}₹${Math.abs(actualDelta)}. Reason: ${reason.trim()}`,
    category: 'wallet',
    isRead: false,
    createdAtMs: now,
  });
  saveDb(db);

  if (typeof window !== 'undefined' && typeof fetch === 'function' && inMemoryAdminToken) {
    try {
      await fetch(`/api/admin/users/${encodeURIComponent(user.uid)}/adjust`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${inMemoryAdminToken}`,
        },
        body: JSON.stringify({ delta, reason }),
      });
    } catch {
      // Non-fatal
    }
  }
  if (auth.currentUser && isVerifiedAdminEmail(auth.currentUser)) {
    try {
      await firestoreAdminAdjustUserBalance(user, delta, reason);
    } catch {
      // Non-fatal
    }
  }
}

export async function adminToggleBanUser(
  user: UserProfile,
  ban: boolean,
  reason: string
): Promise<void> {
  const db = loadDb();
  let uIdx = db.users.findIndex((u) => u.uid === user.uid);
  const now = Date.now();
  if (uIdx === -1) {
    db.users.unshift({
      ...user,
      createdAtMs: user.createdAt?.toMillis?.() || now,
      updatedAtMs: now,
      passwordHash: '',
    });
    uIdx = 0;
  }
  db.users[uIdx].isBanned = ban;
  db.users[uIdx].banReason = ban ? reason.trim() || 'Violated tournament rules' : '';
  db.users[uIdx].updatedAtMs = now;
  db.notifications.unshift({
    id: makeId('notif'),
    userId: user.uid,
    title: ban ? 'Account Suspended' : 'Account Reinstated',
    message: ban
      ? `Your account was banned. Reason: ${reason.trim() || 'Rule violation'}`
      : 'Your account suspension has been lifted.',
    category: 'system',
    isRead: false,
    createdAtMs: now,
  });
  saveDb(db);

  if (typeof window !== 'undefined' && typeof fetch === 'function' && inMemoryAdminToken) {
    try {
      await fetch(`/api/admin/users/${encodeURIComponent(user.uid)}/ban`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${inMemoryAdminToken}`,
        },
        body: JSON.stringify({ ban, reason }),
      });
    } catch {
      // Non-fatal
    }
  }
  if (auth.currentUser && isVerifiedAdminEmail(auth.currentUser)) {
    try {
      await firestoreAdminToggleBanUser(user, ban, reason);
    } catch {
      // Non-fatal
    }
  }
}

export async function adminSendNotification(
  targetUid: string,
  title: string,
  message: string,
  category: 'match' | 'wallet' | 'room' | 'system'
): Promise<void> {
  if (typeof window !== 'undefined' && typeof fetch === 'function' && inMemoryAdminToken) {
    const res = await fetch('/api/admin/notifications', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${inMemoryAdminToken}`,
      },
      body: JSON.stringify({ targetUid, title: title.trim(), message: message.trim(), category }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      throw new Error(data.error || 'Could not send notification.');
    }
  }

  const db = loadDb();
  db.notifications.unshift({
    id: makeId('notif'),
    userId: targetUid,
    title: title.trim(),
    message: message.trim(),
    category,
    isRead: false,
    createdAtMs: Date.now(),
  });
  saveDb(db);
}

export async function adminGetAllTransactions(): Promise<WalletTransaction[]> {
  if (typeof window !== 'undefined' && typeof fetch === 'function' && inMemoryAdminToken) {
    try {
      const res = await fetch('/api/admin/transactions', {
        headers: { Authorization: `Bearer ${inMemoryAdminToken}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { transactions?: StoredTransaction[] };
        if (Array.isArray(data.transactions)) {
          return data.transactions.map(toTransaction);
        }
      }
    } catch {
      // Fallback safely
    }
  }
  const db = loadDb();
  return [...db.transactions]
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .map(toTransaction);
}

export async function adminGetAllReports(): Promise<PlayerReport[]> {
  const db = loadDb();
  return [...db.reports]
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .map(toReport);
}

export async function adminResolveReport(reportId: string): Promise<void> {
  const db = loadDb();
  const found = db.reports.find((r) => r.id === reportId);
  if (found) {
    found.status = 'resolved';
    saveDb(db);
  }
}

export interface PublicLeaderboardEntry {
  rank: number;
  uid?: string;
  playerName: string;
  photoURL?: string;
  playerLevel?: PlayerLevelName;
  matchesPlayed: number;
  totalKills: number;
  winsCount?: number;
  totalWinnings: number;
}

export interface LeaderboardGateResponse {
  locked: boolean;
  requiredMatches: number;
  completedMatches: number;
  remainingMatches: number;
  playerLevel: PlayerLevelName;
  entries: PublicLeaderboardEntry[];
}

export async function getLeaderboardData(): Promise<LeaderboardGateResponse> {
  const token = inMemoryAdminToken || (await getFirebaseIdTokenSafe());
  if (typeof window !== 'undefined' && typeof fetch === 'function') {
    try {
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch('/api/leaderboard', { headers });
      if (res.ok) {
        return (await res.json()) as LeaderboardGateResponse;
      }
    } catch {
      // Fallback below
    }
  }
  const db = loadDb();
  const uid = getSessionUid();
  const curUser = uid ? db.users.find((u) => u.uid === uid) : undefined;
  const completed = curUser?.verifiedMatches || 0;
  const isAdminUser = Boolean(inMemoryAdminToken && curUser?.role === 'admin');
  return {
    locked: !isAdminUser && completed < LEADERBOARD_UNLOCK_MATCHES,
    requiredMatches: LEADERBOARD_UNLOCK_MATCHES,
    completedMatches: completed,
    remainingMatches: Math.max(0, LEADERBOARD_UNLOCK_MATCHES - completed),
    playerLevel: curUser?.playerLevel || 'Bronze',
    entries: [],
  };
}

export async function getChampionshipData(): Promise<{
  config: ChampionshipConfig;
  daysRemaining: number;
  msRemaining: number;
  topThree: ChampionshipStandingEntry[];
  standings: ChampionshipStandingEntry[];
}> {
  const res = await fetch('/api/championship');
  if (!res.ok) {
    throw new Error('Could not load championship data.');
  }
  return (await res.json()) as {
    config: ChampionshipConfig;
    daysRemaining: number;
    msRemaining: number;
    topThree: ChampionshipStandingEntry[];
    standings: ChampionshipStandingEntry[];
  };
}

export async function adminUpdateChampionshipConfig(patch: {
  title?: string;
  prizeName?: string;
  prizeSpecs?: string;
  prizeValueInr?: number;
  startAtMs?: number;
  endAtMs?: number;
  isFrozen?: boolean;
  resetWinner?: boolean;
}): Promise<ChampionshipConfig> {
  if (!inMemoryAdminToken) throw new Error('Admin login required.');
  const res = await fetch('/api/admin/championship/config', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${inMemoryAdminToken}`,
    },
    body: JSON.stringify(patch),
  });
  const data = (await res.json()) as { error?: string; config?: ChampionshipConfig };
  if (!res.ok || !data.config) {
    throw new Error(data.error || 'Could not save championship configuration.');
  }
  return data.config;
}

export async function adminVerifyChampionshipWinner(options?: {
  winnerUid?: string;
  forceFreeze?: boolean;
}): Promise<ChampionshipConfig> {
  if (!inMemoryAdminToken) throw new Error('Admin login required.');
  const res = await fetch('/api/admin/championship/verify-winner', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${inMemoryAdminToken}`,
    },
    body: JSON.stringify(options || {}),
  });
  const data = (await res.json()) as { error?: string; config?: ChampionshipConfig };
  if (!res.ok || !data.config) {
    throw new Error(data.error || 'Could not verify championship winner.');
  }
  return data.config;
}

export async function adminVerifyPlayerStats(
  uid: string,
  payload: { mode: 'add' | 'set'; matches: number; kills: number }
): Promise<UserProfile> {
  if (!inMemoryAdminToken) throw new Error('Admin login required.');
  const res = await fetch(`/api/admin/players/${encodeURIComponent(uid)}/verify-stats`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${inMemoryAdminToken}`,
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as { error?: string; user?: RawServerUserPayload };
  if (!res.ok || !data.user) {
    throw new Error(data.error || 'Could not verify player stats.');
  }
  const db = loadDb();
  const stored = serverUserToStored(data.user);
  const idx = db.users.findIndex((u) => u.uid === uid);
  if (idx !== -1) {
    db.users[idx] = { ...db.users[idx], ...stored };
    saveDb(db);
  }
  return toUserProfile(stored);
}

export async function adminGetReferrals(): Promise<
  Array<{
    id: string;
    referrerUid: string;
    referredUid: string;
    referredName: string;
    status: 'pending' | 'credited' | 'flagged' | 'revoked';
    rewardAmount: number;
    matchesJoined: number;
    depositedAmount: number;
    flagReason?: string;
    createdAtMs: number;
    creditedAtMs?: number;
  }>
> {
  if (!inMemoryAdminToken) return [];
  const res = await fetch('/api/admin/referrals', {
    headers: { Authorization: `Bearer ${inMemoryAdminToken}` },
  });
  if (!res.ok) return [];
  const data = (await res.json()) as { referrals?: [] };
  return data.referrals || [];
}

export async function adminActionReferral(
  id: string,
  action: 'credit' | 'revoke' | 'clear_flag'
): Promise<void> {
  if (!inMemoryAdminToken) throw new Error('Admin login required.');
  const res = await fetch(`/api/admin/referrals/${encodeURIComponent(id)}/action`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${inMemoryAdminToken}`,
    },
    body: JSON.stringify({ action }),
  });
  const data = (await res.json()) as { error?: string };
  if (!res.ok) throw new Error(data.error || 'Could not update referral status.');
}

export async function adminGetAuditLogs(): Promise<AuditLogEntry[]> {
  if (!inMemoryAdminToken) return [];
  const res = await fetch('/api/admin/audit-logs', {
    headers: { Authorization: `Bearer ${inMemoryAdminToken}` },
  });
  if (!res.ok) return [];
  const data = (await res.json()) as { logs?: AuditLogEntry[] };
  return data.logs || [];
}

export async function adminGetFraudAlerts(): Promise<SecurityAlert[]> {
  if (!inMemoryAdminToken) return [];
  const res = await fetch('/api/admin/fraud-alerts', {
    headers: { Authorization: `Bearer ${inMemoryAdminToken}` },
  });
  if (!res.ok) return [];
  const data = (await res.json()) as { alerts?: SecurityAlert[] };
  return data.alerts || [];
}

export async function adminResolveFraudAlert(id: string): Promise<void> {
  if (!inMemoryAdminToken) throw new Error('Admin login required.');
  const res = await fetch(`/api/admin/fraud-alerts/${encodeURIComponent(id)}/resolve`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${inMemoryAdminToken}` },
  });
  if (!res.ok) throw new Error('Could not resolve security alert.');
}

export async function getUserSessions(): Promise<UserSessionRecord[]> {
  const idToken = await getFirebaseIdTokenSafe();
  if (!idToken) return [];
  const res = await fetch('/api/sessions', {
    headers: { Authorization: `Bearer ${idToken}` },
  });
  if (!res.ok) return [];
  const data = (await res.json()) as { sessions?: UserSessionRecord[] };
  return data.sessions || [];
}

export async function revokeUserSession(
  sessionId?: string,
  revokeAllOther = false
): Promise<UserSessionRecord[]> {
  const idToken = await getFirebaseIdTokenSafe();
  if (!idToken) throw new Error('Sign in required.');
  const res = await fetch('/api/sessions/revoke', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      sessionId,
      revokeAllOther,
      keepSessionId: getClientSessionId(),
    }),
  });
  const data = (await res.json()) as { error?: string; sessions?: UserSessionRecord[] };
  if (!res.ok) throw new Error(data.error || 'Could not revoke session.');
  return data.sessions || [];
}

export function exportLocalUserFinancialRecords(uid: string): {
  deposits: StoredDeposit[];
  withdrawals: StoredWithdrawal[];
  transactions: StoredTransaction[];
} {
  const db = loadDb();
  return {
    deposits: db.deposits.filter((d) => d.userId === uid),
    withdrawals: db.withdrawals.filter((w) => w.userId === uid),
    transactions: db.transactions.filter((t) => t.userId === uid),
  };
}

export async function getPublicLeaderboardStats(): Promise<PublicLeaderboardEntry[]> {
  const gated = await getLeaderboardData();
  return gated.entries;
}
