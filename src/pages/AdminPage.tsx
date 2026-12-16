import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Ban,
  BarChart3,
  Bell,
  CalendarClock,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  EyeOff,
  FlaskConical,
  Gamepad2,
  Gift,
  ImagePlus,
  KeyRound,
  Link2,
  Mail,
  Play,
  Plus,
  QrCode,
  Radio,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  Trophy,
  Unlink,
  Upload,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import championshipPhoneImg from '../assets/images/championship_gaming_phone_1797079083168.webp';
import { useAuth } from '../context/AuthContext';
import {
  formatIstDateTime,
  getDefaultModeImage,
  getMatchImage,
  SLOT_DEFAULTS,
} from '../lib/constants';
import {
  calculatePerKillReward,
  formatPrizeBreakdown,
  getBurmundaPreset,
  isBurmundaClassicMatch,
} from '../lib/burmundaConfig';
import {
  DEFAULT_TIMETABLE_SLOTS,
  formatMinutesAsIst12h,
  formatMinutesAsTimeInput,
  parseTimeInputToMinutes,
  validateTimetableSlots,
} from '../lib/timetableConfig';
import {
  getMatchDisplayStatus,
  getMatchRegistrationState,
  getTournamentSequenceOverview,
  isInExtraJoiningWindow,
} from '../lib/sequentialEngine';
import { requestGmailMonitorOAuthToken } from '../lib/gmailOAuth';
import {
  formatExactDecimalInr,
  GMAIL_MONITOR_EMAIL,
  RAZORPAY_STATIC_QR_ID,
  VERIFIED_RAZORPAY_PAYEE_NAME,
  VERIFIED_RAZORPAY_QR_IMAGE_URL,
  VERIFIED_RAZORPAY_UPI_DESTINATION,
} from '../lib/razorpayGmailVerifier';
import { InrAmount } from '../components/InrAmount';
import { LevelBadge } from '../components/LevelBadge';
import {
  adminActionReferral,
  adminAdjustUserBalance,
  adminApproveDeposit,
  adminApproveWithdrawal,
  adminCancelMatchWithRefund,
  adminConnectGmailMonitor,
  adminDeleteMatch,
  adminDisconnectGmailMonitor,
  adminGetAllDeposits,
  adminGetAllReports,
  adminGetAllTransactions,
  adminGetAllUsers,
  adminGetAllWithdrawals,
  adminGetAuditLogs,
  adminGetFraudAlerts,
  adminGetMatchParticipants,
  adminGetPaymentVerificationState,
  adminGetReferrals,
  adminGetUserProfileChanges,
  adminPublishPerKillResults,
  adminPublishRoomCredentials,
  adminPublishTopPrizeResults,
  adminRejectDeposit,
  adminRejectWithdrawal,
  adminResolveFraudAlert,
  adminResolveReport,
  adminResolveUnmatchedPayment,
  adminRunPaymentVerificationTests,
  adminSaveMatch,
  adminSaveTimetable,
  adminSendNotification,
  adminSyncGmailPayments,
  adminToggleBanUser,
  adminTournamentAction,
  adminUpdateChampionshipConfig,
  adminUpdatePaymentVerificationConfig,
  adminVerifyChampionshipWinner,
  adminVerifyPlayerStats,
  getChampionshipData,
  getTimetable,
  saveModeArtwork,
  savePlatformSettings,
  type AdminPaymentVerificationSnapshot,
} from '../services/localDatabase';
import { syncVerifiedDepositCreditToFirestore } from '../services/firestoreService';
import type {
  AuditLogEntry,
  BurmundaEntryFee,
  ChampionshipConfig,
  ChampionshipStandingEntry,
  DepositRequest,
  DepositVerificationStatus,
  MatchParticipant,
  MatchType,
  PaymentVerificationMode,
  PlayerReport,
  ProfileChangeLog,
  RewardType,
  SecurityAlert,
  TimetableSlot,
  TournamentMatch,
  UserProfile,
  VerificationTestScenarioResult,
  WalletTransaction,
  WithdrawalRequest,
} from '../types';

type AdminTab =
  | 'deposits'
  | 'verification'
  | 'dashboard'
  | 'withdrawals'
  | 'matches'
  | 'timetable'
  | 'users'
  | 'referrals'
  | 'championship'
  | 'security'
  | 'notifications'
  | 'reports'
  | 'settings';

function DepositStatusBadge({ status }: { status: 'pending' | 'approved' | 'rejected' }) {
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
    <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold bg-orange-500/15 text-orange-400 border border-orange-500/30">
      Pending
    </span>
  );
}

function DepositVerificationBadge({
  verificationStatus,
  depositStatus,
}: {
  verificationStatus?: DepositVerificationStatus;
  depositStatus: 'pending' | 'approved' | 'rejected';
}) {
  if (verificationStatus === 'success' || (depositStatus === 'approved' && !verificationStatus)) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35">
        <CheckCircle2 className="w-3 h-3" />
        SUCCESS
      </span>
    );
  }
  if (verificationStatus === 'matched_monitoring') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-sky-500/15 text-sky-300 border border-sky-500/35">
        <Activity className="w-3 h-3" />
        Verified (Monitoring)
      </span>
    );
  }
  if (verificationStatus === 'under_review') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/35">
        <AlertTriangle className="w-3 h-3" />
        Under Review
      </span>
    );
  }
  if (verificationStatus === 'rejected' || verificationStatus === 'failed') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-red-500/15 text-red-300 border border-red-500/35">
        <XCircle className="w-3 h-3" />
        Rejected / Failed
      </span>
    );
  }
  if (verificationStatus === 'expired') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-zinc-800 text-zinc-400 border border-zinc-700">
        <Clock className="w-3 h-3" />
        Expired
      </span>
    );
  }
  if (depositStatus === 'rejected') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-red-500/15 text-red-300 border border-red-500/30">
        Rejected
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-orange-500/15 text-orange-300 border border-orange-500/30">
      <Clock className="w-3 h-3" />
      Pending Match
    </span>
  );
}

async function compressArtworkFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const src = String(reader.result || '');
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported image format.'));
      img.onload = () => {
        const maxW = 960;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(src);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.84));
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

