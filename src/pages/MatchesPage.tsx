import { useMemo, useState } from 'react';
import { Calendar } from 'lucide-react';
import type { MatchParticipant, MatchType, RewardType, TournamentMatch } from '../types';
import { isBurmundaClassicMatch } from '../lib/burmundaConfig';
import { BurmundaClassicSection } from '../components/BurmundaClassicSection';
import { LiveSequenceBanner } from '../components/LiveSequenceBanner';
import { MatchCard } from '../components/MatchCard';
import { TimetableSection } from '../components/TimetableSection';

interface MatchesPageProps {
  matches: TournamentMatch[];
  joinedMatchIds: Set<string>;
  joinedMatches?: MatchParticipant[];
  onJoinClick: (match: TournamentMatch) => void;
  onNavigate: (tab: string) => void;
}

export function MatchesPage({
  matches,
  joinedMatchIds,
  joinedMatches = [],
  onJoinClick,
  onNavigate,
}: MatchesPageProps) {
  const [tab, setTab] = useState<'upcoming' | 'today' | 'results'>('upcoming');
  const [modeFilter, setModeFilter] = useState<'All' | MatchType>('All');
  const [rewardFilter, setRewardFilter] = useState<'All' | RewardType>('All');

  const joinedMap = useMemo(() => {
    const map = new Map<string, MatchParticipant>();
    joinedMatches.forEach((jm) => map.set(jm.matchId, jm));
    return map;
  }, [joinedMatches]);

  const now = new Date();
  const isSameIstDay = (d: Date) => {
    const fmt = (dt: Date) =>
      new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(dt);
    return fmt(d) === fmt(now);
  };

  const tabFiltered = matches.filter((m) => {
    if (tab === 'results') {
      return m.status === 'completed' || m.status === 'cancelled';
    }
    if (tab === 'today') {
      return (m.status === 'upcoming' || m.status === 'live') && isSameIstDay(m.scheduledAt.toDate());
    }
    return m.status === 'upcoming' || m.status === 'live';
  });

  const burmundaMatches = tabFiltered.filter((m) =>
    isBurmundaClassicMatch(m.mapName, m.tournamentGroup)
  );
  const otherMatches = tabFiltered.filter(
    (m) =>
      !isBurmundaClassicMatch(m.mapName, m.tournamentGroup) &&
      (modeFilter === 'All' || m.matchType === modeFilter) &&
      (rewardFilter === 'All' || m.rewardType === rewardFilter)
  );

  const hasBurmundaForFilter = burmundaMatches.some(
    (m) =>
      (modeFilter === 'All' || m.matchType === modeFilter) &&
      (rewardFilter === 'All' || m.rewardType === rewardFilter)
  );

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-white">BURMUNDA CLASSIC</h1>
          <p className="text-sm text-zinc-400 mt-1">
            Solo, Duo &amp; Squad rooms · Per Kill Match (₹20/₹40 per kill) &amp; Top Prize Match
          </p>
        </div>

        <div className="w-full sm:w-auto grid grid-cols-3 sm:flex items-center gap-1 p-1 bg-[#141418] border border-zinc-800 rounded-xl">
          {(
            [
              { id: 'upcoming', label: 'All Open' },
              { id: 'today', label: 'Today (IST)' },
              { id: 'results', label: 'Results' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`min-h-[44px] px-2 sm:px-4 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                tab === t.id
                  ? 'bg-gradient-to-r from-red-600 to-orange-500 text-white'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <LiveSequenceBanner
        matches={matches}
        joinedMatchIds={joinedMatchIds}
        joinedMatches={joinedMatches}
        onJoinClick={onJoinClick}
        onNavigate={onNavigate}
      />

      {/* Mode & Match Type Filters */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 max-w-full">
          {(['All', 'Solo', 'Duo', 'Squad'] as const).map((mode) => (
            <button
              key={mode}
              onClick={() => setModeFilter(mode)}
              className={`min-h-[44px] px-4 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap shrink-0 ${
                modeFilter === mode
                  ? 'bg-zinc-100 text-zinc-950 border-zinc-100'
                  : 'bg-[#141418] border-zinc-800 text-zinc-300 hover:border-zinc-700'
              }`}
            >
              {mode === 'All' ? 'All Modes' : `${mode} Match`}
            </button>
          ))}
        </div>

        <div className="w-full sm:w-auto flex items-center gap-1 p-1 bg-[#141418] border border-zinc-800 rounded-xl overflow-x-auto max-w-full">
          {(
            [
              { id: 'All', label: 'All Types' },
              { id: 'per_kill', label: 'Per Kill Match' },
              { id: 'top_prize', label: 'Top Prize Match' },
            ] as const
          ).map((rf) => (
            <button
              key={rf.id}
              onClick={() => setRewardFilter(rf.id)}
              className={`flex-1 sm:flex-initial min-h-[44px] px-3 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                rewardFilter === rf.id
                  ? 'bg-orange-500 text-zinc-950'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {rf.label}
            </button>
          ))}
        </div>
      </div>

      {!hasBurmundaForFilter && otherMatches.length === 0 ? (
        <div className="p-10 rounded-2xl bg-[#141418] border border-zinc-800 text-center space-y-3">
          <Calendar className="w-8 h-8 text-zinc-500 mx-auto" />
          <h3 className="font-display text-xl font-bold text-white">
            No {tab} matches found
          </h3>
          <p className="text-sm text-zinc-400">
            Try switching tabs or filters, or check back soon for newly scheduled rooms.
          </p>
        </div>
      ) : (
        <div className="space-y-8">
          {hasBurmundaForFilter && (
            <BurmundaClassicSection
              matches={burmundaMatches}
              joinedMap={joinedMap}
              modeFilter={modeFilter}
              rewardFilter={rewardFilter}
              onJoinClick={onJoinClick}
              onViewRoomClick={() => onNavigate('my-matches')}
            />
          )}

          {otherMatches.length > 0 && (
            <section className="space-y-4">
              <h2 className="font-display text-2xl font-bold text-white">Other Tournaments</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {otherMatches.map((m) => (
                  <MatchCard
                    key={m.id}
                    match={m}
                    isJoined={joinedMatchIds.has(m.id)}
                    joinedBooking={joinedMap.get(m.id)}
                    onJoinClick={onJoinClick}
                    onViewRoomClick={() => onNavigate('my-matches')}
                  />
                ))}
              </div>
            </section>
          )}
          <TimetableSection
            matches={matches}
            joinedMap={joinedMap}
            onJoinClick={onJoinClick}
            onViewRoomClick={() => onNavigate('my-matches')}
          />
        </div>
      )}
    </div>
  );
}
