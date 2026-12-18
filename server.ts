import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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
import {
  classifyYoupiPaymentSettlement,
  createYoupiGatewayOrder,
  fetchYoupiGatewayStatus,
  getMerchantUpiServerConfig,
  getYoupiServerConfig,
  maskMerchantId,
  normalizeUtrNumber,
  parseYoupiWebhookBody,
  probeYoupiGatewayHealth,
  runYoupiVerificationTests,
  validateYoupiDepositAmount,
  verifyYoupiWebhookSignatures,
  YOUPI_MAX_DEPOSIT_INR,
  YOUPI_MIN_DEPOSIT_INR,
  type YoupiSettlementState,
  type YoupiVerificationReport,
} from './src/lib/youpiPgEngine.ts';
import {
  createUpiGatewayOrder,
  getUpiGatewayConfig,
  getUpiGatewayOrder,
  parseUpiGatewayWebhook,
  verifyUpiGatewayWebhook,
} from './src/lib/upiGatewayEngine.ts';
import type { MatchType, RewardType, TimetableSlot } from './src/types/index.ts';

const SERVER_ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));
const HOST = '0.0.0.0';
const PORT = Number(process.env.PORT) || 3000;

interface FirebaseClientConfig {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseClientConfig(): FirebaseClientConfig {
  const candidates = [
    path.resolve(SERVER_ROOT_DIR, 'firebase-applet-config.json'),
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        return JSON.parse(fs.readFileSync(candidate, 'utf8')) as FirebaseClientConfig;
      }
    } catch (err) {
      console.warn(`[JK ESPORTS] Failed reading ${candidate}:`, err);
    }
  }
  console.warn('[JK ESPORTS] firebase-applet-config.json not found; Firebase ID token verification disabled until configured.');
  return {};
}

const firebaseConfig = loadFirebaseClientConfig();

function isDirectoryWritable(dirPath: string): boolean {
  try {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
    fs.accessSync(dirPath, fs.constants.W_OK);
    const probeFile = path.join(dirPath, `.write-probe-${process.pid}-${Date.now()}`);
    fs.writeFileSync(probeFile, 'ok');
    fs.unlinkSync(probeFile);
    return true;
  } catch {
    return false;
  }
}

function resolvePersistentDataDir(): { dir: string; isRenderDisk: boolean } {
  const legacyDir = path.resolve(process.cwd(), '.data');
  const explicitDir = (process.env.DATA_DIR || process.env.RENDER_DISK_PATH || '').trim();
  const isRenderEnv = Boolean(process.env.RENDER || process.env.RENDER_SERVICE_ID);
  const tmpFallbackDir = path.join(os.tmpdir(), 'jkesports-data');

  let chosenDir = '';
  let isRenderDisk = false;

  if (explicitDir) {
    const resolvedExplicit = path.resolve(explicitDir);
    if (isDirectoryWritable(resolvedExplicit)) {
      chosenDir = resolvedExplicit;
      isRenderDisk = resolvedExplicit !== legacyDir;
    } else {
      console.warn(
        `[JK ESPORTS] Configured DATA_DIR (${resolvedExplicit}) is not writable; falling back.`
      );
    }
  }

  if (!chosenDir && isRenderEnv) {
    const renderDir = path.join('/var/data', 'jkesports');
    if (fs.existsSync('/var/data') && isDirectoryWritable(renderDir)) {
      chosenDir = renderDir;
      isRenderDisk = true;
    }
  }

  if (!chosenDir && isDirectoryWritable(legacyDir)) {
    chosenDir = legacyDir;
  }

  if (!chosenDir) {
    if (!isDirectoryWritable(tmpFallbackDir)) {
      console.error(
        `[JK ESPORTS] Fallback temp directory (${tmpFallbackDir}) is also not writable.`
      );
    } else {
      console.warn(
        `[JK ESPORTS] Primary data directory (${legacyDir}) is not writable; using ephemeral fallback ${tmpFallbackDir}.`
      );
    }
    chosenDir = tmpFallbackDir;
  }

  // Non-destructive initial seed copy when migrating to a mounted Render Persistent Disk or fallback dir
  if (chosenDir !== legacyDir && fs.existsSync(legacyDir)) {
    try {
      const entries = fs.readdirSync(legacyDir);
      for (const name of entries) {
        if (!name.endsWith('.json')) continue;
        const srcPath = path.join(legacyDir, name);
        const destPath = path.join(chosenDir, name);
        if (!fs.existsSync(destPath) && fs.statSync(srcPath).isFile()) {
          fs.copyFileSync(srcPath, destPath);
        }
      }
    } catch (err) {
      console.warn('[JK ESPORTS] Initial persistent disk seed copy warning:', err);
    }
  }

  return { dir: chosenDir, isRenderDisk };
}

const FIXED_ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'mohsinmeer5030@gmail.com')
  .trim()
  .toLowerCase();
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const { dir: AUTH_DATA_DIR, isRenderDisk: IS_RENDER_PERSISTENT_DISK } = resolvePersistentDataDir();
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

interface ServerDepositRecord {
  id: string;
  userId: string;
  userName: string;
  amount: number;
  utrNumber: string;
  referenceNote: string;
  merchantUpiId?: string;
  method?: string;
  orderId?: string;
  gatewayPaymentId?: string;
  gatewayAmountInr?: number;
  bankUtrNumber?: string;
  checkoutUrl?: string;
  settlementState?: YoupiSettlementState;
  gatewayEvent?: string;
  idempotencyKey?: string;
  ledgerTransactionId?: string;
  creditedAtMs?: number;
  webhookDeliveryId?: string;
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason?: string;
  reviewedBy?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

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
  minDepositInr: number;
  youpiLiveEnabled: boolean;
  youpiTestReport: YoupiVerificationReport | null;
  processedWebhookDeliveryIds: string[];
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
  const parsedMin = Number(parsed.minDepositInr);
  const normalizedMin =
    Number.isFinite(parsedMin) && parsedMin >= YOUPI_MIN_DEPOSIT_INR && parsedMin !== 50
      ? Math.min(YOUPI_MAX_DEPOSIT_INR, Math.round(parsedMin))
      : YOUPI_MIN_DEPOSIT_INR;
  return {
    version: 4,
    deposits: Array.isArray(parsed.deposits) ? parsed.deposits : [],
    withdrawals: Array.isArray(parsed.withdrawals) ? parsed.withdrawals : [],
    transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
    referrals: Array.isArray(parsed.referrals) ? parsed.referrals : [],
    minDepositInr: normalizedMin,
    youpiLiveEnabled: Boolean(parsed.youpiLiveEnabled),
    youpiTestReport:
      parsed.youpiTestReport && typeof parsed.youpiTestReport === 'object'
        ? parsed.youpiTestReport
        : null,
    processedWebhookDeliveryIds: Array.isArray(parsed.processedWebhookDeliveryIds)
      ? parsed.processedWebhookDeliveryIds.slice(0, 2000)
      : [],
    updatedAtMs: parsed.updatedAtMs || now,
  };
}

function writeFinanceState(state: ServerFinanceState): void {
  writeJsonAtomic(FINANCE_FILE, state);
}

function isYoupiLiveActive(fin: ServerFinanceState): boolean {
  const cfg = getYoupiServerConfig();
  if (!cfg.isConfigured) return false;
  if (cfg.envLiveFlag === false) return false;
  if (!fin.youpiTestReport || !fin.youpiTestReport.allPassed) return false;
  return Boolean(fin.youpiLiveEnabled || cfg.envLiveFlag === true);
}

async function bootstrapYoupiProductionMode(): Promise<void> {
  const cfg = getYoupiServerConfig();
  const merchantCfg = getMerchantUpiServerConfig();
  if (!cfg.isConfigured) {
    console.log(
      `[JK ESPORTS] YouPI-PG standby: gateway env incomplete (${cfg.configErrors.join('; ') || 'unconfigured'})`
    );
    return;
  }

  const summary = await withFinanceLock(() => {
    const fin = readFinanceState();
    const needsVerification =
      !fin.youpiTestReport ||
      !fin.youpiTestReport.allPassed ||
      fin.youpiTestReport.totalCount < 15;
    const report = needsVerification ? runYoupiVerificationTests() : fin.youpiTestReport!;
    let changed = needsVerification;
    if (needsVerification) {
      fin.youpiTestReport = report;
    }

    if (!report.allPassed || cfg.envLiveFlag === false) {
      if (fin.youpiLiveEnabled) {
        fin.youpiLiveEnabled = false;
        changed = true;
      }
    } else if (cfg.envLiveFlag === true && !fin.youpiLiveEnabled) {
      fin.youpiLiveEnabled = true;
      changed = true;
    }

    if (changed) {
      fin.updatedAtMs = Date.now();
      writeFinanceState(fin);
    }

    return {
      passedCount: report.passedCount,
      totalCount: report.totalCount,
      allPassed: report.allPassed,
      liveActive: isYoupiLiveActive(fin),
    };
  });

  console.log(
    `[JK ESPORTS] YouPI-PG boot check: merchant=${maskMerchantId(cfg.merchantId)}, vpa=${merchantCfg.upiId || 'UNSET'}, tests=${summary.passedCount}/${summary.totalCount}, envLiveFlag=${String(cfg.envLiveFlag)}, liveActive=${summary.liveActive}`
  );

  void probeYoupiGatewayHealth(cfg).then((probe) => {
    console.log(
      `[JK ESPORTS] YouPI-PG API health (${cfg.baseUrl}/health): reachable=${probe.reachable}, status=${probe.statusCode ?? 'err'}, latency=${probe.latencyMs ?? 0}ms${probe.error ? `, note=${probe.error}` : ''}`
    );
  });
}

