import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import compression from 'compression';
import express, { type Request, type Response } from 'express';
import {
  BURMUNDA_PRESETS,
  calculateBookingFee,
  formatPrizeBreakdown,
  isBurmundaClassicMatch,
  MODE_TEAM_RULES,
} from './src/lib/burmundaConfig.ts';
import {
  DEFAULT_TIMETABLE_SLOTS,
  getIstDayEpochMs,
} from './src/lib/timetableConfig.ts';
import {
  buildNextSequenceCycleRecords,
  EXTRA_JOINING_WINDOW_MS,
  findNextEligibleMatchId,
  reconcileSequentialLocks,
  sortChronologicalIds,
  type MatchRegistrationStatus,
  type SequentialMatchLike,
} from './src/lib/sequentialEngine.ts';
import {
  buildCrawlerPreRenderHtml,
  buildRobotsTxt,
  buildRouteJsonLd,
  buildSitemapXml,
  DEFAULT_PUBLIC_ORIGIN,
  resolveSeoRoute,
} from './src/lib/seoConfig.ts';
import {
  buildTournamentSeoPayload,
  extractTournamentSlugParam,
  findMatchByTournamentPath,
  getTournamentPath,
  isTournamentIndexable,
} from './src/lib/tournamentSeo.ts';
import {
  LEADERBOARD_UNLOCK_MATCHES,
  resolveMonotonicLevel,
  type PlayerLevelName,
} from './src/lib/levels.ts';
import type { MatchType, RewardType, TimetableSlot } from './src/types/index.ts';
import {
  EXPECTED_RAZORPAY_SENDER,
  GMAIL_MONITOR_EMAIL,
  RAZORPAY_STATIC_QR_ID,
  VERIFIED_RAZORPAY_PAYEE_NAME,
  VERIFIED_RAZORPAY_QR_IMAGE_URL,
  VERIFIED_RAZORPAY_UPI_DESTINATION,
  formatExactDecimalInr,
  inrToPaise,
  type GmailMessagePayload,
  type PaymentVerificationMode,
} from './src/lib/razorpayGmailVerifier.ts';
import {
  createDefaultGmailConfig,
  expireStaleReservations,
  processRazorpayEmailsInState,
  reconcileAwaitingUtrDepositInFinance,
  reserveUniqueDepositInFinance,
  runPaymentVerificationTestSuite,
  type DuplicatePaymentAlertRecord,
  type FailedVerificationRecord,
  type GmailMonitorConfig,
  type UnmatchedTransactionRecord,
  type VerifiableDepositRecord,
} from './src/lib/paymentVerificationEngine.ts';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };

function resolveServerPort(): number {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--port' && args[i + 1]) {
      const parsed = Number(args[i + 1]);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    } else if (arg.startsWith('--port=')) {
      const parsed = Number(arg.slice('--port='.length));
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
  }
  const envPort = Number(process.env.PORT);
  if (
    process.env.NODE_ENV !== 'production' &&
    process.env.npm_lifecycle_event === 'dev' &&
    envPort === 8080
  ) {
    return 3000;
  }
  return Number.isFinite(envPort) && envPort > 0 ? envPort : 3000;
}

const PORT = resolveServerPort();
const FIXED_ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'mohsinmeer5030@gmail.com')
  .trim()
  .toLowerCase();
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const AUTH_DATA_DIR = path.resolve(process.cwd(), '.data');
const AUTH_FILE = path.join(AUTH_DATA_DIR, 'admin-auth.json');
const TOURNAMENT_FILE = path.join(AUTH_DATA_DIR, 'tournaments-state.json');
const USERS_FILE = path.join(AUTH_DATA_DIR, 'users-state.json');
const FINANCE_FILE = path.join(AUTH_DATA_DIR, 'finance-state.json');
const CHAMPIONSHIP_FILE = path.join(AUTH_DATA_DIR, 'championship-state.json');
const SECURITY_FILE = path.join(AUTH_DATA_DIR, 'security-state.json');
const NOTIFICATIONS_FILE = path.join(AUTH_DATA_DIR, 'notifications-state.json');

interface StoredAdminAuth {
  email: string;
  salt: string;
  hash: string;
  updatedAt: number;
}

interface LoginRateRecord {
  count: number;
  resetAt: number;
}

export interface ServerStoredMatch extends SequentialMatchLike {
  title: string;
  tournamentGroup: 'burmunda_classic' | 'other';
  matchType: MatchType;
  rewardType: RewardType;
  mapName: string;
  entryFee: number;
  perKillReward: number;
  fixedPrizes: Record<number, number>;
  playersPerTeam: number;
  maxSlotsPerUser: number;
  prizePool: number;
  prizeBreakdown: string;
  totalCollected: number;
  totalPayout: number;
  hasRoomCredentials: boolean;
  winnersSummary: string;
  isSpecialEvent: boolean;
  customImageUrl?: string;
}

export interface ServerStoredParticipant {
  uid: string;
  matchId: string;
  matchTitle: string;
  matchType: MatchType;
  rewardType: RewardType;
  displayName: string;
  ffUid: string;
  mobileNumber: string;
  slotsBooked: number;
  teammateUids: string[];
  entryFee: number;
  totalPaid: number;
  paymentStatus: 'paid' | 'refunded';
  joinedAtMs: number;
}

interface ServerTournamentState {
  version: number;
  matches: ServerStoredMatch[];
  participants: ServerStoredParticipant[];
  updatedAtMs: number;
}

export interface ServerStoredUser {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  authProvider: 'google' | 'apple' | 'mobile' | 'email';
  ffUid: string;
  mobileNumber: string;
  upiId: string;
  profileCompleted: boolean;
  role: 'user' | 'admin';
  isBanned: boolean;
  banReason: string;
  walletBalance: number;
  totalDeposits: number;
  totalWinnings: number;
  totalSpent: number;
  verifiedMatches?: number;
  verifiedKills?: number;
  playerLevel?: PlayerLevelName;
  highestLevelUnlocked?: PlayerLevelName;
  lastIpPrefix?: string;
  lastDeviceFingerprint?: string;
  lastLoginAtMs?: number;
  referralCode?: string;
  referredByCode?: string;
  referredByUid?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

interface ServerUsersState {
  version: number;
  users: ServerStoredUser[];
  updatedAtMs: number;
}

type ServerDepositRecord = VerifiableDepositRecord;

interface ServerWithdrawalRecord {
  id: string;
  userId: string;
  userName: string;
  amount: number;
  upiId: string;
  idempotencyKey?: string;
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason?: string;
  reviewedBy?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

interface ServerTransactionRecord {
  id: string;
  userId: string;
  userName: string;
  type: 'deposit' | 'spend' | 'win' | 'withdraw' | 'refund' | 'admin_adjust' | 'referral';
  amount: number;
  status: 'pending' | 'completed' | 'rejected';
  description: string;
  referenceId?: string;
  createdAtMs: number;
}

interface ServerReferralRecord {
  id: string;
  referrerUid: string;
  referredUid: string;
  referredName: string;
  status: 'pending' | 'credited' | 'flagged' | 'revoked';
  rewardAmount: number;
  matchesJoined: number;
  depositedAmount: number;
  flagReason?: string;
  ipPrefix?: string;
  deviceFingerprint?: string;
  createdAtMs: number;
  creditedAtMs?: number;
}

interface ServerFinanceState {
  version: number;
  deposits: ServerDepositRecord[];
  withdrawals: ServerWithdrawalRecord[];
  transactions: ServerTransactionRecord[];
  referrals: ServerReferralRecord[];
  gmailConfig: GmailMonitorConfig;
  minDepositInr: number;
  razorpayQrImageUrl: string;
  qrDestinationVerified: boolean;
  qrVerifiedPayeeName: string;
  qrVerifiedUpiDestination: string;
  qrVerifiedAtMs?: number;
  processedGmailMessageIds: string[];
  processedPaymentIds: string[];
  processedUtrs: string[];
  unmatchedTransactions: UnmatchedTransactionRecord[];
  duplicatePaymentAlerts: DuplicatePaymentAlertRecord[];
  failedVerifications: FailedVerificationRecord[];
  updatedAtMs: number;
}

interface ServerChampionshipConfig {
  id: string;
  title: string;
  prizeName: string;
  prizeSpecs: string;
  prizeValueInr: number;
  startAtMs: number;
  endAtMs: number;
  isFrozen: boolean;
  winnerVerified: boolean;
  winnerUid?: string;
  winnerName?: string;
  winnerKills?: number;
  winnerMatches?: number;
  updatedAtMs: number;
}

interface ServerSessionRecord {
  sessionId: string;
  uid: string;
  deviceLabel: string;
  ipPrefix: string;
  ipMasked: string;
  deviceFingerprint: string;
  lastActiveMs: number;
  createdAtMs: number;
  revoked: boolean;
  riskFlagged?: boolean;
}

interface ServerSecurityAlert {
  id: string;
  uid: string;
  userName: string;
  type: 'ip_risk' | 'duplicate_utr' | 'referral_fraud' | 'kill_anomaly' | 'withdrawal_guard';
  severity: 'low' | 'medium' | 'high';
  message: string;
  meta?: Record<string, string | number | boolean>;
  resolved: boolean;
  createdAtMs: number;
}

interface ServerAuditLog {
  id: string;
  actorUid: string;
  actorRole: 'user' | 'admin' | 'system';
  action: string;
  targetId?: string;
  details: string;
  amountInr?: number;
  createdAtMs: number;
}

interface ServerSecurityState {
  version: number;
  sessions: ServerSessionRecord[];
  alerts: ServerSecurityAlert[];
  auditLogs: ServerAuditLog[];
  updatedAtMs: number;
}

interface ServerNotificationRecord {
  id: string;
  userId: string;
  title: string;
  message: string;
  category: 'match' | 'wallet' | 'room' | 'system';
  isRead: boolean;
  createdAtMs: number;
}

interface ServerNotificationsState {
  version: number;
  notifications: ServerNotificationRecord[];
  updatedAtMs: number;
}

const loginAttempts = new Map<string, LoginRateRecord>();
const sseClients = new Map<string, Set<Response>>();
const tournamentSseClients = new Set<Response>();
let tournamentMutexQueue: Promise<unknown> = Promise.resolve();
let usersMutexQueue: Promise<unknown> = Promise.resolve();
let financeMutexQueue: Promise<unknown> = Promise.resolve();
let securityMutexQueue: Promise<unknown> = Promise.resolve();
let notifMutexQueue: Promise<unknown> = Promise.resolve();

function broadcastTournamentUpdate(reason: string, matchId?: string): void {
  const payload = `event: matches_updated\ndata: ${JSON.stringify({
    updatedAtMs: Date.now(),
    reason,
    matchId: matchId || null,
  })}\n\n`;
  for (const res of tournamentSseClients) {
    try {
      res.write(payload);
    } catch {
      // Drop broken pipe quietly on close
    }
  }
}

function withTournamentLock<T>(task: () => Promise<T> | T): Promise<T> {
  const run = tournamentMutexQueue.then(() => task(), () => task());
  tournamentMutexQueue = run.catch(() => undefined);
  return run;
}

function withUsersLock<T>(task: () => Promise<T> | T): Promise<T> {
  const run = usersMutexQueue.then(() => task(), () => task());
  usersMutexQueue = run.catch(() => undefined);
  return run;
}

function withFinanceLock<T>(task: () => Promise<T> | T): Promise<T> {
  const run = financeMutexQueue.then(() => task(), () => task());
  financeMutexQueue = run.catch(() => undefined);
  return run;
}

function withSecurityLock<T>(task: () => Promise<T> | T): Promise<T> {
  const run = securityMutexQueue.then(() => task(), () => task());
  securityMutexQueue = run.catch(() => undefined);
  return run;
}

function withNotifLock<T>(task: () => Promise<T> | T): Promise<T> {
  const run = notifMutexQueue.then(() => task(), () => task());
  notifMutexQueue = run.catch(() => undefined);
  return run;
}

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const existing = loginAttempts.get(ip);
  if (!existing || now > existing.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
    return true;
  }
  if (existing.count >= 15) {
    return false;
  }
  existing.count += 1;
  return true;
}

function clearRateLimit(ip: string): void {
  loginAttempts.delete(ip);
}

function readStoredAdminAuth(): StoredAdminAuth | null {
  try {
    if (!fs.existsSync(AUTH_FILE)) return null;
    const raw = fs.readFileSync(AUTH_FILE, 'utf8');
    const parsed = JSON.parse(raw) as StoredAdminAuth;
    if (!parsed.email || !parsed.salt || !parsed.hash) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeStoredAdminAuth(auth: StoredAdminAuth): void {
  if (!fs.existsSync(AUTH_DATA_DIR)) {
    fs.mkdirSync(AUTH_DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(AUTH_FILE, JSON.stringify(auth, null, 2), { mode: 0o600 });
}

function buildInitialServerMatches(
  now: number,
  timetable: TimetableSlot[] = DEFAULT_TIMETABLE_SLOTS
): ServerStoredMatch[] {
  const slotByMatchId = new Map(timetable.map((s) => [s.matchId, s]));
  const raw: ServerStoredMatch[] = BURMUNDA_PRESETS.map((preset, idx) => {
    const slot = slotByMatchId.get(preset.id) || timetable[idx] || DEFAULT_TIMETABLE_SLOTS[idx];
    const schedMs = getIstDayEpochMs(now, slot.startMinutesIst);
    return {
      id: preset.id,
      title: preset.title,
      tournamentGroup: 'burmunda_classic',
      matchType: slot.matchType || preset.matchType,
      rewardType: preset.rewardType,
      mapName: 'Burmunda Classic',
      scheduledAtMs: schedMs,
      unlockAtMs: schedMs - 10 * 60 * 1000,
      extraWindowEndMs: schedMs + EXTRA_JOINING_WINDOW_MS,
      entryFee: preset.entryFee,
      perKillReward: preset.perKillReward,
      fixedPrizes: { ...preset.fixedPrizes },
      playersPerTeam: preset.playersPerTeam,
      maxSlotsPerUser: preset.maxSlotsPerUser,
      prizePool: preset.prizePool,
      prizeBreakdown: preset.prizeBreakdown,
      maxSlots: preset.maxSlots,
      slotsFilled: 0,
      totalCollected: 0,
      totalPayout: 0,
      status: 'upcoming',
      registrationStatus: idx === 0 ? 'open' : 'locked',
      sequenceOrder: idx + 1,
      cycleNumber: 1,
      recoveryResolved: false,
      unlockedAtMs: idx === 0 ? now : undefined,
      hasRoomCredentials: false,
      winnersSummary: '',
      isSpecialEvent: false,
      createdAtMs: now,
      updatedAtMs: now,
    };
  });
  return reconcileSequentialLocks(raw, { now });
}

function readTournamentState(): ServerTournamentState {
  const now = Date.now();
  try {
    if (fs.existsSync(TOURNAMENT_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(TOURNAMENT_FILE, 'utf8')) as ServerTournamentState;
      if (Array.isArray(parsed.matches) && parsed.matches.length > 0) {
        const presetIndexById = new Map(BURMUNDA_PRESETS.map((p, idx) => [p.id, idx]));
        const allUntouchedDefaults =
          parsed.matches.length === BURMUNDA_PRESETS.length &&
          parsed.matches.every(
            (m) =>
              presetIndexById.has(m.id) &&
              m.status === 'upcoming' &&
              (m.slotsFilled || 0) === 0 &&
              (typeof m.sequenceOrder !== 'number' ||
                parsed.version !== 2)
          );

        if (allUntouchedDefaults) {
          const upgraded: ServerTournamentState = {
            version: 2,
            matches: buildInitialServerMatches(now, DEFAULT_TIMETABLE_SLOTS),
            participants: Array.isArray(parsed.participants) ? parsed.participants : [],
            updatedAtMs: now,
          };
          writeTournamentState(upgraded);
          return upgraded;
        }

        const normalizedMatches = parsed.matches.map((m, idx) => {
          const presetIdx = presetIndexById.get(m.id);
          const inferredSeq =
            typeof m.sequenceOrder === 'number' && Number.isFinite(m.sequenceOrder)
              ? m.sequenceOrder
              : presetIdx !== undefined
              ? presetIdx + 1
              : idx + 1;
          const inferredCycle =
            typeof m.cycleNumber === 'number' && Number.isFinite(m.cycleNumber)
              ? m.cycleNumber
              : 1;

          let nextMatch: ServerStoredMatch = {
            ...m,
            sequenceOrder: inferredSeq,
            cycleNumber: inferredCycle,
          };

          if (m.tournamentGroup === 'burmunda_classic') {
            const preset = BURMUNDA_PRESETS.find((p) => p.id === m.id);
            if (preset && m.prizeBreakdown !== preset.prizeBreakdown) {
              nextMatch = { ...nextMatch, prizeBreakdown: preset.prizeBreakdown };
            }
          } else if (m.prizeBreakdown && (/\bk\d/i.test(m.prizeBreakdown) || m.prizeBreakdown.includes('₭'))) {
            nextMatch = {
              ...nextMatch,
              prizeBreakdown: formatPrizeBreakdown(m.rewardType, m.perKillReward, m.fixedPrizes),
            };
          }
          return nextMatch;
        });

        return {
          version: parsed.version || 2,
          matches: reconcileSequentialLocks(normalizedMatches, { now }),
          participants: Array.isArray(parsed.participants) ? parsed.participants : [],
          updatedAtMs: parsed.updatedAtMs || now,
        };
      }
    }
  } catch {
    // Re-seed safely if file unreadable
  }
  const initial: ServerTournamentState = {
    version: 2,
    matches: buildInitialServerMatches(now),
    participants: [],
    updatedAtMs: now,
  };
  writeTournamentState(initial);
  return initial;
}

function writeTournamentState(state: ServerTournamentState): void {
  if (!fs.existsSync(AUTH_DATA_DIR)) {
    fs.mkdirSync(AUTH_DATA_DIR, { recursive: true });
  }
  const tmpFile = `${TOURNAMENT_FILE}.tmp.${process.pid}`;
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), { mode: 0o600 });
  fs.renameSync(tmpFile, TOURNAMENT_FILE);
}

function readUsersState(): ServerUsersState {
  const now = Date.now();
  try {
    if (fs.existsSync(USERS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(USERS_FILE, 'utf8')) as ServerUsersState;
      if (Array.isArray(parsed.users)) {
        return {
          version: parsed.version || 1,
          users: parsed.users,
          updatedAtMs: parsed.updatedAtMs || now,
        };
      }
    }
  } catch {
    // Re-initialize safely if file unreadable
  }
  return { version: 1, users: [], updatedAtMs: now };
}

function writeUsersState(state: ServerUsersState): void {
  if (!fs.existsSync(AUTH_DATA_DIR)) {
    fs.mkdirSync(AUTH_DATA_DIR, { recursive: true });
  }
  const tmpFile = `${USERS_FILE}.tmp.${process.pid}`;
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), { mode: 0o600 });
  fs.renameSync(tmpFile, USERS_FILE);
}

function readJsonAtomic<T>(filePath: string, fallback: () => T): T {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
    }
  } catch {
    // Recover safely
  }
  return fallback();
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  if (!fs.existsSync(AUTH_DATA_DIR)) {
    fs.mkdirSync(AUTH_DATA_DIR, { recursive: true });
  }
  const tmpFile = `${filePath}.tmp.${process.pid}`;
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), { mode: 0o600 });
  fs.renameSync(tmpFile, filePath);
}

function readFinanceState(): ServerFinanceState {
  const now = Date.now();
  const parsed = readJsonAtomic<Partial<ServerFinanceState>>(FINANCE_FILE, () => ({}));
  const defaults = createDefaultGmailConfig();

  const safeQrId = RAZORPAY_STATIC_QR_ID;
  const safeQrImage = VERIFIED_RAZORPAY_QR_IMAGE_URL;
  const safePayee = VERIFIED_RAZORPAY_PAYEE_NAME;
  const safeUpiDest = VERIFIED_RAZORPAY_UPI_DESTINATION;
  const safeVerified = true;

  const mergedConfig: GmailMonitorConfig = {
    ...defaults,
    ...(parsed.gmailConfig || {}),
    expectedEmail: GMAIL_MONITOR_EMAIL,
    razorpayQrId: safeQrId,
    qrDestinationVerified: safeVerified,
    qrVerifiedPayeeName: safePayee,
    qrVerifiedUpiDestination: safeUpiDest,
    mode:
      parsed.gmailConfig?.mode === 'automatic_credit' ? 'automatic_credit' : 'monitoring_only',
  };
  return {
    version: parsed.version || 2,
    deposits: Array.isArray(parsed.deposits) ? parsed.deposits : [],
    withdrawals: Array.isArray(parsed.withdrawals) ? parsed.withdrawals : [],
    transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
    referrals: Array.isArray(parsed.referrals) ? parsed.referrals : [],
    gmailConfig: mergedConfig,
    minDepositInr:
      Number.isFinite(Number(parsed.minDepositInr)) && Number(parsed.minDepositInr) >= 1
        ? Math.round(Number(parsed.minDepositInr))
        : 50,
    razorpayQrImageUrl: safeQrImage,
    qrDestinationVerified: safeVerified,
    qrVerifiedPayeeName: safePayee,
    qrVerifiedUpiDestination: safeUpiDest,
    qrVerifiedAtMs: parsed.qrVerifiedAtMs || now,
    processedGmailMessageIds: Array.isArray(parsed.processedGmailMessageIds)
      ? parsed.processedGmailMessageIds
      : [],
    processedPaymentIds: Array.isArray(parsed.processedPaymentIds)
      ? parsed.processedPaymentIds
      : [],
    processedUtrs: Array.isArray(parsed.processedUtrs)
      ? parsed.processedUtrs
      : [],
    unmatchedTransactions: Array.isArray(parsed.unmatchedTransactions)
      ? parsed.unmatchedTransactions
      : [],
    duplicatePaymentAlerts: Array.isArray(parsed.duplicatePaymentAlerts)
      ? parsed.duplicatePaymentAlerts
      : [],
    failedVerifications: Array.isArray(parsed.failedVerifications)
      ? parsed.failedVerifications
      : [],
    updatedAtMs: parsed.updatedAtMs || now,
  };
}

function writeFinanceState(state: ServerFinanceState): void {
  writeJsonAtomic(FINANCE_FILE, state);
}

function readChampionshipState(): ServerChampionshipConfig {
  const now = Date.now();
  const ninetyDaysMs = 90 * 24 * 60 * 60 * 1000;
  const parsed = readJsonAtomic<Partial<ServerChampionshipConfig>>(CHAMPIONSHIP_FILE, () => ({}));
  if (parsed.title && parsed.startAtMs && parsed.endAtMs) {
    const autoFreeze = now >= parsed.endAtMs ? true : Boolean(parsed.isFrozen);
    return {
      id: parsed.id || 'season_current',
      title: parsed.title,
      prizeName: parsed.prizeName || 'Flagship Gaming Smartphone (120Hz AMOLED · 12GB RAM)',
      prizeSpecs:
        parsed.prizeSpecs ||
        'Esports Edition · 120Hz AMOLED · Vapor Cooling · 5000mAh Fast Charge',
      prizeValueInr: Number(parsed.prizeValueInr) || 45000,
      startAtMs: parsed.startAtMs,
      endAtMs: parsed.endAtMs,
      isFrozen: autoFreeze,
      winnerVerified: Boolean(parsed.winnerVerified),
      winnerUid: parsed.winnerUid,
      winnerName: parsed.winnerName,
      winnerKills: parsed.winnerKills,
      winnerMatches: parsed.winnerMatches,
      updatedAtMs: parsed.updatedAtMs || now,
    };
  }
  const initial: ServerChampionshipConfig = {
    id: 'season_current',
    title: '3-Month Gaming Championship',
    prizeName: 'Flagship Gaming Smartphone (120Hz AMOLED · 12GB RAM)',
    prizeSpecs: 'Esports Edition · 120Hz AMOLED · Vapor Cooling · 5000mAh Fast Charge',
    prizeValueInr: 45000,
    startAtMs: now,
    endAtMs: now + ninetyDaysMs,
    isFrozen: false,
    winnerVerified: false,
    updatedAtMs: now,
  };
  writeJsonAtomic(CHAMPIONSHIP_FILE, initial);
  return initial;
}

function writeChampionshipState(config: ServerChampionshipConfig): void {
  writeJsonAtomic(CHAMPIONSHIP_FILE, config);
}

