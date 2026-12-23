import {
  ACTIVE_PRESET_IDS,
  BURMUNDA_PRESETS,
  ROOM_RELEASE_LEAD_MS,
  DEFAULT_JOINING_DEADLINE_OFFSET_MINUTES,
} from './burmundaConfig.ts';
import {
  DEFAULT_TIMETABLE_SLOTS,
  getIstDateKey,
  getNextIstSlotEpochMs,
} from './timetableConfig.ts';
import {
  getEffectiveJoiningDeadlineMs,
  getEffectiveRoomReleaseMs,
  isMatchConfirmedState,
  reconcileSequentialLocks,
  sortChronologicalIds,
  type SequentialMatchLike,
} from './sequentialEngine.ts';
import type {
  AutomationJobLog,
  MatchLifecycleStatus,
  MatchType,
  PrizeDisplayMode,
  RefundRecord,
  RefundStatus,
  RewardType,
  TimetableSlot,
  TournamentGroup,
} from '../types/index.ts';

export interface AutomatableMatch extends SequentialMatchLike {
  title: string;
  tournamentGroup: TournamentGroup;
  matchType: MatchType;
  rewardType: RewardType;
  prizeMode?: PrizeDisplayMode;
  winnerPerPlayer?: number;
  rulesNote?: string;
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
  archivedReason?: string;
  archivedAtMs?: number;
  customImageUrl?: string;
}

export interface AutomatableParticipant {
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
  refundStatus?: RefundStatus;
  refundTransactionId?: string;
  refundedAtMs?: number;
  joinedAtMs: number;
}

export interface StoredRoomSecretEntry {
  roomId: string;
  roomPassword: string;
  updatedAtMs: number;
  updatedBy?: string;
}

export interface AutomatableUser {
  uid: string;
  displayName: string;
  walletBalance: number;
  updatedAtMs: number;
}

export interface AutomatableTransaction {
  id: string;
  userId: string;
  userName: string;
  type: 'deposit' | 'spend' | 'win' | 'withdraw' | 'refund' | 'admin_adjust' | 'referral';
  amount: number;
  status: 'pending' | 'completed' | 'rejected';
  description: string;
  referenceId?: string;
  idempotencyKey?: string;
  createdAtMs: number;
}

export interface AutomationNotification {
  userId: string;
  title: string;
  message: string;
  category: 'match' | 'wallet' | 'room' | 'system';
}

export function buildSixDailyMatches(
  now: number,
  timetable: TimetableSlot[] = DEFAULT_TIMETABLE_SLOTS,
  options: { useNextUpcomingOccurrence?: boolean } = {}
): AutomatableMatch[] {
  const useNext = options.useNextUpcomingOccurrence ?? true;
  const slotByMatchId = new Map(timetable.map((s) => [s.matchId, s]));
  const deadlineOffsetMs = DEFAULT_JOINING_DEADLINE_OFFSET_MINUTES * 60 * 1000;

  const raw: AutomatableMatch[] = BURMUNDA_PRESETS.map((preset, idx) => {
    const slot = slotByMatchId.get(preset.id) || timetable[idx] || DEFAULT_TIMETABLE_SLOTS[idx];
    const startMin = slot ? slot.startMinutesIst : preset.startMinutesIst;
    const schedMs = useNext
      ? // Roll to tomorrow's fixed IST slot only if today's joining deadline has already passed
        getNextIstSlotEpochMs(now, startMin, -(preset.joiningDeadlineOffsetMinutes * 60 * 1000 + 1000))
      : getNextIstSlotEpochMs(now, startMin, 24 * 60 * 60 * 1000);
    const joiningDeadlineMs = schedMs - deadlineOffsetMs;
    const unlockAtMs = schedMs - ROOM_RELEASE_LEAD_MS;
    const scheduleDateIst = getIstDateKey(schedMs);

    return {
      id: preset.id,
      title: preset.title,
      tournamentGroup: preset.tournamentGroup,
      matchType: preset.matchType,
      rewardType: preset.rewardType,
      prizeMode: preset.prizeMode,
      winnerPerPlayer: preset.winnerPerPlayer,
      rulesNote: preset.rulesNote,
      mapName: preset.mapName,
      scheduledAtMs: schedMs,
      joiningDeadlineMs,
      unlockAtMs,
      extraWindowEndMs: joiningDeadlineMs,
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
      lifecycleStatus: 'JOINING',
      registrationStatus: 'open',
      sequenceOrder: idx + 1,
      cycleNumber: 1,
      scheduleDateIst,
      roomCredentialsReleased: false,
      roomMissingAlertSent: false,
      recoveryResolved: false,
      unlockedAtMs: now,
      hasRoomCredentials: false,
      winnersSummary: '',
      isSpecialEvent: false,
      createdAtMs: now,
      updatedAtMs: now,
    };
  });

  return sortChronologicalIds(reconcileSequentialLocks(raw, { now }));
}

