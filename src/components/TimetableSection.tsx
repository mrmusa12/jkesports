import { useEffect, useState } from 'react';
import { CalendarClock, Clock, ShieldCheck } from 'lucide-react';
import { DEFAULT_TIMETABLE_SLOTS, formatMinutesAsIst12h } from '../lib/timetableConfig';
import {
  getEffectiveJoiningDeadlineMs,
  getMatchDisplayStatus,
  getMatchRegistrationState,
} from '../lib/sequentialEngine';
import { getTimetable } from '../services/localDatabase';
import type { MatchParticipant, TimetableSlot, TournamentMatch } from '../types';

interface TimetableSectionProps {
  matches: TournamentMatch[];
  joinedMap: Map<string, MatchParticipant>;
  onJoinClick: (match: TournamentMatch) => void;
  onViewRoomClick: () => void;
}

export function TimetableSection({
  matches,
  joinedMap,
  onJoinClick,
  onViewRoomClick,
}: TimetableSectionProps) {
  const [slots, setSlots] = useState<TimetableSlot[]>(DEFAULT_TIMETABLE_SLOTS);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    void getTimetable().then((list) => {
      if (list.length > 0) setSlots(list.slice(0, 3));
    });
  }, [matches]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  if (slots.length === 0) return null;

  const matchById = new Map(matches.map((m) => [m.id, m]));
  const startStr = formatMinutesAsIst12h(slots[0].startMinutesIst);
  const lastSlot = slots[slots.length - 1];
  const endStr = formatMinutesAsIst12h(lastSlot.startMinutesIst);

  const renderStatus = (match?: TournamentMatch) => {
    if (!match) return { label: 'UPCOMING', cls: 'bg-orange-500/15 border-orange-500/40 text-orange-300', canJoin: false };
    const regState = getMatchRegistrationState(match, nowMs);
    const displayStatus = getMatchDisplayStatus(match, nowMs);
    const deadlineMs = getEffectiveJoiningDeadlineMs({
      scheduledAtMs: match.scheduledAt.toMillis(),
      joiningDeadlineMs: match.joiningDeadline?.toMillis(),
    });
    const deadlinePassed = nowMs >= deadlineMs;

    if (
      regState === 'cancelled' ||
      displayStatus === 'cancelled' ||
      displayStatus === 'refund_processing' ||
      displayStatus === 'refunded'
    ) {
      return {
        label:
          displayStatus === 'refunded'
            ? 'REFUNDED'
            : displayStatus === 'refund_processing'
            ? 'REFUNDING'
            : 'CANCELLED',
        cls: 'bg-red-950/75 border-red-500/45 text-red-300',
        canJoin: false,
      };
    }
    if (displayStatus === 'ongoing') {
      return { label: 'LIVE', cls: 'bg-emerald-950/80 border-emerald-400/50 text-emerald-300', canJoin: false };
    }
    if (displayStatus === 'confirmed' || displayStatus === 'room_released' || regState === 'full') {
      return {
        label: displayStatus === 'room_released' ? 'ROOM READY' : 'CONFIRMED',
        cls: 'bg-emerald-950/75 border-emerald-500/45 text-emerald-300',
        canJoin: false,
      };
    }
    if (regState === 'completed') {
      return { label: 'DONE', cls: 'bg-zinc-900 border-zinc-700 text-zinc-400', canJoin: false };
    }
    if (deadlinePassed || regState === 'closed') {
      return { label: 'CLOSED', cls: 'bg-red-950/60 border-red-500/40 text-red-300', canJoin: false };
    }
    return { label: 'JOINING', cls: 'bg-orange-950/70 border-orange-500/45 text-orange-300', canJoin: regState === 'open' };
  };

  return (
    <section className="rounded-[11px] bg-[#141418] border border-zinc-800 p-2.5 sm:p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-zinc-800/80">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-orange-500/15 border border-orange-500/30 text-orange-400 flex items-center justify-center shrink-0">
            <CalendarClock className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-[15px] sm:text-base font-bold text-white leading-tight truncate">
              Daily 3-Match Schedule (IST)
            </h2>
            <p className="text-[10px] text-zinc-400 truncate">
              {startStr} – {endStr} · Room &amp; deadline 15 min before start
            </p>
          </div>
        </div>

        <span className="px-2 py-0.5 rounded-md bg-zinc-900 border border-zinc-800 text-[10px] font-medium text-emerald-300 inline-flex items-center gap-1 shrink-0">
          <Clock className="w-2.5 h-2.5" />
          IST
        </span>
      </div>

      {/* Desktop Compact Schedule Table */}
      <div className="hidden md:block overflow-x-auto rounded-lg border border-zinc-800/90">
        <table className="w-full text-left text-[11px]">
          <thead className="bg-zinc-900/90 text-zinc-400 border-b border-zinc-800 text-[10px] uppercase tracking-wider">
            <tr>
              <th className="py-1.5 px-2.5 font-semibold">#</th>
              <th className="py-1.5 px-2.5 font-semibold">Mode</th>
              <th className="py-1.5 px-2.5 font-semibold">Type</th>
              <th className="py-1.5 px-2.5 font-semibold">Start (IST)</th>
              <th className="py-1.5 px-2.5 font-semibold">Deadline</th>
              <th className="py-1.5 px-2.5 font-semibold">Slots</th>
              <th className="py-1.5 px-2.5 font-semibold text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70">
            {slots.map((slot) => {
              const match = matchById.get(slot.matchId);
              const joined = match ? joinedMap.has(match.id) : false;
              const status = renderStatus(match);
              const deadlineMin = slot.startMinutesIst - 15;
              return (
                <tr key={slot.slotNumber} className="hover:bg-zinc-900/40 transition-colors">
                  <td className="py-1.5 px-2.5 font-mono-num font-semibold text-white whitespace-nowrap">
                    M{slot.slotNumber}
                  </td>
                  <td className="py-1.5 px-2.5 whitespace-nowrap">
                    <span
                      className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                        slot.matchType === 'Solo'
                          ? 'bg-orange-500/15 text-orange-300'
                          : slot.matchType === 'Duo'
                          ? 'bg-amber-500/15 text-amber-300'
                          : 'bg-red-500/15 text-red-300'
                      }`}
                    >
                      {slot.matchType}
                    </span>
                  </td>
                  <td className="py-1.5 px-2.5 text-zinc-300 whitespace-nowrap">
                    {match?.rewardType === 'per_kill' || slot.matchType === 'Solo'
                      ? 'Per Kill'
                      : '4v4 Team'}
                  </td>
                  <td className="py-1.5 px-2.5 font-mono-num font-semibold text-white whitespace-nowrap">
                    {formatMinutesAsIst12h(slot.startMinutesIst)}
                  </td>
                  <td className="py-1.5 px-2.5 font-mono-num text-zinc-400 whitespace-nowrap">
                    {formatMinutesAsIst12h(deadlineMin)}
                  </td>
                  <td className="py-1.5 px-2.5 font-mono-num text-zinc-200 whitespace-nowrap">
                    {match ? `${match.slotsFilled}/${match.maxSlots}` : '0/48'}
                  </td>
                  <td className="py-1.5 px-2.5 text-right whitespace-nowrap">
                    {joined ? (
                      <button
                        type="button"
                        onClick={onViewRoomClick}
                        className="h-7 px-2.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-semibold inline-flex items-center gap-1"
                      >
                        <ShieldCheck className="w-3 h-3" />
                        Joined
                      </button>
                    ) : match && status.canJoin ? (
                      <button
                        type="button"
                        onClick={() => onJoinClick(match)}
                        className="h-7 px-2.5 rounded-md bg-gradient-to-r from-red-600 to-orange-500 text-white text-[10px] font-semibold hover:opacity-95"
                      >
                        Join ₹{match.entryFee}
                      </button>
                    ) : (
                      <span className={`inline-flex px-2 py-0.5 rounded border text-[10px] font-semibold ${status.cls}`}>
                        {status.label}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Compact Single-Row Schedule List */}
      <div className="md:hidden rounded-lg border border-zinc-800/90 divide-y divide-zinc-800/70 overflow-hidden bg-zinc-950/40">
        {slots.map((slot) => {
          const match = matchById.get(slot.matchId);
          const joined = match ? joinedMap.has(match.id) : false;
          const status = renderStatus(match);
          return (
            <div
              key={slot.slotNumber}
              className="px-2 py-1.5 flex items-center justify-between gap-2 min-w-0"
            >
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                <span className="font-mono-num text-[10px] font-semibold text-zinc-400 w-5 shrink-0">
                  M{slot.slotNumber}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 leading-none ${
                    slot.matchType === 'Solo'
                      ? 'bg-orange-500/15 text-orange-300'
                      : slot.matchType === '4v4'
                      ? 'bg-red-500/15 text-red-300'
                      : 'bg-amber-500/15 text-amber-300'
                  }`}
                >
                  {slot.matchType}
                </span>
                <span className="font-mono-num text-[11px] font-medium text-zinc-100 whitespace-nowrap shrink-0">
                  {formatMinutesAsIst12h(slot.startMinutesIst).replace(' ', '')}
                </span>
                {match && (
                  <span className="font-mono-num text-[10px] text-zinc-400 whitespace-nowrap truncate">
                    {match.slotsFilled}/{match.maxSlots}
                  </span>
                )}
              </div>

              <div className="shrink-0">
                {joined ? (
                  <button
                    type="button"
                    onClick={onViewRoomClick}
                    className="h-6 px-2 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-semibold"
                  >
                    Joined
                  </button>
                ) : match && status.canJoin ? (
                  <button
                    type="button"
                    onClick={() => onJoinClick(match)}
                    className="h-6 px-2 rounded bg-gradient-to-r from-red-600 to-orange-500 text-white text-[10px] font-semibold"
                  >
                    Join
                  </button>
                ) : (
                  <span className={`inline-flex px-1.5 py-0.5 rounded border text-[9px] font-semibold ${status.cls}`}>
                    {status.label}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
