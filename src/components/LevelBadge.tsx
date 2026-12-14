import { Shield, Trophy } from 'lucide-react';
import { getLevelTier, getNextLevelProgress } from '../lib/levels';
import type { PlayerLevelName } from '../types';

export function LevelBadge({
  level,
  size = 'sm',
  showTitle = true,
}: {
  level?: PlayerLevelName;
  size?: 'xs' | 'sm' | 'md';
  showTitle?: boolean;
}) {
  const cfg = getLevelTier(level || 'Bronze');
  const sizeCls =
    size === 'xs'
      ? 'px-2 py-0.5 text-[10px] gap-1'
      : size === 'md'
      ? 'px-3 py-1 text-xs gap-1.5'
      : 'px-2.5 py-0.5 text-[11px] gap-1.5';

  return (
    <span
      className={`inline-flex items-center rounded-md border font-semibold whitespace-nowrap ${cfg.badgeColor} ${sizeCls}`}
      title={`${cfg.name} Rank · ${cfg.minMatches}+ Verified Matches`}
    >
      {cfg.name === 'Grand Master' || cfg.name === 'Master' ? (
        <Trophy className="w-3 h-3 shrink-0" />
      ) : (
        <Shield className="w-3 h-3 shrink-0" />
      )}
      <span>{showTitle ? cfg.name : cfg.tagline}</span>
    </span>
  );
}

export function LevelProgressCard({
  verifiedMatches = 0,
  verifiedKills = 0,
  highestLevel,
  compact = false,
}: {
  verifiedMatches?: number;
  verifiedKills?: number;
  highestLevel?: PlayerLevelName;
  compact?: boolean;
}) {
  const progress = getNextLevelProgress(verifiedMatches, highestLevel);

  return (
    <div
      className={`rounded-2xl jk-card-surface ${
        compact ? 'p-4' : 'p-5'
      } space-y-3`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <LevelBadge level={progress.currentTier.name} size={compact ? 'sm' : 'md'} />
          <div>
            <p className="text-xs font-semibold text-white">
              Player Rank Progression
            </p>
            <p className="text-[11px] text-zinc-400 font-mono-num">
              {verifiedMatches} Verified Matches · {verifiedKills} Verified Kills
            </p>
          </div>
        </div>

        {progress.nextTier ? (
          <p className="text-[11px] font-medium text-amber-300 font-mono-num">
            {progress.matchesToNext} match{progress.matchesToNext === 1 ? '' : 'es'} to{' '}
            {progress.nextTier.name}
          </p>
        ) : (
          <span className="text-[11px] font-semibold text-amber-300">
            Max Rank Unlocked
          </span>
        )}
      </div>

      <div className="h-2 rounded-full bg-zinc-900 border border-zinc-800 overflow-hidden">
        <div
          className="h-full rounded-full bg-gradient-to-r from-amber-500 via-violet-500 to-blue-500 transition-[width] duration-300"
          style={{ width: `${progress.progressPercent}%` }}
        />
      </div>

      {!compact && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
          <span>
            Current: {progress.currentTier.name} ({progress.currentTier.minMatches}+)
          </span>
          {progress.nextTier ? (
            <span>
              Next Tier: <strong className="text-zinc-200">{progress.nextTier.name}</strong> (
              {progress.nextTier.minMatches} matches)
            </span>
          ) : (
            <span>Grand Master Tier Reached (100+ matches)</span>
          )}
        </div>
      )}
    </div>
  );
}
