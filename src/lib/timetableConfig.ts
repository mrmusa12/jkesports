import type { MatchType, TimetableSlot } from '../types/index.ts';

export const TOURNAMENT_START_MINUTES_IST = 17 * 60; // 5:00 PM IST (1020)
export const TOURNAMENT_END_MINUTES_IST = 20 * 60; // 8:00 PM IST (1200)
export const REQUIRED_TOTAL_MATCHES = 3;
export const REQUIRED_START_INTERVAL_MINUTES = 60;
export const MAX_MATCH_DURATION_MINUTES = 60;
export const MIN_COMPLETION_GAP_MINUTES = 0;
const IST_OFFSET_MS = 330 * 60 * 1000;

/**
 * Exact 3-match daily schedule (Asia/Kolkata IST):
 * 1. Clash Squad – 4v4              — 5:00 PM IST
 * 2. Clash Squad – 4v4              — 6:00 PM IST
 * 3. Bermuda Classic – Solo PerKill — 7:00 PM IST
 */
export const DEFAULT_TIMETABLE_SLOTS: TimetableSlot[] = [
  { slotNumber: 1, matchId: 'daily_cs_4v4_1700', matchType: '4v4', startMinutesIst: 17 * 60, durationMinutes: 45, gapAfterMinutes: 15 },
  { slotNumber: 2, matchId: 'daily_cs_4v4_1800', matchType: '4v4', startMinutesIst: 18 * 60, durationMinutes: 45, gapAfterMinutes: 15 },
  { slotNumber: 3, matchId: 'daily_solo_per_kill_1900', matchType: 'Solo', startMinutesIst: 19 * 60, durationMinutes: 45, gapAfterMinutes: 0 },
];

export function formatMinutesAsIst12h(minutesFromMidnight: number): string {
  const safe = ((Math.round(minutesFromMidnight) % 1440) + 1440) % 1440;
  const h24 = Math.floor(safe / 60);
  const mins = safe % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(mins).padStart(2, '0')} ${period} IST`;
}

export function formatMinutesAsTimeInput(minutesFromMidnight: number): string {
  const safe = Math.max(0, Math.min(1439, Math.round(minutesFromMidnight)));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function parseTimeInputToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return NaN;
  }
  return h * 60 + m;
}

export function getIstDayEpochMs(referenceMs: number, minutesFromMidnightIst: number): number {
  const istShifted = new Date(referenceMs + IST_OFFSET_MS);
  const istMidnightUtcMs =
    Date.UTC(istShifted.getUTCFullYear(), istShifted.getUTCMonth(), istShifted.getUTCDate()) -
    IST_OFFSET_MS;
  return istMidnightUtcMs + minutesFromMidnightIst * 60 * 1000;
}

/**
 * Returns the next upcoming occurrence of an IST time-of-day (today if still in the future,
 * or tomorrow if today's slot has already completed/passed by more than `rolloverBufferMs`).
 */
export function getNextIstSlotEpochMs(
  referenceMs: number,
  minutesFromMidnightIst: number,
  rolloverBufferMs = 0
): number {
  const todayMs = getIstDayEpochMs(referenceMs, minutesFromMidnightIst);
  if (referenceMs <= todayMs + rolloverBufferMs) {
    return todayMs;
  }
  return todayMs + 24 * 60 * 60 * 1000;
}

export function getIstDateKey(referenceMs: number): string {
  const istShifted = new Date(referenceMs + IST_OFFSET_MS);
  const y = istShifted.getUTCFullYear();
  const m = String(istShifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(istShifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function validateTimetableSlots(slots: TimetableSlot[]): string | null {
  if (slots.length !== REQUIRED_TOTAL_MATCHES) {
    return `Daily timetable must contain exactly ${REQUIRED_TOTAL_MATCHES} match slots.`;
  }

  const counts: Record<MatchType, number> = {
    Solo: 0,
    Duo: 0,
    Squad: 0,
    '1v1': 0,
    '2v2': 0,
    '4v4': 0,
  };
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    if (slot.matchType in counts) {
      counts[slot.matchType] += 1;
    }

    if (!Number.isFinite(slot.startMinutesIst) || slot.startMinutesIst < 6 * 60) {
      return `Match ${i + 1} cannot start before 6:00 AM IST.`;
    }
    if (
      !Number.isFinite(slot.durationMinutes) ||
      slot.durationMinutes < 15 ||
      slot.durationMinutes > MAX_MATCH_DURATION_MINUTES
    ) {
      return `Match ${i + 1} duration must be between 15 and ${MAX_MATCH_DURATION_MINUTES} minutes.`;
    }

    const endMin = slot.startMinutesIst + slot.durationMinutes;
    if (endMin > 23 * 60) {
      return `Match ${i + 1} finishes at ${formatMinutesAsIst12h(endMin)}, which exceeds 11:00 PM IST.`;
    }

    if (i > 0) {
      const prev = slots[i - 1];
      const restGap = slot.startMinutesIst - (prev.startMinutesIst + prev.durationMinutes);
      if (restGap < 0) {
        return `Match ${i + 1} overlaps with Match ${i}.`;
      }
    }
  }

  if (counts['4v4'] !== 2 || counts.Solo !== 1) {
    return 'Daily schedule must include exactly 2 Clash Squad (4v4) matches and 1 Bermuda Classic Solo match.';
  }

  return null;
}
