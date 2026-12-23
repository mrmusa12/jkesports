import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { verifyBackup } from './backup-data.mjs';

const EXPECTED_PROJECT_ID = 'theta-scheme-k4cnq';
const EXPECTED_DATABASE_ID = 'ai-studio-0461c30a-02c8-497c-9846-6f6e331b8e08';
const BATCH_LIMIT = 400;

function parseArgs(argv) {
  const opts = {
    mode: 'dry-run',
    backupPath: '',
    projectId: EXPECTED_PROJECT_ID,
    databaseId: EXPECTED_DATABASE_ID,
    checkpointPath: path.resolve(process.cwd(), 'backups', 'migration-checkpoint.json'),
    conflictStrategy: 'skip-existing',
  };
  for (const arg of argv) {
    if (arg === '--execute') opts.mode = 'execute';
    else if (arg === '--dry-run') opts.mode = 'dry-run';
    else if (arg.startsWith('--backup=')) opts.backupPath = arg.slice('--backup='.length);
    else if (arg.startsWith('--project-id=')) opts.projectId = arg.slice('--project-id='.length);
    else if (arg.startsWith('--database-id=')) opts.databaseId = arg.slice('--database-id='.length);
    else if (arg.startsWith('--checkpoint=')) opts.checkpointPath = path.resolve(arg.slice('--checkpoint='.length));
    else if (arg.startsWith('--on-conflict=')) {
      const val = arg.slice('--on-conflict='.length);
      if (val === 'skip-existing' || val === 'fail-on-conflict') {
        opts.conflictStrategy = val;
      }
    }
  }
  return opts;
}

function safeDocId(raw, prefix) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 120);
  if (cleaned) return cleaned;
  return `${prefix}_${crypto.createHash('sha256').update(String(raw)).digest('hex').slice(0, 16)}`;
}

