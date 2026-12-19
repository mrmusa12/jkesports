import React, { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Info,
  MessageCircle,
  ShieldAlert,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatIstDateTime, WHATSAPP_SUPPORT_NUMBER } from '../lib/constants';
import { InrAmount } from '../components/InrAmount';
import { ReferAndEarnCard } from '../components/ReferAndEarnCard';
import {
  getUserDeposits,
  getUserTransactions,
  getWithdrawalSummary,
  getYoupiPublicStatus,
  submitWithdrawalRequest,
  submitManualUpiDeposit,
} from '../services/localDatabase';
import type {
  DepositRequest,
  WalletTransaction,
  WithdrawalRequest,
  YoupiPublicStatus,
} from '../types';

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
  const [copiedUpi, setCopiedUpi] = useState(false);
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
            Manage UPI deposits, match winnings, referral rewards, and payouts in Indian Rupees (₹ INR). Sign in with Google to manage your wallet.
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
    const requestedAmount = Math.round(Number(depositAmount));
    if (!Number.isFinite(requestedAmount) || requestedAmount < 50 || requestedAmount > 1999) {
      setFeedback({ type: 'err', text: 'Deposit amount must be between ₹50 and ₹1,999.' });
      return;
    }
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
      const amt = requestedAmount;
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
    <div className="min-w-0 space-y-4 sm:space-y-6 pb-8 animate-jk-in">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">Wallet</h1>
          <p className="text-sm text-zinc-400 mt-0.5">
            UPI deposits, match rewards &amp; withdrawals · INR
          </p>
        </div>
      </div>

      {/* Wallet KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
        <div className="min-w-0 p-3 sm:p-4 rounded-2xl jk-card-gold">
          <p className="text-xs text-zinc-400">Wallet Balance</p>
          <p className="text-xl sm:text-2xl font-bold text-white mt-1 tabular-nums truncate">
            <InrAmount amount={profile.walletBalance} />
          </p>
          {pendingHeld > 0 && (
            <p className="text-[11px] text-amber-300 mt-0.5 tabular-nums">
              ₹{availableToWithdraw} available (₹{pendingHeld} held)
            </p>
          )}
        </div>
        <div className="min-w-0 p-3 sm:p-4 rounded-2xl jk-card-surface">
          <p className="text-xs text-zinc-400">Total Deposits</p>
          <p className="text-lg sm:text-xl font-bold text-zinc-100 mt-1 tabular-nums truncate">
            <InrAmount amount={profile.totalDeposits} />
          </p>
        </div>
        <div className="min-w-0 p-3 sm:p-4 rounded-2xl jk-card-surface">
          <p className="text-xs text-zinc-400">Total Winnings</p>
          <p className="text-lg sm:text-xl font-bold text-emerald-400 mt-1 tabular-nums truncate">
            <InrAmount amount={profile.totalWinnings} />
          </p>
        </div>
        <div className="min-w-0 p-3 sm:p-4 rounded-2xl jk-card-surface">
          <p className="text-xs text-zinc-400">Total Spent</p>
          <p className="text-lg sm:text-xl font-bold text-zinc-300 mt-1 tabular-nums truncate">
            <InrAmount amount={profile.totalSpent} />
          </p>
        </div>
      </div>

      <div className="p-4 rounded-2xl bg-zinc-900/80 border border-zinc-800 flex items-start gap-3 text-xs text-zinc-300">
        <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          Pay using the QR or UPI ID below. Your deposit stays <strong className="text-white">Pending</strong> until the payment is checked against the bank credit. You can track every request in Deposit History.
        </p>
      </div>

      {/* Sub-Tabs */}
      <div className="flex items-center gap-1 p-1 bg-[#141418] border border-zinc-800 rounded-xl overflow-x-auto overscroll-x-contain snap-x">
        {[
          { id: 'deposit', label: 'Add Money (UPI)', mobileLabel: 'Add Money' },
          { id: 'withdraw', label: 'Withdraw', mobileLabel: 'Withdraw' },
          { id: 'refer', label: 'Refer & Earn ₹50', mobileLabel: 'Refer' },
          { id: 'transactions', label: 'Transactions', mobileLabel: 'Activity' },
          { id: 'deposits', label: `Deposit History (${deposits.length})`, mobileLabel: 'Deposits' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => {
              setSubTab(t.id as typeof subTab);
              setFeedback(null);
            }}
            className={`min-h-[44px] px-3 sm:px-4 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 snap-start ${
              subTab === t.id
                ? 'bg-gradient-to-r from-red-600 to-orange-500 text-white'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <span className="sm:hidden">{t.mobileLabel}</span>
            <span className="hidden sm:inline">{t.label}</span>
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

      {/* JK ESPORTS UPI CHECKOUT */}
      {subTab === 'deposit' && (
        <div className="max-w-3xl mx-auto space-y-4">
          <div className="rounded-3xl border border-orange-500/20 bg-gradient-to-br from-[#2a1711] via-[#171419] to-[#101116] p-5 sm:p-7">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <span className="inline-flex items-center rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">JK ESPORTS UPI CHECKOUT</span>
                <h2 className="mt-3 font-display text-2xl sm:text-3xl font-extrabold text-white">Add money to your wallet</h2>
                <p className="mt-1 text-sm text-zinc-400">Pay using any UPI app · ₹50 minimum · ₹1,999 maximum</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3 self-start sm:self-auto shrink-0"><p className="text-[10px] uppercase text-zinc-500">Deposit range</p><p className="mt-1 text-xl font-bold text-white tabular-nums">₹50 – ₹1,999</p></div>
            </div>
          </div>
          <p className="text-xs text-zinc-400">Choose an amount, pay once, then submit your UTR once. You can track the result in Deposit History.</p>
          <div className="grid grid-cols-1 gap-4">
            <section className="rounded-2xl border border-zinc-800 bg-[#141419] p-4 sm:p-5 space-y-4">
              <div><p className="text-xs font-semibold uppercase tracking-wider text-orange-300">Step 1</p><h3 className="mt-1 text-lg font-bold text-white">Choose deposit amount</h3></div>
              <div className="grid grid-cols-3 gap-2">
                {[50,100,200,500,1000,1999].map((preset) => <button key={preset} type="button" onClick={() => setDepositAmount(String(preset))} className={"min-h-[48px] touch-manipulation rounded-xl border text-sm font-bold tabular-nums " + (paymentAmount === preset ? "border-orange-400 bg-orange-500 text-zinc-950" : "border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-orange-500/60")}>₹{preset.toLocaleString('en-IN')}</button>)}
              </div>
              <div><label className="mb-2 block text-xs font-medium text-zinc-400">Or enter custom amount (₹50–₹1,999)</label><div className="flex items-center rounded-2xl border border-zinc-700 bg-[#0c0c10] px-4 focus-within:border-orange-500"><span className="text-xl font-bold text-zinc-500">₹</span><input type="number" inputMode="numeric" required min={50} max={1999} step="1" value={depositAmount} onChange={(e) => setDepositAmount(e.target.value)} className="min-w-0 w-full min-h-[56px] bg-transparent px-3 text-2xl font-bold text-white outline-none font-mono-num"/></div>{(!Number.isFinite(paymentAmount) || paymentAmount < 50 || paymentAmount > 1999) && <p className="mt-2 text-xs text-red-300">Enter a whole amount between ₹50 and ₹1,999.</p>}</div>
              <div className="rounded-2xl border border-orange-500/20 bg-orange-500/[0.06] p-4 flex flex-wrap items-center justify-between gap-2"><div><p className="text-xs text-zinc-400">Exact payment amount</p><p className="text-[11px] text-zinc-500">Pay this amount only</p></div><p className="text-2xl font-extrabold text-white tabular-nums">₹{Number.isFinite(paymentAmount) ? paymentAmount.toLocaleString('en-IN') : '—'}</p></div>
            </section>
            <section className="rounded-2xl border border-zinc-800 bg-[#141419] p-4 sm:p-5 space-y-4">
              <div><p className="text-xs font-semibold uppercase tracking-wider text-orange-300">Step 2</p><h3 className="mt-1 text-lg font-bold text-white">Scan QR &amp; pay</h3><p className="mt-1 text-xs text-zinc-500">Scan using Paytm, PhonePe, Google Pay or another UPI app.</p></div>
              <div className="rounded-2xl bg-white p-3 flex flex-col items-center">{qrDataUrl && paymentAmount >= 50 && paymentAmount <= 1999 ? <img src={qrDataUrl} alt="JK ESPORTS UPI payment QR code" className="w-full max-w-[208px] aspect-square sm:max-w-[224px] object-contain"/> : <div className="w-full max-w-[208px] aspect-square flex items-center justify-center text-center text-xs text-zinc-500 px-3">Enter ₹50–₹1,999 to generate QR</div>}<p className="mt-1 text-sm font-extrabold text-zinc-900 tabular-nums">₹{Number.isFinite(paymentAmount) ? paymentAmount.toLocaleString('en-IN') : '—'}</p><p className="text-[10px] text-zinc-500">JK ESPORTS · INR</p></div>
              <div className="rounded-2xl border border-emerald-500/20 bg-gradient-to-br from-emerald-500/[0.08] to-[#0d0d12] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">Paying to</p><span className="text-[10px] text-zinc-400">Check before paying</span></div>
                <div><p className="text-[10px] uppercase tracking-wider text-zinc-500">Payee name</p><p className="mt-1 text-base font-bold text-white break-words">{merchantUpiName}</p></div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/5 pt-3"><div className="min-w-0 flex-1"><p className="text-[10px] uppercase tracking-wider text-zinc-500">UPI ID</p><p className="mt-1 break-all text-sm font-semibold text-emerald-300 font-mono">{merchantUpiId}</p></div><button type="button" onClick={() => { void navigator.clipboard?.writeText(merchantUpiId); setCopiedUpi(true); window.setTimeout(() => setCopiedUpi(false), 1800); setFeedback({type:'ok',text:'UPI ID copied. Open your UPI app to pay.'}); }} className="shrink-0 min-h-[44px] touch-manipulation rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/20">{copiedUpi ? 'Copied!' : 'Copy UPI ID'}</button></div>
              </div>
              <a href={upiUri} onClick={(e) => { if (!Number.isFinite(paymentAmount) || paymentAmount < 50 || paymentAmount > 1999) e.preventDefault(); }} className={"flex min-h-[50px] px-4 items-center justify-center rounded-xl text-sm font-bold text-center " + (paymentAmount >= 50 && paymentAmount <= 1999 ? "bg-gradient-to-r from-emerald-600 to-green-500 text-white" : "pointer-events-none bg-zinc-800 text-zinc-500")}>Open UPI App · Pay ₹{Number.isFinite(paymentAmount) ? paymentAmount.toLocaleString('en-IN') : '—'}</a>
              <div className="rounded-xl border border-zinc-700/70 bg-zinc-900/70 p-3 space-y-1"><p className="text-xs font-semibold text-zinc-200">Before you approve the payment</p><p className="text-[11px] leading-relaxed text-zinc-400">Confirm the payee name and exact amount in your UPI app. Enter your UPI PIN only inside that app. JK ESPORTS support will never ask you for your PIN or OTP.</p></div>
            </section>
          </div>
          <form onSubmit={handleSubmitUtr} className="rounded-2xl border border-zinc-800 bg-[#141419] p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2"><div><p className="text-xs font-semibold uppercase tracking-wider text-orange-300">Step 3</p><h3 className="mt-1 text-lg font-bold text-white">Confirm your payment</h3><p className="mt-1 text-xs text-zinc-500">After payment, enter the UTR from your UPI app. Submit it once only.</p></div><span className="self-start sm:self-auto rounded-md border border-amber-500/20 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-200 shrink-0">Verification required</span></div>
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3"><div><label className="mb-2 block text-xs font-medium text-zinc-400">UPI UTR / bank reference ID</label><input type="text" required minLength={10} maxLength={32} value={utrInput} onChange={(e) => setUtrInput(e.target.value.toUpperCase())} placeholder="Enter 10–32 character UTR" className="w-full min-h-[52px] rounded-xl border border-zinc-700 bg-[#0c0c10] px-4 text-base text-white font-mono-num uppercase outline-none focus:border-orange-500"/></div><div className="flex items-end"><button type="submit" disabled={submittingUtr || profile.isBanned || !Number.isFinite(paymentAmount) || paymentAmount < 50 || paymentAmount > 1999} className="w-full sm:w-auto sm:min-w-[190px] min-h-[52px] touch-manipulation rounded-xl bg-gradient-to-r from-red-600 to-orange-500 px-5 text-sm font-bold text-white disabled:opacity-50">{submittingUtr ? 'Submitting…' : 'Submit UTR once'}</button></div></div>
            <div className="rounded-2xl border border-amber-500/20 bg-amber-500/[0.06] p-4 space-y-2"><div className="flex items-center gap-2 text-[11px] font-semibold text-amber-200"><ShieldAlert className="h-4 w-4 shrink-0"/> What happens after you submit?</div><ol className="list-decimal pl-5 space-y-1 text-[11px] leading-relaxed text-zinc-300"><li>Your UTR is saved and the request appears in Deposit History.</li><li>The request stays Pending while the payment is checked against the bank credit.</li><li>Your wallet is credited only after the payment is verified. A UTR or screenshot alone does not confirm payment.</li></ol><p className="border-t border-amber-500/15 pt-2 text-[11px] text-zinc-400">Never share your UPI PIN or OTP with anyone, including support.</p></div>
            {showDepositSupport && <a href={buildDepositSupportUrl({amount:paymentAmount,utr:utrInput.trim()})} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-[#075e54] px-4 text-sm font-semibold text-white"><MessageCircle className="w-4 h-4 shrink-0"/>Payment pending? WhatsApp Support</a>}
            {supportDelayStartedAt !== null && !showDepositSupport && <p className="text-center text-[11px] text-zinc-500">WhatsApp Support appears one minute after UTR submission.</p>}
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
              <div className="min-w-0 flex-1">
                <p className="text-xs text-zinc-500">Saved Payout UPI ID</p>
                <p className="text-sm font-semibold text-white mt-0.5 break-all">
                  {profile.upiId || 'No UPI ID saved'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('profile')}
                className="min-h-[44px] px-3.5 text-xs font-semibold text-amber-400 hover:text-amber-300 shrink-0"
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
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-white tabular-nums">
                        <InrAmount amount={w.amount} />
                      </p>
                      <p className="text-xs text-zinc-400 break-all">{w.upiId}</p>
                      {w.rejectionReason && (
                        <p className="text-xs text-red-400 mt-1 break-words">Reason: {w.rejectionReason}</p>
                      )}
                    </div>
                    <div className="text-right space-y-1 shrink-0">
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
                    <div className="flex items-start gap-3 min-w-0 flex-1">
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
                      <div className="min-w-0 flex-1">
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
                      className={`text-sm font-bold shrink-0 tabular-nums ${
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
          <div className="flex flex-wrap items-center justify-between gap-2">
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
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <InrAmount amount={d.amount} className="text-base font-bold text-white tabular-nums" />
                      {d.orderId && (
                        <span className="font-mono-num text-[11px] text-orange-300 break-all">
                          {d.orderId}
                        </span>
                      )}
                      {d.utrNumber && (
                        <span className="font-mono-num text-xs text-zinc-300 break-all">
                          UTR: {d.utrNumber}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-500 mt-0.5 break-words">
                      {d.createdAt?.toDate ? formatIstDateTime(d.createdAt.toDate()) : ''} · {d.referenceNote}
                    </p>
                    {d.rejectionReason && (
                      <p className="text-xs text-red-400 mt-1 break-words">Rejected: {d.rejectionReason}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {d.status === 'pending' && (
                      <a
                        href={buildDepositSupportUrl({ orderId: d.orderId, amount: d.amount, utr: d.utrNumber })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[44px] px-3.5 bg-[#075e54] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5"
                      >
                        <MessageCircle className="w-3.5 h-3.5 shrink-0" />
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
