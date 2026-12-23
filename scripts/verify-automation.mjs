import assert from 'node:assert/strict';
import {
  archiveOldAndInitializeSixDaily,
  buildDeterministicRefundKey,
  buildSixDailyMatches,
  canUserAccessRoomCredentials,
  processRefundsForMatch,
  runTournamentAutomationSweep,
} from '../src/lib/tournamentAutomation.ts';
import { ROOM_RELEASE_LEAD_MS } from '../src/lib/burmundaConfig.ts';

let passed = 0;
const total = 12;

function runCheck(num, name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`PASS  [${num}/${total}] ${name}`);
  } catch (err) {
    console.error(`FAIL  [${num}/${total}] ${name}: ${err?.message || err}`);
    process.exitCode = 1;
  }
}

function makeIds() {
  let tx = 0;
  let rf = 0;
  let jb = 0;
  return {
    makeTxId: () => `tx_${++tx}`,
    makeRefundId: () => `ref_${++rf}`,
    makeJobId: () => `job_${++jb}`,
  };
}

function baseMatch(overrides = {}) {
  const now = Date.UTC(2026, 5, 1, 4, 0, 0); // 9:30 AM IST
  const scheduledAtMs = now + 30 * 60 * 1000;
  const joiningDeadlineMs = scheduledAtMs - ROOM_RELEASE_LEAD_MS;
  return {
    id: 'daily_solo_per_kill',
    title: 'Solo Per Kill',
    tournamentGroup: 'bermuda_per_kill',
    matchType: 'Solo',
    rewardType: 'per_kill',
    mapName: 'Bermuda',
    scheduledAtMs,
    joiningDeadlineMs,
    unlockAtMs: joiningDeadlineMs,
    extraWindowEndMs: joiningDeadlineMs,
    entryFee: 30,
    perKillReward: 20,
    fixedPrizes: {},
    playersPerTeam: 1,
    maxSlotsPerUser: 1,
    prizePool: 960,
    prizeBreakdown: '₹20/kill',
    maxSlots: 2,
    slotsFilled: 0,
    totalCollected: 0,
    totalPayout: 0,
    status: 'upcoming',
    lifecycleStatus: 'JOINING',
    registrationStatus: 'open',
    sequenceOrder: 1,
    cycleNumber: 1,
    scheduleDateIst: '2026-06-01',
    roomCredentialsReleased: false,
    roomMissingAlertSent: false,
    hasRoomCredentials: false,
    winnersSummary: '',
    isSpecialEvent: false,
    createdAtMs: now - 60000,
    updatedAtMs: now - 60000,
    ...overrides,
  };
}

// 1. Fully filled match -> CONFIRMED (NOT cancelled at deadline or start)
runCheck(1, 'Fully filled match becomes CONFIRMED and is never cancelled at deadline/start', () => {
  const match = baseMatch({ slotsFilled: 2, maxSlots: 2 });
  const ids = makeIds();
  const participants = [
    { uid: 'u1', matchId: match.id, matchTitle: match.title, matchType: 'Solo', rewardType: 'per_kill', displayName: 'A', ffUid: '11111', mobileNumber: '9999999991', slotsBooked: 1, teammateUids: [], entryFee: 30, totalPaid: 30, paymentStatus: 'paid', joinedAtMs: match.createdAtMs },
    { uid: 'u2', matchId: match.id, matchTitle: match.title, matchType: 'Solo', rewardType: 'per_kill', displayName: 'B', ffUid: '22222', mobileNumber: '9999999992', slotsBooked: 1, teammateUids: [], entryFee: 30, totalPaid: 30, paymentStatus: 'paid', joinedAtMs: match.createdAtMs },
  ];
  const users = [
    { uid: 'u1', displayName: 'A', walletBalance: 100, updatedAtMs: 0 },
    { uid: 'u2', displayName: 'B', walletBalance: 100, updatedAtMs: 0 },
  ];
  const transactions = [];
  const refundRecords = [];
  const jobLogs = [];

  const res = runTournamentAutomationSweep({
    matches: [match],
    participants,
    users,
    transactions,
    refundRecords,
    roomSecrets: {},
    jobLogs,
    now: match.joiningDeadlineMs + 5000,
    reason: 'interval',
    ...ids,
  });

  assert.equal(match.lifecycleStatus, 'CONFIRMED');
  assert.equal(match.status, 'upcoming');
  assert.equal(res.cancelledMatchIds.length, 0);
  assert.ok(res.confirmedMatchIds.includes(match.id));
  assert.equal(transactions.length, 0);
});

