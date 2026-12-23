import type {
  MatchLifecycleStatus,
  MatchType,
  RefundStatus,
  RewardType,
  TournamentMatch,
} from '../types/index.ts';

export type MatchRegistrationStatus =
  | 'locked'
  | 'open'
  | 'paused'
  | 'closed'
  | 'full'
  | 'completed'
  | 'cancelled';

export interface SequentialMatchLike {
  id: string;
  title: string;
  matchType?: MatchType;
  scheduledAtMs: number;
  joiningDeadlineMs?: number;
  unlockAtMs: number;
  maxSlots: number;
  slotsFilled: number;
  status: 'upcoming' | 'live' | 'completed' | 'cancelled';
  lifecycleStatus?: MatchLifecycleStatus;
  registrationStatus?: MatchRegistrationStatus;
  sequenceOrder?: number;
  cycleNumber?: number;
  scheduleDateIst?: string;
  confirmedAtMs?: number;
  cancelledAtMs?: number;
  cancellationReason?: string;
  roomCredentialsReleased?: boolean;
  roomCredentialsReleasedAtMs?: number;
  roomMissingAlertSent?: boolean;
  refundStatus?: RefundStatus;
  recoveryResolved?: boolean;
  isHidden?: boolean;
  startedAtMs?: number;
  completedAtMs?: number;
  unlockedAtMs?: number;
  extraWindowEndMs?: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface SequencePresetBlueprint {
  id: string;
  title: string;
  tournamentGroup?: string;
  mapName?: string;
  matchType: MatchType;
  rewardType: RewardType;
  prizeMode?: 'per_kill' | 'top_prize' | 'winner_per_player' | 'team_winner';
  winnerPerPlayer?: number;
  rulesNote?: string;
  entryFee: number;
  perKillReward: number;
  fixedPrizes: Record<number, number>;
  playersPerTeam: number;
  maxSlotsPerUser: number;
  prizePool: number;
  prizeBreakdown: string;
  maxSlots: number;
  startMinutesIst?: number;
  joiningDeadlineOffsetMinutes?: number;
  roomReleaseOffsetMinutes?: number;
}

export const PERMANENT_SEQUENCE_PATTERN: MatchType[] = ['Solo', 'Duo', 'Squad'];
/** Room credentials strictly unlock EXACTLY 15 minutes before scheduled match start. */
export const ROOM_RELEASE_LEAD_MS = 15 * 60 * 1000;
/** Default joining deadline is 15 minutes before start (strict — no auto-extension). */
export const DEFAULT_JOINING_DEADLINE_LEAD_MS = 15 * 60 * 1000;
/** Kept exported as 0 so no legacy code auto-extends joining past the deadline. */
export const EXTRA_JOINING_WINDOW_MS = 0;

export function getEffectiveJoiningDeadlineMs(
  match: Pick<SequentialMatchLike, 'scheduledAtMs' | 'joiningDeadlineMs'>
): number {
  if (
    typeof match.joiningDeadlineMs === 'number' &&
    Number.isFinite(match.joiningDeadlineMs) &&
    match.joiningDeadlineMs > 0
  ) {
    return match.joiningDeadlineMs;
  }
  return match.scheduledAtMs - DEFAULT_JOINING_DEADLINE_LEAD_MS;
}

export function getEffectiveRoomReleaseMs(scheduledAtMs: number): number {
  return scheduledAtMs - ROOM_RELEASE_LEAD_MS;
}

export function getEffectiveExtraWindowEndMs(scheduledAtMs: number): number {
  return scheduledAtMs;
}

export function isMatchFinishedStatus(
  m: Pick<SequentialMatchLike, 'status' | 'registrationStatus' | 'lifecycleStatus'>
): boolean {
  return (
    m.status === 'completed' ||
    m.status === 'cancelled' ||
    m.registrationStatus === 'completed' ||
    m.registrationStatus === 'cancelled' ||
    m.lifecycleStatus === 'COMPLETED' ||
    m.lifecycleStatus === 'CANCELLED' ||
    m.lifecycleStatus === 'REFUND_PROCESSING' ||
    m.lifecycleStatus === 'REFUNDED'
  );
}

export function isMatchConfirmedState(
  m: Pick<SequentialMatchLike, 'slotsFilled' | 'maxSlots' | 'lifecycleStatus' | 'confirmedAtMs'>
): boolean {
  return (
    m.lifecycleStatus === 'CONFIRMED' ||
    m.lifecycleStatus === 'ROOM_DETAILS_RELEASED' ||
    m.lifecycleStatus === 'FULL' ||
    Boolean(m.confirmedAtMs) ||
    m.slotsFilled >= m.maxSlots
  );
}

export function isMatchFullState(
  m: Pick<SequentialMatchLike, 'slotsFilled' | 'maxSlots' | 'registrationStatus'>
): boolean {
  return m.slotsFilled >= m.maxSlots || m.registrationStatus === 'full';
}

export function sortChronologicalIds<
  T extends Pick<SequentialMatchLike, 'id' | 'scheduledAtMs' | 'createdAtMs' | 'sequenceOrder'>
>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    if (a.scheduledAtMs !== b.scheduledAtMs) return a.scheduledAtMs - b.scheduledAtMs;
    const aHasSeq = typeof a.sequenceOrder === 'number' && Number.isFinite(a.sequenceOrder);
    const bHasSeq = typeof b.sequenceOrder === 'number' && Number.isFinite(b.sequenceOrder);
    if (aHasSeq && bHasSeq && a.sequenceOrder !== b.sequenceOrder) {
      return (a.sequenceOrder as number) - (b.sequenceOrder as number);
    }
    if (aHasSeq !== bHasSeq) {
      return aHasSeq ? -1 : 1;
    }
    if (a.createdAtMs !== b.createdAtMs) return a.createdAtMs - b.createdAtMs;
    return a.id.localeCompare(b.id);
  });
}

