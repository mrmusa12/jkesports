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
    <section className="space-y-4">
      <div className="p-4 sm:p-6 rounded-2xl bg-[#141418] border border-zinc-800 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-orange-500/15 border border-orange-500/30 text-orange-400 flex items-center justify-center shrink-0">
              <CalendarClock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
                JK ESPORTS – Daily Matches Timetable (IST)
              </h2>
              <p className="text-xs sm:text-sm text-zinc-400 mt-0.5">
                Start: <span className="text-zinc-200 font-semibold">{startStr}</span> · End:{' '}
                <span className="text-zinc-200 font-semibold">{endStr}</span> · Bermuda Classic, Lone Wolf &amp; Clash Squad · Sequential unlock
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
            <span className="px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-orange-300">
              Total: {slots.length} Matches
            </span>
            <span className="px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-200">
              4 Categories
            </span>
            <span className="px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-emerald-300 inline-flex items-center gap-1">
              <Clock className="w-3 h-3" />
              All Times IST
            </span>
          </div>
        </div>

        {/* Desktop Timetable Table */}
        <div className="hidden md:block overflow-x-auto rounded-xl border border-zinc-800">
          <table className="w-full text-left text-xs">
            <thead className="bg-zinc-900/90 text-zinc-400 border-b border-zinc-800">
              <tr>
                <th className="py-3 px-4">Match</th>
                <th className="py-3 px-4">Mode</th>
                <th className="py-3 px-4">Start Time (IST)</th>
                <th className="py-3 px-4">Max End (IST)</th>
                <th className="py-3 px-4">Duration / Gap</th>
                <th className="py-3 px-4">Room Details</th>
                <th className="py-3 px-4 text-right">Status / Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80">
              {slots.map((slot) => {
                const match = matchById.get(slot.matchId);
                const joined = match ? joinedMap.has(match.id) : false;
                const regState = match ? getMatchRegistrationState(match) : 'locked';
                const displayStatus = match ? getMatchDisplayStatus(match) : 'upcoming';
                const extraInfo = match ? isInExtraJoiningWindow(match) : null;
                const endMin = slot.startMinutesIst + slot.durationMinutes;
                return (
                  <tr key={slot.slotNumber} className="hover:bg-zinc-900/40 transition-colors">
                    <td className="py-3 px-4 font-display text-sm font-bold text-white">
                      Match {slot.slotNumber}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-md font-semibold ${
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
                    <td className="py-3 px-4 font-mono-num font-bold text-white">
                      {formatMinutesAsIst12h(slot.startMinutesIst)}
                    </td>
                    <td className="py-3 px-4 font-mono-num text-zinc-300">
                      {formatMinutesAsIst12h(endMin)}
                    </td>
                    <td className="py-3 px-4 text-zinc-400">
                      {slot.durationMinutes}m play
                      {slot.gapAfterMinutes > 0 ? ` · ${slot.gapAfterMinutes}m gap` : ' · Final'}
                    </td>
                    <td className="py-3 px-4 text-zinc-300">
                      {match ? (
                        <span>
                          {match.rewardType === 'per_kill'
                            ? `Per Kill (₹${match.perKillReward}/kill)`
                            : match.prizeMode === 'winner_per_player' && match.winnerPerPlayer
                            ? `Winner ₹${match.winnerPerPlayer}/player`
                            : match.prizeMode === 'team_winner'
                            ? `Winning Squad ₹${match.prizePool}`
                            : `Top Prize ₹${match.prizePool}`}
                          {' · '}
                          <span className="font-mono-num text-orange-400">
                            ₹{match.entryFee}/player
                          </span>
                          {' · '}
                          <span className="text-zinc-400">
                            {match.slotsFilled}/{match.maxSlots} slots
                          </span>
                        </span>
                      ) : (
                        'Scheduled Match'
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {!match ? (
                        <span className="text-zinc-500">Coming Soon</span>
                      ) : joined ? (
                        <button
                          type="button"
                          onClick={onViewRoomClick}
                          className="min-h-[34px] px-3 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 font-semibold inline-flex items-center gap-1"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Joined
                        </button>
                      ) : regState === 'open' ? (
                        <button
                          type="button"
                          onClick={() => onJoinClick(match)}
                          className="min-h-[34px] px-3.5 rounded-lg bg-gradient-to-r from-red-600 to-orange-500 text-white font-semibold hover:opacity-95 inline-flex items-center gap-1.5"
                        >
                          <span>JOIN NOW · ₹{match.entryFee}</span>
                          {extraInfo && (extraInfo.activeInWindow || extraInfo.pastStartExtended) && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/30">+10m</span>
                          )}
                        </button>
                      ) : displayStatus === 'ongoing' ? (
                        <span className="inline-flex px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 font-semibold">
                          LIVE · ONGOING
                        </span>
                      ) : regState === 'locked' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-400 font-semibold">
                          <Lock className="w-3 h-3" />
                          COMING SOON
                        </span>
                      ) : regState === 'full' ? (
                        <span className="inline-flex px-2.5 py-1 rounded-lg bg-amber-950/60 border border-amber-700/40 text-amber-300 font-semibold">
                          FULL
                        </span>
                      ) : (
                        <span className="text-zinc-500 capitalize font-medium">{regState}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile Timetable Grid */}
        <div className="md:hidden grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {slots.map((slot) => {
            const match = matchById.get(slot.matchId);
            const joined = match ? joinedMap.has(match.id) : false;
            const regState = match ? getMatchRegistrationState(match) : 'locked';
            const displayStatus = match ? getMatchDisplayStatus(match) : 'upcoming';
            const endMin = slot.startMinutesIst + slot.durationMinutes;
            return (
              <div
                key={slot.slotNumber}
                className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
                  regState === 'open'
                    ? 'bg-zinc-900 border-orange-500/40'
                    : 'bg-zinc-900 border-zinc-800'
                }`}
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-display text-sm font-bold text-white">
                      Match {slot.slotNumber}
                    </span>
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-orange-500/15 text-orange-300">
                      {slot.matchType}
                    </span>
                  </div>
                  <p className="font-mono-num text-xs font-bold text-zinc-100">
                    {formatMinutesAsIst12h(slot.startMinutesIst)} – {formatMinutesAsIst12h(endMin)}
                  </p>
                  <p className="text-[11px] text-zinc-400 truncate">
                    {match
                      ? `${match.rewardType === 'per_kill' ? `₹${match.perKillReward}/kill` : `Pool ₹${match.prizePool}`} · ₹${match.entryFee} · ${match.slotsFilled}/${match.maxSlots}`
                      : `${slot.durationMinutes}m max`}
                  </p>
                </div>

                {match &&
                  (joined ? (
                    <button
                      type="button"
                      onClick={onViewRoomClick}
                      className="min-h-[44px] px-3.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-semibold shrink-0"
                    >
                      Joined
                    </button>
                  ) : regState === 'open' ? (
                    <button
                      type="button"
                      onClick={() => onJoinClick(match)}
                      className="min-h-[44px] px-3.5 rounded-lg bg-gradient-to-r from-red-600 to-orange-500 text-white text-xs font-semibold shrink-0"
                    >
                      JOIN NOW
                    </button>
                  ) : displayStatus === 'ongoing' ? (
                    <span className="text-[11px] text-emerald-300 font-semibold shrink-0">
                      LIVE · ONGOING
                    </span>
                  ) : regState === 'locked' ? (
                    <span className="inline-flex items-center gap-1 text-[11px] text-zinc-400 font-semibold shrink-0">
                      <Lock className="w-3 h-3" />
                      LOCKED
                    </span>
                  ) : regState === 'full' ? (
                    <span className="text-[11px] text-amber-300 font-semibold shrink-0">FULL</span>
                  ) : (
                    <span className="text-[11px] text-zinc-500 capitalize shrink-0">
                      {regState}
                    </span>
                  ))}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