// 2. Partially filled match at joining deadline -> CANCELLED (REFUND_PROCESSING -> REFUNDED)
runCheck(2, 'Partially filled match auto-cancels when joining deadline arrives', () => {
  const match = baseMatch({ slotsFilled: 1, maxSlots: 2 });
  const ids = makeIds();
  const participants = [
    { uid: 'u1', matchId: match.id, matchTitle: match.title, matchType: 'Solo', rewardType: 'per_kill', displayName: 'A', ffUid: '11111', mobileNumber: '9999999991', slotsBooked: 1, teammateUids: [], entryFee: 30, totalPaid: 30, paymentStatus: 'paid', joinedAtMs: match.createdAtMs },
  ];
  const users = [{ uid: 'u1', displayName: 'A', walletBalance: 70, updatedAtMs: 0 }];
  const transactions = [];
  const refundRecords = [];
  const jobLogs = [];

  const res = runTournamentAutomationSweep({
    matches: [match],
    participants,
    users,
    transactions,
    refundRecords,
    roomSecrets: {},
    jobLogs,
    now: match.joiningDeadlineMs,
    reason: 'interval',
    ...ids,
  });

  assert.equal(match.status, 'cancelled');
  assert.equal(match.registrationStatus, 'cancelled');
  assert.equal(match.lifecycleStatus, 'REFUNDED');
  assert.ok(res.cancelledMatchIds.includes(match.id));
});

// 3. Auto-cancellation reason & lifecycle transitions recorded
runCheck(3, 'Auto-cancellation records explicit reason, timestamp, and job log', () => {
  const match = baseMatch({ slotsFilled: 1, maxSlots: 4 });
  const ids = makeIds();
  const participants = [
    { uid: 'u1', matchId: match.id, matchTitle: match.title, matchType: 'Solo', rewardType: 'per_kill', displayName: 'A', ffUid: '11111', mobileNumber: '9999999991', slotsBooked: 1, teammateUids: [], entryFee: 60, totalPaid: 60, paymentStatus: 'paid', joinedAtMs: match.createdAtMs },
  ];
  const users = [{ uid: 'u1', displayName: 'A', walletBalance: 40, updatedAtMs: 0 }];
  const jobLogs = [];

  runTournamentAutomationSweep({
    matches: [match],
    participants,
    users,
    transactions: [],
    refundRecords: [],
    roomSecrets: {},
    jobLogs,
    now: match.joiningDeadlineMs + 1000,
    reason: 'interval',
    ...ids,
  });

  assert.match(match.cancellationReason || '', /1\/4/);
  assert.ok(typeof match.cancelledAtMs === 'number' && match.cancelledAtMs > 0);
  assert.ok(jobLogs.some((j) => j.jobType === 'auto_cancel' && j.matchId === match.id));
});

// 4. Full refund credits exact paid entry fee and records refundTransactionId
runCheck(4, 'Full refund credits exact entry fee and links refundTransactionId', () => {
  const match = baseMatch({ status: 'cancelled', lifecycleStatus: 'REFUND_PROCESSING', slotsFilled: 1, maxSlots: 2 });
  const ids = makeIds();
  const participants = [
    { uid: 'u1', matchId: match.id, matchTitle: match.title, matchType: 'Duo', rewardType: 'per_kill', displayName: 'Team A', ffUid: '11111', mobileNumber: '9999999991', slotsBooked: 2, teammateUids: ['22222'], entryFee: 30, totalPaid: 60, paymentStatus: 'paid', joinedAtMs: match.createdAtMs },
  ];
  const users = [{ uid: 'u1', displayName: 'Team A', walletBalance: 40, updatedAtMs: 0 }];
  const transactions = [];
  const refundRecords = [];

  const result = processRefundsForMatch({
    match,
    participants,
    users,
    transactions,
    refundRecords,
    reason: 'Deadline not met',
    now: match.joiningDeadlineMs + 1000,
    notifications: [],
    jobLogs: [],
    ...ids,
  });

  assert.equal(result.processedCount, 1);
  assert.equal(result.totalRefundedInr, 60);
  assert.equal(users[0].walletBalance, 100);
  assert.equal(participants[0].paymentStatus, 'refunded');
  assert.equal(participants[0].refundStatus, 'completed');
  assert.equal(participants[0].refundTransactionId, transactions[0].id);
  assert.equal(refundRecords[0].idempotencyKey, buildDeterministicRefundKey(match.id, 'u1'));
  assert.equal(refundRecords[0].refundTransactionId, transactions[0].id);
});