export function archiveOldAndInitializeSixDaily<T extends AutomatableMatch>(params: {
  existingMatches: T[];
  existingArchived: T[];
  now: number;
  timetable?: TimetableSlot[];
  forceArchiveCompletedOrCancelled?: boolean;
}): {
  activeMatches: T[];
  archivedMatches: T[];
  newlyArchivedCount: number;
  newlyInitializedCount: number;
} {
  const { existingMatches, existingArchived, now, timetable = DEFAULT_TIMETABLE_SLOTS } = params;
  const archivedById = new Map<string, T>();
  for (const a of existingArchived) {
    archivedById.set(a.id, a);
  }

  const keptActive: T[] = [];
  let newlyArchivedCount = 0;

  for (const m of existingMatches) {
    const isActiveDaily = ACTIVE_PRESET_IDS.has(m.id);
    const isExpiredOld =
      !isActiveDaily ||
      Boolean(m.isHidden) ||
      (Boolean(params.forceArchiveCompletedOrCancelled) &&
        (m.status === 'cancelled' || m.status === 'completed'));

    if (isExpiredOld) {
      if (!archivedById.has(`${m.id}__arch_${m.createdAtMs || 0}`) && !archivedById.has(m.id)) {
        const archiveKey = archivedById.has(m.id) ? `${m.id}__arch_${now}` : m.id;
        archivedById.set(archiveKey, {
          ...m,
          isHidden: true,
          archivedAtMs: m.archivedAtMs || now,
          archivedReason:
            m.archivedReason ||
            'Archived legacy/expired match during 2-match Clash Squad custom schedule upgrade. Financial & participant records preserved.',
          updatedAtMs: now,
        });
        newlyArchivedCount += 1;
      }
      continue;
    }

    // Active daily match — ensure required timestamps & fields are normalized
    const normalized: T = {
      ...m,
      joiningDeadlineMs: getEffectiveJoiningDeadlineMs(m),
      unlockAtMs: getEffectiveRoomReleaseMs(m.scheduledAtMs),
      extraWindowEndMs: getEffectiveJoiningDeadlineMs(m),
      scheduleDateIst: m.scheduleDateIst || getIstDateKey(m.scheduledAtMs),
    };
    keptActive.push(normalized);
  }

  const keptIds = new Set(keptActive.map((m) => m.id));
  const seeded = buildSixDailyMatches(now, timetable, { useNextUpcomingOccurrence: true });
  let newlyInitializedCount = 0;

  for (const s of seeded) {
    if (!keptIds.has(s.id)) {
      keptActive.push(s as T);
      newlyInitializedCount += 1;
    }
  }

  // Strictly keep ONLY the active daily schedule matches in activeMatches
  const strictlyActive = sortChronologicalIds(
    reconcileSequentialLocks(
      keptActive.filter((m) => ACTIVE_PRESET_IDS.has(m.id)),
      { now }
    )
  );

  return {
    activeMatches: strictlyActive,
    archivedMatches: Array.from(archivedById.values()).sort(
      (a, b) => (b.archivedAtMs || b.updatedAtMs || 0) - (a.archivedAtMs || a.updatedAtMs || 0)
    ),
    newlyArchivedCount,
    newlyInitializedCount,
  };
}

/**
 * Refund-first atomic upgrade helper:
 * 1. Finds EVERY old/non-active match (including already-cancelled or hidden matches with unrefunded paid entries).
 * 2. Cancels non-completed old matches to permanently block new registrations.
 * 3. Credits 100% entry fee refunds to original players' wallets with deterministic tx idempotency keys
 *    (`refund_${matchId}_${uid}`). Never marks a refund completed unless the wallet credit & tx succeed.
 * 4. Archives old matches safely (preserving all participant & financial history).
 * 5. Publishes strictly the 2 new active matches (8 PM Clash Squad Duo Custom, 9 PM Clash Squad 4v4 Custom).
 */
