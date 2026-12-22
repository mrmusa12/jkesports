import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock, Copy, Gift, Share2, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  REFERRAL_MIN_DEPOSIT,
  REFERRAL_MIN_MATCHES,
  REFERRAL_REWARD_INR,
} from '../lib/constants';
import { applyReferralCode, getUserReferrals } from '../services/localDatabase';
import type { ReferralRecord } from '../types';
import { InrAmount } from './InrAmount';

export function ReferAndEarnCard() {
  const { profile, refreshProfile } = useAuth();
  const [referralCode, setReferralCode] = useState('');
  const [referredByCode, setReferredByCode] = useState<string | undefined>(undefined);
  const [referrals, setReferrals] = useState<ReferralRecord[]>([]);
  const [totalEarned, setTotalEarned] = useState(0);
  const [validCount, setValidCount] = useState(0);
  const [copied, setCopied] = useState<'code' | 'link' | ''>('');
  const [friendCodeInput, setFriendCodeInput] = useState('');
  const [applyFeedback, setApplyFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [applying, setApplying] = useState(false);

  const loadReferrals = useCallback(async () => {
    if (!profile || profile.role === 'admin') return;
    const data = await getUserReferrals(profile.uid);
    setReferralCode(data.referralCode);
    setReferredByCode(data.referredByCode);
    setReferrals(data.referrals);
    setTotalEarned(data.totalEarned);
    setValidCount(data.validCount);
  }, [profile]);

  useEffect(() => {
    void loadReferrals();
  }, [loadReferrals]);

  if (!profile || profile.role === 'admin') return null;

  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?ref=${encodeURIComponent(referralCode)}`
      : `/?ref=${encodeURIComponent(referralCode)}`;

  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(
    `Join JK ESPORTS for daily Free Fire Burmunda Classic tournaments! Use my Referral Code ${referralCode}: ${shareUrl}`
  )}`;

  const copyText = (kind: 'code' | 'link', value: string) => {
    void navigator.clipboard.writeText(value);
    setCopied(kind);
    setTimeout(() => setCopied(''), 1800);
  };

  const handleApplyFriendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setApplyFeedback(null);
    setApplying(true);
    try {
      await applyReferralCode(profile.uid, friendCodeInput);
      setFriendCodeInput('');
      setApplyFeedback({
        type: 'ok',
        text: `Referral code linked! Your friend earns ₹${REFERRAL_REWARD_INR} automatically once you deposit ₹${REFERRAL_MIN_DEPOSIT}+ and join ${REFERRAL_MIN_MATCHES} matches.`,
      });
      await Promise.all([loadReferrals(), refreshProfile()]);
    } catch (err: unknown) {
      setApplyFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not apply referral code.',
      });
    } finally {
      setApplying(false);
    }
  };

  return (
    <section className="p-3 rounded-[11px] bg-[#141418] border border-orange-500/30 space-y-2.5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-red-600/30 to-orange-500/30 border border-orange-500/40 text-orange-400 flex items-center justify-center shrink-0">
            <Gift className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-[15px] font-bold text-white leading-tight">
              Refer &amp; Earn ₹{REFERRAL_REWARD_INR}
            </h2>
            <p className="text-[10px] text-zinc-300 leading-snug">
              Friend deposits ₹{REFERRAL_MIN_DEPOSIT}+ &amp; plays {REFERRAL_MIN_MATCHES} matches →{' '}
              <span className="font-semibold text-emerald-400">₹{REFERRAL_REWARD_INR}</span> credited.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-1.5 shrink-0">
          <div className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 sm:text-right">
            <p className="text-[9px] text-zinc-400">Valid</p>
            <p className="font-mono-num text-[12px] font-bold text-white leading-tight">{validCount}</p>
          </div>
          <div className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 sm:text-right">
            <p className="text-[9px] text-zinc-400">Earned</p>
            <p className="text-[12px] font-bold text-emerald-400 leading-tight">
              <InrAmount amount={totalEarned} />
            </p>
          </div>
        </div>
      </div>

      {/* Share Referral Code & Link */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
        <div className="px-2.5 py-2 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[9px] text-zinc-400">Your Code</p>
            <p className="font-mono-num text-[14px] font-bold text-orange-400 tracking-wider truncate">
              {referralCode || '—'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => copyText('code', referralCode)}
            className="h-8 px-2.5 rounded-md bg-zinc-800 hover:bg-zinc-700 text-[11px] font-semibold text-white inline-flex items-center gap-1 shrink-0"
          >
            <Copy className="w-3 h-3" />
            {copied === 'code' ? 'Copied' : 'Copy'}
          </button>
        </div>

        <div className="px-2.5 py-2 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => copyText('link', shareUrl)}
            className="flex-1 h-8 px-2.5 rounded-md bg-zinc-800 hover:bg-zinc-700 text-[11px] font-semibold text-zinc-100 inline-flex items-center justify-center gap-1 whitespace-nowrap"
          >
            <Copy className="w-3 h-3" />
            {copied === 'link' ? 'Copied' : 'Copy Link'}
          </button>
          <a
            href={whatsappShareUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 h-8 px-2.5 rounded-md bg-gradient-to-r from-red-600 to-orange-500 text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap"
          >
            <Share2 className="w-3 h-3" />
            WhatsApp
          </a>
        </div>
      </div>

      {/* Optional Apply Friend's Code if not yet linked */}
      {!referredByCode ? (
        <form onSubmit={handleApplyFriendCode} className="p-2.5 rounded-lg bg-zinc-900/70 border border-zinc-800 space-y-1.5">
          <p className="text-[11px] font-medium text-zinc-200">
            Have a friend&apos;s code?
          </p>
          <div className="flex gap-1.5">
            <input
              type="text"
              required
              maxLength={16}
              value={friendCodeInput}
              onChange={(e) => setFriendCodeInput(e.target.value.toUpperCase())}
              placeholder="e.g. JK84F2A9"
              className="flex-1 min-w-0 h-8 px-2.5 bg-[#141418] border border-zinc-700 rounded-lg text-[12px] text-white font-mono-num uppercase"
            />
            <button
              type="submit"
              disabled={applying}
              className="h-8 px-3 bg-orange-500 text-zinc-950 font-semibold text-[11px] rounded-lg whitespace-nowrap shrink-0"
            >
              {applying ? '...' : 'Apply'}
            </button>
          </div>
          {applyFeedback && (
            <p className={`text-[10px] ${applyFeedback.type === 'ok' ? 'text-emerald-400' : 'text-red-400'}`}>
              {applyFeedback.text}
            </p>
          )}
        </form>
      ) : (
        <p className="text-[10px] text-zinc-400">
          Joined via code:{' '}
          <span className="font-mono-num font-bold text-orange-400">{referredByCode}</span>
        </p>
      )}

      {/* Referral Progress List */}
      <div className="space-y-1.5">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-300">
          <Users className="w-3.5 h-3.5 text-orange-400" />
          <span>Invited Players ({referrals.length})</span>
        </div>

        {referrals.length === 0 ? (
          <p className="text-[10px] text-zinc-500">
            No referrals yet. Share your code above to start earning.
          </p>
        ) : (
          <div className="divide-y divide-zinc-800/70 rounded-lg border border-zinc-800 bg-zinc-900/60 overflow-hidden">
            {referrals.map((r) => {
              const depDone = r.depositedAmount >= REFERRAL_MIN_DEPOSIT;
              const matchDone = r.matchesJoined >= REFERRAL_MIN_MATCHES;
              return (
                <div
                  key={r.id}
                  className="px-2.5 py-1.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-white truncate">{r.referredName}</p>
                    <div className="flex flex-wrap items-center gap-2 text-[10px]">
                      <span className={depDone ? 'text-emerald-400' : 'text-zinc-400'}>
                        Dep: ₹{Math.min(r.depositedAmount, REFERRAL_MIN_DEPOSIT)}/{REFERRAL_MIN_DEPOSIT}
                      </span>
                      <span className={matchDone ? 'text-emerald-400' : 'text-zinc-400'}>
                        Matches: {Math.min(r.matchesJoined, REFERRAL_MIN_MATCHES)}/{REFERRAL_MIN_MATCHES}
                      </span>
                    </div>
                  </div>
                  {r.status === 'credited' ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[10px] font-semibold shrink-0">
                      <CheckCircle2 className="w-3 h-3" />
                      +₹{r.rewardAmount}
                    </span>
                  ) : r.status === 'flagged' || r.status === 'revoked' ? (
                    <span className="inline-flex items-center px-2 py-0.5 rounded bg-red-500/15 border border-red-500/30 text-red-300 text-[10px] font-semibold shrink-0">
                      {r.status === 'revoked' ? 'Revoked' : 'Flagged'}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-orange-500/15 border border-orange-500/30 text-orange-300 text-[10px] font-semibold shrink-0">
                      <Clock className="w-3 h-3" />
                      Pending
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
