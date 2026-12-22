import type { MatchType, RewardType, TournamentMatch } from '../types/index.ts';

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
  unlockAtMs: number;
  maxSlots: number;
  slotsFilled: number;
  status: 'upcoming' | 'live' | 'completed' | 'cancelled';
  registrationStatus?: MatchRegistrationStatus;
  sequenceOrder?: number;
  cycleNumber?: number;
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
}

export const PERMANENT_SEQUENCE_PATTERN: MatchType[] = ['Solo', 'Duo', 'Squad'];
export const EXTRA_JOINING_WINDOW_MS = 10 * 60 * 1000;

export function getEffectiveExtraWindowEndMs(scheduledAtMs: number): number {
  return scheduledAtMs + EXTRA_JOINING_WINDOW_MS;
}

export function isMatchFinishedStatus(
  m: Pick<SequentialMatchLike, 'status' | 'registrationStatus'>
): boolean {
  return (
    m.status === 'completed' ||
    m.status === 'cancelled' ||
    m.registrationStatus === 'completed' ||
    m.registrationStatus === 'cancelled'
  );
}

export function isMatchFullState(
  m: Pick<SequentialMatchLike, 'slotsFilled' | 'maxSlots' | 'registrationStatus'>
): boolean {
  return m.slotsFilled >= m.maxSlots || m.registrationStatus === 'full';
}

export function isMatchHoldingQueue(
  m: Pick<SequentialMatchLike, 'status' | 'registrationStatus' | 'recoveryResolved'>
): boolean {
  if (m.status === 'live') return true;
  if (m.status === 'cancelled') return m.recoveryResolved !== true;
  if (m.status === 'completed') return false;
  return (
    m.registrationStatus === 'open' ||
    m.registrationStatus === 'full' ||
    m.registrationStatus === 'paused' ||
    m.registrationStatus === 'closed'
  );
}

export function sortChronologicalIds<
  T extends Pick<SequentialMatchLike, 'id' | 'scheduledAtMs' | 'createdAtMs' | 'sequenceOrder'>
>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    const aHasSeq = typeof a.sequenceOrder === 'number' && Number.isFinite(a.sequenceOrder);
    const bHasSeq = typeof b.sequenceOrder === 'number' && Number.isFinite(b.sequenceOrder);
    if (aHasSeq && bHasSeq && a.sequenceOrder !== b.sequenceOrder) {
      return (a.sequenceOrder as number) - (b.sequenceOrder as number);
    }
    if (aHasSeq !== bHasSeq) {
      return aHasSeq ? -1 : 1;
    }
    if (a.scheduledAtMs !== b.scheduledAtMs) return a.scheduledAtMs - b.scheduledAtMs;
    if (a.createdAtMs !== b.createdAtMs) return a.createdAtMs - b.createdAtMs;
    return a.id.localeCompare(b.id);
  });
}

/**
 * Strictly enforces the automated sequential tournament state machine:
 * 1. Permanent match cycle order: Solo -> Duo -> Squad -> Solo -> Duo -> Squad (repeat indefinitely).
 * 2. Strictly ONE tournament accepts registrations at any time.
 * 3. First eligible Solo match opens automatically when queue is idle.
 * 4. When slotsFilled >= maxSlots: registration closes immediately and marks match FULL.
 * 5. CRITICAL: Does NOT auto-unlock the next match while the active match is OPEN, FULL, PAUSED,
 *    CLOSED, LIVE (ongoing), or unresolved CANCELLED. Next match unlocks ONLY after COMPLETED
 *    (or explicit admin recovery on cancelled/manual override).
 */
