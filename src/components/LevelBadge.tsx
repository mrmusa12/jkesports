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
      className={`rounded-[11px] jk-card-surface ${
        compact ? 'p-2.5' : 'p-3'
      } space-y-1.5`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <LevelBadge level={progress.currentTier.name} size="xs" />
          <p className="text-[11px] text-zinc-300 font-mono-num truncate">
            {verifiedMatches} Matches · {verifiedKills} Kills
          </p>
        </div>

        {progress.nextTier ? (
          <p className="text-[10px] font-medium text-amber-300 font-mono-num whitespace-nowrap">
            {progress.matchesToNext} to {progress.nextTier.name}
          </p>
        ) : (
          <span className="text-[10px] font-semibold text-amber-300 whitespace-nowrap">
            Max Rank
          </span>
        )}
      </div>

      <div className="h-1.5 rounded-full bg-zinc-900 border border-zinc-800 overflow-hidden">
        <div
          className="h-full rounded-full bg-gradient-to-r from-amber-500 via-violet-500 to-blue-500 transition-[width] duration-300"
          style={{ width: `${progress.progressPercent}%` }}
        />
      </div>

      {!compact && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-zinc-400">
          <span>
            {progress.currentTier.name} ({progress.currentTier.minMatches}+)
          </span>
          {progress.nextTier ? (
            <span>
              Next: <strong className="text-zinc-200">{progress.nextTier.name}</strong> ({progress.nextTier.minMatches})
            </span>
          ) : (
            <span>Grand Master (100+ matches)</span>
          )}
        </div>
      )}
    </div>
  );
}
