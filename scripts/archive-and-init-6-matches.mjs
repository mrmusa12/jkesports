import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createBackup, verifyBackup } from './backup-data.mjs';

const SIX_DAILY_SLOTS = [
  {
    id: 'daily_solo_per_kill',
    title: 'Daily Solo Per Kill',
    matchType: 'Solo',
    tournamentGroup: 'bermuda_per_kill',
    rewardType: 'per_kill',
    prizeMode: 'per_kill',
    startMinutesIst: 10 * 60,
    entryFee: 30,
    perKillReward: 20,
    fixedPrizes: {},
    prizePool: 0,
    prizeBreakdown: '₹20 per kill',
    playersPerTeam: 1,
    maxSlotsPerUser: 1,
    maxSlots: 48,
    sequenceOrder: 1,
  },
  {
    id: 'daily_duo_per_kill',
    title: 'Daily Duo Per Kill',
    matchType: 'Duo',
    tournamentGroup: 'bermuda_per_kill',
    rewardType: 'per_kill',
    prizeMode: 'per_kill',
    startMinutesIst: 12 * 60,
    entryFee: 30,
    perKillReward: 20,
    fixedPrizes: {},
    prizePool: 0,
    prizeBreakdown: '₹20 per kill (per player)',
    playersPerTeam: 2,
    maxSlotsPerUser: 2,
    maxSlots: 48,
    sequenceOrder: 2,
  },
  {
    id: 'daily_squad_per_kill',
    title: 'Daily Squad Per Kill',
    matchType: 'Squad',
    tournamentGroup: 'bermuda_per_kill',
    rewardType: 'per_kill',
    prizeMode: 'per_kill',
    startMinutesIst: 14 * 60,
    entryFee: 30,
    perKillReward: 20,
    fixedPrizes: {},
    prizePool: 0,
    prizeBreakdown: '₹20 per kill (per player)',
    playersPerTeam: 4,
    maxSlotsPerUser: 4,
    maxSlots: 48,
    sequenceOrder: 3,
  },
  {
    id: 'daily_solo_top_prize',
    title: 'Daily Solo Top Prize',
    matchType: 'Solo',
    tournamentGroup: 'bermuda_top_prize',
    rewardType: 'top_prize',
    prizeMode: 'top_prize',
    startMinutesIst: 16 * 60,
    entryFee: 30,
    perKillReward: 0,
    fixedPrizes: { 1: 1000 },
    prizePool: 1000,
    prizeBreakdown: '1st: ₹1,000',
    playersPerTeam: 1,
    maxSlotsPerUser: 1,
    maxSlots: 48,
    sequenceOrder: 4,
  },
  {
    id: 'daily_duo_top_prize',
    title: 'Daily Duo Top Prize',
    matchType: 'Duo',
    tournamentGroup: 'bermuda_top_prize',
    rewardType: 'top_prize',
    prizeMode: 'top_prize',
    startMinutesIst: 18 * 60,
    entryFee: 30,
    perKillReward: 0,
    fixedPrizes: { 1: 1000 },
    prizePool: 1000,
    prizeBreakdown: '1st: ₹1,000 (₹500/player)',
    playersPerTeam: 2,
    maxSlotsPerUser: 2,
    maxSlots: 48,
    sequenceOrder: 5,
  },
  {
    id: 'daily_squad_top_prize',
    title: 'Daily Squad Top Prize',
    matchType: 'Squad',
    tournamentGroup: 'bermuda_top_prize',
    rewardType: 'top_prize',
    prizeMode: 'top_prize',
    startMinutesIst: 20 * 60,
    entryFee: 30,
    perKillReward: 0,
    fixedPrizes: { 1: 1000 },
    prizePool: 1000,
    prizeBreakdown: '1st: ₹1,000 (₹250/player)',
    playersPerTeam: 4,
    maxSlotsPerUser: 4,
    maxSlots: 48,
    sequenceOrder: 6,
  },
];