export function reconcileSequentialLocks<T extends SequentialMatchLike>(
  rawMatches: T[],
  options: { now?: number; preferMatchId?: string; allowAutoUnlock?: boolean } = {}
): T[] {
  const now = options.now ?? Date.now();
  const allowAutoUnlock = options.allowAutoUnlock ?? true;
  const ordered = sortChronologicalIds(rawMatches);
  const byId = new Map<string, T>();

  for (const item of ordered) {
    const copy = { ...item };
    copy.extraWindowEndMs = getEffectiveExtraWindowEndMs(copy.scheduledAtMs);

    if (copy.status === 'completed') {
      copy.registrationStatus = 'completed';
    } else if (copy.status === 'cancelled') {
      copy.registrationStatus = 'cancelled';
    } else if (copy.status === 'live') {
      if (copy.slotsFilled >= copy.maxSlots) {
        copy.registrationStatus = 'full';
      } else if (
        copy.registrationStatus !== 'paused' &&
        copy.registrationStatus !== 'closed'
      ) {
        copy.registrationStatus = 'closed';
      }
    } else if (copy.slotsFilled >= copy.maxSlots) {
      copy.registrationStatus = 'full';
    } else if (!copy.registrationStatus) {
      copy.registrationStatus = 'locked';
    } else if (copy.registrationStatus === 'full' && copy.slotsFilled < copy.maxSlots) {
      copy.registrationStatus = 'locked';
    } else if (
      copy.registrationStatus === 'completed' ||
      copy.registrationStatus === 'cancelled'
    ) {
      copy.registrationStatus = 'locked';
    }

    byId.set(copy.id, copy);
  }

  // Handle explicit admin preference (e.g. Open Registration / Unlock Next Match AFTER COMPLETED)
  if (options.preferMatchId) {
    const preferred = byId.get(options.preferMatchId);
    if (
      preferred &&
      !preferred.isHidden &&
      !isMatchFinishedStatus(preferred) &&
      preferred.status === 'upcoming' &&
      preferred.slotsFilled < preferred.maxSlots
    ) {
      for (const item of ordered) {
        const cur = byId.get(item.id)!;
        if (cur.isHidden) continue;
        if (cur.id === preferred.id) {
          cur.registrationStatus = 'open';
          cur.unlockedAtMs = cur.unlockedAtMs || now;
          cur.updatedAtMs = now;
        } else if (cur.registrationStatus === 'open') {
          cur.registrationStatus = 'locked';
          cur.updatedAtMs = now;
        }
      }
      return rawMatches.map((m) => byId.get(m.id)!);
    }
  }

  // Ensure strictly at most ONE 'open' match exists simultaneously,
  // and detect whether ANY active/full/live/paused/closed/unresolved-cancelled match holds the turn.
  let openWinnerId: string | null = null;
  let queueHolderId: string | null = null;

  for (const item of ordered) {
    const cur = byId.get(item.id)!;
    if (cur.isHidden) continue;
    if (cur.registrationStatus === 'open') {
      if (!openWinnerId && cur.status === 'upcoming') {
        openWinnerId = cur.id;
        queueHolderId = cur.id;
        cur.unlockedAtMs = cur.unlockedAtMs || now;
      } else {
        cur.registrationStatus = 'locked';
        cur.updatedAtMs = now;
      }
    } else if (!queueHolderId && isMatchHoldingQueue(cur)) {
      queueHolderId = cur.id;
    }
  }

  // Auto-unlock ONLY when queue is completely idle (no open, full, live, paused, closed, or unrecovered cancelled match).
  // Prioritizes earliest eligible non-hidden Solo match on clean initial start.
  if (!openWinnerId && !queueHolderId && allowAutoUnlock) {
    const normalizedOrdered = ordered.map((m) => byId.get(m.id)!).filter((m) => !m.isHidden);
    const hasAnyNonUpcoming = normalizedOrdered.some((m) => m.status !== 'upcoming' || m.slotsFilled > 0);
    let targetCandidate: T | undefined;
    if (!hasAnyNonUpcoming) {
      targetCandidate = normalizedOrdered.find(
        (m) =>
          !isMatchFinishedStatus(m) &&
          m.status === 'upcoming' &&
          m.slotsFilled < m.maxSlots &&
          m.registrationStatus === 'locked' &&
          m.matchType === 'Solo'
      );
    }
    if (!targetCandidate) {
      targetCandidate = normalizedOrdered.find(
        (m) =>
          !isMatchFinishedStatus(m) &&
          m.status === 'upcoming' &&
          m.slotsFilled < m.maxSlots &&
          m.registrationStatus === 'locked'
      );
    }
    if (targetCandidate) {
      targetCandidate.registrationStatus = 'open';
      targetCandidate.unlockedAtMs = targetCandidate.unlockedAtMs || now;
      targetCandidate.updatedAtMs = now;
    }
  }

  return rawMatches.map((m) => byId.get(m.id)!);
}

