import type { Timestamp } from 'firebase/firestore';
import type { PlayerLevelName } from '../lib/levels';
import type {
  DepositVerificationStatus,
  EmailAuthSummary,
  PaymentVerificationMode,
} from '../lib/razorpayGmailVerifier';
import type {
  DuplicatePaymentAlertRecord,
  FailedVerificationRecord,
  GmailMonitorConfig,
  UnmatchedTransactionRecord,
  VerificationTestScenarioResult,
} from '../lib/paymentVerificationEngine';

export type MatchType = 'Solo' | 'Duo' | 'Squad';
export type RewardType = 'per_kill' | 'top_prize';
export type BurmundaEntryFee = 30 | 60;
export type MatchStatus = 'upcoming' | 'live' | 'completed' | 'cancelled';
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
export type {
  DepositVerificationStatus,
  DuplicatePaymentAlertRecord,
  EmailAuthSummary,
  FailedVerificationRecord,
  GmailMonitorConfig,
  PaymentVerificationMode,
  PlayerLevelName,
  UnmatchedTransactionRecord,
  VerificationTestScenarioResult,
};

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
  adminUpiId?: string;
  adminUpiName?: string;
  minDeposit: number;
  minWithdrawal: number;
  rulesText: string;
  whatsappUrl?: string;
  telegramUrl?: string;
  supportEmail?: string;
  dailyScheduleNote?: string;
  prizeTemplates?: string;
  heroNotice?: string;
  razorpayQrId?: string;
  razorpayQrImageUrl?: string;
  qrDestinationVerified?: boolean;
  qrVerifiedPayeeName?: string;
  qrVerifiedUpiDestination?: string;
  qrVerifiedAtMs?: number;
  modeArtwork?: {
    Solo?: string;
    Duo?: string;
    Squad?: string;
  };
  updatedAt: Timestamp;
}

export interface DepositRequest {
  id: string;
  userId: string;
  userName: string;
  amount: number;
  requestedPaise?: number;
  payablePaise?: number;
  payableAmountInr?: number;
  paiseOffset?: number;
  qrId?: string;
  utrNumber: string;
  referenceNote: string;
  screenshotDataUrl?: string;
  status: RequestStatus;
  reservationStatus?: 'active' | 'utr_submitted' | 'completed' | 'expired' | 'cancelled';
  reservationExpiresAtMs?: number;
  verificationStatus?: DepositVerificationStatus;
  razorpayPaymentId?: string;
  gmailMessageId?: string;
  actualPaidPaise?: number;
  actualPaidInr?: number;
  emailUtrOrReference?: string;
  emailTimestampMs?: number;
  emailAuthSummary?: EmailAuthSummary;
  verificationNotes?: string;
  rejectionReason?: string;
  reviewedBy?: string;
  duplicateFlag?: boolean;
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
  tournamentGroup?: 'burmunda_classic' | 'other';
  matchType: MatchType;
  rewardType: RewardType;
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
  registrationStatus?: RegistrationStatus;
  sequenceOrder?: number;
  cycleNumber?: number;
  recoveryResolved?: boolean;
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
  confirmedKills: number;
  resultPosition: number;
  prizeWon: number;
  prizePaid?: boolean;
  joinedAt: Timestamp;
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
