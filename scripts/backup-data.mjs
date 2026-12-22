import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const STATE_FILES = [
  'admin-auth.json',
  'tournaments-state.json',
  'users-state.json',
  'finance-state.json',
  'championship-state.json',
  'security-state.json',
  'notifications-state.json',
  'payment-bridge-state.json',
];

function resolveDataDir() {
  const cwdData = path.resolve(process.cwd(), '.data');
  const explicit = (process.env.DATA_DIR || process.env.RENDER_DISK_PATH || '').trim();
  if (explicit) return path.resolve(explicit);
  if ((process.env.RENDER || process.env.RENDER_SERVICE_ID) && fs.existsSync('/var/data/jkesports')) {
    return '/var/data/jkesports';
  }
  if (fs.existsSync(cwdData)) return cwdData;
  const tmpDir = path.join(os.tmpdir(), 'jkesports-data');
  return fs.existsSync(tmpDir) ? tmpDir : cwdData;
}

function sha256(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function summarizeReconciliation(files) {
  const users = Array.isArray(files['users-state.json']?.data?.users)
    ? files['users-state.json'].data.users
    : [];
  const fin = files['finance-state.json']?.data || {};
  const deposits = Array.isArray(fin.deposits) ? fin.deposits : [];
  const withdrawals = Array.isArray(fin.withdrawals) ? fin.withdrawals : [];
  const transactions = Array.isArray(fin.transactions) ? fin.transactions : [];
  const tour = files['tournaments-state.json']?.data || {};
  const matches = Array.isArray(tour.matches) ? tour.matches : [];
  const participants = Array.isArray(tour.participants) ? tour.participants : [];
  const sec = files['security-state.json']?.data || {};
  const notifs = files['notifications-state.json']?.data || {};
  const bridge = files['payment-bridge-state.json']?.data || {};

  const sumBy = (arr, fn) => arr.reduce((acc, item) => acc + (Number(fn(item)) || 0), 0);

  return {
    usersCount: users.length,
    totalWalletBalanceInr: Math.round(sumBy(users, (u) => u.walletBalance)),
    totalDepositsClaimedOnUsersInr: Math.round(sumBy(users, (u) => u.totalDeposits)),
    totalWinningsOnUsersInr: Math.round(sumBy(users, (u) => u.totalWinnings)),
    depositsCount: deposits.length,
    depositsApprovedInr: Math.round(
      sumBy(
        deposits.filter((d) => d.status === 'approved'),
        (d) => d.amount
      )
    ),
    depositsPendingInr: Math.round(
      sumBy(
        deposits.filter((d) => d.status === 'pending'),
        (d) => d.amount
      )
    ),
    withdrawalsCount: withdrawals.length,
    withdrawalsApprovedInr: Math.round(
      sumBy(
        withdrawals.filter((w) => w.status === 'approved'),
        (w) => w.amount
      )
    ),
    withdrawalsPendingInr: Math.round(
      sumBy(
        withdrawals.filter((w) => w.status === 'pending'),
        (w) => w.amount
      )
    ),
    transactionsCount: transactions.length,
    transactionsTotalAmountInr: Math.round(sumBy(transactions, (t) => t.amount)),
    matchesCount: matches.length,
    participantsCount: participants.length,
    securitySessionsCount: Array.isArray(sec.sessions) ? sec.sessions.length : 0,
    securityAlertsCount: Array.isArray(sec.alerts) ? sec.alerts.length : 0,
    auditLogsCount: Array.isArray(sec.auditLogs) ? sec.auditLogs.length : 0,
    notificationsCount: Array.isArray(notifs.notifications) ? notifs.notifications.length : 0,
    paymentBridgeDevicesCount: Array.isArray(bridge.devices) ? bridge.devices.length : 0,
    paymentBridgeEventsCount: Array.isArray(bridge.events) ? bridge.events.length : 0,
  };
}

export function createBackup(dataDir, outDir) {
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
  }
  const files = {};
  for (const name of STATE_FILES) {
    const full = path.join(dataDir, name);
    if (fs.existsSync(full) && fs.statSync(full).isFile()) {
      const content = fs.readFileSync(full, 'utf8');
      const parsedData = JSON.parse(content);
      const canonical = JSON.stringify(parsedData, null, 2);
      files[name] = {
        rawSha256: sha256(content),
        sha256: sha256(canonical),
        bytes: Buffer.byteLength(content, 'utf8'),
        data: parsedData,
      };
    }
  }
  const summary = summarizeReconciliation(files);
  const payload = {
    version: 2,
    createdAtIso: new Date().toISOString(),
    dataDir,
    fileCount: Object.keys(files).length,
    reconciliation: summary,
    files,
  };
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outPath = path.join(outDir, `jkesports-backup-${stamp}.json`);
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), { mode: 0o600 });
  console.log(`[JK ESPORTS BACKUP] Wrote ${payload.fileCount} state files to ${outPath}`);
  console.log('[JK ESPORTS BACKUP] Reconciliation summary:', JSON.stringify(summary));
  return outPath;
}

