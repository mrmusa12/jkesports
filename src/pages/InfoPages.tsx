import {
  AlertTriangle,
  Bell,
  CheckCheck,
  ExternalLink,
  MessageCircle,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  formatIstDateTime,
  WHATSAPP_SUPPORT_NUMBER,
  WHATSAPP_SUPPORT_URL,
} from '../lib/constants';
import { markNotificationRead } from '../services/localDatabase';

export function RulesPage() {
  const { settings } = useAuth();

  return (
    <div className="space-y-6 pb-8 max-w-3xl">
      <div>
        <h1 className="font-display text-3xl font-bold text-white">Rules &amp; Anti-Cheat</h1>
        <p className="text-sm text-zinc-400 mt-1">
          Mandatory regulations for every JK ESPORTS Bermuda Classic custom room
        </p>
      </div>

      <div className="p-5 rounded-2xl bg-red-950/35 border border-red-800/60 space-y-2">
        <div className="flex items-center gap-2 text-red-400 font-semibold text-sm">
          <AlertTriangle className="w-5 h-5 shrink-0" />
          <span>Strict Account Level &amp; Fair Play Notice</span>
        </div>
        <p className="text-sm text-red-100 leading-relaxed">
          Free Fire level 30+ required. Low-level accounts will be kicked from the room with NO refund. Hacking = permanent ban, no refund.
        </p>
      </div>

      <div className="p-6 rounded-2xl bg-[#141418] border border-zinc-800 space-y-4">
        <h2 className="font-display text-xl font-bold text-white">Tournament Rulebook</h2>
        <div className="text-sm text-zinc-300 leading-relaxed whitespace-pre-line">
          {settings.rulesText}
        </div>
      </div>
    </div>
  );
}

