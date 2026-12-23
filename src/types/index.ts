import type { Timestamp } from 'firebase/firestore';
import type { PlayerLevelName } from '../lib/levels';

export type MatchType = 'Solo' | 'Duo' | 'Squad' | '1v1' | '2v2' | '4v4';
export type RewardType = 'per_kill' | 'top_prize';
export type BurmundaEntryFee = 30 | 60 | 120;
export type TournamentGroup =
  | 'bermuda_per_kill'
  | 'bermuda_top_prize'
  | 'lone_wolf'
  | 'clash_squad_headshot'
  | 'burmunda_classic'
  | 'other';
export type PrizeDisplayMode =
  | 'per_kill'
  | 'top_prize'
  | 'winner_per_player'
  | 'team_winner';
export type MatchStatus = 'upcoming' | 'live' | 'completed' | 'cancelled';
export type MatchLifecycleStatus =
  | 'UPCOMING'
  | 'JOINING'
  | 'FULL'
  | 'CONFIRMED'
  | 'ROOM_DETAILS_RELEASED'
  | 'LIVE'
  | 'COMPLETED'
  | 'DEADLINE_REACHED'
  | 'CANCELLED'
  | 'REFUND_PROCESSING'
  | 'REFUNDED';
export type RefundStatus = 'pending' | 'processing' | 'completed' | 'failed';
export type RegistrationStatus =
  | 'locked'
  | 'open'
  | 'paused'
  | 'closed'
  | 'full'
  | 'completed'
  | 'cancelled';
export type RequestStatus = 'pending' | 'approved' | 'rejected';
export type TransactionType =
  | 'deposit'
  | 'spend'
  | 'win'
  | 'withdraw'
  | 'refund'
  | 'admin_adjust'
  | 'referral';
export type NotificationCategory = 'match' | 'wallet' | 'room' | 'system';
export type { PlayerLevelName };

