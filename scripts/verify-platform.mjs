import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createBackup, restoreBackup, verifyBackup } from './backup-data.mjs';

const BASE = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';
const results = [];

async function test(name, fn) {
  try {
    await fn();
    results.push({ name, status: 'PASS' });
    console.log(`PASS  ${name}`);
  } catch (err) {
    results.push({ name, status: 'FAIL', error: err?.message || String(err) });
    console.error(`FAIL  ${name}: ${err?.message || err}`);
  }
}

async function run() {
  // 1. Live Server Health & Security Headers
  await test('GET /api/health returns 200 with security headers and writable storage', async () => {
    const res = await fetch(`${BASE}/api/health`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.match(res.headers.get('cache-control') || '', /no-store/i);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.storageWritable, true);
  });

  // 2. Public settings contract (₹50–₹1,999 + manual UPI)
  await test('GET /api/settings/public returns ₹50–₹1,999 limits and valid UPI config', async () => {
    const res = await fetch(`${BASE}/api/settings/public`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.minDepositInr, 50);
    assert.equal(body.maxDepositInr, 1999);
    assert.ok(typeof body.merchantUpiId === 'string' && body.merchantUpiId.includes('@'));
    assert.ok(typeof body.merchantUpiName === 'string' && body.merchantUpiName.length > 0);
    assert.equal(body.paymentGatewaysEnabled, false);
  });

  // 3. Tournament catalog integrity (strictly 2 daily IST Clash Squad custom matches, no hidden/legacy matches leaked)
  await test('GET /api/tournaments returns strictly 2 daily IST Clash Squad custom matches with exact rules', async () => {
    const res = await fetch(`${BASE}/api/tournaments`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(Array.isArray(body.matches));
    assert.equal(body.matches.length, 2, `Expected 2 matches, got ${body.matches.length}`);
    assert.ok(body.matches.every((m) => !m.isHidden), 'Hidden match leaked to public list');

    const byId = new Map(body.matches.map((m) => [m.id, m]));
    const duo = byId.get('daily_cs_duo_2000');
    assert.ok(duo, 'Missing Clash Squad Duo match daily_cs_duo_2000');
    assert.equal(duo.matchType, '2v2');
    assert.equal(duo.entryFee, 30);
    assert.equal(duo.playersPerTeam, 2);
    assert.equal(duo.maxSlots, 4);
    assert.equal(duo.prizePool, 100);
    assert.equal(duo.fixedPrizes?.[1], 100);
    assert.equal(duo.prizeMode, 'team_winner');

    const squad = byId.get('daily_cs_4v4_2100');
    assert.ok(squad, 'Missing Clash Squad 4v4 match daily_cs_4v4_2100');
    assert.equal(squad.matchType, '4v4');
    assert.equal(squad.entryFee, 60);
    assert.equal(squad.playersPerTeam, 4);
    assert.equal(squad.maxSlots, 8);
    assert.equal(squad.prizePool, 400);
    assert.equal(squad.fixedPrizes?.[1], 400);
    assert.equal(squad.prizeMode, 'team_winner');

    const groups = new Set(body.matches.map((m) => m.tournamentGroup));
    assert.equal(groups.size, 1);
    assert.ok(groups.has('clash_squad_headshot'));
  });

  // 4. Unauthenticated access enforcement (critical security gate)
  await test('Private, financial, admin, and join endpoints reject unauthenticated requests with 401', async () => {
    const checks = [
      ['POST', '/api/tournaments/join', { matchId: 'daily_cs_duo_2000', uid: 'spoof', ffUid: '123456', mobileNumber: '9876543210' }],
      ['GET', '/api/tournaments/my-matches', null],
      ['GET', '/api/tournaments/daily_cs_duo_2000/room-credentials', null],
      ['POST', '/api/tournaments/daily_cs_duo_2000/room-credentials', { roomId: '123', roomPassword: 'abc' }],
      ['POST', '/api/admin/tournaments/daily_cs_4v4_2100/confirm', {}],
      ['GET', '/api/deposits', null],
      ['POST', '/api/deposits/upi', { amount: 100, utrNumber: '123456789012' }],
      ['GET', '/api/withdrawals', null],
      ['POST', '/api/withdrawals', { amount: 101, upiId: 'test@upi' }],
      ['GET', '/api/transactions', null],
      ['POST', '/api/sync/migrate-local', { deposits: [] }],
      ['GET', '/api/admin/users', null],
      ['GET', '/api/admin/deposits', null],
      ['GET', '/api/admin/withdrawals', null],
      ['POST', '/api/admin/deposits/fake/verify', { decision: 'approve' }],
      ['POST', '/api/admin/withdrawals/fake/verify', { decision: 'approve' }],
      ['GET', '/api/admin/tournaments/overview', null],
      ['POST', '/api/admin/tournaments/run-automation', {}],
      ['POST', '/api/admin/tournaments/archive-and-reset', {}],
      ['POST', '/api/admin/tournaments/daily_cs_4v4_2100/retry-refunds', {}],
      ['GET', '/api/admin/backup/export', null],
      ['POST', '/api/admin/backup/restore', { files: {} }],
      ['GET', '/api/admin/payment-bridge', null],
      ['POST', '/api/payment-bridge/events', { eventId: 'evt1', sourcePackage: 'pkg', observedAtMs: Date.now() }],
    ];
    for (const [method, urlPath, body] of checks) {
      const res = await fetch(`${BASE}${urlPath}`, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      assert.equal(res.status, 401, `${method} ${urlPath} returned ${res.status}, expected 401`);
    }
  });

  // 5. Payment bridge rejects wrong token & invalid pairing code
  await test('Payment bridge rejects invalid Bearer token and invalid pairing code with 401', async () => {
    const ev = await fetch(`${BASE}/api/payment-bridge/events`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer invalid-bridge-token-xyz',
      },
      body: JSON.stringify({ eventId: 'test1', sourcePackage: 'com.test', observedAtMs: Date.now() }),
    });
    assert.equal(ev.status, 401);

    const pair = await fetch(`${BASE}/api/payment-bridge/pair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: '000000', deviceLabel: 'Test' }),
    });
    assert.equal(pair.status, 401);
  });

  // 6. Malformed JSON returns safe 400 JSON without stack trace
  await test('Malformed JSON request body returns clean 400 JSON', async () => {
    const res = await fetch(`${BASE}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"bad":',
    });
    assert.equal(res.status, 400);
    const text = await res.text();
    assert.ok(!text.includes('SyntaxError'), 'Must not leak stack/error internals');
    const parsed = JSON.parse(text);
    assert.equal(parsed.error, 'Invalid JSON request body.');
  });

  // 7. AdSense ads.txt, robots.txt, sitemap.xml, and 301 canonical redirects
  await test('GET /ads.txt returns AdSense publisher line', async () => {
    const res = await fetch(`${BASE}/ads.txt`);
    assert.equal(res.status, 200);
    const txt = await res.text();
    assert.match(txt, /pub-7484562473857629/);
  });

  await test('Canonical 301 alias redirects match SEO config', async () => {
    const pairs = [
      ['/rules', '/terms-and-conditions'],
      ['/terms', '/terms-and-conditions'],
      ['/about', '/about-us'],
      ['/contact', '/contact-us'],
    ];
    for (const [from, to] of pairs) {
      const res = await fetch(`${BASE}${from}`, { redirect: 'manual' });
      assert.equal(res.status, 301, `${from} returned ${res.status}`);
      assert.equal(res.headers.get('location'), to);
    }
  });

  await test('GET /robots.txt and /sitemap.xml are valid and exclude private routes', async () => {
    const robots = await (await fetch(`${BASE}/robots.txt`)).text();
    assert.match(robots, /Disallow:\s*\/admin/);
    assert.match(robots, /Disallow:\s*\/wallet/);
    assert.match(robots, /Sitemap:\s*https:\/\/jkesports\.live\/sitemap\.xml/);

    const sitemap = await (await fetch(`${BASE}/sitemap.xml`)).text();
    assert.match(sitemap, /<urlset/);
    assert.ok(!sitemap.includes('/admin</loc>'));
    assert.ok(!sitemap.includes('/wallet</loc>'));
    assert.ok(!sitemap.includes('/my-matches</loc>'));
    assert.ok(!sitemap.includes('/profile</loc>'));
    assert.ok(!/Free Fire MAX|FF MAX|ffmax/i.test(sitemap));
  });

  // 8. Isolated backup create -> verify -> tamper reject -> restore -> migration dry-run
  await test('Backup create/verify/tamper-reject/restore + migration dry-run round-trip', async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'jkes-verify-'));
    try {
      const srcDir = path.join(tmpRoot, 'src-data');
      const bkDir = path.join(tmpRoot, 'backups');
      const restoreDir = path.join(tmpRoot, 'restored');
      fs.mkdirSync(srcDir, { recursive: true });
      fs.writeFileSync(
        path.join(srcDir, 'users-state.json'),
        JSON.stringify({ version: 1, users: [{ uid: 'u1', walletBalance: 250, totalDeposits: 300, totalWinnings: 50 }] })
      );
      fs.writeFileSync(
        path.join(srcDir, 'finance-state.json'),
        JSON.stringify({
          version: 5,
          minDepositInr: 50,
          deposits: [{ id: 'd1', userId: 'u1', amount: 300, status: 'approved' }],
          withdrawals: [],
          transactions: [{ id: 't1', userId: 'u1', amount: 300, type: 'deposit', status: 'completed' }],
          referrals: [],
        })
      );
      fs.writeFileSync(
        path.join(srcDir, 'payment-bridge-state.json'),
        JSON.stringify({ pairingCodeHash: null, pairingCodeExpiresAtMs: 0, devices: [], events: [] })
      );

      const archivePath = createBackup(srcDir, bkDir);
      const verified = verifyBackup(archivePath);
      assert.equal(verified.verifiedFiles, 3);
      assert.equal(verified.summary.totalWalletBalanceInr, 250);
      assert.equal(verified.summary.depositsApprovedInr, 300);

      const restoredCount = restoreBackup(restoreDir, archivePath);
      assert.equal(restoredCount, 3);
      assert.ok(fs.existsSync(path.join(restoreDir, 'payment-bridge-state.json')));

      // Verify tamper detection
      const tamperedPath = path.join(tmpRoot, 'tampered.json');
      const raw = JSON.parse(fs.readFileSync(archivePath, 'utf8'));
      raw.files['users-state.json'].data.users[0].walletBalance = 999999;
      fs.writeFileSync(tamperedPath, JSON.stringify(raw, null, 2));
      assert.throws(() => verifyBackup(tamperedPath), /Checksum mismatch/);

      // Verify migration dry-run works without touching Firestore
      const dryOut = execFileSync(
        'node',
        ['scripts/migrate-json-to-firestore.mjs', `--backup=${archivePath}`, '--dry-run'],
        { encoding: 'utf8' }
      );
      assert.match(dryOut, /Dry-run completed safely/);
      assert.match(dryOut, /"totalWalletBalanceInr":\s*250/);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  // 9. Brand hygiene & Firestore rules structural checks
  await test('Zero forbidden brand/legacy terms in index.html, public/, and seoConfig.ts', async () => {
    const files = ['index.html', 'public/robots.txt', 'public/sitemap.xml', 'src/lib/seoConfig.ts'];
    for (const rel of files) {
      const text = fs.readFileSync(rel, 'utf8');
      assert.ok(!/Free Fire MAX|FF MAX|ffmax|youpi/i.test(text), `Forbidden token found in ${rel}`);
    }
  });

  await test('firestore.rules covers required collections, 6 match modes, and deposit bounds', async () => {
    const rules = fs.readFileSync('firestore.rules', 'utf8');
    for (const col of [
      '/users/{uid}',
      '/deposits/{depositId}',
      '/withdrawals/{withdrawalId}',
      '/transactions/{txId}',
      '/matches/{matchId}',
      '/archived_matches/{matchId}',
      '/refund_records/{refundId}',
      '/automation_jobs/{jobId}',
      '/championships/{champId}',
      '/notifications/{notifId}',
      '/security_sessions/{sessionId}',
      '/security_alerts/{alertId}',
      '/audit_logs/{logId}',
      '/platform_settings/{settingId}',
      '/migration_metadata/{docId}',
      '/idempotency_keys/{keyId}',
      '/utr_locks/{lockId}',
      '/wallet_ledger/{entryId}',
    ]) {
      assert.ok(rules.includes(`match ${col}`), `Missing rule block for ${col}`);
    }
    assert.ok(rules.includes("'1v1', '2v2', '4v4'"));
    assert.ok(rules.includes('incoming().amount >= 50'));
    assert.ok(rules.includes('incoming().amount <= 1999'));
  });

  const failed = results.filter((r) => r.status === 'FAIL');
  console.log(`\nSUMMARY: ${results.length - failed.length}/${results.length} checks passed.`);
  if (failed.length > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
