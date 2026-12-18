import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  createUpiGatewayDepositOrder,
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
  const [activeOrder, setActiveOrder] = useState<{
    deposit: DepositRequest;
    orderId: string;
    checkoutUrl: string;
  } | null>(null);
  const [utrInput, setUtrInput] = useState('');
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [submittingUtr, setSubmittingUtr] = useState(false);
  const [syncingOrderId, setSyncingOrderId] = useState<string | null>(null);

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
  const depIdempotencyRef = useRef<string>('');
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
            All wallet balances, UPI Gateway UPI deposits, match winnings, referral rewards, and payouts are in Indian Rupees (₹ INR). Sign in with Google to manage your wallet.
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

  const minDep = Math.max(30, youpiStatus.minDepositInr || settings.minDeposit || 30);
  const maxDep = youpiStatus.maxDepositInr || 1000;

  const handleCreateYoupiOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (profile.isBanned) {
      setFeedback({ type: 'err', text: 'Suspended accounts cannot deposit.' });
      return;
    }
    if (!youpiStatus.youpiLiveEnabled) {
      setFeedback({
        type: 'err',
        text: 'Live UPI Gateway deposits are currently locked until all security and payment verification tests pass.',
      });
      return;
    }
    const amt = Math.round(Number(depositAmount));
    if (!Number.isFinite(amt) || amt < minDep || amt > maxDep) {
      setFeedback({
        type: 'err',
        text: `Deposit amount must be between ₹${minDep} and ₹${maxDep.toLocaleString('en-IN')} per transaction.`,
      });
      return;
    }
    if (!depIdempotencyRef.current) {
      depIdempotencyRef.current = `yp_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    }
    setCreatingOrder(true);
    try {
      const created = await createUpiGatewayDepositOrder(amt, depIdempotencyRef.current);
      depIdempotencyRef.current = '';
      setActiveOrder(created);
      await loadWalletData();
      setFeedback({
        type: 'ok',
        text: `Payment order ${created.orderId} created for ₹${amt}. Complete payment on checkout — your wallet credits automatically once bank settlement is verified.`,
      });
    } catch (err: unknown) {
      depIdempotencyRef.current = '';
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not initiate UPI Gateway order.',
      });
    } finally {
      setCreatingOrder(false);
    }
  };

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
      const saved = await submitYoupiManualUtr({
        orderId: activeOrder?.orderId,
        amount: activeOrder ? undefined : amt,
        utrNumber: cleanUtr,
        idempotencyKey: utrIdempotencyRef.current,
      });
      utrIdempotencyRef.current = '';
      setUtrInput('');
      setShowDepositSupport(false);
      setSupportDelayStartedAt(Date.now());
      if (activeOrder && activeOrder.orderId === saved.orderId) {
        setActiveOrder({ ...activeOrder, deposit: saved });
      }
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

  const handleSyncOrderStatus = useCallback(async (orderId: string) => {
    setSyncingOrderId(orderId);
    setFeedback(null);
    try {
      const updated = await syncYoupiDepositStatus(orderId);
      await Promise.all([refreshProfile(), loadWalletData()]);
      if (updated) {
        if (updated.status === 'pending') {
          setActiveOrder((prev) =>
            prev?.orderId === orderId
              ? { ...prev, deposit: updated }
              : { deposit: updated, orderId, checkoutUrl: updated.checkoutUrl || '' }
          );
        } else if (activeOrder?.orderId === orderId) {
          setActiveOrder((prev) => (prev ? { ...prev, deposit: updated } : null));
        }
        setFeedback({
          type: updated.status === 'rejected' ? 'err' : 'ok',
          text:
            updated.status === 'approved'
              ? `Deposit ${orderId} verified & ₹${updated.amount} credited to your wallet.`
              : updated.status === 'rejected'
              ? `Deposit ${orderId} was rejected: ${updated.rejectionReason || 'Verification failed'}`
              : `Order ${orderId} status: Pending bank settlement verification (${updated.settlementState || 'NOT_RECONCILED'}).`,
        });
      }
    } finally {
      setSyncingOrderId(null);
    }
  }, [activeOrder?.orderId, loadWalletData, refreshProfile]);

  useEffect(() => {
    if (!profile || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const returnedOrderId = (params.get('orderId') || '').trim();
    if (!returnedOrderId) return;
    window.history.replaceState({}, document.title, window.location.pathname);
    void handleSyncOrderStatus(returnedOrderId);
  }, [profile, handleSyncOrderStatus]);

  // Keep an active hosted checkout synchronized while the player is on the wallet page.
  // This only refreshes server-verified status; it never credits the wallet in the browser.
  useEffect(() => {
    const orderId = activeOrder?.orderId;
    if (!orderId || activeOrder?.deposit.status !== 'pending') return;

    let checking = false;
    const poll = async () => {
      if (checking) return;
      checking = true;
      try {
        const updated = await syncYoupiDepositStatus(orderId);
        if (!updated) return;
        setActiveOrder((current) =>
          current && current.orderId === orderId
            ? { ...current, deposit: updated }
            : current
        );
        if (updated.status === 'approved' || updated.status === 'rejected') {
          await Promise.all([refreshProfile(), loadWalletData()]);
        }
      } catch {
        // A temporary network error leaves the order pending; the next poll retries.
      } finally {
        checking = false;
      }
    };

    const timer = window.setInterval(() => void poll(), 5000);
    void poll();
    return () => window.clearInterval(timer);
  }, [activeOrder?.orderId, activeOrder?.deposit.status, refreshProfile, loadWalletData]);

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
            100% Indian Rupees (₹ INR) · UPI Gateway UPI Deposits, Match Rewards &amp; Withdrawals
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
          All deposits are processed via server-verified UPI Gateway orders with HMAC webhook verification. For manual UPI transfers, deposits remain <strong className="text-white">Pending</strong> until actual bank credit is independently verified.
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

      {/* ADD MONEY (UPI Gateway) TAB */}
      {subTab === 'deposit' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-5 rounded-2xl jk-card-surface space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-bold text-white">Add Money via UPI Gateway</h2>
                <p className="text-xs text-zinc-400 mt-1">
                  Min ₹{minDep} · Max ₹{maxDep.toLocaleString('en-IN')} · Server-verified order &amp; idempotency protection
                </p>
              </div>
              {youpiStatus.youpiLiveEnabled ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shrink-0">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Live Verified
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30 shrink-0">
                  <Lock className="w-3.5 h-3.5" />
                  Verification Locked
                </span>
              )}
            </div>

            {!youpiStatus.youpiLiveEnabled && (
              <div className="p-4 rounded-xl bg-amber-950/30 border border-amber-600/40 space-y-2 text-xs text-amber-200">
                <p className="font-semibold text-amber-300">
                  UPI Gateway checkout is temporarily unavailable
                </p>
                <p className="leading-relaxed text-amber-100/80">
                  Hosted UPI Gateway checkout is locked. You can still use the manual UPI option in the UTR section below; manual deposits remain pending until an admin independently verifies the bank credit.
                </p>
              </div>
            )}

            <form onSubmit={handleCreateYoupiOrder} className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {DEPOSIT_AMOUNTS.filter((p) => p >= minDep && p <= maxDep).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setDepositAmount(String(preset))}
                    className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold border font-mono-num ${
                      Number(depositAmount) === preset
                        ? 'bg-orange-500 text-zinc-950 border-orange-400'
                        : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                    }`}
                  >
                    ₹{preset}
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                  Enter Custom Amount (₹{minDep} – ₹{maxDep.toLocaleString('en-IN')})
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  required
                  min={minDep}
                  max={maxDep}
                  step="1"
                  value={depositAmount}
                  onChange={(e) => setDepositAmount(e.target.value)}
                  placeholder={`₹${minDep} – ₹${maxDep}`}
                  className="w-full min-h-[50px] px-3.5 bg-zinc-900 border border-zinc-800 rounded-xl text-base text-white font-mono-num"
                />
              </div>

              <p className="text-[11px] text-zinc-500">
                After a secure order is created, UPI Gateway opens checkout with the payment QR and UPI app options for that exact amount. Never pay using an unrelated UPI ID or QR.
              </p>

              <button
                type="submit"
                disabled={creatingOrder || profile.isBanned || !youpiStatus.youpiLiveEnabled}
                className="w-full min-h-[48px] bg-gradient-to-r from-red-600 to-orange-500 text-white font-semibold text-sm rounded-xl disabled:opacity-50"
              >
                {creatingOrder ? 'Creating Secure Order...' : 'Continue to UPI Gateway QR Checkout'}
              </button>
            </form>

            {activeOrder && (
              <div className="p-4 rounded-xl bg-zinc-900 border border-emerald-500/35 space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-white">Order {activeOrder.orderId}</span>
                  <StatusBadge status={activeOrder.deposit.status} />
                </div>
                <p className="text-zinc-400">
                  Amount: <strong className="text-white">₹{activeOrder.deposit.amount}</strong> ·{' '}
                  <SettlementBadge state={activeOrder.deposit.settlementState} />
                </p>
                {activeOrder.deposit.rejectionReason && (
                  <p className="text-xs text-amber-300">Pending review: {activeOrder.deposit.rejectionReason}</p>
                )}
                <div className="flex flex-wrap gap-2">
                  {isSafeHttpUrl(activeOrder.checkoutUrl) && (
                    <a
                      href={activeOrder.checkoutUrl}
                      target="_top"
                      rel="noopener noreferrer"
                      data-youpi-pay
                      data-order-id={activeOrder.orderId}
                      data-payment-id={activeOrder.deposit.gatewayPaymentId || ''}
                      data-amount={String(activeOrder.deposit.amount)}
                      data-currency="INR"
                      data-name="JK ESPORTS"
                      data-description="Wallet deposit"
                      data-checkout-url={activeOrder.checkoutUrl}
                      onClick={(e) => {
                        const sdk = (
                          window as unknown as {
                            Youpi?: { pay?: (opts: Record<string, unknown>) => Promise<unknown> };
                            YoupiCheckout?: { pay?: (opts: Record<string, unknown>) => Promise<unknown> };
                          }
                        ).Youpi ||
                          (
                            window as unknown as {
                              YoupiCheckout?: { pay?: (opts: Record<string, unknown>) => Promise<unknown> };
                            }
                          ).YoupiCheckout;
                        if (sdk && typeof sdk.pay === 'function') {
                          e.preventDefault();
                          e.stopPropagation();
                          void sdk
                            .pay({
                              orderId: activeOrder.orderId,
                              paymentId: activeOrder.deposit.gatewayPaymentId || undefined,
                              amount: activeOrder.deposit.amount,
                              currency: 'INR',
                              name: 'JK ESPORTS',
                              description: 'Wallet deposit',
                              checkoutUrl: activeOrder.checkoutUrl,
                              onClose: () => {
                                void handleSyncOrderStatus(activeOrder.orderId);
                              },
                            })
                            .catch(() => {
                              window.location.assign(activeOrder.checkoutUrl);
                            });
                        }
                      }}
                      className="min-h-[40px] px-4 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-xl inline-flex items-center gap-1.5"
                    >
                      Open YouPI Checkout
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  <button
                    type="button"
                    disabled={syncingOrderId === activeOrder.orderId}
                    onClick={() => void handleSyncOrderStatus(activeOrder.orderId)}
                    className="min-h-[40px] px-3.5 bg-zinc-800 border border-zinc-700 text-zinc-200 font-semibold rounded-xl inline-flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    {syncingOrderId === activeOrder.orderId ? 'Checking...' : 'Check Status'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Submit Manual UPI UTR for Independent Bank Verification */}
          <form onSubmit={handleSubmitUtr} className="p-5 rounded-2xl jk-card-surface space-y-5">
            <div>
              <h2 className="font-display text-xl font-bold text-white">Submit Manual UPI UTR Reference</h2>
              <p className="text-xs text-zinc-400 mt-1">
                Pay using the JK ESPORTS UPI ID below, then submit your UTR. Manual UPI deposits work even while UPI Gateway checkout is locked. Deposits stay <strong className="text-zinc-200">Pending</strong> until an admin verifies the bank credit.
              </p>
            </div>

            {youpiStatus.merchantUpiId && (
              <div className="p-4 rounded-xl bg-zinc-900 border border-emerald-500/30 space-y-2 text-xs">
                <p className="font-semibold text-white">Pay directly to JK ESPORTS</p>
                <p className="text-zinc-400">UPI ID: <strong className="text-emerald-300 font-mono">{youpiStatus.merchantUpiId}</strong></p>
                <p className="text-zinc-400">Payee: <strong className="text-white">{youpiStatus.merchantUpiName || 'JK ESPORTS'}</strong></p>
                <p className="text-zinc-500">Enter the same amount in your UPI app. After successful payment, return here and submit the UTR / bank reference number.</p>
                <a
                  href={`upi://pay?pa=${encodeURIComponent(youpiStatus.merchantUpiId)}&pn=${encodeURIComponent(youpiStatus.merchantUpiName || 'JK ESPORTS')}&am=${encodeURIComponent(String(Math.round(Number(depositAmount)) || minDep))}&cu=INR&tn=${encodeURIComponent('JK ESPORTS wallet deposit')}`}
                  className="inline-flex min-h-[40px] items-center justify-center px-4 rounded-lg bg-emerald-600 text-white font-semibold"
                >
                  Pay ₹{Math.round(Number(depositAmount)) || minDep} using UPI app
                </a>
              </div>
            )}

            {activeOrder && (
              <div className="p-3 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-zinc-300 flex items-center justify-between gap-2">
                <span>Linking UTR to Order <strong className="font-mono-num text-white">{activeOrder.orderId}</strong></span>
                <button
                  type="button"
                  onClick={() => setActiveOrder(null)}
                  className="text-orange-400 hover:underline"
                >
                  Clear
                </button>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                UPI UTR / Bank Reference ID (10–32 characters)
              </label>
              <input
                type="text"
                required
                minLength={10}
                maxLength={32}
                value={utrInput}
                onChange={(e) => setUtrInput(e.target.value)}
                placeholder="e.g. 423199887766"
                className="w-full min-h-[46px] px-3.5 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white font-mono-num uppercase"
              />
            </div>

            <div className="p-3 rounded-xl bg-zinc-900/90 border border-zinc-800 flex items-start gap-2.5 text-[11px] text-zinc-400">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                Duplicate UTRs are automatically blocked. Wallets are never credited on UTR submission alone—admin or bank-reconciled webhook confirmation is required.
              </span>
            </div>

            <button
              type="submit"
              disabled={
                submittingUtr ||
                profile.isBanned ||
                false
              }
              className="w-full min-h-[48px] bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-white font-semibold text-sm rounded-xl disabled:opacity-50"
            >
              {submittingUtr ? 'Submitting UTR...' : 'Submit UTR for Bank Verification'}
            </button>
            {showDepositSupport && (
              <a
                href={buildDepositSupportUrl({
                  orderId: activeOrder?.orderId,
                  amount: activeOrder?.deposit.amount ?? (Math.round(Number(depositAmount)) || minDep),
                  utr: deposits.find((item) => item.utrNumber)?.utrNumber || utrInput.trim(),
                })}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[46px] px-4 bg-[#075e54] hover:bg-[#064e46] text-white font-semibold text-sm rounded-xl inline-flex items-center justify-center gap-2"
              >
                <MessageCircle className="w-4 h-4" />
                Payment pending? WhatsApp Support
              </a>
            )}
            {supportDelayStartedAt !== null && !showDepositSupport && (
              <p className="text-center text-[11px] text-zinc-500">
                WhatsApp Support button will appear automatically 1 minute after UTR submission.
              </p>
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
            <span className="text-xs text-zinc-400">UPI Gateway &amp; Manual UPI</span>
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
                          Submitted UTR: {d.utrNumber}
                        </span>
                      )}
                      {d.bankUtrNumber && d.bankUtrNumber !== d.utrNumber && (
                        <span className="font-mono-num text-xs text-amber-300">
                          Bank UTR: {d.bankUtrNumber}
                        </span>
                      )}
                      {typeof d.gatewayAmountInr === 'number' && d.gatewayAmountInr !== d.amount && (
                        <span className="text-xs text-amber-300">
                          Bank-confirmed amount: ₹{d.gatewayAmountInr.toFixed(2)}
                        </span>
                      )}
                      <SettlementBadge state={d.settlementState} />
                    </div>
                    <p className="text-xs text-zinc-500 mt-0.5">
                      {d.createdAt?.toDate ? formatIstDateTime(d.createdAt.toDate()) : ''} · {d.referenceNote}
                    </p>
                    {d.rejectionReason && (
                      <p className={`text-xs mt-1 ${d.status === 'pending' ? 'text-amber-300' : 'text-red-400'}`}>
                        {d.status === 'pending' ? 'Pending review: ' : 'Rejected: '}{d.rejectionReason}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {d.status === 'pending' && d.orderId && d.gatewayPaymentId && (
                      <button
                        type="button"
                        disabled={syncingOrderId === d.orderId}
                        onClick={() => void handleSyncOrderStatus(d.orderId!)}
                        className="min-h-[34px] px-3 bg-zinc-800 border border-zinc-700 text-zinc-200 text-[11px] font-semibold rounded-lg inline-flex items-center gap-1"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Refresh
                      </button>
                    )}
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