export function resolveLifecycleStatus(
  m: Pick<
    SequentialMatchLike,
    | 'status'
    | 'registrationStatus'
    | 'lifecycleStatus'
    | 'slotsFilled'
    | 'maxSlots'
    | 'scheduledAtMs'
    | 'joiningDeadlineMs'
    | 'roomCredentialsReleased'
    | 'confirmedAtMs'
    | 'refundStatus'
  >,
  now = Date.now()
): MatchLifecycleStatus {
  if (m.status === 'completed' || m.lifecycleStatus === 'COMPLETED') return 'COMPLETED';
  if (
    m.status === 'cancelled' ||
    m.lifecycleStatus === 'CANCELLED' ||
    m.lifecycleStatus === 'REFUND_PROCESSING' ||
    m.lifecycleStatus === 'REFUNDED'
  ) {
    if (m.lifecycleStatus === 'REFUNDED' || m.refundStatus === 'completed') return 'REFUNDED';
    if (
      m.lifecycleStatus === 'REFUND_PROCESSING' ||
      m.refundStatus === 'pending' ||
      m.refundStatus === 'processing'
    ) {
      return 'REFUND_PROCESSING';
    }
    return 'CANCELLED';
  }
  if (m.status === 'live' || m.lifecycleStatus === 'LIVE') return 'LIVE';

  const confirmed = isMatchConfirmedState(m);
  const releaseMs = getEffectiveRoomReleaseMs(m.scheduledAtMs);
  if (confirmed) {
    if (m.roomCredentialsReleased && now >= releaseMs) {
      return 'ROOM_DETAILS_RELEASED';
    }
    return 'CONFIRMED';
  }

  const deadlineMs = getEffectiveJoiningDeadlineMs(m);
  if (now >= deadlineMs) {
    return 'DEADLINE_REACHED';
  }

  if (m.registrationStatus === 'paused' || m.registrationStatus === 'closed') {
    return 'UPCOMING';
  }

  return 'JOINING';
}