export function AdminPage({
  matches,
  onReloadMatches,
  onExitAdmin,
}: {
  matches: TournamentMatch[];
  onReloadMatches: () => Promise<void>;
  onExitAdmin: () => void;
}) {
  const {
    profile,
    isAdmin,
    adminPasswordConfigured,
    adminFixedEmail,
    settings,
    refreshSettings,
    refreshProfile,
    loginAsAdmin,
    claimAdmin,
  } = useAuth();

  // Separate Admin Login State (Fixed Admin Email)
  const [adminLoginPw, setAdminLoginPw] = useState('');
  const [showAdminPw, setShowAdminPw] = useState(false);
  const [adminLoginErr, setAdminLoginErr] = useState('');
  const [adminAuthLoading, setAdminAuthLoading] = useState(false);

  const [tab, setTab] = useState<AdminTab>('deposits');
  const [deposits, setDeposits] = useState<DepositRequest[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [reports, setReports] = useState<PlayerReport[]>([]);
  const [referralsList, setReferralsList] = useState<
    Array<{
      id: string;
      referrerUid: string;
      referredUid: string;
      referredName: string;
      status: 'pending' | 'credited' | 'flagged' | 'revoked';
      rewardAmount: number;
      matchesJoined: number;
      depositedAmount: number;
      flagReason?: string;
      createdAtMs: number;
      creditedAtMs?: number;
    }>
  >([]);
  const [fraudAlerts, setFraudAlerts] = useState<SecurityAlert[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [champState, setChampState] = useState<{
    config: ChampionshipConfig;
    daysRemaining: number;
    standings: ChampionshipStandingEntry[];
  } | null>(null);
  const [champTitle, setChampTitle] = useState('');
  const [champPrizeName, setChampPrizeName] = useState('');
  const [champPrizeSpecs, setChampPrizeSpecs] = useState('');
  const [champPrizeVal, setChampPrizeVal] = useState('45000');
  const [champStartDate, setChampStartDate] = useState('');
  const [champEndDate, setChampEndDate] = useState('');
  const [champFrozen, setChampFrozen] = useState(false);
  const [champWinnerUid, setChampWinnerUid] = useState('');

  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState('');
  const [errorToast, setErrorToast] = useState('');

  // Deposits Manager filter & modals
  const [depFilter, setDepFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [depDateFilter, setDepDateFilter] = useState('');
  const [depUtrSearch, setDepUtrSearch] = useState('');
  const [rejectTarget, setRejectTarget] = useState<{
    kind: 'deposit' | 'withdrawal';
    item: DepositRequest | WithdrawalRequest;
  } | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Payment Verification (Gmail Razorpay Auto-Deposit) State
  const [pvState, setPvState] = useState<AdminPaymentVerificationSnapshot | null>(null);
  const [pvFilter, setPvFilter] = useState<
    | 'all'
    | 'pending'
    | 'success'
    | 'auto_credited'
    | 'monitoring'
    | 'under_review'
    | 'unmatched'
    | 'duplicates'
    | 'failed'
    | 'tests'
  >('all');
  const [pvBusy, setPvBusy] = useState(false);
  const [pvMinDepInput, setPvMinDepInput] = useState(String(settings.minDeposit || 50));
  const [pvPaiseMinInput, setPvPaiseMinInput] = useState('1');
  const [pvPaiseMaxInput, setPvPaiseMaxInput] = useState('99');
  const [pvExpiryMinInput, setPvExpiryMinInput] = useState('15');
  const [pvResolveDepositChoice, setPvResolveDepositChoice] = useState<Record<string, string>>({});
  const [pvTestResults, setPvTestResults] = useState<{
    total: number;
    passedCount: number;
    allPassed: boolean;
    scenarios: VerificationTestScenarioResult[];
  } | null>(null);

  // Match Create / Edit / Room / Participants / Results
  const [matchFormOpen, setMatchFormOpen] = useState(false);
  const [editingMatchId, setEditingMatchId] = useState<string | undefined>(undefined);
  const [mGroup, setMGroup] = useState<'burmunda_classic' | 'other'>('burmunda_classic');
  const [mTitle, setMTitle] = useState('');
  const [mType, setMType] = useState<MatchType>('Solo');
  const [mRewardType, setMRewardType] = useState<RewardType>('per_kill');
  const [mMap, setMMap] = useState('Burmunda Classic');
  const [mDateTime, setMDateTime] = useState('');
  const [mEntryFee, setMEntryFee] = useState('30');
  const [mPerKillReward, setMPerKillReward] = useState('20');
  const [mTop1Prize, setMTop1Prize] = useState('700');
  const [mTop2Prize, setMTop2Prize] = useState('200');
  const [mTop3Prize, setMTop3Prize] = useState('100');
  const [mMaxSlots, setMMaxSlots] = useState('48');
  const [mCustomImageUrl, setMCustomImageUrl] = useState('');
  const [mSpecial, setMSpecial] = useState(false);

  // Mode Artwork Overrides (Solo, Duo, Squad)
  const [artworkUrlDrafts, setArtworkUrlDrafts] = useState<Record<MatchType, string>>({
    Solo: settings.modeArtwork?.Solo || '',
    Duo: settings.modeArtwork?.Duo || '',
    Squad: settings.modeArtwork?.Squad || '',
  });

  const [activeMatchPanel, setActiveMatchPanel] = useState<{
    mode: 'players' | 'room' | 'results';
    match: TournamentMatch;
  } | null>(null);
  const [matchParticipants, setMatchParticipants] = useState<MatchParticipant[]>([]);
  const [roomIdInput, setRoomIdInput] = useState('');
  const [roomPassInput, setRoomPassInput] = useState('');
  const [killInputs, setKillInputs] = useState<Record<string, number>>({});
  const [winnerRows, setWinnerRows] = useState<
    Array<{ uid: string; displayName: string; position: number; prizeAmount: number }>
  >([]);
  const [resultsError, setResultsError] = useState('');
  const [capacityDrafts, setCapacityDrafts] = useState<Record<string, string>>({});
  const [seqBusyId, setSeqBusyId] = useState<string | null>(null);

  // Users Manager
  const [userSearch, setUserSearch] = useState('');
  const [selectedUser, setSelectedUser] = useState<UserProfile | null>(null);
  const [profileChanges, setProfileChanges] = useState<ProfileChangeLog[]>([]);
  const [adjustDelta, setAdjustDelta] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [banReasonInput, setBanReasonInput] = useState('');
  const [statsMode, setStatsMode] = useState<'add' | 'set'>('add');
  const [statsMatches, setStatsMatches] = useState('1');
  const [statsKills, setStatsKills] = useState('0');

  // Notifications Sender
  const [notifTarget, setNotifTarget] = useState('ALL');
  const [notifTitle, setNotifTitle] = useState('');
  const [notifMessage, setNotifMessage] = useState('');
  const [notifCategory, setNotifCategory] = useState<'match' | 'wallet' | 'room' | 'system'>('match');

  // Full Settings Editor
  const [sMinDep, setSMinDep] = useState(String(settings.minDeposit));
  const [sMinWd, setSMinWd] = useState(String(settings.minWithdrawal));
  const [sSchedule, setSSchedule] = useState(settings.dailyScheduleNote || '');
  const [sTemplates, setSTemplates] = useState(settings.prizeTemplates || '');
  const [sHeroNotice, setSHeroNotice] = useState(settings.heroNotice || '');
  const [sRules, setSRules] = useState(settings.rulesText);
  const [sWhatsapp, setSWhatsapp] = useState(settings.whatsappUrl || '');
  const [sTelegram, setSTelegram] = useState(settings.telegramUrl || '');

  // 12-Match IST Timetable Editor
  const [timetableDraft, setTimetableDraft] = useState<TimetableSlot[]>([]);

  const notifyToast = (msg: string) => {
    setErrorToast('');
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const notifyError = (err: unknown, fallback = 'Action failed.') => {
    setToast('');
    setErrorToast(err instanceof Error ? err.message : fallback);
    setTimeout(() => setErrorToast(''), 4500);
  };

  const loadAdminData = async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const [dep, wd, usr, txs, reps, tt, refs, alerts, logs, champ, pv] = await Promise.all([
        adminGetAllDeposits(),
        adminGetAllWithdrawals(),
        adminGetAllUsers(),
        adminGetAllTransactions(),
        adminGetAllReports(),
        getTimetable(),
        adminGetReferrals().catch(() => []),
        adminGetFraudAlerts().catch(() => []),
        adminGetAuditLogs().catch(() => []),
        getChampionshipData().catch(() => null),
        adminGetPaymentVerificationState().catch(() => null),
      ]);
      setDeposits(dep);
      setWithdrawals(wd);
      setUsers(usr);
      setTransactions(txs);
      setReports(reps);
      setTimetableDraft(tt);
      setReferralsList(refs);
      setFraudAlerts(alerts);
      setAuditLogs(logs);
      if (pv) {
        setPvState(pv);
        setPvMinDepInput(String(pv.minDepositInr || 50));
        setPvPaiseMinInput(String(pv.gmailConfig.paiseMinOffset ?? 1));
        setPvPaiseMaxInput(String(pv.gmailConfig.paiseMaxOffset ?? 99));
        setPvExpiryMinInput(String(pv.gmailConfig.reservationExpiryMinutes ?? 15));
      }
      if (champ) {
        setChampState({
          config: champ.config,
          daysRemaining: champ.daysRemaining,
          standings: champ.standings,
        });
        setChampTitle(champ.config.title);
        setChampPrizeName(champ.config.prizeName);
        setChampPrizeSpecs(champ.config.prizeSpecs);
        setChampPrizeVal(String(champ.config.prizeValueInr));
        setChampStartDate(new Date(champ.config.startAtMs).toISOString().slice(0, 10));
        setChampEndDate(new Date(champ.config.endAtMs).toISOString().slice(0, 10));
        setChampFrozen(Boolean(champ.config.isFrozen));
        setChampWinnerUid(champ.config.winnerUid || champ.standings[0]?.uid || '');
      }
    } catch (err) {
      notifyError(err, 'Failed to sync admin records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAdminData();
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin || (tab !== 'users' && tab !== 'verification')) return;
    void loadAdminData();
    const onFocus = () => {
      void loadAdminData();
    };
    window.addEventListener('focus', onFocus);
    const interval = window.setInterval(() => {
      void loadAdminData();
    }, 15000);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.clearInterval(interval);
    };
  }, [isAdmin, tab]);

  useEffect(() => {
    setSMinDep(String(settings.minDeposit));
    setSMinWd(String(settings.minWithdrawal));
    setSSchedule(settings.dailyScheduleNote || '');
    setSTemplates(settings.prizeTemplates || '');
    setSHeroNotice(settings.heroNotice || '');
    setSRules(settings.rulesText);
    setSWhatsapp(settings.whatsappUrl || '');
    setSTelegram(settings.telegramUrl || '');
    setArtworkUrlDrafts({
      Solo: settings.modeArtwork?.Solo || '',
      Duo: settings.modeArtwork?.Duo || '',
      Squad: settings.modeArtwork?.Squad || '',
    });
  }, [settings]);

  // Separate Admin Login Screen (Fixed Email, Hidden Route Only)
  if (!profile || !isAdmin) {
    const handleAdminSignIn = async (e: React.FormEvent) => {
      e.preventDefault();
      setAdminLoginErr('');
      setAdminAuthLoading(true);
      try {
        if (!adminPasswordConfigured) {
          await claimAdmin(adminFixedEmail, adminLoginPw);
        } else {
          await loginAsAdmin(adminFixedEmail, adminLoginPw);
        }
        setAdminLoginPw('');
      } catch (err: unknown) {
        setAdminLoginErr(err instanceof Error ? err.message : 'Invalid admin credentials.');
      } finally {
        setAdminAuthLoading(false);
      }
    };

    return (
      <div className="py-10 max-w-md mx-auto space-y-5">
        <button
          onClick={onExitAdmin}
          className="min-h-[40px] px-3 bg-[#141418] border border-zinc-800 rounded-xl text-xs font-semibold text-zinc-300 inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Arena
        </button>

        <div className="p-6 rounded-2xl bg-[#141418] border border-zinc-800 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-orange-500/15 text-orange-400 flex items-center justify-center">
              <Shield className="w-6 h-6" />
            </div>
            <div>
              <h1 className="font-display text-2xl font-bold text-white">
                {adminPasswordConfigured ? 'Admin Panel Login' : 'Activate Admin Password'}
              </h1>
              <p className="text-xs text-zinc-400">
                {adminPasswordConfigured
                  ? 'Authorized administrator access only'
                  : 'Enter your admin password once to secure this console'}
              </p>
            </div>
          </div>

          {adminLoginErr && (
            <div className="p-3 rounded-xl bg-red-950/50 border border-red-800/60 text-xs text-red-200">
              {adminLoginErr}
            </div>
          )}

          <form onSubmit={handleAdminSignIn} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                Authorized Admin Email (Fixed)
              </label>
              <input
                type="email"
                readOnly
                value={adminFixedEmail}
                className="w-full min-h-[44px] px-3.5 bg-zinc-900/70 border border-zinc-800 rounded-xl text-sm text-zinc-300 font-mono-num cursor-not-allowed"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                {adminPasswordConfigured ? 'Password' : 'Enter Admin Password (min 8 chars)'}
              </label>
              <div className="relative">
                <input
                  type={showAdminPw ? 'text' : 'password'}
                  required
                  minLength={adminPasswordConfigured ? 1 : 8}
                  value={adminLoginPw}
                  onChange={(e) => setAdminLoginPw(e.target.value)}
                  placeholder="Enter password"
                  autoComplete="current-password"
                  className="w-full min-h-[44px] pl-3.5 pr-11 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white"
                />
                <button
                  type="button"
                  onClick={() => setShowAdminPw((prev) => !prev)}
                  aria-label={showAdminPw ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-white"
                >
                  {showAdminPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <button
              type="submit"
              disabled={adminAuthLoading}
              className="w-full min-h-[46px] bg-gradient-to-r from-red-600 to-orange-500 text-white font-semibold text-sm rounded-xl disabled:opacity-60"
            >
              {adminAuthLoading
                ? 'Verifying...'
                : adminPasswordConfigured
                ? 'Sign In to Admin Panel'
                : 'Save Password & Enter Admin Panel'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const pendingDeposits = deposits.filter((d) => d.status === 'pending');
  const pendingWithdrawals = withdrawals.filter((w) => w.status === 'pending');
  const totalWalletCirculation = users.reduce((acc, u) => acc + (u.walletBalance || 0), 0);

  const handleApproveDep = async (d: DepositRequest) => {
    try {
      await adminApproveDeposit(d, profile.uid);
      await syncVerifiedDepositCreditToFirestore({
        ...d,
        status: 'approved',
        reviewedBy: profile.email || profile.uid,
      });
      await Promise.all([loadAdminData(), refreshProfile()]);
      notifyToast(`Approved ₹${d.amount} deposit for ${d.userName}. Wallet credited.`);
    } catch (err) {
      notifyError(err, 'Failed to approve deposit.');
    }
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    try {
      if (rejectTarget.kind === 'deposit') {
        await adminRejectDeposit(rejectTarget.item as DepositRequest, rejectReason, profile.uid);
        notifyToast('Deposit rejected and user notified.');
      } else {
        await adminRejectWithdrawal(
          rejectTarget.item as WithdrawalRequest,
          rejectReason,
          profile.uid
        );
        notifyToast('Withdrawal rejected and user notified.');
      }
      setRejectTarget(null);
      setRejectReason('');
      await loadAdminData();
    } catch (err) {
      notifyError(err, 'Failed to reject request.');
    }
  };

  const handleApproveWd = async (w: WithdrawalRequest) => {
    try {
      await adminApproveWithdrawal(w, profile.uid);
      await Promise.all([loadAdminData(), refreshProfile()]);
      notifyToast(`Approved & paid ₹${w.amount} to ${w.upiId}`);
    } catch (err) {
      notifyError(err, 'Failed to approve withdrawal.');
    }
  };

  const applyBurmundaPresetToForm = (
    mode: MatchType,
    rewardType: RewardType,
    fee: BurmundaEntryFee,
    preserveTitle = false
  ) => {
    const preset = getBurmundaPreset(mode, rewardType, fee);
    if (!preserveTitle) {
      setMTitle(preset.title);
    }
    setMMap('Burmunda Classic');
    setMEntryFee(String(preset.entryFee));
    setMPerKillReward(String(preset.perKillReward || (fee === 60 ? 40 : 20)));
    setMTop1Prize(String(preset.fixedPrizes[1] ?? 0));
    setMTop2Prize(String(preset.fixedPrizes[2] ?? 0));
    setMTop3Prize(String(preset.fixedPrizes[3] ?? 0));
    setMMaxSlots(String(preset.maxSlots));
  };

  const openCreateMatch = () => {
    setEditingMatchId(undefined);
    setMGroup('burmunda_classic');
    setMType('Solo');
    setMRewardType('per_kill');
    applyBurmundaPresetToForm('Solo', 'per_kill', 30);
    const twoHoursLater = new Date(Date.now() + 2 * 3600 * 1000);
    const pad = (n: number) => String(n).padStart(2, '0');
    setMDateTime(
      `${twoHoursLater.getFullYear()}-${pad(twoHoursLater.getMonth() + 1)}-${pad(
        twoHoursLater.getDate()
      )}T${pad(twoHoursLater.getHours())}:${pad(twoHoursLater.getMinutes())}`
    );
    setMCustomImageUrl('');
    setMSpecial(false);
    setMatchFormOpen(true);
  };

  const openEditMatch = (m: TournamentMatch) => {
    setEditingMatchId(m.id);
    const isBc = isBurmundaClassicMatch(m.mapName, m.tournamentGroup);
    setMGroup(isBc ? 'burmunda_classic' : 'other');
    setMTitle(m.title);
    setMType(m.matchType);
    setMRewardType(m.rewardType || 'top_prize');
    setMMap(m.mapName);
    const d = m.scheduledAt.toDate();
    const pad = (n: number) => String(n).padStart(2, '0');
    setMDateTime(
      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(
        d.getMinutes()
      )}`
    );
    setMEntryFee(String(m.entryFee));
    setMPerKillReward(String(m.perKillReward || (m.entryFee === 60 ? 40 : 20)));
    setMTop1Prize(String(m.fixedPrizes?.[1] ?? (m.prizePool > 0 ? m.prizePool : 700)));
    setMTop2Prize(String(m.fixedPrizes?.[2] ?? 0));
    setMTop3Prize(String(m.fixedPrizes?.[3] ?? 0));
    setMMaxSlots(String(m.maxSlots));
    setMCustomImageUrl(m.customImageUrl || '');
    setMSpecial(m.isSpecialEvent);
    setMatchFormOpen(true);
  };

  const handleSaveMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    const feeVal = Math.max(0, Math.round(Number(mEntryFee) || 0));
    const perKillVal = Math.max(1, Math.round(Number(mPerKillReward) || 20));
    const t1 = Math.max(0, Math.round(Number(mTop1Prize) || 0));
    const t2 = Math.max(0, Math.round(Number(mTop2Prize) || 0));
    const t3 = Math.max(0, Math.round(Number(mTop3Prize) || 0));
    const fixedPrizes: Record<number, number> = {};
    if (t1 > 0) fixedPrizes[1] = t1;
    if (t2 > 0) fixedPrizes[2] = t2;
    if (t3 > 0) fixedPrizes[3] = t3;
    const topPool = t1 + t2 + t3;

    await adminSaveMatch({
      id: editingMatchId,
      title: mTitle,
      tournamentGroup: mGroup,
      matchType: mType,
      rewardType: mRewardType,
      mapName: mMap.trim() || (mGroup === 'burmunda_classic' ? 'Burmunda Classic' : 'Bermuda'),
      scheduledDate: new Date(mDateTime),
      entryFee: feeVal,
      perKillReward: mRewardType === 'per_kill' ? perKillVal : 0,
      fixedPrizes: mRewardType === 'top_prize' ? fixedPrizes : {},
      prizePool: mRewardType === 'top_prize' ? topPool : 0,
      prizeBreakdown: formatPrizeBreakdown(mRewardType, perKillVal, fixedPrizes),
      maxSlots: Number(mMaxSlots),
      isSpecialEvent: mSpecial,
      customImageUrl: mCustomImageUrl.trim() || undefined,
    });
    setMatchFormOpen(false);
    await onReloadMatches();
    notifyToast(editingMatchId ? 'Match updated.' : 'New match created.');
  };

  const openMatchSubpanel = async (mode: 'players' | 'room' | 'results', m: TournamentMatch) => {
    setActiveMatchPanel({ mode, match: m });
    setResultsError('');
    const parts = await adminGetMatchParticipants(m.id);
    setMatchParticipants(parts);
    if (mode === 'results') {
      if (m.rewardType === 'per_kill') {
        const initKills: Record<string, number> = {};
        parts.forEach((p) => {
          initKills[p.uid] = p.confirmedKills || 0;
        });
        setKillInputs(initKills);
      } else {
        const fixedRanks = m.fixedPrizes
          ? Object.keys(m.fixedPrizes)
              .map(Number)
              .sort((a, b) => a - b)
          : [1, 2, 3];
        setWinnerRows(
          fixedRanks.map((rank) => ({
            uid: '',
            displayName: '',
            position: rank,
            prizeAmount: m.fixedPrizes?.[rank] ?? 0,
          }))
        );
      }
    }
  };

  const handlePublishRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMatchPanel) return;
    await adminPublishRoomCredentials(activeMatchPanel.match, roomIdInput, roomPassInput);
    setRoomIdInput('');
    setRoomPassInput('');
    setActiveMatchPanel(null);
    await onReloadMatches();
    notifyToast('Room ID & Password published.');
  };

  const handlePublishResults = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMatchPanel) return;
    setResultsError('');
    try {
      const m = activeMatchPanel.match;
      if (m.rewardType === 'per_kill') {
        const entries = matchParticipants
          .filter((p) => p.paymentStatus === 'paid')
          .map((p) => ({
            uid: p.uid,
            confirmedKills: Math.max(0, Math.floor(killInputs[p.uid] || 0)),
          }));
        const totalPaid = await adminPublishPerKillResults(m.id, entries, profile.uid);
        setActiveMatchPanel(null);
        await Promise.all([onReloadMatches(), loadAdminData()]);
        notifyToast(`Per-Kill rewards credited: ₹${totalPaid} total.`);
      } else {
        const valid = winnerRows.filter((w) => w.uid && w.position > 0);
        if (valid.length === 0) {
          setResultsError('Select at least one winning player/team.');
          return;
        }
        const totalPaid = await adminPublishTopPrizeResults(
          m.id,
          valid.map((w) => ({
            uid: w.uid,
            position: w.position,
            customPrizeAmount: w.prizeAmount,
          })),
          profile.uid
        );
        setActiveMatchPanel(null);
        await Promise.all([onReloadMatches(), loadAdminData()]);
        notifyToast(`Top Prize rankings published & ₹${totalPaid} credited.`);
      }
    } catch (err: unknown) {
      setResultsError(err instanceof Error ? err.message : 'Failed to process rewards.');
    }
  };

  const handleCancelMatch = async (m: TournamentMatch) => {
    const refundedCount = await adminCancelMatchWithRefund(m);
    await Promise.all([onReloadMatches(), loadAdminData()]);
    notifyToast(`Cancelled ${m.title}. Auto-refunded ${refundedCount} player(s).`);
  };

  const handleSeqControl = async (
    matchId: string,
    action:
      | 'open_registration'
      | 'pause_registration'
      | 'close_registration'
      | 'start_match'
      | 'mark_full'
      | 'mark_completed'
      | 'unlock_next'
      | 'set_capacity'
      | 'recover_unlock_next'
      | 'recover_recreate_slot',
    payload?: { maxSlots?: number },
    successLabel?: string
  ) => {
    setSeqBusyId(matchId);
    try {
      await adminTournamentAction(matchId, action, payload);
      await onReloadMatches();
      notifyToast(successLabel || 'Tournament registration state updated.');
    } catch (err) {
      notifyError(err, 'Failed to update tournament registration state.');
    } finally {
      setSeqBusyId(null);
    }
  };

  const openUserDetail = async (u: UserProfile) => {
    setSelectedUser(u);
    const changes = await adminGetUserProfileChanges(u.uid);
    setProfileChanges(changes);
  };

  const handleAdjustWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    const delta = Number(adjustDelta);
    if (!Number.isFinite(delta) || delta === 0 || !adjustReason.trim()) return;
    await adminAdjustUserBalance(selectedUser, delta, adjustReason);
    setAdjustDelta('');
    setAdjustReason('');
    await loadAdminData();
    const updated = (await adminGetAllUsers()).find((x) => x.uid === selectedUser.uid) || null;
    setSelectedUser(updated);
    notifyToast('User wallet adjusted.');
  };

  const handleBanToggle = async (u: UserProfile, ban: boolean) => {
    await adminToggleBanUser(u, ban, banReasonInput);
    setBanReasonInput('');
    await loadAdminData();
    const updated = (await adminGetAllUsers()).find((x) => x.uid === u.uid) || null;
    setSelectedUser(updated);
    notifyToast(ban ? `Banned ${u.displayName}` : `Unbanned ${u.displayName}`);
  };

  const handleVerifyUserStats = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    try {
      const matchesVal = Math.max(0, Math.floor(Number(statsMatches) || 0));
      const killsVal = Math.max(0, Math.floor(Number(statsKills) || 0));
      const updatedUser = await adminVerifyPlayerStats(selectedUser.uid, {
        mode: statsMode,
        matches: matchesVal,
        kills: killsVal,
      });
      await loadAdminData();
      setSelectedUser(updatedUser);
      notifyToast(
        `Updated verified stats for ${updatedUser.displayName} (${updatedUser.playerLevel} Rank).`
      );
    } catch (err) {
      notifyError(err, 'Could not verify player stats.');
    }
  };

  const handleSaveChampionship = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const startMs = champStartDate ? new Date(`${champStartDate}T00:00:00+05:30`).getTime() : undefined;
      const endMs = champEndDate ? new Date(`${champEndDate}T23:59:59+05:30`).getTime() : undefined;
      await adminUpdateChampionshipConfig({
        title: champTitle.trim(),
        prizeName: champPrizeName.trim(),
        prizeSpecs: champPrizeSpecs.trim(),
        prizeValueInr: Math.max(1000, Number(champPrizeVal) || 45000),
        startAtMs: startMs,
        endAtMs: endMs,
        isFrozen: champFrozen,
      });
      await loadAdminData();
      notifyToast('3-Month Gaming Phone Championship updated.');
    } catch (err) {
      notifyError(err, 'Could not update championship settings.');
    }
  };

  const handleVerifyChampionshipWinner = async () => {
    try {
      const cfg = await adminVerifyChampionshipWinner({
        winnerUid: champWinnerUid || undefined,
        forceFreeze: true,
      });
      await loadAdminData();
      notifyToast(`Verified Championship Winner: ${cfg.winnerName || 'Confirmed'}.`);
    } catch (err) {
      notifyError(err, 'Could not verify championship winner.');
    }
  };

  const handleSendNotif = async (e: React.FormEvent) => {
    e.preventDefault();
    await adminSendNotification(notifTarget, notifTitle, notifMessage, notifCategory);
    setNotifTitle('');
    setNotifMessage('');
    notifyToast('Notification dispatched in real time.');
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await savePlatformSettings({
      minDeposit: Math.max(1, Number(sMinDep) || 50),
      minWithdrawal: Math.max(1, Number(sMinWd) || 101),
      dailyScheduleNote: sSchedule.trim(),
      prizeTemplates: sTemplates.trim(),
      heroNotice: sHeroNotice.trim(),
      rulesText: sRules.trim(),
      whatsappUrl: sWhatsapp.trim(),
      telegramUrl: sTelegram.trim(),
      supportEmail: settings.supportEmail || 'support@jkesports.in',
      razorpayQrId: settings.razorpayQrId || '',
      razorpayQrImageUrl: settings.razorpayQrImageUrl || '',
      qrDestinationVerified: Boolean(settings.qrDestinationVerified),
      qrVerifiedPayeeName: settings.qrVerifiedPayeeName || '',
      qrVerifiedUpiDestination: settings.qrVerifiedUpiDestination || '',
      modeArtwork: settings.modeArtwork || {},
    });
    await refreshSettings();
    notifyToast('Platform settings updated.');
  };

  const filteredDeposits = deposits.filter((d) => {
    if (depFilter !== 'all' && d.status !== depFilter) return false;
    if (depDateFilter && d.createdAt?.toDate) {
      const istDate = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(d.createdAt.toDate());
      if (istDate !== depDateFilter) return false;
    }
    const q = depUtrSearch.trim().toLowerCase();
    if (q) {
      const hay = `${d.utrNumber} ${d.userName} ${d.referenceNote}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const filteredUsers = users.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.displayName.toLowerCase().includes(q) ||
      u.uid.toLowerCase().includes(q) ||
      (u.ffUid || '').toLowerCase().includes(q) ||
      (u.mobileNumber || '').toLowerCase().includes(q) ||
      (u.email || '').toLowerCase().includes(q)
    );
  });

  const nowMs = Date.now();
  const dayAgo = nowMs - 24 * 3600 * 1000;
  const weekAgo = nowMs - 7 * 24 * 3600 * 1000;
  const approvedDeps = deposits.filter((d) => d.status === 'approved');
  const approvedWds = withdrawals.filter((w) => w.status === 'approved');
  const dailyDepositsSum = approvedDeps
    .filter((d) => (d.createdAt?.toMillis?.() || 0) >= dayAgo)
    .reduce((a, b) => a + b.amount, 0);
  const weeklyDepositsSum = approvedDeps
    .filter((d) => (d.createdAt?.toMillis?.() || 0) >= weekAgo)
    .reduce((a, b) => a + b.amount, 0);
  const weeklyWithdrawalsSum = approvedWds
    .filter((w) => (w.createdAt?.toMillis?.() || 0) >= weekAgo)
    .reduce((a, b) => a + b.amount, 0);
  const totalSlotsJoined = matches.reduce((a, m) => a + m.slotsFilled, 0);
  const topWinners = [...users]
    .sort((a, b) => (b.totalWinnings || 0) - (a.totalWinnings || 0))
    .slice(0, 5);
  const flaggedReferralsCount = referralsList.filter((r) => r.status === 'flagged').length;
  const unresolvedAlertsCount = fraudAlerts.filter((a) => !a.resolved).length;
  const pvAttentionCount =
    (pvState?.stats.underReviewCount || 0) +
    (pvState?.stats.unmatchedCount || 0) +
    (pvState?.stats.duplicateCount || 0);
  const autoCreditedDeposits = (pvState?.deposits || deposits).filter(
    (d) => d.status === 'approved' && Boolean(d.reviewedBy?.startsWith('AUTO_GMAIL'))
  );
  const sequenceOverview = getTournamentSequenceOverview(matches);

  const handleConnectGmailMonitor = async () => {
    setPvBusy(true);
    try {
      const oauthResult = await requestGmailMonitorOAuthToken();
      const connected = await adminConnectGmailMonitor(oauthResult.accessToken);
      for (const dep of connected.creditedDeposits || []) {
        await syncVerifiedDepositCreditToFirestore(dep);
      }
      await Promise.all([loadAdminData(), refreshProfile()]);
      if (connected.syncError) {
        notifyError(
          new Error(`Connected ${connected.connectedEmail}, sync note: ${connected.syncError}`)
        );
      } else {
        notifyToast(`Gmail monitor connected (${connected.connectedEmail}) and synced.`);
      }
    } catch (err) {
      notifyError(err, 'Could not connect Gmail monitor.');
    } finally {
      setPvBusy(false);
    }
  };

  const handleDisconnectGmailMonitor = async () => {
    setPvBusy(true);
    try {
      await adminDisconnectGmailMonitor();
      await loadAdminData();
      notifyToast('Gmail monitor disconnected and OAuth session cleared.');
    } catch (err) {
      notifyError(err, 'Could not disconnect Gmail monitor.');
    } finally {
      setPvBusy(false);
    }
  };

  const handleSyncGmailNow = async () => {
    setPvBusy(true);
    try {
      const res = await adminSyncGmailPayments();
      for (const dep of res.creditedDeposits || []) {
        await syncVerifiedDepositCreditToFirestore(dep);
      }
      await Promise.all([loadAdminData(), refreshProfile()]);
      notifyToast(
        `Synced ${res.processedMessages} email(s): ${res.autoCreditedCount} auto-credited, ${res.matchedMonitoringCount} monitoring match, ${res.unmatchedCount} unmatched.`
      );
    } catch (err) {
      notifyError(err, 'Gmail sync failed.');
      await loadAdminData();
    } finally {
      setPvBusy(false);
    }
  };

  const handleUpdatePvModeOrSettings = async (
    nextMode: PaymentVerificationMode,
    overrideMinDep?: number
  ) => {
    setPvBusy(true);
    try {
      const minDepVal = Math.max(1, Math.round(overrideMinDep ?? (Number(pvMinDepInput) || 50)));
      const pMin = Math.max(1, Math.min(99, Math.round(Number(pvPaiseMinInput) || 1)));
      const pMax = Math.max(pMin, Math.min(99, Math.round(Number(pvPaiseMaxInput) || 99)));
      const expMins = Math.max(2, Math.min(120, Math.round(Number(pvExpiryMinInput) || 15)));

      await adminUpdatePaymentVerificationConfig({
        mode: nextMode,
        paiseMinOffset: pMin,
        paiseMaxOffset: pMax,
        reservationExpiryMinutes: expMins,
        minDepositInr: minDepVal,
      });
      await Promise.all([loadAdminData(), refreshSettings()]);
      notifyToast(
        nextMode === 'automatic_credit'
          ? 'Automatic Credit Mode active & verification rules saved.'
          : 'Monitoring Only Mode active & verification rules saved.'
      );
    } catch (err) {
      notifyError(err, 'Could not save payment verification configuration.');
    } finally {
      setPvBusy(false);
    }
  };

  const handleResolveUnmatched = async (
    unmatchedId: string,
    action: 'approve_match' | 'mark_resolved' | 'ignore'
  ) => {
    setPvBusy(true);
    try {
      const chosenDepositId = pvResolveDepositChoice[unmatchedId];
      if (action === 'approve_match' && !chosenDepositId) {
        notifyError(new Error('Select a pending deposit to match first.'));
        return;
      }
      const resolved = await adminResolveUnmatchedPayment({
        unmatchedId,
        action,
        depositId: action === 'approve_match' ? chosenDepositId : undefined,
      });
      for (const dep of resolved.creditedDeposits || []) {
        await syncVerifiedDepositCreditToFirestore(dep);
      }
      await Promise.all([loadAdminData(), refreshProfile()]);
      notifyToast(
        action === 'approve_match'
          ? 'Matched Razorpay payment verified & requested wallet deposit credited.'
          : 'Payment queue item updated.'
      );
    } catch (err) {
      notifyError(err, 'Could not resolve payment item.');
    } finally {
      setPvBusy(false);
    }
  };

  const handleRunVerificationTests = async () => {
    setPvBusy(true);
    try {
      const report = await adminRunPaymentVerificationTests();
      setPvTestResults(report);
      setPvFilter('tests');
      notifyToast(
        `Verification suite: ${report.passedCount}/${report.total} scenarios passed.`
      );
    } catch (err) {
      notifyError(err, 'Failed to run verification test suite.');
    } finally {
      setPvBusy(false);
    }
  };

  const navItems: Array<{ id: AdminTab; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: 'deposits', label: 'UTR Deposits', icon: <Wallet className="w-4 h-4" />, badge: pendingDeposits.length },
    {
      id: 'verification',
      label: 'Payment Verification',
      icon: <ShieldCheck className="w-4 h-4" />,
      badge: pvAttentionCount,
    },
    { id: 'dashboard', label: 'Overview', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'withdrawals', label: 'Withdrawals', icon: <Wallet className="w-4 h-4" />, badge: pendingWithdrawals.length },
    { id: 'matches', label: 'Matches', icon: <Gamepad2 className="w-4 h-4" /> },
    { id: 'timetable', label: 'Timetable (IST)', icon: <CalendarClock className="w-4 h-4" /> },
    { id: 'users', label: 'Users & Ranks', icon: <Users className="w-4 h-4" /> },
    { id: 'referrals', label: 'Referrals', icon: <Gift className="w-4 h-4" />, badge: flaggedReferralsCount },
    { id: 'championship', label: 'Phone Cup (90d)', icon: <Smartphone className="w-4 h-4" /> },
    { id: 'security', label: 'Security & Audit', icon: <ShieldAlert className="w-4 h-4" />, badge: unresolvedAlertsCount },
    { id: 'notifications', label: 'Notify', icon: <Bell className="w-4 h-4" /> },
    { id: 'reports', label: 'Reports', icon: <Trophy className="w-4 h-4" /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> },
  ];

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-4">
        <div className="flex items-center gap-3">
          <button
            onClick={onExitAdmin}
            className="min-h-[44px] px-3 bg-[#141418] border border-zinc-800 rounded-xl text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 hover:bg-zinc-800"
          >
            <ArrowLeft className="w-4 h-4" />
            Arena
          </button>
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              JK ESPORTS Admin Console
            </h1>
            <p className="text-xs text-zinc-400">{profile.email} · Full Control</p>
          </div>
        </div>
      </div>

      {toast && (
        <div className="p-3.5 rounded-xl bg-emerald-950/60 border border-emerald-700/60 text-xs text-emerald-200">
          {toast}
        </div>
      )}
      {errorToast && (
        <div className="p-3.5 rounded-xl bg-red-950/60 border border-red-800/60 text-xs text-red-200">
          {errorToast}
        </div>
      )}

      {/* Nav Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {navItems.map((item) => (
          <button
            key={item.id}
            onClick={() => setTab(item.id)}
            className={`min-h-[42px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 border ${
              tab === item.id
                ? 'bg-gradient-to-r from-red-600 to-orange-500 text-white border-transparent'
                : 'bg-[#141418] border-zinc-800 text-zinc-300 hover:border-zinc-700'
            }`}
          >
            {item.icon}
            <span>{item.label}</span>
            {item.badge !== undefined && item.badge > 0 && (
              <span className="font-mono-num text-[11px] font-bold px-1.5 py-0.5 rounded bg-black/30">
                {item.badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {loading && <p className="text-xs text-zinc-400">Syncing records...</p>}

      {/* DEPOSITS MANAGER */}
      {tab === 'deposits' && (
        <div className="space-y-6">
          {/* Quick Gmail Auto-Verification Status Strip */}
          <div className="p-4 rounded-2xl bg-[#141418] border border-zinc-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-semibold border ${
                  pvState?.gmailConfig.connected
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                    : 'bg-zinc-900 text-zinc-400 border-zinc-700'
                }`}
              >
                <Mail className="w-3.5 h-3.5" />
                {pvState?.gmailConfig.connected
                  ? `Gmail Connected: ${pvState.gmailConfig.connectedEmail}`
                  : `Gmail Disconnected (${GMAIL_MONITOR_EMAIL})`}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-700 text-zinc-200 font-semibold">
                Mode:{' '}
                {pvState?.gmailConfig.mode === 'automatic_credit'
                  ? 'Automatic Credit'
                  : 'Monitoring Only'}
              </span>
              <span className="text-zinc-400 font-mono-num">
                {pvState?.qrDestinationVerified && pvState.gmailConfig.razorpayQrId
                  ? `Verified QR: ${pvState.gmailConfig.razorpayQrId}`
                  : 'QR Verification Required'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setTab('verification')}
              className="min-h-[38px] px-3.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-amber-500/25"
            >
              <ShieldCheck className="w-4 h-4" />
              Open Payment Verification Console
            </button>
          </div>

          {/* Filters & UTR Search */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-[#141418] border border-zinc-800 rounded-xl">
              {(['all', 'pending', 'approved', 'rejected'] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setDepFilter(f)}
                  className={`min-h-[38px] px-3.5 text-xs font-semibold rounded-lg capitalize ${
                    depFilter === f
                      ? 'bg-gradient-to-r from-red-600 to-orange-500 text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={depUtrSearch}
                  onChange={(e) => setDepUtrSearch(e.target.value)}
                  placeholder="Search UTR, Payment ID, Player..."
                  className="min-h-[40px] pl-8 pr-3 bg-[#141418] border border-zinc-800 rounded-xl text-xs text-white"
                />
              </div>
              <input
                type="date"
                value={depDateFilter}
                onChange={(e) => setDepDateFilter(e.target.value)}
                className="min-h-[40px] px-3 bg-[#141418] border border-zinc-800 rounded-xl text-xs text-zinc-200"
              />
              {depDateFilter && (
                <button
                  onClick={() => setDepDateFilter('')}
                  className="text-xs text-orange-400"
                >
                  Clear Date
                </button>
              )}
            </div>
          </div>

          {filteredDeposits.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[#141418] border border-zinc-800 text-center text-sm text-zinc-400">
              No deposit requests match this filter.
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block rounded-2xl bg-[#141418] border border-zinc-800 overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-zinc-800 text-xs text-zinc-400">
                      <th className="py-3.5 px-4 font-medium">User &amp; Ref</th>
                      <th className="py-3.5 px-4 font-medium">Requested / Payable</th>
                      <th className="py-3.5 px-4 font-medium">UTR &amp; Razorpay ID</th>
                      <th className="py-3.5 px-4 font-medium">Time (IST)</th>
                      <th className="py-3.5 px-4 font-medium">Verification &amp; Status</th>
                      <th className="py-3.5 px-4 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/80 text-xs">
                    {filteredDeposits.map((d) => (
                      <tr key={d.id} className="hover:bg-zinc-900/40">
                        <td className="py-3.5 px-4">
                          <p className="font-semibold text-white">{d.userName}</p>
                          <p className="text-[11px] text-zinc-500 font-mono-num">{d.referenceNote}</p>
                        </td>
                        <td className="py-3.5 px-4">
                          <InrAmount amount={d.amount} className="text-sm font-bold text-white" />
                          {d.payablePaise ? (
                            <p className="text-[11px] text-amber-300 font-mono-num">
                              Pay: ₹{formatExactDecimalInr(d.payablePaise)}
                            </p>
                          ) : null}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono-num text-zinc-100 font-semibold">
                                {d.utrNumber || 'Awaiting UTR'}
                              </span>
                              {d.duplicateFlag && (
                                <span className="px-1.5 py-0.5 rounded bg-red-500/15 border border-red-500/40 text-[10px] font-bold text-red-300">
                                  Duplicate Alert
                                </span>
                              )}
                            </div>
                            {d.razorpayPaymentId && (
                              <p className="text-[11px] font-mono-num text-emerald-300">
                                {d.razorpayPaymentId}
                              </p>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-zinc-400">
                          {d.createdAt?.toDate ? formatIstDateTime(d.createdAt.toDate()) : ''}
                        </td>
                        <td className="py-3.5 px-4 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <DepositStatusBadge status={d.status} />
                            {d.verificationStatus && (
                              <DepositVerificationBadge
                                verificationStatus={d.verificationStatus}
                                depositStatus={d.status}
                              />
                            )}
                          </div>
                          {d.rejectionReason && (
                            <p className="text-[11px] text-red-400 mt-1">{d.rejectionReason}</p>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {d.status === 'pending' ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                onClick={() => void handleApproveDep(d)}
                                className="min-h-[36px] px-3 bg-emerald-600 text-white font-semibold rounded-lg hover:bg-emerald-500"
                              >
                                Approve
                              </button>
                              <button
                                onClick={() => {
                                  setRejectTarget({ kind: 'deposit', item: d });
                                  setRejectReason('');
                                }}
                                className="min-h-[36px] px-3 bg-red-600/20 border border-red-600/50 text-red-300 font-semibold rounded-lg"
                              >
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span className="text-zinc-500">Processed</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards */}
              <div className="md:hidden space-y-3">
                {filteredDeposits.map((d) => (
                  <div
                    key={d.id}
                    className="p-4 rounded-2xl bg-[#141418] border border-zinc-800 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-white">{d.userName}</p>
                        <p className="font-mono-num text-xs text-zinc-300 mt-0.5">
                          UTR: {d.utrNumber || 'Awaiting UTR'}
                        </p>
                        {d.razorpayPaymentId && (
                          <p className="font-mono-num text-[11px] text-emerald-300 mt-0.5">
                            Razorpay: {d.razorpayPaymentId}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <DepositStatusBadge status={d.status} />
                        {d.verificationStatus && (
                          <DepositVerificationBadge
                            verificationStatus={d.verificationStatus}
                            depositStatus={d.status}
                          />
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-xs text-zinc-400">
                      <div>
                        <InrAmount amount={d.amount} className="text-base font-bold text-orange-400" />
                        {d.payablePaise ? (
                          <span className="ml-2 font-mono-num text-amber-300">
                            (Pay ₹{formatExactDecimalInr(d.payablePaise)})
                          </span>
                        ) : null}
                      </div>
                      <span>{d.createdAt?.toDate ? formatIstDateTime(d.createdAt.toDate()) : ''}</span>
                    </div>
                    {d.rejectionReason && (
                      <p className="text-xs text-red-400">Reason: {d.rejectionReason}</p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      {d.status === 'pending' && (
                        <>
                          <button
                            onClick={() => void handleApproveDep(d)}
                            className="flex-1 min-h-[42px] px-4 bg-emerald-600 text-white text-xs font-semibold rounded-xl"
                          >
                            Approve &amp; Credit
                          </button>
                          <button
                            onClick={() => {
                              setRejectTarget({ kind: 'deposit', item: d });
                              setRejectReason('');
                            }}
                            className="min-h-[42px] px-4 bg-red-600/20 border border-red-600/50 text-red-300 text-xs font-semibold rounded-xl"
                          >
                            Reject
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* PAYMENT VERIFICATION (GMAIL RAZORPAY AUTO-DEPOSIT) */}
      {tab === 'verification' && (
        <div className="space-y-6">
          {/* Gmail Monitor Status + Verification Mode Controls */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-6 p-5 rounded-2xl bg-[#141418] border border-zinc-800 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-300 flex items-center justify-center shrink-0">
                    <Mail className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="font-display text-xl font-bold text-white">
                      Gmail Razorpay Payment Monitor
                    </h2>
                    <p className="text-xs text-zinc-400">
                      Read-only OAuth monitor for <span className="font-mono-num text-zinc-200">{GMAIL_MONITOR_EMAIL}</span>
                    </p>
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase border shrink-0 ${
                    pvState?.gmailConfig.connected
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                      : pvState?.gmailConfig.syncStatus === 'expired' ||
                        pvState?.gmailConfig.syncStatus === 'error'
                      ? 'bg-red-500/15 text-red-300 border-red-500/35'
                      : 'bg-zinc-900 text-zinc-400 border-zinc-700'
                  }`}
                >
                  {pvState?.gmailConfig.syncStatus || 'disconnected'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-zinc-900 border border-zinc-800 space-y-1">
                  <p className="text-zinc-500">Connected Gmail Account</p>
                  <p className="font-mono-num font-semibold text-white truncate">
                    {pvState?.gmailConfig.connected
                      ? pvState.gmailConfig.connectedEmail || GMAIL_MONITOR_EMAIL
                      : 'Not connected'}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-zinc-900 border border-zinc-800 space-y-1">
                  <p className="text-zinc-500">Monitored Sender &amp; Subject</p>
                  <p className="font-mono-num text-zinc-200 truncate">no-reply@razorpay.com</p>
                  <p className="text-[11px] text-zinc-400 truncate">
                    Razorpay | Payment successful for Digital Cash Market
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-zinc-900 border border-zinc-800 space-y-1">
                  <p className="text-zinc-500">Last Sync Attempt</p>
                  <p className="font-mono-num text-zinc-200">
                    {pvState?.gmailConfig.lastSyncAtMs
                      ? formatIstDateTime(new Date(pvState.gmailConfig.lastSyncAtMs))
                      : 'Never'}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-zinc-900 border border-zinc-800 space-y-1">
                  <p className="text-zinc-500">Last Successful Sync</p>
                  <p className="font-mono-num text-emerald-300">
                    {pvState?.gmailConfig.lastSuccessSyncAtMs
                      ? formatIstDateTime(new Date(pvState.gmailConfig.lastSuccessSyncAtMs))
                      : 'Pending first sync'}
                  </p>
                </div>
                <div className="sm:col-span-2 p-3 rounded-xl bg-zinc-900 border border-zinc-800 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-zinc-500">Gmail Read-Only Email Matching</p>
                    <p className="text-[11px] text-zinc-400">
                      Verifies SPF/DKIM/DMARC, QR ID ({RAZORPAY_STATIC_QR_ID}), exact paid amount, payment status, and user-submitted UTR / Transaction ID. Mismatches remain Under Review.
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase border bg-emerald-500/15 text-emerald-300 border-emerald-500/40">
                    gmail.readonly
                  </span>
                </div>
              </div>

              {pvState?.gmailConfig.lastError && (
                <div className="p-3 rounded-xl bg-red-950/50 border border-red-800/60 text-xs text-red-200">
                  {pvState.gmailConfig.lastError}
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={pvBusy}
                  onClick={() => void handleConnectGmailMonitor()}
                  className="min-h-[42px] px-4 bg-gradient-to-r from-red-600 to-orange-500 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <Link2 className="w-4 h-4" />
                  {pvState?.gmailConfig.connected ? 'Reconnect Gmail OAuth' : 'Connect Gmail OAuth'}
                </button>
                <button
                  type="button"
                  disabled={pvBusy || !pvState?.gmailConfig.connected}
                  onClick={() => void handleSyncGmailNow()}
                  className="min-h-[42px] px-4 bg-emerald-600 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <RefreshCw className={`w-4 h-4 ${pvBusy ? 'animate-spin' : ''}`} />
                  Sync Now
                </button>
                {pvState?.gmailConfig.connected && (
                  <button
                    type="button"
                    disabled={pvBusy}
                    onClick={() => void handleDisconnectGmailMonitor()}
                    className="min-h-[42px] px-4 bg-zinc-900 border border-zinc-700 text-zinc-200 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 disabled:opacity-60"
                  >
                    <Unlink className="w-4 h-4" />
                    Disconnect
                  </button>
                )}
                <button
                  type="button"
                  disabled={pvBusy}
                  onClick={() => void handleRunVerificationTests()}
                  className="min-h-[42px] px-4 bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <FlaskConical className="w-4 h-4" />
                  Run 15-Scenario Test Suite
                </button>
              </div>
            </div>

            {/* Mode & Permanent Razorpay QR */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleUpdatePvModeOrSettings(
                  pvState?.gmailConfig.mode || 'monitoring_only'
                );
              }}
              className="lg:col-span-6 p-5 rounded-2xl bg-[#141418] border border-zinc-800 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-xl font-bold text-white">
                    Verification Mode &amp; Permanent Razorpay QR
                  </h2>
                  <p className="text-xs text-zinc-400">
                    Locked Permanent QR:{' '}
                    <span className="font-mono-num text-emerald-300 font-semibold">
                      {RAZORPAY_STATIC_QR_ID}
                    </span>{' '}
                    → {VERIFIED_RAZORPAY_PAYEE_NAME} ({VERIFIED_RAZORPAY_UPI_DESTINATION})
                  </p>
                </div>
                <QrCode className="w-5 h-5 text-amber-400 shrink-0" />
              </div>

              {/* Mode Switch */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={pvBusy}
                  onClick={() => void handleUpdatePvModeOrSettings('monitoring_only')}
                  className={`p-3 rounded-xl border text-left transition-colors ${
                    (pvState?.gmailConfig.mode || 'monitoring_only') === 'monitoring_only'
                      ? 'bg-sky-500/15 border-sky-400 text-white'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                  }`}
                >
                  <p className="text-xs font-bold">Monitoring Only Mode</p>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    Safely logs Razorpay matches without auto-crediting wallets.
                  </p>
                </button>
                <button
                  type="button"
                  disabled={pvBusy}
                  onClick={() => void handleUpdatePvModeOrSettings('automatic_credit')}
                  className={`p-3 rounded-xl border text-left transition-colors ${
                    pvState?.gmailConfig.mode === 'automatic_credit'
                      ? 'bg-emerald-500/15 border-emerald-400 text-white'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                  }`}
                >
                  <p className="text-xs font-bold">Automatic Credit Mode</p>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    Credits requested wallet amount on verified SPF/DKIM/DMARC &amp; exact paise match.
                  </p>
                </button>
              </div>

              {pvState?.gmailConfig.mode === 'automatic_credit' && !pvState.gmailConfig.connected && (
                <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/40 text-xs text-amber-200">
                  Automatic Credit Mode is selected, but Gmail is currently disconnected — new deposits stay Pending until Gmail reconnects.
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Min Deposit (₹)</label>
                  <input
                    type="number"
                    min={1}
                    max={100000}
                    value={pvMinDepInput}
                    onChange={(e) => setPvMinDepInput(e.target.value)}
                    className="w-full min-h-[40px] px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Paise Offset Min</label>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={pvPaiseMinInput}
                    onChange={(e) => setPvPaiseMinInput(e.target.value)}
                    className="w-full min-h-[40px] px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Paise Offset Max</label>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={pvPaiseMaxInput}
                    onChange={(e) => setPvPaiseMaxInput(e.target.value)}
                    className="w-full min-h-[40px] px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Expiry (Minutes)</label>
                  <input
                    type="number"
                    min={2}
                    max={120}
                    value={pvExpiryMinInput}
                    onChange={(e) => setPvExpiryMinInput(e.target.value)}
                    className="w-full min-h-[40px] px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white font-mono-num"
                  />
                </div>
              </div>

              {/* Locked Permanent Razorpay Merchant QR */}
              <div className="p-3.5 rounded-xl bg-zinc-900/90 border border-emerald-500/35 flex items-center gap-3.5">
                <div className="w-16 h-16 rounded-xl bg-white p-1 shrink-0 overflow-hidden">
                  <img
                    src={VERIFIED_RAZORPAY_QR_IMAGE_URL}
                    alt={`Permanent Razorpay QR ${RAZORPAY_STATIC_QR_ID}`}
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="min-w-0 space-y-1 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 text-[10px] font-bold uppercase">
                      Permanent QR Locked
                    </span>
                    <span className="font-mono-num font-bold text-white">
                      {RAZORPAY_STATIC_QR_ID}
                    </span>
                  </div>
                  <p className="text-zinc-300 truncate">
                    Payee: <strong className="text-white">{VERIFIED_RAZORPAY_PAYEE_NAME}</strong> ·{' '}
                    <span className="font-mono-num text-amber-300">{VERIFIED_RAZORPAY_UPI_DESTINATION}</span>
                  </p>
                  <p className="text-[11px] text-zinc-400">
                    Read-only Gmail monitor: <span className="font-mono-num text-zinc-200">{GMAIL_MONITOR_EMAIL}</span> · Only QR payments matched to user UTR &amp; email are credited.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={pvBusy}
                  onClick={() => {
                    setPvMinDepInput('1');
                    void handleUpdatePvModeOrSettings(
                      pvState?.gmailConfig.mode || 'monitoring_only',
                      1
                    );
                  }}
                  className="min-h-[40px] px-3.5 bg-zinc-900 border border-zinc-700 text-amber-300 text-xs font-semibold rounded-xl hover:border-amber-500/50"
                >
                  Quick Enable ₹1 Live Test
                </button>
                <button
                  type="submit"
                  disabled={pvBusy}
                  className="min-h-[42px] px-5 bg-gradient-to-r from-red-600 to-orange-500 text-white text-xs font-semibold rounded-xl disabled:opacity-60"
                >
                  Save Verification Rules
                </button>
              </div>
            </form>
          </div>

          {/* Filter KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-10 gap-2.5">
            {(
              [
                { id: 'all', label: 'All Deposits', count: pvState?.stats.totalDeposits ?? deposits.length },
                { id: 'pending', label: 'Pending', count: pvState?.stats.pendingCount ?? pendingDeposits.length },
                { id: 'success', label: 'SUCCESS', count: pvState?.stats.successfulCount ?? 0 },
                { id: 'auto_credited', label: 'Auto Credits', count: autoCreditedDeposits.length },
                { id: 'monitoring', label: 'Monitoring', count: pvState?.stats.matchedMonitoringCount ?? 0 },
                { id: 'under_review', label: 'Under Review', count: pvState?.stats.underReviewCount ?? 0 },
                { id: 'unmatched', label: 'Unmatched', count: pvState?.stats.unmatchedCount ?? 0 },
                { id: 'duplicates', label: 'Duplicate Alerts', count: pvState?.stats.duplicateCount ?? 0 },
                { id: 'failed', label: 'Failed Verif.', count: pvState?.stats.failedCount ?? 0 },
                {
                  id: 'tests',
                  label: 'Test Suite',
                  count: pvTestResults ? `${pvTestResults.passedCount}/${pvTestResults.total}` : '15',
                },
              ] as const
            ).map((card) => (
              <button
                key={card.id}
                type="button"
                onClick={() => setPvFilter(card.id)}
                className={`p-3 rounded-xl border text-left transition-colors ${
                  pvFilter === card.id
                    ? 'bg-gradient-to-r from-red-600/25 to-orange-500/20 border-orange-400 text-white'
                    : 'bg-[#141418] border-zinc-800 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                <p className="text-[11px] text-zinc-400 truncate">{card.label}</p>
                <p className="font-mono-num text-lg font-bold text-white mt-0.5">{card.count}</p>
              </button>
            ))}
          </div>

          {/* Test Suite Panel */}
          {pvFilter === 'tests' && (
            <div className="p-5 rounded-2xl bg-[#141418] border border-zinc-800 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-xl font-bold text-white">
                    Automated Payment Verification Scenario Suite
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Runs isolated end-to-end checks against unique paise locking, UTR-required &amp; UTR-mismatch review holds, permanent QR ID matching, SPF/DKIM/DMARC auth, duplicate Payment ID/UTR blocking, concurrency, and Monitoring Only Mode without altering live wallets.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={pvBusy}
                  onClick={() => void handleRunVerificationTests()}
                  className="min-h-[42px] px-4 bg-emerald-600 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5"
                >
                  <FlaskConical className="w-4 h-4" />
                  {pvBusy ? 'Running...' : 'Execute All 15 Scenarios'}
                </button>
              </div>
              {pvTestResults ? (
                <div className="space-y-3">
                  <div
                    className={`p-3 rounded-xl border text-xs font-semibold ${
                      pvTestResults.allPassed
                        ? 'bg-emerald-950/50 border-emerald-600/50 text-emerald-200'
                        : 'bg-red-950/50 border-red-700/60 text-red-200'
                    }`}
                  >
                    Result: {pvTestResults.passedCount} / {pvTestResults.total} scenarios passed.
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {pvTestResults.scenarios.map((s) => (
                      <div
                        key={s.id}
                        className={`p-3.5 rounded-xl border space-y-1 text-xs ${
                          s.passed
                            ? 'bg-zinc-900 border-emerald-600/35'
                            : 'bg-red-950/30 border-red-600/50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-white">{s.name}</span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              s.passed
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-red-500/20 text-red-300'
                            }`}
                          >
                            {s.passed ? 'PASS' : 'FAIL'}
                          </span>
                        </div>
                        <p className="text-zinc-400 leading-relaxed">{s.details}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-zinc-400">
                  Click &ldquo;Execute All 15 Scenarios&rdquo; to verify ₹1 deposit, UTR matching, out-of-order email reconciliation, UTR mismatch &amp; wrong QR ID holds, duplicate Payment ID/UTR rejection, 5-user concurrency, disconnected Gmail behavior, and spoofed header rejection.
                </p>
              )}
            </div>
          )}

          {/* Unmatched & Under Review Queue */}
          {(pvFilter === 'unmatched' || pvFilter === 'under_review') && (
            <div className="p-5 rounded-2xl bg-[#141418] border border-zinc-800 space-y-4">
              <h3 className="font-display text-xl font-bold text-white">
                {pvFilter === 'unmatched'
                  ? 'Unmatched Razorpay Payments Queue'
                  : 'Under Review Payment Queue'}
              </h3>
              {(pvState?.unmatchedTransactions || []).filter((u) =>
                pvFilter === 'unmatched'
                  ? u.status === 'unmatched'
                  : u.status === 'under_review'
              ).length === 0 ? (
                <p className="text-xs text-zinc-400">
                  No unresolved items in this queue.
                </p>
              ) : (
                <div className="space-y-3">
                  {(pvState?.unmatchedTransactions || [])
                    .filter((u) =>
                      pvFilter === 'unmatched'
                        ? u.status === 'unmatched'
                        : u.status === 'under_review'
                    )
                    .map((u) => {
                      const pendingPool = (pvState?.deposits || deposits).filter(
                        (d) => d.status === 'pending'
                      );
                      const chosenId =
                        pvResolveDepositChoice[u.id] ?? u.candidateDepositIds?.[0] ?? '';
                      return (
                        <div
                          key={u.id}
                          className="p-4 rounded-xl bg-zinc-900 border border-zinc-800 space-y-3 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono-num font-bold text-emerald-300">
                                {u.paymentId}
                              </span>
                              <span className="font-mono-num font-bold text-amber-300">
                                Paid: ₹{formatExactDecimalInr(u.amountPaise)}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-200 uppercase text-[10px] font-bold">
                                {u.status.replace('_', ' ')}
                              </span>
                            </div>
                            <span className="text-zinc-500">
                              {formatIstDateTime(new Date(u.emailTimestampMs || u.createdAtMs))}
                            </span>
                          </div>
                          <p className="text-zinc-300">{u.reason}</p>
                          <p className="text-[11px] text-zinc-500 font-mono-num">
                            Gmail Msg: {u.gmailMessageId}
                            {u.utrOrReference ? ` · Ref/UTR: ${u.utrOrReference}` : ''}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <select
                              value={chosenId}
                              onChange={(e) =>
                                setPvResolveDepositChoice((prev) => ({
                                  ...prev,
                                  [u.id]: e.target.value,
                                }))
                              }
                              className="flex-1 min-w-[220px] min-h-[38px] px-3 bg-[#141418] border border-zinc-700 rounded-lg text-xs text-white"
                            >
                              <option value="">Select pending deposit to credit...</option>
                              {pendingPool.map((pd) => (
                                <option key={pd.id} value={pd.id}>
                                  {pd.userName} · Req ₹{pd.amount} / Pay{' '}
                                  {pd.payablePaise
                                    ? `₹${formatExactDecimalInr(pd.payablePaise)}`
                                    : `₹${pd.amount}`}{' '}
                                  · UTR: {pd.utrNumber || 'none'}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={pvBusy || !chosenId}
                              onClick={() => void handleResolveUnmatched(u.id, 'approve_match')}
                              className="min-h-[38px] px-3 bg-emerald-600 text-white font-semibold rounded-lg disabled:opacity-50"
                            >
                              Verify &amp; Credit Deposit
                            </button>
                            <button
                              type="button"
                              disabled={pvBusy}
                              onClick={() => void handleResolveUnmatched(u.id, 'mark_resolved')}
                              className="min-h-[38px] px-3 bg-zinc-800 border border-zinc-700 text-zinc-200 font-semibold rounded-lg"
                            >
                              Mark Resolved
                            </button>
                            <button
                              type="button"
                              disabled={pvBusy}
                              onClick={() => void handleResolveUnmatched(u.id, 'ignore')}
                              className="min-h-[38px] px-3 bg-red-600/20 border border-red-600/40 text-red-300 font-semibold rounded-lg"
                            >
                              Ignore
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          )}

          {/* Duplicate Payment Alerts */}
          {pvFilter === 'duplicates' && (
            <div className="p-5 rounded-2xl bg-[#141418] border border-zinc-800 space-y-3">
              <h3 className="font-display text-xl font-bold text-white">
                Duplicate Razorpay Payment ID Alerts
              </h3>
              {(pvState?.duplicatePaymentAlerts || []).length === 0 ? (
                <p className="text-xs text-zinc-400">No duplicate Payment ID alerts recorded.</p>
              ) : (
                <div className="space-y-2.5">
                  {(pvState?.duplicatePaymentAlerts || []).map((dup) => (
                    <div
                      key={dup.id}
                      className="p-3.5 rounded-xl bg-zinc-900 border border-red-600/40 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono-num font-bold text-red-300">
                            {dup.paymentId}
                          </span>
                          <span className="font-mono-num text-white font-semibold">
                            ₹{formatExactDecimalInr(dup.amountPaise)}
                          </span>
                        </div>
                        <p className="text-zinc-300">{dup.reason}</p>
                        <p className="text-[11px] text-zinc-500 font-mono-num">
                          Gmail Msg: {dup.gmailMessageId}
                        </p>
                      </div>
                      <span className="text-[11px] text-zinc-400">
                        {formatIstDateTime(new Date(dup.createdAtMs))}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Failed / Spoofed Verifications */}
          {pvFilter === 'failed' && (
            <div className="p-5 rounded-2xl bg-[#141418] border border-zinc-800 space-y-3">
              <h3 className="font-display text-xl font-bold text-white">
                Failed &amp; Unauthenticated Email Verifications
              </h3>
              {(pvState?.failedVerifications || []).length === 0 ? (
                <p className="text-xs text-zinc-400">No failed email verifications recorded.</p>
              ) : (
                <div className="space-y-2.5">
                  {(pvState?.failedVerifications || []).map((fv) => (
                    <div
                      key={fv.id}
                      className="p-3.5 rounded-xl bg-zinc-900 border border-red-600/40 space-y-1.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-red-300">{fv.reason}</span>
                        <span className="text-[11px] text-zinc-500">
                          {formatIstDateTime(new Date(fv.createdAtMs))}
                        </span>
                      </div>
                      <p className="text-zinc-300 font-mono-num text-[11px]">
                        From: {fv.fromHeader || 'unknown'} · Subject: {fv.subjectHeader || 'unknown'}
                      </p>
                      <p className="text-[11px] text-zinc-400 font-mono-num">
                        Auth: SPF={fv.authSummary?.spf || 'missing'} · DKIM={fv.authSummary?.dkim || 'missing'} · DMARC={fv.authSummary?.dmarc || 'missing'}
                        {fv.paymentId ? ` · Pay ID: ${fv.paymentId}` : ''}
                        {fv.amountPaise ? ` · Amount: ₹${formatExactDecimalInr(fv.amountPaise)}` : ''}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Deposits Verification Ledger Table */}
          {(['all', 'pending', 'success', 'auto_credited', 'monitoring', 'under_review'] as const).includes(
            pvFilter as 'all' | 'pending' | 'success' | 'auto_credited' | 'monitoring' | 'under_review'
          ) && (
            <div className="rounded-2xl bg-[#141418] border border-zinc-800 overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-800 text-xs text-zinc-400">
                    <th className="py-3.5 px-4 font-medium">Player &amp; Ref</th>
                    <th className="py-3.5 px-4 font-medium">Requested Wallet</th>
                    <th className="py-3.5 px-4 font-medium">Unique Payable</th>
                    <th className="py-3.5 px-4 font-medium">Razorpay Payment ID</th>
                    <th className="py-3.5 px-4 font-medium">User UTR</th>
                    <th className="py-3.5 px-4 font-medium">Verification Status</th>
                    <th className="py-3.5 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/80 text-xs">
                  {(pvState?.deposits || deposits)
                    .filter((d) => {
                      if (pvFilter === 'pending') return d.status === 'pending';
                      if (pvFilter === 'success') {
                        return d.status === 'approved' || d.verificationStatus === 'success';
                      }
                      if (pvFilter === 'auto_credited') {
                        return d.status === 'approved' && Boolean(d.reviewedBy?.startsWith('AUTO_GMAIL'));
                      }
                      if (pvFilter === 'monitoring') {
                        return d.verificationStatus === 'matched_monitoring';
                      }
                      if (pvFilter === 'under_review') {
                        return d.verificationStatus === 'under_review';
                      }
                      return true;
                    })
                    .map((d) => (
                      <tr key={d.id} className="hover:bg-zinc-900/40">
                        <td className="py-3.5 px-4">
                          <p className="font-semibold text-white">{d.userName}</p>
                          <p className="text-[11px] text-zinc-500 font-mono-num">{d.referenceNote}</p>
                        </td>
                        <td className="py-3.5 px-4">
                          <InrAmount amount={d.amount} className="font-bold text-white" />
                        </td>
                        <td className="py-3.5 px-4 font-mono-num font-bold text-amber-300">
                          {d.payablePaise
                            ? `₹${formatExactDecimalInr(d.payablePaise)}`
                            : `₹${d.amount.toFixed(2)}`}
                        </td>
                        <td className="py-3.5 px-4 font-mono-num">
                          {d.razorpayPaymentId ? (
                            <span className="text-emerald-300 font-semibold">{d.razorpayPaymentId}</span>
                          ) : (
                            <span className="text-zinc-500">—</span>
                          )}
                          {d.emailAuthSummary && (
                            <p className="text-[10px] text-zinc-400 mt-0.5">
                              SPF:{d.emailAuthSummary.spf} · DKIM:{d.emailAuthSummary.dkim} · DMARC:{d.emailAuthSummary.dmarc}
                            </p>
                          )}
                          {d.emailUtrOrReference && (
                            <p className="text-[10px] text-emerald-300 mt-0.5">
                              Email Ref/UTR: {d.emailUtrOrReference}
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-4 font-mono-num text-zinc-200">
                          {d.utrNumber || 'Awaiting UTR'}
                        </td>
                        <td className="py-3.5 px-4 space-y-1">
                          <DepositVerificationBadge
                            verificationStatus={d.verificationStatus}
                            depositStatus={d.status}
                          />
                          {d.reviewedBy?.startsWith('AUTO_GMAIL') && (
                            <p className="text-[10px] text-emerald-300 font-semibold">
                              Auto-Credited ({d.reviewedBy})
                            </p>
                          )}
                          {d.verificationNotes && (
                            <p className="text-[11px] text-zinc-400 max-w-xs">{d.verificationNotes}</p>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {d.status === 'pending' ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                onClick={() => void handleApproveDep(d)}
                                className="min-h-[34px] px-3 bg-emerald-600 text-white font-semibold rounded-lg hover:bg-emerald-500"
                              >
                                Approve Credit
                              </button>
                              <button
                                onClick={() => {
                                  setRejectTarget({ kind: 'deposit', item: d });
                                  setRejectReason('');
                                }}
                                className="min-h-[34px] px-3 bg-red-600/20 border border-red-600/50 text-red-300 font-semibold rounded-lg"
                              >
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span className="text-zinc-500">Processed</span>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* OVERVIEW DASHBOARD */}
      {tab === 'dashboard' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="p-4 rounded-2xl bg-[#141418] border border-zinc-800">
              <p className="text-xs text-zinc-400">Matches Listed</p>
              <p className="font-mono-num text-2xl font-bold text-white mt-1">{matches.length}</p>
            </div>
            <div className="p-4 rounded-2xl bg-[#141418] border border-zinc-800">
              <p className="text-xs text-zinc-400">Total Players</p>
              <p className="font-mono-num text-2xl font-bold text-white mt-1">{users.length}</p>
            </div>
            <div className="p-4 rounded-2xl bg-[#141418] border border-zinc-800">
              <p className="text-xs text-zinc-400">Wallet Balance in Circulation</p>
              <p className="text-2xl font-bold text-orange-400 mt-1">
                <InrAmount amount={totalWalletCirculation} />
              </p>
            </div>
            <button
              onClick={() => setTab('deposits')}
              className="p-4 rounded-2xl bg-[#141418] border border-amber-700/50 text-left hover:border-amber-500"
            >
              <p className="text-xs text-amber-300">Pending Deposits</p>
              <p className="font-mono-num text-2xl font-bold text-white mt-1">
                {pendingDeposits.length}
              </p>
            </button>
            <button
              onClick={() => setTab('withdrawals')}
              className="p-4 rounded-2xl bg-[#141418] border border-red-800/50 text-left hover:border-red-500"
            >
              <p className="text-xs text-red-300">Pending Withdrawals</p>
              <p className="font-mono-num text-2xl font-bold text-white mt-1">
                {pendingWithdrawals.length}
              </p>
            </button>
          </div>
        </div>
      )}

      {/* WITHDRAWALS MANAGER (Balance-Safe Pending Holds) */}
      {tab === 'withdrawals' && (
        <div className="space-y-3">
          {withdrawals.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[#141418] border border-zinc-800 text-center text-sm text-zinc-400">
              No withdrawal requests yet.
            </div>
          ) : (
            withdrawals.map((w) => {
              const targetUser = users.find((u) => u.uid === w.userId);
              const totalPendingForUser = withdrawals
                .filter((x) => x.userId === w.userId && x.status === 'pending')
                .reduce((sum, x) => sum + x.amount, 0);
              const userWallet = targetUser?.walletBalance ?? 0;
              const overBalance = w.status === 'pending' && w.amount > userWallet;

              return (
                <div
                  key={w.id}
                  className="p-4 rounded-2xl bg-[#141418] border border-zinc-800 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-white">{w.userName}</span>
                      <span className="text-xs text-zinc-500">·</span>
                      <InrAmount amount={w.amount} className="text-base font-bold text-orange-400" />
                      <DepositStatusBadge status={w.status} />
                      {overBalance && (
                        <span className="px-2 py-0.5 rounded bg-red-500/15 border border-red-500/40 text-[10px] font-bold text-red-300">
                          Exceeds Current Wallet (₹{userWallet})
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-300">
                      Pay to UPI: <span className="font-mono-num text-white">{w.upiId}</span>
                      {targetUser && (
                        <span className="text-zinc-400 ml-2 font-mono-num">
                          · Wallet: ₹{userWallet.toLocaleString('en-IN')} · Total Pending Hold: ₹
                          {totalPendingForUser.toLocaleString('en-IN')}
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-zinc-500">
                      {w.createdAt?.toDate ? formatIstDateTime(w.createdAt.toDate()) : ''}
                      {w.rejectionReason ? ` · Reason: ${w.rejectionReason}` : ''}
                    </p>
                  </div>

                  {w.status === 'pending' && (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => void handleApproveWd(w)}
                        className="min-h-[40px] px-4 bg-emerald-600 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Mark Paid &amp; Deduct Balance
                      </button>
                      <button
                        onClick={() => {
                          setRejectTarget({ kind: 'withdrawal', item: w });
                          setRejectReason('');
                        }}
                        className="min-h-[40px] px-4 bg-red-600/20 border border-red-600/50 text-red-300 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5"
                      >
                        <XCircle className="w-4 h-4" />
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* MATCHES MANAGER */}
      {tab === 'matches' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-bold text-white">
                BURMUNDA CLASSIC &amp; Matches Manager
              </h2>
              <p className="text-xs text-zinc-400">
                Manage Solo, Duo &amp; Squad rooms · Enter verified kills or Top Prize ranks · Track collections &amp; payouts
              </p>
            </div>
            <button
              onClick={openCreateMatch}
              className="min-h-[44px] px-4 bg-gradient-to-r from-red-600 to-orange-500 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              Create Match
            </button>
          </div>

          {/* Collections & Payouts Summary */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-4 rounded-2xl bg-[#141418] border border-zinc-800">
              <p className="text-xs text-zinc-400">Total Collections</p>
              <p className="text-xl font-bold text-emerald-400 mt-1">
                <InrAmount
                  amount={matches.reduce(
                    (sum, m) => sum + (m.totalCollected ?? m.slotsFilled * m.entryFee),
                    0
                  )}
                />
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-[#141418] border border-zinc-800">
              <p className="text-xs text-zinc-400">Total Prize Payouts</p>
              <p className="text-xl font-bold text-orange-400 mt-1">
                <InrAmount amount={matches.reduce((sum, m) => sum + (m.totalPayout || 0), 0)} />
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-[#141418] border border-zinc-800">
              <p className="text-xs text-zinc-400">Net Collection Balance</p>
              <p className="text-xl font-bold text-white mt-1">
                <InrAmount
                  amount={matches.reduce(
                    (sum, m) =>
                      sum + (m.totalCollected ?? m.slotsFilled * m.entryFee) - (m.totalPayout || 0),
                    0
                  )}
                />
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-[#141418] border border-zinc-800">
              <p className="text-xs text-zinc-400">Active Slots Booked</p>
              <p className="font-mono-num text-xl font-bold text-white mt-1">
                {totalSlotsJoined}
              </p>
            </div>
          </div>

          {/* Live Sequential Queue Console */}
          <div className="p-5 rounded-2xl bg-[#141418] border border-orange-500/35 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-xl font-bold text-white">
                  Automatic Match Sequence Console (Solo → Duo → Squad)
                </h3>
                <p className="text-xs text-zinc-400">
                  Strictly one tournament open at a time · Next match unlocks ONLY after active match is marked COMPLETED.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-700 text-[11px] font-semibold text-zinc-300 font-mono-num">
                Queue Remaining: {sequenceOverview.upcomingQueue.length + (sequenceOverview.activeMatch ? 1 : 0)}
              </span>
            </div>

            {sequenceOverview.activeMatch &&
              getMatchDisplayStatus(sequenceOverview.activeMatch) === 'full' && (
                <div className="p-4 rounded-xl bg-amber-950/45 border border-amber-500/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-xs font-bold uppercase tracking-wide text-amber-300">
                      FULL MATCH ALERT · Ready to Start
                    </p>
                    <p className="text-sm text-white font-semibold">
                      {sequenceOverview.activeMatch.title} reached {sequenceOverview.activeMatch.slotsFilled}/{sequenceOverview.activeMatch.maxSlots} capacity!
                    </p>
                    <p className="text-xs text-amber-200/80">
                      Registration is automatically closed. Share Room ID &amp; Password, click Start Match (Live), and mark Completed after the match finishes.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void openMatchSubpanel('room', sequenceOverview.activeMatch!)}
                      className="min-h-[38px] px-3.5 rounded-xl bg-zinc-900 border border-zinc-700 text-xs font-semibold text-zinc-100 inline-flex items-center gap-1.5"
                    >
                      <KeyRound className="w-3.5 h-3.5 text-orange-400" />
                      Room ID/Pass
                    </button>
                    <button
                      type="button"
                      disabled={seqBusyId === sequenceOverview.activeMatch.id}
                      onClick={() =>
                        void handleSeqControl(
                          sequenceOverview.activeMatch!.id,
                          'start_match',
                          undefined,
                          `${sequenceOverview.activeMatch!.title} is now LIVE · ONGOING.`
                        )
                      }
                      className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-emerald-500 disabled:opacity-50"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Start Match (Live)
                    </button>
                  </div>
                </div>
              )}

            {sequenceOverview.pendingRecoveryMatch && (
              <div className="p-4 rounded-xl bg-red-950/40 border border-red-600/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs font-bold uppercase tracking-wide text-red-300">
                    Cancelled Match Recovery Required
                  </p>
                  <p className="text-sm text-white font-semibold">
                    {sequenceOverview.pendingRecoveryMatch.title} ({sequenceOverview.pendingRecoveryMatch.matchType}) was cancelled.
                  </p>
                  <p className="text-xs text-red-200/80">
                    Queue is safely held (next match will NOT skip automatically). Choose how to resume the sequence:
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={seqBusyId === sequenceOverview.pendingRecoveryMatch.id}
                    onClick={() =>
                      void handleSeqControl(
                        sequenceOverview.pendingRecoveryMatch!.id,
                        'recover_recreate_slot',
                        undefined,
                        `Re-created ${sequenceOverview.pendingRecoveryMatch!.matchType} slot and opened registration.`
                      )
                    }
                    className="min-h-[38px] px-3.5 rounded-xl bg-orange-600 text-white text-xs font-semibold hover:bg-orange-500 disabled:opacity-50"
                  >
                    Re-create Same Mode Slot
                  </button>
                  <button
                    type="button"
                    disabled={seqBusyId === sequenceOverview.pendingRecoveryMatch.id}
                    onClick={() =>
                      void handleSeqControl(
                        sequenceOverview.pendingRecoveryMatch!.id,
                        'recover_unlock_next',
                        undefined,
                        `Unlocked next match after cancelled ${sequenceOverview.pendingRecoveryMatch!.title}.`
                      )
                    }
                    className="min-h-[38px] px-3.5 rounded-xl bg-zinc-900 border border-zinc-700 text-zinc-100 text-xs font-semibold hover:bg-zinc-800 disabled:opacity-50"
                  >
                    Unlock Next Match in Queue
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="p-4 rounded-xl bg-zinc-900/90 border border-zinc-800 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Active Match
                  </span>
                  {sequenceOverview.activeMatch && (
                    <span className="px-2 py-0.5 rounded bg-orange-500/15 border border-orange-500/40 text-orange-300 font-bold uppercase text-[10px]">
                      {getMatchDisplayStatus(sequenceOverview.activeMatch)}
                    </span>
                  )}
                </div>
                {sequenceOverview.activeMatch ? (
                  <>
                    <p className="text-sm font-bold text-white">
                      {sequenceOverview.activeMatch.title}
                    </p>
                    <p className="text-zinc-400">
                      Mode: <strong className="text-zinc-200">{sequenceOverview.activeMatch.matchType}</strong> · Joined:{' '}
                      <strong className="font-mono-num text-white">
                        {sequenceOverview.activeMatch.slotsFilled}/{sequenceOverview.activeMatch.maxSlots}
                      </strong>{' '}
                      · Available:{' '}
                      <strong className="font-mono-num text-emerald-400">
                        {Math.max(
                          0,
                          sequenceOverview.activeMatch.maxSlots - sequenceOverview.activeMatch.slotsFilled
                        )}
                      </strong>
                    </p>
                  </>
                ) : (
                  <p className="text-zinc-400">No active match right now.</p>
                )}
              </div>

              <div className="p-4 rounded-xl bg-zinc-900/90 border border-zinc-800 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Next Match in Queue
                  </span>
                  <span className="px-2 py-0.5 rounded bg-zinc-950 border border-zinc-700 text-zinc-300 font-bold uppercase text-[10px]">
                    Locked Until Completed
                  </span>
                </div>
                {sequenceOverview.nextMatch ? (
                  <>
                    <p className="text-sm font-bold text-white">
                      {sequenceOverview.nextMatch.title}
                    </p>
                    <p className="text-zinc-400">
                      Mode: <strong className="text-zinc-200">{sequenceOverview.nextMatch.matchType}</strong> · Entry:{' '}
                      <strong className="font-mono-num text-zinc-200">
                        ₹{sequenceOverview.nextMatch.entryFee}
                      </strong>
                      {sequenceOverview.nextMatch.cycleNumber
                        ? ` · Cycle ${sequenceOverview.nextMatch.cycleNumber}`
                        : ''}
                    </p>
                  </>
                ) : (
                  <p className="text-zinc-400">Next Solo → Duo → Squad cycle auto-generates upon completion.</p>
                )}
              </div>
            </div>
          </div>

          {/* Solo / Duo / Squad Mode Artwork Manager */}
          <div className="p-4 sm:p-5 rounded-2xl bg-[#141418] border border-zinc-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <ImagePlus className="w-5 h-5 text-orange-400" />
                <div>
                  <h3 className="font-display text-lg font-bold text-white">
                    Match Mode Artwork (Solo · Duo · Squad)
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Upload or update artwork for 1-player Solo, 2-player Duo, and 4-player Squad cards
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {(['Solo', 'Duo', 'Squad'] as const).map((mode) => {
                const charLabel =
                  mode === 'Solo' ? '1 Player' : mode === 'Duo' ? '2 Players' : '4 Players';
                const currentSrc = getMatchImage(mode, settings.modeArtwork);
                const hasOverride = Boolean(settings.modeArtwork?.[mode]);
                return (
                  <div
                    key={mode}
                    className="p-3.5 rounded-xl bg-zinc-900/90 border border-zinc-800 space-y-3"
                  >
                    <div className="relative aspect-[16/9] rounded-lg overflow-hidden bg-zinc-950 border border-zinc-800">
                      <img
                        src={currentSrc}
                        alt={`${mode} mode artwork`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover object-top"
                      />
                      <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-black/75 text-[11px] font-semibold text-white">
                        {mode} · {charLabel}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <label className="flex-1 min-h-[38px] px-3 rounded-lg bg-gradient-to-r from-red-600 to-orange-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:opacity-95">
                        <Upload className="w-3.5 h-3.5" />
                        Upload {mode} Art
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (!file) return;
                            try {
                              const dataUrl = await compressArtworkFile(file);
                              await saveModeArtwork(mode, dataUrl);
                              await refreshSettings();
                              notifyToast(`${mode} (${charLabel}) artwork updated.`);
                            } catch (err) {
                              notifyError(err, 'Could not process uploaded artwork.');
                            }
                          }}
                        />
                      </label>

                      {hasOverride && (
                        <button
                          type="button"
                          onClick={async () => {
                            await saveModeArtwork(mode, null);
                            await refreshSettings();
                            notifyToast(`${mode} artwork reset to default Free Fire India art.`);
                          }}
                          className="min-h-[38px] px-2.5 rounded-lg bg-zinc-800 text-zinc-300 text-xs font-medium hover:text-white"
                        >
                          Reset
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <input
                        type="url"
                        value={artworkUrlDrafts[mode]}
                        onChange={(e) =>
                          setArtworkUrlDrafts((prev) => ({ ...prev, [mode]: e.target.value }))
                        }
                        placeholder={`Or paste ${mode} image URL...`}
                        className="flex-1 min-h-[36px] px-2.5 bg-[#141418] border border-zinc-800 rounded-lg text-[11px] text-white"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          await saveModeArtwork(mode, artworkUrlDrafts[mode] || null);
                          await refreshSettings();
                          notifyToast(`${mode} artwork URL saved.`);
                        }}
                        className="min-h-[36px] px-2.5 rounded-lg bg-zinc-800 border border-zinc-700 text-[11px] font-semibold text-zinc-200 hover:bg-zinc-700"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-3">
            {matches.map((m) => {
              const collected = m.totalCollected ?? m.slotsFilled * m.entryFee;
              const payout = m.totalPayout || 0;
              const thumbSrc = getMatchImage(m.matchType, settings.modeArtwork, m.customImageUrl);
              const t1 = m.fixedPrizes?.[1] ?? 0;
              const t2 = m.fixedPrizes?.[2] ?? 0;
              const t3 = m.fixedPrizes?.[3] ?? 0;
              const regState = getMatchRegistrationState(m);
              const displayStatus = getMatchDisplayStatus(m);
              const extraInfo = isInExtraJoiningWindow(m);
              const capVal = capacityDrafts[m.id] ?? String(m.maxSlots);
              const isBusy = seqBusyId === m.id;
              return (
                <div
                  key={m.id}
                  className={`p-4 rounded-2xl bg-[#141418] border space-y-3 ${
                    displayStatus === 'ongoing'
                      ? 'border-emerald-400/70'
                      : regState === 'open'
                      ? 'border-emerald-600/50'
                      : 'border-zinc-800'
                  }`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="flex items-start gap-3.5 min-w-0">
                      <img
                        src={thumbSrc}
                        alt={`${m.matchType} preview`}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          e.currentTarget.src = getDefaultModeImage(m.matchType);
                        }}
                        className="w-20 h-14 rounded-xl object-cover object-top border border-zinc-800 shrink-0 hidden sm:block"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border ${
                              displayStatus === 'ongoing'
                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50'
                                : regState === 'open'
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                                : regState === 'locked'
                                ? 'bg-zinc-900 text-zinc-400 border-zinc-700'
                                : regState === 'full' || regState === 'paused'
                                ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                                : regState === 'cancelled' || regState === 'closed'
                                ? 'bg-red-500/15 text-red-300 border-red-500/40'
                                : 'bg-zinc-800 text-zinc-300 border-zinc-700'
                            }`}
                          >
                            {displayStatus === 'ongoing' && <Radio className="w-3 h-3 animate-pulse" />}
                            {displayStatus === 'ongoing'
                              ? 'LIVE · ONGOING'
                              : regState === 'open' && (extraInfo.activeInWindow || extraInfo.pastStartExtended)
                              ? 'OPEN (+10m EXTRA)'
                              : regState}
                          </span>
                          <p className="text-xs text-orange-400 font-medium">
                            {m.matchType} ·{' '}
                            {m.rewardType === 'per_kill' ? 'Per Kill Match' : 'Top 1 / 2 / 3 Match'} ·{' '}
                            {m.mapName}
                            {m.hasRoomCredentials ? ' · Room Published' : ''}
                          </p>
                        </div>
                        <h3 className="font-display text-xl font-bold text-white truncate mt-0.5">
                          {m.title}
                        </h3>
                        <p className="text-xs text-zinc-400">
                          {formatIstDateTime(m.scheduledAt.toDate())} · Entry: ₹{m.entryFee}
                          {m.matchType !== 'Solo' ? '/player' : ''} ·{' '}
                          {m.rewardType === 'per_kill'
                            ? `Per Kill: ₹${m.perKillReward}/kill`
                            : `🥇 ₹${t1} · 🥈 ₹${t2} · 🥉 ₹${t3}`}{' '}
                          · Slots: {m.slotsFilled}/{m.maxSlots}
                        </p>
                        <p className="text-xs text-zinc-500 mt-1">
                          Collected: <span className="text-emerald-400 font-semibold">₹{collected}</span> ·
                          Payouts: <span className="text-orange-400 font-semibold">₹{payout}</span>
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        onClick={() => void openMatchSubpanel('players', m)}
                        className="min-h-[38px] px-3 bg-zinc-900 border border-zinc-700 rounded-xl text-xs text-zinc-200 inline-flex items-center gap-1.5"
                      >
                        <Users className="w-3.5 h-3.5" />
                        View Joined Players ({m.slotsFilled})
                      </button>
                      <button
                        onClick={() => void openMatchSubpanel('room', m)}
                        className="min-h-[38px] px-3 bg-zinc-900 border border-zinc-700 rounded-xl text-xs text-zinc-200 inline-flex items-center gap-1.5"
                      >
                        <KeyRound className="w-3.5 h-3.5 text-orange-400" />
                        Room ID/Pass
                      </button>
                      {m.status !== 'completed' && m.status !== 'cancelled' && (
                        <>
                          <button
                            onClick={() => void openMatchSubpanel('results', m)}
                            className="min-h-[38px] px-3 bg-emerald-600/20 border border-emerald-600/50 rounded-xl text-xs text-emerald-300 inline-flex items-center gap-1.5"
                          >
                            <Trophy className="w-3.5 h-3.5" />
                            {m.rewardType === 'per_kill' ? 'Verify Kills & Pay' : 'Publish Ranks & Pay'}
                          </button>
                          <button
                            onClick={() => void handleCancelMatch(m)}
                            className="min-h-[38px] px-3 bg-red-600/20 border border-red-600/50 rounded-xl text-xs text-red-300"
                          >
                            Cancel &amp; Refund
                          </button>
                        </>
                      )}
                      <button
                        onClick={() => openEditMatch(m)}
                        className="min-h-[38px] px-3 bg-zinc-900 border border-zinc-700 rounded-xl text-xs text-zinc-200 inline-flex items-center gap-1"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit
                      </button>
                      <button
                        onClick={async () => {
                          await adminDeleteMatch(m.id);
                          await onReloadMatches();
                          notifyToast('Match deleted.');
                        }}
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center bg-zinc-900 border border-zinc-800 rounded-xl text-zinc-400 hover:text-red-400"
                        aria-label="Delete match"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Sequential Unlock & Capacity Controls Bar */}
                  {m.status === 'cancelled' && m.recoveryResolved !== true ? (
                    <div className="pt-3 border-t border-red-800/40 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-red-300 font-semibold">
                        Cancelled match holding queue — choose admin recovery action:
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void handleSeqControl(
                              m.id,
                              'recover_recreate_slot',
                              undefined,
                              `Re-created ${m.matchType} slot and opened registration.`
                            )
                          }
                          className="min-h-[34px] px-3 rounded-lg bg-orange-600 text-white text-[11px] font-semibold hover:bg-orange-500 disabled:opacity-40"
                        >
                          Re-create Same Mode Slot
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void handleSeqControl(
                              m.id,
                              'recover_unlock_next',
                              undefined,
                              `Unlocked next match in sequence after ${m.title}.`
                            )
                          }
                          className="min-h-[34px] px-3 rounded-lg bg-zinc-800 border border-zinc-700 text-zinc-200 text-[11px] font-semibold hover:bg-zinc-700 disabled:opacity-40"
                        >
                          Unlock Next Match
                        </button>
                      </div>
                    </div>
                  ) : (
                    m.status !== 'cancelled' && (
                      <div className="pt-3 border-t border-zinc-800/80 flex flex-wrap items-center justify-between gap-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {m.status !== 'completed' && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy || m.status === 'live' || regState === 'open' || m.slotsFilled >= m.maxSlots}
                                onClick={() =>
                                  void handleSeqControl(
                                    m.id,
                                    'open_registration',
                                    undefined,
                                    `Opened registration for ${m.title}.`
                                  )
                                }
                                className="min-h-[34px] px-2.5 rounded-lg bg-emerald-600/20 border border-emerald-600/40 text-emerald-300 text-[11px] font-semibold disabled:opacity-40"
                              >
                                Open Registration
                              </button>
                              <button
                                type="button"
                                disabled={isBusy || m.status === 'live'}
                                onClick={() =>
                                  void handleSeqControl(
                                    m.id,
                                    'start_match',
                                    undefined,
                                    `${m.title} is now LIVE · ONGOING.`
                                  )
                                }
                                className="min-h-[34px] px-2.5 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-40"
                              >
                                <Play className="w-3 h-3" />
                                Start Match (Live)
                              </button>
                              <button
                                type="button"
                                disabled={isBusy || regState === 'paused'}
                                onClick={() =>
                                  void handleSeqControl(
                                    m.id,
                                    'pause_registration',
                                    undefined,
                                    `Paused registration for ${m.title}.`
                                  )
                                }
                                className="min-h-[34px] px-2.5 rounded-lg bg-amber-600/20 border border-amber-600/40 text-amber-300 text-[11px] font-semibold disabled:opacity-40"
                              >
                                Pause Registration
                              </button>
                              <button
                                type="button"
                                disabled={isBusy || regState === 'closed'}
                                onClick={() =>
                                  void handleSeqControl(
                                    m.id,
                                    'close_registration',
                                    undefined,
                                    `Closed registration for ${m.title}.`
                                  )
                                }
                                className="min-h-[34px] px-2.5 rounded-lg bg-red-600/20 border border-red-600/40 text-red-300 text-[11px] font-semibold disabled:opacity-40"
                              >
                                Close Registration
                              </button>
                              <button
                                type="button"
                                disabled={isBusy || regState === 'full'}
                                onClick={() =>
                                  void handleSeqControl(
                                    m.id,
                                    'mark_full',
                                    undefined,
                                    `${m.title} marked FULL. Next match stays locked until Completed.`
                                  )
                                }
                                className="min-h-[34px] px-2.5 rounded-lg bg-zinc-800 border border-zinc-700 text-zinc-200 text-[11px] font-semibold disabled:opacity-40"
                              >
                                Mark Match Full
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void handleSeqControl(
                                    m.id,
                                    'mark_completed',
                                    undefined,
                                    `${m.title} marked COMPLETED.`
                                  )
                                }
                                className="min-h-[34px] px-2.5 rounded-lg bg-zinc-800 border border-zinc-700 text-zinc-200 text-[11px] font-semibold disabled:opacity-40"
                              >
                                Mark Match Completed
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleSeqControl(
                                m.id,
                                'unlock_next',
                                undefined,
                                `Unlocked next eligible tournament after ${m.title}.`
                              )
                            }
                            className="min-h-[34px] px-2.5 rounded-lg bg-orange-500/20 border border-orange-500/40 text-orange-300 text-[11px] font-semibold disabled:opacity-40"
                          >
                            Unlock Next Match
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] text-zinc-400">Capacity:</span>
                          <input
                            type="number"
                            min={Math.max(2, m.slotsFilled)}
                            max={200}
                            value={capVal}
                            onChange={(e) =>
                              setCapacityDrafts((prev) => ({ ...prev, [m.id]: e.target.value }))
                            }
                            className="w-16 min-h-[32px] px-2 bg-zinc-900 border border-zinc-700 rounded-lg text-xs text-white font-mono-num"
                          />
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleSeqControl(
                                m.id,
                                'set_capacity',
                                { maxSlots: Number(capVal) || m.maxSlots },
                                `Updated capacity for ${m.title}.`
                              )
                            }
                            className="min-h-[32px] px-2.5 rounded-lg bg-zinc-800 border border-zinc-700 text-[11px] font-semibold text-zinc-200 hover:bg-zinc-700"
                          >
                            Set Player Capacity
                          </button>
                        </div>
                      </div>
                    )
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 12-MATCH IST TIMETABLE EDITOR */}
      {tab === 'timetable' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-bold text-white">
                JK ESPORTS – 12 Matches Timetable (IST)
              </h2>
              <p className="text-xs text-zinc-400">
                4 Solo, 4 Duo &amp; 4 Squad · Equal 90-min intervals · Max 60 min/match · 30-min rest gap · Finish before/at 11:00 PM IST
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const base = timetableDraft[0]?.startMinutesIst ?? 360;
                  setTimetableDraft((prev) =>
                    prev.map((s, idx) => {
                      const start = base + idx * 90;
                      const maxDur = idx === prev.length - 1 ? Math.min(s.durationMinutes, 1380 - start) : s.durationMinutes;
                      return {
                        ...s,
                        startMinutesIst: start,
                        durationMinutes: Math.max(15, Math.min(60, maxDur)),
                      };
                    })
                  );
                }}
                className="min-h-[40px] px-3.5 bg-zinc-900 border border-zinc-700 text-xs font-semibold text-zinc-200 rounded-xl hover:bg-zinc-800"
              >
                Auto-Space 90m from Match 1
              </button>
              <button
                type="button"
                onClick={() => setTimetableDraft(DEFAULT_TIMETABLE_SLOTS.map((s) => ({ ...s })))}
                className="min-h-[40px] px-3.5 bg-zinc-900 border border-zinc-700 text-xs font-semibold text-zinc-200 rounded-xl inline-flex items-center gap-1.5 hover:bg-zinc-800"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Official (6 AM – 11 PM)
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await adminSaveTimetable(timetableDraft);
                    await onReloadMatches();
                    notifyToast('12-Match IST Timetable saved and synced across matches.');
                  } catch (err) {
                    notifyError(err, 'Invalid timetable configuration.');
                  }
                }}
                className="min-h-[40px] px-5 bg-gradient-to-r from-red-600 to-orange-500 text-white text-xs font-semibold rounded-xl"
              >
                Save Timetable
              </button>
            </div>
          </div>

          {(() => {
            const errMsg = validateTimetableSlots(timetableDraft);
            return errMsg ? (
              <div className="p-3.5 rounded-xl bg-amber-950/50 border border-amber-700/60 text-xs text-amber-200">
                Rule Check: {errMsg}
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-emerald-950/40 border border-emerald-700/50 text-xs text-emerald-200">
                All timetable rules satisfied: 4 Solo · 4 Duo · 4 Squad · 90-min start intervals · Max 60-min duration · 30-min rest gap · Finishes by 11:00 PM IST.
              </div>
            );
          })()}

          <div className="space-y-2.5">
            {timetableDraft.map((slot, idx) => {
              const endMin = slot.startMinutesIst + slot.durationMinutes;
              return (
                <div
                  key={slot.slotNumber}
                  className="p-4 rounded-2xl bg-[#141418] border border-zinc-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-center"
                >
                  <div>
                    <p className="font-display text-base font-bold text-white">
                      Match {slot.slotNumber}
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      {formatMinutesAsIst12h(slot.startMinutesIst)} – {formatMinutesAsIst12h(endMin)}
                    </p>
                  </div>

                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">Mode</label>
                    <select
                      value={slot.matchType}
                      onChange={(e) => {
                        const nextMode = e.target.value as MatchType;
                        setTimetableDraft((prev) =>
                          prev.map((row, rIdx) =>
                            rIdx === idx ? { ...row, matchType: nextMode } : row
                          )
                        );
                      }}
                      className="w-full min-h-[40px] px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white"
                    >
                      <option value="Solo">Solo</option>
                      <option value="Duo">Duo</option>
                      <option value="Squad">Squad</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">Start Time (IST)</label>
                    <input
                      type="time"
                      value={formatMinutesAsTimeInput(slot.startMinutesIst)}
                      onChange={(e) => {
                        const mins = parseTimeInputToMinutes(e.target.value);
                        if (!Number.isNaN(mins)) {
                          setTimetableDraft((prev) =>
                            prev.map((row, rIdx) =>
                              rIdx === idx ? { ...row, startMinutesIst: mins } : row
                            )
                          );
                        }
                      }}
                      className="w-full min-h-[40px] px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white font-mono-num"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">
                      Max Duration (min ≤ 60)
                    </label>
                    <input
                      type="number"
                      min={15}
                      max={60}
                      value={slot.durationMinutes}
                      onChange={(e) => {
                        const dur = Math.max(15, Math.min(60, Number(e.target.value) || 60));
                        setTimetableDraft((prev) =>
                          prev.map((row, rIdx) =>
                            rIdx === idx ? { ...row, durationMinutes: dur } : row
                          )
                        );
                      }}
                      className="w-full min-h-[40px] px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white font-mono-num"
                    />
                  </div>

                  <div className="text-xs text-zinc-400">
                    {idx < timetableDraft.length - 1 ? (
                      <span>
                        Break to Match {idx + 2}:{' '}
                        <span className="font-mono-num text-zinc-200 font-semibold">
                          {timetableDraft[idx + 1].startMinutesIst - endMin}m
                        </span>
                      </span>
                    ) : (
                      <span>Tournament closes at 11:00 PM IST</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* USERS MANAGER */}
      {tab === 'users' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-[#141418] border border-zinc-800">
            <div>
              <h2 className="font-display text-xl font-bold text-white">
                Registered Users ({users.length})
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Auto-syncs when players sign in or register with Google.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadAdminData()}
              disabled={loading}
              className="min-h-[40px] px-3.5 rounded-xl bg-zinc-900 border border-zinc-700 text-xs font-semibold text-zinc-100 inline-flex items-center gap-1.5 hover:bg-zinc-800 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              {loading ? 'Refreshing...' : 'Refresh Users'}
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 space-y-4">
              <div className="relative">
                <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search by Name, Google Email, UID, FF UID, or Mobile..."
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  className="w-full min-h-[44px] pl-10 pr-4 bg-[#141418] border border-zinc-800 rounded-xl text-sm text-white"
                />
              </div>

              {filteredUsers.length === 0 ? (
                <div className="p-8 rounded-2xl bg-[#141418] border border-zinc-800 text-center text-sm text-zinc-400">
                  {users.length === 0 ? 'No registered users found yet.' : 'No users match your search.'}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredUsers.map((u) => {
                    const regDate = u.createdAt?.toDate
                      ? formatIstDateTime(u.createdAt.toDate())
                      : '—';
                    return (
                      <button
                        key={u.uid}
                        onClick={() => void openUserDetail(u)}
                        className={`w-full text-left p-4 rounded-2xl border transition-colors flex items-start sm:items-center justify-between gap-3 ${
                          selectedUser?.uid === u.uid
                            ? 'bg-zinc-900 border-orange-500/60'
                            : 'bg-[#141418] border-zinc-800 hover:border-zinc-700'
                        }`}
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          {u.photoURL ? (
                            <img
                              src={u.photoURL}
                              alt={u.displayName}
                              referrerPolicy="no-referrer"
                              className="w-10 h-10 rounded-xl object-cover border border-zinc-700 shrink-0"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-xl bg-zinc-800 border border-zinc-700 text-zinc-200 font-display text-base font-bold flex items-center justify-center shrink-0">
                              {(u.displayName || u.email || 'P').charAt(0).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                              <p className="text-sm font-semibold text-white truncate">
                                {u.displayName || 'Player'}
                              </p>
                              <LevelBadge level={u.highestLevelUnlocked || u.playerLevel} size="xs" />
                              {u.isBanned ? (
                                <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-red-500/15 text-red-400 border border-red-500/30">
                                  Banned
                                </span>
                              ) : u.role === 'admin' ? (
                                <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-orange-500/15 text-orange-400 border border-orange-500/30">
                                  Admin
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                                  Active
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-zinc-300 truncate">
                              {u.email || 'No email'}
                            </p>
                            <p className="text-[11px] text-zinc-400 font-mono-num truncate">
                              UID: {u.uid} · FF UID: {u.ffUid || '—'} · Matches: {u.verifiedMatches || 0} · Kills: {u.verifiedKills || 0}
                            </p>
                            <p className="text-[11px] text-zinc-500">
                              Registered: {regDate}
                            </p>
                          </div>
                        </div>
                        <InrAmount
                          amount={u.walletBalance}
                          className="text-sm font-bold text-white shrink-0"
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="p-5 rounded-2xl bg-[#141418] border border-zinc-800 space-y-4 h-fit">
              {!selectedUser ? (
                <p className="text-sm text-zinc-500">
                  Select a player to inspect details, verify stats, adjust wallet, or moderate status.
                </p>
              ) : (
                <>
                  <div className="space-y-2">
                    <div className="flex items-center gap-3">
                      {selectedUser.photoURL ? (
                        <img
                          src={selectedUser.photoURL}
                          alt={selectedUser.displayName}
                          referrerPolicy="no-referrer"
                          className="w-11 h-11 rounded-xl object-cover border border-zinc-700 shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-xl bg-zinc-800 border border-zinc-700 text-zinc-200 font-display text-lg font-bold flex items-center justify-center shrink-0">
                          {(selectedUser.displayName || selectedUser.email || 'P').charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="font-display text-xl font-bold text-white truncate">
                            {selectedUser.displayName}
                          </h3>
                          <LevelBadge
                            level={selectedUser.highestLevelUnlocked || selectedUser.playerLevel}
                            size="xs"
                          />
                          {selectedUser.isBanned ? (
                            <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-red-500/15 text-red-400 border border-red-500/30">
                              Banned
                            </span>
                          ) : selectedUser.role === 'admin' ? (
                            <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-orange-500/15 text-orange-400 border border-orange-500/30">
                              Admin
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                              Active
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-zinc-300 truncate">
                          {selectedUser.email || selectedUser.mobileNumber || '—'}
                        </p>
                      </div>
                    </div>

                    <div className="p-3 rounded-xl bg-zinc-900/70 border border-zinc-800 space-y-1 text-[11px] text-zinc-400">
                      <p className="font-mono-num break-all">
                        <span className="text-zinc-500">UID:</span>{' '}
                        <span className="text-zinc-200">{selectedUser.uid}</span>
                      </p>
                      <p>
                        <span className="text-zinc-500">Registered:</span>{' '}
                        <span className="text-zinc-200">
                          {selectedUser.createdAt?.toDate
                            ? formatIstDateTime(selectedUser.createdAt.toDate())
                            : '—'}
                        </span>
                      </p>
                      <p className="font-mono-num">
                        <span className="text-zinc-500">FF UID:</span>{' '}
                        <span className="text-zinc-200">{selectedUser.ffUid || '—'}</span> ·{' '}
                        <span className="text-zinc-500">Mob:</span>{' '}
                        <span className="text-zinc-200">{selectedUser.mobileNumber || '—'}</span>
                      </p>
                      <p className="font-mono-num">
                        <span className="text-zinc-500">Verified Matches:</span>{' '}
                        <span className="text-amber-300 font-semibold">
                          {selectedUser.verifiedMatches || 0}
                        </span>{' '}
                        · <span className="text-zinc-500">Verified Kills:</span>{' '}
                        <span className="text-amber-300 font-semibold">
                          {selectedUser.verifiedKills || 0}
                        </span>
                      </p>
                      <p>
                        <span className="text-zinc-500">UPI:</span>{' '}
                        <span className="text-zinc-200">{selectedUser.upiId || 'Not set'}</span> ·{' '}
                        <span className="text-zinc-500">Balance:</span>{' '}
                        <InrAmount amount={selectedUser.walletBalance} className="text-white font-semibold" />
                      </p>
                    </div>
                  </div>

                  {/* Verify Matches & Kills (Monotonic Rank Progression) */}
                  <form onSubmit={handleVerifyUserStats} className="space-y-2.5 pt-3 border-t border-zinc-800">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-amber-300">
                        Verify Matches &amp; Kills (Rank Sync)
                      </p>
                      <select
                        value={statsMode}
                        onChange={(e) => setStatsMode(e.target.value as 'add' | 'set')}
                        className="px-2 py-1 rounded-lg bg-zinc-900 border border-zinc-800 text-[11px] text-zinc-200"
                      >
                        <option value="add">Add (+)</option>
                        <option value="set">Set Exact</option>
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-zinc-500 mb-1">Matches</label>
                        <input
                          type="number"
                          min={0}
                          value={statsMatches}
                          onChange={(e) => setStatsMatches(e.target.value)}
                          className="w-full min-h-[38px] px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white font-mono-num"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-zinc-500 mb-1">Kills</label>
                        <input
                          type="number"
                          min={0}
                          value={statsKills}
                          onChange={(e) => setStatsKills(e.target.value)}
                          className="w-full min-h-[38px] px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white font-mono-num"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      className="w-full min-h-[40px] bg-gradient-to-r from-amber-500 to-orange-500 text-zinc-950 text-xs font-bold rounded-xl"
                    >
                      Save Verified Stats
                    </button>
                  </form>

                <form onSubmit={handleAdjustWallet} className="space-y-2.5 pt-3 border-t border-zinc-800">
                  <p className="text-xs font-semibold text-zinc-200">Adjust Wallet Balance (₹)</p>
                  <input
                    type="number"
                    required
                    placeholder="+100 or -50"
                    value={adjustDelta}
                    onChange={(e) => setAdjustDelta(e.target.value)}
                    className="w-full min-h-[40px] px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white font-mono-num"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Reason (logged in ledger)"
                    value={adjustReason}
                    onChange={(e) => setAdjustReason(e.target.value)}
                    className="w-full min-h-[40px] px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white"
                  />
                  <button
                    type="submit"
                    className="w-full min-h-[40px] bg-orange-500 text-zinc-950 text-xs font-semibold rounded-xl"
                  >
                    Apply Adjustment
                  </button>
                </form>

                <div className="space-y-2.5 pt-3 border-t border-zinc-800">
                  <p className="text-xs font-semibold text-zinc-200">Account Moderation</p>
                  {!selectedUser.isBanned ? (
                    <>
                      <input
                        type="text"
                        placeholder="Ban reason"
                        value={banReasonInput}
                        onChange={(e) => setBanReasonInput(e.target.value)}
                        className="w-full min-h-[40px] px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white"
                      />
                      <button
                        onClick={() => void handleBanToggle(selectedUser, true)}
                        className="w-full min-h-[40px] bg-red-600 text-white text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-1.5"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        Ban Player
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={() => void handleBanToggle(selectedUser, false)}
                      className="w-full min-h-[40px] bg-emerald-600 text-white text-xs font-semibold rounded-xl"
                    >
                      Unban Player
                    </button>
                  )}
                </div>

                <div className="space-y-2 pt-3 border-t border-zinc-800">
                  <p className="text-xs font-semibold text-zinc-200">Profile Edit History</p>
                  {profileChanges.length === 0 ? (
                    <p className="text-xs text-zinc-500">No edits logged.</p>
                  ) : (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto">
                      {profileChanges.map((c) => (
                        <div key={c.id} className="text-[11px] text-zinc-400 bg-zinc-900 p-2 rounded-lg">
                          <span className="text-zinc-200 font-medium">{c.field}:</span>{' '}
                          {c.oldValue || 'empty'} → {c.newValue || 'empty'}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
        </div>
      )}

      {/* NOTIFICATIONS */}
      {tab === 'notifications' && (
        <form
          onSubmit={handleSendNotif}
          className="p-6 rounded-2xl bg-[#141418] border border-zinc-800 space-y-4 max-w-xl"
        >
          <h2 className="font-display text-2xl font-bold text-white">Send Notification</h2>
          <select
            value={notifTarget}
            onChange={(e) => setNotifTarget(e.target.value)}
            className="w-full min-h-[44px] px-3.5 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white"
          >
            <option value="ALL">All Players (Broadcast)</option>
            {users.map((u) => (
              <option key={u.uid} value={u.uid}>
                {u.displayName} ({u.ffUid || u.mobileNumber || u.uid.slice(0, 6)})
              </option>
            ))}
          </select>
          <select
            value={notifCategory}
            onChange={(e) => setNotifCategory(e.target.value as typeof notifCategory)}
            className="w-full min-h-[44px] px-3.5 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white"
          >
            <option value="match">Match Announcement</option>
            <option value="room">Room ID Update</option>
            <option value="wallet">Wallet / Payout</option>
            <option value="system">System Alert</option>
          </select>
          <input
            type="text"
            required
            value={notifTitle}
            onChange={(e) => setNotifTitle(e.target.value)}
            placeholder="Title"
            className="w-full min-h-[44px] px-3.5 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white"
          />
          <textarea
            required
            rows={3}
            value={notifMessage}
            onChange={(e) => setNotifMessage(e.target.value)}
            placeholder="Message..."
            className="w-full p-3.5 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white"
          />
          <button
            type="submit"
            className="min-h-[46px] px-6 bg-gradient-to-r from-red-600 to-orange-500 text-white text-sm font-semibold rounded-xl"
          >
            Send Notification
          </button>
        </form>
      )}

      {/* REPORTS */}
      {tab === 'reports' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-4 rounded-2xl bg-[#141418] border border-zinc-800">
              <p className="text-xs text-zinc-400">24h Approved Deposits</p>
              <p className="text-2xl font-bold text-emerald-400 mt-1">
                <InrAmount amount={dailyDepositsSum} />
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-[#141418] border border-zinc-800">
              <p className="text-xs text-zinc-400">7d Approved Deposits</p>
              <p className="text-2xl font-bold text-white mt-1">
                <InrAmount amount={weeklyDepositsSum} />
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-[#141418] border border-zinc-800">
              <p className="text-xs text-zinc-400">7d Paid Withdrawals</p>
              <p className="text-2xl font-bold text-orange-400 mt-1">
                <InrAmount amount={weeklyWithdrawalsSum} />
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-[#141418] border border-zinc-800">
              <p className="text-xs text-zinc-400">Total Slots Joined</p>
              <p className="font-mono-num text-2xl font-bold text-white mt-1">{totalSlotsJoined}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="p-5 rounded-2xl bg-[#141418] border border-zinc-800 space-y-3">
              <h2 className="font-display text-xl font-bold text-white">Top Winners</h2>
              {topWinners.map((u, idx) => (
                <div
                  key={u.uid}
                  className="py-2.5 border-b border-zinc-800/70 last:border-0 flex items-center justify-between text-sm"
                >
                  <span className="text-zinc-200">
                    #{idx + 1} · {u.displayName} ({u.ffUid || 'No UID'})
                  </span>
                  <InrAmount amount={u.totalWinnings} className="font-bold text-emerald-400" />
                </div>
              ))}
            </div>

            <div className="p-5 rounded-2xl bg-[#141418] border border-zinc-800 space-y-3">
              <h2 className="font-display text-xl font-bold text-white">
                Player Anti-Cheat Reports ({reports.length})
              </h2>
              {reports.length === 0 ? (
                <p className="text-sm text-zinc-500">No player reports submitted.</p>
              ) : (
                reports.map((r) => (
                  <div
                    key={r.id}
                    className="p-3.5 rounded-xl bg-zinc-900 border border-zinc-800 flex items-start justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-white">
                        Suspect UID: <span className="font-mono-num text-red-400">{r.reportedFfUid}</span> · By{' '}
                        {r.reporterName}
                      </p>
                      <p className="text-xs text-zinc-300">{r.reason}</p>
                    </div>
                    {r.status === 'open' ? (
                      <button
                        onClick={async () => {
                          await adminResolveReport(r.id);
                          await loadAdminData();
                          notifyToast('Report marked resolved.');
                        }}
                        className="min-h-[34px] px-3 bg-emerald-600 text-white text-[11px] font-semibold rounded-lg shrink-0"
                      >
                        Resolve
                      </button>
                    ) : (
                      <span className="text-[11px] text-zinc-500">Resolved</span>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-[#141418] border border-zinc-800 space-y-3">
            <h2 className="font-display text-xl font-bold text-white">
              Recent Ledger Activity ({transactions.length})
            </h2>
            <div className="divide-y divide-zinc-800 max-h-72 overflow-y-auto">
              {transactions.slice(0, 20).map((tx) => (
                <div key={tx.id} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-semibold text-white">{tx.userName}</span> ·{' '}
                    <span className="text-zinc-400">{tx.description}</span>
                  </div>
                  <InrAmount amount={tx.amount} className="font-bold text-zinc-200" />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* FULL SETTINGS */}
      {tab === 'settings' && (
        <form
          onSubmit={handleSaveSettings}
          className="p-6 rounded-2xl bg-[#141418] border border-zinc-800 space-y-5 max-w-3xl"
        >
          <h2 className="font-display text-2xl font-bold text-white">
            Platform &amp; Payment Settings
          </h2>

          <div className="p-4 rounded-xl bg-zinc-900 border border-zinc-800 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wider text-amber-400">
                  Active Deposit Method · Verified Razorpay Merchant QR &amp; Gmail Automation
                </p>
                <p className="text-xs text-zinc-300">
                  QR Status:{' '}
                  <span className="font-mono-num text-white font-bold">
                    {settings.qrDestinationVerified && settings.razorpayQrId
                      ? `Verified (${settings.razorpayQrId})`
                      : 'Paused — Verification Required'}
                  </span>
                </p>
                <p className="text-xs text-zinc-300">
                  Gmail Monitor ({GMAIL_MONITOR_EMAIL}):{' '}
                  <span
                    className={`font-semibold ${
                      pvState?.gmailConfig.connected ? 'text-emerald-300' : 'text-amber-300'
                    }`}
                  >
                    {pvState?.gmailConfig.connected
                      ? `Connected (${pvState.gmailConfig.connectedEmail || GMAIL_MONITOR_EMAIL})`
                      : `Disconnected (${pvState?.gmailConfig.syncStatus || 'disconnected'})`}
                  </span>{' '}
                  · Mode:{' '}
                  <span className="font-semibold text-white">
                    {pvState?.gmailConfig.mode === 'automatic_credit'
                      ? 'Automatic Credit'
                      : 'Monitoring Only'}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTab('verification')}
                className="min-h-[40px] px-4 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-semibold hover:bg-amber-500/25 shrink-0"
              >
                Manage QR &amp; Gmail Sync
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={pvBusy}
                onClick={() => void handleConnectGmailMonitor()}
                className="min-h-[38px] px-3.5 rounded-xl bg-gradient-to-r from-red-600 to-orange-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                <Link2 className="w-3.5 h-3.5" />
                {pvState?.gmailConfig.connected ? 'Reconnect Gmail' : 'Connect Gmail'}
              </button>
              <button
                type="button"
                disabled={pvBusy || !pvState?.gmailConfig.connected}
                onClick={() => void handleSyncGmailNow()}
                className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${pvBusy ? 'animate-spin' : ''}`} />
                Sync Now
              </button>
              {pvState?.gmailConfig.connected && (
                <button
                  type="button"
                  disabled={pvBusy}
                  onClick={() => void handleDisconnectGmailMonitor()}
                  className="min-h-[38px] px-3.5 rounded-xl bg-zinc-950 border border-zinc-700 text-zinc-200 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <Unlink className="w-3.5 h-3.5" />
                  Disconnect Gmail
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Minimum Deposit (₹)</label>
              <input
                type="number"
                required
                value={sMinDep}
                onChange={(e) => setSMinDep(e.target.value)}
                className="w-full min-h-[42px] px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Minimum Withdrawal (₹)</label>
              <input
                type="number"
                required
                value={sMinWd}
                onChange={(e) => setSMinWd(e.target.value)}
                className="w-full min-h-[42px] px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">WhatsApp Support URL</label>
              <input
                type="url"
                value={sWhatsapp}
                onChange={(e) => setSWhatsapp(e.target.value)}
                className="w-full min-h-[42px] px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Telegram Channel URL</label>
              <input
                type="url"
                value={sTelegram}
                onChange={(e) => setSTelegram(e.target.value)}
                className="w-full min-h-[42px] px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white"
              />
            </div>
          </div>

          <input
            type="text"
            value={sHeroNotice}
            onChange={(e) => setSHeroNotice(e.target.value)}
            placeholder="Hero Banner Notice"
            className="w-full min-h-[42px] px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white"
          />

          <input
            type="text"
            value={sSchedule}
            onChange={(e) => setSSchedule(e.target.value)}
            placeholder="Daily Schedule Defaults Note"
            className="w-full min-h-[42px] px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white"
          />

          <input
            type="text"
            value={sTemplates}
            onChange={(e) => setSTemplates(e.target.value)}
            placeholder="Prize Templates"
            className="w-full min-h-[42px] px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white"
          />

          <textarea
            rows={5}
            value={sRules}
            onChange={(e) => setSRules(e.target.value)}
            className="w-full p-3 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white"
          />

          <button
            type="submit"
            className="min-h-[46px] px-6 bg-gradient-to-r from-red-600 to-orange-500 text-white text-sm font-semibold rounded-xl"
          >
            Save Platform Settings
          </button>
        </form>
      )}

      {/* REFERRALS & ANTI-FRAUD MANAGER */}
      {tab === 'referrals' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="p-4 rounded-2xl bg-[#141418] border border-zinc-800">
              <p className="text-xs text-zinc-400">Total Referrals</p>
              <p className="font-mono-num text-2xl font-bold text-white mt-1">
                {referralsList.length}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-[#141418] border border-zinc-800">
              <p className="text-xs text-emerald-300">Credited (₹50)</p>
              <p className="font-mono-num text-2xl font-bold text-emerald-400 mt-1">
                {referralsList.filter((r) => r.status === 'credited').length}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-[#141418] border border-zinc-800">
              <p className="text-xs text-zinc-400">Pending Qualification</p>
              <p className="font-mono-num text-2xl font-bold text-orange-400 mt-1">
                {referralsList.filter((r) => r.status === 'pending').length}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-[#141418] border border-amber-700/40">
              <p className="text-xs text-amber-300">Flagged for Review</p>
              <p className="font-mono-num text-2xl font-bold text-amber-400 mt-1">
                {flaggedReferralsCount}
              </p>
            </div>
          </div>

          {referralsList.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[#141418] border border-zinc-800 text-center text-sm text-zinc-400">
              No referral links recorded yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {referralsList.map((r) => {
                const referrer = users.find((u) => u.uid === r.referrerUid);
                return (
                  <div
                    key={r.id}
                    className="p-4 rounded-2xl bg-[#141418] border border-zinc-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-white">
                          {referrer?.displayName || r.referrerUid.slice(0, 8)} → {r.referredName}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase border ${
                            r.status === 'credited'
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              : r.status === 'flagged'
                              ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                              : r.status === 'revoked'
                              ? 'bg-red-500/15 text-red-300 border-red-500/40'
                              : 'bg-zinc-800 text-zinc-300 border-zinc-700'
                          }`}
                        >
                          {r.status}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-400 font-mono-num">
                        Deposited: ₹{r.depositedAmount} / ₹250 · Matches Joined: {r.matchesJoined} / 4
                        {r.flagReason ? ` · Alert: ${r.flagReason}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {r.status !== 'credited' && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await adminActionReferral(r.id, 'credit');
                              await loadAdminData();
                              notifyToast('Referral ₹50 bonus credited.');
                            } catch (err) {
                              notifyError(err);
                            }
                          }}
                          className="min-h-[38px] px-3 bg-emerald-600 text-white text-xs font-semibold rounded-xl"
                        >
                          Approve Credit ₹{r.rewardAmount}
                        </button>
                      )}
                      {r.status === 'flagged' && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await adminActionReferral(r.id, 'clear_flag');
                              await loadAdminData();
                              notifyToast('Referral flag cleared.');
                            } catch (err) {
                              notifyError(err);
                            }
                          }}
                          className="min-h-[38px] px-3 bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-semibold rounded-xl"
                        >
                          Clear Flag
                        </button>
                      )}
                      {r.status !== 'revoked' && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await adminActionReferral(r.id, 'revoke');
                              await loadAdminData();
                              notifyToast('Referral bonus revoked.');
                            } catch (err) {
                              notifyError(err);
                            }
                          }}
                          className="min-h-[38px] px-3 bg-red-600/20 border border-red-600/40 text-red-300 text-xs font-semibold rounded-xl"
                        >
                          Revoke
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 3-MONTH GAMING PHONE CHAMPIONSHIP ADMIN CONTROLS */}
      {tab === 'championship' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <form
              onSubmit={handleSaveChampionship}
              className="lg:col-span-7 p-5 rounded-2xl bg-[#141418] border border-zinc-800 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-2xl font-bold text-white">
                  3-Month Gaming Phone Championship
                </h2>
                {champState && (
                  <span className="text-xs font-mono-num text-amber-400">
                    {champState.daysRemaining}d remaining
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs text-zinc-400 mb-1">Season Title</label>
                  <input
                    type="text"
                    required
                    value={champTitle}
                    onChange={(e) => setChampTitle(e.target.value)}
                    className="w-full min-h-[42px] px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Gaming Phone Model / Prize</label>
                  <input
                    type="text"
                    required
                    value={champPrizeName}
                    onChange={(e) => setChampPrizeName(e.target.value)}
                    className="w-full min-h-[42px] px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Estimated Value (₹)</label>
                  <input
                    type="number"
                    required
                    min={1000}
                    value={champPrizeVal}
                    onChange={(e) => setChampPrizeVal(e.target.value)}
                    className="w-full min-h-[42px] px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white font-mono-num"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs text-zinc-400 mb-1">Prize Highlights / Specs</label>
                  <input
                    type="text"
                    value={champPrizeSpecs}
                    onChange={(e) => setChampPrizeSpecs(e.target.value)}
                    className="w-full min-h-[42px] px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Season Start Date (IST)</label>
                  <input
                    type="date"
                    value={champStartDate}
                    onChange={(e) => setChampStartDate(e.target.value)}
                    className="w-full min-h-[42px] px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Season End Date (IST)</label>
                  <input
                    type="date"
                    value={champEndDate}
                    onChange={(e) => setChampEndDate(e.target.value)}
                    className="w-full min-h-[42px] px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-zinc-200">
                <input
                  type="checkbox"
                  checked={champFrozen}
                  onChange={(e) => setChampFrozen(e.target.checked)}
                  className="w-4 h-4 accent-amber-500"
                />
                Freeze Season Standings (end-of-season fair-play audit lock)
              </label>

              <button
                type="submit"
                className="min-h-[44px] px-5 bg-gradient-to-r from-amber-500 to-orange-500 text-zinc-950 font-bold text-xs rounded-xl"
              >
                Save Championship Config
              </button>
            </form>

            <div className="lg:col-span-5 p-5 rounded-2xl jk-card-gold space-y-4">
              <div className="aspect-[16/9] rounded-xl overflow-hidden border border-amber-500/35">
                <img
                  src={championshipPhoneImg}
                  alt={champPrizeName || 'Gaming Smartphone Prize'}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-amber-400">
                  Final Winner Verification
                </p>
                {champState?.config.winnerVerified && champState.config.winnerName ? (
                  <div className="p-3 rounded-xl bg-emerald-950/50 border border-emerald-600/50 text-xs text-emerald-200">
                    Verified Winner: <strong>{champState.config.winnerName}</strong>
                  </div>
                ) : (
                  <p className="text-xs text-zinc-300">
                    Select #1 audited contender and verify to lock &amp; broadcast the Gaming Phone winner.
                  </p>
                )}
                <select
                  value={champWinnerUid}
                  onChange={(e) => setChampWinnerUid(e.target.value)}
                  className="w-full min-h-[42px] px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white"
                >
                  <option value="">Auto-Select #1 Standings Leader</option>
                  {(champState?.standings || []).map((s) => (
                    <option key={s.uid} value={s.uid}>
                      #{s.rank} · {s.displayName} ({s.verifiedKills} kills / {s.verifiedMatches} matches)
                    </option>
                  ))}
                </select>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleVerifyChampionshipWinner()}
                    className="flex-1 min-h-[42px] px-4 bg-emerald-600 text-white font-semibold text-xs rounded-xl"
                  >
                    Freeze &amp; Verify Winner
                  </button>
                  {champState?.config.winnerVerified && (
                    <button
                      type="button"
                      onClick={async () => {
                        await adminUpdateChampionshipConfig({ resetWinner: true, isFrozen: false });
                        await loadAdminData();
                        notifyToast('Winner verification reset.');
                      }}
                      className="min-h-[42px] px-3 bg-zinc-800 text-zinc-200 text-xs font-semibold rounded-xl"
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Live Standings with Anomaly Flags */}
          <div className="p-5 rounded-2xl bg-[#141418] border border-zinc-800 space-y-3">
            <h3 className="font-display text-xl font-bold text-white">
              Seasonal Standings &amp; Anomaly Audit
            </h3>
            {!champState || champState.standings.length === 0 ? (
              <p className="text-xs text-zinc-500">No verified match statistics recorded yet.</p>
            ) : (
              <div className="space-y-2">
                {champState.standings.slice(0, 20).map((s) => (
                  <div
                    key={s.uid}
                    className="p-3 rounded-xl bg-zinc-900 border border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="font-display font-bold text-amber-400">#{s.rank}</span>
                      <span className="font-semibold text-white">{s.displayName}</span>
                      <LevelBadge level={s.playerLevel} size="xs" />
                      {s.anomalyFlag && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-bold">
                          <AlertTriangle className="w-3 h-3" />
                          Anomaly Flagged
                        </span>
                      )}
                    </div>
                    <span className="font-mono-num text-zinc-300">
                      {s.verifiedKills} kills · {s.verifiedMatches} matches
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECURITY ALERTS & IMMUTABLE AUDIT LOGS */}
      {tab === 'security' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="p-5 rounded-2xl bg-[#141418] border border-zinc-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-xl font-bold text-white">
                Security &amp; Fraud Alerts ({unresolvedAlertsCount} open)
              </h2>
            </div>
            {fraudAlerts.length === 0 ? (
              <p className="text-xs text-zinc-500">No security anomalies flagged.</p>
            ) : (
              <div className="space-y-2.5 max-h-[520px] overflow-y-auto">
                {fraudAlerts.map((a) => (
                  <div
                    key={a.id}
                    className={`p-3.5 rounded-xl border space-y-2 text-xs ${
                      a.resolved
                        ? 'bg-zinc-900/50 border-zinc-800 opacity-70'
                        : 'bg-zinc-900 border-amber-600/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-bold uppercase">
                        {a.severity} · {a.type}
                      </span>
                      <span className="text-[11px] text-zinc-500">
                        {formatIstDateTime(new Date(a.createdAtMs))}
                      </span>
                    </div>
                    <p className="text-white font-semibold">{a.userName || a.uid || 'System'}</p>
                    <p className="text-zinc-300">{a.message}</p>
                    {!a.resolved ? (
                      <button
                        type="button"
                        onClick={async () => {
                          await adminResolveFraudAlert(a.id);
                          await loadAdminData();
                          notifyToast('Security alert marked resolved.');
                        }}
                        className="min-h-[34px] px-3 bg-emerald-600 text-white text-[11px] font-semibold rounded-lg"
                      >
                        Mark Resolved
                      </button>
                    ) : (
                      <span className="text-[11px] text-emerald-400">Resolved</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="p-5 rounded-2xl bg-[#141418] border border-zinc-800 space-y-3">
            <div className="flex items-center gap-2">
              <ScrollText className="w-4 h-4 text-orange-400" />
              <h2 className="font-display text-xl font-bold text-white">
                Immutable Admin Audit Trail ({auditLogs.length})
              </h2>
            </div>
            {auditLogs.length === 0 ? (
              <p className="text-xs text-zinc-500">No admin audit actions logged yet.</p>
            ) : (
              <div className="space-y-2 max-h-[520px] overflow-y-auto">
                {auditLogs.map((l) => (
                  <div
                    key={l.id}
                    className="p-3 rounded-xl bg-zinc-900 border border-zinc-800 space-y-1 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-num font-bold text-orange-400">{l.action}</span>
                      <span className="text-[11px] text-zinc-500">
                        {formatIstDateTime(new Date(l.createdAtMs))}
                      </span>
                    </div>
                    <p className="text-zinc-300">{l.details}</p>
                    <p className="text-[10px] text-zinc-500 font-mono-num">
                      Actor: {l.actorUid} ({l.actorRole}){l.targetId ? ` · Target: ${l.targetId}` : ''}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* REJECT REASON MODAL */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmReject}
            className="max-w-md w-full bg-[#141418] border border-zinc-800 rounded-2xl p-5 space-y-4"
          >
            <h3 className="font-display text-xl font-bold text-white">
              Reject {rejectTarget.kind === 'deposit' ? 'Deposit' : 'Withdrawal'}
            </h3>
            <input
              type="text"
              required
              placeholder="Reason shown to player..."
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              className="w-full min-h-[44px] px-3.5 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="min-h-[42px] px-4 bg-zinc-800 text-zinc-200 text-xs font-semibold rounded-xl"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[42px] px-4 bg-red-600 text-white text-xs font-semibold rounded-xl"
              >
                Confirm Reject
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CREATE / EDIT MATCH MODAL */}
      {matchFormOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveMatch}
            className="max-w-lg w-full bg-[#141418] border border-zinc-800 rounded-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-bold text-white">
                {editingMatchId ? 'Edit Match' : 'Create Tournament Match'}
              </h3>
              <button type="button" onClick={() => setMatchFormOpen(false)} className="text-zinc-400">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMGroup('burmunda_classic');
                  const presetFee: BurmundaEntryFee = Number(mEntryFee) === 60 ? 60 : 30;
                  applyBurmundaPresetToForm(mType, mRewardType, presetFee, Boolean(editingMatchId));
                }}
                className={`min-h-[40px] rounded-xl text-xs font-semibold border ${
                  mGroup === 'burmunda_classic'
                    ? 'bg-gradient-to-r from-red-600 to-orange-500 text-white border-transparent'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-300'
                }`}
              >
                Burmunda Classic Official
              </button>
              <button
                type="button"
                onClick={() => setMGroup('other')}
                className={`min-h-[40px] rounded-xl text-xs font-semibold border ${
                  mGroup === 'other'
                    ? 'bg-zinc-100 text-zinc-950 border-zinc-100'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-300'
                }`}
              >
                Other Tournament
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs text-zinc-400 mb-1">Match Title</label>
                <input
                  type="text"
                  required
                  value={mTitle}
                  onChange={(e) => setMTitle(e.target.value)}
                  className="w-full min-h-[42px] px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1">Mode</label>
                <select
                  value={mType}
                  onChange={(e) => {
                    const t = e.target.value as MatchType;
                    setMType(t);
                    if (!editingMatchId) {
                      setMMaxSlots(String(SLOT_DEFAULTS[t]));
                    }
                  }}
                  className="w-full min-h-[42px] px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white"
                >
                  <option value="Solo">Solo (1 player character)</option>
                  <option value="Duo">Duo (2 player characters)</option>
                  <option value="Squad">Squad (4 player characters)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1">Prize Format</label>
                <select
                  value={mRewardType}
                  onChange={(e) => {
                    const rt = e.target.value as RewardType;
                    setMRewardType(rt);
                  }}
                  className="w-full min-h-[42px] px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white"
                >
                  <option value="top_prize">TYPE A · Position-Based (Top 1, 2 &amp; 3)</option>
                  <option value="per_kill">TYPE B · Per-Kill Reward</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1">Map</label>
                <input
                  type="text"
                  required
                  value={mMap}
                  onChange={(e) => setMMap(e.target.value)}
                  className="w-full min-h-[42px] px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1">Max Slots</label>
                <input
                  type="number"
                  required
                  min={2}
                  max={100}
                  value={mMaxSlots}
                  onChange={(e) => setMMaxSlots(e.target.value)}
                  className="w-full min-h-[42px] px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white font-mono-num"
                />
              </div>

              {/* Entry Fee (Quick Presets + Custom Input) */}
              <div className="sm:col-span-2 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs text-zinc-400">
                    Entry Fee (₹) {mType !== 'Solo' ? 'per player' : ''}
                  </label>
                  <div className="flex items-center gap-1.5">
                    {([30, 60] as const).map((fee) => (
                      <button
                        key={fee}
                        type="button"
                        onClick={() => {
                          setMEntryFee(String(fee));
                          if (mGroup === 'burmunda_classic') {
                            applyBurmundaPresetToForm(mType, mRewardType, fee, true);
                          }
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                          Number(mEntryFee) === fee
                            ? 'bg-orange-500 text-zinc-950 border-orange-400'
                            : 'bg-zinc-900 border-zinc-800 text-zinc-300'
                        }`}
                      >
                        Preset ₹{fee}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="number"
                  required
                  min={0}
                  value={mEntryFee}
                  onChange={(e) => setMEntryFee(e.target.value)}
                  placeholder="Enter any entry fee (e.g. 30, 50, 60, 100)"
                  className="w-full min-h-[42px] px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white font-mono-num"
                />
              </div>

              {/* STRICTLY SEPARATED PRIZE CONFIG */}
              {mRewardType === 'per_kill' ? (
                <div className="sm:col-span-2 p-3.5 rounded-xl bg-orange-950/25 border border-orange-500/35 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-orange-300">
                      TYPE B · Per-Kill Reward (₹ per verified kill)
                    </label>
                    <div className="flex items-center gap-1.5">
                      {[20, 40].map((rate) => (
                        <button
                          key={rate}
                          type="button"
                          onClick={() => setMPerKillReward(String(rate))}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                            Number(mPerKillReward) === rate
                              ? 'bg-orange-500 text-zinc-950 border-orange-400'
                              : 'bg-zinc-900 border-zinc-800 text-zinc-300'
                          }`}
                        >
                          ₹{rate}/kill
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    type="number"
                    required
                    min={1}
                    value={mPerKillReward}
                    onChange={(e) => setMPerKillReward(e.target.value)}
                    placeholder="Custom per-kill reward (₹)"
                    className="w-full min-h-[42px] px-3 bg-zinc-900 border border-zinc-700 rounded-xl text-sm text-white font-mono-num"
                  />
                  <p className="text-[11px] text-zinc-400">
                    Top 1/2/3 rank prizes are disabled in Per-Kill mode. Player payout = Verified
                    Kills × ₹{Number(mPerKillReward) || 0}.
                  </p>
                </div>
              ) : (
                <div className="sm:col-span-2 p-3.5 rounded-xl bg-amber-950/20 border border-amber-500/35 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-amber-300">
                      TYPE A · Position Prizes (Top 1, Top 2 &amp; Top 3)
                    </span>
                    <span className="font-mono-num text-xs text-zinc-300">
                      Total Pool: ₹
                      {(
                        (Number(mTop1Prize) || 0) +
                        (Number(mTop2Prize) || 0) +
                        (Number(mTop3Prize) || 0)
                      ).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-amber-300 mb-1">
                        🥇 WIN – TOP 1 (₹)
                      </label>
                      <input
                        type="number"
                        required
                        min={0}
                        value={mTop1Prize}
                        onChange={(e) => setMTop1Prize(e.target.value)}
                        className="w-full min-h-[40px] px-2.5 bg-zinc-900 border border-zinc-700 rounded-xl text-xs text-white font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-zinc-200 mb-1">
                        🥈 TOP 2 (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={mTop2Prize}
                        onChange={(e) => setMTop2Prize(e.target.value)}
                        className="w-full min-h-[40px] px-2.5 bg-zinc-900 border border-zinc-700 rounded-xl text-xs text-white font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-orange-300 mb-1">
                        🥉 TOP 3 (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={mTop3Prize}
                        onChange={(e) => setMTop3Prize(e.target.value)}
                        className="w-full min-h-[40px] px-2.5 bg-zinc-900 border border-zinc-700 rounded-xl text-xs text-white font-mono-num"
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-zinc-400">
                    Set 0 for any position not awarded. Per-kill calculations are disabled in
                    Position-Based mode.
                  </p>
                </div>
              )}

              {/* Optional Per-Match Artwork Override */}
              <div className="sm:col-span-2 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs text-zinc-400">
                    Custom Match Artwork (Optional — defaults to {mType} artwork)
                  </label>
                  <label className="text-[11px] font-semibold text-orange-400 cursor-pointer hover:underline">
                    Upload Image
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        try {
                          const dataUrl = await compressArtworkFile(file);
                          setMCustomImageUrl(dataUrl);
                        } catch (err) {
                          notifyError(err, 'Could not load image.');
                        }
                      }}
                    />
                  </label>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={mCustomImageUrl}
                    onChange={(e) => setMCustomImageUrl(e.target.value)}
                    placeholder={`Leave blank to use ${mType} mode artwork`}
                    className="flex-1 min-h-[40px] px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white"
                  />
                  {mCustomImageUrl && (
                    <button
                      type="button"
                      onClick={() => setMCustomImageUrl('')}
                      className="min-h-[40px] px-3 rounded-xl bg-zinc-800 text-xs text-zinc-300"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs text-zinc-400 mb-1">Date &amp; Time (IST)</label>
                <input
                  type="datetime-local"
                  required
                  value={mDateTime}
                  onChange={(e) => setMDateTime(e.target.value)}
                  className="w-full min-h-[42px] px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white"
                />
              </div>

              <label className="sm:col-span-2 flex items-center gap-2 text-xs text-zinc-200">
                <input
                  type="checkbox"
                  checked={mSpecial}
                  onChange={(e) => setMSpecial(e.target.checked)}
                  className="w-4 h-4 accent-orange-500"
                />
                Special Event Match
              </label>
            </div>

            <button
              type="submit"
              className="w-full min-h-[46px] bg-gradient-to-r from-red-600 to-orange-500 text-white text-sm font-semibold rounded-xl"
            >
              Save Match
            </button>
          </form>
        </div>
      )}

      {/* MATCH SUBPANEL */}
      {activeMatchPanel && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="max-w-lg w-full bg-[#141418] border border-zinc-800 rounded-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-2xl font-bold text-white">
                  {activeMatchPanel.mode === 'players'
                    ? 'Player Registrations'
                    : activeMatchPanel.mode === 'room'
                    ? 'Publish Room ID & Password'
                    : activeMatchPanel.match.rewardType === 'per_kill'
                    ? 'Enter Verified Kills (Per Kill)'
                    : 'Publish Final Rankings (Top Prize)'}
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">{activeMatchPanel.match.title}</p>
              </div>
              <button onClick={() => setActiveMatchPanel(null)} className="text-zinc-400">
                <X className="w-5 h-5" />
              </button>
            </div>

            {activeMatchPanel.mode === 'players' && (
              <div className="space-y-2">
                {matchParticipants.length === 0 ? (
                  <p className="text-sm text-zinc-500">No players registered yet.</p>
                ) : (
                  matchParticipants.map((p) => (
                    <div
                      key={p.uid}
                      className="p-3 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-0.5">
                        <p className="font-semibold text-white">
                          {p.displayName} · {p.slotsBooked || 1} slot
                          {(p.slotsBooked || 1) > 1 ? 's' : ''} (₹{p.totalPaid || p.entryFee})
                        </p>
                        <p className="font-mono-num text-zinc-400">
                          FF UID: {p.ffUid} · Mob: {p.mobileNumber}
                        </p>
                        {p.teammateUids && p.teammateUids.length > 0 && (
                          <p className="font-mono-num text-[11px] text-zinc-500">
                            Teammates: {p.teammateUids.join(', ')}
                          </p>
                        )}
                      </div>
                      <span className="text-emerald-400 capitalize shrink-0">{p.paymentStatus}</span>
                    </div>
                  ))
                )}
              </div>
            )}

            {activeMatchPanel.mode === 'room' && (
              <form onSubmit={handlePublishRoom} className="space-y-4">
                <p className="text-xs text-zinc-400">
                  Unlocks 10 minutes before {formatIstDateTime(activeMatchPanel.match.scheduledAt.toDate())}.
                </p>
                <input
                  type="text"
                  required
                  value={roomIdInput}
                  onChange={(e) => setRoomIdInput(e.target.value)}
                  placeholder="Custom Room ID"
                  className="w-full min-h-[44px] px-3.5 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white font-mono-num"
                />
                <input
                  type="text"
                  required
                  value={roomPassInput}
                  onChange={(e) => setRoomPassInput(e.target.value)}
                  placeholder="Room Password"
                  className="w-full min-h-[44px] px-3.5 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white font-mono-num"
                />
                <button
                  type="submit"
                  className="w-full min-h-[46px] bg-gradient-to-r from-red-600 to-orange-500 text-white text-sm font-semibold rounded-xl"
                >
                  Save &amp; Notify Joined Players
                </button>
              </form>
            )}

            {activeMatchPanel.mode === 'results' && (
              <form onSubmit={handlePublishResults} className="space-y-4">
                {resultsError && (
                  <div className="p-3 rounded-xl bg-red-950/60 border border-red-800/60 text-xs text-red-200">
                    {resultsError}
                  </div>
                )}

                {matchParticipants.filter((p) => p.paymentStatus === 'paid').length === 0 ? (
                  <p className="text-sm text-zinc-400">No paid participants to award prizes.</p>
                ) : activeMatchPanel.match.rewardType === 'per_kill' ? (
                  <>
                    <div className="p-3 rounded-xl bg-orange-500/10 border border-orange-500/30 text-xs text-orange-200">
                      Per-Kill Rate: <span className="font-bold">₹{activeMatchPanel.match.perKillReward}</span> per
                      confirmed kill (top prizes are disabled for Per Kill matches).
                    </div>
                    <div className="space-y-2.5 max-h-72 overflow-y-auto">
                      {matchParticipants
                        .filter((p) => p.paymentStatus === 'paid')
                        .map((p) => {
                          const kills = killInputs[p.uid] ?? 0;
                          const calc = calculatePerKillReward(
                            kills,
                            activeMatchPanel.match.perKillReward
                          );
                          return (
                            <div
                              key={p.uid}
                              className="p-3 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-white truncate">
                                  {p.displayName} ({p.ffUid})
                                </p>
                                <p className="text-[11px] text-emerald-400 font-mono-num">
                                  Reward: {kills} × ₹{activeMatchPanel.match.perKillReward} = ₹{calc}
                                </p>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <label className="text-[11px] text-zinc-400">Kills</label>
                                <input
                                  type="number"
                                  min={0}
                                  max={99}
                                  value={kills}
                                  onChange={(e) =>
                                    setKillInputs((prev) => ({
                                      ...prev,
                                      [p.uid]: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                                    }))
                                  }
                                  className="w-20 min-h-[38px] px-2.5 bg-[#141418] border border-zinc-700 rounded-lg text-xs text-white font-mono-num"
                                />
                              </div>
                            </div>
                          );
                        })}
                    </div>
                    <button
                      type="submit"
                      className="w-full min-h-[46px] bg-emerald-600 text-white text-sm font-semibold rounded-xl"
                    >
                      Verify Kills &amp; Credit Per-Kill Rewards
                    </button>
                  </>
                ) : (
                  <>
                    <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200">
                      Top Prize Distribution: {activeMatchPanel.match.prizeBreakdown} (Per-kill rewards
                      are never combined).
                    </div>
                    <div className="space-y-3">
                      {winnerRows.map((row, idx) => (
                        <div
                          key={row.position}
                          className="p-3 rounded-xl bg-zinc-900 border border-zinc-800 grid grid-cols-1 sm:grid-cols-3 gap-2 items-center"
                        >
                          <div className="text-xs font-bold text-orange-400">
                            Rank #{row.position} · Fixed ₹{row.prizeAmount.toLocaleString('en-IN')}
                          </div>
                          <select
                            value={row.uid}
                            onChange={(e) => {
                              const found = matchParticipants.find((p) => p.uid === e.target.value);
                              setWinnerRows((prev) =>
                                prev.map((r, i) =>
                                  i === idx
                                    ? { ...r, uid: e.target.value, displayName: found?.displayName || '' }
                                    : r
                                )
                              );
                            }}
                            className="sm:col-span-2 min-h-[40px] px-2.5 bg-[#141418] border border-zinc-700 rounded-lg text-xs text-white"
                          >
                            <option value="">Select Player / Team</option>
                            {matchParticipants
                              .filter((p) => p.paymentStatus === 'paid')
                              .map((p) => (
                                <option key={p.uid} value={p.uid}>
                                  {p.displayName} ({p.ffUid}) · {p.slotsBooked || 1} slot(s)
                                </option>
                              ))}
                          </select>
                        </div>
                      ))}
                    </div>
                    <button
                      type="submit"
                      className="w-full min-h-[46px] bg-emerald-600 text-white text-sm font-semibold rounded-xl"
                    >
                      Publish Rankings &amp; Credit Top Prizes
                    </button>
                  </>
                )}
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
