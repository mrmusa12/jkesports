import { useState } from 'react';
import { Crosshair, Trophy, Users } from 'lucide-react';
import { BURMUNDA_MODES, MODE_TEAM_RULES } from '../lib/burmundaConfig';
import type { MatchParticipant, MatchType, RewardType, TournamentMatch } from '../types';
import { MatchCard } from './MatchCard';

interface BurmundaClassicSectionProps {
  matches: TournamentMatch[];
  joinedMap: Map<string, MatchParticipant>;
  modeFilter?: 'All' | MatchType;
  rewardFilter?: 'All' | RewardType;
  onJoinClick: (match: TournamentMatch) => void;
  onViewRoomClick: () => void;
}

export function BurmundaClassicSection({
  matches,
  joinedMap,
  modeFilter = 'All',
  rewardFilter = 'All',
  onJoinClick,
  onViewRoomClick,
}: BurmundaClassicSectionProps) {
  const [quickMode, setQuickMode] = useState<'All' | MatchType>('Solo');
  const effectiveModeFilter = modeFilter !== 'All' ? modeFilter : quickMode;
  const activeModes = effectiveModeFilter === 'All' ? BURMUNDA_MODES : [effectiveModeFilter];

  const groupedModes = activeModes
    .map((mode) => {
      const modeMatches = matches.filter((m) => m.matchType === mode);
      const perKillMatches =
        rewardFilter === 'top_prize'
          ? []
          : modeMatches
              .filter((m) => m.rewardType === 'per_kill')
              .sort((a, b) => a.entryFee - b.entryFee);
      const topPrizeMatches =
        rewardFilter === 'per_kill'
          ? []
          : modeMatches
              .filter((m) => m.rewardType === 'top_prize')
              .sort((a, b) => a.entryFee - b.entryFee);

      return {
        mode,
        teamInfo: MODE_TEAM_RULES[mode],
        perKillMatches,
        topPrizeMatches,
        hasAny: perKillMatches.length > 0 || topPrizeMatches.length > 0,
      };
    })
    .filter((g) => g.hasAny);

  if (groupedModes.length === 0) {
    return null;
  }

  return (
    <div className="space-y-6">
      {modeFilter === 'All' && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {(['Solo', 'Duo', 'Squad', 'All'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setQuickMode(m)}
              className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                quickMode === m
                  ? 'bg-gradient-to-r from-red-600 to-orange-500 text-white border-transparent'
                  : 'bg-[#141418] border-zinc-800 text-zinc-300 hover:border-zinc-700'
              }`}
            >
              {m === 'All' ? 'Show All Modes' : `${m} Match`}
            </button>
          ))}
        </div>
      )}

      {groupedModes.map((group) => (
        <section
          key={group.mode}
          className="p-4 sm:p-6 rounded-2xl bg-[#111115] border border-zinc-800/90 space-y-6"
        >
          {/* Mode Heading: Solo / Duo / Squad */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-zinc-800">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-red-600/25 to-orange-500/20 border border-orange-500/30 flex items-center justify-center text-orange-400">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-display text-2xl font-bold text-white uppercase tracking-wide">
                  {group.mode} Match
                </h3>
                <p className="text-xs text-zinc-400">
                  {group.teamInfo.teamCountLabel} · Max {group.teamInfo.maxSlotsPerUser} slot
                  {group.teamInfo.maxSlotsPerUser > 1 ? 's' : ''} per booking
                </p>
              </div>
            </div>
            <span className="text-xs font-medium text-orange-300 bg-orange-500/10 border border-orange-500/30 rounded-lg px-3 py-1.5 self-start sm:self-auto">
              BURMUNDA CLASSIC
            </span>
          </div>

          <div className="space-y-6">
            {/* A. PER KILL MATCH */}
            {group.perKillMatches.length > 0 && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Crosshair className="w-4 h-4 text-orange-400" />
                    <h4 className="font-display text-lg font-bold text-white tracking-wide">
                      TYPE B · PER KILL MATCHES
                    </h4>
                  </div>
                  <p className="text-xs text-zinc-400">
                    Final reward = Verified kills × Per-kill rate (Top 1/2/3 rank prizes not applied)
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {group.perKillMatches.map((m) => (
                    <MatchCard
                      key={m.id}
                      match={m}
                      isJoined={joinedMap.has(m.id)}
                      joinedBooking={joinedMap.get(m.id)}
                      onJoinClick={onJoinClick}
                      onViewRoomClick={onViewRoomClick}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* B. TOP PRIZE MATCH */}
            {group.topPrizeMatches.length > 0 && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Trophy className="w-4 h-4 text-amber-400" />
                    <h4 className="font-display text-lg font-bold text-white tracking-wide">
                      TYPE A · TOP 1, TOP 2 &amp; TOP 3 PRIZE MATCHES
                    </h4>
                  </div>
                  <p className="text-xs text-zinc-400">
                    Fixed rank prizes for {group.mode === 'Solo' ? 'individual winners' : 'winning teams'} — kill bonuses not combined
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {group.topPrizeMatches.map((m) => (
                    <MatchCard
                      key={m.id}
                      match={m}
                      isJoined={joinedMap.has(m.id)}
                      joinedBooking={joinedMap.get(m.id)}
                      onJoinClick={onJoinClick}
                      onViewRoomClick={onViewRoomClick}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      ))}
    </div>
  );
}
