import { useEffect, useState } from 'react';
import { Copy, Gift, Share2, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  REFERRAL_MIN_DEPOSIT,
  REFERRAL_MIN_MATCHES,
  REFERRAL_REWARD_INR,
} from '../lib/constants';

const DISMISS_KEY = 'jkesports_refer_popup_dismissed';

export function ReferPopupModal({
  onOpenWalletRefer,
}: {
  onOpenWalletRefer?: () => void;
}) {
  const { profile, isAdmin, setAuthModalOpen } = useAuth();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (isAdmin) return;
    const dismissed = localStorage.getItem(DISMISS_KEY);
    if (dismissed === '1') return;

    const timer = window.setTimeout(() => {
      setOpen(true);
    }, 1100);
    return () => window.clearTimeout(timer);
  }, [isAdmin]);

  if (!open || isAdmin) return null;

  const dismiss = () => {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(DISMISS_KEY, '1');
    }
    setOpen(false);
  };

  const referralCode = profile?.referralCode || '';
  const shareUrl =
    typeof window !== 'undefined'
      ? referralCode
        ? `${window.location.origin}/?ref=${encodeURIComponent(referralCode)}`
        : window.location.origin
      : '/';

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(
    referralCode
      ? `Join JK ESPORTS for daily Free Fire custom tournaments! Use my Referral Code ${referralCode}: ${shareUrl}`
      : `Join JK ESPORTS for daily Free Fire custom tournaments! ${shareUrl}`
  )}`;

  const handleCopy = () => {
    void navigator.clipboard.writeText(referralCode || shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-jk-in"
      role="dialog"
      aria-modal="true"
      aria-label="Refer and Earn 50 INR"
    >
      <div className="w-full max-w-md rounded-2xl jk-card-gold p-5 sm:p-6 space-y-4 relative shadow-2xl max-h-[92vh] overflow-y-auto">
        <button
          type="button"
          onClick={dismiss}
          aria-label="Close referral popup"
          className="absolute top-3 right-3 min-h-[44px] min-w-[44px] rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-800/80 flex items-center justify-center"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-start gap-3 pr-8">
          <div className="w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-400 flex items-center justify-center shrink-0">
            <Gift className="w-6 h-6" />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-400">
              Player Invite Bonus
            </p>
            <h2 className="font-display text-2xl font-bold text-white leading-tight">
              Refer &amp; Earn ₹{REFERRAL_REWARD_INR}
            </h2>
          </div>
        </div>

        <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
          Invite your squadmates to JK ESPORTS! When a friend signs up with your code, deposits{' '}
          <strong className="text-white">₹{REFERRAL_MIN_DEPOSIT}+</strong>, and joins{' '}
          <strong className="text-white">{REFERRAL_MIN_MATCHES} matches</strong>,{' '}
          <strong className="text-emerald-400">₹{REFERRAL_REWARD_INR}</strong> is credited
          automatically to your wallet.
        </p>

        {profile ? (
          <div className="space-y-3">
            <div className="p-3.5 rounded-xl bg-zinc-900/90 border border-zinc-800 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] text-zinc-400">Your Referral Code</p>
                <p className="font-mono-num text-lg font-extrabold text-amber-400 tracking-wider break-all">
                  {referralCode || 'READY'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopy}
                className="min-h-[44px] px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-white inline-flex items-center gap-1.5 shrink-0"
              >
                <Copy className="w-3.5 h-3.5" />
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={dismiss}
                className="flex-1 min-h-[44px] px-4 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-zinc-950 font-bold text-xs inline-flex items-center justify-center gap-1.5"
              >
                <Share2 className="w-4 h-4" />
                Share on WhatsApp
              </a>
              {onOpenWalletRefer && (
                <button
                  type="button"
                  onClick={() => {
                    dismiss();
                    onOpenWalletRefer();
                  }}
                  className="min-h-[44px] px-4 rounded-xl bg-zinc-900 border border-zinc-700 text-zinc-200 text-xs font-semibold hover:text-white"
                >
                  Track Invites
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => {
                dismiss();
                setAuthModalOpen(true);
              }}
              className="flex-1 min-h-[44px] px-4 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-zinc-950 font-bold text-xs"
            >
              Sign In with Google to Get Code
            </button>
              <button
                type="button"
                onClick={dismiss}
                className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-zinc-900 border border-zinc-700 text-zinc-300 text-xs font-semibold"
              >
                Maybe Later
              </button>
          </div>
        )}
      </div>
    </div>
  );
}