export function cancelRefundAndArchiveOldMatches<T extends AutomatableMatch>(params: {
  existingMatches: T[];
  existingArchived: T[];
  participants: AutomatableParticipant[];
  users: AutomatableUser[];
  transactions: AutomatableTransaction[];
  refundRecords: RefundRecord[];
  jobLogs: AutomationJobLog[];
  now: number;
  timetable?: TimetableSlot[];
  makeTxId: () => string;
  makeRefundId: () => string;
  makeJobId: () => string;
  cancelReason?: string;
}): {
  activeMatches: T[];
  archivedMatches: T[];
  newlyArchivedCount: number;
  newlyInitializedCount: number;
  refundedParticipantsCount: number;
  skippedDuplicateRefundsCount: number;
  failedRefundsCount: number;
  totalRefundedInr: number;
  usersChanged: boolean;
  financeChanged: boolean;
  notifications: AutomationNotification[];
} {
  const {
    existingMatches,
    existingArchived,
    participants,
    users,
    transactions,
    refundRecords,
    jobLogs,
    now,
    timetable = DEFAULT_TIMETABLE_SLOTS,
    makeTxId,
    makeRefundId,
    makeJobId,
    cancelReason = 'Replaced by updated 2-match Clash Squad custom schedule (8 PM Duo Custom, 9 PM 4v4 Custom)',
  } = params;

  const notifications: AutomationNotification[] = [];
  let refundedParticipantsCount = 0;
  let skippedDuplicateRefundsCount = 0;
  let failedRefundsCount = 0;
  let totalRefundedInr = 0;
  let usersChanged = false;
  let financeChanged = false;

  // Step 1: Identify & refund EVERY non-completed old match BEFORE archiving/removing from active list
  const oldTargets = new Map<string, AutomatableMatch>();
  for (const m of existingMatches) {
    if (!ACTIVE_PRESET_IDS.has(m.id) || Boolean(m.isHidden)) {
      oldTargets.set(m.id, m);
    }
  }
  // Also catch any archived non-active match that still has paid unrefunded participants
  for (const a of existingArchived) {
    if (!ACTIVE_PRESET_IDS.has(a.id) && !oldTargets.has(a.id) && a.status !== 'completed') {
      const hasPaid = participants.some((p) => p.matchId === a.id && p.paymentStatus === 'paid');
      if (hasPaid) {
        oldTargets.set(a.id, a);
      }
    }
  }

  for (const oldMatch of oldTargets.values()) {
    if (oldMatch.status === 'completed') {
      continue; // Completed matches already played & settled; preserve history untouched
    }

    const matchParts = participants.filter((p) => p.matchId === oldMatch.id);
    const hasPaidOrFailed = matchParts.some(
      (p) => p.paymentStatus === 'paid' || p.refundStatus === 'failed' || p.refundStatus === 'processing'
    );

    if (oldMatch.status !== 'cancelled') {
      oldMatch.status = 'cancelled';
      oldMatch.registrationStatus = 'cancelled';
      oldMatch.cancelledAtMs = oldMatch.cancelledAtMs || now;
      oldMatch.cancellationReason = oldMatch.cancellationReason || cancelReason;
      oldMatch.lifecycleStatus = hasPaidOrFailed ? 'REFUND_PROCESSING' : 'CANCELLED';
      oldMatch.refundStatus = hasPaidOrFailed ? 'processing' : oldMatch.refundStatus;
      oldMatch.updatedAtMs = now;
    }

    if (matchParts.length > 0 && hasPaidOrFailed) {
      const rOut = processRefundsForMatch({
        match: oldMatch,
        participants,
        users,
        transactions,
        refundRecords,
        reason: oldMatch.cancellationReason || cancelReason,
        now,
        makeTxId,
        makeRefundId,
        notifications,
        jobLogs,
        makeJobId,
      });
      refundedParticipantsCount += rOut.processedCount;
      skippedDuplicateRefundsCount += rOut.skippedDuplicateCount;
      failedRefundsCount += rOut.failedCount;
      totalRefundedInr += rOut.totalRefundedInr;
      if (rOut.mutatedUsers) usersChanged = true;
      if (rOut.mutatedFinance) financeChanged = true;
    }
  }

  // Step 2: Archive old matches safely and initialize strictly the 3 new active matches
  const migrated = archiveOldAndInitializeSixDaily({
    existingMatches,
    existingArchived,
    now,
    timetable,
  });

  if (
    migrated.newlyArchivedCount > 0 ||
    migrated.newlyInitializedCount > 0 ||
    refundedParticipantsCount > 0 ||
    failedRefundsCount > 0
  ) {
    jobLogs.unshift({
      id: makeJobId(),
      jobType: 'archive_migration',
      status: failedRefundsCount > 0 ? 'warning' : 'succeeded',
      message: `2-match CS upgrade: archived=${migrated.newlyArchivedCount}, initialized=${migrated.newlyInitializedCount}, refunded=${refundedParticipantsCount} (₹${totalRefundedInr}), skippedDup=${skippedDuplicateRefundsCount}, failed=${failedRefundsCount}`,
      error:
        failedRefundsCount > 0
          ? `${failedRefundsCount} old-match refund(s) failed and require retry.`
          : undefined,
      executedAtMs: now,
    });
  }

  return {
    ...migrated,
    refundedParticipantsCount,
    skippedDuplicateRefundsCount,
    failedRefundsCount,
    totalRefundedInr,
    usersChanged,
    financeChanged,
    notifications,
  };
}

