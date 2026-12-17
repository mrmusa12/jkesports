import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Info,
  ShieldAlert,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatIstDateTime } from '../lib/constants';
import { InrAmount } from '../components/InrAmount';
import { ReferAndEarnCard } from '../components/ReferAndEarnCard';
import {
  getUserDeposits,
  getUserTransactions,
  getWithdrawalSummary,
  submitWithdrawalRequest,
} from '../services/localDatabase';
import type { DepositRequest, WalletTransaction, WithdrawalRequest } from '../types';

function StatusBadge({ status }: { status: 'pending' | 'approved' | 'rejected' }) {
  if (status === 'approved') {
    return (
      <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
        Approved
      </span>
    );
  }
  if (status === 'rejected') {
    return (
      <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold bg-red-500/15 text-red-400 border border-red-500/30">
        Rejected
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
      Pending
    </span>
  );
}

export function WalletPage({ onNavigate }: { onNavigate: (tab: string) => void }) {
  const { profile, settings, setAuthModalOpen, refreshProfile } = useAuth();
  const [subTab, setSubTab] = useState<'withdraw' | 'refer' | 'transactions' | 'deposits'>('withdraw');

  const [withdrawAmount, setWithdrawAmount] = useState('101');
  const [pendingHeld, setPendingHeld] = useState(0);
  const [availableToWithdraw, setAvailableToWithdraw] = useState(0);
  const [deposits, setDeposits] = useState<DepositRequest[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const wdIdempotencyRef = useRef<string>('');

  const loadWalletData = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    try {
      const [depList, wdSummary, txList] = await Promise.all([
        getUserDeposits(profile.uid),
        getWithdrawalSummary(profile.uid),
        getUserTransactions(profile.uid),
      ]);
      setDeposits(depList);
      setWithdrawals(wdSummary.withdrawals);
      setPendingHeld(wdSummary.pendingHeld);
      setAvailableToWithdraw(wdSummary.availableToWithdraw);
      setTransactions(txList);
    } finally {
      setLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    void loadWalletData();
  }, [loadWalletData]);

  if (!profile) {
    return (
      <div className="py-12 max-w-md mx-auto space-y-5 text-center">
        <div className="w-14 h-14 rounded-2xl bg-amber-500/15 text-amber-400 mx-auto flex items-center justify-center">
          <Wallet className="w-7 h-7" />
        </div>
        <div>
          <h2 className="font-display text-3xl font-bold text-white">Wallet &amp; Payouts</h2>
          <p className="text-sm text-zinc-400 mt-1">
            All wallet balances, match winnings, referral rewards, and UPI payouts are in Indian Rupees (₹ INR). Sign in with Google to manage your wallet.
          </p>
        </div>

        <button
          onClick={() => setAuthModalOpen(true)}
          className="w-full min-h-[48px] bg-gradient-to-r from-red-600 to-orange-500 text-white font-semibold text-sm rounded-xl"
        >
          Continue with Google
        </button>
      </div>
    );
  }

  const minWd = settings.minWithdrawal || 101;

  const handleSubmitWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (profile.isBanned) {
      setFeedback({ type: 'err', text: 'Suspended accounts cannot withdraw.' });
      return;
    }
    if (!profile.upiId || profile.upiId.trim().length < 5 || !profile.upiId.includes('@')) {
      setFeedback({ type: 'err', text: 'Please save a valid UPI ID in Profile before withdrawing.' });
      return;
    }
    const amt = Math.round(Number(withdrawAmount));
    if (!Number.isFinite(amt) || amt < minWd) {
      setFeedback({ type: 'err', text: `Minimum withdrawal is ₹${minWd}.` });
      return;
    }
    if (amt > availableToWithdraw) {
      setFeedback({
        type: 'err',
        text: `Insufficient available balance. Available after ₹${pendingHeld} pending hold is ₹${availableToWithdraw}.`,
      });
      return;
    }

    if (!wdIdempotencyRef.current) {
      wdIdempotencyRef.current = `wd_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    }

    setSubmitting(true);
    try {
      await submitWithdrawalRequest(profile, amt, profile.upiId, wdIdempotencyRef.current);
      wdIdempotencyRef.current = '';
      await Promise.all([refreshProfile(), loadWalletData()]);
      setFeedback({
        type: 'ok',
        text: `Withdrawal request of ₹${amt} sent to admin for ${profile.upiId}. Funds are safely held until payout confirmation.`,
      });
    } catch (err: unknown) {
      wdIdempotencyRef.current = '';
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to submit withdrawal.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 pb-8 animate-jk-in">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold text-white">Wallet</h1>
          <p className="text-sm text-zinc-400 mt-0.5">
            100% Indian Rupees (₹ INR) · Match Rewards, Referrals &amp; UPI Withdrawals
          </p>
        </div>
      </div>

      {/* Wallet KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl jk-card-gold">
          <p className="text-xs text-zinc-400">Wallet Balance</p>
          <p className="text-2xl font-bold text-white mt-1 tabular-nums">
            <InrAmount amount={profile.walletBalance} />
          </p>
          {pendingHeld > 0 && (
            <p className="text-[11px] text-amber-300 mt-0.5 tabular-nums">
              ₹{availableToWithdraw} available (₹{pendingHeld} held)
            </p>
          )}
        </div>
        <div className="p-4 rounded-2xl jk-card-surface">
          <p className="text-xs text-zinc-400">Total Deposits</p>
          <p className="text-xl font-bold text-zinc-100 mt-1 tabular-nums">
            <InrAmount amount={profile.totalDeposits} />
          </p>
        </div>
        <div className="p-4 rounded-2xl jk-card-surface">
          <p className="text-xs text-zinc-400">Total Winnings</p>
          <p className="text-xl font-bold text-emerald-400 mt-1 tabular-nums">
            <InrAmount amount={profile.totalWinnings} />
          </p>
        </div>
        <div className="p-4 rounded-2xl jk-card-surface">
          <p className="text-xs text-zinc-400">Total Spent</p>
          <p className="text-xl font-bold text-zinc-300 mt-1 tabular-nums">
            <InrAmount amount={profile.totalSpent} />
          </p>
        </div>
      </div>

      <div className="p-4 rounded-2xl bg-zinc-900/80 border border-zinc-800 flex items-start gap-3 text-xs text-zinc-300">
        <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          Online payment gateways are disabled on JK ESPORTS. Your existing wallet balance remains active for joining tournaments, receiving match winnings and referral rewards, and submitting UPI withdrawal requests.
        </p>
      </div>

      {/* Sub-Tabs */}
      <div className="flex items-center gap-1 p-1 bg-[#141418] border border-zinc-800 rounded-xl overflow-x-auto">
        {[
          { id: 'withdraw', label: 'Withdraw' },
          { id: 'refer', label: 'Refer & Earn ₹50' },
          { id: 'transactions', label: 'Transactions' },
          { id: 'deposits', label: `Deposit History (${deposits.length})` },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => {
              setSubTab(t.id as typeof subTab);
              setFeedback(null);
            }}
            className={`min-h-[44px] px-4 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              subTab === t.id
                ? 'bg-gradient-to-r from-red-600 to-orange-500 text-white'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {feedback && (
        <div
          className={`p-4 rounded-xl border text-xs leading-relaxed ${
            feedback.type === 'ok'
              ? 'bg-emerald-950/40 border-emerald-700/60 text-emerald-200'
              : 'bg-red-950/50 border-red-800/60 text-red-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* WITHDRAW TAB (UNLIMITED REQUESTS UP TO BALANCE - PENDING HOLDS) */}
      {subTab === 'withdraw' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={handleSubmitWithdraw}
            className="p-5 rounded-2xl jk-card-surface space-y-5"
          >
            <div>
              <h2 className="font-display text-xl font-bold text-white">Request UPI Withdrawal</h2>
              <p className="text-xs text-zinc-400 mt-1">
                Minimum withdrawal ₹{minWd}. You can submit multiple withdrawals anytime within your available balance.
              </p>
            </div>

            {profile.isBanned && (
              <div className="p-3.5 rounded-xl bg-red-950/50 border border-red-800/60 text-xs text-red-200 flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
                <span>Banned accounts cannot withdraw funds.</span>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-3 rounded-xl bg-zinc-900 border border-zinc-800">
                <p className="text-[11px] text-zinc-500">Wallet</p>
                <p className="text-sm font-bold text-white tabular-nums mt-0.5">
                  <InrAmount amount={profile.walletBalance} />
                </p>
              </div>
              <div className="p-3 rounded-xl bg-zinc-900 border border-zinc-800">
                <p className="text-[11px] text-zinc-500">Pending Hold</p>
                <p className="text-sm font-bold text-amber-300 tabular-nums mt-0.5">
                  <InrAmount amount={pendingHeld} />
                </p>
              </div>
              <div className="p-3 rounded-xl bg-zinc-900 border border-emerald-500/30">
                <p className="text-[11px] text-zinc-400">Available</p>
                <p className="text-sm font-bold text-emerald-400 tabular-nums mt-0.5">
                  <InrAmount amount={availableToWithdraw} />
                </p>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs text-zinc-500">Saved Payout UPI ID</p>
                <p className="text-sm font-semibold text-white mt-0.5">
                  {profile.upiId || 'No UPI ID saved'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('profile')}
                className="min-h-[44px] px-3.5 text-xs font-semibold text-amber-400 hover:text-amber-300"
              >
                {profile.upiId ? 'Change' : 'Add UPI ID'}
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                Withdrawal Amount (Min ₹{minWd} · Max ₹{availableToWithdraw})
              </label>
              <input
                type="number"
                required
                min={minWd}
                max={Math.max(minWd, availableToWithdraw)}
                value={withdrawAmount}
                onChange={(e) => setWithdrawAmount(e.target.value)}
                className="w-full min-h-[46px] px-3.5 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white font-mono-num"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || profile.isBanned || !profile.upiId || availableToWithdraw < minWd}
              className="w-full min-h-[48px] bg-gradient-to-r from-red-600 to-orange-500 text-white font-semibold text-sm rounded-xl disabled:opacity-50"
            >
              {submitting ? 'Submitting...' : 'Request Withdrawal'}
            </button>
          </form>

          <div className="p-5 rounded-2xl jk-card-surface space-y-4">
            <h2 className="font-display text-xl font-bold text-white">Withdrawal Requests</h2>
            {withdrawals.length === 0 ? (
              <p className="text-sm text-zinc-500">No withdrawal requests yet.</p>
            ) : (
              <div className="space-y-3">
                {withdrawals.map((w) => (
                  <div
                    key={w.id}
                    className="p-3.5 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-bold text-white">
                        <InrAmount amount={w.amount} />
                      </p>
                      <p className="text-xs text-zinc-400">{w.upiId}</p>
                      {w.rejectionReason && (
                        <p className="text-xs text-red-400 mt-1">Reason: {w.rejectionReason}</p>
                      )}
                    </div>
                    <div className="text-right space-y-1">
                      <StatusBadge status={w.status} />
                      <p className="text-[11px] text-zinc-500">
                        {w.createdAt?.toDate ? formatIstDateTime(w.createdAt.toDate()) : ''}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* REFER & EARN TAB */}
      {subTab === 'refer' && <ReferAndEarnCard />}

      {/* TRANSACTIONS TAB */}
      {subTab === 'transactions' && (
        <div className="p-5 rounded-2xl jk-card-surface space-y-4">
          <h2 className="font-display text-xl font-bold text-white">Wallet Ledger</h2>
          {loading ? (
            <p className="text-sm text-zinc-500">Loading ledger...</p>
          ) : transactions.length === 0 ? (
            <p className="text-sm text-zinc-500">No wallet transactions recorded yet.</p>
          ) : (
            <div className="divide-y divide-zinc-800">
              {transactions.map((tx) => {
                const isCredit =
                  tx.type === 'deposit' ||
                  tx.type === 'win' ||
                  tx.type === 'refund' ||
                  tx.type === 'referral';
                return (
                  <div
                    key={tx.id}
                    className="py-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                          isCredit
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : 'bg-zinc-800 text-zinc-300'
                        }`}
                      >
                        {isCredit ? (
                          <ArrowDownLeft className="w-4 h-4" />
                        ) : (
                          <ArrowUpRight className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white truncate">
                          {tx.description}
                        </p>
                        <p className="text-xs text-zinc-500 capitalize">
                          {tx.type.replace('_', ' ')} · {tx.status} ·{' '}
                          {tx.createdAt?.toDate ? formatIstDateTime(tx.createdAt.toDate()) : ''}
                        </p>
                      </div>
                    </div>
                    <InrAmount
                      amount={isCredit ? tx.amount : -tx.amount}
                      showSign
                      className={`text-sm font-bold shrink-0 ${
                        tx.status === 'rejected'
                          ? 'text-zinc-500 line-through'
                          : isCredit
                          ? 'text-emerald-400'
                          : 'text-zinc-200'
                      }`}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* HISTORICAL DEPOSIT RECORDS TAB (READ-ONLY) */}
      {subTab === 'deposits' && (
        <div className="p-5 rounded-2xl jk-card-surface space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold text-white">Deposit History</h2>
            <span className="text-xs text-zinc-400">Read-only past records</span>
          </div>

          {loading ? (
            <p className="text-sm text-zinc-500">Loading history...</p>
          ) : deposits.length === 0 ? (
            <p className="text-sm text-zinc-500">No historical deposit records found.</p>
          ) : (
            <div className="divide-y divide-zinc-800">
              {deposits.map((d) => (
                <div
                  key={d.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <InrAmount amount={d.amount} className="text-base font-bold text-white" />
                      {d.utrNumber && (
                        <span className="font-mono-num text-xs text-zinc-300">
                          Ref: {d.utrNumber}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-500 mt-0.5">
                      {d.createdAt?.toDate ? formatIstDateTime(d.createdAt.toDate()) : ''} · {d.referenceNote}
                    </p>
                    {d.rejectionReason && (
                      <p className="text-xs text-red-400 mt-1">Rejected: {d.rejectionReason}</p>
                    )}
                  </div>
                  <StatusBadge status={d.status} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