/**
 * Finds the next eligible scheduled tournament AFTER a given match (following permanent sequenceOrder)
 * that can unlock AFTER the current match is COMPLETED or recovered by admin.
 */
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
        cand.slotsFilled < cand.maxSlots &&
        cand.registrationStatus !== 'closed'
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
      cand.slotsFilled < cand.maxSlots &&
      cand.registrationStatus !== 'closed'
    ) {
      return cand.id;
    }
  }

  return null;
}

/**
 * Generates the next Solo -> Duo -> Squad repeating cycle matches when all upcoming queued matches
 * have been completed, preserving exact slot limits & pricing indefinitely.
 */
export function buildNextSequenceCycleRecords<T extends SequentialMatchLike & Record<string, any>>(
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
  const maxSeq = ordered.reduce(
    (max, m, idx) => Math.max(max, typeof m.sequenceOrder === 'number' ? m.sequenceOrder : idx + 1),
    0
  );
  const maxCycle = ordered.reduce(
    (max, m) => Math.max(max, typeof m.cycleNumber === 'number' ? m.cycleNumber : 1),
    1
  );
  const nextCycle = maxCycle + 1;
  const lastSchedMs = ordered.reduce((max, m) => Math.max(max, m.scheduledAtMs || now), now);
  const baseStartMs = Math.max(now + 15 * 60 * 1000, lastSchedMs + 60 * 60 * 1000);

  return presets.map((preset, idx) => {
    const seqOrder = maxSeq + idx + 1;
    const schedMs = baseStartMs + idx * 60 * 60 * 1000;
    return {
      id: `${preset.id}_c${nextCycle}`,
      title: `${preset.title} · Cycle ${nextCycle}`,
      tournamentGroup: preset.tournamentGroup || 'bermuda_per_kill',
      matchType: preset.matchType,
      rewardType: preset.rewardType,
      prizeMode: preset.prizeMode,
      winnerPerPlayer: preset.winnerPerPlayer,
      rulesNote: preset.rulesNote,
      mapName: preset.mapName || 'Bermuda Classic',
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
      registrationStatus: 'locked',
      sequenceOrder: seqOrder,
      cycleNumber: nextCycle,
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
  >
): MatchRegistrationStatus {
  if (match.status === 'cancelled' || match.registrationStatus === 'cancelled') return 'cancelled';
  if (match.status === 'completed' || match.registrationStatus === 'completed') return 'completed';
  if (match.slotsFilled >= match.maxSlots || match.registrationStatus === 'full') return 'full';
  if (match.registrationStatus === 'paused') return 'paused';
  if (match.registrationStatus === 'closed') return 'closed';
  if (match.registrationStatus === 'open') return 'open';
  return 'locked';
}

export function getMatchDisplayStatus(
  match: Pick<
    TournamentMatch,
    'status' | 'registrationStatus' | 'slotsFilled' | 'maxSlots'
  >
):
  | 'open'
  | 'full'
  | 'ongoing'
  | 'upcoming'
  | 'completed'
  | 'cancelled'
  | 'paused'
  | 'closed' {
  if (match.status === 'cancelled' || match.registrationStatus === 'cancelled') return 'cancelled';
  if (match.status === 'completed' || match.registrationStatus === 'completed') return 'completed';
  if (match.status === 'live') return 'ongoing';
  if (match.slotsFilled >= match.maxSlots || match.registrationStatus === 'full') return 'full';
  if (match.registrationStatus === 'open') return 'open';
  if (match.registrationStatus === 'paused') return 'paused';
  if (match.registrationStatus === 'closed') return 'closed';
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
    .sort((a, b) => {
      const aHasSeq = typeof a.sequenceOrder === 'number' && Number.isFinite(a.sequenceOrder);
      const bHasSeq = typeof b.sequenceOrder === 'number' && Number.isFinite(b.sequenceOrder);
      if (aHasSeq && bHasSeq && a.sequenceOrder !== b.sequenceOrder) {
        return (a.sequenceOrder as number) - (b.sequenceOrder as number);
      }
      if (aHasSeq !== bHasSeq) return aHasSeq ? -1 : 1;
      return a.scheduledAt.toMillis() - b.scheduledAt.toMillis();
    });

  const pendingRecoveryMatch =
    ordered.find((m) => m.status === 'cancelled' && m.recoveryResolved !== true) || null;

  const activeMatch =
    ordered.find((m) => m.status === 'live') ||
    ordered.find((m) => m.status === 'upcoming' && m.registrationStatus === 'open') ||
    ordered.find(
      (m) =>
        m.status === 'upcoming' &&
        (m.registrationStatus === 'full' || m.slotsFilled >= m.maxSlots)
    ) ||
    ordered.find(
      (m) =>
        m.status === 'upcoming' &&
        (m.registrationStatus === 'paused' || m.registrationStatus === 'closed')
    ) ||
    pendingRecoveryMatch ||
    null;

  const activeIdx = activeMatch ? ordered.findIndex((m) => m.id === activeMatch.id) : -1;
  const upcomingAfter = ordered.filter((m, idx) => {
    if (activeMatch && m.id === activeMatch.id) return false;
    if (m.status !== 'upcoming') return false;
    if (activeIdx >= 0 && idx <= activeIdx && m.registrationStatus === 'locked') {
      // Allow earlier unplayed matches as fallback if needed, but prefer matches strictly after activeIdx
      return false;
    }
    return m.slotsFilled < m.maxSlots;
  });

  const upcomingFallback =
    upcomingAfter.length > 0
      ? upcomingAfter
      : ordered.filter(
          (m) =>
            (!activeMatch || m.id !== activeMatch.id) &&
            m.status === 'upcoming' &&
            m.slotsFilled < m.maxSlots
        );

  return {
    activeMatch,
    nextMatch: upcomingFallback[0] || null,
    upcomingQueue: upcomingFallback,
    pendingRecoveryMatch,
  };
}

export function isInExtraJoiningWindow(
  match: Pick<
    TournamentMatch,
    'status' | 'registrationStatus' | 'slotsFilled' | 'maxSlots' | 'scheduledAt' | 'extraWindowEnd'
  >,
  nowMs = Date.now()
): { activeInWindow: boolean; pastStartExtended: boolean; extraEndMs: number } {
  const regState = getMatchRegistrationState(match);
  const schedMs = match.scheduledAt.toMillis();
  const extraEndMs = match.extraWindowEnd?.toMillis?.() ?? schedMs + EXTRA_JOINING_WINDOW_MS;
  if (regState !== 'open' || match.slotsFilled >= match.maxSlots || match.status !== 'upcoming') {
    return { activeInWindow: false, pastStartExtended: false, extraEndMs };
  }
  const activeInWindow = nowMs >= schedMs && nowMs <= extraEndMs;
  const pastStartExtended = nowMs > extraEndMs;
  return { activeInWindow, pastStartExtended, extraEndMs };
}