export function buildDeterministicRefundKey(matchId: string, uid: string): string {
  return `refund_${matchId}_${uid}`;
}

export function processRefundsForMatch(params: {
  match: AutomatableMatch;
  participants: AutomatableParticipant[];
  users: AutomatableUser[];
  transactions: AutomatableTransaction[];
  refundRecords: RefundRecord[];
  reason: string;
  now: number;
  makeTxId: () => string;
  makeRefundId: () => string;
  notifications: AutomationNotification[];
  jobLogs: AutomationJobLog[];
  makeJobId: () => string;
  onlyRetryFailed?: boolean;
}): {
  processedCount: number;
  skippedDuplicateCount: number;
  failedCount: number;
  allCompleted: boolean;
  totalRefundedInr: number;
  mutatedFinance: boolean;
  mutatedUsers: boolean;
} {
  const {
    match,
    participants,
    users,
    transactions,
    refundRecords,
    reason,
    now,
    makeTxId,
    makeRefundId,
    notifications,
    jobLogs,
    makeJobId,
    onlyRetryFailed = false,
  } = params;

  const matchParticipants = participants.filter((p) => p.matchId === match.id);
  let processedCount = 0;
  let skippedDuplicateCount = 0;
  let failedCount = 0;
  let totalRefundedInr = 0;
  let mutatedFinance = false;
  let mutatedUsers = false;

  for (const p of matchParticipants) {
    const idempotencyKey = buildDeterministicRefundKey(match.id, p.uid);
    const amount = Math.max(0, Math.round(p.totalPaid ?? p.entryFee ?? 0));

    let record = refundRecords.find((r) => r.idempotencyKey === idempotencyKey);

    // Hard idempotency check: never refund the same transaction twice!
    const existingRefundTx = transactions.find(
      (tx) =>
        tx.type === 'refund' &&
        tx.status === 'completed' &&
        (tx.idempotencyKey === idempotencyKey ||
          (tx.userId === p.uid && tx.referenceId === match.id))
    );

    if (
      (record && record.status === 'completed') ||
      existingRefundTx ||
      (p.paymentStatus === 'refunded' && p.refundStatus === 'completed')
    ) {
      if (!record && existingRefundTx) {
        refundRecords.unshift({
          id: makeRefundId(),
          idempotencyKey,
          matchId: match.id,
          matchTitle: match.title,
          uid: p.uid,
          userName: p.displayName,
          amount,
          status: 'completed',
          reason,
          refundTransactionId: existingRefundTx.id,
          attempts: 1,
          createdAtMs: now,
          updatedAtMs: now,
          completedAtMs: existingRefundTx.createdAtMs || now,
        });
        mutatedFinance = true;
      }
      if (record && existingRefundTx && !record.refundTransactionId) {
        record.refundTransactionId = existingRefundTx.id;
        record.status = 'completed';
        record.completedAtMs = record.completedAtMs || existingRefundTx.createdAtMs || now;
        record.updatedAtMs = now;
        mutatedFinance = true;
      }
      p.paymentStatus = 'refunded';
      p.refundStatus = 'completed';
      p.refundTransactionId = p.refundTransactionId || existingRefundTx?.id || record?.refundTransactionId;
      p.refundedAtMs = p.refundedAtMs || record?.completedAtMs || now;
      skippedDuplicateCount += 1;
      continue;
    }

    if (onlyRetryFailed && record && record.status !== 'failed') {
      continue;
    }

    if (!record) {
      record = {
        id: makeRefundId(),
        idempotencyKey,
        matchId: match.id,
        matchTitle: match.title,
        uid: p.uid,
        userName: p.displayName,
        amount,
        status: 'processing',
        reason,
        attempts: 0,
        createdAtMs: now,
        updatedAtMs: now,
      };
      refundRecords.unshift(record);
      mutatedFinance = true;
    } else {
      record.status = 'processing';
      record.updatedAtMs = now;
      mutatedFinance = true;
    }

    record.attempts += 1;
    p.refundStatus = 'processing';

    if (amount <= 0) {
      record.status = 'completed';
      record.completedAtMs = now;
      record.updatedAtMs = now;
      p.paymentStatus = 'refunded';
      p.refundStatus = 'completed';
      p.refundedAtMs = now;
      processedCount += 1;
      continue;
    }

    const userIdx = users.findIndex((u) => u.uid === p.uid);
    if (userIdx === -1) {
      record.status = 'failed';
      record.lastError = `Player account ${p.uid} not found for wallet credit.`;
      record.updatedAtMs = now;
      p.refundStatus = 'failed';
      failedCount += 1;
      jobLogs.unshift({
        id: makeJobId(),
        jobType: 'refund_process',
        matchId: match.id,
        status: 'failed',
        message: `Refund failed for ${p.displayName} (${p.uid}) in ${match.title}`,
        error: record.lastError,
        executedAtMs: now,
      });
      continue;
    }

    const txId = makeTxId();
    users[userIdx].walletBalance = Math.max(
      0,
      Math.round((users[userIdx].walletBalance || 0) + amount)
    );
    users[userIdx].updatedAtMs = now;
    mutatedUsers = true;

    transactions.unshift({
      id: txId,
      userId: p.uid,
      userName: users[userIdx].displayName || p.displayName,
      type: 'refund',
      amount,
      status: 'completed',
      description: `Auto-Refund: ${match.title} — ${reason}`,
      referenceId: match.id,
      idempotencyKey,
      createdAtMs: now,
    });
    mutatedFinance = true;

    record.status = 'completed';
    record.refundTransactionId = txId;
    record.lastError = undefined;
    record.completedAtMs = now;
    record.updatedAtMs = now;

    p.paymentStatus = 'refunded';
    p.refundStatus = 'completed';
    p.refundTransactionId = txId;
    p.refundedAtMs = now;

    processedCount += 1;
    totalRefundedInr += amount;

    notifications.push({
      userId: p.uid,
      title: `Match Cancelled — ₹${amount} Refunded`,
      message: `${match.title} was cancelled (${reason}). Full entry fee ₹${amount} refunded to your wallet (Tx: ${txId}).`,
      category: 'wallet',
    });
  }

  const allMatchRefunds = refundRecords.filter((r) => r.matchId === match.id);
  const hasFailed = failedCount > 0 || allMatchRefunds.some((r) => r.status === 'failed');
  const hasPending = allMatchRefunds.some(
    (r) => r.status === 'pending' || r.status === 'processing'
  );
  const allCompleted = !hasFailed && !hasPending;

  match.refundStatus = hasFailed ? 'failed' : allCompleted ? 'completed' : 'processing';
  match.lifecycleStatus = allCompleted ? 'REFUNDED' : 'REFUND_PROCESSING';
  match.updatedAtMs = now;

  if (processedCount > 0 || failedCount > 0) {
    jobLogs.unshift({
      id: makeJobId(),
      jobType: 'refund_process',
      matchId: match.id,
      status: failedCount > 0 ? 'failed' : 'succeeded',
      message: `Refund sweep for ${match.title}: processed=${processedCount}, skipped=${skippedDuplicateCount}, failed=${failedCount}, total=₹${totalRefundedInr}`,
      error: failedCount > 0 ? `${failedCount} refund(s) failed and await retry.` : undefined,
      executedAtMs: now,
    });
  }

  return {
    processedCount,
    skippedDuplicateCount,
    failedCount,
    allCompleted,
    totalRefundedInr,
    mutatedFinance,
    mutatedUsers,
  };
}

