import type { MatchType, TimetableSlot } from '../types/index.ts';

export const TOURNAMENT_START_MINUTES_IST = 6 * 60; // 6:00 AM IST (360)
export const TOURNAMENT_END_MINUTES_IST = 23 * 60; // 11:00 PM IST (1380)
export const REQUIRED_TOTAL_MATCHES = 17;
export const REQUIRED_START_INTERVAL_MINUTES = 60;
export const MAX_MATCH_DURATION_MINUTES = 60;
export const MIN_COMPLETION_GAP_MINUTES = 10;
const IST_OFFSET_MS = 330 * 60 * 1000;

export const DEFAULT_TIMETABLE_SLOTS: TimetableSlot[] = [
  // 1. Bermuda Classic: Per Kill (6:00 AM – 11:45 AM IST)
  { slotNumber: 1, matchId: 'bm_solo_kill_30', matchType: 'Solo', startMinutesIst: 360, durationMinutes: 45, gapAfterMinutes: 15 },
  { slotNumber: 2, matchId: 'bm_solo_kill_60', matchType: 'Solo', startMinutesIst: 420, durationMinutes: 45, gapAfterMinutes: 15 },
  { slotNumber: 3, matchId: 'bm_duo_kill_30', matchType: 'Duo', startMinutesIst: 480, durationMinutes: 45, gapAfterMinutes: 15 },
  { slotNumber: 4, matchId: 'bm_duo_kill_60', matchType: 'Duo', startMinutesIst: 540, durationMinutes: 45, gapAfterMinutes: 15 },
  { slotNumber: 5, matchId: 'bm_squad_kill_30', matchType: 'Squad', startMinutesIst: 600, durationMinutes: 45, gapAfterMinutes: 15 },
  { slotNumber: 6, matchId: 'bm_squad_kill_60', matchType: 'Squad', startMinutesIst: 660, durationMinutes: 45, gapAfterMinutes: 15 },
  // 2. Bermuda Classic: Top Prize (12:00 PM – 5:45 PM IST)
  { slotNumber: 7, matchId: 'bm_solo_top_30', matchType: 'Solo', startMinutesIst: 720, durationMinutes: 45, gapAfterMinutes: 15 },
  { slotNumber: 8, matchId: 'bm_solo_top_60', matchType: 'Solo', startMinutesIst: 780, durationMinutes: 45, gapAfterMinutes: 15 },
  { slotNumber: 9, matchId: 'bm_duo_top_30', matchType: 'Duo', startMinutesIst: 840, durationMinutes: 45, gapAfterMinutes: 15 },
  { slotNumber: 10, matchId: 'bm_duo_top_60', matchType: 'Duo', startMinutesIst: 900, durationMinutes: 45, gapAfterMinutes: 15 },
  { slotNumber: 11, matchId: 'bm_squad_top_30', matchType: 'Squad', startMinutesIst: 960, durationMinutes: 45, gapAfterMinutes: 15 },
  { slotNumber: 12, matchId: 'bm_squad_top_60', matchType: 'Squad', startMinutesIst: 1020, durationMinutes: 45, gapAfterMinutes: 15 },
  // 3. Lone Wolf (6:00 PM – 9:45 PM IST)
  { slotNumber: 13, matchId: 'lw_1v1_30', matchType: '1v1', startMinutesIst: 1080, durationMinutes: 45, gapAfterMinutes: 15 },
  { slotNumber: 14, matchId: 'lw_1v1_60', matchType: '1v1', startMinutesIst: 1140, durationMinutes: 45, gapAfterMinutes: 15 },
  { slotNumber: 15, matchId: 'lw_2v2_30', matchType: '2v2', startMinutesIst: 1200, durationMinutes: 45, gapAfterMinutes: 15 },
  { slotNumber: 16, matchId: 'lw_2v2_60', matchType: '2v2', startMinutesIst: 1260, durationMinutes: 45, gapAfterMinutes: 15 },
  // 4. Clash Squad: Headshot Only (10:00 PM – 10:45 PM IST)
  { slotNumber: 17, matchId: 'cs_hs_4v4_120', matchType: '4v4', startMinutesIst: 1320, durationMinutes: 45, gapAfterMinutes: 0 },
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
  if (slots.length === 0) {
    return 'Timetable must contain at least 1 match slot.';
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
      const restGap = slot.startMinutesIst - (prev.startMinutesIst + prev.durationMinutes);
      if (restGap < 0) {
        return `Match ${i + 1} overlaps with Match ${i}.`;
      }
    }
  }

  return null;
}