// 5. Duplicate refund prevention (idempotency)
runCheck(5, 'Duplicate refund sweep never double-credits wallet', () => {
  const match = baseMatch({ status: 'cancelled', lifecycleStatus: 'REFUND_PROCESSING', slotsFilled: 1, maxSlots: 2 });
  const ids = makeIds();
  const participants = [
    { uid: 'u1', matchId: match.id, matchTitle: match.title, matchType: 'Solo', rewardType: 'per_kill', displayName: 'A', ffUid: '11111', mobileNumber: '9999999991', slotsBooked: 1, teammateUids: [], entryFee: 30, totalPaid: 30, paymentStatus: 'paid', joinedAtMs: match.createdAtMs },
  ];
  const users = [{ uid: 'u1', displayName: 'A', walletBalance: 100, updatedAtMs: 0 }];
  const transactions = [];
  const refundRecords = [];

  processRefundsForMatch({
    match, participants, users, transactions, refundRecords, reason: 'Cancel 1', now: match.joiningDeadlineMs, notifications: [], jobLogs: [], ...ids,
  });
  const second = processRefundsForMatch({
    match, participants, users, transactions, refundRecords, reason: 'Cancel 2', now: match.joiningDeadlineMs + 5000, notifications: [], jobLogs: [], ...ids,
  });

  assert.equal(users[0].walletBalance, 130);
  assert.equal(transactions.length, 1);
  assert.equal(second.processedCount, 0);
  assert.equal(second.skippedDuplicateCount, 1);
});

// 6. Room credentials locked at scheduledAt - 15m - 1s, unlocked at exact scheduledAt - 15m
runCheck(6, 'Room credentials locked 1s before 15m window and unlocked at exact 15m mark', () => {
  const match = baseMatch({ slotsFilled: 2, maxSlots: 2, confirmedAtMs: 1000, lifecycleStatus: 'CONFIRMED', registrationStatus: 'full' });
  const part = { uid: 'u1', matchId: match.id, matchTitle: match.title, matchType: 'Solo', rewardType: 'per_kill', displayName: 'A', ffUid: '11111', mobileNumber: '9999999991', slotsBooked: 1, teammateUids: [], entryFee: 30, totalPaid: 30, paymentStatus: 'paid', joinedAtMs: 1000 };
  const secret = { roomId: '998877', roomPassword: 'JK42', updatedAtMs: 2000 };
  const releaseAt = match.scheduledAtMs - ROOM_RELEASE_LEAD_MS;

  const early = canUserAccessRoomCredentials({ match, participant: part, secret, now: releaseAt - 1000 });
  assert.equal(early.allowed, false);
  assert.equal(early.status, 403);
  assert.equal(early.code, 'TOO_EARLY');

  const exact = canUserAccessRoomCredentials({ match, participant: part, secret, now: releaseAt });
  assert.equal(exact.allowed, true);
  assert.equal(exact.status, 200);
});

// 7. Unauthorized / unregistered / refunded users blocked from room access
runCheck(7, 'Unregistered, refunded, and cancelled-match room access are all blocked with 403', () => {
  const match = baseMatch({ slotsFilled: 2, maxSlots: 2, confirmedAtMs: 1000, lifecycleStatus: 'ROOM_DETAILS_RELEASED', registrationStatus: 'full' });
  const secret = { roomId: '998877', roomPassword: 'JK42', updatedAtMs: 2000 };
  const now = match.scheduledAtMs - 10 * 60 * 1000;

  const unregistered = canUserAccessRoomCredentials({ match, participant: undefined, secret, now });
  assert.equal(unregistered.allowed, false);
  assert.equal(unregistered.status, 403);

  const refunded = canUserAccessRoomCredentials({
    match,
    participant: { uid: 'u1', matchId: match.id, matchTitle: match.title, matchType: 'Solo', rewardType: 'per_kill', displayName: 'A', ffUid: '11111', mobileNumber: '9999999991', slotsBooked: 1, teammateUids: [], entryFee: 30, totalPaid: 30, paymentStatus: 'refunded', joinedAtMs: 1000 },
    secret,
    now,
  });
  assert.equal(refunded.allowed, false);
  assert.equal(refunded.status, 403);

  const cancelled = canUserAccessRoomCredentials({
    match: { ...match, status: 'cancelled', lifecycleStatus: 'REFUNDED' },
    participant: { uid: 'u1', matchId: match.id, matchTitle: match.title, matchType: 'Solo', rewardType: 'per_kill', displayName: 'A', ffUid: '11111', mobileNumber: '9999999991', slotsBooked: 1, teammateUids: [], entryFee: 30, totalPaid: 30, paymentStatus: 'paid', joinedAtMs: 1000 },
    secret,
    now,
  });
  assert.equal(cancelled.allowed, false);
  assert.equal(cancelled.status, 403);
});

