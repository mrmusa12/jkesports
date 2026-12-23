import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Archive,
  ArrowLeft,
  Ban,
  BarChart3,
  Bell,
  CalendarClock,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Eye,
  EyeOff,
  Gamepad2,
  Gift,
  ImagePlus,
  KeyRound,
  Play,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  Smartphone,
  Trash2,
  Trophy,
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
  MERCHANT_UPI_ID,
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
} from '../lib/sequentialEngine';
import { InrAmount } from '../components/InrAmount';
import { LevelBadge } from '../components/LevelBadge';
import {
  adminActionReferral,
  adminAdjustUserBalance,
  adminApproveDeposit,
  adminApproveWithdrawal,
  adminArchiveOldMatches,
  adminCancelMatchWithRefund,
  adminConfirmMatch,
  adminDeleteMatch,
  adminExportServerBackup,
  adminGetAllDeposits,
  adminGetAllReports,
  adminGetAllTransactions,
  adminGetAllUsers,
  adminGetAllWithdrawals,
  adminGetAuditLogs,
  adminGetFraudAlerts,
  adminGetMatchParticipants,
  adminGetReferrals,
  adminGetTournamentOverview,
  adminGetUserProfileChanges,
  adminPublishPerKillResults,
  adminPublishRoomCredentials,
  adminPublishTopPrizeResults,
  adminRejectDeposit,
  adminRejectWithdrawal,
  adminResolveFraudAlert,
  adminResolveReport,
  adminRetryFailedRefunds,
  adminRunTournamentAutomation,
  adminSaveComplianceSettings,
  adminSaveMatch,
  adminSaveTimetable,
  adminSendNotification,
  adminToggleBanUser,
  adminTournamentAction,
  adminUpdateChampionshipConfig,
  adminVerifyChampionshipWinner,
  adminVerifyPlayerStats,
  getChampionshipData,
  getTimetable,
  saveModeArtwork,
  savePlatformSettings,
  type AdminTournamentOverview,
} from '../services/localDatabase';
import type {
  AuditLogEntry,
  BurmundaEntryFee,
  ChampionshipConfig,
  ChampionshipStandingEntry,
  DepositRequest,
  MatchParticipant,
  MatchType,
  PlayerReport,
  ProfileChangeLog,
  RewardType,
  SecurityAlert,
  TimetableSlot,
  TournamentMatch,
  UserProfile,
  WalletTransaction,
  WithdrawalRequest,
} from '../types';