function buildMigrationPlan(backupData) {
  const files = backupData.files || {};
  const docs = [];

  const users = Array.isArray(files['users-state.json']?.data?.users)
    ? files['users-state.json'].data.users
    : [];
  for (const u of users) {
    if (!u?.uid) continue;
    const id = safeDocId(u.uid, 'usr');
    docs.push({ collection: 'users', id, path: `users/${id}`, data: { ...u, uid: id } });
  }

  const fin = files['finance-state.json']?.data || {};
  for (const d of Array.isArray(fin.deposits) ? fin.deposits : []) {
    if (!d?.id) continue;
    const id = safeDocId(d.id, 'dep');
    docs.push({ collection: 'deposits', id, path: `deposits/${id}`, data: { ...d, id } });
  }
  for (const w of Array.isArray(fin.withdrawals) ? fin.withdrawals : []) {
    if (!w?.id) continue;
    const id = safeDocId(w.id, 'wd');
    docs.push({ collection: 'withdrawals', id, path: `withdrawals/${id}`, data: { ...w, id } });
  }
  for (const t of Array.isArray(fin.transactions) ? fin.transactions : []) {
    if (!t?.id) continue;
    const id = safeDocId(t.id, 'tx');
    docs.push({ collection: 'transactions', id, path: `transactions/${id}`, data: { ...t, id } });
  }
  for (const r of Array.isArray(fin.referrals) ? fin.referrals : []) {
    if (!r?.id) continue;
    const id = safeDocId(r.id, 'ref');
    docs.push({ collection: 'referrals', id, path: `referrals/${id}`, data: { ...r, id } });
  }
  if (fin.minDepositInr !== undefined) {
    docs.push({
      collection: 'platform_settings',
      id: 'platform',
      path: 'platform_settings/platform',
      data: {
        minDeposit: Number(fin.minDepositInr) || 50,
        maxDeposit: 1999,
        minWithdrawal: 101,
        rulesText: 'Migrated from server finance state.',
        paymentGatewaysEnabled: false,
      },
    });
  }

  const tour = files['tournaments-state.json']?.data || {};
  for (const m of Array.isArray(tour.matches) ? tour.matches : []) {
    if (!m?.id) continue;
    const id = safeDocId(m.id, 'match');
    const { roomId, roomPassword, ...publicMatch } = m;
    docs.push({ collection: 'matches', id, path: `matches/${id}`, data: { ...publicMatch, id } });
    if (roomId && roomPassword) {
      docs.push({
        collection: 'room_secrets',
        id: 'current',
        path: `matches/${id}/room_secrets/current`,
        data: { roomId, roomPassword, updatedAtMs: m.updatedAtMs || Date.now() },
      });
    }
  }
  for (const p of Array.isArray(tour.participants) ? tour.participants : []) {
    if (!p?.matchId || !p?.uid) continue;
    const matchId = safeDocId(p.matchId, 'match');
    const uid = safeDocId(p.uid, 'usr');
    docs.push({
      collection: 'participants',
      id: uid,
      path: `matches/${matchId}/participants/${uid}`,
      data: { ...p, matchId, uid },
    });
    docs.push({
      collection: 'joined_matches',
      id: matchId,
      path: `users/${uid}/joined_matches/${matchId}`,
      data: { ...p, matchId, uid },
    });
  }
  for (const am of Array.isArray(tour.archivedMatches) ? tour.archivedMatches : []) {
    if (!am?.id) continue;
    const id = safeDocId(am.id, 'arch');
    docs.push({ collection: 'archived_matches', id, path: `archived_matches/${id}`, data: { ...am, id } });
  }
  for (const rr of Array.isArray(tour.refundRecords) ? tour.refundRecords : []) {
    if (!rr?.id) continue;
    const id = safeDocId(rr.id, 'ref');
    docs.push({ collection: 'refund_records', id, path: `refund_records/${id}`, data: { ...rr, id } });
  }
  for (const aj of Array.isArray(tour.automationJobs) ? tour.automationJobs : []) {
    if (!aj?.id) continue;
    const id = safeDocId(aj.id, 'job');
    docs.push({ collection: 'automation_jobs', id, path: `automation_jobs/${id}`, data: { ...aj, id } });
  }

  const champ = files['championship-state.json']?.data;
  if (champ && typeof champ === 'object') {
    docs.push({
      collection: 'championships',
      id: 'current',
      path: 'championships/current',
      data: { ...champ, id: 'current' },
    });
  }

  const sec = files['security-state.json']?.data || {};
  for (const s of Array.isArray(sec.sessions) ? sec.sessions : []) {
    if (!s?.sessionId || !s?.uid) continue;
    const id = safeDocId(`${s.uid}_${s.sessionId}`, 'sess');
    docs.push({ collection: 'security_sessions', id, path: `security_sessions/${id}`, data: s });
  }
  for (const a of Array.isArray(sec.alerts) ? sec.alerts : []) {
    if (!a?.id) continue;
    const id = safeDocId(a.id, 'alert');
    docs.push({ collection: 'security_alerts', id, path: `security_alerts/${id}`, data: { ...a, id } });
  }
  for (const l of Array.isArray(sec.auditLogs) ? sec.auditLogs : []) {
    if (!l?.id) continue;
    const id = safeDocId(l.id, 'audit');
    docs.push({ collection: 'audit_logs', id, path: `audit_logs/${id}`, data: { ...l, id } });
  }

  const notifs = files['notifications-state.json']?.data || {};
  for (const n of Array.isArray(notifs.notifications) ? notifs.notifications : []) {
    if (!n?.id) continue;
    const id = safeDocId(n.id, 'notif');
    docs.push({ collection: 'notifications', id, path: `notifications/${id}`, data: { ...n, id } });
  }

  const countsByCollection = {};
  for (const d of docs) {
    countsByCollection[d.collection] = (countsByCollection[d.collection] || 0) + 1;
  }
  return { docs, countsByCollection };
}

function loadCheckpoint(checkpointPath) {
  try {
    if (fs.existsSync(checkpointPath)) {
      const parsed = JSON.parse(fs.readFileSync(checkpointPath, 'utf8'));
      return new Set(Array.isArray(parsed.completedPaths) ? parsed.completedPaths : []);
    }
  } catch {
    // Start fresh if checkpoint unreadable
  }
  return new Set();
}