/**
 * Reconciles the 6 fixed-IST daily matches without single-queue blocking:
 * - Each active match follows its own fixed IST start time, joining deadline, and 15-min room release.
 * - Confirmed matches (full or manually confirmed) are NEVER cancelled when start time/deadline arrives.
 * - Strict joining deadline: never auto-extends match timings.
 */
export function reconcileSequentialLocks<T extends SequentialMatchLike>(
  rawMatches: T[],
  options: { now?: number; preferMatchId?: string; allowAutoUnlock?: boolean } = {}
): T[] {
  const now = options.now ?? Date.now();
  return rawMatches.map((item) => {
    const copy = { ...item };
    const deadlineMs = getEffectiveJoiningDeadlineMs(copy);
    const releaseMs = getEffectiveRoomReleaseMs(copy.scheduledAtMs);
    copy.joiningDeadlineMs = deadlineMs;
    copy.unlockAtMs = releaseMs;
    copy.extraWindowEndMs = deadlineMs;

    if (copy.status === 'completed') {
      copy.registrationStatus = 'completed';
      copy.lifecycleStatus = 'COMPLETED';
      return copy;
    }

    if (copy.status === 'cancelled') {
      copy.registrationStatus = 'cancelled';
      if (copy.refundStatus === 'completed') {
        copy.lifecycleStatus = 'REFUNDED';
      } else if (copy.refundStatus === 'processing' || copy.refundStatus === 'pending') {
        copy.lifecycleStatus = 'REFUND_PROCESSING';
      } else if (
        copy.lifecycleStatus !== 'REFUNDED' &&
        copy.lifecycleStatus !== 'REFUND_PROCESSING'
      ) {
        copy.lifecycleStatus = 'CANCELLED';
      }
      return copy;
    }

    if (copy.status === 'live') {
      copy.lifecycleStatus = 'LIVE';
      copy.registrationStatus = copy.slotsFilled >= copy.maxSlots ? 'full' : 'closed';
      return copy;
    }

    // Confirmed (either full or manually confirmed by admin)
    if (copy.slotsFilled >= copy.maxSlots || copy.confirmedAtMs) {
      copy.confirmedAtMs = copy.confirmedAtMs || now;
      copy.registrationStatus = 'full';
      copy.lifecycleStatus =
        copy.roomCredentialsReleased && now >= releaseMs
          ? 'ROOM_DETAILS_RELEASED'
          : 'CONFIRMED';
      return copy;
    }

    // Admin paused / closed override
    if (copy.registrationStatus === 'paused' || copy.registrationStatus === 'closed') {
      copy.lifecycleStatus = now >= deadlineMs ? 'DEADLINE_REACHED' : 'UPCOMING';
      return copy;
    }

    // Joining deadline reached while NOT full/confirmed (actual auto-cancel & refund runs in server automation job)
    if (now >= deadlineMs) {
      copy.registrationStatus = 'closed';
      copy.lifecycleStatus = 'DEADLINE_REACHED';
      return copy;
    }

    // Normal open registration for fixed-IST daily matches
    copy.registrationStatus = 'open';
    copy.lifecycleStatus = 'JOINING';
    copy.unlockedAtMs = copy.unlockedAtMs || now;
    return copy;
  });
}

export function findNextEligibleMatchId<T extends SequentialMatchLike>(
  matches: T[],
  afterMatchId?: string
): string | null {
  const ordered = sortChronologicalIds(matches);
  const afterIdx = afterMatchId ? ordered.findIndex((m) => m.id === afterMatchId) : -1;

  if (afterIdx >= 0) {
    for (let i = afterIdx + 1; i < ordered.length; i++) {
      const cand = ordered[i];
      if (
        !cand.isHidden &&
        cand.status === 'upcoming' &&
        !isMatchFinishedStatus(cand) &&
        cand.slotsFilled < cand.maxSlots
      ) {
        return cand.id;
      }
    }
  }

  for (const cand of ordered) {
    if (
      cand.id !== afterMatchId &&
      !cand.isHidden &&
      cand.status === 'upcoming' &&
      !isMatchFinishedStatus(cand) &&
      cand.slotsFilled < cand.maxSlots
    ) {
      return cand.id;
    }
  }
  return null;
}

