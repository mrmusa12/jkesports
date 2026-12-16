import type { MatchType, TimetableSlot } from '../types/index.ts';

export const TOURNAMENT_START_MINUTES_IST = 6 * 60; // 6:00 AM IST (360)
export const TOURNAMENT_END_MINUTES_IST = 23 * 60; // 11:00 PM IST (1380)
export const REQUIRED_TOTAL_MATCHES = 12;
export const REQUIRED_PER_MODE_COUNT = 4; // 4 Solo, 4 Duo, 4 Squad
export const REQUIRED_START_INTERVAL_MINUTES = 90;
export const MAX_MATCH_DURATION_MINUTES = 60;
export const MIN_COMPLETION_GAP_MINUTES = 30;
const IST_OFFSET_MS = 330 * 60 * 1000;

export const DEFAULT_TIMETABLE_SLOTS: TimetableSlot[] = [
  // Cycle 1: Solo -> Duo -> Squad (6:00 AM, 7:30 AM, 9:00 AM IST)
  { slotNumber: 1, matchId: 'bc_solo_kill_30', matchType: 'Solo', startMinutesIst: 360, durationMinutes: 60, gapAfterMinutes: 30 },
  { slotNumber: 2, matchId: 'bc_duo_kill_30', matchType: 'Duo', startMinutesIst: 450, durationMinutes: 60, gapAfterMinutes: 30 },
  { slotNumber: 3, matchId: 'bc_squad_kill_30', matchType: 'Squad', startMinutesIst: 540, durationMinutes: 60, gapAfterMinutes: 30 },
  // Cycle 2: Solo -> Duo -> Squad (10:30 AM, 12:00 PM, 1:30 PM IST)
  { slotNumber: 4, matchId: 'bc_solo_kill_60', matchType: 'Solo', startMinutesIst: 630, durationMinutes: 60, gapAfterMinutes: 30 },
  { slotNumber: 5, matchId: 'bc_duo_kill_60', matchType: 'Duo', startMinutesIst: 720, durationMinutes: 60, gapAfterMinutes: 30 },
  { slotNumber: 6, matchId: 'bc_squad_kill_60', matchType: 'Squad', startMinutesIst: 810, durationMinutes: 60, gapAfterMinutes: 30 },
  // Cycle 3: Solo -> Duo -> Squad (3:00 PM, 4:30 PM, 6:00 PM IST)
  { slotNumber: 7, matchId: 'bc_solo_top_30', matchType: 'Solo', startMinutesIst: 900, durationMinutes: 60, gapAfterMinutes: 30 },
  { slotNumber: 8, matchId: 'bc_duo_top_30', matchType: 'Duo', startMinutesIst: 990, durationMinutes: 60, gapAfterMinutes: 30 },
  { slotNumber: 9, matchId: 'bc_squad_top_30', matchType: 'Squad', startMinutesIst: 1080, durationMinutes: 60, gapAfterMinutes: 30 },
  // Cycle 4: Solo -> Duo -> Squad (7:30 PM, 9:00 PM, 10:30 PM IST)
  { slotNumber: 10, matchId: 'bc_solo_top_60', matchType: 'Solo', startMinutesIst: 1170, durationMinutes: 60, gapAfterMinutes: 30 },
  { slotNumber: 11, matchId: 'bc_duo_top_60', matchType: 'Duo', startMinutesIst: 1260, durationMinutes: 60, gapAfterMinutes: 30 },
  { slotNumber: 12, matchId: 'bc_squad_top_60', matchType: 'Squad', startMinutesIst: 1350, durationMinutes: 30, gapAfterMinutes: 0 },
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

export function validateTimetableSlots(slots: TimetableSlot[]): string | null {
  if (slots.length !== REQUIRED_TOTAL_MATCHES) {
    return `Timetable must have exactly ${REQUIRED_TOTAL_MATCHES} matches.`;
  }

  const counts: Record<MatchType, number> = { Solo: 0, Duo: 0, Squad: 0 };
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    counts[slot.matchType] += 1;

    if (!Number.isFinite(slot.startMinutesIst) || slot.startMinutesIst < TOURNAMENT_START_MINUTES_IST) {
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
    if (endMin > TOURNAMENT_END_MINUTES_IST) {
      return `Match ${i + 1} finishes at ${formatMinutesAsIst12h(endMin)}, which exceeds the 11:00 PM IST tournament end.`;
    }

    if (i > 0) {
      const prev = slots[i - 1];
      const startGap = slot.startMinutesIst - prev.startMinutesIst;
      if (startGap !== REQUIRED_START_INTERVAL_MINUTES) {
        return `Gap between Match ${i} and Match ${i + 1} must be exactly ${REQUIRED_START_INTERVAL_MINUTES} minutes (found ${startGap} min).`;
      }
      const restGap = slot.startMinutesIst - (prev.startMinutesIst + prev.durationMinutes);
      if (restGap < MIN_COMPLETION_GAP_MINUTES) {
        return `Keep at least ${MIN_COMPLETION_GAP_MINUTES} minutes between Match ${i} completion and Match ${i + 1} start.`;
      }
    }
  }

  if (
    counts.Solo !== REQUIRED_PER_MODE_COUNT ||
    counts.Duo !== REQUIRED_PER_MODE_COUNT ||
    counts.Squad !== REQUIRED_PER_MODE_COUNT
  ) {
    return `Timetable must contain exactly 4 Solo, 4 Duo, and 4 Squad matches (currently ${counts.Solo} Solo, ${counts.Duo} Duo, ${counts.Squad} Squad).`;
  }

  return null;
}
