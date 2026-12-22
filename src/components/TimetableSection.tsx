import { useEffect, useState } from 'react';
import { CalendarClock, Clock, Lock, ShieldCheck } from 'lucide-react';
import { formatMinutesAsIst12h } from '../lib/timetableConfig';
import {
  getMatchDisplayStatus,
  getMatchRegistrationState,
  isInExtraJoiningWindow,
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
  const [slots, setSlots] = useState<TimetableSlot[]>([]);

  useEffect(() => {
    void getTimetable().then(setSlots);
  }, [matches]);

  if (slots.length === 0) return null;

  const matchById = new Map(matches.map((m) => [m.id, m]));
  const startStr = formatMinutesAsIst12h(slots[0].startMinutesIst);
  const lastSlot = slots[slots.length - 1];
  const endStr = formatMinutesAsIst12h(lastSlot.startMinutesIst + lastSlot.durationMinutes);

  return (
    <section className="rounded-[11px] bg-[#141418] border border-zinc-800 p-2.5 sm:p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-zinc-800/80">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-orange-500/15 border border-orange-500/30 text-orange-400 flex items-center justify-center shrink-0">
            <CalendarClock className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-[15px] sm:text-base font-bold text-white leading-tight truncate">
              Daily Schedule (IST)
            </h2>
            <p className="text-[10px] text-zinc-400 truncate">
              {startStr} – {endStr} · {slots.length} matches · 4 categories
            </p>
          </div>
        </div>

        <span className="px-2 py-0.5 rounded-md bg-zinc-900 border border-zinc-800 text-[10px] font-medium text-emerald-300 inline-flex items-center gap-1 shrink-0">
          <Clock className="w-2.5 h-2.5" />
          IST
        </span>
      </div>

      {/* Desktop Compact Timetable Table */}
      <div className="hidden md:block overflow-x-auto rounded-lg border border-zinc-800/90">
        <table className="w-full text-left text-[11px]">
          <thead className="bg-zinc-900/90 text-zinc-400 border-b border-zinc-800 text-[10px] uppercase tracking-wider">
            <tr>
              <th className="py-1.5 px-2.5 font-semibold">#</th>
              <th className="py-1.5 px-2.5 font-semibold">Mode</th>
              <th className="py-1.5 px-2.5 font-semibold">Start (IST)</th>
              <th className="py-1.5 px-2.5 font-semibold">End (IST)</th>
              <th className="py-1.5 px-2.5 font-semibold">Details</th>
              <th className="py-1.5 px-2.5 font-semibold text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70">
            {slots.map((slot) => {
              const match = matchById.get(slot.matchId);
              const joined = match ? joinedMap.has(match.id) : false;
              const regState = match ? getMatchRegistrationState(match) : 'locked';
              const displayStatus = match ? getMatchDisplayStatus(match) : 'upcoming';
              const extraInfo = match ? isInExtraJoiningWindow(match) : null;
              const endMin = slot.startMinutesIst + slot.durationMinutes;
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
                          : slot.matchType === 'Squad'
                          ? 'bg-red-500/15 text-red-300'
                          : slot.matchType === '1v1' || slot.matchType === '2v2'
                          ? 'bg-cyan-500/15 text-cyan-300'
                          : 'bg-rose-500/15 text-rose-300'
                      }`}
                    >
                      {slot.matchType}
                    </span>
                  </td>
                  <td className="py-1.5 px-2.5 font-mono-num font-semibold text-white whitespace-nowrap">
                    {formatMinutesAsIst12h(slot.startMinutesIst)}
                  </td>
                  <td className="py-1.5 px-2.5 font-mono-num text-zinc-400 whitespace-nowrap">
                    {formatMinutesAsIst12h(endMin)}
                  </td>
                  <td className="py-1.5 px-2.5 text-zinc-300 truncate max-w-[320px]">
                    {match ? (
                      <span>
                        {match.rewardType === 'per_kill'
                          ? `₹${match.perKillReward}/kill`
                          : match.prizeMode === 'winner_per_player' && match.winnerPerPlayer
                          ? `Win ₹${match.winnerPerPlayer}/pl`
                          : match.prizeMode === 'team_winner'
                          ? `Squad ₹${match.prizePool}`
                          : `Top ₹${match.prizePool}`}
                        {' · '}
                        <span className="font-mono-num text-orange-400">₹{match.entryFee}</span>
                        {' · '}
                        <span className="text-zinc-400 font-mono-num">
                          {match.slotsFilled}/{match.maxSlots}
                        </span>
                      </span>
                    ) : (
                      `${slot.durationMinutes}m play`
                    )}
                  </td>
                  <td className="py-1.5 px-2.5 text-right whitespace-nowrap">
                    {!match ? (
                      <span className="text-[10px] text-zinc-500">Soon</span>
                    ) : joined ? (
                      <button
                        type="button"
                        onClick={onViewRoomClick}
                        className="h-7 px-2.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <ShieldCheck className="w-3 h-3" />
                        Joined
                      </button>
                    ) : regState === 'open' ? (
                      <button
                        type="button"
                        onClick={() => onJoinClick(match)}
                        className="h-7 px-2.5 rounded-md bg-gradient-to-r from-red-600 to-orange-500 text-white text-[11px] font-semibold hover:opacity-95 inline-flex items-center gap-1"
                      >
                        <span>Join ₹{match.entryFee}</span>
                        {extraInfo && (extraInfo.activeInWindow || extraInfo.pastStartExtended) && (
                          <span className="text-[9px] px-1 rounded bg-black/30">+10m</span>
                        )}
                      </button>
                    ) : displayStatus === 'ongoing' ? (
                      <span className="inline-flex px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 text-[10px] font-semibold">
                        LIVE
                      </span>
                    ) : regState === 'locked' ? (
                      <span className="inline-flex items-center gap-1 text-[10px] text-zinc-400 font-medium">
                        <Lock className="w-2.5 h-2.5" />
                        Locked
                      </span>
                    ) : regState === 'full' ? (
                      <span className="inline-flex px-2 py-0.5 rounded bg-amber-950/60 border border-amber-700/40 text-amber-300 text-[10px] font-semibold">
                        FULL
                      </span>
                    ) : (
                      <span className="text-[10px] text-zinc-500 capitalize">{regState}</span>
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
          const regState = match ? getMatchRegistrationState(match) : 'locked';
          const displayStatus = match ? getMatchDisplayStatus(match) : 'upcoming';
          return (
            <div
              key={slot.slotNumber}
              className={`px-2 py-1.5 flex items-center justify-between gap-2 min-w-0 ${
                regState === 'open' ? 'bg-orange-500/[0.06]' : ''
              }`}
            >
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                <span className="font-mono-num text-[10px] font-semibold text-zinc-400 w-6 shrink-0">
                  M{slot.slotNumber}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 leading-none ${
                    slot.matchType === 'Solo'
                      ? 'bg-orange-500/15 text-orange-300'
                      : slot.matchType === 'Duo'
                      ? 'bg-amber-500/15 text-amber-300'
                      : slot.matchType === 'Squad'
                      ? 'bg-red-500/15 text-red-300'
                      : slot.matchType === '1v1' || slot.matchType === '2v2'
                      ? 'bg-cyan-500/15 text-cyan-300'
                      : 'bg-rose-500/15 text-rose-300'
                  }`}
                >
                  {slot.matchType}
                </span>
                <span className="font-mono-num text-[11px] font-medium text-zinc-100 whitespace-nowrap shrink-0">
                  {formatMinutesAsIst12h(slot.startMinutesIst).replace(' ', '')}
                </span>
                {match && (
                  <span className="font-mono-num text-[10px] text-orange-300/90 whitespace-nowrap truncate">
                    ₹{match.entryFee}
                  </span>
                )}
              </div>

              <div className="shrink-0">
                {!match ? (
                  <span className="text-[10px] text-zinc-500">Soon</span>
                ) : joined ? (
                  <button
                    type="button"
                    onClick={onViewRoomClick}
                    className="h-7 px-2 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-400 text-[10px] font-semibold"
                  >
                    Joined
                  </button>
                ) : regState === 'open' ? (
                  <button
                    type="button"
                    onClick={() => onJoinClick(match)}
                    className="h-7 px-2.5 rounded-md bg-gradient-to-r from-red-600 to-orange-500 text-white text-[10px] font-semibold"
                  >
                    Join
                  </button>
                ) : displayStatus === 'ongoing' ? (
                  <span className="text-[10px] text-emerald-300 font-semibold">LIVE</span>
                ) : regState === 'locked' ? (
                  <span className="inline-flex items-center gap-0.5 text-[10px] text-zinc-500 font-medium">
                    <Lock className="w-2.5 h-2.5" />
                    Locked
                  </span>
                ) : regState === 'full' ? (
                  <span className="text-[10px] text-amber-300 font-semibold">FULL</span>
                ) : (
                  <span className="text-[10px] text-zinc-500 capitalize">{regState}</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