export function SupportPage() {
  const { settings } = useAuth();

  const faqs = [
    {
      q: 'How do wallet balances and prize payouts work?',
      a: 'Add funds (₹50–₹1,999) directly via UPI QR or UPI ID (mir-mohsin@ptyes) and submit your UTR for admin bank verification. Verified match winnings and balances from ₹101 can be withdrawn directly to your saved UPI ID.',
    },
    {
      q: 'When do I get the Custom Room ID and Password?',
      a: 'Room ID & Password unlock automatically in My Matches exactly 15 minutes before match start time (IST) for confirmed joined players only.',
    },
    {
      q: 'Why was my low-level Free Fire account kicked?',
      a: 'All players must have Free Fire account level 30+ (checked manually inside the custom room by admin). Low-level accounts are kicked with no refund.',
    },
    {
      q: 'What is the minimum withdrawal and how is it paid?',
      a: 'Minimum withdrawal is ₹101. Enter your UPI ID in Profile and submit a request; admin pays directly to your UPI ID.',
    },
  ];

  return (
    <div className="space-y-6 pb-8 max-w-3xl">
      <div>
        <h1 className="font-display text-3xl font-bold text-white">Support &amp; Help</h1>
        <p className="text-sm text-zinc-400 mt-1">
          Reach JK ESPORTS room moderators directly for wallet or match assistance
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <a
          href={settings.whatsappUrl || WHATSAPP_SUPPORT_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="p-5 rounded-2xl bg-[#141418] border border-zinc-800 hover:border-emerald-600/60 transition-colors flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center shrink-0">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white">Contact Support (WhatsApp)</p>
              <p className="text-xs text-zinc-400 break-words">
                {WHATSAPP_SUPPORT_NUMBER} · Fast help for app/website issues
              </p>
            </div>
          </div>
          <ExternalLink className="w-4 h-4 text-zinc-500 shrink-0" />
        </a>

        <a
          href={settings.telegramUrl || 'https://t.me/jkesportsindia'}
          target="_blank"
          rel="noopener noreferrer"
          className="p-5 rounded-2xl bg-[#141418] border border-zinc-800 hover:border-sky-600/60 transition-colors flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-sky-500/15 text-sky-400 flex items-center justify-center shrink-0">
              <Send className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white">Telegram Channel</p>
              <p className="text-xs text-zinc-400 break-words">Daily announcements &amp; winners</p>
            </div>
          </div>
          <ExternalLink className="w-4 h-4 text-zinc-500 shrink-0" />
        </a>
      </div>

      <div className="space-y-3">
        <h2 className="font-display text-2xl font-bold text-white">Frequently Asked Questions</h2>
        {faqs.map((item) => (
          <div
            key={item.q}
            className="p-5 rounded-2xl bg-[#141418] border border-zinc-800 space-y-1.5"
          >
            <h3 className="text-sm font-semibold text-white">{item.q}</h3>
            <p className="text-sm text-zinc-400 leading-relaxed">{item.a}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AboutPage() {
  const { settings } = useAuth();
  return (
    <div className="space-y-6 pb-8 max-w-3xl">
      <div>
        <h1 className="font-display text-3xl font-bold text-white">About JK ESPORTS</h1>
        <p className="text-sm text-zinc-400 mt-1">
          Dedicated Free Fire India daily custom tournament arena
        </p>
      </div>

      <div className="p-6 rounded-2xl bg-[#141418] border border-zinc-800 space-y-4 text-sm text-zinc-300 leading-relaxed">
        <div className="flex items-center gap-2.5 text-orange-400 font-semibold">
          <ShieldCheck className="w-5 h-5" />
          <span>Built for Fair Indian Custom Rooms</span>
        </div>
        <p>
          JK ESPORTS runs structured daily Free Fire India custom room tournaments on Bermuda Classic: 2 Solo matches (48 slots), 2 Duo matches (24 teams), and 1 Squad match (12 teams) every day in Indian Standard Time (IST), plus special weekend events.
        </p>
        <p>
          All tournament entry fees, deposits, refunds, and Booyah cash prize payouts operate strictly in Indian Rupees (₹ INR) and are recorded in your transparent wallet ledger.
        </p>
        <p className="text-xs text-zinc-400 pt-2 border-t border-zinc-800">
          {settings.dailyScheduleNote}
        </p>
      </div>
    </div>
  );
}

export function NotificationsDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { notifications, refreshNotifications, isAdmin } = useAuth();

  if (!open) return null;

  const handleRead = async (id: string) => {
    await markNotificationRead(id);
    await refreshNotifications();
  };

  const canEnableBrowserPush =
    typeof window !== 'undefined' &&
    'Notification' in window &&
    Notification.permission === 'default';

  const handleEnableBrowserAlerts = async () => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      await Notification.requestPermission();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm">
      <div className="w-full max-w-md bg-[#141418] border-l border-zinc-800 h-full flex flex-col">
        <div className="p-5 border-b border-zinc-800 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <Bell className="w-5 h-5 text-orange-400" />
              <h2 className="font-display text-2xl font-bold text-white">Notifications</h2>
            </div>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              {isAdmin
                ? 'Admin Feed · Live deposit & withdrawal alerts'
                : 'Real-time alerts · Wallet, rooms, results & announcements'}
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close notifications"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!isAdmin && canEnableBrowserPush && (
          <div className="mx-4 mt-4 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-3">
            <p className="text-xs text-amber-200">
              Enable browser notifications for instant deposit, room &amp; match alerts.
            </p>
            <button
              type="button"
              onClick={() => void handleEnableBrowserAlerts()}
              className="min-h-[40px] px-3.5 rounded-lg bg-amber-500 text-zinc-950 text-xs font-semibold shrink-0"
            >
              Enable
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {notifications.length === 0 ? (
            <p className="text-sm text-zinc-500 text-center py-10">
              {isAdmin ? 'No deposit request notifications yet.' : 'No notifications yet.'}
            </p>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                className={`p-4 rounded-xl border space-y-1.5 ${
                  n.isRead
                    ? 'bg-zinc-900/50 border-zinc-800/70'
                    : 'bg-zinc-900 border-orange-500/40'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold text-white">{n.title}</h3>
                  {!n.isRead && n.userId !== 'ALL' && (
                    <button
                      onClick={() => void handleRead(n.id)}
                      className="text-[11px] text-orange-400 hover:text-orange-300 inline-flex items-center gap-1 shrink-0"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      Read
                    </button>
                  )}
                </div>
                <p className="text-xs text-zinc-300 leading-relaxed">{n.message}</p>
                <p className="text-[11px] text-zinc-500 capitalize">
                  {n.category} ·{' '}
                  {n.createdAt?.toDate ? formatIstDateTime(n.createdAt.toDate()) : ''}
                </p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
