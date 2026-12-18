import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const STATE_FILES = [
  'admin-auth.json',
  'tournaments-state.json',
  'users-state.json',
  'finance-state.json',
  'championship-state.json',
  'security-state.json',
  'notifications-state.json',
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

function createBackup(dataDir, outDir) {
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
  }
  const files = {};
  for (const name of STATE_FILES) {
    const full = path.join(dataDir, name);
    if (fs.existsSync(full) && fs.statSync(full).isFile()) {
      const content = fs.readFileSync(full, 'utf8');
      files[name] = {
        sha256: sha256(content),
        bytes: Buffer.byteLength(content, 'utf8'),
        data: JSON.parse(content),
      };
    }
  }
  const payload = {
    version: 1,
    createdAtIso: new Date().toISOString(),
    dataDir,
    fileCount: Object.keys(files).length,
    files,
  };
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outPath = path.join(outDir, `jkesports-backup-${stamp}.json`);
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), { mode: 0o600 });
  console.log(`[JK ESPORTS BACKUP] Wrote ${payload.fileCount} state files to ${outPath}`);
  return outPath;
}

function restoreBackup(dataDir, backupFilePath) {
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
    if (entry.sha256 && sha256(serialized) !== entry.sha256) {
      throw new Error(`Checksum mismatch on ${name}; aborting restore cleanly.`);
    }
    const dest = path.join(dataDir, name);
    const tmp = `${dest}.tmp.${process.pid}`;
    fs.writeFileSync(tmp, serialized, { mode: 0o600 });
    fs.renameSync(tmp, dest);
    restoredCount += 1;
  }
  console.log(`[JK ESPORTS BACKUP] Safely restored ${restoredCount} state files into ${dataDir}`);
}

const args = process.argv.slice(2);
const dataDir = resolveDataDir();
const backupsDir = path.resolve(process.cwd(), 'backups');

if (args[0] === '--restore') {
  if (!args[1]) {
    console.error('Usage: node scripts/backup-data.mjs --restore <backup-file.json>');
    process.exit(1);
  }
  restoreBackup(dataDir, args[1]);
} else {
  createBackup(dataDir, backupsDir);
}