export function verifyBackup(backupFilePath) {
  const abs = path.resolve(backupFilePath);
  if (!fs.existsSync(abs)) {
    throw new Error(`Backup file not found: ${abs}`);
  }
  const parsed = JSON.parse(fs.readFileSync(abs, 'utf8'));
  if (!parsed || typeof parsed !== 'object' || !parsed.files || typeof parsed.files !== 'object') {
    throw new Error('Invalid backup archive format.');
  }
  let verifiedFiles = 0;
  for (const name of STATE_FILES) {
    const entry = parsed.files[name];
    if (!entry || entry.data === undefined) continue;
    const canonical = JSON.stringify(entry.data, null, 2);
    const canonicalHash = sha256(canonical);
    // Support both v2 canonical sha256 and v1 raw sha256 archives
    if (entry.sha256 && entry.sha256 !== canonicalHash && entry.rawSha256 !== entry.sha256) {
      throw new Error(`Checksum mismatch on ${name}`);
    }
    verifiedFiles += 1;
  }
  const summary = summarizeReconciliation(parsed.files);
  console.log(`[JK ESPORTS BACKUP] Verified ${verifiedFiles} files in ${abs}`);
  console.log('[JK ESPORTS BACKUP] Reconciliation summary:', JSON.stringify(summary));
  return { verifiedFiles, summary };
}

export function restoreBackup(dataDir, backupFilePath) {
  const abs = path.resolve(backupFilePath);
  if (!fs.existsSync(abs)) {
    throw new Error(`Backup file not found: ${abs}`);
  }
  const parsed = JSON.parse(fs.readFileSync(abs, 'utf8'));
  if (!parsed || typeof parsed !== 'object' || !parsed.files || typeof parsed.files !== 'object') {
    throw new Error('Invalid backup archive format.');
  }

  // Always capture a pre-restore safety snapshot first
  if (fs.existsSync(dataDir)) {
    const safetyDir = path.resolve(process.cwd(), 'backups');
    createBackup(dataDir, safetyDir);
  } else {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  let restoredCount = 0;
  for (const name of STATE_FILES) {
    const entry = parsed.files[name];
    if (!entry || entry.data === undefined) continue;
    const serialized = JSON.stringify(entry.data, null, 2);
    const canonicalHash = sha256(serialized);
    if (entry.sha256 && entry.sha256 !== canonicalHash && entry.rawSha256 !== entry.sha256) {
      throw new Error(`Checksum mismatch on ${name}; aborting restore cleanly.`);
    }
    const dest = path.join(dataDir, name);
    const tmp = `${dest}.tmp.${process.pid}`;
    fs.writeFileSync(tmp, serialized, { mode: 0o600 });
    fs.renameSync(tmp, dest);
    restoredCount += 1;
  }
  console.log(`[JK ESPORTS BACKUP] Safely restored ${restoredCount} state files into ${dataDir}`);
  return restoredCount;
}

const isCli =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);

if (isCli) {
  const args = process.argv.slice(2);
  const dataDir = resolveDataDir();
  const backupsDir = path.resolve(process.cwd(), 'backups');

  if (args[0] === '--restore') {
    if (!args[1]) {
      console.error('Usage: node scripts/backup-data.mjs --restore <backup-file.json>');
      process.exit(1);
    }
    restoreBackup(dataDir, args[1]);
  } else if (args[0] === '--verify') {
    if (!args[1]) {
      console.error('Usage: node scripts/backup-data.mjs --verify <backup-file.json>');
      process.exit(1);
    }
    verifyBackup(args[1]);
  } else {
    createBackup(dataDir, backupsDir);
  }
}
