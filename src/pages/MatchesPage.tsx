import { useMemo, useState } from 'react';
import { Calendar } from 'lucide-react';
import type { MatchParticipant, MatchType, RewardType, TournamentMatch } from '../types';
import { getTournamentSectionId } from '../lib/burmundaConfig';
import { BurmundaClassicSection } from '../components/BurmundaClassicSection';
import { LiveSequenceBanner } from '../components/LiveSequenceBanner';
import { TimetableSection } from '../components/TimetableSection';
import { useAuth } from '../context/AuthContext';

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
  const { settings } = useAuth();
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

  const visibleMatches = matches.filter((m) => !m.isHidden);

  const tabFiltered = visibleMatches.filter((m) => {
    if (tab === 'results') {
      return m.status === 'completed' || m.status === 'cancelled';
    }
    if (tab === 'today') {
      return (m.status === 'upcoming' || m.status === 'live') && isSameIstDay(m.scheduledAt.toDate());
    }
    return m.status === 'upcoming' || m.status === 'live';
  });

  const sectionedMatches = tabFiltered.filter(
    (m) => getTournamentSectionId(m) !== 'other'
  );

  const hasMatchesForFilter = sectionedMatches.some(
    (m) =>
      (modeFilter === 'All' || m.matchType === modeFilter) &&
      (rewardFilter === 'All' || m.rewardType === rewardFilter)
  );

  return (
    <div className="space-y-2.5 pb-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="font-display text-[20px] sm:text-2xl font-bold text-white leading-tight">
            Tournament Matches
          </h1>
          <p className="text-[11px] text-zinc-400 truncate">
            Daily 6-Match Schedule (IST) · Solo, Duo &amp; Squad · Per Kill &amp; Top Prize
          </p>
        </div>

        <div className="w-full sm:w-auto grid grid-cols-3 sm:flex items-center gap-1 p-0.5 bg-[#141418] border border-zinc-800 rounded-lg shrink-0">
          {(
            [
              { id: 'upcoming', label: 'Open' },
              { id: 'today', label: 'Today' },
              { id: 'results', label: 'Results' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`h-8 px-2.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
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

      {settings.paidTournamentsEnabled === false && (
        <div className="rounded-[11px] bg-amber-950/35 border border-amber-500/45 px-3 py-2 text-[11px] text-amber-200">
          <strong className="text-amber-300">Paid-Entry Matches Paused:</strong>{' '}
          {settings.complianceNote || 'Paid-entry tournaments are temporarily paused for compliance review.'}
        </div>
      )}

      <LiveSequenceBanner
        matches={visibleMatches}
        joinedMatchIds={joinedMatchIds}
        joinedMatches={joinedMatches}
        onJoinClick={onJoinClick}
        onNavigate={onNavigate}
      />

      {/* Compact Horizontal Mode & Type Filter Chips */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
        <div className="flex items-center gap-1 overflow-x-auto jk-scrollbar-none max-w-full">
          {(['All', 'Solo', 'Duo', 'Squad'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setModeFilter(mode)}
              className={`h-[30px] px-2.5 text-[11px] font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                modeFilter === mode
                  ? 'bg-zinc-100 text-zinc-950 border-zinc-100 font-semibold'
                  : 'bg-[#141418] border-zinc-800 text-zinc-300 hover:border-zinc-700'
              }`}
            >
              {mode === 'All' ? 'All Modes' : mode}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 overflow-x-auto jk-scrollbar-none max-w-full shrink-0">
          {(
            [
              { id: 'All', label: 'All Types' },
              { id: 'per_kill', label: 'Per Kill' },
              { id: 'top_prize', label: 'Top Prize' },
            ] as const
          ).map((rf) => (
            <button
              key={rf.id}
              type="button"
              onClick={() => setRewardFilter(rf.id)}
              className={`h-[30px] px-2.5 text-[11px] font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                rewardFilter === rf.id
                  ? 'bg-orange-500 text-zinc-950 border-orange-500 font-semibold'
                  : 'bg-[#141418] border-zinc-800 text-zinc-400 hover:text-white'
              }`}
            >
              {rf.label}
            </button>
          ))}
        </div>
      </div>

      {!hasMatchesForFilter ? (
        <div className="p-6 rounded-[11px] bg-[#141418] border border-zinc-800 text-center space-y-2">
          <Calendar className="w-6 h-6 text-zinc-500 mx-auto" />
          <h3 className="font-display text-base font-bold text-white">
            No {tab} matches found
          </h3>
          <p className="text-[11px] text-zinc-400">
            Try switching tabs or filters, or check back soon for scheduled rooms.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          <BurmundaClassicSection
            matches={sectionedMatches}
            joinedMap={joinedMap}
            modeFilter={modeFilter}
            rewardFilter={rewardFilter}
            onJoinClick={onJoinClick}
            onViewRoomClick={() => onNavigate('my-matches')}
          />

          <TimetableSection
            matches={visibleMatches}
            joinedMap={joinedMap}
            onJoinClick={onJoinClick}
            onViewRoomClick={() => onNavigate('my-matches')}
          />
        </div>
      )}
    </div>
  );
}