export interface UserProfile {
  uid: string;
  displayName: string;
  email?: string;
  photoURL?: string;
  authProvider: 'google' | 'apple' | 'mobile' | 'email';
  ffUid?: string;
  mobileNumber?: string;
  upiId?: string;
  hasPassword?: boolean;
  profileCompleted: boolean;
  role: 'user' | 'admin';
  isBanned: boolean;
  banReason?: string;
  walletBalance: number;
  totalDeposits: number;
  totalWinnings: number;
  totalSpent: number;
  verifiedMatches?: number;
  verifiedKills?: number;
  playerLevel?: PlayerLevelName;
  highestLevelUnlocked?: PlayerLevelName;
  lastJoinMatchId?: string;
  referralCode?: string;
  referredByCode?: string;
  referredByUid?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ReferralRecord {
  id: string;
  referrerUid: string;
  referredUid: string;
  referredName: string;
  status: 'pending' | 'credited' | 'flagged' | 'revoked';
  rewardAmount: number;
  matchesJoined: number;
  depositedAmount: number;
  flagReason?: string;
  createdAt: Timestamp;
  creditedAt?: Timestamp;
}

export interface TimetableSlot {
  slotNumber: number; // 1..12
  matchId: string;
  matchType: MatchType;
  startMinutesIst: number; // minutes from 00:00 IST (e.g. 360 = 6:00 AM)
  durationMinutes: number; // max 60
  gapAfterMinutes: number; // 30
}

export interface ProfileChangeLog {
  id?: string;
  uid: string;
  field: 'ffUid' | 'mobileNumber' | 'upiId' | 'displayName';
  oldValue: string;
  newValue: string;
  changedAt: Timestamp;
}

export interface PlatformSettings {
  minDeposit: number;
  minWithdrawal: number;
  rulesText: string;
  whatsappUrl?: string;
  telegramUrl?: string;
  supportEmail?: string;
  dailyScheduleNote?: string;
  prizeTemplates?: string;
  heroNotice?: string;
  modeArtwork?: {
    Solo?: string;
    Duo?: string;
    Squad?: string;
    '1v1'?: string;
    '2v2'?: string;
    '4v4'?: string;
  };
  paidTournamentsEnabled?: boolean;
  complianceNote?: string;
  updatedAt: Timestamp;
}

export type DepositVerificationState =
  | 'PENDING_VERIFICATION'
  | 'BANK_VERIFIED'
  | 'REJECTED'
  | 'NOT_RECONCILED'
  | 'RECONCILED'
  | 'MANUAL_REVIEW'
  | 'FAILED';

export interface PublicDepositConfig {
  minDepositInr: number;
  maxDepositInr: number;
  merchantUpiId: string;
  merchantUpiName: string;
  whatsappSupportPhone: string;
  paymentGatewaysEnabled: boolean;
  paidTournamentsEnabled?: boolean;
  complianceNote?: string;
}

export interface DepositRequest {
  id: string;
  userId: string;
  userName: string;
  amount: number;
  utrNumber: string;
  referenceNote: string;
  method?: string;
  merchantUpiId?: string;
  orderId?: string;
  checkoutUrl?: string;
  settlementState?: DepositVerificationState;
  idempotencyKey?: string;
  creditedAtMs?: number;
  ledgerTransactionId?: string;
  status: RequestStatus;
  rejectionReason?: string;
  reviewedBy?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface WithdrawalRequest {
  id: string;
  userId: string;
  userName: string;
  amount: number;
  upiId: string;
  status: RequestStatus;
  rejectionReason?: string;
  reviewedBy?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface TournamentMatch {
  id: string;
  title: string;
  tournamentGroup?: TournamentGroup;
  matchType: MatchType;
  rewardType: RewardType;
  prizeMode?: PrizeDisplayMode;
  winnerPerPlayer?: number;
  rulesNote?: string;
  mapName: string;
  scheduledAt: Timestamp;
  unlockAt: Timestamp;
  entryFee: number;
  perKillReward: number;
  fixedPrizes?: Record<number, number>;
  playersPerTeam: number;
  maxSlotsPerUser: number;
  prizePool: number;
  prizeBreakdown: string;
  maxSlots: number;
  slotsFilled: number;
  totalCollected: number;
  totalPayout: number;
  status: MatchStatus;
  lifecycleStatus?: MatchLifecycleStatus;
  registrationStatus?: RegistrationStatus;
  sequenceOrder?: number;
  cycleNumber?: number;
  scheduleDateIst?: string;
  joiningDeadline?: Timestamp;
  confirmedAt?: Timestamp;
  cancelledAt?: Timestamp;
  cancellationReason?: string;
  roomCredentialsReleased?: boolean;
  roomCredentialsReleasedAt?: Timestamp;
  roomMissingAlertSent?: boolean;
  refundStatus?: RefundStatus;
  recoveryResolved?: boolean;
  isHidden?: boolean;
  archivedReason?: string;
  startedAt?: Timestamp;
  completedAt?: Timestamp;
  unlockedAt?: Timestamp;
  extraWindowEnd?: Timestamp;
  hasRoomCredentials: boolean;
  winnersSummary?: string;
  isSpecialEvent: boolean;
  customImageUrl?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface RoomSecret {
  roomId: string;
  roomPassword: string;
  updatedAt: Timestamp;
}

export interface MatchParticipant {
  uid: string;
  matchId: string;
  matchTitle: string;
  matchType: MatchType;
  rewardType?: RewardType;
  displayName: string;
  ffUid: string;
  mobileNumber: string;
  slotsBooked: number;
  teammateUids?: string[];
  entryFee: number;
  totalPaid: number;
  paymentStatus: 'paid' | 'refunded';
  refundStatus?: RefundStatus;
  refundTransactionId?: string;
  refundedAtMs?: number;
  confirmedKills: number;
  resultPosition: number;
  prizeWon: number;
  prizePaid?: boolean;
  joinedAt: Timestamp;
}

export interface RefundRecord {
  id: string;
  idempotencyKey: string;
  matchId: string;
  matchTitle: string;
  uid: string;
  userName: string;
  amount: number;
  status: RefundStatus;
  reason: string;
  refundTransactionId?: string;
  attempts: number;
  lastError?: string;
  createdAtMs: number;
  updatedAtMs: number;
  completedAtMs?: number;
}

export interface AutomationJobLog {
  id: string;
  jobType:
    | 'deadline_sweep'
    | 'auto_cancel'
    | 'refund_process'
    | 'room_release'
    | 'room_missing_alert'
    | 'archive_migration'
    | 'catch_up_recovery';
  matchId?: string;
  status: 'succeeded' | 'failed' | 'skipped' | 'warning';
  message: string;
  error?: string;
  executedAtMs: number;
}

export interface ArchivedMatchSummary {
  id: string;
  title: string;
  matchType: MatchType;
  rewardType: RewardType;
  entryFee: number;
  slotsFilled: number;
  maxSlots: number;
  status: MatchStatus;
  lifecycleStatus?: MatchLifecycleStatus;
  archivedAtMs: number;
  archivedReason: string;
  scheduledAtMs: number;
}

export interface WalletTransaction {
  id: string;
  userId: string;
  userName: string;
  type: TransactionType;
  amount: number;
  status: 'pending' | 'completed' | 'rejected';
  description: string;
  referenceId?: string;
  createdAt: Timestamp;
}

export interface AppNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  category: NotificationCategory;
  isRead: boolean;
  createdAt: Timestamp;
}

export interface PublicWinner {
  id: string;
  matchId: string;
  matchTitle: string;
  matchType: MatchType;
  playerName: string;
  position: number;
  prizeAmount: number;
  createdAt: Timestamp;
}

export interface PlayerReport {
  id: string;
  reporterUid: string;
  reporterName: string;
  reportedFfUid: string;
  matchTitle?: string;
  reason: string;
  status: 'open' | 'resolved';
  createdAt: Timestamp;
}

export interface ChampionshipConfig {
  id: string;
  title: string;
  prizeName: string;
  prizeSpecs: string;
  prizeValueInr: number;
  startAtMs: number;
  endAtMs: number;
  isFrozen: boolean;
  winnerVerified: boolean;
  winnerUid?: string;
  winnerName?: string;
  winnerKills?: number;
  winnerMatches?: number;
  updatedAtMs: number;
}

export interface ChampionshipStandingEntry {
  rank: number;
  uid: string;
  displayName: string;
  photoURL?: string;
  playerLevel: PlayerLevelName;
  verifiedKills: number;
  verifiedMatches: number;
  anomalyFlag?: boolean;
}

export interface SecurityAlert {
  id: string;
  uid: string;
  userName: string;
  type: 'ip_risk' | 'duplicate_utr' | 'referral_fraud' | 'kill_anomaly' | 'withdrawal_guard';
  severity: 'low' | 'medium' | 'high';
  message: string;
  meta?: Record<string, string | number | boolean>;
  resolved: boolean;
  createdAtMs: number;
}

export interface AuditLogEntry {
  id: string;
  actorUid: string;
  actorRole: 'user' | 'admin' | 'system';
  action: string;
  targetId?: string;
  details: string;
  amountInr?: number;
  createdAtMs: number;
}

export interface UserSessionRecord {
  sessionId: string;
  uid: string;
  deviceLabel: string;
  ipMasked: string;
  lastActiveMs: number;
  createdAtMs: number;
  revoked: boolean;
  riskFlagged?: boolean;
}
