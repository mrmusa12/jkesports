import type { TournamentMatch } from '../types/index.ts';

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
  scheduledAtMs: number;
  unlockAtMs: number;
  maxSlots: number;
  slotsFilled: number;
  status: 'upcoming' | 'live' | 'completed' | 'cancelled';
  registrationStatus?: MatchRegistrationStatus;
  unlockedAtMs?: number;
  extraWindowEndMs?: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export const EXTRA_JOINING_WINDOW_MS = 10 * 60 * 1000;

export function getEffectiveExtraWindowEndMs(scheduledAtMs: number): number {
  return scheduledAtMs + EXTRA_JOINING_WINDOW_MS;
}

export function isMatchFinishedStatus(m: Pick<SequentialMatchLike, 'status' | 'registrationStatus'>): boolean {
  return (
    m.status === 'completed' ||
    m.status === 'cancelled' ||
    m.registrationStatus === 'completed' ||
    m.registrationStatus === 'cancelled'
  );
}

export function isMatchFullState(m: Pick<SequentialMatchLike, 'slotsFilled' | 'maxSlots' | 'registrationStatus'>): boolean {
  return m.slotsFilled >= m.maxSlots || m.registrationStatus === 'full';
}

export function sortChronologicalIds<T extends Pick<SequentialMatchLike, 'id' | 'scheduledAtMs' | 'createdAtMs'>>(
  list: T[]
): T[] {
  return [...list].sort((a, b) => {
    if (a.scheduledAtMs !== b.scheduledAtMs) return a.scheduledAtMs - b.scheduledAtMs;
    if (a.createdAtMs !== b.createdAtMs) return a.createdAtMs - b.createdAtMs;
    return a.id.localeCompare(b.id);
  });
}

/**
 * Reconciles sequential tournament lock rules deterministically across all matches:
 * - Finished/cancelled matches remain completed/cancelled.
 * - Matches with slotsFilled >= maxSlots become 'full'.
 * - Strictly ONE match may be 'open' at any time (unless admin paused the active match).
 * - If no match is currently 'open' and no match is holding the queue as 'paused',
 *   the earliest upcoming match with slots remaining (and not manually closed) auto-unlocks to 'open'.
 * - Registration is NEVER auto-closed simply because scheduledAtMs passed; it keeps extra 10-min joining window.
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
    } else if (copy.slotsFilled >= copy.maxSlots) {
      copy.registrationStatus = 'full';
    } else if (!copy.registrationStatus) {
      copy.registrationStatus = 'locked';
    } else if (copy.registrationStatus === 'full' && copy.slotsFilled < copy.maxSlots) {
      // Capacity increased above filled slots
      copy.registrationStatus = 'locked';
    } else if (
      copy.registrationStatus === 'completed' ||
      copy.registrationStatus === 'cancelled'
    ) {
      copy.registrationStatus = 'locked';
    }

    byId.set(copy.id, copy);
  }

  // Handle explicit admin preference (e.g. Open Registration / Unlock Next Match)
  if (options.preferMatchId) {
    const preferred = byId.get(options.preferMatchId);
    if (
      preferred &&
      !isMatchFinishedStatus(preferred) &&
      preferred.slotsFilled < preferred.maxSlots
    ) {
      for (const item of ordered) {
        const cur = byId.get(item.id)!;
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

  // Ensure at most one 'open' match exists simultaneously
  let openWinnerId: string | null = null;
  let pausedHolderId: string | null = null;

  for (const item of ordered) {
    const cur = byId.get(item.id)!;
    if (cur.registrationStatus === 'open') {
      if (!openWinnerId) {
        openWinnerId = cur.id;
        cur.unlockedAtMs = cur.unlockedAtMs || now;
      } else {
        cur.registrationStatus = 'locked';
        cur.updatedAtMs = now;
      }
    } else if (cur.registrationStatus === 'paused' && !pausedHolderId) {
      pausedHolderId = cur.id;
    }
  }

  // Auto-unlock earliest eligible match ONLY if none is currently open (and not paused by admin)
  if (!openWinnerId && !pausedHolderId && allowAutoUnlock) {
    for (const item of ordered) {
      const cur = byId.get(item.id)!;
      if (
        !isMatchFinishedStatus(cur) &&
        cur.slotsFilled < cur.maxSlots &&
        cur.registrationStatus === 'locked'
      ) {
        cur.registrationStatus = 'open';
        cur.unlockedAtMs = cur.unlockedAtMs || now;
        cur.updatedAtMs = now;
        break;
      }
    }
  }

  return rawMatches.map((m) => byId.get(m.id)!);
}

/**
 * Finds the next eligible scheduled tournament AFTER a given match (or any earliest locked eligible match)
 * that can be unlocked when the active match reaches full capacity or completes.
 */
export function findNextEligibleMatchId<T extends SequentialMatchLike>(
  matches: T[],
  afterMatchId?: string
): string | null {
  const ordered = sortChronologicalIds(matches);
  const afterIdx = afterMatchId ? ordered.findIndex((m) => m.id === afterMatchId) : -1;

  // Prefer the earliest locked/eligible match scheduled after afterMatchId
  if (afterIdx >= 0) {
    for (let i = afterIdx + 1; i < ordered.length; i++) {
      const cand = ordered[i];
      if (
        !isMatchFinishedStatus(cand) &&
        cand.slotsFilled < cand.maxSlots &&
        cand.registrationStatus !== 'closed'
      ) {
        return cand.id;
      }
    }
  }

  // Fallback to any earliest eligible locked match
  for (const cand of ordered) {
    if (
      cand.id !== afterMatchId &&
      !isMatchFinishedStatus(cand) &&
      cand.slotsFilled < cand.maxSlots &&
      cand.registrationStatus !== 'closed'
    ) {
      return cand.id;
    }
  }

  return null;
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
  if (regState !== 'open' || match.slotsFilled >= match.maxSlots) {
    return { activeInWindow: false, pastStartExtended: false, extraEndMs };
  }
  const activeInWindow = nowMs >= schedMs && nowMs <= extraEndMs;
  const pastStartExtended = nowMs > extraEndMs;
  return { activeInWindow, pastStartExtended, extraEndMs };
}
