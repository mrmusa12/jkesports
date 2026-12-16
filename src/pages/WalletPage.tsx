import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  QrCode,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  Timer,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  DEPOSIT_AMOUNTS,
  formatIstDateTime,
} from '../lib/constants';
import {
  formatExactDecimalInr,
  inrToPaise,
} from '../lib/razorpayGmailVerifier';
import {
  buildVerifiedUpiIntentFromQrPayload,
  decodeAndAuditQrImage,
  isBlockedLegacyDestinationText,
  isQuarantinedQrId,
  type ParsedQrDestination,
} from '../lib/qrAudit';
import { InrAmount } from '../components/InrAmount';
import { ReferAndEarnCard } from '../components/ReferAndEarnCard';
import {
  getActiveDepositReservation,
  getUserDeposits,
  getUserTransactions,
  getWithdrawalSummary,
  reserveDepositAmount,
  submitDepositRequest,
  submitWithdrawalRequest,
} from '../services/localDatabase';
import type { DepositRequest, WalletTransaction, WithdrawalRequest } from '../types';

interface DepositDraft {
  amount: string;
  referenceNote: string;
  utrDraft: string;
  reservationId?: string;
  payablePaise?: number;
  reservationExpiresAtMs?: number;
  startedAtMs: number;
}

function formatMmSs(targetMs: number, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function StatusBadge({
  status,
  verificationStatus,
}: {
  status: 'pending' | 'approved' | 'rejected';
  verificationStatus?: DepositRequest['verificationStatus'];
}) {
  if (status === 'approved' || verificationStatus === 'success') {
    return (
      <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
        SUCCESS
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
  if (verificationStatus === 'under_review') {
    return (
      <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold bg-rose-500/15 text-rose-300 border border-rose-500/30">
        Under Review
      </span>
    );
  }
  if (verificationStatus === 'matched_monitoring') {
    return (
      <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/30">
        Verified (Monitoring)
      </span>
    );
  }
  if (verificationStatus === 'expired') {
    return (
      <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold bg-zinc-700/40 text-zinc-300 border border-zinc-600/50">
        Expired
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
  const [subTab, setSubTab] = useState<'add' | 'withdraw' | 'refer' | 'deposits' | 'transactions'>('add');

  const [customAmount, setCustomAmount] = useState<string>('100');
  const [utrNumber, setUtrNumber] = useState('');
  const [draftRestored, setDraftRestored] = useState(false);
  const [activeReservation, setActiveReservation] = useState<DepositRequest | null>(null);
  const [reserving, setReserving] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const utrInputRef = useRef<HTMLInputElement | null>(null);

  const [withdrawAmount, setWithdrawAmount] = useState('101');
  const [pendingHeld, setPendingHeld] = useState(0);
  const [availableToWithdraw, setAvailableToWithdraw] = useState(0);
  const [deposits, setDeposits] = useState<DepositRequest[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState('');
  const [decodedQrDestination, setDecodedQrDestination] = useState<ParsedQrDestination | null>(null);
  const [qrDecoding, setQrDecoding] = useState(false);
  const wdIdempotencyRef = useRef<string>('');

  const draftStorageKey = profile ? `jkesports_deposit_draft_${profile.uid}` : '';

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const saveDepositDraft = useCallback(
    (
      amountVal: string,
      utrVal: string,
      refNoteVal: string,
      reservation?: DepositRequest | null
    ) => {
      if (!draftStorageKey || typeof localStorage === 'undefined') return;
      const draft: DepositDraft = {
        amount: amountVal,
        utrDraft: utrVal,
        referenceNote: refNoteVal,
        reservationId: reservation?.id,
        payablePaise: reservation?.payablePaise,
        reservationExpiresAtMs: reservation?.reservationExpiresAtMs,
        startedAtMs: Date.now(),
      };
      localStorage.setItem(draftStorageKey, JSON.stringify(draft));
    },
    [draftStorageKey]
  );

  const restoreDraftIfPresent = useCallback(
    (focusInput = false) => {
      if (!draftStorageKey || typeof localStorage === 'undefined' || !profile) return;
      try {
        const raw = localStorage.getItem(draftStorageKey);
        if (!raw) return;
        const parsed = JSON.parse(raw) as DepositDraft;
        if (parsed && Date.now() - (parsed.startedAtMs || 0) < 24 * 60 * 60 * 1000) {
          if (parsed.amount) setCustomAmount(parsed.amount);
          if (parsed.utrDraft) setUtrNumber(parsed.utrDraft);
          if (
            parsed.reservationId &&
            parsed.payablePaise &&
            parsed.reservationExpiresAtMs &&
            parsed.reservationExpiresAtMs > Date.now()
          ) {
            const parsedAmt = Math.round(Number(parsed.amount)) || Math.floor(parsed.payablePaise / 100);
            setActiveReservation((prev) =>
              prev || {
                id: parsed.reservationId!,
                userId: profile.uid,
                userName: profile.displayName,
                amount: parsedAmt,
                requestedPaise: parsedAmt * 100,
                payablePaise: parsed.payablePaise!,
                payableAmountInr: Math.round(parsed.payablePaise!) / 100,
                paiseOffset: parsed.payablePaise! % 100,
                qrId: settings.razorpayQrId || '',
                utrNumber: parsed.utrDraft || '',
                referenceNote: parsed.referenceNote || '',
                status: 'pending',
                reservationStatus: 'active',
                reservationExpiresAtMs: parsed.reservationExpiresAtMs,
                verificationStatus: 'pending',
                createdAt: new Date(parsed.startedAtMs || Date.now()) as unknown as DepositRequest['createdAt'],
                updatedAt: new Date() as unknown as DepositRequest['updatedAt'],
              }
            );
          }
          setDraftRestored(true);
          if (focusInput) {
            window.setTimeout(() => utrInputRef.current?.focus(), 120);
          }
        }
      } catch {
        // Ignore malformed local draft
      }
    },
    [draftStorageKey, profile, settings.razorpayQrId]
  );

  const clearDepositDraft = useCallback(() => {
    if (draftStorageKey && typeof localStorage !== 'undefined') {
      localStorage.removeItem(draftStorageKey);
    }
    setDraftRestored(false);
    setActiveReservation(null);
  }, [draftStorageKey]);

  const loadWalletData = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    try {
      const [depList, wdSummary, txList, activeRes] = await Promise.all([
        getUserDeposits(profile.uid),
        getWithdrawalSummary(profile.uid),
        getUserTransactions(profile.uid),
        getActiveDepositReservation(),
      ]);
      setDeposits(depList);
      setWithdrawals(wdSummary.withdrawals);
      setPendingHeld(wdSummary.pendingHeld);
      setAvailableToWithdraw(wdSummary.availableToWithdraw);
      setTransactions(txList);
      if (activeRes) {
        setActiveReservation(activeRes);
        setCustomAmount(String(activeRes.amount));
      }
    } finally {
      setLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    void loadWalletData();
  }, [loadWalletData]);

  // Restore deposit draft & active reservation on return from UPI App
  useEffect(() => {
    restoreDraftIfPresent(false);
    const onResume = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        restoreDraftIfPresent(true);
        void loadWalletData();
        void refreshProfile();
      }
    };
    window.addEventListener('visibilitychange', onResume);
    window.addEventListener('focus', onResume);
    return () => {
      window.removeEventListener('visibilitychange', onResume);
      window.removeEventListener('focus', onResume);
    };
  }, [loadWalletData, refreshProfile, restoreDraftIfPresent]);

  // Auto-refresh pending / under-review deposits every 15s so Gmail confirmation updates wallet balance live
  useEffect(() => {
    if (!profile) return;
    const hasPendingDeposit = deposits.some((d) => d.status === 'pending');
    if (!hasPendingDeposit) return;
    const poll = window.setInterval(() => {
      void Promise.all([loadWalletData(), refreshProfile()]);
    }, 15_000);
    return () => window.clearInterval(poll);
  }, [deposits, loadWalletData, profile, refreshProfile]);

  const handleReserveUniqueAmount = useCallback(
    async (requestedAmt: number, forceNew = false) => {
      if (!profile || profile.isBanned) return;
      setFeedback(null);
      setReserving(true);
      try {
        const res = await reserveDepositAmount(profile, requestedAmt, forceNew);
        setActiveReservation(res);
        setCustomAmount(String(res.amount));
        saveDepositDraft(String(res.amount), utrNumber, res.referenceNote, res);
      } catch (err: unknown) {
        setFeedback({
          type: 'err',
          text: err instanceof Error ? err.message : 'Could not reserve unique payable amount.',
        });
      } finally {
        setReserving(false);
      }
    },
    [profile, saveDepositDraft, utrNumber]
  );

  const rawQrImgForDecode = (settings.razorpayQrImageUrl || '').trim();
  const hasVerifiedQrForDecode = Boolean(
    settings.qrDestinationVerified &&
      (settings.razorpayQrId || '').trim() &&
      rawQrImgForDecode &&
      !isQuarantinedQrId((settings.razorpayQrId || '').trim()) &&
      !isBlockedLegacyDestinationText((settings.razorpayQrId || '').trim()) &&
      !isBlockedLegacyDestinationText(rawQrImgForDecode)
  );

  useEffect(() => {
    let cancelled = false;
    if (!hasVerifiedQrForDecode || !rawQrImgForDecode) {
      setDecodedQrDestination(null);
      setQrDecoding(false);
      return;
    }
    setQrDecoding(true);
    void decodeAndAuditQrImage(rawQrImgForDecode).then((audit) => {
      if (cancelled) return;
      setDecodedQrDestination(
        audit.decoded && !audit.error ? audit.destination : null
      );
      setQrDecoding(false);
    });
    return () => {
      cancelled = true;
    };
  }, [hasVerifiedQrForDecode, rawQrImgForDecode]);

  if (!profile) {
    return (
      <div className="py-12 max-w-md mx-auto space-y-5 text-center">
        <div className="w-14 h-14 rounded-2xl bg-amber-500/15 text-amber-400 mx-auto flex items-center justify-center">
          <Wallet className="w-7 h-7" />
        </div>
        <div>
          <h2 className="font-display text-3xl font-bold text-white">Wallet &amp; Add Money</h2>
          <p className="text-sm text-zinc-400 mt-1">
            All balances, deposits, and payouts are in Indian Rupees (₹ INR). Sign in with Google to deposit and manage your wallet.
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

  const minDep = Math.max(1, settings.minDeposit || 50);
  const minWd = settings.minWithdrawal || 101;
  const parsedAmount = Number(customAmount);
  const isAmountValid = Number.isFinite(parsedAmount) && parsedAmount >= minDep;
  const activeAmount = isAmountValid ? Math.round(parsedAmount) : minDep;

  const hasMatchingReservation =
    Boolean(activeReservation) && activeReservation!.amount === activeAmount;
  const reservationExpired = Boolean(
    activeReservation?.reservationExpiresAtMs && activeReservation.reservationExpiresAtMs <= nowMs
  );
  const effectiveReservation =
    hasMatchingReservation && !reservationExpired ? activeReservation : null;

  const payablePaise = effectiveReservation?.payablePaise || 0;
  const payableText = payablePaise > 0 ? formatExactDecimalInr(payablePaise) : '';

  const safeName =
    profile.displayName.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 10) || 'PLAYER';
  const refNote =
    effectiveReservation?.referenceNote ||
    `JKES-${safeName}-${payableText || activeAmount}`;
  const rawQrId = (settings.razorpayQrId || '').trim();
  const rawQrImg = (settings.razorpayQrImageUrl || '').trim();
  const hasVerifiedQr = Boolean(
    settings.qrDestinationVerified &&
      rawQrId &&
      rawQrImg &&
      !isQuarantinedQrId(rawQrId) &&
      !isBlockedLegacyDestinationText(rawQrId) &&
      !isBlockedLegacyDestinationText(rawQrImg)
  );
  const qrIdLabel = hasVerifiedQr ? rawQrId : 'Pending Merchant QR Verification';
  const verifiedUpiIntentUri =
    hasVerifiedQr && effectiveReservation && payableText
      ? buildVerifiedUpiIntentFromQrPayload({
          decodedQr: decodedQrDestination,
          expectedUpiDestination: settings.qrVerifiedUpiDestination,
          fallbackPayeeName: settings.qrVerifiedPayeeName,
          payableAmountInr: payableText,
          depositReference: refNote,
        })
      : null;
  const amountPresets =
    minDep === 1 ? [1, ...DEPOSIT_AMOUNTS] : [...DEPOSIT_AMOUNTS];

  const handleAmountChange = (val: string) => {
    setCustomAmount(val);
    const num = Math.max(minDep, Math.round(Number(val) || minDep));
    saveDepositDraft(val, utrNumber, `JKES-${safeName}-${num}`, effectiveReservation);
  };

  const handleUtrChange = (val: string) => {
    const clean = val.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 30);
    setUtrNumber(clean);
    saveDepositDraft(customAmount, clean, refNote, effectiveReservation);
  };

  const handleCopy = (key: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1800);
  };

  const handleSubmitDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (profile.isBanned) {
      setFeedback({ type: 'err', text: 'Suspended accounts cannot submit deposits.' });
      return;
    }
    if (!isAmountValid) {
      setFeedback({ type: 'err', text: `Minimum deposit is ₹${minDep}.` });
      return;
    }
    if (!effectiveReservation) {
      setFeedback({
        type: 'err',
        text: 'Please generate/lock your unique payable amount (including paise) before submitting your UTR.',
      });
      return;
    }
    const cleanUtr = utrNumber.trim().replace(/\s+/g, '').toUpperCase();
    if (!/^[A-Z0-9]{8,30}$/.test(cleanUtr)) {
      setFeedback({
        type: 'err',
        text: 'Enter a valid UTR / Transaction Reference Number (8–30 letters or digits).',
      });
      return;
    }

    setSubmitting(true);
    try {
      await submitDepositRequest(
        profile,
        activeAmount,
        cleanUtr,
        refNote,
        effectiveReservation.id
      );
      setUtrNumber('');
      clearDepositDraft();
      setFeedback({
        type: 'ok',
        text: `UTR ${cleanUtr} submitted for ₹${activeAmount} (Paid ₹${payableText}, Ref: ${effectiveReservation.id}). Status is Under Review until the Razorpay payment-success email in Gmail matches your transaction reference, amount, and status.`,
      });
      await Promise.all([loadWalletData(), refreshProfile()]);
    } catch (err: unknown) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to submit deposit.',
      });
    } finally {
      setSubmitting(false);
    }
  };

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
            100% Indian Rupees (₹ INR) · Verified Razorpay Merchant QR &amp; Gmail Auto Verification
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

      {/* Sub-Tabs */}
      <div className="flex items-center gap-1 p-1 bg-[#141418] border border-zinc-800 rounded-xl overflow-x-auto">
        {[
          { id: 'add', label: 'Add Funds (QR + UTR)' },
          { id: 'withdraw', label: 'Withdraw' },
          { id: 'refer', label: 'Refer & Earn ₹50' },
          { id: 'deposits', label: `Deposits (${deposits.length})` },
          { id: 'transactions', label: 'Transactions' },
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

      {/* ADD FUNDS FLOW (UNIQUE PAISE RESERVATION + STATIC RAZORPAY QR + UTR) */}
      {subTab === 'add' && (
        <div className="space-y-6">
          {draftRestored && (
            <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-950/50 via-[#141418] to-violet-950/40 border border-amber-500/40 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-bold text-amber-300">
                    Welcome back! Your ₹{activeAmount} deposit session is restored
                    {payableText ? ` (Pay exact ₹${payableText})` : ''}
                  </p>
                  <p className="text-xs text-zinc-300 mt-0.5">
                    Enter your UTR / Transaction Reference Number below and tap Submit.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={clearDepositDraft}
                className="min-h-[38px] px-3 rounded-lg bg-zinc-900 border border-zinc-700 text-[11px] font-semibold text-zinc-300 hover:text-white"
              >
                Clear Draft
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="p-3 rounded-xl bg-[#141418] border border-zinc-800 text-zinc-300">
              <span className="font-bold text-amber-400">Step 1:</span> Enter amount &amp; lock unique paise
            </div>
            <div className="p-3 rounded-xl bg-[#141418] border border-zinc-800 text-zinc-300">
              <span className="font-bold text-amber-400">Step 2:</span> Scan Permanent Razorpay QR &amp; pay EXACT amount
            </div>
            <div className="p-3 rounded-xl bg-[#141418] border border-zinc-800 text-zinc-300">
              <span className="font-bold text-amber-400">Step 3:</span> Submit your UTR / Transaction ID
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Step 1: Amount + Unique Paise Reservation + Razorpay Static QR */}
            <div className="p-5 sm:p-6 rounded-2xl jk-card-surface space-y-5">
              <div>
                <h2 className="font-display text-2xl font-bold text-white">
                  1. Choose Amount &amp; Pay Exact Paise
                </h2>
                <p className="text-xs text-zinc-400 mt-1">
                  Minimum deposit ₹{minDep}. A unique paise amount (e.g. ₹100.11) is reserved to verify your payment automatically.
                </p>
              </div>

              <div className={`grid ${minDep === 1 ? 'grid-cols-3 sm:grid-cols-6' : 'grid-cols-5'} gap-2`}>
                {amountPresets.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    disabled={reserving}
                    onClick={() => {
                      handleAmountChange(String(amt));
                      void handleReserveUniqueAmount(amt, false);
                    }}
                    className={`min-h-[44px] rounded-xl text-xs font-mono-num font-bold border transition-colors ${
                      Number(customAmount) === amt
                        ? 'bg-gradient-to-r from-red-600 to-orange-500 text-white border-transparent'
                        : 'bg-zinc-900 text-zinc-200 border-zinc-800 hover:border-zinc-700'
                    }`}
                  >
                    ₹{amt}
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                  Requested Wallet Deposit Amount (₹ INR)
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-mono-num font-bold text-amber-400 text-sm">
                      ₹
                    </span>
                    <input
                      type="number"
                      min={minDep}
                      max={100000}
                      value={customAmount}
                      onChange={(e) => handleAmountChange(e.target.value)}
                      placeholder={`Enter amount (min ${minDep})`}
                      className={`w-full min-h-[48px] pl-8 pr-14 bg-zinc-900 border rounded-xl text-base text-white font-mono-num focus:outline-none ${
                        !isAmountValid
                          ? 'border-red-500 focus:border-red-500'
                          : 'border-zinc-800 focus:border-amber-500'
                      }`}
                    />
                    <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-zinc-400 font-mono-num">
                      INR
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={!isAmountValid || reserving || profile.isBanned}
                    onClick={() => void handleReserveUniqueAmount(activeAmount, Boolean(effectiveReservation))}
                    className="min-h-[48px] px-4 rounded-xl bg-amber-500 text-zinc-950 font-bold text-xs inline-flex items-center gap-1.5 hover:bg-amber-400 disabled:opacity-50 shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${reserving ? 'animate-spin' : ''}`} />
                    {effectiveReservation ? 'New Paise' : 'Lock Amount'}
                  </button>
                </div>
                {!isAmountValid && (
                  <p className="text-xs text-red-400 mt-1.5">
                    Minimum deposit is ₹{minDep}. Please enter at least {minDep}.
                  </p>
                )}
              </div>

              {/* Dual Amount Comparison Banner */}
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-zinc-900 border border-zinc-800">
                  <p className="text-[11px] text-zinc-400">Requested Wallet Credit</p>
                  <p className="font-mono-num text-xl font-bold text-white mt-0.5">
                    ₹{activeAmount.toLocaleString('en-IN')}
                  </p>
                  <p className="text-[10px] text-emerald-400 mt-0.5">Credited to wallet</p>
                </div>
                <div
                  className={`p-3.5 rounded-xl border ${
                    effectiveReservation
                      ? 'bg-amber-950/35 border-amber-500/60'
                      : 'bg-zinc-900 border-zinc-800'
                  }`}
                >
                  <p className="text-[11px] text-amber-300">Exact Amount To Pay</p>
                  <p className="font-mono-num text-xl font-bold text-amber-400 mt-0.5">
                    {effectiveReservation ? `₹${payableText}` : 'Tap Lock Amount'}
                  </p>
                  <p className="text-[10px] text-zinc-400 mt-0.5">
                    Extra paise is NOT credited
                  </p>
                </div>
              </div>

              {reservationExpired && hasMatchingReservation && (
                <div className="p-3.5 rounded-xl bg-red-950/50 border border-red-700/60 text-xs text-red-200 flex items-center justify-between gap-3">
                  <span>Reservation expired. Generate a fresh unique payable amount before paying.</span>
                  <button
                    type="button"
                    onClick={() => void handleReserveUniqueAmount(activeAmount, true)}
                    className="px-3 py-1.5 rounded-lg bg-red-600 text-white font-semibold shrink-0"
                  >
                    Refresh Amount
                  </button>
                </div>
              )}

              {/* Razorpay Static QR & Exact Payable Amount Beside QR */}
              <div className="p-5 rounded-2xl bg-zinc-900/90 border border-zinc-800 flex flex-col items-center text-center space-y-4">
                {effectiveReservation ? (
                  <>
                    <div className="flex flex-col sm:flex-row items-center gap-4 w-full justify-center">
                      {hasVerifiedQr ? (
                        <div className="bg-white rounded-2xl p-2 shadow-lg border border-zinc-200 shrink-0">
                          <img
                            src={rawQrImg}
                            alt={`Verified Razorpay Merchant QR ${qrIdLabel}`}
                            className="w-[216px] sm:w-[224px] h-auto max-h-[275px] object-contain rounded-xl"
                          />
                        </div>
                      ) : (
                        <div className="w-[224px] min-h-[216px] rounded-2xl bg-[#141418] border border-red-500/40 p-4 flex flex-col items-center justify-center text-center space-y-2.5 shrink-0">
                          <div className="w-12 h-12 rounded-xl bg-red-500/15 text-red-400 flex items-center justify-center">
                            <ShieldAlert className="w-6 h-6" />
                          </div>
                          <div>
                            <p className="text-xs font-bold text-white">
                              QR Verification Required
                            </p>
                            <p className="text-[11px] text-amber-300 font-medium mt-0.5">
                              Deposits Temporarily Paused
                            </p>
                          </div>
                          <p className="text-[11px] text-zinc-400 leading-snug">
                            The previous QR was disabled for security. Admin must upload &amp; verify the new Razorpay Merchant QR before scanning.
                          </p>
                        </div>
                      )}

                      <div className="p-4 rounded-xl bg-[#141418] border border-amber-500/40 text-left space-y-2.5 w-full sm:max-w-[230px]">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-300 uppercase tracking-wider">
                          <QrCode className="w-3.5 h-3.5" />
                          Permanent Razorpay QR
                        </div>
                        <p className="font-mono-num text-xs text-zinc-300">
                          QR ID: <span className="text-white font-bold">{qrIdLabel}</span>
                        </p>
                        {hasVerifiedQr && settings.qrVerifiedPayeeName && (
                          <p className="text-[11px] text-emerald-300">
                            Recipient: <span className="font-semibold text-white">{settings.qrVerifiedPayeeName}</span>
                          </p>
                        )}
                        <div className="pt-1 border-t border-zinc-800">
                          <p className="text-[11px] text-zinc-400">Pay Exact Amount Now</p>
                          <div className="flex items-center justify-between gap-2 mt-0.5">
                            <span className="font-mono-num text-2xl font-extrabold text-amber-400">
                              ₹{payableText}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopy('amt', payableText)}
                              className="px-2.5 py-1.5 rounded-lg bg-zinc-800 text-[11px] font-semibold text-zinc-100 hover:bg-zinc-700"
                            >
                              {copiedKey === 'amt' ? 'Copied' : 'Copy'}
                            </button>
                          </div>
                        </div>
                        {effectiveReservation.reservationExpiresAtMs && (
                          <div className="flex items-center gap-1.5 text-xs font-mono-num text-emerald-300 pt-1">
                            <Timer className="w-3.5 h-3.5 text-emerald-400" />
                            <span>
                              Expires in{' '}
                              {formatMmSs(effectiveReservation.reservationExpiresAtMs, nowMs)}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="w-full space-y-2.5 text-left">
                      <div className="p-3 rounded-xl bg-[#141418] border border-zinc-800 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[11px] text-zinc-500">Deposit Reference &amp; ID</p>
                          <p className="font-mono-num text-xs font-bold text-amber-400 truncate">
                            {refNote} · {effectiveReservation.id}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopy('ref', effectiveReservation.id)}
                          className="min-h-[38px] px-3 rounded-lg bg-zinc-800 text-xs font-semibold text-zinc-100 inline-flex items-center gap-1.5 hover:bg-zinc-700 shrink-0"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          {copiedKey === 'ref' ? 'Copied' : 'Copy'}
                        </button>
                      </div>

                      {hasVerifiedQr ? (
                        <>
                          <div className="p-3 rounded-xl bg-[#141418] border border-zinc-800 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-[11px] text-zinc-500">Verified Razorpay QR ID</p>
                              <p className="font-mono-num text-xs font-bold text-white truncate">
                                {qrIdLabel}
                                {settings.qrVerifiedUpiDestination
                                  ? ` · ${settings.qrVerifiedUpiDestination}`
                                  : ''}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleCopy('qrid', qrIdLabel)}
                              className="min-h-[38px] px-3 rounded-lg bg-zinc-800 text-xs font-semibold text-zinc-100 inline-flex items-center gap-1.5 hover:bg-zinc-700 shrink-0"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              {copiedKey === 'qrid' ? 'Copied' : 'Copy'}
                            </button>
                          </div>

                          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
                            Scan the verified Razorpay Merchant QR ({qrIdLabel}) using GPay, PhonePe, Paytm, or any UPI app, confirm recipient{' '}
                            <strong className="text-white">{settings.qrVerifiedPayeeName || 'Digital Cash Market'}</strong>, and pay exact{' '}
                            <span className="font-mono-num font-bold text-white">₹{payableText}</span>.
                          </div>
                        </>
                      ) : (
                        <div className="p-3 rounded-xl bg-red-950/40 border border-red-700/50 text-xs text-red-200">
                          Do not send money yet. Awaiting Admin upload &amp; verification of the replacement Razorpay Merchant QR code.
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="py-6 space-y-3">
                    <p className="text-xs text-zinc-300 max-w-sm">
                      Tap a preset amount above or click <strong className="text-amber-300">Lock Amount</strong> to reserve your unique payable amount (e.g. ₹{activeAmount}.11) with deposit reference ID and expiry timer.
                    </p>
                    <button
                      type="button"
                      disabled={!isAmountValid || reserving || profile.isBanned}
                      onClick={() => void handleReserveUniqueAmount(activeAmount, false)}
                      className="min-h-[46px] px-6 rounded-xl bg-gradient-to-r from-red-600 to-orange-500 text-white text-xs font-bold disabled:opacity-50"
                    >
                      {reserving
                        ? 'Reserving Unique Amount...'
                        : `Generate Unique Payable Amount for ₹${activeAmount}`}
                    </button>
                  </div>
                )}
              </div>

              {effectiveReservation && hasVerifiedQr && (
                <div className="space-y-2">
                  {verifiedUpiIntentUri ? (
                    <>
                      <a
                        href={verifiedUpiIntentUri}
                        target="_top"
                        rel="noopener noreferrer"
                        onClick={() => {
                          saveDepositDraft(
                            String(activeAmount),
                            utrNumber,
                            refNote,
                            effectiveReservation
                          );
                        }}
                        className="w-full min-h-[50px] px-5 rounded-xl bg-gradient-to-r from-red-600 to-orange-500 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg hover:opacity-95 transition-opacity"
                      >
                        <Smartphone className="w-4 h-4 shrink-0" />
                        <span>Pay Exact ₹{payableText} via UPI App</span>
                        <ExternalLink className="w-4 h-4 shrink-0 opacity-90" />
                      </a>
                      <p className="text-[11px] text-zinc-400 text-center">
                        Opens your Android UPI app chooser (PhonePe, Google Pay, Paytm, BHIM). After paying, return here to submit your UTR.
                      </p>
                    </>
                  ) : !qrDecoding ? (
                    <div className="p-3.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-zinc-300 text-center">
                      Direct UPI App launch unavailable for this QR format — scan the verified QR image above with PhonePe, Google Pay, Paytm, or any UPI app and pay exact{' '}
                      <span className="font-mono-num font-bold text-amber-400">₹{payableText}</span>.
                    </div>
                  ) : null}
                </div>
              )}
            </div>

            {/* Step 2: UTR-Only Payment Confirmation Form */}
            <div className="space-y-5">
              <form
                onSubmit={handleSubmitDeposit}
                className="p-5 sm:p-6 rounded-2xl jk-card-gold space-y-5"
              >
                <div>
                  <h2 className="font-display text-2xl font-bold text-white">
                    2. Enter UTR &amp; Submit
                  </h2>
                  <p className="text-xs text-zinc-400 mt-1">
                    After scanning our verified Razorpay Merchant QR and paying{' '}
                    <span className="font-mono-num text-amber-300 font-semibold">
                      {payableText ? `₹${payableText}` : `the exact unique amount`}
                    </span>
                    , enter your UTR / Transaction Reference Number below.
                  </p>
                </div>

                {effectiveReservation && (
                  <div className="p-3 rounded-xl bg-zinc-900/90 border border-zinc-800 text-xs flex flex-wrap items-center justify-between gap-2">
                    <span className="text-zinc-300">
                      Wallet Credit: <strong className="text-white">₹{activeAmount}</strong> · Pay Exact:{' '}
                      <strong className="font-mono-num text-amber-400">₹{payableText}</strong>
                    </span>
                    <span className="font-mono-num text-[11px] text-emerald-400">
                      Timer:{' '}
                      {effectiveReservation.reservationExpiresAtMs
                        ? formatMmSs(effectiveReservation.reservationExpiresAtMs, nowMs)
                        : 'Active'}
                    </span>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                    UTR / Transaction Reference Number *
                  </label>
                  <input
                    ref={utrInputRef}
                    type="text"
                    required
                    minLength={8}
                    maxLength={30}
                    value={utrNumber}
                    onChange={(e) => handleUtrChange(e.target.value)}
                    placeholder="e.g. 434289105672"
                    className="w-full min-h-[48px] px-3.5 bg-zinc-900 border border-zinc-800 rounded-xl text-base text-white font-mono-num tracking-wider focus:outline-none focus:border-amber-500"
                  />
                  <p className="text-[11px] text-zinc-500 mt-1">
                    8–30 alphanumeric characters or Razorpay pay_... ID ({utrNumber.length} entered) · Duplicate IDs are blocked
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-amber-950/30 border border-amber-800/50 text-xs text-amber-200 flex items-start gap-2.5 leading-relaxed">
                  <Clock className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
                  <span>
                    Submitting your UTR keeps your deposit <strong className="text-white">Under Review</strong>. Wallet credit happens ONLY after the Razorpay success email in Gmail verifies a matching transaction reference, exact paid amount, and payment status (never from UTR or screenshots alone).
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={
                    submitting ||
                    !isAmountValid ||
                    !effectiveReservation ||
                    !hasVerifiedQr ||
                    profile.isBanned
                  }
                  className="w-full min-h-[50px] bg-gradient-to-r from-red-600 to-orange-500 text-white font-semibold text-sm rounded-xl hover:opacity-95 disabled:opacity-50"
                >
                  {submitting
                    ? 'Submitting UTR...'
                    : !hasVerifiedQr
                    ? 'Awaiting Verified Merchant QR'
                    : effectiveReservation
                    ? `Submit UTR for ₹${activeAmount} (Paid ₹${payableText})`
                    : 'Lock Unique Amount First'}
                </button>
              </form>

              <div className="p-5 rounded-2xl jk-card-surface space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-xl font-bold text-white">Recent Deposit Status</h3>
                  <span className="text-xs text-zinc-500">{deposits.length} total</span>
                </div>
                {deposits.length === 0 ? (
                  <p className="text-xs text-zinc-500">No deposits submitted yet.</p>
                ) : (
                  <div className="divide-y divide-zinc-800">
                    {deposits.slice(0, 6).map((d) => {
                      const dPayable =
                        typeof d.payablePaise === 'number'
                          ? formatExactDecimalInr(d.payablePaise)
                          : null;
                      return (
                        <div key={d.id} className="py-3 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <InrAmount amount={d.amount} className="text-sm font-bold text-white" />
                              {dPayable && (
                                <span className="font-mono-num text-[11px] text-amber-400">
                                  Pay: ₹{dPayable}
                                </span>
                              )}
                              {d.utrNumber && (
                                <span className="font-mono-num text-xs text-zinc-400 truncate">
                                  UTR: {d.utrNumber}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-zinc-500 mt-0.5">
                              {d.createdAt?.toDate ? formatIstDateTime(d.createdAt.toDate()) : ''}
                              {d.razorpayPaymentId ? ` · ${d.razorpayPaymentId}` : ''}
                            </p>
                            {d.rejectionReason && (
                              <p className="text-[11px] text-red-400 mt-0.5">
                                Reason: {d.rejectionReason}
                              </p>
                            )}
                          </div>
                          <StatusBadge status={d.status} verificationStatus={d.verificationStatus} />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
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

      {/* DEPOSIT HISTORY TAB */}
      {subTab === 'deposits' && (
        <div className="p-5 rounded-2xl jk-card-surface space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold text-white">Full Deposit History</h2>
            <span className="text-xs text-zinc-400">Razorpay QR + Gmail Verification</span>
          </div>

          {loading ? (
            <p className="text-sm text-zinc-500">Loading deposits...</p>
          ) : deposits.length === 0 ? (
            <p className="text-sm text-zinc-500">No deposits submitted yet.</p>
          ) : (
            <div className="divide-y divide-zinc-800">
              {deposits.map((d) => {
                const payableDisplay =
                  typeof d.payablePaise === 'number'
                    ? formatExactDecimalInr(d.payablePaise)
                    : null;
                return (
                  <div
                    key={d.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <InrAmount amount={d.amount} className="text-base font-bold text-white" />
                        {payableDisplay && (
                          <span className="font-mono-num text-xs text-amber-400">
                            (Payable ₹{payableDisplay})
                          </span>
                        )}
                        {d.utrNumber && (
                          <span className="font-mono-num text-xs text-zinc-300">
                            UTR: {d.utrNumber}
                          </span>
                        )}
                        {d.razorpayPaymentId && (
                          <span className="font-mono-num text-xs text-emerald-400">
                            {d.razorpayPaymentId}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-zinc-500 mt-0.5">
                        {d.createdAt?.toDate ? formatIstDateTime(d.createdAt.toDate()) : ''} · {d.referenceNote}
                      </p>
                      {d.verificationNotes && (
                        <p className="text-xs text-zinc-400 mt-0.5">{d.verificationNotes}</p>
                      )}
                      {d.rejectionReason && (
                        <p className="text-xs text-red-400 mt-1">Rejected: {d.rejectionReason}</p>
                      )}
                    </div>
                    <StatusBadge status={d.status} verificationStatus={d.verificationStatus} />
                  </div>
                );
              })}
            </div>
          )}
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
    </div>
  );
}
