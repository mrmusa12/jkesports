import React, { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  ExternalLink,
  Info,
  Lock,
  MessageCircle,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { DEPOSIT_AMOUNTS, formatIstDateTime, WHATSAPP_SUPPORT_NUMBER } from '../lib/constants';
import { InrAmount } from '../components/InrAmount';
import { ReferAndEarnCard } from '../components/ReferAndEarnCard';
import {
  createYoupiDepositOrder,
  getUserDeposits,
  getUserTransactions,
  getWithdrawalSummary,
  getYoupiPublicStatus,
  submitWithdrawalRequest,
  submitYoupiManualUtr,
  syncYoupiDepositStatus,
} from '../services/localDatabase';
import type {
  DepositRequest,
  WalletTransaction,
  WithdrawalRequest,
  YoupiPublicStatus,
  YoupiSettlementState,
} from '../types';

function isSafeHttpUrl(raw?: string): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}


function buildDepositSupportUrl(input: { orderId?: string; amount: number; utr?: string }): string {
  const phone = WHATSAPP_SUPPORT_NUMBER.replace(/\D/g, '');
  const message = [
    'JK ESPORTS Deposit Support',
    `Deposit ID: ${input.orderId || 'Not available'}`,
    `Amount: ₹${input.amount}`,
    `UTR: ${input.utr || 'Not submitted'}`,
    'Please help verify my pending deposit.',
  ].join('\n');
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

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

function SettlementBadge({ state }: { state?: YoupiSettlementState }) {
  if (!state) return null;
  if (state === 'RECONCILED') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
        Bank Reconciled
      </span>
    );
  }
  if (state === 'FAILED') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-red-500/15 text-red-300 border border-red-500/30">
        Failed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-200 border border-amber-500/30">
      Pending Bank Verification
    </span>
  );
}