const ACTIVE_IDS = new Set(SIX_DAILY_SLOTS.map((s) => s.id));
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const LEAD_MS = 15 * 60 * 1000;

function resolveDataDir(explicitDir) {
  if (explicitDir) return path.resolve(explicitDir);
  const envDir = (process.env.DATA_DIR || process.env.RENDER_DISK_PATH || '').trim();
  if (envDir) return path.resolve(envDir);
  if ((process.env.RENDER || process.env.RENDER_SERVICE_ID) && fs.existsSync('/var/data/jkesports')) {
    return '/var/data/jkesports';
  }
  const cwdData = path.resolve(process.cwd(), '.data');
  if (fs.existsSync(cwdData)) return cwdData;
  const tmpDir = path.join(os.tmpdir(), 'jkesports-data');
  return fs.existsSync(tmpDir) ? tmpDir : cwdData;
}

function getNextIstSlotMs(nowMs, startMinutesIst) {
  const istNow = new Date(nowMs + IST_OFFSET_MS);
  const y = istNow.getUTCFullYear();
  const m = istNow.getUTCMonth();
  const d = istNow.getUTCDate();
  const h = Math.floor(startMinutesIst / 60);
  const min = startMinutesIst % 60;
  let candidate = Date.UTC(y, m, d, h, min, 0, 0) - IST_OFFSET_MS;
  if (candidate - LEAD_MS <= nowMs) {
    candidate += 24 * 60 * 60 * 1000;
  }
  return candidate;
}

function getIstDateKey(epochMs) {
  return new Date(epochMs + IST_OFFSET_MS).toISOString().slice(0, 10);
}

function parseArgs(argv) {
  const opts = { mode: 'dry-run', dataDir: '' };
  for (const arg of argv) {
    if (arg === '--execute') opts.mode = 'execute';
    else if (arg === '--dry-run') opts.mode = 'dry-run';
    else if (arg.startsWith('--data-dir=')) opts.dataDir = arg.slice('--data-dir='.length);
  }
  return opts;
}