type AdminTab =
  | 'dashboard'
  | 'withdrawals'
  | 'deposits'
  | 'paymentBridge'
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
    adminToken,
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

  const [tab, setTab] = useState<AdminTab>('dashboard');
  const [deposits, setDeposits] = useState<DepositRequest[]>([]);
  const [bridgeCode, setBridgeCode] = useState('');
  const [bridgeDevices, setBridgeDevices] = useState<Array<{id:string;label:string;createdAtMs:number;lastSeenAtMs:number;revoked:boolean}>>([]);
  const [bridgeEvents, setBridgeEvents] = useState<Array<{eventId:string;deviceId:string;sourcePackage:string;observedAtMs:number;amountInr:number|null;utr:string|null;direction:string;receivedAtMs:number;verificationState:string}>>([]);
  const [bridgeLoading, setBridgeLoading] = useState(false);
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
  const [backupBusy, setBackupBusy] = useState(false);
  const [depBusyId, setDepBusyId] = useState<string | null>(null);

  // Deposits filter & Approve/Reject modal
  const [depFilter, setDepFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [depDateFilter, setDepDateFilter] = useState('');
  const [depUtrSearch, setDepUtrSearch] = useState('');
  const [rejectTarget, setRejectTarget] = useState<
    | { kind: 'withdrawal'; item: WithdrawalRequest }
    | { kind: 'deposit'; item: DepositRequest }
    | null
  >(null);
  const [rejectReason, setRejectReason] = useState('');

  // Match Create / Edit / Room / Participants / Results
  const [matchFormOpen, setMatchFormOpen] = useState(false);
  const [editingMatchId, setEditingMatchId] = useState<string | undefined>(undefined);
  const [mGroup, setMGroup] = useState<'bermuda_per_kill' | 'bermuda_top_prize' | 'lone_wolf' | 'clash_squad_headshot' | 'burmunda_classic' | 'other'>('bermuda_per_kill');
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

  // Mode Artwork Overrides (Solo, Duo, Squad, 1v1, 2v2, 4v4)
  const [artworkUrlDrafts, setArtworkUrlDrafts] = useState<Record<MatchType, string>>({
    Solo: settings.modeArtwork?.Solo || '',
    Duo: settings.modeArtwork?.Duo || '',
    Squad: settings.modeArtwork?.Squad || '',
    '1v1': settings.modeArtwork?.['1v1'] || '',
    '2v2': settings.modeArtwork?.['2v2'] || '',
    '4v4': settings.modeArtwork?.['4v4'] || '',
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

  // 6-Match Daily IST Timetable Editor
  const [timetableDraft, setTimetableDraft] = useState<TimetableSlot[]>([]);

  // Tournament Automation & Compliance Console
  const [autoOverview, setAutoOverview] = useState<AdminTournamentOverview | null>(null);
  const [autoBusy, setAutoBusy] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<TournamentMatch | null>(null);
  const [cancelReasonInput, setCancelReasonInput] = useState('Insufficient participants / cancelled by admin');
  const [paidEnabledDraft, setPaidEnabledDraft] = useState(true);
  const [complianceNoteDraft, setComplianceNoteDraft] = useState('');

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
      const [dep, wd, usr, txs, reps, tt, refs, alerts, logs, champ, autoOv] = await Promise.all([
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
        adminGetTournamentOverview().catch(() => null),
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
      if (autoOv) {
        setAutoOverview(autoOv);
        setPaidEnabledDraft(autoOv.paidTournamentsEnabled);
        setComplianceNoteDraft(autoOv.complianceNote || '');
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
    if (!isAdmin || (tab !== 'users' && tab !== 'matches' && tab !== 'timetable' && tab !== 'settings')) return;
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
      '1v1': settings.modeArtwork?.['1v1'] || '',
      '2v2': settings.modeArtwork?.['2v2'] || '',
      '4v4': settings.modeArtwork?.['4v4'] || '',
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
                  className="w-full min-h-[44px] pl-3.5 pr-12 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white"
                />
                <button
                  type="button"
                  onClick={() => setShowAdminPw((prev) => !prev)}
                  aria-label={showAdminPw ? 'Hide password' : 'Show password'}
                  className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-white"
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

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    try {
      if (rejectTarget.kind === 'deposit') {
        await adminRejectDeposit(rejectTarget.item, rejectReason, profile.uid);
        notifyToast('Deposit rejected and player notified.');
      } else {
        await adminRejectWithdrawal(rejectTarget.item, rejectReason, profile.uid);
        notifyToast('Withdrawal rejected and user notified.');
      }
      setRejectTarget(null);
      setRejectReason('');
      await loadAdminData();
    } catch (err) {
      notifyError(err, 'Failed to reject request.');
    }
  };

  const handleApproveDeposit = async (d: DepositRequest) => {
    setDepBusyId(d.id);
    try {
      await adminApproveDeposit(d, profile.uid);
      await Promise.all([loadAdminData(), refreshProfile()]);
      notifyToast(`Verified & credited ₹${d.amount} to ${d.userName}.`);
    } catch (err) {
      notifyError(err, 'Failed to approve deposit.');
    } finally {
      setDepBusyId(null);
    }
  };

  const handleExportServerBackup = async () => {
    setBackupBusy(true);
    try {
      const snapshot = await adminExportServerBackup();
      const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `jkesports-backup-${snapshot.exportedAtIso.replace(/[:.]/g, '-')}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      notifyToast(`Exported verified backup (${snapshot.sha256.slice(0, 12)}).`);
    } catch (err) {
      notifyError(err, 'Failed to export database backup.');
    } finally {
      setBackupBusy(false);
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
    setMGroup('bermuda_per_kill');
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
    setMGroup(
      m.tournamentGroup || (isBc ? 'bermuda_per_kill' : 'other')
    );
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
    try {
      await adminPublishRoomCredentials(activeMatchPanel.match, roomIdInput, roomPassInput);
      setRoomIdInput('');
      setRoomPassInput('');
      setActiveMatchPanel(null);
      await Promise.all([onReloadMatches(), loadAdminData()]);
      notifyToast('Room ID & Password saved. Unlocks automatically 15 min before start.');
    } catch (err) {
      notifyError(err, 'Failed to publish Room ID & Password.');
    }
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

  const handleCancelMatch = async (m: TournamentMatch, customReason?: string) => {
    const cleanReason = (customReason || 'Cancelled by admin').trim();
    setAutoBusy(`cancel_${m.id}`);
    try {
      const refundedCount = await adminCancelMatchWithRefund(m, cleanReason);
      setCancelTarget(null);
      await Promise.all([onReloadMatches(), loadAdminData()]);
      notifyToast(`Cancelled ${m.title}. Auto-refunded ${refundedCount} player(s).`);
    } catch (err) {
      notifyError(err, 'Failed to cancel match.');
    } finally {
      setAutoBusy(null);
    }
  };

  const handleRunAutomation = async () => {
    setAutoBusy('run');
    try {
      const res = await adminRunTournamentAutomation();
      await Promise.all([onReloadMatches(), loadAdminData()]);
      const summaryText = Object.entries(res.summary || {})
        .filter(([, v]) => typeof v === 'number' && v > 0)
        .map(([k, v]) => `${k}: ${v}`)
        .join(', ');
      notifyToast(summaryText ? `Automation sweep complete (${summaryText}).` : 'Automation sweep complete — both Clash Squad matches up to date.');
    } catch (err) {
      notifyError(err, 'Failed to run automation sweep.');
    } finally {
      setAutoBusy(null);
    }
  };

  const handleArchiveOldMatches = async () => {
    setAutoBusy('archive');
    try {
      const res = await adminArchiveOldMatches();
      await Promise.all([onReloadMatches(), loadAdminData()]);
      const refundNote =
        res.refundedParticipantsCount > 0 || res.failedRefundsCount > 0
          ? ` Refunded ${res.refundedParticipantsCount} player(s) (₹${res.totalRefundedInr})${res.failedRefundsCount > 0 ? `, ${res.failedRefundsCount} failed` : ''}.`
          : '';
      notifyToast(`Archive complete: ${res.archivedCount} old match(es) archived.${refundNote} Active schedule synced to 2 daily Clash Squad matches.`);
    } catch (err) {
      notifyError(err, 'Failed to archive old matches.');
    } finally {
      setAutoBusy(null);
    }
  };

  const handleConfirmMatch = async (matchId: string) => {
    setAutoBusy(`confirm_${matchId}`);
    try {
      await adminConfirmMatch(matchId);
      await Promise.all([onReloadMatches(), loadAdminData()]);
      notifyToast('Match confirmed. It will NOT auto-cancel at joining deadline.');
    } catch (err) {
      notifyError(err, 'Failed to confirm match.');
    } finally {
      setAutoBusy(null);
    }
  };

  const handleRetryRefunds = async (matchId: string) => {
    setAutoBusy(`retry_${matchId}`);
    try {
      const res = await adminRetryFailedRefunds(matchId);
      await Promise.all([onReloadMatches(), loadAdminData()]);
      notifyToast(
        `Refund retry done: ${res.refundedCount} refunded, ${res.failedCount} failed, ${res.skippedCount} skipped.`
      );
    } catch (err) {
      notifyError(err, 'Failed to retry refunds.');
    } finally {
      setAutoBusy(null);
    }
  };

  const handleSaveCompliance = async () => {
    setAutoBusy('compliance');
    try {
      await adminSaveComplianceSettings(paidEnabledDraft, complianceNoteDraft);
      await Promise.all([refreshSettings(), loadAdminData()]);
      notifyToast(
        paidEnabledDraft
          ? 'Paid-entry tournaments enabled.'
          : 'Paid-entry tournaments paused for compliance.'
      );
    } catch (err) {
      notifyError(err, 'Could not update compliance setting.');
    } finally {
      setAutoBusy(null);
    }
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
      minDeposit: Math.max(30, Math.min(1000, Number(sMinDep) || 30)),
      minWithdrawal: Math.max(1, Number(sMinWd) || 101),
      dailyScheduleNote: sSchedule.trim(),
      prizeTemplates: sTemplates.trim(),
      heroNotice: sHeroNotice.trim(),
      rulesText: sRules.trim(),
      whatsappUrl: sWhatsapp.trim(),
      telegramUrl: sTelegram.trim(),
      supportEmail: settings.supportEmail || 'support@jkesports.in',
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
      const hay = `${d.id} ${d.orderId || ''} ${d.utrNumber} ${d.userName} ${d.referenceNote} ${d.merchantUpiId || ''}`.toLowerCase();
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
  const sequenceOverview = getTournamentSequenceOverview(matches);

  const navItems: Array<{ id: AdminTab; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: 'dashboard', label: 'Overview', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'withdrawals', label: 'Withdrawals', icon: <Wallet className="w-4 h-4" />, badge: pendingWithdrawals.length },
    { id: 'deposits', label: 'UPI Deposits', icon: <Wallet className="w-4 h-4" />, badge: pendingDeposits.length },
    { id: 'paymentBridge', label: 'Payment Bridge', icon: <Smartphone className="w-4 h-4" /> },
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
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={onExitAdmin}
            className="min-h-[44px] px-3 bg-[#141418] border border-zinc-800 rounded-xl text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 hover:bg-zinc-800 shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            Arena
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white truncate">
              JK ESPORTS Admin Console
            </h1>
            <p className="text-xs text-zinc-400 truncate">{profile.email} · Full Control</p>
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
            className={`min-h-[44px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 border ${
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

      {/* JK ESPORTS UPI MANUAL VERIFICATION */}
      {tab === 'deposits' && (
        <div className="space-y-6">
          <div className="p-5 rounded-2xl bg-[#141418] border border-zinc-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-bold text-white">JK ESPORTS UPI Deposit Verification</h2>
              <p className="text-xs text-zinc-400 mt-1">Review pending QR/UPI deposits. Match the amount and UTR against your bank statement before approving.</p>
            </div>
            <button type="button" onClick={() => void handleExportServerBackup()}
              className="min-h-[40px] px-3.5 bg-zinc-900 border border-zinc-700 text-zinc-200 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 hover:bg-zinc-800">
              <Download className="w-3.5 h-3.5 text-emerald-400" /> Export Backup
            </button>
          </div>
          <div className="p-4 rounded-2xl bg-amber-950/25 border border-amber-700/40 text-xs text-amber-200">
            Notification alerts, screenshots and submitted UTRs are only evidence—not payment confirmation. Verify the actual credit in your bank account. Amount/UTR mismatches must stay pending or be rejected; never approve on a notification alone.
          </div>
          {/* Filters & Search */}
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3">
            <div className="w-full sm:w-auto flex items-center gap-1 p-1 bg-[#141418] border border-zinc-800 rounded-xl overflow-x-auto">
              {(['all', 'pending', 'approved', 'rejected'] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setDepFilter(f)}
                  className={`flex-1 sm:flex-initial min-h-[44px] px-3 text-xs font-semibold rounded-lg capitalize whitespace-nowrap ${
                    depFilter === f
                      ? 'bg-gradient-to-r from-red-600 to-orange-500 text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:flex-initial min-w-[180px]">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={depUtrSearch}
                  onChange={(e) => setDepUtrSearch(e.target.value)}
                  placeholder="Search UTR, order, player..."
                  className="w-full min-h-[44px] pl-8 pr-3 bg-[#141418] border border-zinc-800 rounded-xl text-base sm:text-xs text-white"
                />
              </div>
              <input
                type="date"
                value={depDateFilter}
                onChange={(e) => setDepDateFilter(e.target.value)}
                className="min-h-[44px] px-3 bg-[#141418] border border-zinc-800 rounded-xl text-base sm:text-xs text-zinc-200 flex-1 sm:flex-initial"
              />
              {depDateFilter && (
                <button
                  onClick={() => setDepDateFilter('')}
                  className="min-h-[44px] px-2 text-xs text-orange-400"
                >
                  Clear Date
                </button>
              )}
            </div>
          </div>

          {filteredDeposits.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[#141418] border border-zinc-800 text-center text-sm text-zinc-400">
              No deposit records match this filter.
            </div>
          ) : (
            <div className="rounded-2xl bg-[#141418] border border-zinc-800 overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-800 text-xs text-zinc-400">
                    <th className="py-3.5 px-4 font-medium">User &amp; Order</th>
                    <th className="py-3.5 px-4 font-medium">Amount</th>
                    <th className="py-3.5 px-4 font-medium">UTR / Gateway</th>
                    <th className="py-3.5 px-4 font-medium">Time (IST)</th>
                    <th className="py-3.5 px-4 font-medium">Status &amp; Verification</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/80 text-xs">
                  {filteredDeposits.map((d) => (
                    <tr key={d.id} className="hover:bg-zinc-900/40">
                      <td className="py-3.5 px-4">
                        <p className="font-semibold text-white">{d.userName}</p>
                        <p className="text-[11px] text-zinc-400 font-mono-num">
                          ID: {d.id} · {d.orderId || d.referenceNote}
                        </p>
                      </td>
                      <td className="py-3.5 px-4">
                        <InrAmount amount={d.amount} className="text-sm font-bold text-white" />
                      </td>
                      <td className="py-3.5 px-4 font-mono-num text-zinc-200 space-y-1">
                        <p>{d.utrNumber || '—'}</p>
                        <p className="text-[10px] text-zinc-400">
                          UPI: {d.merchantUpiId || MERCHANT_UPI_ID}
                        </p>
                        <div className="flex flex-wrap gap-1">
                          {d.method && (
                            <span className="px-1.5 py-0.5 rounded bg-zinc-800 text-[10px] text-zinc-300">
                              {d.method}
                            </span>
                          )}
                          {d.settlementState && (
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                d.settlementState === 'RECONCILED'
                                  ? 'bg-emerald-500/15 text-emerald-300'
                                  : d.settlementState === 'FAILED'
                                  ? 'bg-red-500/15 text-red-300'
                                  : 'bg-amber-500/15 text-amber-300'
                              }`}
                            >
                              {d.settlementState}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-zinc-400">
                        {d.createdAt?.toDate ? formatIstDateTime(d.createdAt.toDate()) : ''}
                      </td>
                      <td className="py-3.5 px-4 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <DepositStatusBadge status={d.status} />
                          {d.status === 'pending' && (
                            <>
                              <button
                                type="button"
                                disabled={depBusyId === d.id}
                                onClick={() => void handleApproveDeposit(d)}
                                className="min-h-[44px] px-3 bg-emerald-600 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Approve &amp; Credit
                              </button>
                              <button
                                type="button"
                                disabled={depBusyId === d.id}
                                onClick={() => {
                                  setRejectTarget({ kind: 'deposit', item: d });
                                  setRejectReason('');
                                }}
                                className="min-h-[44px] px-3 bg-red-600/20 border border-red-600/50 text-red-300 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                Reject
                              </button>
                            </>
                          )}
                        </div>
                        {d.rejectionReason && (
                          <p className="text-[11px] text-red-400">{d.rejectionReason}</p>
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
              <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
                2 Daily Scheduled Matches &amp; Automation
              </h2>
              <p className="text-xs text-zinc-400">
                8:00 PM Clash Squad Duo (₹30/pl · Win ₹100) · 9:00 PM Clash Squad 4v4 (₹60/pl · Win ₹400) · 15-min deadline &amp; room release · Automatic refunds
              </p>
            </div>
            <button
              onClick={openCreateMatch}
              className="min-h-[40px] px-4 bg-gradient-to-r from-red-600 to-orange-500 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              Create Match
            </button>
          </div>

          {/* URGENT Missing Room Credentials Alert */}
          {autoOverview && autoOverview.missingRoomAlerts.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-red-950/60 border border-red-500/70 space-y-2.5">
              <div className="flex items-center gap-2 text-red-300 text-xs font-bold uppercase tracking-wide">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                Missing Room Credentials Alert ({autoOverview.missingRoomAlerts.length})
              </div>
              <div className="space-y-1.5">
                {autoOverview.missingRoomAlerts.map((alert) => {
                  const target = matches.find((item) => item.id === alert.matchId);
                  return (
                    <div
                      key={alert.matchId}
                      className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-black/40 border border-red-500/30 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-white">{alert.title}</p>
                        <p className="text-[11px] text-red-200/80">
                          Release window open (15m prior) — room NOT published yet! Start: {formatIstDateTime(new Date(alert.scheduledAtMs))}
                        </p>
                      </div>
                      {target && (
                        <button
                          type="button"
                          onClick={() => void openMatchSubpanel('room', target)}
                          className="min-h-[34px] px-3 rounded-lg bg-red-600 hover:bg-red-500 text-white font-semibold inline-flex items-center gap-1.5"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          Set Room ID/Pass
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Automation, Archive & Paid-Entry Compliance Bar */}
          <div className="p-4 rounded-2xl bg-[#141418] border border-zinc-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={autoBusy !== null}
                  onClick={() => void handleRunAutomation()}
                  className="min-h-[36px] px-3 rounded-xl bg-emerald-600/20 border border-emerald-500/50 text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-emerald-600/30 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${autoBusy === 'run' ? 'animate-spin' : ''}`} />
                  {autoBusy === 'run' ? 'Running...' : 'Run Automation Now'}
                </button>
                <button
                  type="button"
                  disabled={autoBusy !== null}
                  onClick={() => void handleArchiveOldMatches()}
                  className="min-h-[36px] px-3 rounded-xl bg-zinc-900 border border-zinc-700 text-zinc-200 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-zinc-800 disabled:opacity-50"
                >
                  <Archive className="w-3.5 h-3.5 text-orange-400" />
                  {autoBusy === 'archive' ? 'Archiving...' : 'Archive Old Matches'}
                </button>
              </div>
              {autoOverview && (
                <span className="text-[11px] text-zinc-400 font-mono-num">
                  Archived: <strong className="text-zinc-200">{autoOverview.archivedMatches.length}</strong> ·
                  Refunds: <strong className="text-zinc-200">{autoOverview.refundRecords.length}</strong> ·
                  Jobs: <strong className="text-zinc-200">{autoOverview.automationJobs.length}</strong>
                </span>
              )}
            </div>

            <div className="pt-2.5 border-t border-zinc-800/80 flex flex-col sm:flex-row sm:items-center gap-2.5 text-xs">
              <label className="inline-flex items-center gap-2 shrink-0 cursor-pointer text-zinc-200 font-medium">
                <input
                  type="checkbox"
                  checked={paidEnabledDraft}
                  onChange={(e) => setPaidEnabledDraft(e.target.checked)}
                  className="rounded border-zinc-600 accent-orange-500"
                />
                Paid-Entry Tournaments Enabled
              </label>
              <input
                type="text"
                value={complianceNoteDraft}
                onChange={(e) => setComplianceNoteDraft(e.target.value)}
                placeholder="Compliance pause note shown to players when disabled..."
                className="flex-1 min-h-[36px] px-3 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white"
              />
              <button
                type="button"
                disabled={autoBusy !== null}
                onClick={() => void handleSaveCompliance()}
                className="min-h-[36px] px-3.5 rounded-xl bg-zinc-800 border border-zinc-700 text-zinc-100 font-semibold hover:bg-zinc-700 disabled:opacity-50 shrink-0"
              >
                {autoBusy === 'compliance' ? 'Saving...' : 'Save Compliance'}
              </button>
            </div>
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
                    15m Joining Cutoff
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
                  <p className="text-zinc-400">Both daily Clash Squad IST matches are independently scheduled (8:00 PM–9:00 PM IST).</p>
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
                            {m.lifecycleStatus ||
                              (displayStatus === 'ongoing' ? 'LIVE' : regState)}
                          </span>
                          <p className="text-xs text-orange-400 font-medium">
                            {m.matchType} ·{' '}
                            {m.rewardType === 'per_kill' ? 'Per Kill Match' : 'Top 1 / 2 / 3 Match'} ·{' '}
                            {m.mapName}
                            {m.hasRoomCredentials ? ' · Room Saved' : ' · No Room'}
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
                        <p className="text-[11px] text-zinc-500 mt-1">
                          Collected: <span className="text-emerald-400 font-semibold">₹{collected}</span> ·
                          Payouts: <span className="text-orange-400 font-semibold">₹{payout}</span>
                          {m.cancellationReason ? (
                            <span className="text-red-300"> · Reason: {m.cancellationReason}</span>
                          ) : null}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        onClick={() => void openMatchSubpanel('players', m)}
                        className="min-h-[38px] px-3 bg-zinc-900 border border-zinc-700 rounded-xl text-xs text-zinc-200 inline-flex items-center gap-1.5"
                      >
                        <Users className="w-3.5 h-3.5" />
                        Players ({m.slotsFilled})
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
                          {m.lifecycleStatus !== 'CONFIRMED' &&
                            m.lifecycleStatus !== 'ROOM_DETAILS_RELEASED' &&
                            m.lifecycleStatus !== 'LIVE' && (
                              <button
                                type="button"
                                disabled={autoBusy === `confirm_${m.id}`}
                                onClick={() => void handleConfirmMatch(m.id)}
                                className="min-h-[38px] px-3 bg-emerald-600/20 border border-emerald-500/60 rounded-xl text-xs text-emerald-300 inline-flex items-center gap-1.5 hover:bg-emerald-600/30 disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {autoBusy === `confirm_${m.id}` ? 'Confirming...' : 'Confirm Match'}
                              </button>
                            )}
                          <button
                            onClick={() => void openMatchSubpanel('results', m)}
                            className="min-h-[38px] px-3 bg-emerald-600/20 border border-emerald-600/50 rounded-xl text-xs text-emerald-300 inline-flex items-center gap-1.5"
                          >
                            <Trophy className="w-3.5 h-3.5" />
                            {m.rewardType === 'per_kill' ? 'Verify Kills & Pay' : 'Publish Ranks & Pay'}
                          </button>
                          <button
                            onClick={() => {
                              setCancelTarget(m);
                              setCancelReasonInput('Insufficient participants / cancelled by admin');
                            }}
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
          {/* Inline Cancel & Refund Confirmation Modal (no window.prompt) */}
          {cancelTarget && (
            <div className="p-4 rounded-2xl bg-red-950/50 border border-red-500/60 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-bold uppercase text-red-300">Confirm Cancellation &amp; Full Refund</p>
                  <p className="text-sm font-semibold text-white">{cancelTarget.title}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setCancelTarget(null)}
                  className="text-zinc-400 hover:text-white p-1"
                  aria-label="Close cancel modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <input
                type="text"
                value={cancelReasonInput}
                onChange={(e) => setCancelReasonInput(e.target.value)}
                placeholder="Reason for cancellation (shown to players)..."
                className="w-full min-h-[40px] px-3 bg-black/50 border border-red-500/40 rounded-xl text-xs text-white"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={autoBusy !== null}
                  onClick={() => void handleCancelMatch(cancelTarget, cancelReasonInput)}
                  className="min-h-[38px] px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {autoBusy === `cancel_${cancelTarget.id}` ? 'Refunding...' : 'Cancel Match & Refund Players'}
                </button>
                <button
                  type="button"
                  onClick={() => setCancelTarget(null)}
                  className="min-h-[38px] px-4 rounded-xl bg-zinc-900 border border-zinc-700 text-zinc-200 text-xs font-semibold"
                >
                  Keep Match
                </button>
              </div>
            </div>
          )}

          {/* Refund Monitor */}
          {autoOverview && (
            <div className="p-4 rounded-2xl bg-[#141418] border border-zinc-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-white">
                  Refund Monitor ({autoOverview.refundRecords.length})
                </h3>
                {(() => {
                  const failedMatchIds = Array.from(
                    new Set(
                      autoOverview.refundRecords
                        .filter((r) => r.status === 'failed')
                        .map((r) => r.matchId)
                    )
                  );
                  return failedMatchIds.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {failedMatchIds.map((fid) => (
                        <button
                          key={fid}
                          type="button"
                          disabled={autoBusy !== null}
                          onClick={() => void handleRetryRefunds(fid)}
                          className="min-h-[32px] px-3 rounded-lg bg-red-600/20 border border-red-500/60 text-red-200 text-[11px] font-semibold hover:bg-red-600/30 disabled:opacity-50"
                        >
                          Retry Failed ({fid.slice(0, 12)})
                        </button>
                      ))}
                    </div>
                  ) : null;
                })()}
              </div>
              {autoOverview.refundRecords.length === 0 ? (
                <p className="text-xs text-zinc-500">No refunds recorded yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="border-b border-zinc-800 text-zinc-400">
                        <th className="py-2 pr-3 font-medium">Match</th>
                        <th className="py-2 pr-3 font-medium">Player</th>
                        <th className="py-2 pr-3 font-medium">Amount</th>
                        <th className="py-2 pr-3 font-medium">Status</th>
                        <th className="py-2 pr-3 font-medium">Tx ID / Attempts</th>
                        <th className="py-2 font-medium">Reason / Error</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/70">
                      {autoOverview.refundRecords.slice(0, 40).map((r) => (
                        <tr key={r.id}>
                          <td className="py-2 pr-3 font-mono-num text-zinc-300">{r.matchTitle || r.matchId}</td>
                          <td className="py-2 pr-3 font-mono-num text-zinc-400">{r.uid.slice(0, 10)}</td>
                          <td className="py-2 pr-3 font-mono-num text-emerald-400">₹{r.amount}</td>
                          <td className="py-2 pr-3">
                            <span
                              className={`px-1.5 py-0.5 rounded uppercase font-bold text-[10px] ${
                                r.status === 'completed'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : r.status === 'failed'
                                  ? 'bg-red-500/20 text-red-300'
                                  : 'bg-orange-500/20 text-orange-300'
                              }`}
                            >
                              {r.status}
                            </span>
                          </td>
                          <td className="py-2 pr-3 font-mono-num text-zinc-400">
                            {r.refundTransactionId || '—'} ({r.attempts || 1})
                          </td>
                          <td className="py-2 text-zinc-400">{r.lastError || r.reason || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Automation Jobs Log */}
          {autoOverview && (
            <div className="p-4 rounded-2xl bg-[#141418] border border-zinc-800 space-y-2.5">
              <h3 className="font-display text-base font-bold text-white">
                Automation Jobs &amp; Logs ({autoOverview.automationJobs.length})
              </h3>
              {autoOverview.automationJobs.length === 0 ? (
                <p className="text-xs text-zinc-500">No automation runs logged yet.</p>
              ) : (
                <div className="overflow-x-auto max-h-56 overflow-y-auto">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="border-b border-zinc-800 text-zinc-400">
                        <th className="py-1.5 pr-3 font-medium">Time (IST)</th>
                        <th className="py-1.5 pr-3 font-medium">Job</th>
                        <th className="py-1.5 pr-3 font-medium">Match</th>
                        <th className="py-1.5 pr-3 font-medium">Status</th>
                        <th className="py-1.5 font-medium">Detail</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/70">
                      {autoOverview.automationJobs.slice(0, 40).map((job) => (
                        <tr key={job.id}>
                          <td className="py-1.5 pr-3 font-mono-num text-zinc-400 whitespace-nowrap">
                            {formatIstDateTime(new Date(job.executedAtMs))}
                          </td>
                          <td className="py-1.5 pr-3 font-mono-num text-zinc-200">{job.jobType}</td>
                          <td className="py-1.5 pr-3 font-mono-num text-zinc-400">{job.matchId || '—'}</td>
                          <td className="py-1.5 pr-3">
                            <span
                              className={`px-1.5 py-0.5 rounded uppercase font-bold text-[10px] ${
                                job.status === 'failed'
                                  ? 'bg-red-500/20 text-red-300'
                                  : job.status === 'warning'
                                  ? 'bg-orange-500/20 text-orange-300'
                                  : 'bg-emerald-500/20 text-emerald-300'
                              }`}
                            >
                              {job.status}
                            </span>
                          </td>
                          <td className="py-1.5 text-zinc-300">{job.message}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Archived Matches Read-Only Summary */}
          {autoOverview && (
            <div className="p-4 rounded-2xl bg-[#141418] border border-zinc-800 space-y-2.5">
              <h3 className="font-display text-base font-bold text-white">
                Archived Legacy Matches ({autoOverview.archivedMatches.length})
              </h3>
              {autoOverview.archivedMatches.length === 0 ? (
                <p className="text-xs text-zinc-500">No archived legacy matches recorded yet.</p>
              ) : (
                <div className="overflow-x-auto max-h-52 overflow-y-auto">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="border-b border-zinc-800 text-zinc-400">
                        <th className="py-1.5 pr-3 font-medium">ID</th>
                        <th className="py-1.5 pr-3 font-medium">Title</th>
                        <th className="py-1.5 pr-3 font-medium">Mode</th>
                        <th className="py-1.5 pr-3 font-medium">Original Status</th>
                        <th className="py-1.5 pr-3 font-medium">Archive Reason</th>
                        <th className="py-1.5 font-medium">Archived At</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/70">
                      {autoOverview.archivedMatches.slice(0, 50).map((am) => (
                        <tr key={am.id}>
                          <td className="py-1.5 pr-3 font-mono-num text-zinc-400">{am.id}</td>
                          <td className="py-1.5 pr-3 text-zinc-200">{am.title}</td>
                          <td className="py-1.5 pr-3 text-zinc-300">{am.matchType}</td>
                          <td className="py-1.5 pr-3 text-zinc-400">{am.status}</td>
                          <td className="py-1.5 pr-3 text-zinc-400">{am.archivedReason}</td>
                          <td className="py-1.5 font-mono-num text-zinc-500 whitespace-nowrap">
                            {formatIstDateTime(new Date(am.archivedAtMs))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 3-MATCH DAILY IST TIMETABLE EDITOR */}
      {tab === 'timetable' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-bold text-white">
                JK ESPORTS – 2-Match Daily Schedule (IST)
              </h2>
              <p className="text-xs text-zinc-400">
                1 Clash Squad Duo (2v2 · 8:00 PM) &amp; 1 Clash Squad 4v4 (9:00 PM) · 60-min interval · Joining closes &amp; Room releases 15 min prior
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const base = timetableDraft[0]?.startMinutesIst ?? 20 * 60;
                  setTimetableDraft((prev) =>
                    prev.map((s, idx) => {
                      const start = base + idx * 60;
                      return {
                        ...s,
                        startMinutesIst: start,
                        durationMinutes: Math.max(15, Math.min(60, s.durationMinutes)),
                      };
                    })
                  );
                }}
                className="min-h-[40px] px-3.5 bg-zinc-900 border border-zinc-700 text-xs font-semibold text-zinc-200 rounded-xl hover:bg-zinc-800"
              >
                Auto-Space 60m from Match 1
              </button>
              <button
                type="button"
                onClick={() => setTimetableDraft(DEFAULT_TIMETABLE_SLOTS.map((s) => ({ ...s })))}
                className="min-h-[40px] px-3.5 bg-zinc-900 border border-zinc-700 text-xs font-semibold text-zinc-200 rounded-xl inline-flex items-center gap-1.5 hover:bg-zinc-800"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Official (8 PM – 9 PM IST)
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await adminSaveTimetable(timetableDraft);
                    await onReloadMatches();
                    notifyToast('2-Match Daily IST Timetable saved and synced across matches.');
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
                All timetable rules satisfied: 2 daily Clash Squad matches (8:00 PM Duo 2v2 · 9:00 PM 4v4) · 15-min joining cutoff &amp; room release window.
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
                      <option value="4v4">Clash Squad 4v4</option>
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

      {tab === 'paymentBridge' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-zinc-800 bg-[#141418] p-5 space-y-3">
            <h2 className="text-xl font-bold text-white">JK ESPORTS Payment Bridge</h2>
            <p className="text-sm text-zinc-400">Generate a one-time 6-digit code, enter it in the Android Payment Bridge APK, then refresh to see paired devices and notification events.</p>
            <div className="flex flex-wrap gap-3">
              <button type="button" disabled={!adminToken || bridgeLoading} onClick={async () => {
                setBridgeLoading(true);
                try {
                  const response = await fetch('/api/admin/payment-bridge/pairing-code', { method: 'POST', headers: { Authorization: `Bearer ${adminToken}` } });
                  const data = await response.json();
                  if (!response.ok) throw new Error(data.error || 'Could not generate pairing code');
                  setBridgeCode(data.code);
                  setToast('Pairing code generated. It expires in 10 minutes.');
                } catch (error) { setErrorToast(error instanceof Error ? error.message : 'Pairing code failed'); }
                finally { setBridgeLoading(false); }
              }} className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">Generate pairing code</button>
              <button type="button" disabled={!adminToken || bridgeLoading} onClick={async () => {
                setBridgeLoading(true);
                try {
                  const response = await fetch('/api/admin/payment-bridge', { headers: { Authorization: `Bearer ${adminToken}` } });
                  const data = await response.json();
                  if (!response.ok) throw new Error(data.error || 'Could not load bridge data');
                  setBridgeDevices(data.devices || []);
                  setBridgeEvents(data.events || []);
                } catch (error) { setErrorToast(error instanceof Error ? error.message : 'Could not load bridge data'); }
                finally { setBridgeLoading(false); }
              }} className="rounded-xl border border-zinc-700 px-4 py-2.5 text-sm font-semibold text-zinc-200">Refresh devices & alerts</button>
            </div>
            {bridgeCode && <div className="rounded-xl border border-emerald-700/50 bg-emerald-950/30 p-4"><p className="text-xs text-emerald-200">Enter this code in your APK. One use only; expires after 10 minutes.</p><p className="mt-1 font-mono text-3xl font-bold tracking-[0.3em] text-white">{bridgeCode}</p></div>}
          </div>
          <div className="rounded-2xl border border-zinc-800 bg-[#141418] p-5 space-y-3">
            <h3 className="font-semibold text-white">Paired devices ({bridgeDevices.length})</h3>
            {bridgeDevices.length === 0 ? <p className="text-sm text-zinc-500">No devices loaded. Tap refresh.</p> : bridgeDevices.map(device => <div key={device.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 py-2"><div><p className="text-sm text-white">{device.label}</p><p className="text-xs text-zinc-500">{device.id} · Last seen {new Date(device.lastSeenAtMs).toLocaleString()}</p></div><div className="flex items-center gap-2"><span className={device.revoked ? 'text-xs text-red-400' : 'text-xs text-emerald-400'}>{device.revoked ? 'Revoked' : 'Active'}</span>{!device.revoked && <button type="button" onClick={async () => { const response = await fetch(`/api/admin/payment-bridge/devices/${device.id}/revoke`, { method: 'POST', headers: { Authorization: `Bearer ${adminToken}` } }); if (response.ok) setBridgeDevices(items => items.map(item => item.id === device.id ? {...item, revoked:true} : item)); }} className="rounded-lg border border-red-900 px-2 py-1 text-xs text-red-300">Revoke</button>}</div></div>)}
          </div>
          <div className="rounded-2xl border border-zinc-800 bg-[#141418] p-5 space-y-3">
            <h3 className="font-semibold text-white">Received notification alerts ({bridgeEvents.length})</h3>
            <p className="text-xs text-amber-300">All alerts are unverified evidence. Do not approve or credit a deposit from an APK notification alone.</p>
            {bridgeEvents.length === 0 ? <p className="text-sm text-zinc-500">No alerts loaded.</p> : bridgeEvents.map(event => <div key={event.eventId} className="border-b border-zinc-800 py-3 text-sm"><div className="flex flex-wrap justify-between gap-2"><span className="font-medium text-white">{event.sourcePackage}</span><span className="text-xs text-amber-300">PENDING VERIFICATION</span></div><p className="text-zinc-300">{event.amountInr == null ? 'Amount not detected' : `₹${event.amountInr}`} · {event.utr || 'UTR not detected'}</p><p className="text-xs text-zinc-500">{new Date(event.observedAtMs).toLocaleString()} · {event.direction}</p></div>)}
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
            Platform Settings
          </h2>

          <div className="p-4 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-zinc-300">
            JK ESPORTS UPI QR deposits require independent bank confirmation before wallet credit. Manage pending UPI deposit approvals in the <strong className="text-white">UPI Deposits</strong> tab.
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Minimum Deposit (₹50–₹1,999)</label>
              <input
                type="number"
                required
                min={30}
                max={1000}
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
                          className="min-h-[44px] px-3.5 bg-emerald-600 text-white text-xs font-semibold rounded-xl"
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
                          className="min-h-[44px] px-3.5 bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-semibold rounded-xl"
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
                          className="min-h-[44px] px-3.5 bg-red-600/20 border border-red-600/40 text-red-300 text-xs font-semibold rounded-xl"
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
              {rejectTarget.kind === 'deposit' ? 'Reject Deposit' : 'Reject Withdrawal'}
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

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {(
                [
                  { id: 'bermuda_per_kill', label: 'Bermuda · Per Kill' },
                  { id: 'bermuda_top_prize', label: 'Bermuda · Top Prize' },
                  { id: 'lone_wolf', label: 'Lone Wolf (1v1/2v2)' },
                  { id: 'clash_squad_headshot', label: 'CS Headshot Only (4v4)' },
                  { id: 'other', label: 'Other Tournament' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setMGroup(opt.id);
                    if (opt.id === 'bermuda_per_kill') {
                      setMRewardType('per_kill');
                      setMMap('Bermuda Classic');
                    } else if (opt.id === 'bermuda_top_prize') {
                      setMRewardType('top_prize');
                      setMMap('Bermuda Classic');
                    } else if (opt.id === 'lone_wolf') {
                      setMRewardType('top_prize');
                      setMType('1v1');
                      setMMaxSlots(String(SLOT_DEFAULTS['1v1']));
                      setMMap('Iron Cage (Lone Wolf)');
                    } else if (opt.id === 'clash_squad_headshot') {
                      setMRewardType('top_prize');
                      setMType('4v4');
                      setMMaxSlots(String(SLOT_DEFAULTS['4v4']));
                      setMEntryFee('120');
                      setMTop1Prize('750');
                      setMTop2Prize('0');
                      setMTop3Prize('0');
                      setMMap('Clash Squad Custom Room');
                    }
                  }}
                  className={`min-h-[40px] px-2 rounded-xl text-[11px] font-semibold border ${
                    mGroup === opt.id
                      ? 'bg-gradient-to-r from-red-600 to-orange-500 text-white border-transparent'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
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
                  <option value="Solo">Solo (1 player per team)</option>
                  <option value="Duo">Duo (2 players per team)</option>
                  <option value="Squad">Squad (4 players per team)</option>
                  <option value="1v1">Lone Wolf 1v1 (2 players total)</option>
                  <option value="2v2">Lone Wolf 2v2 (2 teams · 4 players)</option>
                  <option value="4v4">Clash Squad 4v4 (2 squads · 8 players)</option>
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
                    {([30, 60, 120] as const).map((fee) => (
                      <button
                        key={fee}
                        type="button"
                        onClick={() => {
                          setMEntryFee(String(fee));
                          if (mGroup !== 'other') {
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
                  Unlocks 15 minutes before {formatIstDateTime(activeMatchPanel.match.scheduledAt.toDate())}.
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