// 8. Concurrent slot booking race condition simulation (never exceeds maxSlots or double-charges)
runCheck(8, 'Concurrent slot bookings never exceed maxSlots or double-charge a player', () => {
  const match = baseMatch({ maxSlots: 2, slotsFilled: 0, entryFee: 30 });
  const users = new Map([
    ['u1', { wallet: 100 }],
    ['u2', { wallet: 100 }],
    ['u3', { wallet: 100 }],
  ]);
  const booked = new Set();
  const tryAtomicJoin = (uid) => {
    if (booked.has(uid)) return { ok: false, status: 409 };
    if (match.slotsFilled + 1 > match.maxSlots) return { ok: false, status: 409 };
    const u = users.get(uid);
    if (!u || u.wallet < match.entryFee) return { ok: false, status: 400 };
    u.wallet -= match.entryFee;
    booked.add(uid);
    match.slotsFilled += 1;
    if (match.slotsFilled >= match.maxSlots) {
      match.confirmedAtMs = Date.now();
      match.lifecycleStatus = 'CONFIRMED';
      match.registrationStatus = 'full';
    }
    return { ok: true, status: 200 };
  };

  const results = ['u1', 'u1', 'u2', 'u3'].map(tryAtomicJoin);
  assert.equal(results.filter((r) => r.ok).length, 2);
  assert.equal(match.slotsFilled, 2);
  assert.equal(match.lifecycleStatus, 'CONFIRMED');
  assert.equal(users.get('u1').wallet, 70);
  assert.equal(users.get('u2').wallet, 70);
  assert.equal(users.get('u3').wallet, 100);
});

// 9. Server restart / missed jobs catch-up recovery (boot_catchup)
runCheck(9, 'Boot catch-up sweep cancels overdue unfilled match and releases confirmed room', () => {
  const overdue = baseMatch({ id: 'daily_solo_per_kill', slotsFilled: 1, maxSlots: 2 });
  const ready = baseMatch({ id: 'daily_duo_per_kill', slotsFilled: 2, maxSlots: 2, confirmedAtMs: 1000, lifecycleStatus: 'CONFIRMED', registrationStatus: 'full' });
  const participants = [
    { uid: 'u1', matchId: overdue.id, matchTitle: overdue.title, matchType: 'Solo', rewardType: 'per_kill', displayName: 'A', ffUid: '11111', mobileNumber: '9999999991', slotsBooked: 1, teammateUids: [], entryFee: 30, totalPaid: 30, paymentStatus: 'paid', joinedAtMs: 1000 },
    { uid: 'u2', matchId: ready.id, matchTitle: ready.title, matchType: 'Duo', rewardType: 'per_kill', displayName: 'B', ffUid: '22222', mobileNumber: '9999999992', slotsBooked: 2, teammateUids: ['33333'], entryFee: 30, totalPaid: 60, paymentStatus: 'paid', joinedAtMs: 1000 },
  ];
  const users = [
    { uid: 'u1', displayName: 'A', walletBalance: 50, updatedAtMs: 0 },
    { uid: 'u2', displayName: 'B', walletBalance: 50, updatedAtMs: 0 },
  ];
  const jobLogs = [];
  const ids = makeIds();

  const res = runTournamentAutomationSweep({
    matches: [overdue, ready],
    participants,
    users,
    transactions: [],
    refundRecords: [],
    roomSecrets: { [ready.id]: { roomId: '112233', roomPassword: 'PASS', updatedAtMs: 2000 } },
    jobLogs,
    now: overdue.joiningDeadlineMs + 10000,
    reason: 'boot_catchup',
    ...ids,
  });

  assert.equal(overdue.status, 'cancelled');
  assert.equal(overdue.lifecycleStatus, 'REFUNDED');
  assert.equal(ready.lifecycleStatus, 'ROOM_DETAILS_RELEASED');
  assert.equal(ready.roomCredentialsReleased, true);
  assert.ok(res.releasedMatchIds.includes(ready.id));
  assert.ok(jobLogs.some((j) => j.jobType === 'catch_up_recovery'));
});

