import type { MatchType, TimetableSlot } from '../types/index.ts';

export const TOURNAMENT_START_MINUTES_IST = 10 * 60; // 10:00 AM IST (600)
export const TOURNAMENT_END_MINUTES_IST = 22 * 60; // 10:00 PM IST (1320)
export const REQUIRED_TOTAL_MATCHES = 6;
export const REQUIRED_START_INTERVAL_MINUTES = 120;
export const MAX_MATCH_DURATION_MINUTES = 90;
export const MIN_COMPLETION_GAP_MINUTES = 15;
const IST_OFFSET_MS = 330 * 60 * 1000;

/**
 * Exact 6-match daily schedule (Asia/Kolkata IST):
 * 1. Solo  Per Kill  — 10:00 AM IST
 * 2. Duo   Per Kill  — 12:00 PM IST
 * 3. Squad Per Kill  —  2:00 PM IST
 * 4. Solo  Top Prize —  4:00 PM IST
 * 5. Duo   Top Prize —  6:00 PM IST
 * 6. Squad Top Prize —  8:00 PM IST
 */
export const DEFAULT_TIMETABLE_SLOTS: TimetableSlot[] = [
  { slotNumber: 1, matchId: 'daily_solo_per_kill', matchType: 'Solo', startMinutesIst: 10 * 60, durationMinutes: 60, gapAfterMinutes: 60 },
  { slotNumber: 2, matchId: 'daily_duo_per_kill', matchType: 'Duo', startMinutesIst: 12 * 60, durationMinutes: 60, gapAfterMinutes: 60 },
  { slotNumber: 3, matchId: 'daily_squad_per_kill', matchType: 'Squad', startMinutesIst: 14 * 60, durationMinutes: 60, gapAfterMinutes: 60 },
  { slotNumber: 4, matchId: 'daily_solo_top_prize', matchType: 'Solo', startMinutesIst: 16 * 60, durationMinutes: 60, gapAfterMinutes: 60 },
  { slotNumber: 5, matchId: 'daily_duo_top_prize', matchType: 'Duo', startMinutesIst: 18 * 60, durationMinutes: 60, gapAfterMinutes: 60 },
  { slotNumber: 6, matchId: 'daily_squad_top_prize', matchType: 'Squad', startMinutesIst: 20 * 60, durationMinutes: 60, gapAfterMinutes: 0 },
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

  if (counts.Solo !== 2 || counts.Duo !== 2 || counts.Squad !== 2) {
    return 'Daily schedule must include exactly 2 Solo, 2 Duo, and 2 Squad matches.';
  }

  return null;
}