export function buildNextSequenceCycleRecords<T extends SequentialMatchLike>(
  existingMatches: T[],
  now: number,
  presets: SequencePresetBlueprint[]
): Array<
  SequentialMatchLike & {
    tournamentGroup: string;
    matchType: MatchType;
    rewardType: RewardType;
    prizeMode?: 'per_kill' | 'top_prize' | 'winner_per_player' | 'team_winner';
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
  }
> {
  const ordered = sortChronologicalIds(existingMatches);
  const maxCycle = ordered.reduce(
    (max, m) => Math.max(max, typeof m.cycleNumber === 'number' ? m.cycleNumber : 1),
    1
  );
  const nextCycle = maxCycle + 1;
  const baseStartMs = now + 2 * 60 * 60 * 1000;

  return presets.map((preset, idx) => {
    const schedMs = baseStartMs + idx * 2 * 60 * 60 * 1000;
    const deadlineLead = (preset.joiningDeadlineOffsetMinutes ?? 15) * 60 * 1000;
    return {
      id: preset.id,
      title: preset.title,
      tournamentGroup: preset.tournamentGroup || 'bermuda_per_kill',
      matchType: preset.matchType,
      rewardType: preset.rewardType,
      prizeMode: preset.prizeMode,
      winnerPerPlayer: preset.winnerPerPlayer,
      rulesNote: preset.rulesNote,
      mapName: preset.mapName || 'Bermuda Classic',
      scheduledAtMs: schedMs,
      joiningDeadlineMs: schedMs - deadlineLead,
      unlockAtMs: getEffectiveRoomReleaseMs(schedMs),
      extraWindowEndMs: schedMs - deadlineLead,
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
      cycleNumber: nextCycle,
      roomCredentialsReleased: false,
      recoveryResolved: false,
      hasRoomCredentials: false,
      winnersSummary: '',
      isSpecialEvent: false,
      createdAtMs: now,
      updatedAtMs: now,
    };
  });
}

export function getMatchRegistrationState(
  match: Pick<
    TournamentMatch,
    'status' | 'registrationStatus' | 'slotsFilled' | 'maxSlots'
  > & { joiningDeadline?: { toMillis?: () => number }; lifecycleStatus?: MatchLifecycleStatus },
  nowMs = Date.now()
): MatchRegistrationStatus {
  if (match.status === 'cancelled' || match.registrationStatus === 'cancelled') return 'cancelled';
  if (match.status === 'completed' || match.registrationStatus === 'completed') return 'completed';
  if (
    match.slotsFilled >= match.maxSlots ||
    match.registrationStatus === 'full' ||
    match.lifecycleStatus === 'CONFIRMED' ||
    match.lifecycleStatus === 'ROOM_DETAILS_RELEASED'
  ) {
    return 'full';
  }
  if (match.registrationStatus === 'paused') return 'paused';
  if (match.registrationStatus === 'closed' || match.lifecycleStatus === 'DEADLINE_REACHED') {
    return 'closed';
  }
  const deadlineMs = match.joiningDeadline?.toMillis?.();
  if (typeof deadlineMs === 'number' && deadlineMs > 0 && nowMs >= deadlineMs) {
    return 'closed';
  }
  if (match.registrationStatus === 'open') return 'open';
  return 'locked';
}