function safeReadJson(filePath) {
  if (!fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function run() {
  const opts = parseArgs(process.argv.slice(2));
  const dataDir = resolveDataDir(opts.dataDir);
  const tourPath = path.join(dataDir, 'tournaments-state.json');
  const usersPath = path.join(dataDir, 'users-state.json');
  const finPath = path.join(dataDir, 'finance-state.json');

  console.log(`[ARCHIVE MIGRATION] Mode: ${opts.mode}`);
  console.log(`[ARCHIVE MIGRATION] Data directory: ${dataDir}`);

  if (!fs.existsSync(dataDir) || !fs.existsSync(tourPath)) {
    console.log('[ARCHIVE MIGRATION] No existing tournaments-state.json found yet; nothing to migrate.');
    console.log(
      JSON.stringify({ ok: true, mode: opts.mode, dataDir, activeMatchesSeeded: 6, archivedCount: 0 })
    );
    return;
  }

  // Always capture & verify backup first
  const backupDir = path.resolve(process.cwd(), 'backups');
  const backupPath = createBackup(dataDir, backupDir);
  const { summary: beforeSummary } = verifyBackup(backupPath);

  const now = Date.now();
  const tourState = safeReadJson(tourPath) || {};
  const existingMatches = Array.isArray(tourState.matches) ? tourState.matches : [];
  const existingArchived = Array.isArray(tourState.archivedMatches) ? tourState.archivedMatches : [];
  const participants = Array.isArray(tourState.participants) ? tourState.participants : [];

  const archivedById = new Map(existingArchived.map((a) => [a.id, a]));
  const keptActiveById = new Map();
  let newlyArchived = 0;

  for (const m of existingMatches) {
    if (!m?.id) continue;
    const isOld = !ACTIVE_IDS.has(m.id) || Boolean(m.isHidden) || m.status === 'completed' || m.status === 'cancelled';
    if (isOld) {
      if (!archivedById.has(m.id)) {
        const partCount = participants.filter((p) => p.matchId === m.id).length;
        archivedById.set(m.id, {
          ...m,
          isHidden: true,
          participantCount: partCount,
          archivedAtMs: now,
          archivedReason: m.archivedReason || 'Archived during 6-match daily schedule upgrade.',
        });
        newlyArchived += 1;
      }
    } else if (!keptActiveById.has(m.id)) {
      const schedMs = m.scheduledAtMs || now + 3600_000;
      keptActiveById.set(m.id, {
        ...m,
        joiningDeadlineMs: m.joiningDeadlineMs ?? schedMs - LEAD_MS,
        unlockAtMs: schedMs - LEAD_MS,
        extraWindowEndMs: schedMs,
        updatedAtMs: now,
      });
    }
  }

  const nextActiveMatches = SIX_DAILY_SLOTS.map((slot) => {
    const existing = keptActiveById.get(slot.id);
    if (existing) return existing;
    const schedMs = getNextIstSlotMs(now, slot.startMinutesIst);
    return {
      ...slot,
      mapName: 'Burmunda Classic',
      scheduledAtMs: schedMs,
      joiningDeadlineMs: schedMs - LEAD_MS,
      unlockAtMs: schedMs - LEAD_MS,
      extraWindowEndMs: schedMs,
      scheduleDateIst: getIstDateKey(schedMs),
      slotsFilled: 0,
      totalCollected: 0,
      totalPayout: 0,
      status: 'upcoming',
      registrationStatus: 'open',
      lifecycleStatus: 'JOINING',
      cycleNumber: 1,
      recoveryResolved: false,
      hasRoomCredentials: false,
      roomCredentialsReleased: false,
      winnersSummary: '',
      isSpecialEvent: false,
      createdAtMs: now,
      updatedAtMs: now,
    };
  });

  const nextState = {
    ...tourState,
    version: 4,
    matches: nextActiveMatches,
    archivedMatches: Array.from(archivedById.values()),
    participants, // 100% preserved
    roomSecrets: tourState.roomSecrets || {},
    refundRecords: Array.isArray(tourState.refundRecords) ? tourState.refundRecords : [],
    automationJobs: [
      {
        id: `job_archive_${now}`,
        jobType: 'archive_migration',
        status: 'completed',
        summary: `Archived ${newlyArchived} old/expired match(es); active schedule set strictly to 6 daily matches.`,
        startedAtMs: now,
        finishedAtMs: Date.now(),
      },
      ...(Array.isArray(tourState.automationJobs) ? tourState.automationJobs.slice(0, 199) : []),
    ],
    paidTournamentsEnabled: tourState.paidTournamentsEnabled !== false,
    complianceNote: tourState.complianceNote || '',
  };

  const usersBefore = safeReadJson(usersPath);
  const finBefore = safeReadJson(finPath);

  console.log(
    JSON.stringify(
      {
        mode: opts.mode,
        backupPath,
        beforeReconciliation: beforeSummary,
        existingMatchesCount: existingMatches.length,
        newlyArchivedCount: newlyArchived,
        totalArchivedCount: nextState.archivedMatches.length,
        nextActiveCount: nextState.matches.length,
        nextActiveIds: nextState.matches.map((m) => m.id),
        preservedParticipantsCount: participants.length,
        preservedUsersCount: Array.isArray(usersBefore?.users) ? usersBefore.users.length : 0,
        preservedTransactionsCount: Array.isArray(finBefore?.transactions) ? finBefore.transactions.length : 0,
      },
      null,
      2
    )
  );

  if (opts.mode !== 'execute') {
    console.log('[ARCHIVE MIGRATION] Dry-run complete. No state files were modified.');
    return;
  }

  const tmp = `${tourPath}.tmp.${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(nextState, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, tourPath);

  console.log('[ARCHIVE MIGRATION] Execute complete! Users, wallets, deposits, withdrawals, transactions, and participants untouched.');
}

run();
