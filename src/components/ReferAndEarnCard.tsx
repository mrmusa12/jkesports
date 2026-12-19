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
    <section className="p-5 sm:p-6 rounded-2xl bg-[#141418] border border-orange-500/30 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-red-600/30 to-orange-500/30 border border-orange-500/40 text-orange-400 flex items-center justify-center shrink-0">
            <Gift className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-2xl font-bold text-white">
              Refer &amp; Earn ₹{REFERRAL_REWARD_INR} per Valid Referral
            </h2>
            <p className="text-xs text-zinc-300 mt-0.5 leading-relaxed">
              Invite friends to JK ESPORTS. When they deposit{' '}
              <span className="font-semibold text-white">₹{REFERRAL_MIN_DEPOSIT}+</span> and join{' '}
              <span className="font-semibold text-white">{REFERRAL_MIN_MATCHES} matches</span>,{' '}
              <span className="font-semibold text-emerald-400">
                ₹{REFERRAL_REWARD_INR}
              </span>{' '}
              is auto-credited straight to your wallet!
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2.5 sm:gap-3 shrink-0 w-full sm:w-auto">
          <div className="px-3.5 py-2 rounded-xl bg-zinc-900 border border-zinc-800 sm:text-right">
            <p className="text-[11px] text-zinc-400">Valid Referrals</p>
            <p className="font-mono-num text-base font-bold text-white">{validCount}</p>
          </div>
          <div className="px-3.5 py-2 rounded-xl bg-zinc-900 border border-zinc-800 sm:text-right">
            <p className="text-[11px] text-zinc-400">Referral Earned</p>
            <p className="text-base font-bold text-emerald-400">
              <InrAmount amount={totalEarned} />
            </p>
          </div>
        </div>
      </div>

      {/* Share Referral Code & Link */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="p-3.5 rounded-xl bg-zinc-900 border border-zinc-800 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] text-zinc-400">Your Referral Code</p>
            <p className="font-mono-num text-lg font-extrabold text-orange-400 tracking-wider break-all">
              {referralCode || '—'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => copyText('code', referralCode)}
            className="min-h-[44px] px-3.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-white inline-flex items-center gap-1.5 shrink-0"
          >
            <Copy className="w-3.5 h-3.5" />
            {copied === 'code' ? 'Copied' : 'Copy Code'}
          </button>
        </div>

        <div className="p-3.5 rounded-xl bg-zinc-900 border border-zinc-800 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => copyText('link', shareUrl)}
            className="flex-1 min-h-[44px] px-3.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-zinc-100 inline-flex items-center justify-center gap-1.5"
          >
            <Copy className="w-3.5 h-3.5" />
            {copied === 'link' ? 'Link Copied' : 'Copy Invite Link'}
          </button>
          <a
            href={whatsappShareUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 min-h-[44px] px-3.5 rounded-lg bg-gradient-to-r from-red-600 to-orange-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
          >
            <Share2 className="w-3.5 h-3.5" />
            Share WhatsApp
          </a>
        </div>
      </div>

      {/* Optional Apply Friend's Code if not yet linked */}
      {!referredByCode ? (
        <form
          onSubmit={handleApplyFriendCode}
          className="p-4 rounded-xl bg-zinc-900/70 border border-zinc-800 space-y-2.5"
        >
          <p className="text-xs font-semibold text-zinc-200">
            Have a friend&apos;s Referral Code? Apply it below
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              required
              maxLength={16}
              value={friendCodeInput}
              onChange={(e) => setFriendCodeInput(e.target.value.toUpperCase())}
              placeholder="Enter code (e.g. JK84F2A9)"
              className="flex-1 min-h-[44px] px-3.5 bg-[#141418] border border-zinc-700 rounded-xl text-base sm:text-sm text-white font-mono-num uppercase"
            />
            <button
              type="submit"
              disabled={applying}
              className="min-h-[44px] px-5 bg-orange-500 text-zinc-950 font-semibold text-xs rounded-xl whitespace-nowrap"
            >
              {applying ? 'Applying...' : 'Apply Code'}
            </button>
          </div>
          {applyFeedback && (
            <p
              className={`text-xs ${
                applyFeedback.type === 'ok' ? 'text-emerald-400' : 'text-red-400'
              }`}
            >
              {applyFeedback.text}
            </p>
          )}
        </form>
      ) : (
        <p className="text-xs text-zinc-400">
          Joined using Referral Code:{' '}
          <span className="font-mono-num font-bold text-orange-400">{referredByCode}</span>
        </p>
      )}

      {/* Referral Progress List */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-zinc-300">
          <Users className="w-4 h-4 text-orange-400" />
          <span>Invited Players ({referrals.length})</span>
        </div>

        {referrals.length === 0 ? (
          <p className="text-xs text-zinc-500 py-2">
            No referrals yet. Share your code above to earn ₹{REFERRAL_REWARD_INR} per valid friend.
          </p>
        ) : (
          <div className="space-y-2">
            {referrals.map((r) => {
              const depDone = r.depositedAmount >= REFERRAL_MIN_DEPOSIT;
              const matchDone = r.matchesJoined >= REFERRAL_MIN_MATCHES;
              return (
                <div
                  key={r.id}
                  className="p-3.5 rounded-xl bg-zinc-900 border border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-white">{r.referredName}</p>
                    <div className="flex flex-wrap items-center gap-3 text-[11px]">
                      <span className={depDone ? 'text-emerald-400' : 'text-zinc-400'}>
                        Deposit: ₹{Math.min(r.depositedAmount, REFERRAL_MIN_DEPOSIT)}/₹
                        {REFERRAL_MIN_DEPOSIT} {depDone ? '✓' : ''}
                      </span>
                      <span className={matchDone ? 'text-emerald-400' : 'text-zinc-400'}>
                        Matches Joined: {Math.min(r.matchesJoined, REFERRAL_MIN_MATCHES)}/
                        {REFERRAL_MIN_MATCHES} {matchDone ? '✓' : ''}
                      </span>
                    </div>
                  </div>
                  {r.status === 'credited' ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-semibold shrink-0 self-start sm:self-center">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Credited +₹{r.rewardAmount}
                    </span>
                  ) : r.status === 'flagged' || r.status === 'revoked' ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-red-500/15 border border-red-500/30 text-red-300 text-xs font-semibold shrink-0 self-start sm:self-center">
                      {r.status === 'revoked' ? 'Revoked' : 'Flagged for Review'}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-orange-500/15 border border-orange-500/30 text-orange-300 text-xs font-semibold shrink-0 self-start sm:self-center">
                      <Clock className="w-3.5 h-3.5" />
                      Pending Conditions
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