export function getMatchDisplayStatus(
  match: Pick<
    TournamentMatch,
    'status' | 'registrationStatus' | 'slotsFilled' | 'maxSlots'
  > & {
    joiningDeadline?: { toMillis?: () => number };
    lifecycleStatus?: MatchLifecycleStatus;
    roomCredentialsReleased?: boolean;
  },
  nowMs = Date.now()
):
  | 'open'
  | 'full'
  | 'confirmed'
  | 'room_released'
  | 'ongoing'
  | 'upcoming'
  | 'completed'
  | 'cancelled'
  | 'refund_processing'
  | 'refunded'
  | 'paused'
  | 'closed' {
  if (match.lifecycleStatus === 'REFUNDED') return 'refunded';
  if (match.lifecycleStatus === 'REFUND_PROCESSING') return 'refund_processing';
  if (match.status === 'cancelled' || match.registrationStatus === 'cancelled') return 'cancelled';
  if (match.status === 'completed' || match.registrationStatus === 'completed') return 'completed';
  if (match.status === 'live' || match.lifecycleStatus === 'LIVE') return 'ongoing';
  if (match.lifecycleStatus === 'ROOM_DETAILS_RELEASED' || (match.roomCredentialsReleased && match.slotsFilled >= match.maxSlots)) {
    return 'room_released';
  }
  if (match.lifecycleStatus === 'CONFIRMED') return 'confirmed';
  if (match.slotsFilled >= match.maxSlots || match.registrationStatus === 'full') return 'full';
  if (match.registrationStatus === 'paused') return 'paused';
  if (match.registrationStatus === 'closed' || match.lifecycleStatus === 'DEADLINE_REACHED') return 'closed';
  const deadlineMs = match.joiningDeadline?.toMillis?.();
  if (typeof deadlineMs === 'number' && deadlineMs > 0 && nowMs >= deadlineMs) {
    return 'closed';
  }
  if (match.registrationStatus === 'open') return 'open';
  return 'upcoming';
}

export function getTournamentSequenceOverview(matches: TournamentMatch[]): {
  activeMatch: TournamentMatch | null;
  nextMatch: TournamentMatch | null;
  upcomingQueue: TournamentMatch[];
  pendingRecoveryMatch: TournamentMatch | null;
} {
  const ordered = matches
    .filter((m) => !m.isHidden)
    .sort((a, b) => a.scheduledAt.toMillis() - b.scheduledAt.toMillis());

  const pendingRecoveryMatch =
    ordered.find(
      (m) =>
        m.status === 'cancelled' &&
        (m.lifecycleStatus === 'REFUND_PROCESSING' || m.refundStatus === 'failed')
    ) || null;

  const activeMatch =
    ordered.find((m) => m.status === 'live') ||
    ordered.find((m) => m.lifecycleStatus === 'ROOM_DETAILS_RELEASED') ||
    ordered.find((m) => m.lifecycleStatus === 'CONFIRMED') ||
    ordered.find(
      (m) => m.status === 'upcoming' && getMatchRegistrationState(m) === 'open'
    ) ||
    ordered[0] ||
    null;

  const upcomingQueue = ordered.filter(
    (m) => (!activeMatch || m.id !== activeMatch.id) && m.status !== 'completed'
  );

  return {
    activeMatch,
    nextMatch: upcomingQueue[0] || null,
    upcomingQueue,
    pendingRecoveryMatch,
  };
}

/**
 * Compatibility helper: extra joining windows are disabled per strict deadline rules.
 */
export function isInExtraJoiningWindow(
  match: Pick<
    TournamentMatch,
    'status' | 'registrationStatus' | 'slotsFilled' | 'maxSlots' | 'scheduledAt' | 'extraWindowEnd'
  > & { joiningDeadline?: { toMillis?: () => number } },
  _nowMs = Date.now()
): { activeInWindow: boolean; pastStartExtended: boolean; extraEndMs: number } {
  const deadlineMs =
    match.joiningDeadline?.toMillis?.() ??
    match.scheduledAt.toMillis() - DEFAULT_JOINING_DEADLINE_LEAD_MS;
  return { activeInWindow: false, pastStartExtended: false, extraEndMs: deadlineMs };
}