function readSecurityState(): ServerSecurityState {
  const now = Date.now();
  const parsed = readJsonAtomic<Partial<ServerSecurityState>>(SECURITY_FILE, () => ({}));
  return {
    version: parsed.version || 1,
    sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
    alerts: Array.isArray(parsed.alerts) ? parsed.alerts : [],
    auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
    updatedAtMs: parsed.updatedAtMs || now,
  };
}

function writeSecurityState(state: ServerSecurityState): void {
  writeJsonAtomic(SECURITY_FILE, state);
}

function readNotificationsState(): ServerNotificationsState {
  const now = Date.now();
  const parsed = readJsonAtomic<Partial<ServerNotificationsState>>(NOTIFICATIONS_FILE, () => ({}));
  return {
    version: parsed.version || 1,
    notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
    updatedAtMs: parsed.updatedAtMs || now,
  };
}

function writeNotificationsState(state: ServerNotificationsState): void {
  writeJsonAtomic(NOTIFICATIONS_FILE, state);
}

function makeServerId(prefix: string): string {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
}

function extractClientIpInfo(req: Request): { rawIp: string; ipPrefix: string; ipMasked: string } {
  const forwarded = req.headers['x-forwarded-for'];
  const firstForwarded = Array.isArray(forwarded)
    ? forwarded[0]
    : typeof forwarded === 'string'
    ? forwarded.split(',')[0]
    : '';
  const rawIp = (firstForwarded || req.ip || '127.0.0.1').trim().replace(/^::ffff:/, '');
  if (rawIp.includes('.')) {
    const parts = rawIp.split('.');
    const prefix = parts.length >= 2 ? `${parts[0]}.${parts[1]}` : rawIp;
    const masked = parts.length === 4 ? `${parts[0]}.${parts[1]}.*.*` : rawIp;
    return { rawIp, ipPrefix: prefix, ipMasked: masked };
  }
  const segments = rawIp.split(':').filter(Boolean);
  const prefix = segments.slice(0, 2).join(':') || rawIp;
  const masked = segments.length >= 2 ? `${segments[0]}:${segments[1]}:*:*` : rawIp;
  return { rawIp, ipPrefix: prefix, ipMasked: masked };
}

function hashFingerprint(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 16);
}

async function appendAuditLog(entry: Omit<ServerAuditLog, 'id' | 'createdAtMs'>): Promise<void> {
  await withSecurityLock(() => {
    const state = readSecurityState();
    const now = Date.now();
    state.auditLogs.unshift({
      ...entry,
      id: makeServerId('audit'),
      createdAtMs: now,
    });
    if (state.auditLogs.length > 500) {
      state.auditLogs = state.auditLogs.slice(0, 500);
    }
    state.updatedAtMs = now;
    writeSecurityState(state);
  });
}

async function appendSecurityAlert(
  alert: Omit<ServerSecurityAlert, 'id' | 'resolved' | 'createdAtMs'>
): Promise<ServerSecurityAlert> {
  return withSecurityLock(() => {
    const state = readSecurityState();
    const now = Date.now();
    const record: ServerSecurityAlert = {
      ...alert,
      id: makeServerId('alert'),
      resolved: false,
      createdAtMs: now,
    };
    state.alerts.unshift(record);
    if (state.alerts.length > 300) {
      state.alerts = state.alerts.slice(0, 300);
    }
    state.updatedAtMs = now;
    writeSecurityState(state);
    return record;
  });
}

function emitSseNotification(notif: ServerNotificationRecord): void {
  const payload = `event: notification\ndata: ${JSON.stringify(notif)}\n\n`;
  if (notif.userId === 'ALL') {
    for (const [key, clients] of sseClients.entries()) {
      if (key === 'ADMIN_DEPOSITS') continue;
      for (const res of clients) {
        try {
          res.write(payload);
        } catch {
          // Ignore closed socket
        }
      }
    }
    return;
  }
  const targets = sseClients.get(notif.userId);
  if (targets) {
    for (const res of targets) {
      try {
        res.write(payload);
      } catch {
        // Ignore closed socket
      }
    }
  }
}

async function pushServerNotification(
  input: Omit<ServerNotificationRecord, 'id' | 'isRead' | 'createdAtMs'>
): Promise<ServerNotificationRecord> {
  const created = await withNotifLock(() => {
    const state = readNotificationsState();
    const now = Date.now();
    const record: ServerNotificationRecord = {
      id: makeServerId('notif'),
      userId: input.userId,
      title: input.title,
      message: input.message,
      category: input.category,
      isRead: false,
      createdAtMs: now,
    };
    state.notifications.unshift(record);
    if (state.notifications.length > 1000) {
      state.notifications = state.notifications.slice(0, 1000);
    }
    state.updatedAtMs = now;
    writeNotificationsState(state);
    return record;
  });
  emitSseNotification(created);
  return created;
}

function syncUserTierFields(user: ServerStoredUser): ServerStoredUser {
  const matches = Math.max(0, Math.floor(Number(user.verifiedMatches) || 0));
  const kills = Math.max(0, Math.floor(Number(user.verifiedKills) || 0));
  const tier = resolveMonotonicLevel(matches, user.highestLevelUnlocked || user.playerLevel);
  return {
    ...user,
    verifiedMatches: matches,
    verifiedKills: kills,
    playerLevel: tier.name,
    highestLevelUnlocked: tier.name,
  };
}

function evaluateReferralRewardsInFinance(
  targetUid: string,
  finance: ServerFinanceState,
  usersState: ServerUsersState,
  tournamentsState: ServerTournamentState
): { creditedNotifs: Array<Omit<ServerNotificationRecord, 'id' | 'isRead' | 'createdAtMs'>> } {
  const now = Date.now();
  const creditedNotifs: Array<Omit<ServerNotificationRecord, 'id' | 'isRead' | 'createdAtMs'>> = [];
  const targetUser = usersState.users.find((u) => u.uid === targetUid);
  if (!targetUser) return { creditedNotifs };

  const refIdx = finance.referrals.findIndex((r) => r.referredUid === targetUid);
  if (refIdx === -1) return { creditedNotifs };
  const ref = finance.referrals[refIdx];
  if (ref.status === 'credited' || ref.status === 'revoked' || ref.status === 'flagged') {
    return { creditedNotifs };
  }

  const paidMatchIds = new Set(
    tournamentsState.participants
      .filter((p) => p.uid === targetUid && p.paymentStatus === 'paid')
      .map((p) => p.matchId)
  );
  ref.depositedAmount = targetUser.totalDeposits || 0;
  ref.matchesJoined = Math.max(paidMatchIds.size, targetUser.verifiedMatches || 0);

  if (ref.depositedAmount >= 250 && ref.matchesJoined >= 4) {
    const referrerIdx = usersState.users.findIndex((u) => u.uid === ref.referrerUid);
    if (referrerIdx !== -1 && !usersState.users[referrerIdx].isBanned) {
      ref.status = 'credited';
      ref.creditedAtMs = now;
      usersState.users[referrerIdx].walletBalance += ref.rewardAmount;
      usersState.users[referrerIdx].totalWinnings += ref.rewardAmount;
      usersState.users[referrerIdx].updatedAtMs = now;
      finance.transactions.unshift({
        id: makeServerId('tx'),
        userId: ref.referrerUid,
        userName: usersState.users[referrerIdx].displayName,
        type: 'referral',
        amount: ref.rewardAmount,
        status: 'completed',
        description: `Referral Bonus for ${ref.referredName}`,
        referenceId: ref.id,
        createdAtMs: now,
      });
      creditedNotifs.push({
        userId: ref.referrerUid,
        title: `Referral Bonus Credited (+₹${ref.rewardAmount})`,
        message: `${ref.referredName} completed ₹250+ deposit & 4 matches! ₹${ref.rewardAmount} added to your wallet.`,
        category: 'wallet',
      });
    }
  }
  return { creditedNotifs };
}

function generateServerReferralCode(existingUsers: ServerStoredUser[]): string {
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

interface VerifiedFirebaseAccount {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  photoUrl: string;
  createdAtMs?: number;
}

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseAccount | null> {
  if (!idToken || !firebaseConfig.apiKey) return null;
  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
        displayName?: string;
        photoUrl?: string;
        createdAt?: string;
      }>;
    };
    const u = data.users?.[0];
    if (!u?.localId) return null;
    const createdMs = u.createdAt ? Number(u.createdAt) : undefined;
    return {
      uid: u.localId,
      email: (u.email || '').trim().toLowerCase(),
      emailVerified: Boolean(u.emailVerified),
      displayName: (u.displayName || '').trim(),
      photoUrl: (u.photoUrl || '').trim(),
      createdAtMs: Number.isFinite(createdMs) ? createdMs : undefined,
    };
  } catch {
    return null;
  }
}

function hashPasswordScrypt(password: string, saltHex: string): string {
  return crypto.scryptSync(password, saltHex, 64).toString('hex');
}

function safeEqualText(a: string, b: string): boolean {
  const da = crypto.createHash('sha256').update(a).digest();
  const db = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(da, db);
}

function signAdminToken(email: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: email,
      role: 'admin',
      exp: Date.now() + 12 * 60 * 60 * 1000,
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminToken(token: string): { email: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub?: string;
      role?: string;
      exp?: number;
    };
    if (
      decoded.role !== 'admin' ||
      !decoded.sub ||
      decoded.sub.toLowerCase() !== FIXED_ADMIN_EMAIL ||
      !decoded.exp ||
      Date.now() > decoded.exp
    ) {
      return null;
    }
    return { email: decoded.sub };
  } catch {
    return null;
  }
}

