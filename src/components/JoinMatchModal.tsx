import { useEffect, useState } from 'react';
import { X, AlertTriangle, Wallet, CheckCircle2, Users, Lock } from 'lucide-react';
import type { MatchParticipant, TournamentMatch } from '../types';
import { useAuth } from '../context/AuthContext';
import { formatIstDateTime } from '../lib/constants';
import {
  calculateBookingFee,
  formatInrExact,
  getPerPlayerPrizeShare,
  getTeamEntryTotal,
  MODE_TEAM_RULES,
} from '../lib/burmundaConfig';
import { getMatchRegistrationState } from '../lib/sequentialEngine';
import { InrAmount } from './InrAmount';
import { joinMatch } from '../services/localDatabase';

interface JoinMatchModalProps {
  match: TournamentMatch | null;
  onClose: () => void;
  onJoined: (participant: MatchParticipant) => void;
  onViewMyMatches?: () => void;
  onGoToWallet: () => void;
  onGoToProfile: () => void;
}

export function JoinMatchModal({
  match,
  onClose,
  onJoined,
  onViewMyMatches,
  onGoToWallet,
  onGoToProfile,
}: JoinMatchModalProps) {
  const { profile, setAuthModalOpen, refreshProfile } = useAuth();
  const [slotsBooked, setSlotsBooked] = useState(1);
  const [teammateUids, setTeammateUids] = useState<string[]>(['', '', '']);
  const [agreed, setAgreed] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const isExactTwoPlayerTeam = match?.matchType === '2v2';
  const isExactFourPlayerTeam = match?.matchType === '4v4';
  const exactTeamSize = isExactTwoPlayerTeam ? 2 : isExactFourPlayerTeam ? 4 : 0;

  useEffect(() => {
    setSlotsBooked(
      match?.matchType === '2v2' ? 2 : match?.matchType === '4v4' ? 4 : 1
    );
    setTeammateUids(['', '', '']);
    setAgreed(false);
    setError('');
    setSuccess(false);
  }, [match?.id, match?.matchType]);

  if (!match) return null;

  const regState = getMatchRegistrationState(match);
  const availableSlots = Math.max(0, match.maxSlots - match.slotsFilled);
  const maxBookable = Math.min(
    match.maxSlotsPerUser || MODE_TEAM_RULES[match.matchType].maxSlotsPerUser,
    Math.max(1, availableSlots)
  );
  const effectiveSlotsBooked = exactTeamSize > 0 ? exactTeamSize : slotsBooked;
  const totalFee = calculateBookingFee(match.entryFee, effectiveSlotsBooked);

  const hasProfileInfo =
    Boolean(profile?.ffUid && profile.ffUid.length >= 5) &&
    Boolean(profile?.mobileNumber && profile.mobileNumber.length >= 10);
  const hasBalance = (profile?.walletBalance || 0) >= totalFee;

  const blockedMessage =
    regState === 'locked'
      ? 'This tournament is currently LOCKED (Coming Soon). Only the earliest active tournament is open for registration.'
      : regState === 'paused'
      ? 'Registration for this tournament is currently PAUSED by admin.'
      : regState === 'closed'
      ? 'Registration for this tournament is CLOSED.'
      : regState === 'full'
      ? 'This tournament has reached FULL player capacity.'
      : regState === 'completed'
      ? 'This tournament is already COMPLETED.'
      : regState === 'cancelled'
      ? 'This tournament has been CANCELLED.'
      : '';

  const handleConfirmJoin = async () => {
    if (regState !== 'open') {
      setError(blockedMessage || 'Registration is not open.');
      return;
    }
    if (!profile) {
      onClose();
      setAuthModalOpen(true);
      return;
    }
    if (profile.isBanned) {
      setError(`Account suspended: ${profile.banReason || 'Contact support'}`);
      return;
    }
    if (!agreed) {
      setError('Please tick "I agree to rules" before joining.');
      return;
    }
    if (exactTeamSize > 0) {
      const neededTeammates = exactTeamSize - 1;
      const modeLabel = isExactTwoPlayerTeam ? 'Clash Squad Duo (2v2)' : 'Clash Squad 4v4';
      if (availableSlots < exactTeamSize) {
        setError(`${modeLabel} requires ${exactTeamSize} open slots for a complete team.`);
        return;
      }
      const trimmed = teammateUids.slice(0, neededTeammates).map((u) => u.trim());
      if (trimmed.some((u) => !/^\d{5,20}$/.test(u))) {
        setError(
          neededTeammates === 1
            ? 'Enter your teammate’s valid numeric Free Fire UID (5–20 digits).'
            : `Enter all ${neededTeammates} valid numeric teammate Free Fire UIDs (5–20 digits each).`
        );
        return;
      }
      const captainUid = (profile.ffUid || '').trim();
      if (!/^\d{5,20}$/.test(captainUid)) {
        setError('Your profile Free Fire UID must be a valid numeric ID (5–20 digits).');
        return;
      }
      const allUids = new Set([captainUid, ...trimmed]);
      if (allUids.size !== exactTeamSize) {
        setError('Duplicate Free Fire UID detected. Captain and teammate UIDs must be unique.');
        return;
      }
    }
    setError('');
    setJoining(true);
    try {
      const joinedParticipant = await joinMatch(
        profile,
        match,
        effectiveSlotsBooked,
        teammateUids.slice(0, Math.max(0, effectiveSlotsBooked - 1)).map((u) => u.trim())
      );
      setSuccess(true);
      onJoined(joinedParticipant);
      void refreshProfile();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to join match.');
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-lg bg-[#141418] border border-zinc-800 rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 pb-safe space-y-5 max-h-[92vh] overflow-y-auto">
        <div className="w-10 h-1 bg-zinc-700 rounded-full mx-auto sm:hidden" />

        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs text-orange-400 font-medium">
              {match.matchType} ·{' '}
              {match.rewardType === 'per_kill'
                ? 'Per Kill Match'
                : match.prizeMode === 'winner_per_player'
                ? 'Lone Wolf Winner Prize'
                : match.prizeMode === 'team_winner'
                ? 'Winning Team Prize'
                : '1st Place Top Prize'}{' '}
              · {match.mapName}
            </p>
            <h2 className="font-display text-2xl font-bold text-white mt-0.5">
              {match.title}
            </h2>
            <p className="text-xs text-zinc-400 mt-1">
              {formatIstDateTime(match.scheduledAt.toDate())}
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close modal"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {success ? (
          <div className="py-6 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 mx-auto flex items-center justify-center">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div>
              <h3 className="font-display text-2xl font-bold text-white">Joined ✅</h3>
              <p className="text-sm text-zinc-400 mt-1">
                {effectiveSlotsBooked} slot{effectiveSlotsBooked > 1 ? 's' : ''} locked for{' '}
                <span className="text-zinc-200">{match.title}</span> (Paid{' '}
                <InrAmount amount={totalFee} />). Room ID &amp; Password unlock 15 minutes before
                match start in My Matches.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              {onViewMyMatches && (
                <button
                  onClick={onViewMyMatches}
                  className="w-full min-h-[48px] bg-gradient-to-r from-red-600 to-orange-500 text-white font-semibold text-sm rounded-xl"
                >
                  View My Rooms
                </button>
              )}
              <button
                onClick={onClose}
                className={
                  onViewMyMatches
                    ? 'w-full min-h-[48px] bg-zinc-900 border border-zinc-700 text-zinc-200 font-semibold text-sm rounded-xl'
                    : 'w-full min-h-[48px] bg-gradient-to-r from-red-600 to-orange-500 text-white font-semibold text-sm rounded-xl'
                }
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <>
            {blockedMessage && (
              <div className="p-4 rounded-xl bg-zinc-900 border border-amber-700/50 text-xs text-amber-200 flex items-start gap-2.5 leading-relaxed">
                <Lock className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
                <span>{blockedMessage}</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 p-4 rounded-xl bg-zinc-900/80 border border-zinc-800">
              <div className="min-w-0">
                <p className="text-xs text-zinc-400">Entry Fee (Per Player)</p>
                <p className="text-lg font-bold text-white mt-0.5">
                  <InrAmount amount={match.entryFee} />{' '}
                  <span className="text-xs font-normal text-zinc-400">× {effectiveSlotsBooked}</span>
                </p>
                {(match.playersPerTeam || MODE_TEAM_RULES[match.matchType].playersPerTeam) > 1 && (
                  <p className="text-[11px] text-orange-300 font-mono-num mt-0.5">
                    Full team total:{' '}
                    {formatInrExact(
                      getTeamEntryTotal(
                        match.entryFee,
                        match.playersPerTeam || MODE_TEAM_RULES[match.matchType].playersPerTeam
                      )
                    )}
                  </p>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs text-zinc-400">Your Wallet Balance</p>
                <p className="text-lg font-bold text-white mt-0.5">
                  <InrAmount amount={profile?.walletBalance || 0} />
                </p>
              </div>
              <div className="col-span-2 pt-2 border-t border-zinc-800 text-xs text-zinc-300 space-y-1.5">
                {match.rewardType === 'per_kill' ? (
                  <p>
                    <span className="text-orange-400 font-semibold">Per Kill Reward:</span>{' '}
                    ₹{match.perKillReward} per confirmed kill
                  </p>
                ) : match.prizeMode === 'winner_per_player' ? (
                  <p>
                    <span className="text-cyan-300 font-semibold">Winner Prize:</span>{' '}
                    {formatInrExact(
                      match.winnerPerPlayer ||
                        getPerPlayerPrizeShare(
                          match.fixedPrizes?.[1] ?? match.prizePool,
                          match.playersPerTeam || 1
                        )
                    )}{' '}
                    per player (
                    {formatInrExact(match.fixedPrizes?.[1] ?? match.prizePool)} total)
                  </p>
                ) : match.prizeMode === 'team_winner' ? (
                  <p>
                    <span className="text-red-300 font-semibold">Winning Team Prize:</span>{' '}
                    {formatInrExact(match.fixedPrizes?.[1] ?? match.prizePool)} per match (NOT{' '}
                    {formatInrExact(match.fixedPrizes?.[1] ?? match.prizePool)}/player ·{' '}
                    {formatInrExact(
                      getPerPlayerPrizeShare(
                        match.fixedPrizes?.[1] ?? match.prizePool,
                        match.playersPerTeam || 4
                      )
                    )}
                    /player shared)
                  </p>
                ) : (match.fixedPrizes?.[2] ?? 0) === 0 && (match.fixedPrizes?.[3] ?? 0) === 0 ? (
                  <p>
                    <span className="text-amber-300 font-semibold">🥇 1st Place Prize:</span>{' '}
                    {formatInrExact(match.fixedPrizes?.[1] ?? match.prizePool)}
                    {(match.playersPerTeam || 1) > 1
                      ? ` (shared: ${formatInrExact(
                          getPerPlayerPrizeShare(
                            match.fixedPrizes?.[1] ?? match.prizePool,
                            match.playersPerTeam
                          )
                        )}/player)`
                      : ''}
                  </p>
                ) : (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="text-amber-300 font-semibold">Position Prizes:</span>
                    <span>🥇 Top 1: ₹{(match.fixedPrizes?.[1] ?? 0).toLocaleString('en-IN')}</span>
                    {(match.fixedPrizes?.[2] ?? 0) > 0 && (
                      <span>🥈 Top 2: ₹{match.fixedPrizes![2].toLocaleString('en-IN')}</span>
                    )}
                    {(match.fixedPrizes?.[3] ?? 0) > 0 && (
                      <span>🥉 Top 3: ₹{match.fixedPrizes![3].toLocaleString('en-IN')}</span>
                    )}
                  </div>
                )}
                {match.rulesNote && (
                  <p className="text-[11px] text-zinc-400">{match.rulesNote}</p>
                )}
                <p className="text-zinc-400">
                  Available Slots: <span className="text-zinc-200 font-mono-num">{availableSlots}</span>{' '}
                  /{match.maxSlots}
                </p>
              </div>
            </div>

            {/* Slot Quantity Selector (Locked to exact team size for Clash Squad 2v2 / 4v4) */}
            {regState === 'open' && exactTeamSize > 0 && (
              <div className="p-4 rounded-xl bg-zinc-900 border border-orange-500/40 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-100 inline-flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-orange-400 shrink-0" />
                    {isExactTwoPlayerTeam
                      ? 'Full Duo Required (2 Players)'
                      : 'Full Squad Required (4 Players)'}
                  </span>
                  <span className="text-xs text-orange-400 font-bold">
                    Total Team: <InrAmount amount={totalFee} />
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400 leading-snug">
                  {isExactTwoPlayerTeam ? 'Clash Squad Duo (2v2)' : 'Clash Squad 4v4'} enforces exactly {exactTeamSize} distinct players per team (₹{match.entryFee}/player × {exactTeamSize} = ₹{totalFee} total). Enter {exactTeamSize === 2 ? 'your teammate’s Free Fire UID' : 'all 3 teammate Free Fire UIDs'} below:
                </p>
                <div className="space-y-2">
                  {Array.from({ length: exactTeamSize - 1 }, (_, i) => (
                    <input
                      key={i}
                      type="text"
                      inputMode="numeric"
                      required
                      placeholder={`Teammate #${i + 2} Free Fire UID (required, 5–20 digits)`}
                      value={teammateUids[i] || ''}
                      onChange={(e) =>
                        setTeammateUids((prev) =>
                          prev.map((v, idx) => (idx === i ? e.target.value.replace(/\D/g, '').slice(0, 20) : v))
                        )
                      }
                      className="w-full min-h-[44px] px-3 bg-[#141418] border border-zinc-700 focus:border-orange-500 focus:outline-none rounded-xl text-base sm:text-xs text-white font-mono-num"
                    />
                  ))}
                </div>
              </div>
            )}

            {regState === 'open' && exactTeamSize === 0 && maxBookable > 1 && (
              <div className="p-4 rounded-xl bg-zinc-900 border border-zinc-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-orange-400 shrink-0" />
                    Select Slots ({match.playersPerTeam} players/team · Max {maxBookable})
                  </span>
                  <span className="text-xs text-orange-400 font-bold">
                    Total: <InrAmount amount={totalFee} />
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {Array.from({ length: maxBookable }, (_, i) => i + 1).map((qty) => (
                    <button
                      key={qty}
                      type="button"
                      onClick={() => setSlotsBooked(qty)}
                      className={`min-h-[44px] rounded-xl text-xs font-semibold border transition-colors ${
                        slotsBooked === qty
                          ? 'bg-gradient-to-r from-red-600 to-orange-500 text-white border-transparent'
                          : 'bg-[#141418] border-zinc-700 text-zinc-300 hover:border-zinc-500'
                      }`}
                    >
                      {qty} Slot{qty > 1 ? 's' : ''}
                    </button>
                  ))}
                </div>

                {slotsBooked > 1 && (
                  <div className="space-y-2 pt-1">
                    <p className="text-[11px] text-zinc-400">
                      Optional Teammate Free Fire UIDs (slots 2–{slotsBooked})
                    </p>
                    {Array.from({ length: slotsBooked - 1 }, (_, i) => (
                      <input
                        key={i}
                        type="text"
                        placeholder={`Teammate #${i + 2} Free Fire UID (optional)`}
                        value={teammateUids[i] || ''}
                        onChange={(e) =>
                          setTeammateUids((prev) =>
                            prev.map((v, idx) => (idx === i ? e.target.value : v))
                          )
                        }
                        className="w-full min-h-[44px] px-3 bg-[#141418] border border-zinc-700 rounded-xl text-base sm:text-xs text-white font-mono-num"
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {profile && (
              <div className="p-3.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs space-y-1">
                <div className="flex justify-between text-zinc-400">
                  <span>Registered FF UID</span>
                  <span className="font-mono-num text-zinc-100">
                    {profile.ffUid || 'Not set'}
                  </span>
                </div>
                <div className="flex justify-between text-zinc-400">
                  <span>WhatsApp Number</span>
                  <span className="font-mono-num text-zinc-100">
                    {profile.mobileNumber || 'Not set'}
                  </span>
                </div>
              </div>
            )}

            <div className="p-4 rounded-xl bg-red-950/35 border border-red-800/60 space-y-2">
              <div className="flex items-center gap-2 text-red-400 text-xs font-semibold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Eligibility, No-Emulator &amp; Fair-Play Notice</span>
              </div>
              <ul className="text-xs text-red-100/90 leading-relaxed space-y-1 list-disc pl-4">
                <li>
                  <strong>Level 30+ &amp; Mobile Only:</strong> Free Fire India Level 30+ required.
                  Emulators, panels, scripts, and Solo teaming result in permanent ban without refund.
                </li>
                <li>
                  <strong>State Eligibility:</strong> Open to eligible players across Jammu &amp;
                  Kashmir and permitted Indian states only. Verify local skill-gaming laws before joining.
                </li>
              </ul>
            </div>

            {regState === 'open' && (
              <label className="flex items-start gap-3 min-h-[44px] py-1 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={agreed}
                  onChange={(e) => setAgreed(e.target.checked)}
                  className="w-5 h-5 mt-0.5 rounded border-zinc-700 bg-zinc-900 accent-orange-500 shrink-0"
                />
                <span className="text-xs sm:text-sm text-zinc-200 leading-snug">
                  I agree to the fair-play rules, confirm I play on mobile (Level 30+, no emulator),
                  and am eligible to participate from my state.
                </span>
              </label>
            )}

            {error && (
              <div className="p-3 rounded-xl bg-red-950/60 border border-red-800/60 text-xs text-red-200">
                {error}
              </div>
            )}

            {regState !== 'open' ? (
              <button
                type="button"
                disabled
                className="w-full min-h-[48px] bg-zinc-900 border border-zinc-800 text-zinc-400 font-semibold text-sm rounded-xl cursor-not-allowed"
              >
                {regState === 'locked' ? 'Tournament Locked · Coming Soon' : `Registration ${regState}`}
              </button>
            ) : !profile ? (
              <button
                onClick={() => {
                  onClose();
                  setAuthModalOpen(true);
                }}
                className="w-full min-h-[48px] bg-gradient-to-r from-red-600 to-orange-500 text-white font-semibold text-sm rounded-xl"
              >
                Continue with Google to Join
              </button>
            ) : !hasProfileInfo ? (
              <button
                onClick={() => {
                  onClose();
                  onGoToProfile();
                }}
                className="w-full min-h-[48px] bg-orange-500 text-zinc-950 font-semibold text-sm rounded-xl"
              >
                Complete Profile First
              </button>
            ) : !hasBalance ? (
              <button
                onClick={() => {
                  onClose();
                  onGoToWallet();
                }}
                className="w-full min-h-[48px] px-4 py-2.5 bg-orange-500 text-zinc-950 font-semibold text-sm rounded-xl flex items-center justify-center gap-2 text-center leading-snug"
              >
                <Wallet className="w-4 h-4 shrink-0" />
                <span>Insufficient Balance (Need ₹{totalFee}) — Open Wallet</span>
              </button>
            ) : (
              <button
                disabled={joining || !agreed || profile.isBanned}
                onClick={handleConfirmJoin}
                className="w-full min-h-[48px] bg-gradient-to-r from-red-600 to-orange-500 text-white font-semibold text-sm rounded-xl hover:opacity-95 transition-opacity disabled:opacity-50"
              >
                {joining
                  ? 'Locking Slot(s)...'
                  : isExactFourPlayerTeam
                  ? `Confirm Full Squad · Pay ₹${totalFee} (4 Players)`
                  : `Confirm & Pay ₹${totalFee} (${effectiveSlotsBooked} slot${effectiveSlotsBooked > 1 ? 's' : ''})`}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