export function runTournamentAutomationSweep(params: {
  matches: AutomatableMatch[];
  participants: AutomatableParticipant[];
  users: AutomatableUser[];
  transactions: AutomatableTransaction[];
  refundRecords: RefundRecord[];
  roomSecrets: Record<string, StoredRoomSecretEntry>;
  jobLogs: AutomationJobLog[];
  now: number;
  reason?: 'boot_catchup' | 'interval' | 'manual';
  makeTxId: () => string;
  makeRefundId: () => string;
  makeJobId: () => string;
}): {
  notifications: AutomationNotification[];
  matchesChanged: boolean;
  usersChanged: boolean;
  financeChanged: boolean;
  cancelledMatchIds: string[];
  releasedMatchIds: string[];
  missingCredentialMatchIds: string[];
  confirmedMatchIds: string[];
} {
  const {
    matches,
    participants,
    users,
    transactions,
    refundRecords,
    roomSecrets,
    jobLogs,
    now,
    reason = 'interval',
    makeTxId,
    makeRefundId,
    makeJobId,
  } = params;

  const notifications: AutomationNotification[] = [];
  let matchesChanged = false;
  let usersChanged = false;
  let financeChanged = false;
  const cancelledMatchIds: string[] = [];
  const releasedMatchIds: string[] = [];
  const missingCredentialMatchIds: string[] = [];
  const confirmedMatchIds: string[] = [];

  for (const m of matches) {
    if (m.isHidden || m.status === 'completed') continue;

    const deadlineMs = getEffectiveJoiningDeadlineMs(m);
    const releaseMs = getEffectiveRoomReleaseMs(m.scheduledAtMs);
    m.joiningDeadlineMs = deadlineMs;
    m.unlockAtMs = releaseMs;
    m.extraWindowEndMs = deadlineMs;

    // 1. Continue pending/processing refunds for already cancelled matches (restart recovery)
    if (
      m.status === 'cancelled' &&
      (m.lifecycleStatus === 'REFUND_PROCESSING' ||
        m.lifecycleStatus === 'CANCELLED' ||
        m.refundStatus === 'pending' ||
        m.refundStatus === 'processing')
    ) {
      const hasUnrefunded = participants.some(
        (p) => p.matchId === m.id && p.paymentStatus === 'paid'
      );
      if (hasUnrefunded || m.lifecycleStatus === 'REFUND_PROCESSING') {
        const res = processRefundsForMatch({
          match: m,
          participants,
          users,
          transactions,
          refundRecords,
          reason: m.cancellationReason || 'Match cancelled automatically at joining deadline',
          now,
          makeTxId,
          makeRefundId,
          notifications,
          jobLogs,
          makeJobId,
        });
        matchesChanged = true;
        if (res.mutatedFinance) financeChanged = true;
        if (res.mutatedUsers) usersChanged = true;
      } else if (m.lifecycleStatus !== 'REFUNDED') {
        m.lifecycleStatus = 'REFUNDED';
        m.refundStatus = 'completed';
        m.updatedAtMs = now;
        matchesChanged = true;
      }
      continue;
    }

    if (m.status === 'cancelled') continue;

    // 2. Ensure fully filled upcoming matches are CONFIRMED (never cancel a confirmed match!)
    if (m.status === 'upcoming' && m.slotsFilled >= m.maxSlots && !m.confirmedAtMs) {
      m.confirmedAtMs = now;
      m.registrationStatus = 'full';
      m.lifecycleStatus = 'CONFIRMED';
      m.updatedAtMs = now;
      matchesChanged = true;
      confirmedMatchIds.push(m.id);

      const paidParts = participants.filter(
        (p) => p.matchId === m.id && p.paymentStatus === 'paid'
      );
      for (const p of paidParts) {
        notifications.push({
          userId: p.uid,
          title: `Match Confirmed: ${m.title}`,
          message: `All ${m.maxSlots} slots are filled! Your match is CONFIRMED. Room ID & Password unlock 15 minutes before start.`,
          category: 'match',
        });
      }
    }

    const confirmed = isMatchConfirmedState(m);

    // 3. Auto-cancel partially filled matches once joining deadline is reached
    if (m.status === 'upcoming' && !confirmed && now >= deadlineMs) {
      const cancelReason = `Minimum slot capacity not met by joining deadline (${m.slotsFilled}/${m.maxSlots} slots filled)`;
      m.status = 'cancelled';
      m.registrationStatus = 'cancelled';
      m.lifecycleStatus = 'REFUND_PROCESSING';
      m.cancelledAtMs = now;
      m.cancellationReason = cancelReason;
      m.refundStatus = 'processing';
      m.updatedAtMs = now;
      matchesChanged = true;
      cancelledMatchIds.push(m.id);

      jobLogs.unshift({
        id: makeJobId(),
        jobType: 'auto_cancel',
        matchId: m.id,
        status: 'succeeded',
        message: `Auto-cancelled ${m.title} (${m.slotsFilled}/${m.maxSlots}) at joining deadline [${reason}]`,
        executedAtMs: now,
      });

      const refundResult = processRefundsForMatch({
        match: m,
        participants,
        users,
        transactions,
        refundRecords,
        reason: cancelReason,
        now,
        makeTxId,
        makeRefundId,
        notifications,
        jobLogs,
        makeJobId,
      });
      if (refundResult.mutatedFinance) financeChanged = true;
      if (refundResult.mutatedUsers) usersChanged = true;

      // Notify participants if any had 0-fee entry so they still see cancellation
      for (const p of participants.filter((pt) => pt.matchId === m.id)) {
        if ((p.totalPaid ?? p.entryFee ?? 0) === 0) {
          notifications.push({
            userId: p.uid,
            title: `Match Cancelled: ${m.title}`,
            message: `${m.title} was cancelled (${cancelReason}).`,
            category: 'match',
          });
        }
      }
      continue;
    }

    // 4. Exact 15-minute Room Credential Release for CONFIRMED matches
    if (confirmed && now >= releaseMs && !m.roomCredentialsReleased) {
      const secret = roomSecrets[m.id];
      const hasValidSecret = Boolean(
        secret && secret.roomId?.trim() && secret.roomPassword?.trim()
      );
      if (hasValidSecret) {
        m.hasRoomCredentials = true;
        m.roomCredentialsReleased = true;
        m.roomCredentialsReleasedAtMs = now;
        m.roomMissingAlertSent = false;
        if (m.status === 'upcoming') {
          m.lifecycleStatus = 'ROOM_DETAILS_RELEASED';
        }
        m.updatedAtMs = now;
        matchesChanged = true;
        releasedMatchIds.push(m.id);

        const confirmedParts = participants.filter(
          (p) => p.matchId === m.id && p.paymentStatus === 'paid'
        );
        for (const p of confirmedParts) {
          notifications.push({
            userId: p.uid,
            title: `Room Details Released: ${m.title}`,
            message: `Room ID & Password are now unlocked in My Rooms! Match starts in 15 minutes or less.`,
            category: 'room',
          });
        }

        jobLogs.unshift({
          id: makeJobId(),
          jobType: 'room_release',
          matchId: m.id,
          status: 'succeeded',
          message: `Released room credentials for ${m.title} to ${confirmedParts.length} confirmed player(s) [${reason}]`,
          executedAtMs: now,
        });
      } else if (!m.roomMissingAlertSent) {
        // Do NOT falsely mark credentials as published! Alert admin immediately.
        m.hasRoomCredentials = false;
        m.roomCredentialsReleased = false;
        m.roomMissingAlertSent = true;
        m.updatedAtMs = now;
        matchesChanged = true;
        missingCredentialMatchIds.push(m.id);

        notifications.push({
          userId: 'ADMIN_DEPOSITS',
          title: `URGENT: Missing Room Credentials — ${m.title}`,
          message: `${m.title} is confirmed and within 15 minutes of start, but Room ID & Password are not saved yet. Enter them now in Admin → Matches.`,
          category: 'room',
        });

        jobLogs.unshift({
          id: makeJobId(),
          jobType: 'room_missing_alert',
          matchId: m.id,
          status: 'warning',
          message: `Room credentials missing at 15-min release time for ${m.title}`,
          error: 'MISSING_ROOM_CREDENTIALS',
          executedAtMs: now,
        });
      }
    }
  }

  if (reason === 'boot_catchup' && (cancelledMatchIds.length > 0 || releasedMatchIds.length > 0 || missingCredentialMatchIds.length > 0)) {
    jobLogs.unshift({
      id: makeJobId(),
      jobType: 'catch_up_recovery',
      status: 'succeeded',
      message: `Startup catch-up recovery completed: cancelled=${cancelledMatchIds.length}, released=${releasedMatchIds.length}, missingCreds=${missingCredentialMatchIds.length}`,
      executedAtMs: now,
    });
  }

  if (jobLogs.length > 500) {
    jobLogs.length = 500;
  }

  return {
    notifications,
    matchesChanged,
    usersChanged,
    financeChanged,
    cancelledMatchIds,
    releasedMatchIds,
    missingCredentialMatchIds,
    confirmedMatchIds,
  };
}