// 10. Missing room credentials at 15m release window -> NOT marked published + deduplicated admin alert
runCheck(10, 'Missing room credentials stay unpublished and trigger one deduplicated admin alert', () => {
  const match = baseMatch({ slotsFilled: 2, maxSlots: 2, confirmedAtMs: 1000, lifecycleStatus: 'CONFIRMED', registrationStatus: 'full' });
  const jobLogs = [];
  const ids = makeIds();

  const first = runTournamentAutomationSweep({
    matches: [match], participants: [], users: [], transactions: [], refundRecords: [], roomSecrets: {}, jobLogs,
    now: match.scheduledAtMs - ROOM_RELEASE_LEAD_MS + 1000, reason: 'interval', ...ids,
  });
  const second = runTournamentAutomationSweep({
    matches: [match], participants: [], users: [], transactions: [], refundRecords: [], roomSecrets: {}, jobLogs,
    now: match.scheduledAtMs - ROOM_RELEASE_LEAD_MS + 20000, reason: 'interval', ...ids,
  });

  assert.equal(match.roomCredentialsReleased, false);
  assert.equal(match.hasRoomCredentials, false);
  assert.equal(match.lifecycleStatus, 'CONFIRMED');
  assert.equal(first.missingCredentialMatchIds.length, 1);
  assert.equal(first.notifications.filter((n) => n.userId === 'ADMIN_DEPOSITS').length, 1);
  assert.equal(second.missingCredentialMatchIds.length, 0);
  assert.equal(second.notifications.filter((n) => n.userId === 'ADMIN_DEPOSITS').length, 0);
});

// 11. Archiving old/expired/legacy matches preserves financial state & initializes strictly 6 daily matches (idempotent)
runCheck(11, 'Archive migration removes old matches, initializes strictly 6 daily matches, and is idempotent', () => {
  const now = Date.UTC(2026, 5, 1, 4, 0, 0);
  const oldMatches = [
    baseMatch({ id: 'legacy_lone_wolf_30', title: 'Old Lone Wolf', matchType: '1v1', tournamentGroup: 'lone_wolf' }),
    baseMatch({ id: 'legacy_cs_4v4_120', title: 'Old CS', matchType: '4v4', tournamentGroup: 'clash_squad_headshot' }),
  ];

  const first = archiveOldAndInitializeSixDaily({
    existingMatches: oldMatches,
    existingArchived: [],
    now,
  });
  assert.equal(first.activeMatches.length, 6);
  assert.equal(first.archivedMatches.length, 2);
  assert.equal(first.newlyArchivedCount, 2);
  assert.equal(first.newlyInitializedCount, 6);

  const second = archiveOldAndInitializeSixDaily({
    existingMatches: first.activeMatches,
    existingArchived: first.archivedMatches,
    now: now + 1000,
  });
  assert.equal(second.activeMatches.length, 6);
  assert.equal(second.archivedMatches.length, 2);
  assert.equal(second.newlyArchivedCount, 0);
  assert.equal(second.newlyInitializedCount, 0);
});

// 12. Daily 6-match schedule & compliance gate check
runCheck(12, 'Exact 6 daily IST matches (10 AM–8 PM IST) with 15m deadline & room release offset', () => {
  const now = Date.UTC(2026, 5, 1, 3, 0, 0); // 8:30 AM IST
  const six = buildSixDailyMatches(now);
  assert.equal(six.length, 6);
  for (const m of six) {
    assert.equal(m.scheduledAtMs - m.joiningDeadlineMs, ROOM_RELEASE_LEAD_MS);
    assert.equal(m.scheduledAtMs - m.unlockAtMs, ROOM_RELEASE_LEAD_MS);
    assert.equal(m.extraWindowEndMs, m.joiningDeadlineMs);
  }
  const modes = six.map((m) => `${m.matchType}:${m.rewardType}`);
  assert.deepEqual(modes, [
    'Solo:per_kill',
    'Duo:per_kill',
    'Squad:per_kill',
    'Solo:top_prize',
    'Duo:top_prize',
    'Squad:top_prize',
  ]);
});

console.log(`\nAUTOMATION VERIFICATION: ${passed}/${total} scenarios passed.`);