function requireAdminAuth(req: Request, res: Response): { email: string } | null {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const verified = token ? verifyAdminToken(token) : null;
  if (!verified) {
    res.status(401).json({ error: 'Admin authorization required.' });
    return null;
  }
  return verified;
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const PRIMARY_CANONICAL_HOST = 'jkesports.live';
const REDIRECT_TO_PRIMARY_HOSTS = new Set([
  'www.jkesports.live',
  'jkesports.onrender.com',
  'jkesports.ai.studio',
  'www.jkesports.ai.studio',
]);

function extractRequestHostname(req: Request): string {
  const rawHost =
    (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() ||
    req.get('host') ||
    '';
  return rawHost.split(':')[0].trim().toLowerCase();
}

function extractRequestProto(req: Request): string {
  const rawProto = (req.headers['x-forwarded-proto'] as string | undefined)
    ?.split(',')[0]
    ?.trim()
    ?.toLowerCase();
  return rawProto || req.protocol || 'https';
}

function isAllowedCorsOrigin(origin: string): boolean {
  const clean = origin.trim().replace(/\/+$/, '').toLowerCase();
  if (
    clean === 'https://jkesports.live' ||
    clean === 'https://www.jkesports.live' ||
    clean === 'https://jkesports.onrender.com' ||
    clean === 'https://jkesports.ai.studio' ||
    clean === 'http://localhost:3000' ||
    clean === 'http://127.0.0.1:3000' ||
    clean === 'http://localhost:5173' ||
    clean === 'http://127.0.0.1:5173'
  ) {
    return true;
  }
  if (/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.run\.app$/i.test(clean)) {
    return true;
  }
  const envUrl = process.env.APP_URL?.trim().replace(/\/+$/, '').toLowerCase();
  if (envUrl && envUrl !== 'my_app_url' && clean === envUrl) {
    return true;
  }
  return false;
}

function resolvePublicOrigin(req: Request): string {
  const host = extractRequestHostname(req);
  if (host === PRIMARY_CANONICAL_HOST || REDIRECT_TO_PRIMARY_HOSTS.has(host)) {
    return DEFAULT_PUBLIC_ORIGIN;
  }
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && envUrl !== 'MY_APP_URL' && /^https?:\/\//i.test(envUrl)) {
    // Prefer canonical primary domain if APP_URL is configured for production
    if (envUrl.includes('jkesports.')) {
      return DEFAULT_PUBLIC_ORIGIN;
    }
  }
  return DEFAULT_PUBLIC_ORIGIN;
}

function injectSeoIntoHtml(rawHtml: string, reqPath: string, origin: string): {
  html: string;
  statusCode: number;
} {
  const canonicalBase = DEFAULT_PUBLIC_ORIGIN;
  const safeHeroImage = escapeHtmlAttr(`${canonicalBase}/og-banner.jpg`);
  const gscToken = process.env.GOOGLE_SITE_VERIFICATION?.trim();

  const applySeoFields = (params: {
    title: string;
    description: string;
    keywords: string;
    robots: string;
    canonicalUrl: string;
    ogType: string;
    jsonLd: string;
    bodyPreRender: string;
    statusCode: number;
  }) => {
    const safeTitle = escapeHtmlAttr(params.title);
    const safeDesc = escapeHtmlAttr(params.description);
    const safeKeywords = escapeHtmlAttr(params.keywords);
    const safeRobots = escapeHtmlAttr(params.robots);
    const safeCanonical = escapeHtmlAttr(params.canonicalUrl);

    let html = rawHtml;
    html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
    html = html.replace(
      /<meta\s+name="description"[\s\S]*?\/>/i,
      `<meta name="description" content="${safeDesc}" />`
    );
    html = html.replace(
      /<meta\s+name="keywords"[\s\S]*?\/>/i,
      `<meta name="keywords" content="${safeKeywords}" />`
    );
    html = html.replace(
      /<meta\s+name="robots"[\s\S]*?\/>/i,
      `<meta name="robots" content="${safeRobots}" />`
    );
    html = html.replace(
      /<link\s+rel="canonical"[\s\S]*?\/>/i,
      `<link rel="canonical" href="${safeCanonical}" />`
    );
    if (
      gscToken &&
      !gscToken.includes('.html') &&
      !/<meta\s+name="google-site-verification"/i.test(html)
    ) {
      html = html.replace(
        '<!--seo-verification-->',
        `<meta name="google-site-verification" content="${escapeHtmlAttr(gscToken)}" />`
      );
    }
    html = html.replace(
      /<meta\s+property="og:type"[\s\S]*?\/>/i,
      `<meta property="og:type" content="${escapeHtmlAttr(params.ogType)}" />`
    );
    html = html.replace(
      /<meta\s+property="og:url"[\s\S]*?\/>/i,
      `<meta property="og:url" content="${safeCanonical}" />`
    );
    html = html.replace(
      /<meta\s+property="og:title"[\s\S]*?\/>/i,
      `<meta property="og:title" content="${safeTitle}" />`
    );
    html = html.replace(
      /<meta\s+property="og:description"[\s\S]*?\/>/i,
      `<meta property="og:description" content="${safeDesc}" />`
    );
    html = html.replace(
      /<meta\s+property="og:image"[\s\S]*?\/>/i,
      `<meta property="og:image" content="${safeHeroImage}" />`
    );
    html = html.replace(
      /<meta\s+name="twitter:title"[\s\S]*?\/>/i,
      `<meta name="twitter:title" content="${safeTitle}" />`
    );
    html = html.replace(
      /<meta\s+name="twitter:description"[\s\S]*?\/>/i,
      `<meta name="twitter:description" content="${safeDesc}" />`
    );
    html = html.replace(
      /<meta\s+name="twitter:image"[\s\S]*?\/>/i,
      `<meta name="twitter:image" content="${safeHeroImage}" />`
    );
    html = html.replace(
      /<script id="dynamic-seo-ld" type="application\/ld\+json">[\s\S]*?<\/script>/i,
      `<script id="dynamic-seo-ld" type="application/ld+json">${params.jsonLd}</script>`
    );
    html = html.replace('<!--seo-body-->', params.bodyPreRender);

    return {
      html,
      statusCode: params.statusCode,
    };
  };

  if (extractTournamentSlugParam(reqPath) !== null) {
    try {
      const tState = readTournamentState();
      const matched = findMatchByTournamentPath(reqPath, tState.matches || []);
      if (matched) {
        const tSeo = buildTournamentSeoPayload({
          id: matched.id,
          title: matched.title,
          tournamentGroup: matched.tournamentGroup,
          matchType: matched.matchType,
          rewardType: matched.rewardType,
          mapName: matched.mapName,
          scheduledAtMs: matched.scheduledAtMs,
          entryFee: matched.entryFee,
          perKillReward: matched.perKillReward,
          fixedPrizes: matched.fixedPrizes,
          playersPerTeam: matched.playersPerTeam,
          maxSlotsPerUser: matched.maxSlotsPerUser,
          prizePool: matched.prizePool,
          prizeBreakdown: matched.prizeBreakdown,
          maxSlots: matched.maxSlots,
          slotsFilled: matched.slotsFilled,
          status: matched.status,
          registrationStatus: matched.registrationStatus,
          winnersSummary: matched.winnersSummary,
          isSpecialEvent: matched.isSpecialEvent,
        });
        return applySeoFields({
          title: tSeo.title,
          description: tSeo.description,
          keywords: tSeo.keywords,
          robots: tSeo.robots,
          canonicalUrl: tSeo.canonicalUrl,
          ogType: 'website',
          jsonLd: tSeo.jsonLd,
          bodyPreRender: tSeo.ssrBodyHtml,
          statusCode: 200,
        });
      }
    } catch {
      // Fall through cleanly to 404 resolution if tournament state read fails
    }
  }

  const { config, blogArticle, isNotFound } = resolveSeoRoute(reqPath);
  const canonicalUrl = `${canonicalBase}${config.path}`;
  let dynamicTournamentLinksHtml = '';
  if (
    config.key === 'home' ||
    config.key === 'free-fire-india-tournaments' ||
    config.key === 'solo-tournaments' ||
    config.key === 'duo-tournaments' ||
    config.key === 'squad-tournaments' ||
    config.key === 'per-kill-matches'
  ) {
    try {
      const tState = readTournamentState();
      const publicMatches = (tState.matches || []).filter((m) => isTournamentIndexable(m));
      const links = publicMatches
        .slice(0, 12)
        .map(
          (m) =>
            `<a href="${getTournamentPath(m)}">${escapeHtmlAttr(m.title)} (${m.matchType})</a>`
        )
        .join(' | ');
      if (links) {
        dynamicTournamentLinksHtml = `<section aria-label="Active Tournaments"><h2>Live &amp; Upcoming Custom Rooms</h2><p>${links}</p></section>`;
      }
    } catch {
      // Optional crawler links enhancement
    }
  }

  return applySeoFields({
    title: config.title,
    description: config.description,
    keywords: config.keywords,
    robots: config.robots,
    canonicalUrl,
    ogType: config.ogType || 'website',
    jsonLd: buildRouteJsonLd(config, origin || canonicalBase, blogArticle),
    bodyPreRender: buildCrawlerPreRenderHtml(config, blogArticle, dynamicTournamentLinksHtml),
    statusCode: isNotFound ? 404 : 200,
  });
}

function isSpaDocumentRequest(req: Request): boolean {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  const p = (req.originalUrl || req.path).split('?')[0];
  if (
    p.startsWith('/api/') ||
    p.startsWith('/__/') ||
    p.startsWith('/src/') ||
    p.startsWith('/@') ||
    p.startsWith('/node_modules/') ||
    p.startsWith('/assets/') ||
    p === '/offline.html' ||
    p === '/manifest.json' ||
    p === '/manifest.webmanifest' ||
    p === '/sw.js' ||
    p === '/registerSW.js'
  ) {
    return false;
  }
  const ext = path.extname(p);
  if (ext && ext !== '.html') {
    return false;
  }
  const accept = req.headers.accept || '';
  if (accept && !accept.includes('text/html') && !accept.includes('*/*')) {
    return false;
  }
  return true;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(
    compression({
      filter: (req, res) => {
        if (
          req.path === '/api/notifications/stream' ||
          req.path === '/api/tournaments/stream'
        ) {
          return false;
        }
        return compression.filter(req, res);
      },
    })
  );
  app.use(express.json({ limit: '512kb' }));

  // Allowlisted CORS + Security Headers
  app.use((req, res, next) => {
    const reqOrigin = req.headers.origin;
    if (typeof reqOrigin === 'string' && isAllowedCorsOrigin(reqOrigin)) {
      res.setHeader('Access-Control-Allow-Origin', reqOrigin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, X-Requested-With'
      );
      res.setHeader('Access-Control-Max-Age', '86400');
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    const proto = extractRequestProto(req);
    if (proto === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (req.path.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
    }
    next();
  });

  // Loop-free permanent 301 canonical redirects to https://jkesports.live
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }
    const p = req.path || '/';
    if (
      p.startsWith('/api/') ||
      p.startsWith('/__/') ||
      p.startsWith('/.well-known/') ||
      p === '/googlec4c3b88a8a379e77.html'
    ) {
      next();
      return;
    }

    const host = extractRequestHostname(req);
    const proto = extractRequestProto(req);
    if (
      !host ||
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.endsWith('.run.app')
    ) {
      next();
      return;
    }

    const isAltProductionHost = REDIRECT_TO_PRIMARY_HOSTS.has(host);
    const isInsecurePrimary = host === PRIMARY_CANONICAL_HOST && proto === 'http';
    if (isAltProductionHost || isInsecurePrimary) {
      res.redirect(301, `https://${PRIMARY_CANONICAL_HOST}${req.originalUrl || '/'}`);
      return;
    }
    next();
  });

  app.get('/manifest.webmanifest', (_req, res) => {
    res.redirect(301, '/manifest.json');
  });

  // Canonical 301 redirects for legacy alias URLs so duplicate URLs are never indexed
  const aliasRedirects: Record<string, string> = {
    '/home': '/',
    '/matches': '/free-fire-india-tournaments',
    '/rules': '/terms-and-conditions',
    '/support': '/contact-us',
    '/about': '/about-us',
  };
  app.get(Object.keys(aliasRedirects), (req, res) => {
    const dest = aliasRedirects[req.path.toLowerCase()] || '/';
    const qIdx = req.originalUrl.indexOf('?');
    const qs = qIdx !== -1 ? req.originalUrl.slice(qIdx) : '';
    res.redirect(301, `${dest}${qs}`);
  });

  // --- Technical SEO Endpoints ---

  app.get('/robots.txt', (_req, res) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.status(200).send(buildRobotsTxt(DEFAULT_PUBLIC_ORIGIN));
  });

  app.get('/sitemap.xml', (_req, res) => {
    let dynamicTournamentEntries: Array<{
      path: string;
      priority: string;
      changefreq: string;
      lastmod: string;
    }> = [];
    try {
      const tState = readTournamentState();
      dynamicTournamentEntries = (tState.matches || [])
        .filter((m) => isTournamentIndexable(m))
        .map((m) => ({
          path: getTournamentPath(m),
          priority: m.status === 'completed' ? '0.6' : '0.8',
          changefreq: m.status === 'completed' ? 'weekly' : 'daily',
          lastmod: new Date(m.updatedAtMs || m.scheduledAtMs || Date.now())
            .toISOString()
            .slice(0, 10),
        }));
    } catch {
      dynamicTournamentEntries = [];
    }
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=1800');
    res.status(200).send(buildSitemapXml(DEFAULT_PUBLIC_ORIGIN, dynamicTournamentEntries));
  });

  // --- Admin Auth API ---

  app.get('/api/admin/status', (_req, res) => {
    const envPassConfigured = Boolean(
      process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim().length > 0
    );
    const stored = readStoredAdminAuth();
    res.json({
      fixedEmail: FIXED_ADMIN_EMAIL,
      hasPasswordConfigured: envPassConfigured || Boolean(stored),
    });
  });

  app.post('/api/admin/claim', (req, res) => {
    const clientIp = req.ip || 'local';
    if (!checkRateLimit(clientIp)) {
      res.status(429).json({ error: 'Too many attempts. Please try again in 15 minutes.' });
      return;
    }

    const envPassConfigured = Boolean(
      process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim().length > 0
    );
    if (envPassConfigured || readStoredAdminAuth()) {
      res.status(409).json({ error: 'Admin password is already set. Please sign in.' });
      return;
    }

    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (email !== FIXED_ADMIN_EMAIL) {
      res.status(403).json({
        error: `Admin access is restricted to ${FIXED_ADMIN_EMAIL}.`,
      });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'Admin password must be between 8 and 128 characters.' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashPasswordScrypt(password, salt);
    writeStoredAdminAuth({
      email: FIXED_ADMIN_EMAIL,
      salt,
      hash,
      updatedAt: Date.now(),
    });

    clearRateLimit(clientIp);
    const token = signAdminToken(FIXED_ADMIN_EMAIL);
    res.json({ token, email: FIXED_ADMIN_EMAIL });
  });

  app.post('/api/admin/login', (req, res) => {
    const clientIp = req.ip || 'local';
    if (!checkRateLimit(clientIp)) {
      res.status(429).json({ error: 'Too many login attempts. Please wait 15 minutes.' });
      return;
    }

    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (email !== FIXED_ADMIN_EMAIL) {
      res.status(403).json({
        error: `Admin login is restricted to ${FIXED_ADMIN_EMAIL}.`,
      });
      return;
    }

    const envPass = process.env.ADMIN_PASSWORD?.trim();
    if (envPass) {
      if (!safeEqualText(password, envPass)) {
        res.status(401).json({ error: 'Incorrect admin password.' });
        return;
      }
      clearRateLimit(clientIp);
      const token = signAdminToken(FIXED_ADMIN_EMAIL);
      res.json({ token, email: FIXED_ADMIN_EMAIL });
      return;
    }

    const stored = readStoredAdminAuth();
    if (!stored) {
      res.status(409).json({
        error: 'Admin password not set yet. Complete first-time setup first.',
      });
      return;
    }

    const derived = hashPasswordScrypt(password, stored.salt);
    const derivedBuf = Buffer.from(derived, 'hex');
    const storedBuf = Buffer.from(stored.hash, 'hex');
    if (derivedBuf.length !== storedBuf.length || !crypto.timingSafeEqual(derivedBuf, storedBuf)) {
      res.status(401).json({ error: 'Incorrect admin password.' });
      return;
    }

    clearRateLimit(clientIp);
    const token = signAdminToken(FIXED_ADMIN_EMAIL);
    res.json({ token, email: FIXED_ADMIN_EMAIL });
  });

  app.get('/api/admin/session', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verified = token ? verifyAdminToken(token) : null;
    if (!verified) {
      res.status(401).json({ authenticated: false });
      return;
    }
    res.json({ authenticated: true, email: verified.email });
  });

  // --- Player Google Account Sync & Admin User Visibility API ---

  app.post('/api/users/sync', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verified = await verifyFirebaseIdToken(idToken);
    if (!verified) {
      res.status(401).json({ error: 'Valid Google sign-in token required.' });
      return;
    }

    const body = (req.body || {}) as {
      displayName?: unknown;
      ffUid?: unknown;
      mobileNumber?: unknown;
      upiId?: unknown;
      sessionId?: unknown;
      deviceLabel?: unknown;
    };

    const { ipPrefix, ipMasked } = extractClientIpInfo(req);
    const ua = String(req.headers['user-agent'] || 'Browser').slice(0, 180);
    const deviceLabel =
      typeof body.deviceLabel === 'string' && body.deviceLabel.trim()
        ? body.deviceLabel.trim().slice(0, 80)
        : ua.includes('Android')
        ? 'Android Device'
        : ua.includes('iPhone') || ua.includes('iPad')
        ? 'iOS Device'
        : 'Desktop / Web';
    const requestedSessionId =
      typeof body.sessionId === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(body.sessionId.trim())
        ? body.sessionId.trim()
        : `sess_${hashFingerprint(`${verified.uid}:${ua}`)}`;
    const deviceFingerprint = hashFingerprint(`${ua}|${ipPrefix}`);

    const syncOutcome = await withUsersLock(async () => {
      const now = Date.now();
      const state = readUsersState();
      const idx = state.users.findIndex(
        (u) =>
          u.uid === verified.uid ||
          (verified.email && u.email && u.email.toLowerCase() === verified.email)
      );

      const requestedName =
        typeof body.displayName === 'string' ? body.displayName.trim().slice(0, 60) : '';
      const requestedFf =
        typeof body.ffUid === 'string' ? body.ffUid.replace(/\D/g, '').slice(0, 24) : undefined;
      const requestedMobile =
        typeof body.mobileNumber === 'string'
          ? body.mobileNumber.replace(/\D/g, '').slice(0, 15)
          : undefined;
      const requestedUpi =
        typeof body.upiId === 'string' ? body.upiId.trim().slice(0, 80) : undefined;

      let prevIpPrefix = '';
      let prevLoginAt = 0;
      let user: ServerStoredUser;

      if (idx !== -1) {
        const existing = state.users[idx];
        prevIpPrefix = existing.lastIpPrefix || '';
        prevLoginAt = existing.lastLoginAtMs || 0;
        const nextRole =
          verified.email === FIXED_ADMIN_EMAIL && verified.emailVerified
            ? 'admin'
            : existing.role || 'user';
        user = syncUserTierFields({
          ...existing,
          uid: verified.uid,
          email: verified.email || existing.email,
          photoURL: (verified.photoUrl || existing.photoURL || '').slice(0, 500),
          displayName:
            requestedName ||
            existing.displayName ||
            verified.displayName ||
            (verified.email ? verified.email.split('@')[0].slice(0, 24) : 'Player'),
          ffUid: requestedFf !== undefined ? requestedFf : existing.ffUid || '',
          mobileNumber:
            requestedMobile !== undefined ? requestedMobile : existing.mobileNumber || '',
          upiId: requestedUpi !== undefined ? requestedUpi : existing.upiId || '',
          authProvider: existing.authProvider || 'google',
          profileCompleted: true,
          role: nextRole,
          lastIpPrefix: ipPrefix,
          lastDeviceFingerprint: deviceFingerprint,
          lastLoginAtMs: now,
          referralCode: existing.referralCode || generateServerReferralCode(state.users),
          updatedAtMs: now,
        });
        state.users[idx] = user;
      } else {
        const fallbackName =
          requestedName ||
          verified.displayName ||
          (verified.email ? verified.email.split('@')[0].slice(0, 24) : 'FF Player');
        user = syncUserTierFields({
          uid: verified.uid,
          displayName: fallbackName.slice(0, 60),
          email: verified.email,
          photoURL: (verified.photoUrl || '').slice(0, 500),
          authProvider: 'google',
          ffUid: requestedFf || '',
          mobileNumber: requestedMobile || '',
          upiId: requestedUpi || '',
          profileCompleted: true,
          role: verified.email === FIXED_ADMIN_EMAIL && verified.emailVerified ? 'admin' : 'user',
          isBanned: false,
          banReason: '',
          walletBalance: 0,
          totalDeposits: 0,
          totalWinnings: 0,
          totalSpent: 0,
          verifiedMatches: 0,
          verifiedKills: 0,
          playerLevel: 'Bronze',
          highestLevelUnlocked: 'Bronze',
          lastIpPrefix: ipPrefix,
          lastDeviceFingerprint: deviceFingerprint,
          lastLoginAtMs: now,
          referralCode: generateServerReferralCode(state.users),
          createdAtMs: verified.createdAtMs || now,
          updatedAtMs: now,
        });
        state.users.unshift(user);
      }

      state.updatedAtMs = now;
      writeUsersState(state);

      // Check multi-account same IP prefix & rapid IP change risk (non-blocking)
      const sharedIpAccounts = state.users.filter(
        (u) => u.uid !== user.uid && u.role !== 'admin' && u.lastIpPrefix && u.lastIpPrefix === ipPrefix
      );
      const rapidIpJump =
        Boolean(prevIpPrefix && prevIpPrefix !== ipPrefix && now - prevLoginAt < 10 * 60 * 1000);
      const isRisky = sharedIpAccounts.length >= 2 || rapidIpJump;

      return { user, now, sharedCount: sharedIpAccounts.length, rapidIpJump, isRisky, prevIpPrefix };
    });

    const secResult = await withSecurityLock(() => {
      const sec = readSecurityState();
      const sIdx = sec.sessions.findIndex(
        (s) => s.uid === syncOutcome.user.uid && s.sessionId === requestedSessionId
      );
      if (sIdx !== -1 && sec.sessions[sIdx].revoked) {
        return { revoked: true, session: sec.sessions[sIdx] };
      }
      const nextSession: ServerSessionRecord = {
        sessionId: requestedSessionId,
        uid: syncOutcome.user.uid,
        deviceLabel,
        ipPrefix,
        ipMasked,
        deviceFingerprint,
        lastActiveMs: syncOutcome.now,
        createdAtMs: sIdx !== -1 ? sec.sessions[sIdx].createdAtMs : syncOutcome.now,
        revoked: false,
        riskFlagged: syncOutcome.isRisky,
      };
      if (sIdx !== -1) {
        sec.sessions[sIdx] = nextSession;
      } else {
        sec.sessions.unshift(nextSession);
      }

      // Limit per-user stored session records neatly
      const otherSessions = sec.sessions.filter((s) => s.uid !== syncOutcome.user.uid);
      const userSessions = sec.sessions
        .filter((s) => s.uid === syncOutcome.user.uid)
        .slice(0, 12);
      sec.sessions = [...userSessions, ...otherSessions].slice(0, 500);

      if (syncOutcome.isRisky) {
        const recentAlert = sec.alerts.find(
          (a) =>
            a.uid === syncOutcome.user.uid &&
            a.type === 'ip_risk' &&
            syncOutcome.now - a.createdAtMs < 6 * 60 * 60 * 1000
        );
        if (!recentAlert) {
          sec.alerts.unshift({
            id: makeServerId('alert'),
            uid: syncOutcome.user.uid,
            userName: syncOutcome.user.displayName,
            type: 'ip_risk',
            severity: syncOutcome.sharedCount >= 2 ? 'high' : 'medium',
            message: syncOutcome.rapidIpJump
              ? `Rapid network IP switch detected (${syncOutcome.prevIpPrefix}.*.* -> ${ipMasked}). Session kept active with monitoring.`
              : `Multiple accounts (${syncOutcome.sharedCount + 1}) observed on network ${ipMasked}.`,
            meta: { ipMasked, sharedCount: syncOutcome.sharedCount, rapidIpJump: syncOutcome.rapidIpJump },
            resolved: false,
            createdAtMs: syncOutcome.now,
          });
        }
      }

      sec.updatedAtMs = syncOutcome.now;
      writeSecurityState(sec);
      return { revoked: false, session: nextSession };
    });

    if (secResult.revoked) {
      res.status(403).json({
        revoked: true,
        error: 'This session was revoked from your security settings. Please sign in again.',
      });
      return;
    }

    res.json({
      user: syncOutcome.user,
      session: secResult.session,
      riskDetected: syncOutcome.isRisky,
    });
  });

  app.get('/api/sessions', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verified = await verifyFirebaseIdToken(idToken);
    if (!verified) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const sessions = await withSecurityLock(() => {
      const sec = readSecurityState();
      return sec.sessions
        .filter((s) => s.uid === verified.uid)
        .sort((a, b) => b.lastActiveMs - a.lastActiveMs);
    });
    res.json({ sessions });
  });

  app.post('/api/sessions/revoke', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verified = await verifyFirebaseIdToken(idToken);
    if (!verified) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const targetSessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';
    const revokeAllOther = Boolean(req.body?.revokeAllOther);
    const keepSessionId = typeof req.body?.keepSessionId === 'string' ? req.body.keepSessionId.trim() : '';

    const sessions = await withSecurityLock(() => {
      const sec = readSecurityState();
      const now = Date.now();
      for (const s of sec.sessions) {
        if (s.uid !== verified.uid) continue;
        if (revokeAllOther && s.sessionId !== keepSessionId) {
          s.revoked = true;
        } else if (targetSessionId && s.sessionId === targetSessionId) {
          s.revoked = true;
        }
      }
      sec.updatedAtMs = now;
      writeSecurityState(sec);
      return sec.sessions
        .filter((s) => s.uid === verified.uid)
        .sort((a, b) => b.lastActiveMs - a.lastActiveMs);
    });
    await appendAuditLog({
      actorUid: verified.uid,
      actorRole: 'user',
      action: 'SESSION_REVOKED',
      targetId: targetSessionId || 'all_other',
      details: revokeAllOther ? 'Revoked all other active sessions' : `Revoked session ${targetSessionId}`,
    });
    res.json({ sessions });
  });

  // --- Gmail OAuth Memory Vault & Razorpay Verification Helpers ---

  let gmailOAuthVault: {
    accessToken: string;
    connectedEmail: string;
    expiresAtMs: number;
  } | null = null;
  let gmailSyncInFlight = false;

  async function verifyGmailProfileAndFetchMessages(
    accessToken: string,
    alreadySeenMessageIds: Set<string>
  ): Promise<{
    emailAddress: string;
    messages: GmailMessagePayload[];
  }> {
    const profileRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (profileRes.status === 401 || profileRes.status === 403) {
      const errBody = await profileRes.text().catch(() => '');
      const e = new Error(`Gmail OAuth token expired or unauthorized (${profileRes.status}): ${errBody.slice(0, 140)}`);
      (e as Error & { authError?: boolean }).authError = true;
      throw e;
    }
    if (!profileRes.ok) {
      throw new Error(`Gmail profile check failed (${profileRes.status}).`);
    }
    const profileJson = (await profileRes.json()) as { emailAddress?: string };
    const emailAddress = (profileJson.emailAddress || '').trim().toLowerCase();
    if (emailAddress !== GMAIL_MONITOR_EMAIL.toLowerCase()) {
      throw new Error(
        `Connected Gmail (${emailAddress || 'unknown'}) does not match required ${GMAIL_MONITOR_EMAIL}.`
      );
    }

    const q = `from:${EXPECTED_RAZORPAY_SENDER}`;
    const listRes = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${encodeURIComponent(q)}&maxResults=25`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (listRes.status === 401 || listRes.status === 403) {
      const e = new Error(`Gmail read permission denied or token expired (${listRes.status}).`);
      (e as Error & { authError?: boolean }).authError = true;
      throw e;
    }
    if (!listRes.ok) {
      throw new Error(`Gmail message list failed (${listRes.status}).`);
    }
    const listJson = (await listRes.json()) as { messages?: Array<{ id: string }> };
    const ids = (listJson.messages || [])
      .map((m) => m.id)
      .filter((id) => id && !alreadySeenMessageIds.has(id));

    const messages: GmailMessagePayload[] = [];
    for (const msgId of ids) {
      const msgRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(msgId)}?format=full`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      if (msgRes.status === 401 || msgRes.status === 403) {
        const e = new Error(`Gmail message read expired (${msgRes.status}).`);
        (e as Error & { authError?: boolean }).authError = true;
        throw e;
      }
      if (msgRes.ok) {
        messages.push((await msgRes.json()) as GmailMessagePayload);
      }
    }
    return { emailAddress, messages };
  }

  async function executeGmailSyncNow(
    source: 'manual' | 'auto_poll' | 'connect'
  ): Promise<{
    ok: boolean;
    error?: string;
    result?: ReturnType<typeof processRazorpayEmailsInState>;
  }> {
    if (gmailSyncInFlight) {
      return { ok: false, error: 'Gmail sync already in progress.' };
    }
    gmailSyncInFlight = true;
    const now = Date.now();

    try {
      if (!gmailOAuthVault || now >= gmailOAuthVault.expiresAtMs) {
        const wasConnected = Boolean(gmailOAuthVault);
        gmailOAuthVault = null;
        await withFinanceLock(() => {
          const fin = readFinanceState();
          fin.gmailConfig.connected = false;
          fin.gmailConfig.syncStatus = wasConnected ? 'expired' : 'disconnected';
          fin.gmailConfig.lastError = wasConnected
            ? 'Gmail OAuth access token expired. Automatic approvals paused until reconnected.'
            : 'Gmail is disconnected.';
          fin.updatedAtMs = Date.now();
          writeFinanceState(fin);
        });
        return { ok: false, error: 'Gmail is not connected.' };
      }

      const token = gmailOAuthVault.accessToken;
      const seenSet = await withFinanceLock(() => {
        const fin = readFinanceState();
        fin.gmailConfig.syncStatus = 'syncing';
        fin.gmailConfig.lastSyncAtMs = now;
        writeFinanceState(fin);
        return new Set(fin.processedGmailMessageIds);
      });

      const { messages } = await verifyGmailProfileAndFetchMessages(token, seenSet);

      const pendingNotifications: Array<{
        userId: string;
        title: string;
        message: string;
        category: 'wallet' | 'system';
      }> = [];
      const pendingAudits: Array<{
        actorUid: string;
        actorRole: 'admin' | 'system';
        action: string;
        targetId?: string;
        details: string;
        amountInr?: number;
      }> = [];

      const outcome = await withUsersLock(async () =>
        withFinanceLock(async () =>
          withTournamentLock(() => {
            const fin = readFinanceState();
            const uState = readUsersState();
            const tState = readTournamentState();
            const syncNow = Date.now();

            const result = processRazorpayEmailsInState(
              fin,
              uState.users,
              messages,
              {
                now: syncNow,
                gmailConnected: Boolean(gmailOAuthVault && syncNow < gmailOAuthVault.expiresAtMs),
                mode: fin.gmailConfig.mode,
                requireSubmittedUtr: true,
                expectedQrId: RAZORPAY_STATIC_QR_ID,
              },
              {
                makeId: makeServerId,
                onDepositCredited: (dep) => {
                  const { creditedNotifs } = evaluateReferralRewardsInFinance(
                    dep.userId,
                    fin,
                    uState,
                    tState
                  );
                  for (const cn of creditedNotifs) {
                    pendingNotifications.push({
                      userId: cn.userId,
                      title: cn.title,
                      message: cn.message,
                      category: 'wallet',
                    });
                  }
                },
                onNotifyUser: (userId, title, message) => {
                  pendingNotifications.push({ userId, title, message, category: 'wallet' });
                },
                onNotifyAdmin: (title, message) => {
                  pendingNotifications.push({ userId: 'ADMIN_DEPOSITS', title, message, category: 'wallet' });
                },
                onAudit: (action, targetId, details, amountInr) => {
                  pendingAudits.push({
                    actorUid: GMAIL_MONITOR_EMAIL,
                    actorRole: 'system',
                    action,
                    targetId,
                    details: `[${source}] ${details}`,
                    amountInr,
                  });
                },
              }
            );

            fin.gmailConfig.connected = true;
            fin.gmailConfig.connectedEmail = gmailOAuthVault?.connectedEmail || GMAIL_MONITOR_EMAIL;
            fin.gmailConfig.syncStatus = 'connected';
            fin.gmailConfig.lastSyncAtMs = syncNow;
            fin.gmailConfig.lastSuccessSyncAtMs = syncNow;
            fin.gmailConfig.lastError = undefined;
            fin.updatedAtMs = syncNow;
            uState.updatedAtMs = syncNow;
            writeFinanceState(fin);
            writeUsersState(uState);
            return result;
          })
        )
      );

      for (const n of pendingNotifications) {
        await pushServerNotification(n);
      }
      for (const a of pendingAudits) {
        await appendAuditLog(a);
      }

      return { ok: true, result: outcome };
    } catch (err: unknown) {
      const isAuthErr = Boolean((err as Error & { authError?: boolean })?.authError);
      const errMsg = err instanceof Error ? err.message : 'Gmail sync error.';
      if (isAuthErr) {
        gmailOAuthVault = null;
      }
      await withFinanceLock(() => {
        const fin = readFinanceState();
        fin.gmailConfig.connected = !isAuthErr && Boolean(gmailOAuthVault);
        fin.gmailConfig.syncStatus = isAuthErr ? 'expired' : 'error';
        fin.gmailConfig.lastError = errMsg;
        fin.updatedAtMs = Date.now();
        writeFinanceState(fin);
      });
      await appendAuditLog({
        actorUid: GMAIL_MONITOR_EMAIL,
        actorRole: 'system',
        action: isAuthErr ? 'GMAIL_TOKEN_EXPIRED' : 'GMAIL_SYNC_ERROR',
        details: errMsg,
      });
      return { ok: false, error: errMsg };
    } finally {
      gmailSyncInFlight = false;
    }
  }

  // Reconcile expired reservations & sync Gmail periodically while token is active
  setInterval(() => {
    if (gmailOAuthVault && Date.now() < gmailOAuthVault.expiresAtMs) {
      void executeGmailSyncNow('auto_poll');
    } else if (gmailOAuthVault && Date.now() >= gmailOAuthVault.expiresAtMs) {
      void executeGmailSyncNow('auto_poll');
    }
  }, 45_000);

  // --- Public & Admin Deposit Settings ---

  app.get('/api/settings/public', async (_req, res) => {
    const fin = await withFinanceLock(() => readFinanceState());
    res.json({
      minDepositInr: fin.minDepositInr,
      razorpayQrId: RAZORPAY_STATIC_QR_ID,
      razorpayQrImageUrl: VERIFIED_RAZORPAY_QR_IMAGE_URL,
      qrDestinationVerified: true,
      qrVerifiedPayeeName: VERIFIED_RAZORPAY_PAYEE_NAME,
      qrVerifiedUpiDestination: VERIFIED_RAZORPAY_UPI_DESTINATION,
      mode: fin.gmailConfig.mode,
      paiseMinOffset: fin.gmailConfig.paiseMinOffset,
      paiseMaxOffset: fin.gmailConfig.paiseMaxOffset,
      reservationExpiryMinutes: fin.gmailConfig.reservationExpiryMinutes,
    });
  });

  app.post('/api/admin/settings', async (req, res) => {
    const admin = requireAdminAuth(req, res);
    if (!admin) return;
    const incomingQrId =
      typeof req.body?.razorpayQrId === 'string' ? req.body.razorpayQrId.trim() : undefined;
    if (incomingQrId && incomingQrId !== RAZORPAY_STATIC_QR_ID) {
      res.status(400).json({
        error: `Permanent Razorpay QR (${RAZORPAY_STATIC_QR_ID}) is locked and cannot be replaced.`,
      });
      return;
    }

    const updated = await withFinanceLock(() => {
      const fin = readFinanceState();
      if (Number.isFinite(Number(req.body?.minDepositInr))) {
        fin.minDepositInr = Math.max(1, Math.min(100000, Math.round(Number(req.body.minDepositInr))));
      }
      fin.gmailConfig.razorpayQrId = RAZORPAY_STATIC_QR_ID;
      fin.razorpayQrImageUrl = VERIFIED_RAZORPAY_QR_IMAGE_URL;
      fin.qrDestinationVerified = true;
      fin.gmailConfig.qrDestinationVerified = true;
      fin.qrVerifiedPayeeName = VERIFIED_RAZORPAY_PAYEE_NAME;
      fin.gmailConfig.qrVerifiedPayeeName = VERIFIED_RAZORPAY_PAYEE_NAME;
      fin.qrVerifiedUpiDestination = VERIFIED_RAZORPAY_UPI_DESTINATION;
      fin.gmailConfig.qrVerifiedUpiDestination = VERIFIED_RAZORPAY_UPI_DESTINATION;
      fin.updatedAtMs = Date.now();
      writeFinanceState(fin);
      return {
        minDepositInr: fin.minDepositInr,
        razorpayQrId: RAZORPAY_STATIC_QR_ID,
        razorpayQrImageUrl: VERIFIED_RAZORPAY_QR_IMAGE_URL,
        qrDestinationVerified: true,
      };
    });
    await appendAuditLog({
      actorUid: admin.email,
      actorRole: 'admin',
      action: 'DEPOSIT_SETTINGS_UPDATED',
      details: `minDeposit=₹${updated.minDepositInr}, qrId=${RAZORPAY_STATIC_QR_ID} (locked)`,
    });
    res.json(updated);
  });

  // --- Unique-Paise Razorpay QR & UTR Deposits API ---

  app.get('/api/deposits', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verified = await verifyFirebaseIdToken(idToken);
    if (!verified) {
      res.status(401).json({ error: 'Sign in required.' });
      return;
    }
    const deposits = await withFinanceLock(() => {
      const fin = readFinanceState();
      const now = Date.now();
      if (expireStaleReservations(fin, now) > 0) {
        fin.updatedAtMs = now;
        writeFinanceState(fin);
      }
      return fin.deposits
        .filter((d) => d.userId === verified.uid)
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
    });
    res.json({ deposits });
  });

  app.get('/api/deposits/active', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verified = await verifyFirebaseIdToken(idToken);
    if (!verified) {
      res.status(401).json({ error: 'Sign in required.' });
      return;
    }
    const active = await withFinanceLock(() => {
      const fin = readFinanceState();
      const now = Date.now();
      if (expireStaleReservations(fin, now) > 0) {
        fin.updatedAtMs = now;
        writeFinanceState(fin);
      }
      return (
        fin.deposits.find(
          (d) =>
            d.userId === verified.uid &&
            d.status === 'pending' &&
            d.reservationStatus === 'active' &&
            typeof d.reservationExpiresAtMs === 'number' &&
            d.reservationExpiresAtMs > now
        ) || null
      );
    });
    res.json({ deposit: active });
  });

  app.post('/api/deposits/reserve', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verified = await verifyFirebaseIdToken(idToken);
    if (!verified) {
      res.status(401).json({ error: 'Valid Google sign-in required to reserve deposit amount.' });
      return;
    }

    const rawAmount = Math.round(Number(req.body?.amount));
    const forceNew = Boolean(req.body?.forceNew);
    const user = await withUsersLock(() => {
      const uState = readUsersState();
      return uState.users.find((u) => u.uid === verified.uid) || null;
    });
    if (user?.isBanned) {
      res.status(403).json({ error: 'Suspended accounts cannot submit deposits.' });
      return;
    }

    const displayName = user?.displayName || verified.displayName || 'Player';

    const outcome = await withFinanceLock(() => {
      const fin = readFinanceState();
      const now = Date.now();
      const minDep = Math.max(1, fin.minDepositInr || 50);
      if (!Number.isFinite(rawAmount) || rawAmount < minDep || rawAmount > 100000) {
        return {
          status: 400 as const,
          body: { error: `Deposit amount must be between ₹${minDep} and ₹1,00,000.` },
        };
      }

      expireStaleReservations(fin, now);

      // Cancel user's older active reservation without UTR if requesting a new amount / forceNew
      const existingSame = !forceNew
        ? fin.deposits.find(
            (d) =>
              d.userId === verified.uid &&
              d.status === 'pending' &&
              d.reservationStatus === 'active' &&
              d.amount === rawAmount &&
              typeof d.reservationExpiresAtMs === 'number' &&
              d.reservationExpiresAtMs > now
          )
        : null;

      if (existingSame) {
        writeFinanceState(fin);
        return { status: 200 as const, body: { deposit: existingSame, reused: true } };
      }

      // Release older unpaid active draft reservations by the same user cleanly so they don't hog offsets
      for (const oldDep of fin.deposits) {
        if (
          oldDep.userId === verified.uid &&
          oldDep.status === 'pending' &&
          oldDep.reservationStatus === 'active' &&
          !oldDep.utrNumber
        ) {
          oldDep.reservationStatus = 'cancelled';
          oldDep.verificationStatus = 'expired';
          oldDep.verificationNotes = 'Replaced by newer deposit reservation.';
          oldDep.updatedAtMs = now;
        }
      }

      try {
        const record = reserveUniqueDepositInFinance(fin, {
          uid: verified.uid,
          displayName,
          requestedAmountInr: rawAmount,
          now,
          makeId: makeServerId,
        });
        writeFinanceState(fin);
        return { status: 201 as const, body: { deposit: record, reused: false } };
      } catch (err: unknown) {
        return {
          status: 409 as const,
          body: { error: err instanceof Error ? err.message : 'Unable to reserve unique amount.' },
        };
      }
    });

    if (outcome.status === 201 && 'deposit' in outcome.body) {
      const dep = outcome.body.deposit;
      await appendAuditLog({
        actorUid: verified.uid,
        actorRole: 'user',
        action: 'DEPOSIT_AMOUNT_RESERVED',
        targetId: dep.id,
        details: `Requested ₹${dep.amount} -> Unique Payable ₹${formatExactDecimalInr(dep.payablePaise || inrToPaise(dep.amount))}`,
        amountInr: dep.amount,
      });
    }

    res.status(outcome.status).json(outcome.body);
  });

  app.post('/api/deposits', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verified = await verifyFirebaseIdToken(idToken);
    if (!verified) {
      res.status(401).json({ error: 'Valid Google sign-in required to submit deposits.' });
      return;
    }

    const rawAmount = Math.round(Number(req.body?.amount));
    const reservationId =
      typeof req.body?.reservationId === 'string' ? req.body.reservationId.trim() : '';
    const rawUtr = typeof req.body?.utrNumber === 'string' ? req.body.utrNumber.trim() : '';
    const normalizedUtr = rawUtr.replace(/\s+/g, '').toUpperCase();

    if (!/^[A-Z0-9]{8,30}$/.test(normalizedUtr)) {
      res.status(400).json({
        error: 'Enter a valid UTR / Transaction Reference Number (8–30 letters or digits).',
      });
      return;
    }

    const user = await withUsersLock(() => {
      const uState = readUsersState();
      return uState.users.find((u) => u.uid === verified.uid) || null;
    });

    if (user?.isBanned) {
      res.status(403).json({ error: 'Suspended accounts cannot submit deposits.' });
      return;
    }

    const displayName = user?.displayName || verified.displayName || 'Player';

    const pendingNotifications: Array<{
      userId: string;
      title: string;
      message: string;
      category: 'wallet' | 'system';
    }> = [];
    const pendingAudits: Array<{
      actorUid: string;
      actorRole: 'user' | 'system';
      action: string;
      targetId?: string;
      details: string;
      amountInr?: number;
    }> = [];

    const outcome = await withUsersLock(async () =>
      withFinanceLock(async () =>
        withTournamentLock(() => {
          const fin = readFinanceState();
          const uState = readUsersState();
          const tState = readTournamentState();
          const now = Date.now();
          const minDep = Math.max(1, fin.minDepositInr || 50);
          if (!Number.isFinite(rawAmount) || rawAmount < minDep || rawAmount > 100000) {
            return {
              status: 400 as const,
              error: `Deposit amount must be between ₹${minDep} and ₹1,00,000.`,
            };
          }

          expireStaleReservations(fin, now);

          const alreadyUsedUtr =
            fin.processedUtrs.includes(normalizedUtr) ||
            fin.processedPaymentIds.includes(normalizedUtr);
          if (alreadyUsedUtr) {
            return {
              status: 409 as const,
              duplicate: true as const,
              existingId: normalizedUtr,
              existingStatus: 'approved',
            };
          }

          const dup = fin.deposits.find(
            (d) =>
              d.id !== reservationId &&
              (d.normalizedUtr === normalizedUtr ||
                (d.emailUtrOrReference &&
                  d.emailUtrOrReference.replace(/\s+/g, '').toUpperCase() === normalizedUtr) ||
                (d.razorpayPaymentId &&
                  d.razorpayPaymentId.replace(/\s+/g, '').toUpperCase() === normalizedUtr))
          );
          if (dup) {
            return {
              status: 409 as const,
              duplicate: true as const,
              existingId: dup.id,
              existingStatus: dup.status,
            };
          }

          let targetDep: ServerDepositRecord;
          if (reservationId) {
            const resIdx = fin.deposits.findIndex(
              (d) => d.id === reservationId && d.userId === verified.uid
            );
            if (resIdx === -1) {
              return { status: 404 as const, error: 'Deposit reservation not found. Generate a fresh QR amount.' };
            }
            const reserved = fin.deposits[resIdx];
            if (reserved.status !== 'pending') {
              return { status: 409 as const, error: 'This deposit has already been finalized.' };
            }
            if (
              reserved.reservationStatus === 'expired' ||
              reserved.reservationStatus === 'cancelled' ||
              (typeof reserved.reservationExpiresAtMs === 'number' && reserved.reservationExpiresAtMs <= now)
            ) {
              return {
                status: 410 as const,
                error: 'Deposit reservation expired. Generate a fresh unique payable amount before submitting.',
              };
            }
            targetDep = reserved;
          } else {
            // Fallback reservation if caller submitted directly without prior /reserve
            targetDep = reserveUniqueDepositInFinance(fin, {
              uid: verified.uid,
              displayName,
              requestedAmountInr: rawAmount,
              now,
              makeId: makeServerId,
            });
          }

          targetDep.utrNumber = normalizedUtr;
          targetDep.normalizedUtr = normalizedUtr;
          targetDep.reservationStatus = 'utr_submitted';
          targetDep.updatedAtMs = now;

          let autoCredited = false;
          if (targetDep.razorpayPaymentId && targetDep.emailAuthSummary?.passed) {
            const vaultValid = Boolean(gmailOAuthVault && now < gmailOAuthVault.expiresAtMs);
            const recon = reconcileAwaitingUtrDepositInFinance(
              fin,
              uState.users,
              targetDep,
              {
                now,
                gmailConnected: vaultValid,
                mode: fin.gmailConfig.mode,
                requireSubmittedUtr: true,
                expectedQrId: RAZORPAY_STATIC_QR_ID,
              },
              {
                makeId: makeServerId,
                onDepositCredited: (dep) => {
                  const { creditedNotifs } = evaluateReferralRewardsInFinance(
                    dep.userId,
                    fin,
                    uState,
                    tState
                  );
                  for (const cn of creditedNotifs) {
                    pendingNotifications.push({
                      userId: cn.userId,
                      title: cn.title,
                      message: cn.message,
                      category: 'wallet',
                    });
                  }
                },
                onNotifyUser: (userId, title, message) => {
                  pendingNotifications.push({ userId, title, message, category: 'wallet' });
                },
                onNotifyAdmin: (title, message) => {
                  pendingNotifications.push({
                    userId: 'ADMIN_DEPOSITS',
                    title,
                    message,
                    category: 'wallet',
                  });
                },
                onAudit: (action, targetId, details, amountInr) => {
                  pendingAudits.push({
                    actorUid: GMAIL_MONITOR_EMAIL,
                    actorRole: 'system',
                    action,
                    targetId,
                    details: `[utr_submit_reconcile] ${details}`,
                    amountInr,
                  });
                },
              }
            );
            autoCredited = recon.outcome === 'credited';
          } else {
            targetDep.verificationStatus = 'under_review';
            targetDep.verificationNotes =
              'UTR submitted. Under Review until Razorpay payment-success email in Gmail confirms matching transaction reference, amount, and status.';
          }

          fin.updatedAtMs = now;
          uState.updatedAtMs = now;
          writeFinanceState(fin);
          writeUsersState(uState);
          return {
            status: 201 as const,
            duplicate: false as const,
            record: targetDep,
            autoCredited,
          };
        })
      )
    );

    if ('error' in outcome) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }

    if (outcome.duplicate) {
      await appendSecurityAlert({
        uid: verified.uid,
        userName: displayName,
        type: 'duplicate_utr',
        severity: 'high',
        message: `Blocked duplicate UTR submission: ${normalizedUtr} for ₹${rawAmount} (matches ${outcome.existingId}).`,
        meta: { normalizedUtr, existingId: outcome.existingId, amount: rawAmount },
      });
      await appendAuditLog({
        actorUid: verified.uid,
        actorRole: 'user',
        action: 'DUPLICATE_UTR_BLOCKED',
        targetId: outcome.existingId,
        details: `Blocked duplicate UTR ${normalizedUtr}`,
        amountInr: rawAmount,
      });
      res.status(409).json({
        error: `Duplicate UTR rejected: Transaction / UTR ${normalizedUtr} has already been used (${outcome.existingStatus}).`,
      });
      return;
    }

    for (const n of pendingNotifications) {
      await pushServerNotification(n);
    }
    for (const a of pendingAudits) {
      await appendAuditLog(a);
    }

    await pushServerNotification({
      userId: 'ADMIN_DEPOSITS',
      title: outcome.autoCredited ? 'UTR Verified & Auto-Credited' : 'New Razorpay QR UTR Under Review',
      message: `${displayName} submitted UTR ${normalizedUtr} for ₹${outcome.record.amount} (Payable: ₹${formatExactDecimalInr(outcome.record.payablePaise || inrToPaise(outcome.record.amount))}).`,
      category: 'wallet',
    });
    await appendAuditLog({
      actorUid: verified.uid,
      actorRole: 'user',
      action: 'DEPOSIT_SUBMITTED',
      targetId: outcome.record.id,
      details: outcome.autoCredited
        ? `UTR ${normalizedUtr} matched pre-received Razorpay Gmail email and auto-credited wallet.`
        : `UTR ${normalizedUtr} marked Under Review awaiting Razorpay Gmail verification.`,
      amountInr: outcome.record.amount,
    });

    res.status(201).json({ deposit: outcome.record, autoCredited: outcome.autoCredited });
  });

  app.get('/api/admin/deposits', async (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    const deposits = await withFinanceLock(() => {
      const fin = readFinanceState();
      const now = Date.now();
      if (expireStaleReservations(fin, now) > 0) {
        fin.updatedAtMs = now;
        writeFinanceState(fin);
      }
      return [...fin.deposits].sort((a, b) => b.createdAtMs - a.createdAtMs);
    });
    res.json({ deposits });
  });

  app.post('/api/admin/deposits/:id/verify', async (req, res) => {
    const admin = requireAdminAuth(req, res);
    if (!admin) return;
    const depId = req.params.id;
    const decision = req.body?.decision === 'reject' ? 'reject' : 'approve';
    const reason =
      typeof req.body?.reason === 'string' && req.body.reason.trim()
        ? req.body.reason.trim().slice(0, 300)
        : 'UTR verification failed';

    const outcome = await withUsersLock(async () =>
      withFinanceLock(async () =>
        withTournamentLock(() => {
          const fin = readFinanceState();
          const uState = readUsersState();
          const tState = readTournamentState();
          const now = Date.now();
          const dIdx = fin.deposits.findIndex((d) => d.id === depId);
          if (dIdx === -1) return { status: 404, body: { error: 'Deposit not found.' } };
          const dep = fin.deposits[dIdx];
          if (dep.status !== 'pending') {
            return { status: 409, body: { error: 'Deposit already processed.' } };
          }

          if (decision === 'approve') {
            if (dep.razorpayPaymentId && fin.processedPaymentIds.includes(dep.razorpayPaymentId)) {
              return {
                status: 409,
                body: { error: `Razorpay Payment ID ${dep.razorpayPaymentId} already credited.` },
              };
            }
            if (dep.normalizedUtr && fin.processedUtrs.includes(dep.normalizedUtr)) {
              return {
                status: 409,
                body: { error: `UTR ${dep.normalizedUtr} already credited.` },
              };
            }
            const uIdx = uState.users.findIndex((u) => u.uid === dep.userId);
            if (uIdx === -1) {
              return { status: 404, body: { error: 'Player account not found.' } };
            }
            const creditAmt = Math.max(
              1,
              Math.round(
                typeof dep.requestedPaise === 'number' ? dep.requestedPaise / 100 : dep.amount
              )
            );
            dep.status = 'approved';
            dep.reservationStatus = 'completed';
            dep.verificationStatus = 'success';
            dep.reviewedBy = admin.email;
            dep.updatedAtMs = now;
            if (dep.razorpayPaymentId && !fin.processedPaymentIds.includes(dep.razorpayPaymentId)) {
              fin.processedPaymentIds.unshift(dep.razorpayPaymentId);
            }
            if (dep.normalizedUtr && !fin.processedUtrs.includes(dep.normalizedUtr)) {
              fin.processedUtrs.unshift(dep.normalizedUtr);
            }
            if (dep.emailUtrOrReference) {
              const normEmailUtr = dep.emailUtrOrReference.replace(/\s+/g, '').toUpperCase();
              if (normEmailUtr && !fin.processedUtrs.includes(normEmailUtr)) {
                fin.processedUtrs.unshift(normEmailUtr);
              }
            }
            uState.users[uIdx].walletBalance = Math.max(
              0,
              Math.round((uState.users[uIdx].walletBalance || 0) + creditAmt)
            );
            uState.users[uIdx].totalDeposits = Math.max(
              0,
              Math.round((uState.users[uIdx].totalDeposits || 0) + creditAmt)
            );
            uState.users[uIdx].updatedAtMs = now;

            fin.transactions.unshift({
              id: makeServerId('tx'),
              userId: dep.userId,
              userName: dep.userName,
              type: 'deposit',
              amount: creditAmt,
              status: 'completed',
              description: `UPI Deposit Approved (${dep.razorpayPaymentId ? `PayID: ${dep.razorpayPaymentId}` : `UTR: ${dep.utrNumber || dep.referenceNote}`})`,
              referenceId: dep.id,
              createdAtMs: now,
            });

            const { creditedNotifs } = evaluateReferralRewardsInFinance(
              dep.userId,
              fin,
              uState,
              tState
            );
            fin.updatedAtMs = now;
            uState.updatedAtMs = now;
            writeFinanceState(fin);
            writeUsersState(uState);

            return {
              status: 200,
              body: { deposit: dep, user: uState.users[uIdx] },
              notifs: [
                {
                  userId: dep.userId,
                  title: 'Deposit Approved',
                  message: `₹${creditAmt} credited to your wallet${dep.utrNumber ? ` (UTR: ${dep.utrNumber})` : ''}.`,
                  category: 'wallet' as const,
                },
                ...creditedNotifs,
              ],
            };
          }

          dep.status = 'rejected';
          dep.reservationStatus = 'cancelled';
          dep.verificationStatus = 'rejected';
          dep.rejectionReason = reason;
          dep.reviewedBy = admin.email;
          dep.updatedAtMs = now;
          fin.transactions.unshift({
            id: makeServerId('tx'),
            userId: dep.userId,
            userName: dep.userName,
            type: 'deposit',
            amount: dep.amount,
            status: 'rejected',
            description: `Deposit Rejected: ${reason}`,
            referenceId: dep.id,
            createdAtMs: now,
          });
          fin.updatedAtMs = now;
          writeFinanceState(fin);

          return {
            status: 200,
            body: { deposit: dep },
            notifs: [
              {
                userId: dep.userId,
                title: 'Deposit Rejected',
                message: `Your ₹${dep.amount} deposit was rejected. Reason: ${reason}`,
                category: 'wallet' as const,
              },
            ],
          };
        })
      )
    );

    if (outcome.status === 200 && outcome.notifs) {
      for (const n of outcome.notifs) {
        await pushServerNotification(n);
      }
      await appendAuditLog({
        actorUid: admin.email,
        actorRole: 'admin',
        action: decision === 'approve' ? 'DEPOSIT_APPROVED' : 'DEPOSIT_REJECTED',
        targetId: depId,
        details: decision === 'approve' ? 'Approved deposit' : `Rejected: ${reason}`,
        amountInr: outcome.body.deposit?.amount,
      });
    }

    res.status(outcome.status).json(outcome.body);
  });

  // --- Admin Payment Verification Dashboard & Gmail Sync Endpoints ---

  app.get('/api/admin/payment-verification', async (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    const snapshot = await withFinanceLock(() => {
      const fin = readFinanceState();
      const now = Date.now();
      if (expireStaleReservations(fin, now) > 0) {
        fin.updatedAtMs = now;
      }
      const vaultValid = Boolean(gmailOAuthVault && now < gmailOAuthVault.expiresAtMs);
      if (fin.gmailConfig.connected && !vaultValid) {
        fin.gmailConfig.connected = false;
        fin.gmailConfig.syncStatus = gmailOAuthVault ? 'expired' : 'disconnected';
        fin.gmailConfig.lastError =
          'Gmail access token expired or server restarted. Reconnect Gmail for live monitoring.';
      }
      writeFinanceState(fin);

      const sortedDeps = [...fin.deposits].sort((a, b) => b.createdAtMs - a.createdAtMs);
      return {
        gmailConfig: {
          ...fin.gmailConfig,
          connected: vaultValid && fin.gmailConfig.connected,
        },
        minDepositInr: fin.minDepositInr,
        razorpayQrImageUrl: VERIFIED_RAZORPAY_QR_IMAGE_URL,
        qrDestinationVerified: true,
        qrVerifiedPayeeName: VERIFIED_RAZORPAY_PAYEE_NAME,
        qrVerifiedUpiDestination: VERIFIED_RAZORPAY_UPI_DESTINATION,
        qrVerifiedAtMs: fin.qrVerifiedAtMs,
        deposits: sortedDeps.slice(0, 250),
        unmatchedTransactions: fin.unmatchedTransactions.slice(0, 150),
        duplicatePaymentAlerts: fin.duplicatePaymentAlerts.slice(0, 100),
        failedVerifications: fin.failedVerifications.slice(0, 100),
        stats: {
          totalDeposits: sortedDeps.length,
          successfulCount: sortedDeps.filter((d) => d.status === 'approved').length,
          pendingCount: sortedDeps.filter(
            (d) =>
              d.status === 'pending' &&
              d.verificationStatus !== 'under_review' &&
              d.verificationStatus !== 'expired'
          ).length,
          matchedMonitoringCount: sortedDeps.filter(
            (d) => d.status === 'pending' && d.verificationStatus === 'matched_monitoring'
          ).length,
          underReviewCount:
            sortedDeps.filter((d) => d.verificationStatus === 'under_review').length +
            fin.unmatchedTransactions.filter((u) => u.status === 'under_review').length,
          unmatchedCount: fin.unmatchedTransactions.filter((u) => u.status === 'unmatched').length,
          duplicateCount: fin.duplicatePaymentAlerts.length,
          failedCount: fin.failedVerifications.length,
        },
      };
    });
    res.json(snapshot);
  });

  app.post('/api/admin/gmail/connect', async (req, res) => {
    const admin = requireAdminAuth(req, res);
    if (!admin) return;
    const headerToken =
      typeof req.headers['x-gmail-access-token'] === 'string'
        ? req.headers['x-gmail-access-token'].trim()
        : '';
    const accessToken = headerToken || (typeof req.body?.accessToken === 'string' ? req.body.accessToken.trim() : '');
    if (!accessToken) {
      res.status(400).json({ error: 'Gmail OAuth access token required.' });
      return;
    }

    try {
      const profileRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!profileRes.ok) {
        res.status(401).json({ error: 'Failed to verify Gmail OAuth token with Google.' });
        return;
      }
      const profileJson = (await profileRes.json()) as { emailAddress?: string };
      const connectedEmail = (profileJson.emailAddress || '').trim().toLowerCase();
      if (connectedEmail !== GMAIL_MONITOR_EMAIL.toLowerCase()) {
        res.status(403).json({
          error: `Only ${GMAIL_MONITOR_EMAIL} is authorized for payment monitoring (got ${connectedEmail || 'unknown'}).`,
        });
        return;
      }

      const now = Date.now();
      gmailOAuthVault = {
        accessToken,
        connectedEmail,
        expiresAtMs: now + 50 * 60 * 1000,
      };

      const config = await withFinanceLock(() => {
        const fin = readFinanceState();
        fin.gmailConfig.connected = true;
        fin.gmailConfig.connectedEmail = connectedEmail;
        fin.gmailConfig.syncStatus = 'connected';
        fin.gmailConfig.lastError = undefined;
        fin.gmailConfig.tokenExpiresAtMs = gmailOAuthVault?.expiresAtMs;
        fin.updatedAtMs = now;
        writeFinanceState(fin);
        return fin.gmailConfig;
      });

      await appendAuditLog({
        actorUid: admin.email,
        actorRole: 'admin',
        action: 'GMAIL_CONNECTED',
        targetId: connectedEmail,
        details: `Connected read-only Gmail monitor (${connectedEmail}, mode=${config.mode})`,
      });

      const syncOut = await executeGmailSyncNow('connect');
      res.json({
        connectedEmail,
        syncResult: syncOut.result,
        creditedDeposits: syncOut.result?.creditedDeposits || [],
        syncError: syncOut.error,
      });
    } catch (err: unknown) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to connect Gmail monitor.',
      });
    }
  });

  app.post('/api/admin/gmail/disconnect', async (req, res) => {
    const admin = requireAdminAuth(req, res);
    if (!admin) return;
    gmailOAuthVault = null;
    const config = await withFinanceLock(() => {
      const fin = readFinanceState();
      const now = Date.now();
      fin.gmailConfig.connected = false;
      fin.gmailConfig.syncStatus = 'disconnected';
      fin.gmailConfig.tokenExpiresAtMs = undefined;
      fin.gmailConfig.lastError = undefined;
      fin.updatedAtMs = now;
      writeFinanceState(fin);
      return fin.gmailConfig;
    });
    await appendAuditLog({
      actorUid: admin.email,
      actorRole: 'admin',
      action: 'GMAIL_DISCONNECTED',
      targetId: GMAIL_MONITOR_EMAIL,
      details: 'Disconnected Gmail monitor — automatic wallet approvals stopped.',
    });
    res.json({ gmailConfig: config });
  });

  app.post('/api/admin/gmail/mode', async (req, res) => {
    const admin = requireAdminAuth(req, res);
    if (!admin) return;
    const mode: PaymentVerificationMode =
      req.body?.mode === 'automatic_credit' ? 'automatic_credit' : 'monitoring_only';

    const result = await withFinanceLock(() => {
      const fin = readFinanceState();
      const now = Date.now();
      const vaultValid = Boolean(gmailOAuthVault && now < gmailOAuthVault.expiresAtMs);
      if (mode === 'automatic_credit' && !vaultValid) {
        return {
          status: 400 as const,
          body: {
            error: `Connect Gmail (${GMAIL_MONITOR_EMAIL}) before enabling Automatic Credit Mode.`,
          },
        };
      }
      fin.gmailConfig.mode = mode;
      if (Number.isFinite(Number(req.body?.paiseMinOffset))) {
        fin.gmailConfig.paiseMinOffset = Math.max(
          1,
          Math.min(99, Math.round(Number(req.body.paiseMinOffset)))
        );
      }
      if (Number.isFinite(Number(req.body?.paiseMaxOffset))) {
        fin.gmailConfig.paiseMaxOffset = Math.max(
          fin.gmailConfig.paiseMinOffset,
          Math.min(99, Math.round(Number(req.body.paiseMaxOffset)))
        );
      }
      if (Number.isFinite(Number(req.body?.reservationExpiryMinutes))) {
        fin.gmailConfig.reservationExpiryMinutes = Math.max(
          5,
          Math.min(60, Math.round(Number(req.body.reservationExpiryMinutes)))
        );
      }
      if (Number.isFinite(Number(req.body?.minDepositInr))) {
        fin.minDepositInr = Math.max(
          1,
          Math.min(100000, Math.round(Number(req.body.minDepositInr)))
        );
      }
      const incomingQrId =
        typeof req.body?.razorpayQrId === 'string' ? req.body.razorpayQrId.trim() : '';
      if (incomingQrId && incomingQrId !== RAZORPAY_STATIC_QR_ID) {
        return {
          status: 400 as const,
          body: {
            error: `Permanent Razorpay QR (${RAZORPAY_STATIC_QR_ID}) is locked and cannot be changed.`,
          },
        };
      }

      fin.gmailConfig.razorpayQrId = RAZORPAY_STATIC_QR_ID;
      fin.razorpayQrImageUrl = VERIFIED_RAZORPAY_QR_IMAGE_URL;
      fin.qrVerifiedPayeeName = VERIFIED_RAZORPAY_PAYEE_NAME;
      fin.gmailConfig.qrVerifiedPayeeName = VERIFIED_RAZORPAY_PAYEE_NAME;
      fin.qrVerifiedUpiDestination = VERIFIED_RAZORPAY_UPI_DESTINATION;
      fin.gmailConfig.qrVerifiedUpiDestination = VERIFIED_RAZORPAY_UPI_DESTINATION;
      fin.qrDestinationVerified = true;
      fin.gmailConfig.qrDestinationVerified = true;
      fin.qrVerifiedAtMs = fin.qrVerifiedAtMs || now;

      fin.updatedAtMs = now;
      writeFinanceState(fin);
      return {
        status: 200 as const,
        body: {
          gmailConfig: fin.gmailConfig,
          minDepositInr: fin.minDepositInr,
          razorpayQrImageUrl: fin.razorpayQrImageUrl,
          qrDestinationVerified: fin.qrDestinationVerified,
          qrVerifiedPayeeName: fin.qrVerifiedPayeeName,
          qrVerifiedUpiDestination: fin.qrVerifiedUpiDestination,
          qrVerifiedAtMs: fin.qrVerifiedAtMs,
        },
      };
    });

    if (result.status === 200) {
      await appendAuditLog({
        actorUid: admin.email,
        actorRole: 'admin',
        action: 'PAYMENT_VERIFICATION_CONFIG_UPDATED',
        details: `mode=${mode}, qrId=${RAZORPAY_STATIC_QR_ID} (locked), paise=${result.body.gmailConfig.paiseMinOffset}..${result.body.gmailConfig.paiseMaxOffset}, expiry=${result.body.gmailConfig.reservationExpiryMinutes}m, minDep=₹${result.body.minDepositInr}`,
      });
    }
    res.status(result.status).json(result.body);
  });

  app.post('/api/admin/gmail/sync', async (req, res) => {
    const admin = requireAdminAuth(req, res);
    if (!admin) return;
    const headerToken =
      typeof req.headers['x-gmail-access-token'] === 'string'
        ? req.headers['x-gmail-access-token'].trim()
        : '';
    if (headerToken) {
      gmailOAuthVault = {
        accessToken: headerToken,
        connectedEmail: GMAIL_MONITOR_EMAIL,
        expiresAtMs: Date.now() + 50 * 60 * 1000,
      };
    }

    const syncOut = await executeGmailSyncNow('manual');
    await appendAuditLog({
      actorUid: admin.email,
      actorRole: 'admin',
      action: 'GMAIL_MANUAL_SYNC',
      details: syncOut.ok
        ? `Processed ${syncOut.result?.processedMessages ?? 0}, autoCredited=${syncOut.result?.autoCreditedCount ?? 0}, monitoringMatched=${syncOut.result?.matchedMonitoringCount ?? 0}`
        : `Failed: ${syncOut.error}`,
    });

    if (!syncOut.ok) {
      res.status(400).json({ error: syncOut.error || 'Gmail sync failed.' });
      return;
    }
    res.json({
      result: syncOut.result,
      creditedDeposits: syncOut.result?.creditedDeposits || [],
    });
  });

  app.post('/api/admin/payment-verification/resolve', async (req, res) => {
    const admin = requireAdminAuth(req, res);
    if (!admin) return;
    const unmatchedId =
      typeof req.body?.unmatchedId === 'string' ? req.body.unmatchedId.trim() : '';
    const depositId = typeof req.body?.depositId === 'string' ? req.body.depositId.trim() : '';
    const action = req.body?.action as 'approve_match' | 'ignore' | 'mark_resolved';

    const outcome = await withUsersLock(async () =>
      withFinanceLock(async () =>
        withTournamentLock(() => {
          const fin = readFinanceState();
          const uState = readUsersState();
          const tState = readTournamentState();
          const now = Date.now();

          const uIdx = fin.unmatchedTransactions.findIndex((u) => u.id === unmatchedId);
          if (uIdx === -1) {
            return { status: 404 as const, body: { error: 'Unmatched record not found.' } };
          }
          const rec = fin.unmatchedTransactions[uIdx];

          if (action === 'ignore' || action === 'mark_resolved') {
            rec.status = action === 'ignore' ? 'ignored' : 'resolved';
            fin.updatedAtMs = now;
            writeFinanceState(fin);
            return { status: 200 as const, body: { record: rec }, notifs: [] };
          }

          if (action === 'approve_match') {
            if (!depositId) {
              return { status: 400 as const, body: { error: 'Select a deposit to match and credit.' } };
            }
            const dep = fin.deposits.find((d) => d.id === depositId);
            if (!dep || dep.status !== 'pending') {
              return { status: 409 as const, body: { error: 'Deposit is missing or already processed.' } };
            }
            if (fin.processedPaymentIds.includes(rec.paymentId)) {
              return { status: 409 as const, body: { error: `Payment ID ${rec.paymentId} already credited.` } };
            }
            const normRecUtr = rec.utrOrReference
              ? rec.utrOrReference.replace(/\s+/g, '').toUpperCase()
              : '';
            if (normRecUtr && fin.processedUtrs.includes(normRecUtr)) {
              return { status: 409 as const, body: { error: `Transaction/UTR ${normRecUtr} already credited.` } };
            }
            if (dep.normalizedUtr && fin.processedUtrs.includes(dep.normalizedUtr)) {
              return { status: 409 as const, body: { error: `User UTR ${dep.normalizedUtr} already credited.` } };
            }
            const player = uState.users.find((u) => u.uid === dep.userId);
            if (!player) {
              return { status: 404 as const, body: { error: 'Player account not found.' } };
            }

            const creditAmt = Math.max(
              1,
              Math.round(
                typeof dep.requestedPaise === 'number' ? dep.requestedPaise / 100 : dep.amount
              )
            );

            fin.processedPaymentIds.unshift(rec.paymentId);
            if (normRecUtr && !fin.processedUtrs.includes(normRecUtr)) {
              fin.processedUtrs.unshift(normRecUtr);
            }
            if (dep.normalizedUtr && !fin.processedUtrs.includes(dep.normalizedUtr)) {
              fin.processedUtrs.unshift(dep.normalizedUtr);
            }
            dep.status = 'approved';
            dep.reservationStatus = 'completed';
            dep.verificationStatus = 'success';
            dep.razorpayPaymentId = rec.paymentId;
            if (rec.utrOrReference) dep.emailUtrOrReference = rec.utrOrReference;
            dep.gmailMessageId = rec.gmailMessageId;
            dep.actualPaidPaise = rec.amountPaise;
            dep.actualPaidInr = rec.payableAmountInr;
            dep.reviewedBy = admin.email;
            dep.verificationNotes = `Manually matched & approved by admin (${rec.paymentId}).`;
            dep.updatedAtMs = now;

            rec.status = 'resolved';
            rec.resolvedDepositId = dep.id;

            player.walletBalance = Math.max(0, Math.round((player.walletBalance || 0) + creditAmt));
            player.totalDeposits = Math.max(0, Math.round((player.totalDeposits || 0) + creditAmt));
            player.updatedAtMs = now;

            fin.transactions.unshift({
              id: makeServerId('tx'),
              userId: dep.userId,
              userName: dep.userName,
              type: 'deposit',
              amount: creditAmt,
              status: 'completed',
              description: `Razorpay Deposit Manually Matched (${rec.paymentId})`,
              referenceId: dep.id,
              createdAtMs: now,
            });

            const { creditedNotifs } = evaluateReferralRewardsInFinance(
              dep.userId,
              fin,
              uState,
              tState
            );
            fin.updatedAtMs = now;
            uState.updatedAtMs = now;
            writeFinanceState(fin);
            writeUsersState(uState);

            return {
              status: 200 as const,
              body: { record: rec, deposit: dep, creditedDeposits: [dep] },
              notifs: [
                {
                  userId: dep.userId,
                  title: 'Deposit Credited (SUCCESS)',
                  message: `₹${creditAmt} credited to your wallet (${rec.paymentId}).`,
                  category: 'wallet' as const,
                },
                ...creditedNotifs,
              ],
            };
          }

          return { status: 400 as const, body: { error: 'Unsupported resolve action.' } };
        })
      )
    );

    if (outcome.status === 200 && outcome.notifs) {
      for (const n of outcome.notifs) {
        await pushServerNotification(n);
      }
      await appendAuditLog({
        actorUid: admin.email,
        actorRole: 'admin',
        action: 'UNMATCHED_PAYMENT_RESOLVED',
        targetId: unmatchedId,
        details: `action=${action}${depositId ? `, deposit=${depositId}` : ''}`,
      });
    }
    res.status(outcome.status).json(outcome.body);
  });

  app.post('/api/admin/payment-verification/run-tests', async (req, res) => {
    const admin = requireAdminAuth(req, res);
    if (!admin) return;
    const scenarios = runPaymentVerificationTestSuite();
    const passedCount = scenarios.filter((s) => s.passed).length;
    await appendAuditLog({
      actorUid: admin.email,
      actorRole: 'admin',
      action: 'PAYMENT_VERIFICATION_TEST_SUITE',
      details: `Executed ${scenarios.length} verification scenarios (${passedCount}/${scenarios.length} passed)`,
    });
    res.json({
      total: scenarios.length,
      passedCount,
      allPassed: passedCount === scenarios.length,
      scenarios,
    });
  });

  // --- Unlimited Balance-Safe Withdrawals API (Atomic Pending-Hold Reservation) ---

  app.get('/api/withdrawals', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verified = await verifyFirebaseIdToken(idToken);
    if (!verified) {
      res.status(401).json({ error: 'Sign in required.' });
      return;
    }
    const payload = await withUsersLock(async () =>
      withFinanceLock(() => {
        const uState = readUsersState();
        const fin = readFinanceState();
        const user = uState.users.find((u) => u.uid === verified.uid);
        const list = fin.withdrawals
          .filter((w) => w.userId === verified.uid)
          .sort((a, b) => b.createdAtMs - a.createdAtMs);
        const pendingHeld = list
          .filter((w) => w.status === 'pending')
          .reduce((sum, w) => sum + w.amount, 0);
        const walletBalance = user?.walletBalance || 0;
        const availableToWithdraw = Math.max(0, walletBalance - pendingHeld);
        return { withdrawals: list, walletBalance, pendingHeld, availableToWithdraw };
      })
    );
    res.json(payload);
  });

  app.post('/api/withdrawals', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verified = await verifyFirebaseIdToken(idToken);
    if (!verified) {
      res.status(401).json({ error: 'Valid Google sign-in required.' });
      return;
    }

    const amount = Math.round(Number(req.body?.amount));
    const upiId = typeof req.body?.upiId === 'string' ? req.body.upiId.trim().slice(0, 80) : '';
    const idempotencyKey =
      typeof req.body?.idempotencyKey === 'string' ? req.body.idempotencyKey.trim().slice(0, 64) : '';

    if (!Number.isFinite(amount) || amount < 101 || amount > 100000) {
      res.status(400).json({ error: 'Withdrawal amount must be between ₹101 and ₹1,00,000.' });
      return;
    }
    if (!upiId || !upiId.includes('@') || upiId.length < 5) {
      res.status(400).json({ error: 'Valid UPI ID is required in Profile before withdrawing.' });
      return;
    }

    const outcome = await withUsersLock(async () =>
      withFinanceLock(() => {
        const uState = readUsersState();
        const fin = readFinanceState();
        const now = Date.now();
        const user = uState.users.find((u) => u.uid === verified.uid);
        if (!user) return { status: 404, body: { error: 'Account not found.' } };
        if (user.isBanned) {
          return { status: 403, body: { error: 'Suspended accounts cannot request withdrawals.' } };
        }

        if (idempotencyKey) {
          const dupKey = fin.withdrawals.find(
            (w) =>
              w.userId === verified.uid &&
              w.idempotencyKey === idempotencyKey &&
              now - w.createdAtMs < 120_000
          );
          if (dupKey) {
            return { status: 200, body: { withdrawal: dupKey, deduplicated: true } };
          }
        }

        const pendingHeld = fin.withdrawals
          .filter((w) => w.userId === verified.uid && w.status === 'pending')
          .reduce((sum, w) => sum + w.amount, 0);
        const availableToWithdraw = Math.max(0, (user.walletBalance || 0) - pendingHeld);

        if (amount > availableToWithdraw) {
          return {
            status: 400,
            guardTrigger: true,
            userName: user.displayName,
            availableToWithdraw,
            pendingHeld,
            body: {
              error: `Insufficient available balance. Available after ₹${pendingHeld} pending hold is ₹${availableToWithdraw}.`,
            },
          };
        }

        const record: ServerWithdrawalRecord = {
          id: makeServerId('wd'),
          userId: verified.uid,
          userName: user.displayName,
          amount,
          upiId,
          idempotencyKey: idempotencyKey || undefined,
          status: 'pending',
          createdAtMs: now,
          updatedAtMs: now,
        };
        fin.withdrawals.unshift(record);
        fin.updatedAtMs = now;
        writeFinanceState(fin);
        return {
          status: 201,
          body: {
            withdrawal: record,
            pendingHeld: pendingHeld + amount,
            availableToWithdraw: availableToWithdraw - amount,
          },
          userName: user.displayName,
        };
      })
    );

    if ('guardTrigger' in outcome && outcome.guardTrigger) {
      await appendSecurityAlert({
        uid: verified.uid,
        userName: outcome.userName || 'Player',
        type: 'withdrawal_guard',
        severity: 'medium',
        message: `Blocked over-balance withdrawal ₹${amount} (available ₹${outcome.availableToWithdraw}, pending holds ₹${outcome.pendingHeld}).`,
        meta: { amount, availableToWithdraw: outcome.availableToWithdraw, pendingHeld: outcome.pendingHeld },
      });
    } else if (outcome.status === 201) {
      await pushServerNotification({
        userId: 'ADMIN_DEPOSITS',
        title: 'New Withdrawal Request',
        message: `${outcome.userName} requested ₹${amount} payout to ${upiId}.`,
        category: 'wallet',
      });
      await pushServerNotification({
        userId: verified.uid,
        title: 'Withdrawal Request Submitted',
        message: `Your withdrawal of ₹${amount} to ${upiId} is Pending admin verification.`,
        category: 'wallet',
      });
      await appendAuditLog({
        actorUid: verified.uid,
        actorRole: 'user',
        action: 'WITHDRAWAL_REQUESTED',
        targetId: (outcome.body as { withdrawal?: ServerWithdrawalRecord }).withdrawal?.id,
        details: `Requested payout to ${upiId}`,
        amountInr: amount,
      });
    }

    res.status(outcome.status).json(outcome.body);
  });

  app.get('/api/admin/withdrawals', async (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    const withdrawals = await withFinanceLock(() => {
      const fin = readFinanceState();
      return [...fin.withdrawals].sort((a, b) => b.createdAtMs - a.createdAtMs);
    });
    res.json({ withdrawals });
  });

  app.post('/api/admin/withdrawals/:id/verify', async (req, res) => {
    const admin = requireAdminAuth(req, res);
    if (!admin) return;
    const wdId = req.params.id;
    const decision = req.body?.decision === 'reject' ? 'reject' : 'approve';
    const reason =
      typeof req.body?.reason === 'string' && req.body.reason.trim()
        ? req.body.reason.trim().slice(0, 300)
        : 'Verification issue';

    const outcome = await withUsersLock(async () =>
      withFinanceLock(() => {
        const fin = readFinanceState();
        const uState = readUsersState();
        const now = Date.now();
        const wIdx = fin.withdrawals.findIndex((w) => w.id === wdId);
        if (wIdx === -1) return { status: 404, body: { error: 'Withdrawal not found.' } };
        const wd = fin.withdrawals[wIdx];
        if (wd.status !== 'pending') {
          return { status: 409, body: { error: 'Withdrawal already processed.' } };
        }

        const uIdx = uState.users.findIndex((u) => u.uid === wd.userId);
        if (decision === 'approve') {
          if (uIdx === -1) return { status: 404, body: { error: 'Player account not found.' } };
          if ((uState.users[uIdx].walletBalance || 0) < wd.amount) {
            return {
              status: 400,
              body: { error: 'Wallet balance is lower than withdrawal amount. Cannot create negative balance.' },
            };
          }
          uState.users[uIdx].walletBalance = Math.max(
            0,
            Math.round(uState.users[uIdx].walletBalance - wd.amount)
          );
          uState.users[uIdx].updatedAtMs = now;
          wd.status = 'approved';
          wd.reviewedBy = admin.email;
          wd.updatedAtMs = now;
          fin.transactions.unshift({
            id: makeServerId('tx'),
            userId: wd.userId,
            userName: wd.userName,
            type: 'withdraw',
            amount: wd.amount,
            status: 'completed',
            description: `UPI Payout Sent to ${wd.upiId}`,
            referenceId: wd.id,
            createdAtMs: now,
          });
          fin.updatedAtMs = now;
          uState.updatedAtMs = now;
          writeFinanceState(fin);
          writeUsersState(uState);
          return {
            status: 200,
            body: { withdrawal: wd, user: uState.users[uIdx] },
            notif: {
              userId: wd.userId,
              title: 'Withdrawal Paid',
              message: `₹${wd.amount} has been transferred to ${wd.upiId}.`,
              category: 'wallet' as const,
            },
          };
        }

        wd.status = 'rejected';
        wd.rejectionReason = reason;
        wd.reviewedBy = admin.email;
        wd.updatedAtMs = now;
        fin.transactions.unshift({
          id: makeServerId('tx'),
          userId: wd.userId,
          userName: wd.userName,
          type: 'withdraw',
          amount: wd.amount,
          status: 'rejected',
          description: `Withdrawal Rejected: ${reason}`,
          referenceId: wd.id,
          createdAtMs: now,
        });
        fin.updatedAtMs = now;
        writeFinanceState(fin);
        return {
          status: 200,
          body: { withdrawal: wd },
          notif: {
            userId: wd.userId,
            title: 'Withdrawal Rejected',
            message: `Your ₹${wd.amount} withdrawal was rejected. No funds deducted. Reason: ${reason}`,
            category: 'wallet' as const,
          },
        };
      })
    );

    if (outcome.status === 200 && outcome.notif) {
      await pushServerNotification(outcome.notif);
      await appendAuditLog({
        actorUid: admin.email,
        actorRole: 'admin',
        action: decision === 'approve' ? 'WITHDRAWAL_APPROVED' : 'WITHDRAWAL_REJECTED',
        targetId: wdId,
        details: decision === 'approve' ? 'Paid UPI withdrawal' : `Rejected: ${reason}`,
        amountInr: outcome.body.withdrawal?.amount,
      });
    }

    res.status(outcome.status).json(outcome.body);
  });

  app.get('/api/transactions', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verified = await verifyFirebaseIdToken(idToken);
    if (!verified) {
      res.status(401).json({ error: 'Sign in required.' });
      return;
    }
    const transactions = await withFinanceLock(() => {
      const fin = readFinanceState();
      return fin.transactions
        .filter((t) => t.userId === verified.uid)
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
    });
    res.json({ transactions });
  });

  app.get('/api/admin/transactions', async (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    const transactions = await withFinanceLock(() => {
      const fin = readFinanceState();
      return [...fin.transactions].sort((a, b) => b.createdAtMs - a.createdAtMs).slice(0, 300);
    });
    res.json({ transactions });
  });

  // --- Refer & Earn Anti-Fraud API ---

  app.get('/api/referrals', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verified = await verifyFirebaseIdToken(idToken);
    if (!verified) {
      res.status(401).json({ error: 'Sign in required.' });
      return;
    }

    const payload = await withUsersLock(async () =>
      withFinanceLock(() => {
        const uState = readUsersState();
        const fin = readFinanceState();
        const user = uState.users.find((u) => u.uid === verified.uid);
        if (!user) {
          return { referralCode: '', referredByCode: undefined, referrals: [], totalEarned: 0, validCount: 0 };
        }
        const mine = fin.referrals
          .filter((r) => r.referrerUid === verified.uid)
          .sort((a, b) => b.createdAtMs - a.createdAtMs);
        const credited = mine.filter((r) => r.status === 'credited');
        return {
          referralCode: user.referralCode || '',
          referredByCode: user.referredByCode,
          referrals: mine,
          validCount: credited.length,
          totalEarned: credited.reduce((s, r) => s + r.rewardAmount, 0),
        };
      })
    );
    res.json(payload);
  });

  app.post('/api/referrals/apply', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verified = await verifyFirebaseIdToken(idToken);
    if (!verified) {
      res.status(401).json({ error: 'Sign in required.' });
      return;
    }

    const code = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';
    if (!code || code.length < 4 || code.length > 24) {
      res.status(400).json({ error: 'Enter a valid referral code.' });
      return;
    }

    const { ipPrefix } = extractClientIpInfo(req);
    const outcome = await withUsersLock(async () =>
      withFinanceLock(async () =>
        withTournamentLock(() => {
          const uState = readUsersState();
          const fin = readFinanceState();
          const tState = readTournamentState();
          const now = Date.now();
          const uIdx = uState.users.findIndex((u) => u.uid === verified.uid);
          if (uIdx === -1) return { status: 404, body: { error: 'Account not found.' } };
          const currentUser = uState.users[uIdx];

          if (currentUser.referredByUid) {
            return { status: 409, body: { error: 'Referral code has already been applied to this account.' } };
          }

          const referrer = uState.users.find(
            (u) => (u.referralCode || '').toUpperCase() === code && u.uid !== verified.uid
          );
          if (!referrer) {
            return { status: 404, body: { error: 'Invalid referral code or self-referral not allowed.' } };
          }

          const sameNetworkOrDevice =
            Boolean(referrer.lastIpPrefix && ipPrefix && referrer.lastIpPrefix === ipPrefix) ||
            Boolean(
              referrer.lastDeviceFingerprint &&
                currentUser.lastDeviceFingerprint &&
                referrer.lastDeviceFingerprint === currentUser.lastDeviceFingerprint
            );

          currentUser.referredByCode = code;
          currentUser.referredByUid = referrer.uid;
          currentUser.updatedAtMs = now;

          const record: ServerReferralRecord = {
            id: makeServerId('ref'),
            referrerUid: referrer.uid,
            referredUid: currentUser.uid,
            referredName: currentUser.displayName,
            status: sameNetworkOrDevice ? 'flagged' : 'pending',
            rewardAmount: 50,
            matchesJoined: 0,
            depositedAmount: currentUser.totalDeposits || 0,
            flagReason: sameNetworkOrDevice ? 'Shared network / device fingerprint detected' : undefined,
            ipPrefix,
            deviceFingerprint: currentUser.lastDeviceFingerprint,
            createdAtMs: now,
          };
          fin.referrals.unshift(record);
          const { creditedNotifs } = evaluateReferralRewardsInFinance(
            currentUser.uid,
            fin,
            uState,
            tState
          );
          fin.updatedAtMs = now;
          uState.updatedAtMs = now;
          writeFinanceState(fin);
          writeUsersState(uState);
          return {
            status: 200,
            body: { referral: record },
            flagged: sameNetworkOrDevice,
            referrerName: referrer.displayName,
            currentUserName: currentUser.displayName,
            creditedNotifs,
          };
        })
      )
    );

    if (outcome.status === 200 && outcome.flagged) {
      await appendSecurityAlert({
        uid: verified.uid,
        userName: outcome.currentUserName || 'Player',
        type: 'referral_fraud',
        severity: 'high',
        message: `Referral from ${outcome.referrerName} (${code}) flagged due to shared network/device fingerprint.`,
        meta: { code },
      });
    }
    if (outcome.status === 200 && outcome.creditedNotifs) {
      for (const n of outcome.creditedNotifs) await pushServerNotification(n);
    }
    res.status(outcome.status).json(outcome.body);
  });

  app.get('/api/admin/referrals', async (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    const referrals = await withFinanceLock(() => {
      const fin = readFinanceState();
      return [...fin.referrals].sort((a, b) => b.createdAtMs - a.createdAtMs);
    });
    res.json({ referrals });
  });

  app.post('/api/admin/referrals/:id/action', async (req, res) => {
    const admin = requireAdminAuth(req, res);
    if (!admin) return;
    const refId = req.params.id;
    const action = req.body?.action as 'credit' | 'revoke' | 'clear_flag';

    const outcome = await withUsersLock(async () =>
      withFinanceLock(() => {
        const fin = readFinanceState();
        const uState = readUsersState();
        const now = Date.now();
        const rIdx = fin.referrals.findIndex((r) => r.id === refId);
        if (rIdx === -1) return { status: 404, body: { error: 'Referral record not found.' } };
        const rec = fin.referrals[rIdx];

        if (action === 'revoke') {
          rec.status = 'revoked';
          rec.flagReason = 'Revoked by admin';
        } else if (action === 'clear_flag') {
          if (rec.status === 'flagged') {
            rec.status = 'pending';
            rec.flagReason = undefined;
          }
        } else if (action === 'credit') {
          if (rec.status === 'credited') {
            return { status: 409, body: { error: 'Referral bonus already credited.' } };
          }
          const uIdx = uState.users.findIndex((u) => u.uid === rec.referrerUid);
          if (uIdx === -1) return { status: 404, body: { error: 'Referrer not found.' } };
          rec.status = 'credited';
          rec.creditedAtMs = now;
          uState.users[uIdx].walletBalance += rec.rewardAmount;
          uState.users[uIdx].totalWinnings += rec.rewardAmount;
          uState.users[uIdx].updatedAtMs = now;
          fin.transactions.unshift({
            id: makeServerId('tx'),
            userId: rec.referrerUid,
            userName: uState.users[uIdx].displayName,
            type: 'referral',
            amount: rec.rewardAmount,
            status: 'completed',
            description: `Admin Verified Referral Bonus (${rec.referredName})`,
            referenceId: rec.id,
            createdAtMs: now,
          });
        }
        fin.updatedAtMs = now;
        uState.updatedAtMs = now;
        writeFinanceState(fin);
        writeUsersState(uState);
        return { status: 200, body: { referral: rec } };
      })
    );

    if (outcome.status === 200 && action === 'credit' && outcome.body.referral) {
      const r = outcome.body.referral;
      await pushServerNotification({
        userId: r.referrerUid,
        title: `Referral Bonus Credited (+₹${r.rewardAmount})`,
        message: `Admin verified your referral for ${r.referredName}. ₹${r.rewardAmount} credited!`,
        category: 'wallet',
      });
      await appendAuditLog({
        actorUid: admin.email,
        actorRole: 'admin',
        action: 'REFERRAL_CREDITED',
        targetId: refId,
        details: `Credited referral for ${r.referredName}`,
        amountInr: r.rewardAmount,
      });
    }
    res.status(outcome.status).json(outcome.body);
  });

  // --- Player Levels, Live Leaderboard (10-Match Gate) & 3-Month Championship ---

  app.get('/api/leaderboard', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const adminHeader = typeof req.headers['x-admin-token'] === 'string' ? req.headers['x-admin-token'].trim() : '';
    const isAdminReq = Boolean(
      (adminHeader && verifyAdminToken(adminHeader)) || (bearer && verifyAdminToken(bearer))
    );
    const verified = !isAdminReq && bearer ? await verifyFirebaseIdToken(bearer) : null;

    const payload = await withUsersLock(() => {
      const uState = readUsersState();
      const requester = verified ? uState.users.find((u) => u.uid === verified.uid) : null;
      const completedMatches = Math.max(0, Math.floor(requester?.verifiedMatches || 0));
      const unlocked = isAdminReq || completedMatches >= LEADERBOARD_UNLOCK_MATCHES;

      if (!unlocked) {
        return {
          locked: true,
          requiredMatches: LEADERBOARD_UNLOCK_MATCHES,
          completedMatches,
          remainingMatches: Math.max(0, LEADERBOARD_UNLOCK_MATCHES - completedMatches),
          playerLevel: requester?.playerLevel || 'Bronze',
          entries: [],
        };
      }

      const ranked = uState.users
        .filter((u) => !u.isBanned && u.role !== 'admin')
        .map((u) => syncUserTierFields(u))
        .filter((u) => (u.verifiedMatches || 0) > 0 || (u.verifiedKills || 0) > 0 || u.totalWinnings > 0)
        .sort((a, b) => {
          const killsDiff = (b.verifiedKills || 0) - (a.verifiedKills || 0);
          if (killsDiff !== 0) return killsDiff;
          const matchDiff = (b.verifiedMatches || 0) - (a.verifiedMatches || 0);
          if (matchDiff !== 0) return matchDiff;
          return (b.totalWinnings || 0) - (a.totalWinnings || 0);
        })
        .slice(0, 50)
        .map((u, idx) => ({
          rank: idx + 1,
          uid: u.uid,
          playerName: u.displayName,
          photoURL: u.photoURL || '',
          playerLevel: u.playerLevel || 'Bronze',
          matchesPlayed: u.verifiedMatches || 0,
          totalKills: u.verifiedKills || 0,
          totalWinnings: u.totalWinnings || 0,
        }));

      return {
        locked: false,
        requiredMatches: LEADERBOARD_UNLOCK_MATCHES,
        completedMatches,
        remainingMatches: 0,
        playerLevel: requester?.playerLevel || 'Bronze',
        entries: ranked,
      };
    });

    res.json(payload);
  });

  app.get('/api/championship', async (_req, res) => {
    const payload = await withUsersLock(() => {
      const config = readChampionshipState();
      const uState = readUsersState();
      const now = Date.now();
      const msRemaining = Math.max(0, config.endAtMs - now);
      const daysRemaining = Math.ceil(msRemaining / (24 * 60 * 60 * 1000));

      const standings = uState.users
        .filter((u) => !u.isBanned && u.role !== 'admin')
        .map((u) => syncUserTierFields(u))
        .filter((u) => (u.verifiedMatches || 0) > 0 || (u.verifiedKills || 0) > 0)
        .sort((a, b) => {
          const killsDiff = (b.verifiedKills || 0) - (a.verifiedKills || 0);
          if (killsDiff !== 0) return killsDiff;
          return (b.verifiedMatches || 0) - (a.verifiedMatches || 0);
        })
        .slice(0, 25)
        .map((u, idx) => {
          const avgKills = (u.verifiedMatches || 0) > 0 ? (u.verifiedKills || 0) / (u.verifiedMatches || 1) : 0;
          return {
            rank: idx + 1,
            uid: u.uid,
            displayName: u.displayName,
            photoURL: u.photoURL || '',
            playerLevel: u.playerLevel || 'Bronze',
            verifiedKills: u.verifiedKills || 0,
            verifiedMatches: u.verifiedMatches || 0,
            anomalyFlag: avgKills > 18,
          };
        });

      return {
        config,
        daysRemaining,
        msRemaining,
        topThree: standings.slice(0, 3),
        standings,
      };
    });
    res.json(payload);
  });

  app.post('/api/admin/championship/config', async (req, res) => {
    const admin = requireAdminAuth(req, res);
    if (!admin) return;

    const current = readChampionshipState();
    const now = Date.now();
    const next: ServerChampionshipConfig = {
      ...current,
      title:
        typeof req.body?.title === 'string' && req.body.title.trim()
          ? req.body.title.trim().slice(0, 80)
          : current.title,
      prizeName:
        typeof req.body?.prizeName === 'string' && req.body.prizeName.trim()
          ? req.body.prizeName.trim().slice(0, 100)
          : current.prizeName,
      prizeSpecs:
        typeof req.body?.prizeSpecs === 'string' && req.body.prizeSpecs.trim()
          ? req.body.prizeSpecs.trim().slice(0, 200)
          : current.prizeSpecs,
      prizeValueInr:
        Number.isFinite(Number(req.body?.prizeValueInr)) && Number(req.body.prizeValueInr) > 0
          ? Math.round(Number(req.body.prizeValueInr))
          : current.prizeValueInr,
      startAtMs:
        Number.isFinite(Number(req.body?.startAtMs)) && Number(req.body.startAtMs) > 0
          ? Number(req.body.startAtMs)
          : current.startAtMs,
      endAtMs:
        Number.isFinite(Number(req.body?.endAtMs)) && Number(req.body.endAtMs) > 0
          ? Number(req.body.endAtMs)
          : current.endAtMs,
      isFrozen:
        typeof req.body?.isFrozen === 'boolean' ? req.body.isFrozen : current.isFrozen,
      updatedAtMs: now,
    };

    if (req.body?.resetWinner === true) {
      next.winnerVerified = false;
      next.winnerUid = undefined;
      next.winnerName = undefined;
      next.winnerKills = undefined;
      next.winnerMatches = undefined;
    }

    writeChampionshipState(next);
    await appendAuditLog({
      actorUid: admin.email,
      actorRole: 'admin',
      action: 'CHAMPIONSHIP_CONFIG_UPDATED',
      targetId: next.id,
      details: `Updated ${next.title} (${next.prizeName}, frozen=${next.isFrozen})`,
    });
    res.json({ config: next });
  });

  app.post('/api/admin/championship/verify-winner', async (req, res) => {
    const admin = requireAdminAuth(req, res);
    if (!admin) return;
    const config = readChampionshipState();
    const now = Date.now();
    const forceFreeze = Boolean(req.body?.forceFreeze);

    if (!config.isFrozen && now < config.endAtMs && !forceFreeze) {
      res.status(400).json({
        error: 'Freeze the championship standings (or wait for 90-day completion) before verifying the winner.',
      });
      return;
    }

    const winner = await withUsersLock(() => {
      const uState = readUsersState();
      const sorted = uState.users
        .filter((u) => !u.isBanned && u.role !== 'admin')
        .map((u) => syncUserTierFields(u))
        .filter((u) => (u.verifiedMatches || 0) > 0 || (u.verifiedKills || 0) > 0)
        .sort((a, b) => {
          const killsDiff = (b.verifiedKills || 0) - (a.verifiedKills || 0);
          if (killsDiff !== 0) return killsDiff;
          return (b.verifiedMatches || 0) - (a.verifiedMatches || 0);
        });
      const requestedUid = typeof req.body?.winnerUid === 'string' ? req.body.winnerUid.trim() : '';
      return requestedUid ? sorted.find((u) => u.uid === requestedUid) || null : sorted[0] || null;
    });

    if (!winner) {
      res.status(400).json({ error: 'No eligible player with verified kills & matches found.' });
      return;
    }

    const updated: ServerChampionshipConfig = {
      ...config,
      isFrozen: true,
      winnerVerified: true,
      winnerUid: winner.uid,
      winnerName: winner.displayName,
      winnerKills: winner.verifiedKills || 0,
      winnerMatches: winner.verifiedMatches || 0,
      updatedAtMs: now,
    };
    writeChampionshipState(updated);
    await pushServerNotification({
      userId: 'ALL',
      title: 'Championship Winner Announced!',
      message: `${winner.displayName} won the ${updated.title} (${winner.verifiedKills || 0} kills · ${winner.verifiedMatches || 0} matches) for the ${updated.prizeName}!`,
      category: 'match',
    });
    await appendAuditLog({
      actorUid: admin.email,
      actorRole: 'admin',
      action: 'CHAMPIONSHIP_WINNER_VERIFIED',
      targetId: winner.uid,
      details: `Verified ${winner.displayName} (${winner.verifiedKills || 0} kills, ${winner.verifiedMatches || 0} matches)`,
    });
    res.json({ config: updated });
  });

  app.post('/api/admin/players/:uid/verify-stats', async (req, res) => {
    const admin = requireAdminAuth(req, res);
    if (!admin) return;
    const uid = req.params.uid;
    const mode = req.body?.mode === 'set' ? 'set' : 'add';
    const matchesDelta = Math.floor(Number(req.body?.matches ?? 0));
    const killsDelta = Math.floor(Number(req.body?.kills ?? 0));
    if (!Number.isFinite(matchesDelta) || !Number.isFinite(killsDelta)) {
      res.status(400).json({ error: 'Invalid matches or kills value.' });
      return;
    }

    const outcome = await withUsersLock(() => {
      const uState = readUsersState();
      const idx = uState.users.findIndex((u) => u.uid === uid);
      if (idx === -1) return null;
      const cur = syncUserTierFields(uState.users[idx]);
      const prevLevel = cur.playerLevel || 'Bronze';
      const nextMatches =
        mode === 'set'
          ? Math.max(0, matchesDelta)
          : Math.max(0, (cur.verifiedMatches || 0) + matchesDelta);
      const nextKills =
        mode === 'set'
          ? Math.max(0, killsDelta)
          : Math.max(0, (cur.verifiedKills || 0) + killsDelta);

      const updated = syncUserTierFields({
        ...cur,
        verifiedMatches: nextMatches,
        verifiedKills: nextKills,
        updatedAtMs: Date.now(),
      });
      uState.users[idx] = updated;
      uState.updatedAtMs = Date.now();
      writeUsersState(uState);
      return { updated, leveledUp: updated.playerLevel !== prevLevel };
    });

    if (!outcome) {
      res.status(404).json({ error: 'Player not found on server.' });
      return;
    }

    if (killsDelta > 25 && mode === 'add') {
      await appendSecurityAlert({
        uid,
        userName: outcome.updated.displayName,
        type: 'kill_anomaly',
        severity: 'high',
        message: `Admin verified a single batch of +${killsDelta} kills — logged for integrity audit.`,
        meta: { killsDelta, matchesDelta },
      });
    }
    if (outcome.leveledUp) {
      await pushServerNotification({
        userId: uid,
        title: `Rank Up: ${outcome.updated.playerLevel}!`,
        message: `Congrats! With ${outcome.updated.verifiedMatches} verified matches, your JK ESPORTS rank is now ${outcome.updated.playerLevel}.`,
        category: 'match',
      });
    }
    await appendAuditLog({
      actorUid: admin.email,
      actorRole: 'admin',
      action: 'PLAYER_STATS_VERIFIED',
      targetId: uid,
      details: `${mode.toUpperCase()} matches=${matchesDelta}, kills=${killsDelta} -> total ${outcome.updated.verifiedMatches}m / ${outcome.updated.verifiedKills}k (${outcome.updated.playerLevel})`,
    });

    res.json({ user: outcome.updated });
  });

  app.post('/api/admin/tournaments/:id/record-results', async (req, res) => {
    const admin = requireAdminAuth(req, res);
    if (!admin) return;
    const matchId = req.params.id;
    const entries = Array.isArray(req.body?.entries)
      ? (req.body.entries as Array<{ uid: string; confirmedKills?: number; prizeAmount?: number; resultPosition?: number }>)
      : [];

    const result = await withUsersLock(async () =>
      withFinanceLock(async () =>
        withTournamentLock(() => {
          const uState = readUsersState();
          const fin = readFinanceState();
          const tState = readTournamentState();
          const now = Date.now();
          const mIdx = tState.matches.findIndex((m) => m.id === matchId);
          const matchTitle = mIdx !== -1 ? tState.matches[mIdx].title : 'Tournament Match';
          const levelUps: Array<{ uid: string; level: string; matches: number }> = [];
          const anomalies: Array<{ uid: string; name: string; kills: number }> = [];
          const touchedUids = new Set<string>();

          // Credit every verified participant match completion (+1 verified match & kills)
          for (const e of entries) {
            if (!e.uid || touchedUids.has(e.uid)) continue;
            touchedUids.add(e.uid);
            const kills = Math.max(0, Math.min(60, Math.floor(Number(e.confirmedKills) || 0)));
            const prize = Math.max(0, Math.round(Number(e.prizeAmount) || 0));
            const uIdx = uState.users.findIndex((u) => u.uid === e.uid);
            if (uIdx !== -1) {
              const cur = syncUserTierFields(uState.users[uIdx]);
              const prevLevel = cur.playerLevel || 'Bronze';
              const nextUser = syncUserTierFields({
                ...cur,
                verifiedMatches: (cur.verifiedMatches || 0) + 1,
                verifiedKills: (cur.verifiedKills || 0) + kills,
                walletBalance: cur.walletBalance + prize,
                totalWinnings: cur.totalWinnings + prize,
                updatedAtMs: now,
              });
              uState.users[uIdx] = nextUser;
              if (nextUser.playerLevel && nextUser.playerLevel !== prevLevel) {
                levelUps.push({
                  uid: nextUser.uid,
                  level: nextUser.playerLevel,
                  matches: nextUser.verifiedMatches || 0,
                });
              }
              if (kills > 22) {
                anomalies.push({ uid: nextUser.uid, name: nextUser.displayName, kills });
              }
              if (prize > 0) {
                fin.transactions.unshift({
                  id: makeServerId('tx'),
                  userId: nextUser.uid,
                  userName: nextUser.displayName,
                  type: 'win',
                  amount: prize,
                  status: 'completed',
                  description: `Verified Match Reward in ${matchTitle}`,
                  referenceId: matchId,
                  createdAtMs: now,
                });
              }
              evaluateReferralRewardsInFinance(nextUser.uid, fin, uState, tState);
            }
          }

          uState.updatedAtMs = now;
          fin.updatedAtMs = now;
          writeUsersState(uState);
          writeFinanceState(fin);
          return { levelUps, anomalies, processed: touchedUids.size, matchTitle };
        })
      )
    );

    for (const lu of result.levelUps) {
      await pushServerNotification({
        userId: lu.uid,
        title: `Rank Up: ${lu.level}!`,
        message: `You completed ${lu.matches} verified matches and unlocked ${lu.level} tier!`,
        category: 'match',
      });
    }
    for (const an of result.anomalies) {
      await appendSecurityAlert({
        uid: an.uid,
        userName: an.name,
        type: 'kill_anomaly',
        severity: 'high',
        message: `High single-match kill spike (${an.kills} kills) in ${result.matchTitle}.`,
        meta: { matchId, kills: an.kills },
      });
    }
    await appendAuditLog({
      actorUid: admin.email,
      actorRole: 'admin',
      action: 'MATCH_STATS_VERIFIED',
      targetId: matchId,
      details: `Verified ${result.processed} player stats for ${result.matchTitle}`,
    });
    broadcastTournamentUpdate('results_verified', matchId);

    res.json({ ok: true, processed: result.processed });
  });

  // --- Real-Time Notifications (DB + Server-Sent Events SSE) ---

  app.get('/api/notifications', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const adminCheck = bearer ? verifyAdminToken(bearer) : null;
    if (adminCheck) {
      const list = await withNotifLock(() => {
        const nState = readNotificationsState();
        return nState.notifications
          .filter((n) => n.userId === 'ADMIN_DEPOSITS')
          .sort((a, b) => b.createdAtMs - a.createdAtMs)
          .slice(0, 60);
      });
      res.json({ notifications: list });
      return;
    }

    const verified = bearer ? await verifyFirebaseIdToken(bearer) : null;
    if (!verified) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const list = await withNotifLock(() => {
      const nState = readNotificationsState();
      return nState.notifications
        .filter((n) => n.userId === verified.uid || n.userId === 'ALL')
        .sort((a, b) => b.createdAtMs - a.createdAtMs)
        .slice(0, 60);
    });
    res.json({ notifications: list });
  });

  app.get('/api/notifications/stream', async (req, res) => {
    const token = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    let subscriberKey = '';
    const adminCheck = token ? verifyAdminToken(token) : null;
    if (adminCheck) {
      subscriberKey = 'ADMIN_DEPOSITS';
    } else if (token) {
      const verified = await verifyFirebaseIdToken(token);
      if (verified) subscriberKey = verified.uid;
    }
    if (!subscriberKey) {
      res.status(401).end();
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const set = sseClients.get(subscriberKey) || new Set<Response>();
    set.add(res);
    sseClients.set(subscriberKey, set);

    res.write(`event: connected\ndata: ${JSON.stringify({ subscriberKey })}\n\n`);

    const heartbeat = setInterval(() => {
      try {
        res.write(': heartbeat\n\n');
      } catch {
        // Ignore broken pipe
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      const curSet = sseClients.get(subscriberKey);
      if (curSet) {
        curSet.delete(res);
        if (curSet.size === 0) sseClients.delete(subscriberKey);
      }
    });
  });

  app.post('/api/notifications/:id/read', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const adminCheck = bearer ? verifyAdminToken(bearer) : null;
    const verified = !adminCheck && bearer ? await verifyFirebaseIdToken(bearer) : null;
    if (!adminCheck && !verified) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const notifId = req.params.id;
    await withNotifLock(() => {
      const nState = readNotificationsState();
      const target = nState.notifications.find((n) => n.id === notifId);
      if (
        target &&
        (adminCheck || target.userId === verified?.uid)
      ) {
        target.isRead = true;
        nState.updatedAtMs = Date.now();
        writeNotificationsState(nState);
      }
    });
    res.json({ ok: true });
  });

  app.post('/api/admin/notifications', async (req, res) => {
    const admin = requireAdminAuth(req, res);
    if (!admin) return;
    const targetUid = typeof req.body?.targetUid === 'string' ? req.body.targetUid.trim() : 'ALL';
    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 100) : '';
    const message =
      typeof req.body?.message === 'string' ? req.body.message.trim().slice(0, 400) : '';
    const category =
      req.body?.category === 'wallet' ||
      req.body?.category === 'room' ||
      req.body?.category === 'system'
        ? req.body.category
        : 'match';
    if (!title || !message) {
      res.status(400).json({ error: 'Notification title and message are required.' });
      return;
    }
    const notif = await pushServerNotification({
      userId: targetUid || 'ALL',
      title,
      message,
      category,
    });
    await appendAuditLog({
      actorUid: admin.email,
      actorRole: 'admin',
      action: 'NOTIFICATION_SENT',
      targetId: targetUid || 'ALL',
      details: `${title}: ${message.slice(0, 80)}`,
    });
    res.status(201).json({ notification: notif });
  });

  // --- Security Fraud Alerts, Immutable Audit Logs & Non-Destructive Local Migration ---

  app.get('/api/admin/audit-logs', async (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    const logs = await withSecurityLock(() => [...readSecurityState().auditLogs]);
    res.json({ logs });
  });

  app.get('/api/admin/fraud-alerts', async (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    const alerts = await withSecurityLock(() => [...readSecurityState().alerts]);
    res.json({ alerts });
  });

  app.post('/api/admin/fraud-alerts/:id/resolve', async (req, res) => {
    const admin = requireAdminAuth(req, res);
    if (!admin) return;
    const alertId = req.params.id;
    await withSecurityLock(() => {
      const sec = readSecurityState();
      const found = sec.alerts.find((a) => a.id === alertId);
      if (found) {
        found.resolved = true;
        sec.updatedAtMs = Date.now();
        writeSecurityState(sec);
      }
    });
    await appendAuditLog({
      actorUid: admin.email,
      actorRole: 'admin',
      action: 'FRAUD_ALERT_RESOLVED',
      targetId: alertId,
      details: 'Admin reviewed and resolved security alert',
    });
    res.json({ ok: true });
  });

  app.post('/api/sync/migrate-local', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verified = await verifyFirebaseIdToken(bearer);
    if (!verified) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const rawDeps = Array.isArray(req.body?.deposits) ? req.body.deposits : [];
    const rawWds = Array.isArray(req.body?.withdrawals) ? req.body.withdrawals : [];
    const rawTxs = Array.isArray(req.body?.transactions) ? req.body.transactions : [];

    await withFinanceLock(() => {
      const fin = readFinanceState();
      let changed = false;
      for (const d of rawDeps) {
        if (!d || typeof d !== 'object') continue;
        const item = d as Record<string, unknown>;
        if (item.userId !== verified.uid || typeof item.id !== 'string') continue;
        const normUtr = String(item.utrNumber || '').replace(/\s+/g, '').toUpperCase();
        if (!normUtr) continue;
        if (fin.deposits.some((x) => x.id === item.id || x.normalizedUtr === normUtr)) continue;
        fin.deposits.push({
          id: item.id,
          userId: verified.uid,
          userName: String(item.userName || 'Player').slice(0, 60),
          amount: Math.max(50, Math.round(Number(item.amount) || 50)),
          utrNumber: normUtr,
          normalizedUtr: normUtr,
          referenceNote: String(item.referenceNote || `JKES-${normUtr}`).slice(0, 80),
          status: item.status === 'approved' || item.status === 'rejected' ? item.status : 'pending',
          rejectionReason: typeof item.rejectionReason === 'string' ? item.rejectionReason : undefined,
          reviewedBy: typeof item.reviewedBy === 'string' ? item.reviewedBy : undefined,
          createdAtMs: Number(item.createdAtMs) || Date.now(),
          updatedAtMs: Number(item.updatedAtMs) || Date.now(),
        });
        changed = true;
      }
      for (const w of rawWds) {
        if (!w || typeof w !== 'object') continue;
        const item = w as Record<string, unknown>;
        if (item.userId !== verified.uid || typeof item.id !== 'string') continue;
        if (fin.withdrawals.some((x) => x.id === item.id)) continue;
        fin.withdrawals.push({
          id: item.id,
          userId: verified.uid,
          userName: String(item.userName || 'Player').slice(0, 60),
          amount: Math.max(101, Math.round(Number(item.amount) || 101)),
          upiId: String(item.upiId || '').slice(0, 80),
          status: item.status === 'approved' || item.status === 'rejected' ? item.status : 'pending',
          rejectionReason: typeof item.rejectionReason === 'string' ? item.rejectionReason : undefined,
          reviewedBy: typeof item.reviewedBy === 'string' ? item.reviewedBy : undefined,
          createdAtMs: Number(item.createdAtMs) || Date.now(),
          updatedAtMs: Number(item.updatedAtMs) || Date.now(),
        });
        changed = true;
      }
      for (const t of rawTxs) {
        if (!t || typeof t !== 'object') continue;
        const item = t as Record<string, unknown>;
        if (item.userId !== verified.uid || typeof item.id !== 'string') continue;
        if (fin.transactions.some((x) => x.id === item.id)) continue;
        fin.transactions.push({
          id: item.id,
          userId: verified.uid,
          userName: String(item.userName || 'Player').slice(0, 60),
          type:
            item.type === 'deposit' ||
            item.type === 'spend' ||
            item.type === 'win' ||
            item.type === 'withdraw' ||
            item.type === 'refund' ||
            item.type === 'admin_adjust' ||
            item.type === 'referral'
              ? item.type
              : 'deposit',
          amount: Math.max(0, Math.round(Number(item.amount) || 0)),
          status: item.status === 'pending' || item.status === 'rejected' ? item.status : 'completed',
          description: String(item.description || 'Migrated transaction').slice(0, 200),
          referenceId: typeof item.referenceId === 'string' ? item.referenceId : undefined,
          createdAtMs: Number(item.createdAtMs) || Date.now(),
        });
        changed = true;
      }
      if (changed) {
        fin.updatedAtMs = Date.now();
        writeFinanceState(fin);
      }
    });
    res.json({ ok: true });
  });

  app.get('/api/admin/users', async (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    const users = await withUsersLock(() => {
      const state = readUsersState();
      return [...state.users].sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
    });
    res.json({ users });
  });

  app.post('/api/admin/users/import-existing', async (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    const incomingList = Array.isArray(req.body?.users) ? req.body.users : [];
    const merged = await withUsersLock(() => {
      const now = Date.now();
      const state = readUsersState();
      let changed = false;

      for (const raw of incomingList) {
        if (!raw || typeof raw !== 'object') continue;
        const item = raw as Record<string, unknown>;
        const uid = typeof item.uid === 'string' ? item.uid.trim().slice(0, 128) : '';
        const email = typeof item.email === 'string' ? item.email.trim().toLowerCase().slice(0, 120) : '';
        if (!uid) continue;

        const exists = state.users.some(
          (u) => u.uid === uid || (email && u.email && u.email.toLowerCase() === email)
        );
        if (exists) continue;

        state.users.push({
          uid,
          displayName:
            typeof item.displayName === 'string' && item.displayName.trim()
              ? item.displayName.trim().slice(0, 60)
              : email
              ? email.split('@')[0]
              : 'Player',
          email,
          photoURL: typeof item.photoURL === 'string' ? item.photoURL.slice(0, 500) : '',
          authProvider:
            item.authProvider === 'apple' || item.authProvider === 'mobile' || item.authProvider === 'email'
              ? item.authProvider
              : 'google',
          ffUid: typeof item.ffUid === 'string' ? item.ffUid.slice(0, 24) : '',
          mobileNumber: typeof item.mobileNumber === 'string' ? item.mobileNumber.slice(0, 20) : '',
          upiId: typeof item.upiId === 'string' ? item.upiId.slice(0, 80) : '',
          profileCompleted: Boolean(item.profileCompleted ?? true),
          role: item.role === 'admin' ? 'admin' : 'user',
          isBanned: Boolean(item.isBanned),
          banReason: typeof item.banReason === 'string' ? item.banReason.slice(0, 300) : '',
          walletBalance: Number.isFinite(Number(item.walletBalance)) ? Math.max(0, Number(item.walletBalance)) : 0,
          totalDeposits: Number.isFinite(Number(item.totalDeposits)) ? Math.max(0, Number(item.totalDeposits)) : 0,
          totalWinnings: Number.isFinite(Number(item.totalWinnings)) ? Math.max(0, Number(item.totalWinnings)) : 0,
          totalSpent: Number.isFinite(Number(item.totalSpent)) ? Math.max(0, Number(item.totalSpent)) : 0,
          referralCode:
            typeof item.referralCode === 'string' && item.referralCode.trim()
              ? item.referralCode.trim().slice(0, 24)
              : generateServerReferralCode(state.users),
          createdAtMs: Number.isFinite(Number(item.createdAtMs)) ? Number(item.createdAtMs) : now,
          updatedAtMs: Number.isFinite(Number(item.updatedAtMs)) ? Number(item.updatedAtMs) : now,
        });
        changed = true;
      }

      if (changed) {
        state.updatedAtMs = now;
        writeUsersState(state);
      }
      return [...state.users].sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
    });

    res.json({ users: merged });
  });

  app.post('/api/admin/users/:uid/adjust', async (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    const uid = req.params.uid;
    const delta = Number(req.body?.delta);
    if (!Number.isFinite(delta) || delta === 0) {
      res.status(400).json({ error: 'Valid non-zero adjustment delta is required.' });
      return;
    }

    const reason =
      typeof req.body?.reason === 'string' && req.body.reason.trim()
        ? req.body.reason.trim().slice(0, 200)
        : 'Admin adjustment';

    const result = await withUsersLock(async () =>
      withFinanceLock(() => {
        const state = readUsersState();
        const fin = readFinanceState();
        const idx = state.users.findIndex((u) => u.uid === uid);
        if (idx === -1) return null;
        const prev = state.users[idx].walletBalance || 0;
        const next = Math.max(0, Math.round(prev + delta));
        const actualDelta = next - prev;
        const now = Date.now();
        state.users[idx].walletBalance = next;
        state.users[idx].updatedAtMs = now;
        state.updatedAtMs = now;
        fin.transactions.unshift({
          id: makeServerId('tx'),
          userId: uid,
          userName: state.users[idx].displayName,
          type: 'admin_adjust',
          amount: Math.abs(actualDelta),
          status: 'completed',
          description: `${actualDelta >= 0 ? 'Admin Credit' : 'Admin Debit'}: ${reason}`,
          createdAtMs: now,
        });
        fin.updatedAtMs = now;
        writeUsersState(state);
        writeFinanceState(fin);
        return { user: state.users[idx], actualDelta };
      })
    );

    if (!result) {
      res.status(404).json({ error: 'User not found on server.' });
      return;
    }
    await pushServerNotification({
      userId: uid,
      title: 'Wallet Balance Updated',
      message: `Admin adjusted your wallet by ${result.actualDelta >= 0 ? '+' : '-'}₹${Math.abs(result.actualDelta)}. Reason: ${reason}`,
      category: 'wallet',
    });
    res.json({ user: result.user });
  });

  app.post('/api/admin/users/:uid/ban', async (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    const uid = req.params.uid;
    const ban = Boolean(req.body?.ban);
    const reason =
      typeof req.body?.reason === 'string'
        ? req.body.reason.trim().slice(0, 300)
        : 'Violated tournament rules';

    const result = await withUsersLock(() => {
      const state = readUsersState();
      const idx = state.users.findIndex((u) => u.uid === uid);
      if (idx === -1) return null;
      state.users[idx].isBanned = ban;
      state.users[idx].banReason = ban ? reason || 'Violated tournament rules' : '';
      state.users[idx].updatedAtMs = Date.now();
      state.updatedAtMs = Date.now();
      writeUsersState(state);
      return state.users[idx];
    });

    if (!result) {
      res.status(404).json({ error: 'User not found on server.' });
      return;
    }
    res.json({ user: result });
  });

  // --- Sequential Tournament Unlock Backend API (Atomic Single-Flight Lock + Live SSE) ---

  app.get('/api/tournaments/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    tournamentSseClients.add(res);
    res.write(
      `event: connected\ndata: ${JSON.stringify({ connected: true, serverTimeMs: Date.now() })}\n\n`
    );

    const heartbeat = setInterval(() => {
      try {
        res.write(': heartbeat\n\n');
      } catch {
        // Ignore broken pipe
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      tournamentSseClients.delete(res);
    });
  });

  app.get('/api/tournaments', async (_req, res) => {
    const state = await withTournamentLock(() => {
      const cur = readTournamentState();
      return cur;
    });
    res.json({
      matches: sortChronologicalIds(state.matches),
      serverTimeMs: Date.now(),
    });
  });

  app.post('/api/tournaments/join', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verified = bearer ? await verifyFirebaseIdToken(bearer) : null;

    const result = await withUsersLock(async () =>
      withFinanceLock(async () =>
        withTournamentLock(() => {
          const now = Date.now();
          const state = readTournamentState();
          const uState = readUsersState();
          const fin = readFinanceState();

          const matchId = typeof req.body?.matchId === 'string' ? req.body.matchId.trim() : '';
          const uid = typeof req.body?.uid === 'string' ? req.body.uid.trim() : '';
          const displayName =
            typeof req.body?.displayName === 'string' ? req.body.displayName.trim().slice(0, 60) : '';
          const ffUid = typeof req.body?.ffUid === 'string' ? req.body.ffUid.trim().slice(0, 24) : '';
          const mobileNumber =
            typeof req.body?.mobileNumber === 'string'
              ? req.body.mobileNumber.replace(/\D/g, '').slice(0, 15)
              : '';
          const slotsRequested = Math.floor(Number(req.body?.slotsRequested ?? 1));
          const rawTeammates = Array.isArray(req.body?.teammateUids) ? req.body.teammateUids : [];

          if (!matchId || !uid || ffUid.length < 5 || mobileNumber.length < 10) {
            return {
              status: 400,
              body: { error: 'Valid matchId, player uid, Free Fire UID, and WhatsApp Number are required.' },
              notifs: [] as Array<{ userId: string; title: string; message: string; category: 'match' | 'wallet' | 'room' | 'system' }>,
              becameFull: false,
              fullMatchTitle: '',
              fullMatchId: '',
              slotsDisplay: '',
            };
          }

          const mIdx = state.matches.findIndex((m) => m.id === matchId);
          if (mIdx === -1) {
            return {
              status: 404,
              body: { error: 'Tournament match not found.' },
              notifs: [],
              becameFull: false,
              fullMatchTitle: '',
              fullMatchId: '',
              slotsDisplay: '',
            };
          }

          const curMatch = state.matches[mIdx];
          const regStatus: MatchRegistrationStatus = curMatch.registrationStatus || 'locked';

          if (curMatch.status === 'cancelled' || regStatus === 'cancelled') {
            return {
              status: 409,
              body: { error: 'This tournament has been cancelled.' },
              notifs: [],
              becameFull: false,
              fullMatchTitle: '',
              fullMatchId: '',
              slotsDisplay: '',
            };
          }
          if (curMatch.status === 'completed' || regStatus === 'completed') {
            return {
              status: 409,
              body: { error: 'This tournament is already completed.' },
              notifs: [],
              becameFull: false,
              fullMatchTitle: '',
              fullMatchId: '',
              slotsDisplay: '',
            };
          }
          if (curMatch.status === 'live') {
            return {
              status: 409,
              body: { error: 'This match is already ongoing (Live). Registration is closed.' },
              notifs: [],
              becameFull: false,
              fullMatchTitle: '',
              fullMatchId: '',
              slotsDisplay: '',
            };
          }
          if (regStatus === 'locked') {
            return {
              status: 403,
              body: {
                error:
                  'Tournament is locked (Upcoming). Complete the currently active tournament first.',
              },
              notifs: [],
              becameFull: false,
              fullMatchTitle: '',
              fullMatchId: '',
              slotsDisplay: '',
            };
          }
          if (regStatus === 'paused') {
            return {
              status: 403,
              body: { error: 'Registration is temporarily paused by admin.' },
              notifs: [],
              becameFull: false,
              fullMatchTitle: '',
              fullMatchId: '',
              slotsDisplay: '',
            };
          }
          if (regStatus === 'closed') {
            return {
              status: 403,
              body: { error: 'Registration has been closed by admin.' },
              notifs: [],
              becameFull: false,
              fullMatchTitle: '',
              fullMatchId: '',
              slotsDisplay: '',
            };
          }
          if (regStatus === 'full' || curMatch.slotsFilled >= curMatch.maxSlots) {
            return {
              status: 409,
              body: { error: 'All slots in this tournament are FULL.' },
              notifs: [],
              becameFull: false,
              fullMatchTitle: '',
              fullMatchId: '',
              slotsDisplay: '',
            };
          }

          const maxAllowed =
            curMatch.maxSlotsPerUser || MODE_TEAM_RULES[curMatch.matchType].maxSlotsPerUser;
          if (!Number.isFinite(slotsRequested) || slotsRequested < 1 || slotsRequested > maxAllowed) {
            return {
              status: 400,
              body: {
                error: `For ${curMatch.matchType} matches, you can book between 1 and ${maxAllowed} slot(s).`,
              },
              notifs: [],
              becameFull: false,
              fullMatchTitle: '',
              fullMatchId: '',
              slotsDisplay: '',
            };
          }

          if (curMatch.slotsFilled + slotsRequested > curMatch.maxSlots) {
            return {
              status: 409,
              body: { error: 'Not enough remaining slots in this match.' },
              notifs: [],
              becameFull: false,
              fullMatchTitle: '',
              fullMatchId: '',
              slotsDisplay: '',
            };
          }

          const duplicate = state.participants.some(
            (p) => p.matchId === curMatch.id && p.uid === uid && p.paymentStatus === 'paid'
          );
          if (duplicate) {
            return {
              status: 409,
              body: { error: 'You have already joined this tournament. Duplicate bookings are blocked.' },
              notifs: [],
              becameFull: false,
              fullMatchTitle: '',
              fullMatchId: '',
              slotsDisplay: '',
            };
          }

          const totalFee = calculateBookingFee(curMatch.entryFee, slotsRequested);
          const verifiedUserIdx =
            verified && verified.uid === uid
              ? uState.users.findIndex((u) => u.uid === verified.uid)
              : -1;

          if (verifiedUserIdx !== -1 && totalFee > 0) {
            const serverBal = uState.users[verifiedUserIdx].walletBalance || 0;
            if (serverBal < totalFee) {
              return {
                status: 400,
                body: {
                  error: `Insufficient wallet balance (₹${serverBal}). Need ₹${totalFee} to join.`,
                },
                notifs: [],
                becameFull: false,
                fullMatchTitle: '',
                fullMatchId: '',
                slotsDisplay: '',
              };
            }
          }

          const cleanTeammates = rawTeammates
            .filter((x: unknown): x is string => typeof x === 'string')
            .map((id: string) => id.trim().slice(0, 24))
            .filter(Boolean)
            .slice(0, Math.max(0, slotsRequested - 1));

          curMatch.slotsFilled += slotsRequested;
          curMatch.totalCollected = (curMatch.totalCollected || 0) + totalFee;
          curMatch.updatedAtMs = now;

          let becameFull = false;
          if (curMatch.slotsFilled >= curMatch.maxSlots) {
            curMatch.registrationStatus = 'full';
            becameFull = true;
          }

          const participant: ServerStoredParticipant = {
            uid,
            matchId: curMatch.id,
            matchTitle: curMatch.title,
            matchType: curMatch.matchType,
            rewardType: curMatch.rewardType,
            displayName: displayName || `Player_${uid.slice(-4)}`,
            ffUid,
            mobileNumber,
            slotsBooked: slotsRequested,
            teammateUids: cleanTeammates,
            entryFee: curMatch.entryFee,
            totalPaid: totalFee,
            paymentStatus: 'paid',
            joinedAtMs: now,
          };
          state.participants.unshift(participant);
          // Hold queue when FULL — do NOT unlock next match until Admin marks COMPLETED
          state.matches = reconcileSequentialLocks(state.matches, {
            now,
            allowAutoUnlock: false,
          });
          state.updatedAtMs = now;
          writeTournamentState(state);

          const notifs: Array<{
            userId: string;
            title: string;
            message: string;
            category: 'match' | 'wallet' | 'room' | 'system';
          }> = [];

          if (becameFull) {
            notifs.push({
              userId: 'ADMIN_DEPOSITS',
              title: `Match FULL: ${curMatch.title}`,
              message: `${curMatch.matchType} lobby reached ${curMatch.slotsFilled}/${curMatch.maxSlots} capacity. Registration closed automatically — share Room ID/Password & Start Match!`,
              category: 'match',
            });
          }

          if (verifiedUserIdx !== -1) {
            if (totalFee > 0) {
              uState.users[verifiedUserIdx].walletBalance = Math.max(
                0,
                Math.round((uState.users[verifiedUserIdx].walletBalance || 0) - totalFee)
              );
              uState.users[verifiedUserIdx].totalSpent = Math.round(
                (uState.users[verifiedUserIdx].totalSpent || 0) + totalFee
              );
              uState.users[verifiedUserIdx].updatedAtMs = now;
              fin.transactions.unshift({
                id: makeServerId('tx'),
                userId: verified!.uid,
                userName: uState.users[verifiedUserIdx].displayName,
                type: 'spend',
                amount: totalFee,
                status: 'completed',
                description: `Joined ${curMatch.title} (${curMatch.matchType} · ${slotsRequested} slot${slotsRequested > 1 ? 's' : ''})`,
                referenceId: curMatch.id,
                createdAtMs: now,
              });
            }
            const { creditedNotifs } = evaluateReferralRewardsInFinance(
              verified!.uid,
              fin,
              uState,
              state
            );
            for (const cn of creditedNotifs) {
              notifs.push({
                userId: cn.userId,
                title: cn.title,
                message: cn.message,
                category: 'wallet',
              });
            }
            uState.updatedAtMs = now;
            fin.updatedAtMs = now;
            writeUsersState(uState);
            writeFinanceState(fin);
          }

          return {
            status: 200,
            body: {
              participant,
              match: state.matches.find((m) => m.id === curMatch.id),
              matches: sortChronologicalIds(state.matches),
              autoUnlockedMatchId: null,
              becameFull,
            },
            notifs,
            becameFull,
            fullMatchTitle: curMatch.title,
            fullMatchId: curMatch.id,
            slotsDisplay: `${curMatch.slotsFilled}/${curMatch.maxSlots}`,
          };
        })
      )
    );

    if (result.status === 200) {
      for (const n of result.notifs) {
        await pushServerNotification(n);
      }
      if (result.becameFull) {
        await appendAuditLog({
          actorUid: 'system',
          actorRole: 'system',
          action: 'MATCH_FULL_CAPACITY',
          targetId: result.fullMatchId,
          details: `${result.fullMatchTitle} reached ${result.slotsDisplay}; registration auto-closed (awaiting match start & completion).`,
        });
      }
      broadcastTournamentUpdate(result.becameFull ? 'match_full' : 'match_joined', matchIdFromBody(req));
    }

    res.status(result.status).json(result.body);
  });

  function matchIdFromBody(req: Request): string | undefined {
    return typeof req.body?.matchId === 'string' ? req.body.matchId.trim() : undefined;
  }

  app.get('/api/tournaments/:id/participants', async (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    const matchId = req.params.id;
    const list = await withTournamentLock(() => {
      const state = readTournamentState();
      return state.participants.filter((p) => p.matchId === matchId);
    });
    res.json({ participants: list });
  });

  app.post('/api/tournaments/sync-timetable', async (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    const slots = Array.isArray(req.body?.slots) ? (req.body.slots as TimetableSlot[]) : [];
    const result = await withTournamentLock(() => {
      const now = Date.now();
      const state = readTournamentState();
      for (const slot of slots) {
        const mIdx = state.matches.findIndex((m) => m.id === slot.matchId);
        if (mIdx !== -1 && state.matches[mIdx].status === 'upcoming') {
          const schedMs = getIstDayEpochMs(now, slot.startMinutesIst);
          state.matches[mIdx].scheduledAtMs = schedMs;
          state.matches[mIdx].unlockAtMs = schedMs - 10 * 60 * 1000;
          state.matches[mIdx].extraWindowEndMs = schedMs + EXTRA_JOINING_WINDOW_MS;
          state.matches[mIdx].sequenceOrder = slot.slotNumber;
          state.matches[mIdx].updatedAtMs = now;
        }
      }
      state.matches = reconcileSequentialLocks(state.matches, { now });
      state.updatedAtMs = now;
      writeTournamentState(state);
      return sortChronologicalIds(state.matches);
    });
    broadcastTournamentUpdate('timetable_synced');
    res.json({ matches: result });
  });

  app.post('/api/tournaments/save', async (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    const input = req.body || {};
    const result = await withTournamentLock(() => {
      const now = Date.now();
      const state = readTournamentState();
      const id = typeof input.id === 'string' && input.id.trim() ? input.id.trim() : '';
      const matchType: MatchType =
        input.matchType === 'Duo' || input.matchType === 'Squad' ? input.matchType : 'Solo';
      const rewardType: RewardType = input.rewardType === 'per_kill' ? 'per_kill' : 'top_prize';
      const teamRules = MODE_TEAM_RULES[matchType];
      const schedMs = Number(input.scheduledAtMs) || now + 3600_000;
      const isBurmunda =
        input.tournamentGroup === 'burmunda_classic' ||
        isBurmundaClassicMatch(String(input.mapName || ''), input.tournamentGroup);

      const resolvedFee = Math.max(0, Math.round(Number(input.entryFee) || 0));
      const resolvedMaxSlots = Math.max(2, Math.round(Number(input.maxSlots) || teamRules.maxSlots));
      const resolvedPerKill =
        rewardType === 'per_kill' ? Math.max(1, Math.round(Number(input.perKillReward) || 20)) : 0;

      const resolvedFixed: Record<number, number> = {};
      if (rewardType === 'top_prize' && input.fixedPrizes && typeof input.fixedPrizes === 'object') {
        for (const rank of [1, 2, 3]) {
          const val = Math.max(0, Math.round(Number(input.fixedPrizes[rank]) || 0));
          if (val > 0) resolvedFixed[rank] = val;
        }
      }
      const resolvedPool =
        rewardType === 'top_prize'
          ? (resolvedFixed[1] || 0) + (resolvedFixed[2] || 0) + (resolvedFixed[3] || 0) ||
            Math.max(0, Math.round(Number(input.prizePool) || 0))
          : 0;
      const resolvedBreakdown =
        (typeof input.prizeBreakdown === 'string' && input.prizeBreakdown.trim()) ||
        formatPrizeBreakdown(rewardType, resolvedPerKill, resolvedFixed);

      const maxSeq = state.matches.reduce(
        (max, m, i) => Math.max(max, typeof m.sequenceOrder === 'number' ? m.sequenceOrder : i + 1),
        0
      );

      const existingIdx = id ? state.matches.findIndex((m) => m.id === id) : -1;
      let savedId = id;
      if (existingIdx !== -1) {
        state.matches[existingIdx] = {
          ...state.matches[existingIdx],
          title: String(input.title || state.matches[existingIdx].title).trim(),
          tournamentGroup: isBurmunda ? 'burmunda_classic' : 'other',
          matchType,
          rewardType,
          mapName: isBurmunda
            ? 'Burmunda Classic'
            : String(input.mapName || 'Bermuda').trim(),
          scheduledAtMs: schedMs,
          unlockAtMs: schedMs - 10 * 60 * 1000,
          extraWindowEndMs: schedMs + EXTRA_JOINING_WINDOW_MS,
          entryFee: resolvedFee,
          perKillReward: resolvedPerKill,
          fixedPrizes: resolvedFixed,
          playersPerTeam: teamRules.playersPerTeam,
          maxSlotsPerUser: teamRules.maxSlotsPerUser,
          prizePool: resolvedPool,
          prizeBreakdown: resolvedBreakdown,
          maxSlots: resolvedMaxSlots,
          isSpecialEvent: Boolean(input.isSpecialEvent),
          customImageUrl:
            typeof input.customImageUrl === 'string' && input.customImageUrl.trim()
              ? input.customImageUrl.trim()
              : undefined,
          updatedAtMs: now,
        };
      } else {
        savedId = id || `match_${now}_${Math.random().toString(36).slice(2, 8)}`;
        state.matches.push({
          id: savedId,
          title: String(input.title || 'New Tournament').trim(),
          tournamentGroup: isBurmunda ? 'burmunda_classic' : 'other',
          matchType,
          rewardType,
          mapName: isBurmunda
            ? 'Burmunda Classic'
            : String(input.mapName || 'Bermuda').trim(),
          scheduledAtMs: schedMs,
          unlockAtMs: schedMs - 10 * 60 * 1000,
          extraWindowEndMs: schedMs + EXTRA_JOINING_WINDOW_MS,
          entryFee: resolvedFee,
          perKillReward: resolvedPerKill,
          fixedPrizes: resolvedFixed,
          playersPerTeam: teamRules.playersPerTeam,
          maxSlotsPerUser: teamRules.maxSlotsPerUser,
          prizePool: resolvedPool,
          prizeBreakdown: resolvedBreakdown,
          maxSlots: resolvedMaxSlots,
          slotsFilled: 0,
          totalCollected: 0,
          totalPayout: 0,
          status: 'upcoming',
          registrationStatus: 'locked',
          sequenceOrder: maxSeq + 1,
          cycleNumber: 1,
          recoveryResolved: false,
          hasRoomCredentials: false,
          winnersSummary: '',
          isSpecialEvent: Boolean(input.isSpecialEvent),
          customImageUrl:
            typeof input.customImageUrl === 'string' && input.customImageUrl.trim()
              ? input.customImageUrl.trim()
              : undefined,
          createdAtMs: now,
          updatedAtMs: now,
        });
      }

      state.matches = reconcileSequentialLocks(state.matches, { now });
      state.updatedAtMs = now;
      writeTournamentState(state);
      return { id: savedId, matches: sortChronologicalIds(state.matches) };
    });

    broadcastTournamentUpdate('match_saved', result.id);
    res.json(result);
  });

  app.post('/api/tournaments/:id/admin-action', async (req, res) => {
    const admin = requireAdminAuth(req, res);
    if (!admin) return;
    const matchId = req.params.id;
    const action = typeof req.body?.action === 'string' ? req.body.action : '';

    const result = await withUsersLock(async () =>
      withFinanceLock(async () =>
        withTournamentLock(() => {
          const now = Date.now();
          const state = readTournamentState();
          const uState = readUsersState();
          const fin = readFinanceState();

          const mIdx = state.matches.findIndex((m) => m.id === matchId);
          if (mIdx === -1) {
            return {
              status: 404,
              body: { error: 'Tournament match not found.' },
              notifs: [] as Array<{
                userId: string;
                title: string;
                message: string;
                category: 'match' | 'wallet' | 'room' | 'system';
              }>,
              auditDetails: '',
            };
          }

          const cur = state.matches[mIdx];
          let preferMatchId: string | undefined;
          let allowAutoUnlock = true;
          const notifs: Array<{
            userId: string;
            title: string;
            message: string;
            category: 'match' | 'wallet' | 'room' | 'system';
          }> = [];
          let auditDetails = `${action} on ${cur.title}`;

          switch (action) {
            case 'open_registration': {
              if (cur.status === 'completed' || cur.status === 'cancelled') {
                return {
                  status: 400,
                  body: { error: 'Cannot open registration on a completed or cancelled match.' },
                  notifs: [],
                  auditDetails: '',
                };
              }
              if (cur.status === 'live') {
                return {
                  status: 400,
                  body: { error: 'Match is already live/ongoing.' },
                  notifs: [],
                  auditDetails: '',
                };
              }
              if (cur.slotsFilled >= cur.maxSlots) {
                return {
                  status: 400,
                  body: { error: 'Match slots are full. Increase player capacity before opening.' },
                  notifs: [],
                  auditDetails: '',
                };
              }
              cur.registrationStatus = 'open';
              cur.unlockedAtMs = now;
              cur.updatedAtMs = now;
              preferMatchId = cur.id;
              break;
            }

            case 'pause_registration': {
              if (cur.status === 'completed' || cur.status === 'cancelled') {
                return {
                  status: 400,
                  body: { error: 'Match has already ended.' },
                  notifs: [],
                  auditDetails: '',
                };
              }
              cur.registrationStatus = 'paused';
              cur.updatedAtMs = now;
              allowAutoUnlock = false;
              break;
            }

            case 'close_registration': {
              if (cur.status === 'completed' || cur.status === 'cancelled') {
                return {
                  status: 400,
                  body: { error: 'Match has already ended.' },
                  notifs: [],
                  auditDetails: '',
                };
              }
              cur.registrationStatus = 'closed';
              cur.updatedAtMs = now;
              allowAutoUnlock = false;
              break;
            }

            case 'start_match': {
              if (cur.status === 'completed' || cur.status === 'cancelled') {
                return {
                  status: 400,
                  body: { error: 'Cannot start a completed or cancelled match.' },
                  notifs: [],
                  auditDetails: '',
                };
              }
              cur.status = 'live';
              cur.startedAtMs = cur.startedAtMs || now;
              cur.registrationStatus = cur.slotsFilled >= cur.maxSlots ? 'full' : 'closed';
              cur.updatedAtMs = now;
              allowAutoUnlock = false;
              notifs.push({
                userId: 'ALL',
                title: `LIVE NOW: ${cur.title}`,
                message: `${cur.matchType} match is now LIVE! Joined players can view Room ID & Password inside My Matches.`,
                category: 'match',
              });
              break;
            }

            case 'mark_full': {
              if (cur.status === 'completed' || cur.status === 'cancelled') {
                return {
                  status: 400,
                  body: { error: 'Match has already ended.' },
                  notifs: [],
                  auditDetails: '',
                };
              }
              cur.registrationStatus = 'full';
              if (cur.slotsFilled < cur.maxSlots) {
                cur.maxSlots = Math.max(cur.slotsFilled, 1);
              }
              cur.updatedAtMs = now;
              // Hold queue until admin starts & marks COMPLETED
              allowAutoUnlock = false;
              notifs.push({
                userId: 'ADMIN_DEPOSITS',
                title: `Match FULL: ${cur.title}`,
                message: `${cur.title} (${cur.matchType}) is marked FULL (${cur.slotsFilled}/${cur.maxSlots}). Next match stays locked until this match is Completed.`,
                category: 'match',
              });
              break;
            }

            case 'mark_completed': {
              cur.status = 'completed';
              cur.registrationStatus = 'completed';
              cur.completedAtMs = now;
              if (typeof req.body?.winnersSummary === 'string' && req.body.winnersSummary.trim()) {
                cur.winnersSummary = req.body.winnersSummary.trim();
              }
              if (typeof req.body?.totalPayout === 'number' && req.body.totalPayout >= 0) {
                cur.totalPayout = req.body.totalPayout;
              }
              cur.updatedAtMs = now;

              // Ensure infinite Solo -> Duo -> Squad queue: append next cycle if queue runs out
              let nextCandidateId = findNextEligibleMatchId(state.matches, cur.id);
              if (!nextCandidateId) {
                const nextCycleMatches = buildNextSequenceCycleRecords(
                  state.matches,
                  now,
                  BURMUNDA_PRESETS
                ) as ServerStoredMatch[];
                state.matches.push(...nextCycleMatches);
                nextCandidateId = findNextEligibleMatchId(state.matches, cur.id);
                auditDetails += ` + auto-generated next Solo/Duo/Squad cycle`;
              }

              const queueOccupied = state.matches.some(
                (m) =>
                  m.id !== cur.id &&
                  (m.status === 'live' ||
                    m.registrationStatus === 'open' ||
                    (m.status === 'cancelled' && m.recoveryResolved !== true))
              );
              if (!queueOccupied && nextCandidateId) {
                preferMatchId = nextCandidateId;
                const nextMatchObj = state.matches.find((m) => m.id === nextCandidateId);
                if (nextMatchObj) {
                  notifs.push({
                    userId: 'ALL',
                    title: `Registration Open: ${nextMatchObj.matchType} Match!`,
                    message: `${nextMatchObj.title} (Entry ₹${nextMatchObj.entryFee}) is now OPEN for registration!`,
                    category: 'match',
                  });
                }
              }
              break;
            }

            case 'unlock_next': {
              let nextId = findNextEligibleMatchId(state.matches, cur.id);
              if (!nextId) {
                const nextCycleMatches = buildNextSequenceCycleRecords(
                  state.matches,
                  now,
                  BURMUNDA_PRESETS
                ) as ServerStoredMatch[];
                state.matches.push(...nextCycleMatches);
                nextId = findNextEligibleMatchId(state.matches, cur.id);
              }
              if (!nextId) {
                return {
                  status: 400,
                  body: { error: 'No eligible upcoming tournament available to unlock.' },
                  notifs: [],
                  auditDetails: '',
                };
              }
              preferMatchId = nextId;
              break;
            }

            case 'set_capacity': {
              const nextCapacity = Math.round(Number(req.body?.maxSlots));
              if (
                !Number.isFinite(nextCapacity) ||
                nextCapacity < Math.max(2, cur.slotsFilled) ||
                nextCapacity > 200
              ) {
                return {
                  status: 400,
                  body: {
                    error: `Capacity must be between ${Math.max(2, cur.slotsFilled)} (current filled slots) and 200.`,
                  },
                  notifs: [],
                  auditDetails: '',
                };
              }
              cur.maxSlots = nextCapacity;
              cur.updatedAtMs = now;
              if (
                cur.slotsFilled >= cur.maxSlots &&
                cur.status !== 'completed' &&
                cur.status !== 'cancelled'
              ) {
                cur.registrationStatus = 'full';
                allowAutoUnlock = false;
              } else if (cur.registrationStatus === 'full' && cur.slotsFilled < cur.maxSlots) {
                cur.registrationStatus = 'locked';
              }
              break;
            }

            case 'save_room': {
              cur.hasRoomCredentials = true;
              cur.updatedAtMs = now;
              allowAutoUnlock = false;
              break;
            }

            case 'cancel_match': {
              cur.status = 'cancelled';
              cur.registrationStatus = 'cancelled';
              cur.recoveryResolved = false;
              cur.updatedAtMs = now;
              let refundedUsersCount = 0;

              for (const p of state.participants) {
                if (p.matchId === cur.id && p.paymentStatus === 'paid') {
                  p.paymentStatus = 'refunded';
                  refundedUsersCount += 1;
                  const refundAmount = p.totalPaid || p.entryFee;
                  if (refundAmount > 0) {
                    const uIdx = uState.users.findIndex((u) => u.uid === p.uid);
                    if (uIdx !== -1) {
                      uState.users[uIdx].walletBalance =
                        (uState.users[uIdx].walletBalance || 0) + refundAmount;
                      uState.users[uIdx].updatedAtMs = now;
                    }
                    fin.transactions.unshift({
                      id: makeServerId('tx'),
                      userId: p.uid,
                      userName: p.displayName,
                      type: 'refund',
                      amount: refundAmount,
                      status: 'completed',
                      description: `Match Cancelled Refund: ${cur.title}`,
                      referenceId: cur.id,
                      createdAtMs: now,
                    });
                    notifs.push({
                      userId: p.uid,
                      title: 'Match Cancelled — Refunded',
                      message: `${cur.title} was cancelled. ₹${refundAmount} refunded to your wallet.`,
                      category: 'match',
                    });
                  }
                }
              }

              uState.updatedAtMs = now;
              fin.updatedAtMs = now;
              writeUsersState(uState);
              writeFinanceState(fin);

              // Do NOT skip automatically; require admin recovery action
              allowAutoUnlock = false;
              notifs.push({
                userId: 'ADMIN_DEPOSITS',
                title: `Cancelled Match Needs Recovery: ${cur.title}`,
                message: `Refunded ${refundedUsersCount} participant(s). Sequence is held until you choose "Unlock Next Match" or "Re-create Same Mode Slot" in Admin Console.`,
                category: 'match',
              });
              auditDetails += ` (refunded=${refundedUsersCount}, queue held for admin recovery)`;
              break;
            }

            case 'recover_unlock_next': {
              if (cur.status !== 'cancelled') {
                return {
                  status: 400,
                  body: { error: 'Recovery is only applicable to a cancelled match.' },
                  notifs: [],
                  auditDetails: '',
                };
              }
              cur.recoveryResolved = true;
              cur.updatedAtMs = now;
              let nextId = findNextEligibleMatchId(state.matches, cur.id);
              if (!nextId) {
                const nextCycleMatches = buildNextSequenceCycleRecords(
                  state.matches,
                  now,
                  BURMUNDA_PRESETS
                ) as ServerStoredMatch[];
                state.matches.push(...nextCycleMatches);
                nextId = findNextEligibleMatchId(state.matches, cur.id);
              }
              if (nextId) {
                preferMatchId = nextId;
              }
              break;
            }

            case 'recover_recreate_slot': {
              if (cur.status !== 'cancelled') {
                return {
                  status: 400,
                  body: { error: 'Recovery is only applicable to a cancelled match.' },
                  notifs: [],
                  auditDetails: '',
                };
              }
              cur.recoveryResolved = true;
              cur.updatedAtMs = now;
              const replacementId = `${cur.id}_re_${now.toString(36)}`;
              const replacementMatch: ServerStoredMatch = {
                ...cur,
                id: replacementId,
                title: `${cur.title.replace(/\s*\(Re-opened\)$/i, '')} (Re-opened)`,
                slotsFilled: 0,
                totalCollected: 0,
                totalPayout: 0,
                status: 'upcoming',
                registrationStatus: 'open',
                sequenceOrder: cur.sequenceOrder,
                cycleNumber: cur.cycleNumber || 1,
                recoveryResolved: false,
                startedAtMs: undefined,
                completedAtMs: undefined,
                unlockedAtMs: now,
                hasRoomCredentials: false,
                winnersSummary: '',
                createdAtMs: now,
                updatedAtMs: now,
              };
              const cancelledSeq =
                typeof cur.sequenceOrder === 'number' ? cur.sequenceOrder : mIdx + 1;
              cur.sequenceOrder = cancelledSeq - 0.001;
              replacementMatch.sequenceOrder = cancelledSeq;
              state.matches.splice(mIdx + 1, 0, replacementMatch);
              preferMatchId = replacementId;
              auditDetails += ` -> created replacement ${replacementId}`;
              break;
            }

            case 'delete_match': {
              state.matches = state.matches.filter((m) => m.id !== matchId);
              state.participants = state.participants.filter((p) => p.matchId !== matchId);
              break;
            }

            default:
              return {
                status: 400,
                body: { error: 'Unsupported admin tournament action.' },
                notifs: [],
                auditDetails: '',
              };
          }

          state.matches = reconcileSequentialLocks(state.matches, {
            now,
            preferMatchId,
            allowAutoUnlock,
          });
          state.updatedAtMs = now;
          writeTournamentState(state);

          return {
            status: 200,
            body: {
              matches: sortChronologicalIds(state.matches),
              unlockedMatchId:
                state.matches.find((m) => m.registrationStatus === 'open')?.id || null,
            },
            notifs,
            auditDetails,
          };
        })
      )
    );

    if (result.status === 200) {
      for (const n of result.notifs) {
        await pushServerNotification(n);
      }
      if (result.auditDetails) {
        await appendAuditLog({
          actorUid: admin.email,
          actorRole: 'admin',
          action: 'ADMIN_TOURNAMENT_ACTION',
          targetId: matchId,
          details: result.auditDetails,
        });
      }
      broadcastTournamentUpdate(`admin_${action}`, matchId);
    }

    res.status(result.status).json(result.body);
  });

  // Explicit route for Google Search Console HTML file verification
  app.get('/googlec4c3b88a8a379e77.html', (_req, res) => {
    res
      .status(200)
      .set({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' })
      .send('google-site-verification: googlec4c3b88a8a379e77.html');
  });

  // --- Vite / Static SPA Serving with Dynamic Route SEO Injection ---
  const distDir = path.resolve(process.cwd(), 'dist');
  const distIndexPath = path.join(distDir, 'index.html');
  const isDevMode =
    process.env.npm_lifecycle_event === 'dev' || process.env.NODE_ENV === 'development';
  const isProductionMode =
    !isDevMode && (process.env.NODE_ENV === 'production' || fs.existsSync(distIndexPath));

  console.log(
    `[JK ESPORTS] Starting server (mode=${isProductionMode ? 'production' : 'development'}, port=${PORT}, distExists=${fs.existsSync(distIndexPath)})`
  );

  if (!isProductionMode) {
    const viteReadyPromise = (async () => {
      const { createServer: createViteServer } = await import('vite');
      return createViteServer({
        server: {
          middlewareMode: true,
          hmr: false,
          ws: false,
          allowedHosts: true,
        },
        appType: 'custom',
      });
    })();

    // Prevent unhandled rejection crashes if Vite fails during background startup
    viteReadyPromise.catch((err) => {
      console.error('Failed to initialize Vite dev server:', err);
    });

    const devSwCleanupScript = `self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
      await self.registration.unregister();
    } catch {}
  })());
});`;

    app.get(['/dev-sw.js', '/sw.js'], (_req, res) => {
      res
        .status(200)
        .set({ 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' })
        .send(devSwCleanupScript);
    });

    app.get('/manifest.json', (_req, res) => {
      const distManifest = path.join(distDir, 'manifest.json');
      if (fs.existsSync(distManifest)) {
        res
          .status(200)
          .set({ 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'no-cache' })
          .send(fs.readFileSync(distManifest, 'utf8'));
        return;
      }
      res
        .status(200)
        .set({ 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'no-cache' })
        .json({
          id: '/',
          name: 'JK ESPORTS',
          short_name: 'JK ESPORTS',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          orientation: 'portrait',
          theme_color: '#09090B',
          background_color: '#09090B',
          icons: [
            { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          ],
        });
    });

    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const vite = await viteReadyPromise;
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) {
          next();
          return;
        }
        const patchedCode = result.code
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR WebSocket disabled in AI Studio preview */'
          )
          .replace(
            'else throw new SendBeforeConnectError("send was called before connect");',
            'else return;'
          )
          .replace(
            'else throw new SendBeforeConnectError("invoke was called before connect");',
            'else return;'
          );
        res
          .status(200)
          .set({
            'Content-Type': 'application/javascript; charset=utf-8',
            'Cache-Control': 'no-cache',
          })
          .send(patchedCode);
      } catch {
        next();
      }
    });

    app.use(async (req, res, next) => {
      try {
        const vite = await viteReadyPromise;
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });

    app.get('*', async (req, res, next) => {
      if (!isSpaDocumentRequest(req)) {
        next();
        return;
      }
      try {
        const vite = await viteReadyPromise;
        const templatePath = path.resolve(process.cwd(), 'index.html');
        const template = fs.readFileSync(templatePath, 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, template);
        const origin = resolvePublicOrigin(req);
        const routePath = req.path === '/index.html' ? '/' : req.originalUrl;
        const { html, statusCode } = injectSeoIntoHtml(transformed, routePath, origin);
        res
          .status(statusCode)
          .set({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' })
          .end(html);
      } catch (e) {
        try {
          const vite = await viteReadyPromise;
          vite.ssrFixStacktrace(e as Error);
        } catch {
          // Ignore stacktrace helper errors if Vite itself failed
        }
        next(e);
      }
    });
  } else {
    // Redirect /index.html and /index.htm cleanly to / so browser URL never stays on /index.html
    app.get(['/index.html', '/index.htm'], (req, res) => {
      const qIdx = req.originalUrl.indexOf('?');
      const qs = qIdx !== -1 ? req.originalUrl.slice(qIdx) : '';
      res.redirect(301, `/${qs}`);
    });

    app.use(
      express.static(distDir, {
        index: false,
        setHeaders(res, filePath) {
          const base = path.basename(filePath).toLowerCase();
          if (base === 'sw.js' || base === 'register_sw.js' || base === 'registersw.js') {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
          } else if (base === 'manifest.json' || base.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          } else if (
            base === 'favicon.ico' ||
            base === 'favicon.png' ||
            base === 'apple-touch-icon.png' ||
            base === 'og-banner.jpg'
          ) {
            res.setHeader('Cache-Control', 'public, max-age=86400');
          } else if (/\.(?:webp|jpg|jpeg|png|svg|woff2|js|css)$/i.test(filePath)) {
            res.setHeader('Cache-Control', 'public, max-age=2592000, immutable');
          }
        },
      })
    );

    if (!fs.existsSync(distIndexPath)) {
      throw new Error(
        `Production build missing at ${distIndexPath}. Run "npm run build" before starting in production mode.`
      );
    }
    const indexHtmlTemplate = fs.readFileSync(distIndexPath, 'utf8');

    app.get('*', (req, res, next) => {
      if (
        req.path.startsWith('/api/') ||
        req.path.startsWith('/__/') ||
        req.path.startsWith('/assets/') ||
        req.path === '/offline.html' ||
        req.path === '/manifest.json' ||
        req.path === '/sw.js' ||
        req.path === '/registerSW.js'
      ) {
        next();
        return;
      }
      const origin = resolvePublicOrigin(req);
      const { html, statusCode } = injectSeoIntoHtml(indexHtmlTemplate, req.path, origin);
      res
        .status(statusCode)
        .set({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' })
        .send(html);
    });
  }

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `JK ESPORTS server listening on http://0.0.0.0:${PORT} (mode=${isProductionMode ? 'production' : 'development'})`
    );
  });

  httpServer.on('error', (err) => {
    console.error(`[JK ESPORTS] HTTP server failed to bind on 0.0.0.0:${PORT}:`, err);
    process.exit(1);
  });

  const shutdown = (signal: string) => {
    console.log(`[JK ESPORTS] Received ${signal}, closing HTTP server...`);
    httpServer.closeAllConnections?.();
    httpServer.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 2000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

process.on('uncaughtException', (err) => {
  console.error('[JK ESPORTS] Uncaught exception during startup/runtime:', err);
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  console.error('[JK ESPORTS] Unhandled promise rejection:', reason);
});

startServer().catch((err) => {
  console.error('[JK ESPORTS] Failed to start server:', err);
  process.exit(1);
});

