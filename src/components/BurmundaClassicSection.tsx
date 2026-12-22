import { useState } from 'react';
import { Crosshair, Flame, Swords, Trophy } from 'lucide-react';
import {
  TOURNAMENT_SECTIONS,
  getTournamentSectionId,
  type ActiveMatchSectionId,
} from '../lib/burmundaConfig';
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

const MODE_ORDER: Record<MatchType, number> = {
  Solo: 1,
  Duo: 2,
  Squad: 3,
  '1v1': 4,
  '2v2': 5,
  '4v4': 6,
};

function SectionIcon({ id }: { id: ActiveMatchSectionId }) {
  if (id === 'bermuda_per_kill') return <Crosshair className="w-3.5 h-3.5" />;
  if (id === 'bermuda_top_prize') return <Trophy className="w-3.5 h-3.5" />;
  if (id === 'lone_wolf') return <Swords className="w-3.5 h-3.5" />;
  return <Flame className="w-3.5 h-3.5" />;
}

export function BurmundaClassicSection({
  matches,
  joinedMap,
  modeFilter = 'All',
  rewardFilter = 'All',
  onJoinClick,
  onViewRoomClick,
}: BurmundaClassicSectionProps) {
  const [sectionTab, setSectionTab] = useState<'all' | ActiveMatchSectionId>('all');

  const visibleMatches = matches.filter((m) => {
    if (m.isHidden) return false;
    if (modeFilter !== 'All' && m.matchType !== modeFilter) return false;
    if (rewardFilter !== 'All' && m.rewardType !== rewardFilter) return false;
    return true;
  });

  const sectionsWithMatches = TOURNAMENT_SECTIONS.map((sec) => {
    const items = visibleMatches
      .filter((m) => getTournamentSectionId(m) === sec.id)
      .sort((a, b) => {
        const modeDiff = (MODE_ORDER[a.matchType] || 99) - (MODE_ORDER[b.matchType] || 99);
        if (modeDiff !== 0) return modeDiff;
        return a.entryFee - b.entryFee;
      });
    return { meta: sec, items };
  }).filter((s) => s.items.length > 0);

  if (sectionsWithMatches.length === 0) {
    return null;
  }

  const showSectionTabs =
    modeFilter === 'All' && rewardFilter === 'All' && sectionsWithMatches.length > 1;
  const renderedSections =
    showSectionTabs && sectionTab !== 'all'
      ? sectionsWithMatches.filter((s) => s.meta.id === sectionTab)
      : sectionsWithMatches;

  return (
    <div className="space-y-2.5">
      {showSectionTabs && (
        <div className="flex items-center gap-1.5 overflow-x-auto jk-scrollbar-none -mx-0.5 px-0.5">
          <button
            type="button"
            onClick={() => setSectionTab('all')}
            className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold border transition-colors whitespace-nowrap shrink-0 ${
              sectionTab === 'all'
                ? 'bg-gradient-to-r from-red-600 to-orange-500 text-white border-transparent'
                : 'bg-[#141418] border-zinc-800 text-zinc-300 hover:border-zinc-700'
            }`}
          >
            All ({visibleMatches.length})
          </button>
          {sectionsWithMatches.map(({ meta, items }) => (
            <button
              key={meta.id}
              type="button"
              onClick={() => setSectionTab(meta.id)}
              className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                sectionTab === meta.id
                  ? 'bg-gradient-to-r from-red-600 to-orange-500 text-white border-transparent'
                  : 'bg-[#141418] border-zinc-800 text-zinc-300 hover:border-zinc-700'
              }`}
            >
              {meta.title.replace('BERMUDA CLASSIC: ', '').replace(': HEADSHOT ONLY', '')} ({items.length})
            </button>
          ))}
        </div>
      )}

      {renderedSections.map(({ meta, items }) => (
        <section
          key={meta.id}
          className="p-2.5 sm:p-3 rounded-[11px] bg-[#111115] border border-zinc-800/90 space-y-2"
        >
          <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-zinc-800/80 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <div
                className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${
                  meta.id === 'bermuda_per_kill'
                    ? 'bg-orange-500/15 border-orange-500/35 text-orange-400'
                    : meta.id === 'bermuda_top_prize'
                    ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                    : meta.id === 'lone_wolf'
                    ? 'bg-cyan-500/15 border-cyan-500/35 text-cyan-300'
                    : 'bg-red-500/15 border-red-500/35 text-red-400'
                }`}
              >
                <SectionIcon id={meta.id} />
              </div>
              <div className="min-w-0">
                <h3 className="font-display text-[14px] sm:text-[15px] font-bold text-white uppercase tracking-wide truncate leading-tight">
                  {meta.title}
                </h3>
                <p className="text-[10px] text-zinc-400 truncate leading-tight">
                  {meta.note || meta.subtitle}
                </p>
              </div>
            </div>
            <span className="text-[10px] font-semibold text-orange-300 bg-orange-500/10 border border-orange-500/25 rounded-md px-2 py-0.5 whitespace-nowrap shrink-0">
              {items.length} Match{items.length > 1 ? 'es' : ''}
            </span>
          </div>

          <div
            className={
              items.length === 1
                ? 'grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:gap-2'
                : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 sm:gap-2'
            }
          >
            {items.map((m) => (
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
        </section>
      ))}
    </div>
  );
}