function recordWebhookDeliveryId(fin: ServerFinanceState, deliveryId: string): void {
  if (!deliveryId) return;
  if (!fin.processedWebhookDeliveryIds.includes(deliveryId)) {
    fin.processedWebhookDeliveryIds.unshift(deliveryId);
    if (fin.processedWebhookDeliveryIds.length > 2000) {
      fin.processedWebhookDeliveryIds = fin.processedWebhookDeliveryIds.slice(0, 2000);
    }
  }
}

function creditDepositAtomically(input: {
  fin: ServerFinanceState;
  uState: ServerUsersState;
  tState: ServerTournamentState;
  deposit: ServerDepositRecord;
  reviewerLabel: string;
  descriptionSuffix?: string;
}):
  | {
      ok: true;
      user: ServerStoredUser;
      deposit: ServerDepositRecord;
      creditedNotifs: Array<Omit<ServerNotificationRecord, 'id' | 'isRead' | 'createdAtMs'>>;
    }
  | {
      ok: false;
      status: number;
      error: string;
      duplicateUtr?: boolean;
    } {
  const { fin, uState, tState, deposit, reviewerLabel } = input;
  if (deposit.status !== 'pending' || deposit.creditedAtMs || deposit.ledgerTransactionId) {
    return {
      ok: false,
      status: 409,
      error: 'Deposit has already been processed.',
    };
  }

  const existingLedgerCredit = fin.transactions.find(
    (tx) =>
      tx.type === 'deposit' &&
      tx.status === 'completed' &&
      tx.referenceId === deposit.id
  );
  if (existingLedgerCredit) {
    return {
      ok: false,
      status: 409,
      error: 'Idempotent ledger guard: deposit is already credited in wallet transactions.',
    };
  }

  const normUtr = deposit.utrNumber ? normalizeUtrNumber(deposit.utrNumber) : '';
  if (normUtr) {
    const dupApprovedUtr = fin.deposits.find(
      (d) =>
        d.id !== deposit.id &&
        d.status === 'approved' &&
        d.utrNumber &&
        normalizeUtrNumber(d.utrNumber) === normUtr
    );
    if (dupApprovedUtr) {
      return {
        ok: false,
        status: 409,
        duplicateUtr: true,
        error: `Duplicate UTR ${normUtr} is already approved on another deposit.`,
      };
    }
  }

  if (deposit.gatewayPaymentId) {
    const dupGateway = fin.deposits.find(
      (d) =>
        d.id !== deposit.id &&
        d.status === 'approved' &&
        d.gatewayPaymentId &&
        d.gatewayPaymentId === deposit.gatewayPaymentId
    );
    if (dupGateway) {
      return {
        ok: false,
        status: 409,
        duplicateUtr: true,
        error: `Gateway payment ${deposit.gatewayPaymentId} is already credited.`,
      };
    }
  }

  const uIdx = uState.users.findIndex((u) => u.uid === deposit.userId);
  if (uIdx === -1) {
    return { ok: false, status: 404, error: 'Player account not found.' };
  }

  const now = Date.now();
  const creditAmt = Math.max(1, Math.round(deposit.amount));
  const merchantCfg = getMerchantUpiServerConfig();
  const ledgerTxId = makeServerId('tx');

  uState.users[uIdx].walletBalance = Math.max(
    0,
    Math.round((uState.users[uIdx].walletBalance || 0) + creditAmt)
  );
  uState.users[uIdx].totalDeposits = Math.max(
    0,
    Math.round((uState.users[uIdx].totalDeposits || 0) + creditAmt)
  );
  uState.users[uIdx].updatedAtMs = now;
  uState.updatedAtMs = now;

  deposit.status = 'approved';
  deposit.settlementState = 'RECONCILED';
  deposit.merchantUpiId = deposit.merchantUpiId || merchantCfg.upiId;
  deposit.ledgerTransactionId = ledgerTxId;
  deposit.creditedAtMs = now;
  deposit.reviewedBy = reviewerLabel;
  deposit.updatedAtMs = now;

  const refLabel = deposit.utrNumber || deposit.orderId || deposit.id;
  fin.transactions.unshift({
    id: ledgerTxId,
    userId: deposit.userId,
    userName: deposit.userName,
    type: 'deposit',
    amount: creditAmt,
    status: 'completed',
    description:
      input.descriptionSuffix ||
      `Verified Wallet Deposit (Ref: ${refLabel})`,
    referenceId: deposit.id,
    createdAtMs: now,
  });

  const { creditedNotifs } = evaluateReferralRewardsInFinance(
    deposit.userId,
    fin,
    uState,
    tState
  );

  fin.updatedAtMs = now;
  writeFinanceState(fin);
  writeUsersState(uState);

  return {
    ok: true,
    user: uState.users[uIdx],
    deposit,
    creditedNotifs,
  };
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

let serverStarted = false;

async function startServer() {
  if (serverStarted) {
    return;
  }
  serverStarted = true;
  await bootstrapYoupiProductionMode();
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
  // Health Check endpoint for Render & Cloud Run readiness probes
  app.get('/api/health', (_req, res) => {
    res.status(200).json({
      ok: true,
      service: 'jkesports',
      port: PORT,
      persistentDisk: IS_RENDER_PERSISTENT_DISK,
      uptimeSec: Math.round(process.uptime()),
    });
  });

  // Authoritative YouPI-PG Webhook Handler (MUST use raw bytes before express.json)
  app.post(
    '/api/webhooks/youpi',
    express.raw({ type: 'application/json', limit: '256kb' }),
    async (req, res) => {
      const cfg = getYoupiServerConfig();
      const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const signatureV1 = String(req.headers['x-gateway-signature'] || '');
      const signatureV2 = String(req.headers['x-gateway-signature-v2'] || '');
      const timestampHeader = String(req.headers['x-gateway-timestamp'] || '');
      const eventHeader = String(req.headers['x-gateway-event'] || '');
      const deliveryIdHeader = String(req.headers['x-gateway-delivery-id'] || '');
      const merchantIdHeader = String(req.headers['x-merchant-id'] || '');

      const sigCheck = verifyYoupiWebhookSignatures({
        rawBody,
        secret: cfg.webhookSecret,
        signatureV1,
        signatureV2,
        timestampHeader,
      });

      if (!sigCheck.valid) {
        await appendAuditLog({
          actorUid: 'youpi_webhook',
          actorRole: 'system',
          action: 'YOUPI_WEBHOOK_SIG_REJECTED',
          details: sigCheck.reason || 'Invalid webhook signature',
        });
        res.status(401).json({ error: sigCheck.reason || 'Invalid webhook signature.' });
        return;
      }

      let jsonBody: unknown = null;
      try {
        jsonBody = JSON.parse(rawBody.toString('utf8'));
      } catch {
        res.status(400).json({ error: 'Invalid JSON webhook body.' });
        return;
      }

      const parsed = parseYoupiWebhookBody(jsonBody, {
        eventHeader,
        deliveryIdHeader,
        merchantIdHeader,
      });
      if (!parsed || (!parsed.orderId && !parsed.gatewayPaymentId)) {
        res.status(400).json({ error: 'Webhook missing orderId or paymentId.' });
        return;
      }

      if (cfg.merchantId && parsed.merchantId && parsed.merchantId !== cfg.merchantId) {
        await appendAuditLog({
          actorUid: 'youpi_webhook',
          actorRole: 'system',
          action: 'YOUPI_WEBHOOK_MERCHANT_MISMATCH',
          targetId: parsed.orderId || parsed.gatewayPaymentId,
          details: `Rejected webhook for unexpected merchantId (${maskMerchantId(parsed.merchantId)})`,
        });
        res.status(401).json({ error: 'Webhook Merchant ID verification failed.' });
        return;
      }

      const outcome = await withUsersLock(async () =>
        withFinanceLock(async () =>
          withTournamentLock(() => {
            const fin = readFinanceState();
            const uState = readUsersState();
            const tState = readTournamentState();
            const now = Date.now();

            if (parsed.deliveryId && fin.processedWebhookDeliveryIds.includes(parsed.deliveryId)) {
              return { status: 200, body: { ok: true, deduplicated: true } };
            }

            if (!parsed.orderId && !parsed.gatewayPaymentId) {
              return { status: 400, body: { error: 'Webhook must include orderId or gatewayPaymentId.' } };
            }

            const dep = fin.deposits.find((d) => {
              const orderProvided = Boolean(parsed.orderId);
              const paymentProvided = Boolean(parsed.gatewayPaymentId);
              const orderMatches = !orderProvided || d.orderId === parsed.orderId;
              const paymentMatches = !paymentProvided || d.gatewayPaymentId === parsed.gatewayPaymentId;
              return orderMatches && paymentMatches && (orderProvided || paymentProvided);
            });
            if (!dep) {
              return { status: 404, body: { error: 'Matching deposit order not found.' } };
            }

            recordWebhookDeliveryId(fin, parsed.deliveryId);

            if (dep.status !== 'pending' || dep.creditedAtMs) {
              fin.updatedAtMs = now;
              writeFinanceState(fin);
              return { status: 200, body: { ok: true, alreadyFinalized: true, status: dep.status } };
            }

            const merchantCfg = getMerchantUpiServerConfig();
            const decision = classifyYoupiPaymentSettlement({
              parsed,
              expectedAmountInr: dep.amount,
              expectedCurrency: 'INR',
              expectedPayeeVpa: dep.merchantUpiId || merchantCfg.upiId,
              expectedMerchantId: cfg.merchantId,
              expectedOrderId: dep.orderId,
            });

            if (decision.action === 'ignore_mismatch') {
              dep.settlementState = 'NOT_RECONCILED';
              dep.gatewayEvent = parsed.event;
              dep.webhookDeliveryId = parsed.deliveryId || dep.webhookDeliveryId;
              dep.updatedAtMs = now;
              fin.updatedAtMs = now;
              writeFinanceState(fin);
              return {
                status: 400,
                mismatchAlert: {
                  uid: dep.userId,
                  userName: dep.userName,
                  reason: decision.reason,
                },
                body: { error: decision.reason },
              };
            }

            if (parsed.gatewayPaymentId && !dep.gatewayPaymentId) {
              dep.gatewayPaymentId = parsed.gatewayPaymentId;
            }
            if (parsed.utrNumber) {
              const collision = fin.deposits.find(
                (other) =>
                  other.id !== dep.id &&
                  other.status === 'approved' &&
                  other.utrNumber &&
                  normalizeUtrNumber(other.utrNumber) === parsed.utrNumber
              );
              if (collision) {
                dep.settlementState = 'MANUAL_REVIEW';
                dep.gatewayEvent = parsed.event;
                dep.updatedAtMs = now;
                fin.updatedAtMs = now;
                writeFinanceState(fin);
                return {
                  status: 409,
                  dupUtrAlert: {
                    uid: dep.userId,
                    userName: dep.userName,
                    utr: parsed.utrNumber,
                  },
                  body: { error: 'Duplicate UTR conflict; kept pending for admin audit.' },
                };
              }
              dep.utrNumber = parsed.utrNumber;
            }

            dep.gatewayEvent = parsed.event;
            dep.webhookDeliveryId = parsed.deliveryId || dep.webhookDeliveryId;

            if (decision.action === 'mark_rejected') {
              dep.status = 'rejected';
              dep.settlementState = 'FAILED';
              dep.rejectionReason = decision.reason;
              dep.reviewedBy = 'youpi_pg_gateway';
              dep.updatedAtMs = now;
              fin.transactions.unshift({
                id: makeServerId('tx'),
                userId: dep.userId,
                userName: dep.userName,
                type: 'deposit',
                amount: dep.amount,
                status: 'rejected',
                description: `Deposit Failed (${parsed.event})`,
                referenceId: dep.id,
                createdAtMs: now,
              });
              fin.updatedAtMs = now;
              writeFinanceState(fin);
              return {
                status: 200,
                userNotif: {
                  userId: dep.userId,
                  title: 'Deposit Failed',
                  message: `Your ₹${dep.amount} deposit (${dep.orderId || dep.id}) could not be completed: ${decision.reason}`,
                  category: 'wallet' as const,
                },
                body: { ok: true, status: 'rejected', settlementState: dep.settlementState },
              };
            }

            if (decision.action === 'keep_pending') {
              dep.settlementState = decision.settlementState;
              dep.updatedAtMs = now;
              fin.updatedAtMs = now;
              writeFinanceState(fin);
              return {
                status: 200,
                adminNotif: {
                  userId: 'ADMIN_DEPOSITS',
                  title: 'Manual UPI Observed (Pending Bank Verification)',
                  message: `${dep.userName} · ₹${dep.amount} (${parsed.event}${dep.utrNumber ? ` · UTR: ${dep.utrNumber}` : ''}). Verify bank statement before approving.`,
                  category: 'wallet' as const,
                },
                userNotif: {
                  userId: dep.userId,
                  title: 'Deposit Pending Bank Verification',
                  message: `Your ₹${dep.amount} payment was observed (${parsed.event}) and will be credited once bank settlement is verified.`,
                  category: 'wallet' as const,
                },
                body: { ok: true, status: 'pending', settlementState: dep.settlementState },
              };
            }

            // decision.action === 'credit_eligible'
            if (!isYoupiLiveActive(fin)) {
              dep.settlementState = 'MANUAL_REVIEW';
              dep.updatedAtMs = now;
              fin.updatedAtMs = now;
              writeFinanceState(fin);
              return {
                status: 200,
                adminNotif: {
                  userId: 'ADMIN_DEPOSITS',
                  title: 'Reconciled Webhook Held (Live Gate Inactive)',
                  message: `₹${dep.amount} from ${dep.userName} kept pending because Live Payments gate is currently off.`,
                  category: 'wallet' as const,
                },
                body: { ok: true, status: 'pending', reason: 'Live payment auto-credit gate is locked.' },
              };
            }

            const credited = creditDepositAtomically({
              fin,
              uState,
              tState,
              deposit: dep,
              reviewerLabel: 'youpi_pg_reconciled',
              descriptionSuffix: `YouPI-PG Reconciled Deposit (${dep.utrNumber || dep.orderId || dep.id})`,
            });

            if (!credited.ok) {
              return {
                status: credited.status,
                dupUtrAlert: credited.duplicateUtr
                  ? { uid: dep.userId, userName: dep.userName, utr: dep.utrNumber }
                  : undefined,
                body: { error: credited.error },
              };
            }

            return {
              status: 200,
              creditedAmount: dep.amount,
              userId: dep.userId,
              extraNotifs: credited.creditedNotifs,
              userNotif: {
                userId: dep.userId,
                title: `Deposit Credited (+₹${dep.amount})`,
                message: `₹${dep.amount} verified and credited to your JK ESPORTS wallet.`,
                category: 'wallet' as const,
              },
              body: { ok: true, status: 'approved', settlementState: 'RECONCILED' },
            };
          })
        )
      );

      if ('mismatchAlert' in outcome && outcome.mismatchAlert) {
        await appendSecurityAlert({
          uid: outcome.mismatchAlert.uid,
          userName: outcome.mismatchAlert.userName,
          type: 'duplicate_utr',
          severity: 'high',
          message: `YouPI webhook amount/currency mismatch blocked: ${outcome.mismatchAlert.reason}`,
        });
      }
      if ('dupUtrAlert' in outcome && outcome.dupUtrAlert) {
        await appendSecurityAlert({
          uid: outcome.dupUtrAlert.uid,
          userName: outcome.dupUtrAlert.userName,
          type: 'duplicate_utr',
          severity: 'high',
          message: `Duplicate UTR ${outcome.dupUtrAlert.utr} blocked during YouPI webhook reconciliation.`,
        });
      }
      if ('adminNotif' in outcome && outcome.adminNotif) {
        await pushServerNotification(outcome.adminNotif);
      }
      if ('userNotif' in outcome && outcome.userNotif) {
        await pushServerNotification(outcome.userNotif);
      }
      if ('extraNotifs' in outcome && Array.isArray(outcome.extraNotifs)) {
        for (const n of outcome.extraNotifs) await pushServerNotification(n);
      }

      res.status(outcome.status).json(outcome.body);
    }
  );

  // UPI Gateway webhook: verify timestamped HMAC against the exact raw bytes.
  app.post(
    '/api/webhooks/upi-gateway',
    express.raw({ type: 'application/json', limit: '256kb' }),
    async (req, res) => {
      const cfg = getUpiGatewayConfig();
      const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const signature = String(req.headers['x-signature'] || '');
      const timestamp = String(req.headers['x-signature-timestamp'] || req.headers['x-webhook-timestamp'] || '');
      const checked = verifyUpiGatewayWebhook({
        rawBody,
        signatureHeader: signature,
        timestampHeader: timestamp,
        secret: cfg.webhookSecret,
      });
      if (!checked.valid) {
        await appendAuditLog({
          actorUid: 'upi_gateway_webhook',
          actorRole: 'system',
          action: 'UPI_GATEWAY_WEBHOOK_REJECTED',
          details: checked.reason || 'Invalid signature',
        });
        res.status(401).json({ error: checked.reason || 'Invalid signature.' });
        return;
      }

      let body: unknown;
      try { body = JSON.parse(rawBody.toString('utf8')); }
      catch { res.status(400).json({ error: 'Invalid webhook JSON.' }); return; }

      const event = parseUpiGatewayWebhook(body);
      if (!event) { res.status(400).json({ error: 'Invalid UPI Gateway event payload.' }); return; }
      if (event.data.environment !== 'live' || event.data.currency !== 'INR') {
        res.status(400).json({ error: 'Only Live INR payment events are accepted.' });
        return;
      }
      if (event.event !== 'order.paid' || event.data.status !== 'paid') {
        // Non-paid events are acknowledged but never credited.
        res.status(200).json({ ok: true, ignored: true, event: event.event });
        return;
      }

      const outcome = await withUsersLock(async () =>
        withFinanceLock(async () =>
          withTournamentLock(() => {
            const fin = readFinanceState();
            const uState = readUsersState();
            const tState = readTournamentState();
            if (fin.processedWebhookDeliveryIds.includes(event.eventId)) {
              return { status: 200, body: { ok: true, deduplicated: true } };
            }
            const dep = fin.deposits.find((d) => d.orderId === event.data.order_id);
            if (!dep) return { status: 404, body: { error: 'Deposit order not found.' } };
            if (dep.status !== 'pending' || dep.creditedAtMs || dep.ledgerTransactionId) {
              recordWebhookDeliveryId(fin, event.eventId);
              fin.updatedAtMs = Date.now();
              writeFinanceState(fin);
              return { status: 200, body: { ok: true, alreadyFinalized: true, status: dep.status } };
            }
            const actualAmount = Number(event.data.amount);
            dep.gatewayAmountInr = Number.isFinite(actualAmount) ? actualAmount : undefined;
            const holdForReview = (reason: string) => {
              dep.settlementState = 'MANUAL_REVIEW';
              dep.rejectionReason = reason;
              dep.gatewayEvent = event.event;
              dep.webhookDeliveryId = event.eventId;
              dep.updatedAtMs = Date.now();
              recordWebhookDeliveryId(fin, event.eventId);
              fin.updatedAtMs = Date.now();
              writeFinanceState(fin);
              return {
                status: 202,
                body: {
                  ok: true,
                  status: 'pending',
                  settlementState: 'MANUAL_REVIEW',
                  reason,
                },
              };
            };
            if (!Number.isFinite(actualAmount) || Math.abs(actualAmount - dep.amount) > 0.001) {
              return holdForReview(`AMOUNT_MISMATCH: expected ₹${dep.amount.toFixed(2)}, received ₹${Number.isFinite(actualAmount) ? actualAmount.toFixed(2) : 'invalid'}.`);
            }
            if (event.data.client_order_id && event.data.client_order_id !== dep.idempotencyKey && event.data.client_order_id !== dep.orderId) {
              return holdForReview('ORDER_REFERENCE_MISMATCH: gateway client order reference does not match this deposit.');
            }
            const incomingUtr = typeof event.data.utr === 'string' ? normalizeUtrNumber(event.data.utr) : '';
            const submittedUtr = dep.utrNumber ? normalizeUtrNumber(dep.utrNumber) : '';
            dep.bankUtrNumber = incomingUtr || undefined;
            if (!incomingUtr) {
              return holdForReview('UTR_MISSING: gateway did not provide a bank UTR; manual verification is required.');
            }
            if (submittedUtr && submittedUtr !== incomingUtr) {
              return holdForReview('UTR_MISMATCH: submitted UTR does not match the bank-confirmed UTR.');
            }
            const duplicateUtr = fin.deposits.find((other) =>
              other.id !== dep.id &&
              other.status !== 'rejected' &&
              other.utrNumber &&
              normalizeUtrNumber(other.utrNumber) === incomingUtr
            );
            if (duplicateUtr) {
              return holdForReview('UTR_DUPLICATE: this bank UTR is already associated with another deposit.');
            }
            // Gateway marks an order paid only after its configured verifier succeeds.
            // Keep the wallet credit behind the environment live switch.
            if (!cfg.liveEnabled) {
              return { status: 423, body: { error: 'Live gateway crediting is disabled.' } };
            }
            dep.utrNumber = incomingUtr;
            dep.rejectionReason = undefined;
            dep.gatewayPaymentId = dep.orderId;
            dep.method = 'UPI_GATEWAY';
            recordWebhookDeliveryId(fin, event.eventId);
            const credited = creditDepositAtomically({
              fin, uState, tState, deposit: dep,
              reviewerLabel: 'upi_gateway_verified',
              descriptionSuffix: `UPI Gateway verified deposit (${dep.orderId})`,
            });
            if (!credited.ok) return { status: credited.status, body: { error: credited.error } };
            return {
              status: 200,
              userId: dep.userId,
              amount: dep.amount,
              extraNotifs: credited.creditedNotifs,
              body: { ok: true, status: 'approved', settlementState: 'RECONCILED' },
            };
          })
        )
      );
      if (outcome.userId) {
        await pushServerNotification({
          userId: outcome.userId,
          title: `Deposit Credited (+₹${outcome.amount})`,
          message: `₹${outcome.amount} payment verified and credited to your JK ESPORTS wallet.`,
          category: 'wallet',
        });
      }
      if (Array.isArray(outcome.extraNotifs)) {
        for (const notification of outcome.extraNotifs) await pushServerNotification(notification);
      }
      res.status(outcome.status).json(outcome.body);
    }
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
        'Content-Type, Authorization, X-Requested-With, Idempotency-Key'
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

  // --- Public Platform Settings, YouPI-PG Deposits & Admin Deposit Verification API ---

  app.get('/api/settings/public', async (_req, res) => {
    const cfg = getUpiGatewayConfig();
    const merchantCfg = getMerchantUpiServerConfig();
    const fin = await withFinanceLock(() => readFinanceState());
    const gatewayLiveEnabled = cfg.isConfigured && cfg.liveEnabled;
    res.json({
      minDepositInr: Math.max(YOUPI_MIN_DEPOSIT_INR, Math.min(YOUPI_MAX_DEPOSIT_INR, fin.minDepositInr)),
      maxDepositInr: YOUPI_MAX_DEPOSIT_INR,
      merchantUpiId: merchantCfg.upiId,
      merchantUpiName: merchantCfg.merchantName,
      whatsappSupportPhone: merchantCfg.whatsappPhone,
      autoVerificationFeedConnected: gatewayLiveEnabled,
      paymentGatewaysEnabled: gatewayLiveEnabled,
      youpiConfigured: cfg.isConfigured,
      youpiLiveEnabled: gatewayLiveEnabled,
      verificationTestsPassed: false,
      gatewayProvider: 'self_hosted_upi_gateway',
      gatewayConfigErrors: cfg.configErrors,
    });
  });

  app.post('/api/admin/settings', async (req, res) => {
    const admin = requireAdminAuth(req, res);
    if (!admin) return;
    const updated = await withFinanceLock(() => {
      const fin = readFinanceState();
      if (Number.isFinite(Number(req.body?.minDepositInr))) {
        fin.minDepositInr = Math.max(
          YOUPI_MIN_DEPOSIT_INR,
          Math.min(YOUPI_MAX_DEPOSIT_INR, Math.round(Number(req.body.minDepositInr)))
        );
      }
      fin.updatedAtMs = Date.now();
      writeFinanceState(fin);
      return {
        minDepositInr: fin.minDepositInr,
        maxDepositInr: YOUPI_MAX_DEPOSIT_INR,
        youpiLiveEnabled: isYoupiLiveActive(fin),
      };
    });
    await appendAuditLog({
      actorUid: admin.email,
      actorRole: 'admin',
      action: 'SETTINGS_UPDATED',
      details: `minDeposit=₹${updated.minDepositInr}, youpiLiveEnabled=${updated.youpiLiveEnabled}`,
    });
    res.json(updated);
  });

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
      return fin.deposits
        .filter((d) => d.userId === verified.uid)
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
    });
    res.json({ deposits });
  });

  app.post('/api/payments/youpi/create-order', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verified = await verifyFirebaseIdToken(idToken);
    if (!verified) {
      res.status(401).json({ error: 'Valid Google sign-in required.' });
      return;
    }

    const rawIdem =
      typeof req.headers['idempotency-key'] === 'string'
        ? req.headers['idempotency-key']
        : typeof req.body?.idempotencyKey === 'string'
        ? req.body.idempotencyKey
        : '';
    const idempotencyKey = rawIdem.trim().slice(0, 80);
    if (!idempotencyKey || idempotencyKey.length < 8) {
      res.status(400).json({ error: 'Unique Idempotency-Key header is required.' });
      return;
    }

    const amountInr = Math.round(Number(req.body?.amount));
    const cfg = getYoupiServerConfig();

    const preCheck = await withUsersLock(async () =>
      withFinanceLock(() => {
        const uState = readUsersState();
        const fin = readFinanceState();
        const user = uState.users.find((u) => u.uid === verified.uid);
        if (!user) return { status: 404, body: { error: 'Account not found.' } };
        if (user.isBanned) {
          return { status: 403, body: { error: 'Suspended accounts cannot initiate deposits.' } };
        }
        if (!isYoupiLiveActive(fin)) {
          return {
            status: 403,
            body: {
              error:
                'Live YouPI-PG payments are currently locked until all security and payment verification tests pass.',
            },
          };
        }
        const amtCheck = validateYoupiDepositAmount(
          Number(req.body?.amount),
          fin.minDepositInr,
          YOUPI_MAX_DEPOSIT_INR
        );
        if (!amtCheck.valid) {
          return {
            status: 400,
            body: {
              error: amtCheck.error || `Deposit amount must be between ₹${YOUPI_MIN_DEPOSIT_INR} and ₹${YOUPI_MAX_DEPOSIT_INR.toLocaleString('en-IN')}.`,
            },
          };
        }

        const existingByKey = fin.deposits.find(
          (d) => d.userId === verified.uid && d.idempotencyKey === idempotencyKey
        );
        if (existingByKey) {
          return {
            status: 200,
            deduplicated: true,
            body: {
              deposit: existingByKey,
              orderId: existingByKey.orderId,
              checkoutUrl: existingByKey.checkoutUrl || '',
              deduplicated: true,
            },
          };
        }

        const now = Date.now();
        const orderId = `JKPG_${now.toString(36).toUpperCase()}_${crypto
          .randomBytes(3)
          .toString('hex')
          .toUpperCase()}`;
        const depId = makeServerId('dep');
        return {
          status: 100,
          user,
          orderId,
          depId,
          now,
        };
      })
    );

    if (preCheck.status !== 100 || !('user' in preCheck) || !preCheck.user) {
      res.status(preCheck.status).json(preCheck.body);
      return;
    }

    const origin = resolvePublicOrigin(req);
    let gatewayRes: { gatewayPaymentId: string; checkoutUrl: string; rawStatus: string };
    try {
      gatewayRes = await createYoupiGatewayOrder({
        config: cfg,
        orderId: preCheck.orderId,
        amountInr,
        idempotencyKey,
        returnUrl: `${origin}/wallet?orderId=${encodeURIComponent(preCheck.orderId)}`,
        customerPhone: preCheck.user.mobileNumber || '',
        customerUid: preCheck.user.uid,
        customerName: preCheck.user.displayName,
      });
    } catch (err) {
      await appendAuditLog({
        actorUid: verified.uid,
        actorRole: 'user',
        action: 'YOUPI_ORDER_CREATE_FAILED',
        targetId: preCheck.orderId,
        details: err instanceof Error ? err.message : 'Gateway request failed',
        amountInr,
      });
      res.status(502).json({
        error:
          err instanceof Error
            ? `Payment gateway unavailable: ${err.message}`
            : 'Failed to create YouPI-PG payment order.',
      });
      return;
    }

    const merchantCfg = getMerchantUpiServerConfig();
    const saved = await withFinanceLock(() => {
      const fin = readFinanceState();
      const dup = fin.deposits.find(
        (d) => d.userId === verified.uid && d.idempotencyKey === idempotencyKey
      );
      if (dup) return dup;
      const record: ServerDepositRecord = {
        id: preCheck.depId,
        userId: verified.uid,
        userName: preCheck.user!.displayName,
        amount: amountInr,
        utrNumber: '',
        referenceNote: `JKES-${preCheck.orderId}`,
        merchantUpiId: merchantCfg.upiId,
        method: 'YOUPI_MANUAL_UPI',
        orderId: preCheck.orderId,
        gatewayPaymentId: gatewayRes.gatewayPaymentId,
        checkoutUrl: gatewayRes.checkoutUrl,
        settlementState: 'NOT_RECONCILED',
        gatewayEvent: gatewayRes.rawStatus || 'PENDING',
        idempotencyKey,
        status: 'pending',
        createdAtMs: preCheck.now!,
        updatedAtMs: preCheck.now!,
      };
      fin.deposits.unshift(record);
      fin.updatedAtMs = preCheck.now!;
      writeFinanceState(fin);
      return record;
    });

    await appendAuditLog({
      actorUid: verified.uid,
      actorRole: 'user',
      action: 'YOUPI_ORDER_CREATED',
      targetId: saved.orderId || saved.id,
      details: `Created YouPI-PG order (${saved.gatewayPaymentId || 'checkout'})`,
      amountInr,
    });

    res.status(201).json({
      deposit: saved,
      orderId: saved.orderId,
      checkoutUrl: saved.checkoutUrl || '',
    });
  });

  // Create a wallet deposit order through the self-hosted Laravel UPI Gateway.
  app.post('/api/payments/upi-gateway/create-order', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verified = await verifyFirebaseIdToken(idToken);
    if (!verified) { res.status(401).json({ error: 'Valid sign-in required.' }); return; }

    const cfg = getUpiGatewayConfig();
    if (!cfg.isConfigured || !cfg.liveEnabled) {
      res.status(423).json({ error: 'UPI Gateway is not configured for Live payments.' });
      return;
    }
    const amountInr = Number(req.body?.amount);
    if (!Number.isSafeInteger(amountInr) || amountInr < YOUPI_MIN_DEPOSIT_INR || amountInr > YOUPI_MAX_DEPOSIT_INR) {
      res.status(400).json({ error: `Deposit amount must be a whole INR amount between ₹${YOUPI_MIN_DEPOSIT_INR} and ₹${YOUPI_MAX_DEPOSIT_INR}.` });
      return;
    }
    const rawIdem = String(req.headers['idempotency-key'] || req.body?.idempotencyKey || '').trim();
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(rawIdem)) {
      res.status(400).json({ error: 'A valid Idempotency-Key is required.' });
      return;
    }

    const pre = await withUsersLock(async () => withFinanceLock(() => {
      const users = readUsersState();
      const fin = readFinanceState();
      const user = users.users.find((u) => u.uid === verified.uid);
      if (!user) return { status: 404 as const, error: 'Account not found.' };
      if (user.isBanned) return { status: 403 as const, error: 'Suspended accounts cannot deposit.' };
      const existing = fin.deposits.find((d) => d.userId === verified.uid && d.idempotencyKey === rawIdem);
      if (existing) return { status: 200 as const, existing };
      return {
        status: 100 as const,
        user,
        orderId: `JKUPI_${Date.now().toString(36).toUpperCase()}_${crypto.randomBytes(5).toString('hex').toUpperCase()}`,
        depositId: makeServerId('dep'),
        now: Date.now(),
      };
    }));
    if (pre.status !== 100) {
      if (pre.status === 200 && pre.existing) {
        res.json({ orderId: pre.existing.orderId, checkoutUrl: pre.existing.checkoutUrl, deposit: pre.existing, deduplicated: true });
      } else res.status(pre.status).json({ error: pre.error });
      return;
    }

    const origin = resolvePublicOrigin(req);
    let order;
    try {
      order = await createUpiGatewayOrder({
        config: cfg,
        amountInr,
        clientOrderId: rawIdem,
        customerName: pre.user.displayName,
        customerEmail: pre.user.email,
        customerMobile: pre.user.mobileNumber,
        note: 'JK ESPORTS wallet deposit',
        redirectUrl: `${origin}/wallet?orderId=${encodeURIComponent(pre.orderId)}`,
      });
    } catch (error) {
      await appendAuditLog({
        actorUid: verified.uid, actorRole: 'user', action: 'UPI_GATEWAY_ORDER_CREATE_FAILED',
        targetId: pre.orderId, details: error instanceof Error ? error.message : 'Gateway request failed',
        amountInr,
      });
      res.status(502).json({ error: error instanceof Error ? error.message : 'UPI Gateway unavailable.' });
      return;
    }
    if (order.amount !== amountInr || order.currency !== 'INR' || order.status !== 'pending') {
      res.status(502).json({ error: 'UPI Gateway returned an unexpected order amount, currency, or status.' });
      return;
    }

    const merchantCfg = getMerchantUpiServerConfig();
    const saved = await withFinanceLock(() => {
      const fin = readFinanceState();
      const duplicate = fin.deposits.find((d) => d.userId === verified.uid && d.idempotencyKey === rawIdem);
      if (duplicate) return duplicate;
      const record: ServerDepositRecord = {
        id: pre.depositId, userId: verified.uid, userName: pre.user.displayName,
        amount: amountInr, utrNumber: '', referenceNote: `JKES-${order.orderId}`,
        merchantUpiId: merchantCfg.upiId, method: 'UPI_GATEWAY',
        orderId: order.orderId, gatewayPaymentId: order.orderId, checkoutUrl: order.paymentUrl,
        settlementState: 'NOT_RECONCILED', gatewayEvent: 'PENDING',
        idempotencyKey: rawIdem, status: 'pending',
        createdAtMs: pre.now, updatedAtMs: pre.now,
      };
      fin.deposits.unshift(record);
      fin.updatedAtMs = pre.now;
      writeFinanceState(fin);
      return record;
    });
    await appendAuditLog({
      actorUid: verified.uid, actorRole: 'user', action: 'UPI_GATEWAY_ORDER_CREATED',
      targetId: order.orderId, details: 'Created Laravel UPI Gateway checkout order', amountInr,
    });
    res.status(201).json({ orderId: order.orderId, checkoutUrl: order.paymentUrl, deposit: saved });
  });

  app.get('/api/payments/upi-gateway/status/:orderId', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verified = await verifyFirebaseIdToken(idToken);
    if (!verified) { res.status(401).json({ error: 'Sign in required.' }); return; }
    const orderId = String(req.params.orderId || '').trim();
    const initial = await withFinanceLock(() => readFinanceState().deposits.find(
      (d) => d.orderId === orderId && d.userId === verified.uid
    ) || null);
    if (!initial) { res.status(404).json({ error: 'Deposit order not found.' }); return; }
    if (initial.status !== 'pending') { res.json({ deposit: initial }); return; }

    const cfg = getUpiGatewayConfig();
    if (!cfg.isConfigured) { res.json({ deposit: initial }); return; }
    try {
      const remote = await getUpiGatewayOrder(cfg, orderId);
      if (remote.amount !== initial.amount || remote.currency !== 'INR' || remote.orderId !== initial.orderId) {
        res.status(409).json({ error: 'Gateway order details do not match this deposit.', deposit: initial });
        return;
      }
      // Status polling is informational only; wallet credit is exclusively webhook-driven.
      res.json({ deposit: initial, gatewayStatus: remote.status });
    } catch {
      res.json({ deposit: initial, gatewayStatus: 'unavailable' });
    }
  });

  const handleSubmitUpiUtr = async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verified = await verifyFirebaseIdToken(idToken);
    if (!verified) {
      res.status(401).json({ error: 'Valid Google sign-in required.' });
      return;
    }

    const orderId = typeof req.body?.orderId === 'string' ? req.body.orderId.trim().slice(0, 80) : '';
    const rawUtr = typeof req.body?.utrNumber === 'string' ? req.body.utrNumber : '';
    const utrNumber = normalizeUtrNumber(rawUtr);
    const amount = Math.round(Number(req.body?.amount));
    const idempotencyKey =
      typeof req.body?.idempotencyKey === 'string'
        ? req.body.idempotencyKey.trim().slice(0, 80)
        : '';

    const utrDigitCount = (utrNumber.match(/\d/g) || []).length;
    if (utrNumber.length < 10 || utrNumber.length > 32 || utrDigitCount < 6) {
      res.status(400).json({
        error: 'Enter a valid 10-32 character UPI UTR / Transaction Reference (with at least 6 digits).',
      });
      return;
    }

    const merchantCfg = getMerchantUpiServerConfig();
    const outcome = await withUsersLock(async () =>
      withFinanceLock(() => {
        const uState = readUsersState();
        const fin = readFinanceState();
        const now = Date.now();
        const user = uState.users.find((u) => u.uid === verified.uid);
        if (!user) return { status: 404, body: { error: 'Account not found.' } };
        if (user.isBanned) {
          return { status: 403, body: { error: 'Suspended accounts cannot submit deposits.' } };
        }

        const dupUtr = fin.deposits.find(
          (d) =>
            d.utrNumber &&
            normalizeUtrNumber(d.utrNumber) === utrNumber &&
            (!orderId || d.orderId !== orderId) &&
            d.status !== 'rejected'
        );
        if (dupUtr) {
          return {
            status: 409,
            dupAlert: {
              uid: verified.uid,
              userName: user.displayName,
              utrNumber,
            },
            body: {
              error:
                'This UTR reference has already been submitted. Duplicate UTR submissions are blocked.',
            },
          };
        }

        if (orderId) {
          const existingOrder = fin.deposits.find(
            (d) => d.orderId === orderId && d.userId === verified.uid
          );
          if (!existingOrder) {
            return { status: 404, body: { error: 'Payment order not found.' } };
          }
          if (existingOrder.status !== 'pending') {
            return { status: 409, body: { error: 'Order is already finalized.' } };
          }
          existingOrder.utrNumber = utrNumber;
          existingOrder.merchantUpiId = existingOrder.merchantUpiId || merchantCfg.upiId;
          existingOrder.settlementState = 'NOT_RECONCILED';
          existingOrder.updatedAtMs = now;
          fin.updatedAtMs = now;
          writeFinanceState(fin);
          return {
            status: 200,
            userName: user.displayName,
            deposit: existingOrder,
            body: { deposit: existingOrder },
          };
        }

        const amtCheck = validateYoupiDepositAmount(
          Number(req.body?.amount),
          fin.minDepositInr,
          YOUPI_MAX_DEPOSIT_INR
        );
        if (!amtCheck.valid) {
          return {
            status: 400,
            body: {
              error: amtCheck.error || `Amount must be between ₹${YOUPI_MIN_DEPOSIT_INR} and ₹${YOUPI_MAX_DEPOSIT_INR.toLocaleString('en-IN')}.`,
            },
          };
        }

        if (idempotencyKey) {
          const existingIdem = fin.deposits.find(
            (d) => d.userId === verified.uid && d.idempotencyKey === idempotencyKey
          );
          if (existingIdem) {
            return {
              status: 200,
              userName: user.displayName,
              deposit: existingIdem,
              body: { deposit: existingIdem, deduplicated: true },
            };
          }
        }

        // CRITICAL SECURITY RULE:
        // Submitting a UTR creates a strictly PENDING deposit awaiting independent bank/provider settlement or Admin verification.
        const newOrderId = `JKUPI_${now.toString(36).toUpperCase()}_${crypto
          .randomBytes(2)
          .toString('hex')
          .toUpperCase()}`;
        const record: ServerDepositRecord = {
          id: makeServerId('dep'),
          userId: verified.uid,
          userName: user.displayName,
          amount,
          utrNumber,
          referenceNote: `JKES-UPI-${utrNumber.slice(-8)}`,
          merchantUpiId: merchantCfg.upiId,
          method: 'MANUAL_UPI',
          orderId: newOrderId,
          settlementState: 'NOT_RECONCILED',
          gatewayEvent: 'MANUAL_REVIEW',
          idempotencyKey: idempotencyKey || undefined,
          status: 'pending',
          createdAtMs: now,
          updatedAtMs: now,
        };
        fin.deposits.unshift(record);
        fin.updatedAtMs = now;
        writeFinanceState(fin);
        return {
          status: 201,
          userName: user.displayName,
          deposit: record,
          body: { deposit: record },
        };
      })
    );

    if ('dupAlert' in outcome && outcome.dupAlert) {
      await appendSecurityAlert({
        uid: outcome.dupAlert.uid,
        userName: outcome.dupAlert.userName,
        type: 'duplicate_utr',
        severity: 'high',
        message: `Blocked duplicate UTR submission (${outcome.dupAlert.utrNumber}).`,
      });
    } else if ((outcome.status === 200 || outcome.status === 201) && 'deposit' in outcome && outcome.deposit) {
      await pushServerNotification({
        userId: 'ADMIN_DEPOSITS',
        title: 'Pending UPI Deposit Verification',
        message: `${outcome.userName} submitted UTR ${outcome.deposit.utrNumber} for ₹${outcome.deposit.amount} to ${outcome.deposit.merchantUpiId || merchantCfg.upiId}. Verify bank credit before approving.`,
        category: 'wallet',
      });
      await appendAuditLog({
        actorUid: verified.uid,
        actorRole: 'user',
        action: 'MANUAL_UPI_UTR_SUBMITTED',
        targetId: outcome.deposit.id,
        details: `Submitted UTR ${outcome.deposit.utrNumber} to ${outcome.deposit.merchantUpiId || merchantCfg.upiId} (kept pending bank verification)`,
        amountInr: outcome.deposit.amount,
      });
    }

    res.status(outcome.status).json(outcome.body);
  };

  app.post('/api/payments/youpi/submit-utr', handleSubmitUpiUtr);
  app.post('/api/deposits/upi', handleSubmitUpiUtr);

  app.get('/api/payments/youpi/status/:orderId', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verified = await verifyFirebaseIdToken(idToken);
    if (!verified) {
      res.status(401).json({ error: 'Sign in required.' });
      return;
    }

    const orderId = req.params.orderId.trim();
    const initialDep = await withFinanceLock(() => {
      const fin = readFinanceState();
      return fin.deposits.find(
        (d) => (d.orderId === orderId || d.id === orderId) && d.userId === verified.uid
      ) || null;
    });

    if (!initialDep) {
      res.status(404).json({ error: 'Deposit order not found.' });
      return;
    }

    if (initialDep.status !== 'pending' || !initialDep.gatewayPaymentId) {
      res.json({ deposit: initialDep });
      return;
    }

    const cfg = getYoupiServerConfig();
    if (!cfg.isConfigured) {
      res.json({ deposit: initialDep });
      return;
    }

    let remoteParsed = null;
    try {
      remoteParsed = await fetchYoupiGatewayStatus({
        config: cfg,
        gatewayPaymentId: initialDep.gatewayPaymentId,
      });
    } catch {
      res.json({ deposit: initialDep });
      return;
    }

    if (!remoteParsed) {
      res.json({ deposit: initialDep });
      return;
    }

    const synced = await withUsersLock(async () =>
      withFinanceLock(async () =>
        withTournamentLock(() => {
          const fin = readFinanceState();
          const uState = readUsersState();
          const tState = readTournamentState();
          const dep = fin.deposits.find((d) => d.id === initialDep.id);
          if (!dep) return { deposit: initialDep, extraNotifs: [] as Array<Omit<ServerNotificationRecord, 'id' | 'isRead' | 'createdAtMs'>> };
          if (dep.status !== 'pending' || dep.creditedAtMs) {
            return { deposit: dep, extraNotifs: [] };
          }
          const merchantCfg = getMerchantUpiServerConfig();
          const decision = classifyYoupiPaymentSettlement({
            parsed: remoteParsed,
            expectedAmountInr: dep.amount,
            expectedCurrency: 'INR',
            expectedPayeeVpa: dep.merchantUpiId || merchantCfg.upiId,
            expectedMerchantId: cfg.merchantId,
            expectedOrderId: dep.orderId,
          });
          dep.gatewayEvent = remoteParsed.event;
          dep.settlementState = decision.settlementState;
          if (remoteParsed.utrNumber && !dep.utrNumber) {
            const dup = fin.deposits.some(
              (other) =>
                other.id !== dep.id &&
                other.status === 'approved' &&
                other.utrNumber &&
                normalizeUtrNumber(other.utrNumber) === remoteParsed.utrNumber
            );
            if (!dup) dep.utrNumber = remoteParsed.utrNumber;
          }
          if (decision.action === 'mark_rejected') {
            dep.status = 'rejected';
            dep.rejectionReason = decision.reason;
            dep.reviewedBy = 'youpi_pg_gateway';
            dep.updatedAtMs = Date.now();
            writeFinanceState(fin);
            return { deposit: dep, extraNotifs: [] };
          }
          if (decision.action === 'credit_eligible' && isYoupiLiveActive(fin)) {
            const credited = creditDepositAtomically({
              fin,
              uState,
              tState,
              deposit: dep,
              reviewerLabel: 'youpi_pg_status_sync',
              descriptionSuffix: `YouPI-PG Reconciled Deposit (${dep.utrNumber || dep.orderId || dep.id})`,
            });
            if (credited.ok) {
              return { deposit: credited.deposit, extraNotifs: credited.creditedNotifs };
            }
          }
          dep.updatedAtMs = Date.now();
          fin.updatedAtMs = Date.now();
          writeFinanceState(fin);
          return { deposit: dep, extraNotifs: [] };
        })
      )
    );

    for (const n of synced.extraNotifs) {
      await pushServerNotification(n);
    }
    res.json({ deposit: synced.deposit });
  });

  app.get('/api/admin/deposits', async (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    const deposits = await withFinanceLock(() => {
      const fin = readFinanceState();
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
        : 'Bank statement verification failed';

    const outcome = await withUsersLock(async () =>
      withFinanceLock(async () =>
        withTournamentLock(() => {
          const fin = readFinanceState();
          const uState = readUsersState();
          const tState = readTournamentState();
          const now = Date.now();
          const dep = fin.deposits.find((d) => d.id === depId);
          if (!dep) return { status: 404, body: { error: 'Deposit request not found.' } };
          if (dep.status !== 'pending' || dep.creditedAtMs) {
            return { status: 409, body: { error: 'Deposit has already been processed.' } };
          }

          if (decision === 'approve') {
            const credited = creditDepositAtomically({
              fin,
              uState,
              tState,
              deposit: dep,
              reviewerLabel: admin.email,
              descriptionSuffix: `Admin Verified Deposit (${dep.utrNumber || dep.orderId || dep.id})`,
            });
            if (!credited.ok) {
              return {
                status: credited.status,
                dupAlert: credited.duplicateUtr
                  ? { uid: dep.userId, userName: dep.userName, utr: dep.utrNumber }
                  : undefined,
                body: { error: credited.error },
              };
            }
            return {
              status: 200,
              amountInr: dep.amount,
              extraNotifs: credited.creditedNotifs,
              notif: {
                userId: dep.userId,
                title: `Deposit Approved (+₹${dep.amount})`,
                message: `₹${dep.amount} verified by Admin and added to your wallet${dep.utrNumber ? ` (UTR: ${dep.utrNumber})` : ''}.`,
                category: 'wallet' as const,
              },
              body: { deposit: credited.deposit, user: credited.user },
            };
          }

          dep.status = 'rejected';
          dep.settlementState = 'FAILED';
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
            amountInr: dep.amount,
            notif: {
              userId: dep.userId,
              title: 'Deposit Rejected',
              message: `Your ₹${dep.amount} deposit was rejected. Reason: ${reason}`,
              category: 'wallet' as const,
            },
            body: { deposit: dep },
          };
        })
      )
    );

    if ('dupAlert' in outcome && outcome.dupAlert) {
      await appendSecurityAlert({
        uid: outcome.dupAlert.uid,
        userName: outcome.dupAlert.userName,
        type: 'duplicate_utr',
        severity: 'high',
        message: `Admin approval blocked duplicate UTR ${outcome.dupAlert.utr}.`,
      });
    }
    if (outcome.status === 200 && 'notif' in outcome && outcome.notif) {
      await pushServerNotification(outcome.notif);
      if ('extraNotifs' in outcome && Array.isArray(outcome.extraNotifs)) {
        for (const n of outcome.extraNotifs) await pushServerNotification(n);
      }
      await appendAuditLog({
        actorUid: admin.email,
        actorRole: 'admin',
        action: decision === 'approve' ? 'DEPOSIT_APPROVED' : 'DEPOSIT_REJECTED',
        targetId: depId,
        details:
          decision === 'approve'
            ? 'Verified bank payment and credited wallet'
            : `Rejected deposit: ${reason}`,
        amountInr: 'amountInr' in outcome ? outcome.amountInr : undefined,
      });
    }

    res.status(outcome.status).json(outcome.body);
  });

  app.get('/api/admin/youpi/status', async (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    const cfg = getYoupiServerConfig();
    const merchantCfg = getMerchantUpiServerConfig();
    const [fin, sec, apiHealth] = await Promise.all([
      withFinanceLock(() => readFinanceState()),
      withSecurityLock(() => readSecurityState()),
      probeYoupiGatewayHealth(cfg),
    ]);
    const liveActive = isYoupiLiveActive(fin);
    const approvedDeposits = fin.deposits.filter((d) => d.status === 'approved');
    const pendingDeposits = fin.deposits.filter((d) => d.status === 'pending');
    const rejectedDeposits = fin.deposits.filter((d) => d.status === 'rejected');
    const duplicateBlockedCount = sec.alerts.filter((a) => a.type === 'duplicate_utr').length;
    const rejectedWebhookSigCount = sec.auditLogs.filter(
      (l) => l.action === 'YOUPI_WEBHOOK_SIG_REJECTED' || l.action === 'YOUPI_WEBHOOK_MERCHANT_MISMATCH'
    ).length;

    res.json({
      merchantUpiId: merchantCfg.upiId,
      merchantName: merchantCfg.merchantName,
      autoVerificationFeedConnected: liveActive,
      hasBaseUrl: cfg.hasBaseUrl,
      baseUrlHost: cfg.baseUrlHost,
      hasMerchantId: cfg.hasMerchantId,
      maskedMerchantId: maskMerchantId(cfg.merchantId),
      hasApiKey: cfg.hasApiKey,
      hasWebhookSecret: cfg.hasWebhookSecret,
      amountUnit: cfg.amountUnit,
      minDepositInr: fin.minDepositInr,
      maxDepositInr: YOUPI_MAX_DEPOSIT_INR,
      isConfigured: cfg.isConfigured,
      configErrors: cfg.configErrors,
      youpiLiveEnabled: liveActive,
      envLiveFlag: cfg.envLiveFlag,
      verificationTestsPassed: Boolean(fin.youpiTestReport?.allPassed),
      lastTestReport: fin.youpiTestReport,
      webhookUrlPath: '/api/webhooks/youpi',
      webhookVerificationActive: cfg.hasWebhookSecret,
      apiHealth,
      stats: {
        totalOrders: fin.deposits.length,
        approvedCount: approvedDeposits.length,
        approvedVolumeInr: approvedDeposits.reduce((s, d) => s + (d.amount || 0), 0),
        pendingCount: pendingDeposits.length,
        rejectedCount: rejectedDeposits.length,
        duplicateBlockedCount,
        processedWebhookCount: fin.processedWebhookDeliveryIds.length,
        rejectedWebhookSigCount,
      },
      persistentStorage: {
        dataDir: AUTH_DATA_DIR,
        isRenderDisk: IS_RENDER_PERSISTENT_DISK,
      },
    });
  });

  app.post('/api/admin/youpi/reconcile/:id', async (req, res) => {
    const admin = requireAdminAuth(req, res);
    if (!admin) return;
    const depId = req.params.id;
    const cfg = getYoupiServerConfig();

    const targetDep = await withFinanceLock(() => {
      const fin = readFinanceState();
      return fin.deposits.find((d) => d.id === depId || d.orderId === depId) || null;
    });
    if (!targetDep) {
      res.status(404).json({ error: 'Deposit record not found.' });
      return;
    }
    if (!targetDep.gatewayPaymentId) {
      res.status(400).json({ error: 'Deposit has no YouPI-PG gateway payment ID; verify manually via bank statement.' });
      return;
    }
    if (!cfg.isConfigured) {
      res.status(400).json({ error: cfg.configErrors[0] || 'YouPI-PG credentials not configured.' });
      return;
    }

    const remoteParsed = await fetchYoupiGatewayStatus({
      config: cfg,
      gatewayPaymentId: targetDep.gatewayPaymentId,
    }).catch(() => null);

    if (!remoteParsed) {
      res.status(502).json({ error: 'Could not retrieve status from YouPI-PG API.' });
      return;
    }

    const outcome = await withUsersLock(async () =>
      withFinanceLock(async () =>
        withTournamentLock(() => {
          const fin = readFinanceState();
          const uState = readUsersState();
          const tState = readTournamentState();
          const dep = fin.deposits.find((d) => d.id === targetDep.id);
          if (!dep) return { status: 404, body: { error: 'Deposit not found.' } };
          if (dep.status !== 'pending' || dep.creditedAtMs) {
            return { status: 200, body: { deposit: dep, message: `Deposit already ${dep.status}.` } };
          }
          const merchantCfg = getMerchantUpiServerConfig();
          const decision = classifyYoupiPaymentSettlement({
            parsed: remoteParsed,
            expectedAmountInr: dep.amount,
            expectedCurrency: 'INR',
            expectedPayeeVpa: dep.merchantUpiId || merchantCfg.upiId,
            expectedMerchantId: cfg.merchantId,
            expectedOrderId: dep.orderId,
          });
          dep.gatewayEvent = remoteParsed.event;
          dep.settlementState = decision.settlementState;
          if (decision.action === 'mark_rejected') {
            dep.status = 'rejected';
            dep.rejectionReason = decision.reason;
            dep.reviewedBy = admin.email;
            dep.updatedAtMs = Date.now();
            writeFinanceState(fin);
            return { status: 200, body: { deposit: dep, message: decision.reason } };
          }
          if (decision.action === 'credit_eligible' && isYoupiLiveActive(fin)) {
            const credited = creditDepositAtomically({
              fin,
              uState,
              tState,
              deposit: dep,
              reviewerLabel: admin.email,
              descriptionSuffix: `YouPI-PG Admin Reconciled (${dep.utrNumber || dep.orderId || dep.id})`,
            });
            if (!credited.ok) {
              return { status: credited.status, body: { error: credited.error } };
            }
            return {
              status: 200,
              extraNotifs: credited.creditedNotifs,
              body: { deposit: credited.deposit, message: 'Reconciled with YouPI-PG and credited wallet.' },
            };
          }
          dep.updatedAtMs = Date.now();
          writeFinanceState(fin);
          return { status: 200, body: { deposit: dep, message: decision.reason } };
        })
      )
    );

    if ('extraNotifs' in outcome && Array.isArray(outcome.extraNotifs)) {
      for (const n of outcome.extraNotifs) await pushServerNotification(n);
    }
    await appendAuditLog({
      actorUid: admin.email,
      actorRole: 'admin',
      action: 'YOUPI_ADMIN_RECONCILE',
      targetId: targetDep.id,
      details: String((outcome.body as { message?: string; error?: string }).message || (outcome.body as { error?: string }).error || 'Reconciliation checked'),
    });
    res.status(outcome.status).json(outcome.body);
  });

  app.get('/api/admin/backup/export', async (req, res) => {
    const admin = requireAdminAuth(req, res);
    if (!admin) return;
    const snapshot = await withUsersLock(async () =>
      withFinanceLock(async () =>
        withTournamentLock(async () =>
          withSecurityLock(async () =>
            withNotifLock(() => {
              const files: Record<string, unknown> = {
                usersState: readUsersState(),
                financeState: readFinanceState(),
                tournamentState: readTournamentState(),
                championshipState: readChampionshipState(),
                securityState: readSecurityState(),
                notificationsState: readNotificationsState(),
              };
              const serialized = JSON.stringify(files);
              return {
                version: 1,
                exportedAtIso: new Date().toISOString(),
                dataDir: AUTH_DATA_DIR,
                isRenderDisk: IS_RENDER_PERSISTENT_DISK,
                sha256: crypto.createHash('sha256').update(serialized, 'utf8').digest('hex'),
                files,
              };
            })
          )
        )
      )
    );
    await appendAuditLog({
      actorUid: admin.email,
      actorRole: 'admin',
      action: 'ADMIN_BACKUP_EXPORTED',
      details: `Exported verified JSON snapshot (${snapshot.sha256.slice(0, 12)})`,
    });
    res.json(snapshot);
  });

  app.post('/api/admin/backup/restore', async (req, res) => {
    const admin = requireAdminAuth(req, res);
    if (!admin) return;
    const payload = req.body as {
      sha256?: string;
      files?: Record<string, unknown>;
    } | null;
    if (!payload || !payload.files || typeof payload.files !== 'object') {
      res.status(400).json({ error: 'Invalid backup archive payload.' });
      return;
    }
    if (typeof payload.sha256 === 'string' && payload.sha256.trim()) {
      const computed = crypto
        .createHash('sha256')
        .update(JSON.stringify(payload.files), 'utf8')
        .digest('hex');
      if (computed !== payload.sha256.trim().toLowerCase()) {
        res.status(400).json({ error: 'Backup SHA-256 checksum mismatch.' });
        return;
      }
    }

    const restoredSections: string[] = [];
    await withUsersLock(async () =>
      withFinanceLock(async () =>
        withTournamentLock(async () =>
          withSecurityLock(async () =>
            withNotifLock(() => {
              const files = payload.files!;
              if (files.usersState && typeof files.usersState === 'object') {
                writeUsersState(files.usersState as ServerUsersState);
                restoredSections.push('users');
              }
              if (files.financeState && typeof files.financeState === 'object') {
                writeFinanceState(files.financeState as ServerFinanceState);
                restoredSections.push('finance');
              }
              if (files.tournamentState && typeof files.tournamentState === 'object') {
                writeTournamentState(files.tournamentState as ServerTournamentState);
                restoredSections.push('tournaments');
              }
              if (files.championshipState && typeof files.championshipState === 'object') {
                writeChampionshipState(files.championshipState as ServerChampionshipConfig);
                restoredSections.push('championship');
              }
              if (files.securityState && typeof files.securityState === 'object') {
                writeSecurityState(files.securityState as ServerSecurityState);
                restoredSections.push('security');
              }
              if (files.notificationsState && typeof files.notificationsState === 'object') {
                writeNotificationsState(files.notificationsState as ServerNotificationsState);
                restoredSections.push('notifications');
              }
            })
          )
        )
      )
    );
    await appendAuditLog({
      actorUid: admin.email,
      actorRole: 'admin',
      action: 'ADMIN_BACKUP_RESTORED',
      details: `Restored sections: ${restoredSections.join(', ') || 'none'}`,
    });
    res.json({ ok: true, restoredSections });
  });

  app.post('/api/admin/youpi/run-tests', async (req, res) => {
    const admin = requireAdminAuth(req, res);
    if (!admin) return;
    const report = runYoupiVerificationTests();
    const saved = await withFinanceLock(() => {
      const fin = readFinanceState();
      fin.youpiTestReport = report;
      if (!report.allPassed) {
        fin.youpiLiveEnabled = false;
      }
      fin.updatedAtMs = Date.now();
      writeFinanceState(fin);
      return {
        report,
        youpiLiveEnabled: isYoupiLiveActive(fin),
      };
    });
    await appendAuditLog({
      actorUid: admin.email,
      actorRole: 'admin',
      action: report.allPassed ? 'YOUPI_TESTS_PASSED' : 'YOUPI_TESTS_FAILED',
      targetId: report.runId,
      details: `${report.passedCount}/${report.totalCount} YouPI-PG security & verification tests passed`,
    });
    res.json(saved);
  });

  app.post('/api/admin/youpi/toggle-live', async (req, res) => {
    const admin = requireAdminAuth(req, res);
    if (!admin) return;
    const enable = Boolean(req.body?.enable);
    const cfg = getYoupiServerConfig();

    const outcome = await withFinanceLock(() => {
      const fin = readFinanceState();
      if (enable) {
        if (!fin.youpiTestReport?.allPassed) {
          return {
            status: 400,
            body: {
              error:
                'Cannot enable live payments until all security and payment verification tests pass.',
            },
          };
        }
        if (!cfg.isConfigured) {
          return {
            status: 400,
            body: {
              error:
                cfg.configErrors[0] ||
                'Configure YOUPI_BASE_URL, YOUPI_MERCHANT_ID, and YOUPI_WEBHOOK_SECRET in server environment variables first.',
            },
          };
        }
        if (cfg.envLiveFlag === false) {
          return {
            status: 400,
            body: {
              error:
                'YOUPI_LIVE_ENABLED is locked to false in server environment variables.',
            },
          };
        }
      }
      fin.youpiLiveEnabled = enable;
      fin.updatedAtMs = Date.now();
      writeFinanceState(fin);
      return {
        status: 200,
        body: {
          youpiLiveEnabled: isYoupiLiveActive(fin),
          verificationTestsPassed: Boolean(fin.youpiTestReport?.allPassed),
        },
      };
    });

    if (outcome.status === 200) {
      await appendAuditLog({
        actorUid: admin.email,
        actorRole: 'admin',
        action: enable ? 'YOUPI_LIVE_ENABLED' : 'YOUPI_LIVE_DISABLED',
        details: enable
          ? 'Admin enabled live YouPI-PG deposits after verification suite passed'
          : 'Admin paused live YouPI-PG deposits',
      });
    }

    res.status(outcome.status).json(outcome.body);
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
        const normRef = String(item.utrNumber || item.referenceNote || '').trim();
        if (!normRef) continue;
        if (fin.deposits.some((x) => x.id === item.id || x.utrNumber === normRef)) continue;
        const amt = Math.max(50, Math.round(Number(item.amount) || 50));
        fin.deposits.push({
          id: item.id,
          userId: verified.uid,
          userName: String(item.userName || 'Player').slice(0, 60),
          amount: amt,
          utrNumber: normRef,
          referenceNote: String(item.referenceNote || `JKES-${normRef}`).slice(0, 80),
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
  const cwdDistDir = path.resolve(process.cwd(), 'dist');
  const rootDistDir = path.resolve(SERVER_ROOT_DIR, 'dist');
  const distDir = fs.existsSync(path.join(cwdDistDir, 'index.html'))
    ? cwdDistDir
    : rootDistDir;
  const distIndexPath = path.join(distDir, 'index.html');
  const isDevMode =
    process.env.npm_lifecycle_event === 'dev' || process.env.NODE_ENV === 'development';
  const isProductionMode =
    !isDevMode && (process.env.NODE_ENV === 'production' || fs.existsSync(distIndexPath));

  console.log(
    `[JK ESPORTS] Starting Express server (node=${process.version}, mode=${
      isProductionMode ? 'production' : 'development'
    }, host=${HOST}, port=${PORT}, cwd=${process.cwd()}, dataDir=${AUTH_DATA_DIR}, distExists=${fs.existsSync(
      distIndexPath
    )})`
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
        const cwdTemplate = path.resolve(process.cwd(), 'index.html');
        const templatePath = fs.existsSync(cwdTemplate)
          ? cwdTemplate
          : path.resolve(SERVER_ROOT_DIR, 'index.html');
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

    let cachedIndexHtmlTemplate = fs.existsSync(distIndexPath)
      ? fs.readFileSync(distIndexPath, 'utf8')
      : '';
    let productionBuildPromise: Promise<void> | null = null;

    if (!cachedIndexHtmlTemplate) {
      console.warn(
        `[JK ESPORTS] Production build missing at ${distIndexPath}; scheduling automatic Vite build without blocking HTTP port binding.`
      );
      productionBuildPromise = (async () => {
        try {
          const { build } = await import('vite');
          await build({ root: SERVER_ROOT_DIR });
          if (fs.existsSync(distIndexPath)) {
            cachedIndexHtmlTemplate = fs.readFileSync(distIndexPath, 'utf8');
            console.log(`[JK ESPORTS] Automatic production Vite build completed at ${distIndexPath}`);
          }
        } catch (buildErr) {
          console.error('[JK ESPORTS] Automatic production Vite build failed:', buildErr);
        }
      })();
    }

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

    app.get('*', async (req, res, next) => {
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
      if (!cachedIndexHtmlTemplate && productionBuildPromise) {
        await productionBuildPromise;
      }
      if (!cachedIndexHtmlTemplate && fs.existsSync(distIndexPath)) {
        cachedIndexHtmlTemplate = fs.readFileSync(distIndexPath, 'utf8');
      }
      if (!cachedIndexHtmlTemplate) {
        res
          .status(503)
          .set({ 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '3' })
          .send('JK ESPORTS frontend build is initializing. Please retry shortly.');
        return;
      }
      const origin = resolvePublicOrigin(req);
      const { html, statusCode } = injectSeoIntoHtml(cachedIndexHtmlTemplate, req.path, origin);
      res
        .status(statusCode)
        .set({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' })
        .send(html);
    });
  }

  const httpServer = app.listen(PORT, HOST, () => {
    console.log(
      `[JK ESPORTS] Express server listening on http://${HOST}:${PORT} (mode=${
        isProductionMode ? 'production' : 'development'
      })`
    );
  });

  httpServer.on('error', (err) => {
    console.error(`[JK ESPORTS] HTTP server failed to bind on ${HOST}:${PORT}:`, err);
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