export function canUserAccessRoomCredentials(params: {
  match: AutomatableMatch | undefined;
  participant: AutomatableParticipant | undefined;
  secret: StoredRoomSecretEntry | undefined;
  now: number;
}): {
  allowed: boolean;
  status: number;
  code: string;
  reason: string;
  unlockAtMs?: number;
} {
  const { match, participant, secret, now } = params;
  if (!match) {
    return {
      allowed: false,
      status: 404,
      code: 'MATCH_NOT_FOUND',
      reason: 'Tournament match not found.',
    };
  }
  if (match.status === 'cancelled' || match.lifecycleStatus === 'CANCELLED' || match.lifecycleStatus === 'REFUNDED' || match.lifecycleStatus === 'REFUND_PROCESSING') {
    return {
      allowed: false,
      status: 403,
      code: 'MATCH_CANCELLED',
      reason: 'This tournament was cancelled. Room credentials are not available.',
    };
  }
  if (!participant || participant.paymentStatus !== 'paid') {
    return {
      allowed: false,
      status: 403,
      code: 'NOT_REGISTERED',
      reason: 'Room ID & Password are restricted to confirmed registered participants only.',
    };
  }
  const confirmed =
    isMatchConfirmedState(match) || match.status === 'live' || match.status === 'completed';
  if (!confirmed) {
    return {
      allowed: false,
      status: 403,
      code: 'MATCH_NOT_CONFIRMED',
      reason: 'Match is not confirmed yet. Credentials unlock 15 minutes before start once confirmed.',
    };
  }
  const releaseMs = getEffectiveRoomReleaseMs(match.scheduledAtMs);
  if (now < releaseMs) {
    return {
      allowed: false,
      status: 403,
      code: 'TOO_EARLY',
      reason: 'Room ID & Password unlock exactly 15 minutes before match start.',
      unlockAtMs: releaseMs,
    };
  }
  if (!secret || !secret.roomId?.trim() || !secret.roomPassword?.trim()) {
    return {
      allowed: false,
      status: 404,
      code: 'CREDENTIALS_MISSING',
      reason: 'Room credentials are being prepared by admin. Please check back shortly.',
      unlockAtMs: releaseMs,
    };
  }
  return {
    allowed: true,
    status: 200,
    code: 'RELEASED',
    reason: 'OK',
    unlockAtMs: releaseMs,
  };
}

export function getLifecycleBadgeLabel(status?: MatchLifecycleStatus): string {
  switch (status) {
    case 'CONFIRMED':
      return 'CONFIRMED';
    case 'FULL':
      return 'FULL';
    case 'ROOM_DETAILS_RELEASED':
      return 'ROOM READY';
    case 'LIVE':
      return 'LIVE';
    case 'COMPLETED':
      return 'COMPLETED';
    case 'DEADLINE_REACHED':
      return 'DEADLINE';
    case 'CANCELLED':
      return 'CANCELLED';
    case 'REFUND_PROCESSING':
      return 'REFUNDING';
    case 'REFUNDED':
      return 'REFUNDED';
    case 'JOINING':
      return 'JOINING';
    default:
      return 'UPCOMING';
  }
}
