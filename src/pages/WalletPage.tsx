import React, { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  ChevronDown,
  Copy,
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
  getPublicDepositConfig,
  getUserDeposits,
  getUserTransactions,
  getWithdrawalSummary,
  submitWithdrawalRequest,
  submitManualUpiDeposit,
} from '../services/localDatabase';
import type {
  DepositRequest,
  PublicDepositConfig,
  WalletTransaction,
  WithdrawalRequest,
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
      <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
        Approved
      </span>
    );
  }
  if (status === 'rejected') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-red-500/15 text-red-400 border border-red-500/30">
        Rejected
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
      Pending
    </span>
  );
}

export function WalletPage({ onNavigate }: { onNavigate: (tab: string) => void }) {
  const { profile, settings, setAuthModalOpen, refreshProfile } = useAuth();
  const [subTab, setSubTab] = useState<'deposit' | 'withdraw' | 'refer' | 'transactions' | 'deposits'>('deposit');

  const [depositConfig, setDepositConfig] = useState<PublicDepositConfig>({
    minDepositInr: 50,
    maxDepositInr: 1999,
    merchantUpiId: 'mir-mohsin@ptyes',
    merchantUpiName: 'JK ESPORTS',
    whatsappSupportPhone: WHATSAPP_SUPPORT_NUMBER.replace(/\D/g, ''),
    paymentGatewaysEnabled: false,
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
      const [depList, wdSummary, txList, pubCfg] = await Promise.all([
        getUserDeposits(profile.uid),
        getWithdrawalSummary(profile.uid),
        getUserTransactions(profile.uid),
        getPublicDepositConfig(),
      ]);
      setDeposits(depList);
      setWithdrawals(wdSummary.withdrawals);
      setPendingHeld(wdSummary.pendingHeld);
      setAvailableToWithdraw(wdSummary.availableToWithdraw);
      setTransactions(txList);
      setDepositConfig(pubCfg);
    } finally {
      setLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    void loadWalletData();
  }, [loadWalletData]);

  const minDep = depositConfig.minDepositInr || 50;
  const maxDep = depositConfig.maxDepositInr || 1999;
  const paymentAmount = Math.round(Number(depositAmount));
  const merchantUpiId = depositConfig.merchantUpiId || 'mir-mohsin@ptyes';
  const merchantUpiName = depositConfig.merchantUpiName || 'JK ESPORTS';
  const upiUri = 'upi://pay?pa=' + encodeURIComponent(merchantUpiId) + '&pn=' + encodeURIComponent(merchantUpiName) + '&am=' + encodeURIComponent(String(paymentAmount)) + '&cu=INR&tn=' + encodeURIComponent('JK ESPORTS wallet deposit');

  useEffect(() => {
    if (!Number.isFinite(paymentAmount) || paymentAmount < minDep || paymentAmount > maxDep) { setQrDataUrl(''); return; }
    let cancelled = false;
    void QRCode.toDataURL(upiUri, { width: 280, margin: 2, errorCorrectionLevel: 'M' })
      .then((url) => { if (!cancelled) setQrDataUrl(url); })
      .catch(() => { if (!cancelled) setQrDataUrl(''); });
    return () => { cancelled = true; };
  }, [upiUri, paymentAmount, minDep, maxDep]);
  useEffect(() => {
    if (supportDelayStartedAt === null) return;
    const remaining = Math.max(0, 60_000 - (Date.now() - supportDelayStartedAt));
    const timer = window.setTimeout(() => setShowDepositSupport(true), remaining);
    return () => window.clearTimeout(timer);
  }, [supportDelayStartedAt]);

  if (!profile) {
    return (
      <div className="py-8 max-w-sm mx-auto space-y-3 text-center">
        <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-400 mx-auto flex items-center justify-center">
          <Wallet className="w-5 h-5" />
        </div>
        <div>
          <h2 className="font-display text-xl font-bold text-white">Wallet &amp; Payouts</h2>
          <p className="text-[11px] text-zinc-400 mt-0.5">
            Sign in with Google to manage UPI deposits, winnings, and withdrawals in ₹ INR.
          </p>
        </div>
        <button
          onClick={() => setAuthModalOpen(true)}
          className="w-full h-9 bg-gradient-to-r from-red-600 to-orange-500 text-white font-semibold text-[12px] rounded-lg"
        >
          Continue with Google
        </button>
      </div>
    );
  }

  const handleSubmitUtr = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (profile.isBanned) {
      setFeedback({ type: 'err', text: 'Suspended accounts cannot submit UTRs.' });
      return;
    }
    const cleanUtr = utrInput.trim().replace(/\s+/g, '').toUpperCase();
    const requestedAmount = Math.round(Number(depositAmount));
    if (!Number.isFinite(requestedAmount) || requestedAmount < minDep || requestedAmount > maxDep) {
      setFeedback({
        type: 'err',
        text: `Deposit amount must be between ₹${minDep} and ₹${maxDep.toLocaleString('en-IN')}.`,
      });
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
    <div className="min-w-0 space-y-2.5 pb-4 animate-jk-in">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-[20px] sm:text-2xl font-bold text-white leading-tight">
            Wallet
          </h1>
          <p className="text-[11px] text-zinc-400">
            UPI deposits, rewards &amp; withdrawals · INR
          </p>
        </div>
      </div>

      {/* Compact Wallet KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-1.5 sm:gap-2">
        <div className="min-w-0 p-2 sm:p-2.5 rounded-[11px] jk-card-gold">
          <p className="text-[10px] text-zinc-400 leading-tight">Balance</p>
          <p className="text-[16px] sm:text-lg font-bold text-white tabular-nums truncate leading-tight mt-0.5">
            <InrAmount amount={profile.walletBalance} />
          </p>
          {pendingHeld > 0 && (
            <p className="text-[10px] text-amber-300 tabular-nums truncate">
              ₹{availableToWithdraw} free (₹{pendingHeld} held)
            </p>
          )}
        </div>
        <div className="min-w-0 p-2 sm:p-2.5 rounded-[11px] jk-card-surface">
          <p className="text-[10px] text-zinc-400 leading-tight">Deposits</p>
          <p className="text-[15px] sm:text-base font-bold text-zinc-100 tabular-nums truncate leading-tight mt-0.5">
            <InrAmount amount={profile.totalDeposits} />
          </p>
        </div>
        <div className="min-w-0 p-2 sm:p-2.5 rounded-[11px] jk-card-surface">
          <p className="text-[10px] text-zinc-400 leading-tight">Winnings</p>
          <p className="text-[15px] sm:text-base font-bold text-emerald-400 tabular-nums truncate leading-tight mt-0.5">
            <InrAmount amount={profile.totalWinnings} />
          </p>
        </div>
        <div className="min-w-0 p-2 sm:p-2.5 rounded-[11px] jk-card-surface">
          <p className="text-[10px] text-zinc-400 leading-tight">Spent</p>
          <p className="text-[15px] sm:text-base font-bold text-zinc-300 tabular-nums truncate leading-tight mt-0.5">
            <InrAmount amount={profile.totalSpent} />
          </p>
        </div>
      </div>

      {/* Compact Sub-Tabs */}
      <div className="flex items-center gap-1 p-0.5 bg-[#141418] border border-zinc-800 rounded-lg overflow-x-auto jk-scrollbar-none">
        {[
          { id: 'deposit', label: 'Add Money', mobileLabel: 'Add Money' },
          { id: 'withdraw', label: 'Withdraw', mobileLabel: 'Withdraw' },
          { id: 'refer', label: 'Refer ₹50', mobileLabel: 'Refer' },
          { id: 'transactions', label: 'Activity', mobileLabel: 'Activity' },
          { id: 'deposits', label: `Deposits (${deposits.length})`, mobileLabel: 'History' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => {
              setSubTab(t.id as typeof subTab);
              setFeedback(null);
            }}
            className={`h-8 px-2.5 sm:px-3 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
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
          className={`px-3 py-2 rounded-lg border text-[11px] leading-snug ${
            feedback.type === 'ok'
              ? 'bg-emerald-950/40 border-emerald-700/60 text-emerald-200'
              : 'bg-red-950/50 border-red-800/60 text-red-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* JK ESPORTS UPI CHECKOUT — Compact above-the-fold mobile layout */}
      {subTab === 'deposit' && (
        <div className="max-w-xl mx-auto">
          <div className="rounded-[11px] border border-orange-500/25 bg-[#141419] p-2.5 sm:p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-zinc-800/80">
              <div className="min-w-0">
                <h2 className="font-display text-[15px] font-bold text-white leading-tight">
                  Add Money (UPI)
                </h2>
                <p className="text-[10px] text-zinc-400 truncate">
                  Pay exact amount, then submit your 12-digit UTR
                </p>
              </div>
              <span className="shrink-0 rounded-md border border-orange-500/30 bg-orange-500/10 px-2 py-0.5 text-[10px] font-semibold text-orange-200 tabular-nums whitespace-nowrap">
                ₹{minDep}–₹{maxDep.toLocaleString('en-IN')}
              </span>
            </div>

            {/* Compact Amount Selector */}
            <div className="space-y-1.5">
              <div className="grid grid-cols-6 gap-1">
                {[50, 100, 200, 500, 1000, 1999].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setDepositAmount(String(preset))}
                    className={
                      'h-8 touch-manipulation rounded-lg border text-[10px] sm:text-[11px] font-semibold tabular-nums transition-colors ' +
                      (paymentAmount === preset
                        ? 'border-orange-400 bg-orange-500 text-zinc-950'
                        : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-orange-500/60')
                    }
                  >
                    ₹{preset}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <div className="flex flex-1 min-w-0 items-center rounded-lg border border-zinc-700 bg-[#0c0c10] px-2.5 focus-within:border-orange-500">
                  <span className="text-xs font-bold text-zinc-500">₹</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    aria-label="Custom deposit amount in INR"
                    required
                    min={minDep}
                    max={maxDep}
                    step="1"
                    value={depositAmount}
                    onChange={(e) => setDepositAmount(e.target.value)}
                    className="min-w-0 w-full h-9 bg-transparent px-1.5 text-sm font-bold text-white outline-none font-mono-num"
                  />
                </div>
                <span className="shrink-0 text-[10px] text-zinc-400">
                  ₹{minDep}–₹{maxDep.toLocaleString('en-IN')}
                </span>
              </div>
              {(!Number.isFinite(paymentAmount) || paymentAmount < minDep || paymentAmount > maxDep) && (
                <p className="text-[10px] text-red-300">
                  Enter a whole amount between ₹{minDep} and ₹{maxDep.toLocaleString('en-IN')}.
                </p>
              )}
            </div>

            {/* Side-by-Side Compact QR Code + UPI ID / Copy / Open App */}
            <div className="rounded-lg border border-emerald-500/20 bg-zinc-950/60 p-2 flex max-[359px]:flex-col items-center gap-2.5">
              <div className="shrink-0 rounded-lg bg-white p-1 flex flex-col items-center">
                {qrDataUrl && paymentAmount >= minDep && paymentAmount <= maxDep ? (
                  <img
                    src={qrDataUrl}
                    alt="JK ESPORTS UPI payment QR code"
                    className="w-28 h-28 sm:w-32 sm:h-32 object-contain"
                  />
                ) : (
                  <div className="w-28 h-28 sm:w-32 sm:h-32 flex items-center justify-center text-center text-[10px] text-zinc-500 px-1">
                    Enter ₹{minDep}–₹{maxDep.toLocaleString('en-IN')}
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1 w-full space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[9px] font-bold uppercase tracking-wider text-emerald-300">
                      Paying to
                    </p>
                    <p className="text-[12px] font-bold text-white truncate">{merchantUpiName}</p>
                  </div>
                  <p className="text-[14px] font-bold text-white tabular-nums shrink-0">
                    ₹{Number.isFinite(paymentAmount) ? paymentAmount.toLocaleString('en-IN') : '—'}
                  </p>
                </div>

                <div className="rounded-md border border-zinc-800 bg-[#0d0d12] px-2 py-1.5 flex items-center justify-between gap-1.5">
                  <div className="min-w-0 flex-1">
                    <p className="text-[9px] uppercase tracking-wider text-zinc-500">UPI ID</p>
                    <p className="text-[11px] font-semibold text-emerald-300 font-mono truncate leading-tight">
                      {merchantUpiId}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(merchantUpiId);
                      setCopiedUpi(true);
                      window.setTimeout(() => setCopiedUpi(false), 1800);
                      setFeedback({ type: 'ok', text: 'UPI ID copied. Open your UPI app to pay.' });
                    }}
                    className="shrink-0 h-7 px-2 touch-manipulation rounded border border-emerald-500/30 bg-emerald-500/10 text-[10px] font-semibold text-emerald-200 hover:bg-emerald-500/20 inline-flex items-center gap-1"
                  >
                    {copiedUpi ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copiedUpi ? 'Copied' : 'Copy'}
                  </button>
                </div>

                <a
                  href={upiUri}
                  onClick={(e) => {
                    if (!Number.isFinite(paymentAmount) || paymentAmount < minDep || paymentAmount > maxDep) {
                      e.preventDefault();
                    }
                  }}
                  className={
                    'flex h-8 px-2.5 items-center justify-center rounded-lg text-[11px] font-semibold text-center whitespace-nowrap ' +
                    (paymentAmount >= minDep && paymentAmount <= maxDep
                      ? 'bg-gradient-to-r from-emerald-600 to-green-500 text-white'
                      : 'pointer-events-none bg-zinc-800 text-zinc-500')
                  }
                >
                  Open UPI App · ₹{Number.isFinite(paymentAmount) ? paymentAmount.toLocaleString('en-IN') : '—'}
                </a>
              </div>
            </div>

            {/* UTR Input & Submit */}
            <form onSubmit={handleSubmitUtr} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="utr-input" className="text-[11px] font-semibold text-zinc-200">
                  UPI UTR / Bank Ref Number
                </label>
                <span className="rounded border border-amber-500/25 bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-semibold text-amber-200 shrink-0">
                  Verify once
                </span>
              </div>
              <div className="grid grid-cols-[1fr_auto] max-[359px]:grid-cols-1 gap-1.5">
                <input
                  id="utr-input"
                  type="text"
                  required
                  minLength={10}
                  maxLength={32}
                  value={utrInput}
                  onChange={(e) => setUtrInput(e.target.value.toUpperCase())}
                  placeholder="Enter 12-digit UTR"
                  className="min-w-0 w-full h-9 rounded-lg border border-zinc-700 bg-[#0c0c10] px-2.5 text-[12px] text-white font-mono-num uppercase outline-none focus:border-orange-500"
                />
                <button
                  type="submit"
                  disabled={
                    submittingUtr ||
                    profile.isBanned ||
                    !Number.isFinite(paymentAmount) ||
                    paymentAmount < minDep ||
                    paymentAmount > maxDep
                  }
                  className="h-9 px-3.5 touch-manipulation rounded-lg bg-gradient-to-r from-red-600 to-orange-500 text-[12px] font-semibold text-white whitespace-nowrap disabled:opacity-50"
                >
                  {submittingUtr ? 'Submitting…' : 'Submit UTR'}
                </button>
              </div>

              {showDepositSupport && (
                <a
                  href={buildDepositSupportUrl({ amount: paymentAmount, utr: utrInput.trim() })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-[#075e54] px-3 text-[11px] font-semibold text-white"
                >
                  <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                  Payment pending? WhatsApp Support
                </a>
              )}
              {supportDelayStartedAt !== null && !showDepositSupport && (
                <p className="text-center text-[10px] text-zinc-500">
                  WhatsApp Support appears 1 minute after UTR submission.
                </p>
              )}
            </form>

            {/* Collapsible Instructions */}
            <details className="group rounded-lg border border-zinc-800 bg-zinc-900/60">
              <summary className="px-2.5 py-2 flex items-center justify-between gap-2 cursor-pointer list-none text-[11px] font-medium text-zinc-300 hover:text-white select-none [&::-webkit-details-marker]:hidden">
                <span className="inline-flex items-center gap-1.5">
                  <Info className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  Need help? Payment steps &amp; safety
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0 transition-transform duration-150 group-open:rotate-180" />
              </summary>
              <div className="px-2.5 pb-2.5 pt-1.5 space-y-1.5 text-[10px] leading-snug text-zinc-400 border-t border-zinc-800/80">
                <ol className="list-decimal pl-4 space-y-0.5 text-zinc-300">
                  <li>Scan QR or copy <span className="font-mono text-emerald-300">{merchantUpiId}</span> in Paytm, PhonePe, or Google Pay.</li>
                  <li>Pay exact amount ₹{Number.isFinite(paymentAmount) ? paymentAmount.toLocaleString('en-IN') : '—'} to {merchantUpiName}.</li>
                  <li>Submit the 10–32 character UTR once. Deposit stays Pending until bank verification.</li>
                </ol>
                <p className="flex items-start gap-1 text-amber-200/90">
                  <ShieldAlert className="w-3 h-3 shrink-0 mt-0.5" />
                  Never share your UPI PIN or OTP with anyone.
                </p>
              </div>
            </details>
          </div>
        </div>
      )}

      {/* WITHDRAW TAB */}
      {subTab === 'withdraw' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
          <form
            onSubmit={handleSubmitWithdraw}
            className="p-3 rounded-[11px] jk-card-surface space-y-2.5"
          >
            <div>
              <h2 className="font-display text-[15px] font-bold text-white">Request UPI Withdrawal</h2>
              <p className="text-[10px] text-zinc-400">
                Minimum withdrawal ₹{minWd} within your available balance.
              </p>
            </div>

            {profile.isBanned && (
              <div className="p-2.5 rounded-lg bg-red-950/50 border border-red-800/60 text-[11px] text-red-200 flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-red-400" />
                <span>Banned accounts cannot withdraw funds.</span>
              </div>
            )}

            <div className="grid grid-cols-3 gap-1.5 text-center">
              <div className="p-2 rounded-lg bg-zinc-900 border border-zinc-800">
                <p className="text-[10px] text-zinc-500">Wallet</p>
                <p className="text-[12px] font-bold text-white tabular-nums">
                  <InrAmount amount={profile.walletBalance} />
                </p>
              </div>
              <div className="p-2 rounded-lg bg-zinc-900 border border-zinc-800">
                <p className="text-[10px] text-zinc-500">Held</p>
                <p className="text-[12px] font-bold text-amber-300 tabular-nums">
                  <InrAmount amount={pendingHeld} />
                </p>
              </div>
              <div className="p-2 rounded-lg bg-zinc-900 border border-emerald-500/30">
                <p className="text-[10px] text-zinc-400">Available</p>
                <p className="text-[12px] font-bold text-emerald-400 tabular-nums">
                  <InrAmount amount={availableToWithdraw} />
                </p>
              </div>
            </div>

            <div className="px-2.5 py-2 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-[10px] text-zinc-500">Saved UPI ID</p>
                <p className="text-[12px] font-semibold text-white truncate">
                  {profile.upiId || 'No UPI ID saved'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('profile')}
                className="h-7 px-2 text-[11px] font-semibold text-amber-400 hover:text-amber-300 shrink-0"
              >
                {profile.upiId ? 'Change' : 'Add'}
              </button>
            </div>

            <div>
              <label className="block text-[10px] font-medium text-zinc-400 mb-1">
                Amount (Min ₹{minWd} · Max ₹{availableToWithdraw})
              </label>
              <input
                type="number"
                required
                min={minWd}
                max={Math.max(minWd, availableToWithdraw)}
                value={withdrawAmount}
                onChange={(e) => setWithdrawAmount(e.target.value)}
                className="w-full h-9 px-2.5 bg-zinc-900 border border-zinc-800 rounded-lg text-[12px] text-white font-mono-num"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || profile.isBanned || !profile.upiId || availableToWithdraw < minWd}
              className="w-full h-9 bg-gradient-to-r from-red-600 to-orange-500 text-white font-semibold text-[12px] rounded-lg disabled:opacity-50"
            >
              {submitting ? 'Submitting...' : 'Request Withdrawal'}
            </button>
          </form>

          <div className="p-3 rounded-[11px] jk-card-surface space-y-2">
            <h2 className="font-display text-[15px] font-bold text-white">Withdrawal Requests</h2>
            {withdrawals.length === 0 ? (
              <p className="text-[11px] text-zinc-500">No withdrawal requests yet.</p>
            ) : (
              <div className="divide-y divide-zinc-800/70">
                {withdrawals.map((w) => (
                  <div key={w.id} className="py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-[12px] font-bold text-white tabular-nums">
                        <InrAmount amount={w.amount} />
                      </p>
                      <p className="text-[10px] text-zinc-400 truncate">{w.upiId}</p>
                      {w.rejectionReason && (
                        <p className="text-[10px] text-red-400 truncate">Reason: {w.rejectionReason}</p>
                      )}
                    </div>
                    <div className="text-right space-y-0.5 shrink-0">
                      <StatusBadge status={w.status} />
                      <p className="text-[9px] text-zinc-500">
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
        <div className="p-3 rounded-[11px] jk-card-surface space-y-2">
          <h2 className="font-display text-[15px] font-bold text-white">Wallet Ledger</h2>
          {loading ? (
            <p className="text-[11px] text-zinc-500">Loading ledger...</p>
          ) : transactions.length === 0 ? (
            <p className="text-[11px] text-zinc-500">No wallet transactions recorded yet.</p>
          ) : (
            <div className="divide-y divide-zinc-800/70">
              {transactions.map((tx) => {
                const isCredit =
                  tx.type === 'deposit' ||
                  tx.type === 'win' ||
                  tx.type === 'refund' ||
                  tx.type === 'referral';
                return (
                  <div key={tx.id} className="py-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <div
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                          isCredit
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : 'bg-zinc-800 text-zinc-300'
                        }`}
                      >
                        {isCredit ? (
                          <ArrowDownLeft className="w-3.5 h-3.5" />
                        ) : (
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-medium text-white truncate">
                          {tx.description}
                        </p>
                        <p className="text-[10px] text-zinc-500 capitalize truncate">
                          {tx.type.replace('_', ' ')} · {tx.status} ·{' '}
                          {tx.createdAt?.toDate ? formatIstDateTime(tx.createdAt.toDate()) : ''}
                        </p>
                      </div>
                    </div>
                    <InrAmount
                      amount={isCredit ? tx.amount : -tx.amount}
                      showSign
                      className={`text-[12px] font-semibold shrink-0 tabular-nums ${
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
        <div className="p-3 rounded-[11px] jk-card-surface space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-[15px] font-bold text-white">Deposit History</h2>
            <span className="text-[10px] text-zinc-400">UPI</span>
          </div>

          {loading ? (
            <p className="text-[11px] text-zinc-500">Loading history...</p>
          ) : deposits.length === 0 ? (
            <p className="text-[11px] text-zinc-500">No deposit records found.</p>
          ) : (
            <div className="divide-y divide-zinc-800/70">
              {deposits.map((d) => (
                <div key={d.id} className="py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                      <InrAmount amount={d.amount} className="text-[13px] font-bold text-white tabular-nums" />
                      {d.utrNumber && (
                        <span className="font-mono-num text-[10px] text-zinc-300 truncate">
                          UTR: {d.utrNumber}
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-zinc-500 truncate">
                      {d.createdAt?.toDate ? formatIstDateTime(d.createdAt.toDate()) : ''} · {d.referenceNote}
                    </p>
                    {d.rejectionReason && (
                      <p className="text-[10px] text-red-400 truncate">Rejected: {d.rejectionReason}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {d.status === 'pending' && (
                      <a
                        href={buildDepositSupportUrl({ orderId: d.orderId, amount: d.amount, utr: d.utrNumber })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-7 px-2 bg-[#075e54] text-white text-[10px] font-semibold rounded-md inline-flex items-center gap-1"
                      >
                        <MessageCircle className="w-3 h-3 shrink-0" />
                        Help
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
