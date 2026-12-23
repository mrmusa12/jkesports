import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createBackup, verifyBackup } from './backup-data.mjs';
import { cancelRefundAndArchiveOldMatches } from '../src/lib/tournamentAutomation.ts';
import { DEFAULT_TIMETABLE_SLOTS } from '../src/lib/timetableConfig.ts';

/**
 * Safe Refund-First Migration CLI:
 * Upgrades JK ESPORTS data directory from old match schedules to strictly the 3 daily IST matches:
 *   1. Clash Squad – 4v4              (5:00 PM IST, ₹60/pl, ₹240/team, ₹400/match winning team prize)
 *   2. Clash Squad – 4v4              (6:00 PM IST, ₹60/pl, ₹240/team, ₹400/match winning team prize)
 *   3. Bermuda Classic – Solo PerKill (7:00 PM IST, ₹30/pl, ₹20/verified kill)
 *
 * Guarantees:
 * - Never deletes user accounts, wallet balances, deposits, withdrawals, transactions, or match history.
 * - Creates and checksum-verifies a full backup before modifying any file when --execute is passed.
 * - Refunds 100% of paid entry fees for every non-completed old match BEFORE archiving.
 * - Uses deterministic idempotency keys (`refund_${matchId}_${uid}`) so re-runs never double-refund.
 *
 * Usage:
 *   npx tsx scripts/migrate-to-3-matches-with-refunds.mjs --dry-run [--data-dir=./.data]
 *   npx tsx scripts/migrate-to-3-matches-with-refunds.mjs --execute [--data-dir=./.data]
 */

function parseArgs(argv) {
  const out = {
    execute: false,
    dryRun: true,
    dataDir: process.env.DATA_DIR || path.resolve('.data'),
    backupDir: path.resolve('backups'),
  };
  for (const arg of argv) {
    if (arg === '--execute') {
      out.execute = true;
      out.dryRun = false;
    } else if (arg === '--dry-run') {
      out.execute = false;
      out.dryRun = true;
    } else if (arg.startsWith('--data-dir=')) {
      out.dataDir = path.resolve(arg.slice('--data-dir='.length));
    } else if (arg.startsWith('--backup-dir=')) {
      out.backupDir = path.resolve(arg.slice('--backup-dir='.length));
    }
  }
  return out;
}

function readJson(filePath, fallback) {
  if (!fs.existsSync(filePath)) return fallback;
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function writeJsonAtomic(filePath, data) {
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

function makeId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const tourFile = path.join(args.dataDir, 'tournament-state.json');
  const usersFile = path.join(args.dataDir, 'users-state.json');
  const financeFile = path.join(args.dataDir, 'finance-state.json');

  if (!fs.existsSync(args.dataDir)) {
    console.log(
      JSON.stringify(
        {
          ok: true,
          mode: args.execute ? 'execute' : 'dry-run',
          message: `Data directory ${args.dataDir} does not exist locally. Startup catch-up sweep in server.ts will run this migration automatically on the live deployment.`,
        },
        null,
        2
      )
    );
    return;
  }

  const now = Date.now();
  const tState = readJson(tourFile, {
    version: 4,
    matches: [],
    archivedMatches: [],
    participants: [],
    roomSecrets: {},
    refundRecords: [],
    automationJobs: [],
    paidTournamentsEnabled: true,
    complianceNote: 'Confirm regional eligibility before operating paid-entry cash-prize tournaments.',
    updatedAtMs: now,
  });
  const uState = readJson(usersFile, { version: 1, users: [], updatedAtMs: now });
  const fState = readJson(financeFile, {
    version: 5,
    minDepositInr: 50,
    deposits: [],
    withdrawals: [],
    transactions: [],
    referrals: [],
    updatedAtMs: now,
  });

  const beforeWalletTotal = (uState.users || []).reduce((s, u) => s + (u.walletBalance || 0), 0);
  const beforeUserCount = (uState.users || []).length;
  const beforeTxCount = (fState.transactions || []).length;

  // Work on deep clones first so --dry-run never mutates memory or disk
  const cloneT = structuredClone(tState);
  const cloneU = structuredClone(uState);
  const cloneF = structuredClone(fState);

  const mig = cancelRefundAndArchiveOldMatches({
    existingMatches: cloneT.matches || [],
    existingArchived: cloneT.archivedMatches || [],
    participants: cloneT.participants || [],
    users: cloneU.users || [],
    transactions: cloneF.transactions || [],
    refundRecords: cloneT.refundRecords || [],
    jobLogs: cloneT.automationJobs || [],
    now,
    timetable: DEFAULT_TIMETABLE_SLOTS,
    makeTxId: () => makeId('tx'),
    makeRefundId: () => makeId('refd'),
    makeJobId: () => makeId('job'),
  });

  const afterWalletTotal = (cloneU.users || []).reduce((s, u) => s + (u.walletBalance || 0), 0);
  const walletDelta = Math.round(afterWalletTotal - beforeWalletTotal);

  if (walletDelta !== Math.round(mig.totalRefundedInr)) {
    throw new Error(
      `Wallet conservation mismatch: delta=₹${walletDelta} vs totalRefundedInr=₹${mig.totalRefundedInr}`
    );
  }
  if ((cloneU.users || []).length !== beforeUserCount) {
    throw new Error('User count changed unexpectedly during migration.');
  }

  let backupPath = null;
  if (args.execute) {
    backupPath = createBackup(args.dataDir, args.backupDir);
    verifyBackup(backupPath);

    cloneT.matches = mig.activeMatches;
    cloneT.archivedMatches = mig.archivedMatches;
    cloneT.version = 5;
    cloneT.updatedAtMs = now;

    if (mig.usersChanged) {
      cloneU.updatedAtMs = now;
      writeJsonAtomic(usersFile, cloneU);
    }
    if (mig.financeChanged) {
      cloneF.updatedAtMs = now;
      writeJsonAtomic(financeFile, cloneF);
    }
    writeJsonAtomic(tourFile, cloneT);
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        mode: args.execute ? 'execute' : 'dry-run',
        dataDir: args.dataDir,
        backupPath,
        beforeUserCount,
        afterUserCount: (cloneU.users || []).length,
        beforeWalletTotalInr: beforeWalletTotal,
        afterWalletTotalInr: afterWalletTotal,
        walletDeltaInr: walletDelta,
        beforeTxCount,
        afterTxCount: (cloneF.transactions || []).length,
        newlyArchivedMatches: mig.newlyArchivedCount,
        newlyInitializedMatches: mig.newlyInitializedCount,
        activeMatches: mig.activeMatches.map((m) => ({
          id: m.id,
          title: m.title,
          matchType: m.matchType,
          entryFee: m.entryFee,
          playersPerTeam: m.playersPerTeam,
          maxSlots: m.maxSlots,
          prizePool: m.prizePool,
          perKillReward: m.perKillReward,
        })),
        refundedParticipantsCount: mig.refundedParticipantsCount,
        skippedDuplicateRefundsCount: mig.skippedDuplicateRefundsCount,
        failedRefundsCount: mig.failedRefundsCount,
        totalRefundedInr: mig.totalRefundedInr,
      },
      null,
      2
    )
  );
}

main();