function saveCheckpoint(checkpointPath, completedSet, meta) {
  const dir = path.dirname(checkpointPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const payload = {
    updatedAtIso: new Date().toISOString(),
    ...meta,
    completedCount: completedSet.size,
    completedPaths: Array.from(completedSet),
  };
  const tmp = `${checkpointPath}.tmp.${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, checkpointPath);
}

async function run() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.backupPath) {
    console.error(
      'Usage: node scripts/migrate-json-to-firestore.mjs --backup=<path> [--dry-run | --execute] [--project-id=theta-scheme-k4cnq] [--on-conflict=skip-existing|fail-on-conflict]'
    );
    process.exit(1);
  }
  if (opts.projectId !== EXPECTED_PROJECT_ID) {
    console.error(
      `[SAFETY STOP] Refusing to target unexpected Firebase project "${opts.projectId}". Expected "${EXPECTED_PROJECT_ID}".`
    );
    process.exit(1);
  }

  const { verifiedFiles, summary } = verifyBackup(opts.backupPath);
  const backupData = JSON.parse(fs.readFileSync(path.resolve(opts.backupPath), 'utf8'));
  const plan = buildMigrationPlan(backupData);
  const completed = loadCheckpoint(opts.checkpointPath);

  console.log(
    JSON.stringify(
      {
        mode: opts.mode,
        projectId: opts.projectId,
        databaseId: opts.databaseId,
        verifiedBackupFiles: verifiedFiles,
        totalPlannedDocs: plan.docs.length,
        alreadyCheckpointed: completed.size,
        countsByCollection: plan.countsByCollection,
        conflictStrategy: opts.conflictStrategy,
        sourceReconciliation: summary,
      },
      null,
      2
    )
  );

  if (opts.mode !== 'execute') {
    console.log(
      '[JK ESPORTS MIGRATION] Dry-run completed safely. No Firestore writes performed.'
    );
    return;
  }

  // Only load firebase-admin when explicitly executing against a user-owned IAM-enabled project
  let adminApp;
  let adminFirestore;
  try {
    adminApp = await import('firebase-admin/app');
    adminFirestore = await import('firebase-admin/firestore');
  } catch {
    console.error(
      '[SAFETY STOP] "firebase-admin" is not installed yet. Confirm project ownership/IAM for theta-scheme-k4cnq, install firebase-admin, configure Application Default Credentials, then re-run with --execute.'
    );
    process.exit(1);
  }

  if (!adminApp.getApps().length) {
    adminApp.initializeApp({ projectId: opts.projectId });
  }
  const db = adminFirestore.getFirestore(opts.databaseId);

  let written = 0;
  let skippedConflicts = 0;
  const pending = plan.docs.filter((d) => !completed.has(d.path));

  for (let i = 0; i < pending.length; i += BATCH_LIMIT) {
    const chunk = pending.slice(i, i + BATCH_LIMIT);
    const refs = chunk.map((d) => db.doc(d.path));
    const snaps = await db.getAll(...refs);
    const batch = db.batch();
    let batchWrites = 0;

    for (let j = 0; j < chunk.length; j += 1) {
      const docItem = chunk[j];
      const snap = snaps[j];
      if (snap.exists) {
        if (opts.conflictStrategy === 'fail-on-conflict') {
          throw new Error(`Conflict detected at ${docItem.path}; aborting without overwriting.`);
        }
        skippedConflicts += 1;
        completed.add(docItem.path);
        continue;
      }
      batch.set(
        refs[j],
        {
          ...docItem.data,
          _migratedFromJsonAt: adminFirestore.FieldValue.serverTimestamp(),
        },
        { merge: false }
      );
      batchWrites += 1;
    }

    if (batchWrites > 0) {
      await batch.commit();
      written += batchWrites;
    }
    for (const item of chunk) completed.add(item.path);
    saveCheckpoint(opts.checkpointPath, completed, {
      projectId: opts.projectId,
      databaseId: opts.databaseId,
      written,
      skippedConflicts,
    });
  }

  // Record idempotent migration metadata doc
  await db.doc(`migration_metadata/json_import_${Date.now()}`).set({
    id: `json_import_${Date.now()}`,
    status: 'completed',
    sourceReconciliation: summary,
    countsByCollection: plan.countsByCollection,
    written,
    skippedConflicts,
    updatedAt: adminFirestore.FieldValue.serverTimestamp(),
  });

  console.log(
    JSON.stringify({ ok: true, written, skippedConflicts, totalPlannedDocs: plan.docs.length })
  );
}

run().catch((err) => {
  console.error('[JK ESPORTS MIGRATION] Failed safely:', err?.message || err);
  process.exit(1);
});