export function WalletPage({ onNavigate }: { onNavigate: (tab: string) => void }) {
  const { profile, settings, setAuthModalOpen, refreshProfile } = useAuth();
  const [subTab, setSubTab] = useState<'deposit' | 'withdraw' | 'refer' | 'transactions' | 'deposits'>('deposit');

  const [youpiStatus, setYoupiStatus] = useState<YoupiPublicStatus>({
    youpiConfigured: false,
    youpiLiveEnabled: false,
    verificationTestsPassed: false,
  });
  const [depositAmount, setDepositAmount] = useState('100');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [utrInput, setUtrInput] = useState('');
  const [submittingUtr, setSubmittingUtr] = useState(false);

  const [withdrawAmount, setWithdrawAmount] = useState('101');
  const [pendingHeld, setPendingHeld] = useState(0);
  const [availableToWithdraw, setAvailableToWithdraw] = useState(0);
  const [deposits, setDeposits] = useState<DepositRequest[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [showDepositSupport, setShowDepositSupport] = useState(false);
  const [supportDelayStartedAt, setSupportDelayStartedAt] = useState<number | null>(null);
  const wdIdempotencyRef = useRef<string>('');
  const utrIdempotencyRef = useRef<string>('');

  const loadWalletData = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    try {
      const [depList, wdSummary, txList, pgStatus] = await Promise.all([
        getUserDeposits(profile.uid),
        getWithdrawalSummary(profile.uid),
        getUserTransactions(profile.uid),
        getYoupiPublicStatus(),
      ]);
      setDeposits(depList);
      setWithdrawals(wdSummary.withdrawals);
      setPendingHeld(wdSummary.pendingHeld);
      setAvailableToWithdraw(wdSummary.availableToWithdraw);
      setTransactions(txList);
      setYoupiStatus(pgStatus);
    } finally {
      setLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    void loadWalletData();
  }, [loadWalletData]);

  const paymentAmount = Math.round(Number(depositAmount));
  const merchantUpiId = youpiStatus.merchantUpiId || 'mir-mohsin@ptyes';
  const merchantUpiName = youpiStatus.merchantUpiName || 'JK ESPORTS';
  const upiUri = 'upi://pay?pa=' + encodeURIComponent(merchantUpiId) + '&pn=' + encodeURIComponent(merchantUpiName) + '&am=' + encodeURIComponent(String(paymentAmount)) + '&cu=INR&tn=' + encodeURIComponent('JK ESPORTS wallet deposit');

  useEffect(() => {
    if (!Number.isFinite(paymentAmount) || paymentAmount < 50 || paymentAmount > 1999) { setQrDataUrl(''); return; }
    let cancelled = false;
    void QRCode.toDataURL(upiUri, { width: 280, margin: 2, errorCorrectionLevel: 'M' })
      .then((url) => { if (!cancelled) setQrDataUrl(url); })
      .catch(() => { if (!cancelled) setQrDataUrl(''); });
    return () => { cancelled = true; };
  }, [upiUri, paymentAmount]);
  useEffect(() => {
    if (supportDelayStartedAt === null) return;
    const remaining = Math.max(0, 60_000 - (Date.now() - supportDelayStartedAt));
    const timer = window.setTimeout(() => setShowDepositSupport(true), remaining);
    return () => window.clearTimeout(timer);
  }, [supportDelayStartedAt]);

  if (!profile) {
    return (
      <div className="py-12 max-w-md mx-auto space-y-5 text-center">
        <div className="w-14 h-14 rounded-2xl bg-amber-500/15 text-amber-400 mx-auto flex items-center justify-center">
          <Wallet className="w-7 h-7" />
        </div>
        <div>
          <h2 className="font-display text-3xl font-bold text-white">Wallet &amp; Payouts</h2>
          <p className="text-sm text-zinc-400 mt-1">
            All wallet balances, YouPI-PG UPI deposits, match winnings, referral rewards, and payouts are in Indian Rupees (₹ INR). Sign in with Google to manage your wallet.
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

  const minDep = 50;
  const maxDep = 1999;

  const handleSubmitUtr = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (profile.isBanned) {
      setFeedback({ type: 'err', text: 'Suspended accounts cannot submit UTRs.' });
      return;
    }
    const cleanUtr = utrInput.trim().replace(/\s+/g, '').toUpperCase();
    if (cleanUtr.length < 10 || cleanUtr.length > 32) {
      setFeedback({
        type: 'err',
        text: 'Enter a valid 10–32 character UPI UTR / Bank Reference number.',
      });
      return;
    }
    if (!utrIdempotencyRef.current) {
      utrIdempotencyRef.current = `utr_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    }
    setSubmittingUtr(true);
    try {
      const amt = Math.round(Number(depositAmount)) || minDep;
      const saved = await submitManualUpiDeposit({
        amount: amt,
        utrNumber: cleanUtr,
        idempotencyKey: utrIdempotencyRef.current,
      });
      utrIdempotencyRef.current = '';
      setUtrInput('');
      setShowDepositSupport(false);
      setSupportDelayStartedAt(Date.now());
      await loadWalletData();
      setFeedback({
        type: 'ok',
        text: `UTR ${saved.utrNumber} recorded. Deposit remains Pending until actual bank payment is independently verified.`,
      });
    } catch (err: unknown) {
      utrIdempotencyRef.current = '';
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not submit UTR reference.',
      });
    } finally {
      setSubmittingUtr(false);
    }
  };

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
            100% Indian Rupees (₹ INR) · JK ESPORTS UPI Deposits, Match Rewards &amp; Withdrawals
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
          Pay directly to JK ESPORTS using our UPI QR or UPI ID. Every deposit remains <strong className="text-white">Pending</strong> until an admin verifies the bank credit.
        </p>
      </div>

      {/* Sub-Tabs */}
      <div className="flex items-center gap-1 p-1 bg-[#141418] border border-zinc-800 rounded-xl overflow-x-auto">
        {[
          { id: 'deposit', label: 'Add Money (UPI)' },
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

      {/* JK ESPORTS NATIVE UPI DEPOSIT */}
      {subTab === 'deposit' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-5 rounded-2xl jk-card-surface space-y-5">
            <div>
              <h2 className="font-display text-xl font-bold text-white">Add Money via JK ESPORTS UPI</h2>
              <p className="text-xs text-zinc-400 mt-1">Minimum ₹50 · Maximum ₹1,999 · Any custom amount is accepted in this range</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {[100, 200, 500, 1000, 1999].map((preset) => (
                <button key={preset} type="button" onClick={() => setDepositAmount(String(preset))}
                  className={"min-h-[38px] px-3.5 rounded-lg text-xs font-semibold border font-mono-num " + (paymentAmount === preset ? "bg-orange-500 text-zinc-950 border-orange-400" : "bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-zinc-700")}>
                  ₹{preset}
                </button>
              ))}
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">Custom amount (₹50–₹1,999)</label>
              <input type="number" inputMode="numeric" required min={50} max={1999} step="1" value={depositAmount}
                onChange={(e) => setDepositAmount(e.target.value)}
                className="w-full min-h-[50px] px-3.5 bg-zinc-900 border border-zinc-800 rounded-xl text-base text-white font-mono-num" />
            </div>
            <div className="p-4 rounded-xl bg-white flex flex-col items-center gap-3">
              {qrDataUrl ? <img src={qrDataUrl} alt="JK ESPORTS UPI QR" className="w-56 h-56 object-contain" /> :
                <div className="w-56 h-56 flex items-center justify-center text-center text-sm text-zinc-500">Enter an amount between ₹50 and ₹1,999 to generate QR.</div>}
              <p className="text-zinc-900 font-bold text-lg">Pay ₹{Number.isFinite(paymentAmount) ? paymentAmount.toLocaleString('en-IN') : '—'}</p>
            </div>
            <div className="p-4 rounded-xl bg-zinc-900 border border-emerald-500/30 space-y-2 text-xs">
              <p className="font-semibold text-white">Payee: {merchantUpiName}</p>
              <p className="text-zinc-400">UPI ID: <strong className="text-emerald-300 font-mono">{merchantUpiId}</strong></p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => { void navigator.clipboard?.writeText(merchantUpiId); setFeedback({type:'ok',text:'JK ESPORTS UPI ID copied.'}); }}
                  className="min-h-[40px] px-4 rounded-lg bg-zinc-800 border border-zinc-700 text-white font-semibold">Copy UPI ID</button>
                <a href={upiUri} className="inline-flex min-h-[40px] items-center justify-center px-4 rounded-lg bg-emerald-600 text-white font-semibold">Open UPI App</a>
              </div>
              <p className="text-[11px] text-zinc-500">Confirm the payee name and exact amount in your UPI app before paying.</p>
            </div>
          </div>
          <form onSubmit={handleSubmitUtr} className="p-5 rounded-2xl jk-card-surface space-y-5">
            <div>
              <h2 className="font-display text-xl font-bold text-white">Submit Payment UTR</h2>
              <p className="text-xs text-zinc-400 mt-1">After paying, enter the UTR / bank reference. Your deposit stays Pending until admin verification.</p>
            </div>
            <div className="p-3 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-zinc-300">
              Deposit amount: <strong className="text-white">₹{Number.isFinite(paymentAmount) ? paymentAmount.toLocaleString('en-IN') : '—'}</strong>
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">UPI UTR / Bank Reference ID (10–32 characters)</label>
              <input type="text" required minLength={10} maxLength={32} value={utrInput}
                onChange={(e) => setUtrInput(e.target.value)} placeholder="Enter UTR / transaction reference"
                className="w-full min-h-[46px] px-3.5 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white font-mono-num uppercase" />
            </div>
            <div className="p-3 rounded-xl bg-zinc-900/90 border border-zinc-800 flex items-start gap-2.5 text-[11px] text-zinc-400">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>Duplicate UTRs are blocked. UTR or phone notification alone never credits the wallet; admin must verify the bank credit.</span>
            </div>
            <button type="submit" disabled={submittingUtr || profile.isBanned || !Number.isFinite(paymentAmount) || paymentAmount < 50 || paymentAmount > 1999}
              className="w-full min-h-[48px] bg-gradient-to-r from-red-600 to-orange-500 text-white font-semibold text-sm rounded-xl disabled:opacity-50">
              {submittingUtr ? 'Submitting...' : 'Submit UTR for Verification'}
            </button>
            {showDepositSupport && (
              <a href={buildDepositSupportUrl({ amount: paymentAmount, utr: utrInput.trim() })} target="_blank" rel="noopener noreferrer"
                className="w-full min-h-[46px] px-4 bg-[#075e54] hover:bg-[#064e46] text-white font-semibold text-sm rounded-xl inline-flex items-center justify-center gap-2">
                <MessageCircle className="w-4 h-4" /> Payment pending? WhatsApp Support
              </a>
            )}
            {supportDelayStartedAt !== null && !showDepositSupport && (
              <p className="text-center text-[11px] text-zinc-500">WhatsApp Support button appears one minute after UTR submission.</p>
            )}
          </form>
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

      {/* DEPOSIT HISTORY TAB */}
      {subTab === 'deposits' && (
        <div className="p-5 rounded-2xl jk-card-surface space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold text-white">Deposit History</h2>
            <span className="text-xs text-zinc-400">JK ESPORTS UPI</span>
          </div>

          {loading ? (
            <p className="text-sm text-zinc-500">Loading history...</p>
          ) : deposits.length === 0 ? (
            <p className="text-sm text-zinc-500">No deposit records found.</p>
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
                      {d.orderId && (
                        <span className="font-mono-num text-[11px] text-orange-300">
                          {d.orderId}
                        </span>
                      )}
                      {d.utrNumber && (
                        <span className="font-mono-num text-xs text-zinc-300">
                          UTR: {d.utrNumber}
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
                  <div className="flex items-center gap-2">
                    {d.status === 'pending' && (
                      <a
                        href={buildDepositSupportUrl({ orderId: d.orderId, amount: d.amount, utr: d.utrNumber })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[34px] px-3 bg-[#075e54] text-white text-[11px] font-semibold rounded-lg inline-flex items-center gap-1"
                      >
                        <MessageCircle className="w-3 h-3" />
                        WhatsApp
                      </a>
                    )}
                    <StatusBadge status={d.status} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
