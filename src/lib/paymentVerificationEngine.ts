import {
  EXPECTED_RAZORPAY_SENDER,
  EXPECTED_RAZORPAY_SUBJECT,
  formatExactDecimalInr,
  GMAIL_MONITOR_EMAIL,
  inrToPaise,
  paiseToInr,
  parseAndVerifyRazorpayGmailMessage,
  RAZORPAY_STATIC_QR_ID,
  VERIFIED_RAZORPAY_PAYEE_NAME,
  VERIFIED_RAZORPAY_UPI_DESTINATION,
  type DepositVerificationStatus,
  type EmailAuthSummary,
  type GmailMessagePayload,
  type PaymentVerificationMode,
} from './razorpayGmailVerifier.ts';

export interface GmailMonitorConfig {
  expectedEmail: string;
  connectedEmail?: string;
  connected: boolean;
  syncStatus: 'disconnected' | 'connected' | 'syncing' | 'error' | 'expired';
  mode: PaymentVerificationMode;
  razorpayQrId: string;
  qrDestinationVerified?: boolean;
  qrVerifiedPayeeName?: string;
  qrVerifiedUpiDestination?: string;
  paiseMinOffset: number;
  paiseMaxOffset: number;
  reservationExpiryMinutes: number;
  lastSyncAtMs?: number;
  lastSuccessSyncAtMs?: number;
  lastError?: string;
  tokenExpiresAtMs?: number;
}

export interface VerifiableDepositRecord {
  id: string;
  userId: string;
  userName: string;
  amount: number; // requested wallet credit in ₹ INR
  requestedPaise?: number;
  payablePaise?: number;
  payableAmountInr?: number;
  paiseOffset?: number;
  qrId?: string;
  utrNumber: string;
  normalizedUtr: string;
  referenceNote: string;
  screenshotDataUrl?: string;
  status: 'pending' | 'approved' | 'rejected';
  reservationStatus?: 'active' | 'utr_submitted' | 'completed' | 'expired' | 'cancelled';
  reservationExpiresAtMs?: number;
  verificationStatus?: DepositVerificationStatus;
  razorpayPaymentId?: string;
  gmailMessageId?: string;
  actualPaidPaise?: number;
  actualPaidInr?: number;
  emailUtrOrReference?: string;
  emailQrId?: string;
  emailTimestampMs?: number;
  emailAuthSummary?: EmailAuthSummary;
  verificationNotes?: string;
  rejectionReason?: string;
  reviewedBy?: string;
  duplicateFlag?: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface UnmatchedTransactionRecord {
  id: string;
  gmailMessageId: string;
  paymentId: string;
  amountPaise: number;
  payableAmountInr: number;
  currency: string;
  utrOrReference?: string;
  emailTimestampMs: number;
  status: 'unmatched' | 'under_review' | 'resolved' | 'ignored';
  reason: string;
  candidateDepositIds?: string[];
  resolvedDepositId?: string;
  createdAtMs: number;
}

export interface DuplicatePaymentAlertRecord {
  id: string;
  paymentId: string;
  gmailMessageId: string;
  amountPaise: number;
  reason: string;
  createdAtMs: number;
}

export interface FailedVerificationRecord {
  id: string;
  gmailMessageId: string;
  fromHeader: string;
  subjectHeader: string;
  paymentId?: string;
  amountPaise?: number;
  reason: string;
  authSummary: EmailAuthSummary;
  createdAtMs: number;
}

export interface VerifiableTransactionRecord {
  id: string;
  userId: string;
  userName: string;
  type: 'deposit' | 'spend' | 'win' | 'withdraw' | 'refund' | 'admin_adjust' | 'referral';
  amount: number;
  status: 'pending' | 'completed' | 'rejected';
  description: string;
  referenceId?: string;
  createdAtMs: number;
}

export interface VerifiableUserRecord {
  uid: string;
  displayName: string;
  walletBalance: number;
  totalDeposits: number;
  updatedAtMs: number;
  isBanned?: boolean;
}

export interface VerifiableFinanceState {
  deposits: VerifiableDepositRecord[];
  transactions: VerifiableTransactionRecord[];
  gmailConfig: GmailMonitorConfig;
  processedGmailMessageIds: string[];
  processedPaymentIds: string[];
  processedUtrs: string[];
  unmatchedTransactions: UnmatchedTransactionRecord[];
  duplicatePaymentAlerts: DuplicatePaymentAlertRecord[];
  failedVerifications: FailedVerificationRecord[];
  updatedAtMs: number;
}

export interface VerificationEngineCallbacks {
  makeId: (prefix: string) => string;
  onDepositCredited?: (deposit: VerifiableDepositRecord, user: VerifiableUserRecord) => void;
  onAudit?: (action: string, targetId: string, details: string, amountInr?: number) => void;
  onNotifyUser?: (userId: string, title: string, message: string) => void;
  onNotifyAdmin?: (title: string, message: string) => void;
}

export function createDefaultGmailConfig(): GmailMonitorConfig {
  return {
    expectedEmail: GMAIL_MONITOR_EMAIL,
    connected: false,
    syncStatus: 'disconnected',
    mode: 'monitoring_only',
    razorpayQrId: RAZORPAY_STATIC_QR_ID,
    qrDestinationVerified: true,
    qrVerifiedPayeeName: VERIFIED_RAZORPAY_PAYEE_NAME,
    qrVerifiedUpiDestination: VERIFIED_RAZORPAY_UPI_DESTINATION,
    paiseMinOffset: 1,
    paiseMaxOffset: 99,
    reservationExpiryMinutes: 15,
  };
}

export function expireStaleReservations(
  finance: VerifiableFinanceState,
  now: number
): number {
  let expiredCount = 0;
  for (const dep of finance.deposits) {
    if (
      dep.status === 'pending' &&
      typeof dep.reservationExpiresAtMs === 'number' &&
      dep.reservationExpiresAtMs <= now &&
      (dep.reservationStatus === 'active' || dep.reservationStatus === 'utr_submitted') &&
      dep.verificationStatus !== 'matched_monitoring' &&
      dep.verificationStatus !== 'under_review'
    ) {
      dep.reservationStatus = 'expired';
      dep.verificationStatus = 'expired';
      dep.verificationNotes = 'Reservation window expired before verified payment confirmation.';
      dep.updatedAtMs = now;
      expiredCount += 1;
    }
  }
  return expiredCount;
}

/**
 * Returns every payablePaise value that MUST NOT be assigned to a new reservation:
 * 1) Active / UTR-submitted non-expired pending deposits
 * 2) Matched-monitoring or Under-Review pending deposits
 * 3) Any earlier payment amount that is still unmatched / under_review
 */
export function getBlockedPayablePaiseSet(
  finance: VerifiableFinanceState,
  now: number
): Set<number> {
  const blocked = new Set<number>();

  for (const dep of finance.deposits) {
    if (!dep.payablePaise) continue;
    const isActivePending =
      dep.status === 'pending' &&
      (dep.reservationStatus === 'active' || dep.reservationStatus === 'utr_submitted') &&
      (!dep.reservationExpiresAtMs || dep.reservationExpiresAtMs > now);
    const isProtectedReview =
      dep.status === 'pending' &&
      (dep.verificationStatus === 'under_review' || dep.verificationStatus === 'matched_monitoring');
    if (isActivePending || isProtectedReview) {
      blocked.add(dep.payablePaise);
    }
  }

  for (const item of finance.unmatchedTransactions) {
    if (item.status === 'unmatched' || item.status === 'under_review') {
      blocked.add(item.amountPaise);
    }
  }

  return blocked;
}

export function reserveUniqueDepositInFinance(
  finance: VerifiableFinanceState,
  input: {
    uid: string;
    displayName: string;
    requestedAmountInr: number;
    now: number;
    makeId: (prefix: string) => string;
    preferredOffset?: number;
  }
): VerifiableDepositRecord {
  const { uid, displayName, requestedAmountInr, now, makeId } = input;
  expireStaleReservations(finance, now);

  const cleanRequestedInr = Math.round(requestedAmountInr);
  const requestedPaise = inrToPaise(cleanRequestedInr);
  const cfg = finance.gmailConfig || createDefaultGmailConfig();
  const minOffset = Math.max(1, Math.min(99, Math.floor(cfg.paiseMinOffset || 1)));
  const maxOffset = Math.max(minOffset, Math.min(99, Math.floor(cfg.paiseMaxOffset || 99)));
  const expiryMinutes = Math.max(5, Math.min(60, Math.floor(cfg.reservationExpiryMinutes || 15)));

  const blocked = getBlockedPayablePaiseSet(finance, now);

  const candidates: number[] = [];
  if (
    typeof input.preferredOffset === 'number' &&
    input.preferredOffset >= minOffset &&
    input.preferredOffset <= maxOffset
  ) {
    candidates.push(input.preferredOffset);
  }
  const rest: number[] = [];
  for (let offset = minOffset; offset <= maxOffset; offset += 1) {
    if (offset !== input.preferredOffset) rest.push(offset);
  }
  // Fisher-Yates shuffle for unpredictable paise offsets (e.g. .11, .09, .23, .17)
  for (let i = rest.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  candidates.push(...rest);

  let chosenOffset: number | null = null;
  for (const off of candidates) {
    if (!blocked.has(requestedPaise + off)) {
      chosenOffset = off;
      break;
    }
  }

  if (chosenOffset === null) {
    throw new Error(
      `All unique paise slots for ₹${cleanRequestedInr} are temporarily reserved. Try again in a moment or enter a slightly different amount.`
    );
  }

  const payablePaise = requestedPaise + chosenOffset;
  const payableAmountInr = paiseToInr(payablePaise);
  const safeName = displayName.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 10) || 'PLAYER';
  const id = makeId('dep');
  const referenceNote = `JKES-${safeName}-${formatExactDecimalInr(payablePaise)}`;

  const record: VerifiableDepositRecord = {
    id,
    userId: uid,
    userName: displayName,
    amount: cleanRequestedInr,
    requestedPaise,
    payablePaise,
    payableAmountInr,
    paiseOffset: chosenOffset,
    qrId: cfg.razorpayQrId || RAZORPAY_STATIC_QR_ID,
    utrNumber: '',
    normalizedUtr: '',
    referenceNote,
    status: 'pending',
    reservationStatus: 'active',
    reservationExpiresAtMs: now + expiryMinutes * 60 * 1000,
    verificationStatus: 'pending',
    createdAtMs: now,
    updatedAtMs: now,
  };

  finance.deposits.unshift(record);
  finance.updatedAtMs = now;
  return record;
}

export interface ProcessEmailsResult {
  processedMessages: number;
  matchedMonitoringCount: number;
  autoCreditedCount: number;
  unmatchedCount: number;
  duplicateAlertCount: number;
  failedVerificationCount: number;
  underReviewCount: number;
  skippedAlreadySeen: number;
  abortedDisconnected: boolean;
  creditedDeposits: VerifiableDepositRecord[];
}

export function matchDepositReferenceWithEmail(
  submittedUtrRaw: string,
  paymentId: string | null | undefined,
  emailUtrOrReference: string | null | undefined
): { matched: boolean; reason?: string } {
  const submitted = (submittedUtrRaw || '').trim().replace(/\s+/g, '').toUpperCase();
  const payId = (paymentId || '').trim().toUpperCase();
  const emailRef = (emailUtrOrReference || '').trim().replace(/\s+/g, '').toUpperCase();

  if (!submitted) {
    return {
      matched: false,
      reason: 'Awaiting user-submitted UTR / Transaction ID before crediting wallet.',
    };
  }

  if (submitted.startsWith('PAY_')) {
    if (payId && submitted === payId) {
      return { matched: true };
    }
    return {
      matched: false,
      reason: `Submitted Razorpay Payment ID (${submitted}) does not match email Payment ID (${payId || 'none'}).`,
    };
  }

  if (emailRef) {
    if (submitted === emailRef || (payId && submitted === payId)) {
      return { matched: true };
    }
    return {
      matched: false,
      reason: `Submitted UTR (${submitted}) does not match Razorpay email reference (${emailRef}${payId ? ` / ${payId}` : ''}).`,
    };
  }

  if (payId && submitted === payId) {
    return { matched: true };
  }

  return {
    matched: false,
    reason: `Razorpay email (${payId || 'receipt'}) did not include bank UTR/RRN to cross-verify submitted UTR ${submitted} — held Under Review.`,
  };
}

export function reconcileAwaitingUtrDepositInFinance(
  finance: VerifiableFinanceState,
  users: VerifiableUserRecord[],
  targetDep: VerifiableDepositRecord,
  options: {
    now: number;
    gmailConnected: boolean;
    mode: PaymentVerificationMode;
    requireSubmittedUtr?: boolean;
    expectedQrId?: string;
  },
  callbacks: VerificationEngineCallbacks
): {
  outcome: 'credited' | 'under_review' | 'monitoring' | 'duplicate' | 'skipped';
  reason?: string;
} {
  const {
    now,
    gmailConnected,
    mode,
    requireSubmittedUtr = true,
    expectedQrId = RAZORPAY_STATIC_QR_ID,
  } = options;

  if (!Array.isArray(finance.processedPaymentIds)) {
    finance.processedPaymentIds = [];
  }
  if (!Array.isArray(finance.processedUtrs)) {
    finance.processedUtrs = [];
  }

  if (targetDep.status !== 'pending') {
    return { outcome: 'skipped', reason: 'Deposit already finalized.' };
  }
  if (
    !targetDep.razorpayPaymentId ||
    typeof targetDep.actualPaidPaise !== 'number' ||
    !targetDep.emailAuthSummary?.passed
  ) {
    return { outcome: 'skipped', reason: 'Awaiting verified Razorpay email confirmation.' };
  }

  const paymentId = targetDep.razorpayPaymentId;
  const amountPaise = targetDep.actualPaidPaise;
  const submittedUtr = (targetDep.normalizedUtr || targetDep.utrNumber || '')
    .trim()
    .replace(/\s+/g, '')
    .toUpperCase();

  // Check QR ID if present in email
  if (
    expectedQrId &&
    targetDep.emailQrId &&
    targetDep.emailQrId.toLowerCase() !== expectedQrId.toLowerCase()
  ) {
    const qrReason = `Email QR ID (${targetDep.emailQrId}) does not match permanent Razorpay QR (${expectedQrId}) — held Under Review.`;
    targetDep.verificationStatus = 'under_review';
    targetDep.verificationNotes = qrReason;
    targetDep.updatedAtMs = now;
    callbacks.onAudit?.('QR_ID_MISMATCH_UNDER_REVIEW', targetDep.id, qrReason, targetDep.amount);
    return { outcome: 'under_review', reason: qrReason };
  }

  // Exact payable paise check
  if (typeof targetDep.payablePaise === 'number' && amountPaise !== targetDep.payablePaise) {
    const amtReason = `Paid amount ₹${formatExactDecimalInr(amountPaise)} does not match expected ₹${formatExactDecimalInr(targetDep.payablePaise)} — held Under Review.`;
    targetDep.verificationStatus = 'under_review';
    targetDep.verificationNotes = amtReason;
    targetDep.updatedAtMs = now;
    callbacks.onAudit?.('AMOUNT_MISMATCH_UNDER_REVIEW', targetDep.id, amtReason, targetDep.amount);
    return { outcome: 'under_review', reason: amtReason };
  }

  // Unique Payment ID duplicate check (guard against another already-approved deposit or processedPaymentIds)
  if (
    finance.processedPaymentIds.includes(paymentId) ||
    finance.deposits.some(
      (d) => d.id !== targetDep.id && d.status === 'approved' && d.razorpayPaymentId === paymentId
    )
  ) {
    const dupReason = `Duplicate Razorpay Payment ID ${paymentId} blocked from re-crediting.`;
    targetDep.verificationStatus = 'under_review';
    targetDep.duplicateFlag = true;
    targetDep.verificationNotes = dupReason;
    targetDep.updatedAtMs = now;
    finance.duplicatePaymentAlerts.unshift({
      id: callbacks.makeId('dup'),
      paymentId,
      gmailMessageId: targetDep.gmailMessageId || '',
      amountPaise,
      reason: dupReason,
      createdAtMs: now,
    });
    callbacks.onAudit?.('DUPLICATE_PAYMENT_ID_BLOCKED', paymentId, dupReason, paiseToInr(amountPaise));
    return { outcome: 'duplicate', reason: dupReason };
  }

  // Unique UTR / Transaction ID duplicate check
  const seenUtrs = new Set(finance.processedUtrs.map((u) => u.toUpperCase()));
  if (
    submittedUtr &&
    (seenUtrs.has(submittedUtr) ||
      finance.deposits.some(
        (d) =>
          d.id !== targetDep.id &&
          d.status === 'approved' &&
          (d.normalizedUtr?.toUpperCase() === submittedUtr ||
            d.emailUtrOrReference?.toUpperCase() === submittedUtr)
      ))
  ) {
    const dupUtrReason = `Duplicate Transaction ID / UTR (${submittedUtr}) blocked from re-crediting.`;
    targetDep.verificationStatus = 'under_review';
    targetDep.duplicateFlag = true;
    targetDep.verificationNotes = dupUtrReason;
    targetDep.updatedAtMs = now;
    finance.duplicatePaymentAlerts.unshift({
      id: callbacks.makeId('dup'),
      paymentId,
      gmailMessageId: targetDep.gmailMessageId || '',
      amountPaise,
      reason: dupUtrReason,
      createdAtMs: now,
    });
    callbacks.onAudit?.('DUPLICATE_UTR_BLOCKED', targetDep.id, dupUtrReason, targetDep.amount);
    return { outcome: 'duplicate', reason: dupUtrReason };
  }

  // Require user-submitted UTR
  if (requireSubmittedUtr && !submittedUtr) {
    const waitReason = `Verified Razorpay email (${paymentId}, ₹${formatExactDecimalInr(amountPaise)}) received. Waiting for user to submit UTR / Transaction ID — kept Under Review.`;
    targetDep.verificationStatus = 'under_review';
    targetDep.verificationNotes = waitReason;
    targetDep.updatedAtMs = now;
    callbacks.onAudit?.('AWAITING_USER_UTR_UNDER_REVIEW', targetDep.id, waitReason, targetDep.amount);
    return { outcome: 'under_review', reason: waitReason };
  }

  // Verify user-submitted UTR matches Razorpay email reference / Payment ID
  if (submittedUtr) {
    const refMatch = matchDepositReferenceWithEmail(
      submittedUtr,
      paymentId,
      targetDep.emailUtrOrReference || null
    );
    if (!refMatch.matched) {
      const mismatchReason = refMatch.reason || 'Transaction reference mismatch.';
      targetDep.verificationStatus = 'under_review';
      targetDep.verificationNotes = mismatchReason;
      targetDep.updatedAtMs = now;
      const alreadyLoggedMismatch = finance.unmatchedTransactions.some(
        (u) =>
          u.gmailMessageId === targetDep.gmailMessageId &&
          u.candidateDepositIds?.includes(targetDep.id) &&
          u.status === 'under_review'
      );
      if (!alreadyLoggedMismatch) {
        finance.unmatchedTransactions.unshift({
          id: callbacks.makeId('unm'),
          gmailMessageId: targetDep.gmailMessageId || '',
          paymentId,
          amountPaise,
          payableAmountInr: paiseToInr(amountPaise),
          currency: 'INR',
          utrOrReference: targetDep.emailUtrOrReference || undefined,
          emailTimestampMs: targetDep.emailTimestampMs || now,
          status: 'under_review',
          reason: mismatchReason,
          candidateDepositIds: [targetDep.id],
          createdAtMs: now,
        });
      }
      callbacks.onNotifyAdmin?.(
        'UTR / Email Reference Mismatch (Under Review)',
        `Deposit ${targetDep.id} (${targetDep.userName}, UTR ${submittedUtr}) mismatched Razorpay email (${paymentId}${targetDep.emailUtrOrReference ? ` · Ref ${targetDep.emailUtrOrReference}` : ''}). Held Under Review.`
      );
      callbacks.onAudit?.(
        'PAYMENT_REFERENCE_MISMATCH',
        targetDep.id,
        mismatchReason,
        targetDep.amount
      );
      return { outcome: 'under_review', reason: mismatchReason };
    }
  }

  if (mode === 'monitoring_only') {
    const monNotes = `Verified Razorpay email (${paymentId}, ₹${formatExactDecimalInr(amountPaise)}${submittedUtr ? `, UTR ${submittedUtr}` : ''}) in Monitoring Only Mode. Wallet not auto-credited.`;
    targetDep.verificationStatus = 'matched_monitoring';
    targetDep.verificationNotes = monNotes;
    targetDep.updatedAtMs = now;
    callbacks.onAudit?.(
      'MONITORING_MATCH_LOGGED',
      targetDep.id,
      `Matched ${paymentId} (paid ₹${formatExactDecimalInr(amountPaise)}, requested ₹${targetDep.amount}) in Monitoring Only Mode`,
      targetDep.amount
    );
    return { outcome: 'monitoring', reason: monNotes };
  }

  if (!gmailConnected) {
    const discReason = 'Gmail OAuth disconnected — automatic wallet approvals paused (Under Review).';
    targetDep.verificationStatus = 'under_review';
    targetDep.verificationNotes = discReason;
    targetDep.updatedAtMs = now;
    return { outcome: 'under_review', reason: discReason };
  }

  const targetUser = users.find((u) => u.uid === targetDep.userId);
  if (!targetUser || targetUser.isBanned) {
    const userReason = 'Player account missing or suspended.';
    targetDep.verificationStatus = 'under_review';
    targetDep.verificationNotes = userReason;
    targetDep.updatedAtMs = now;
    return { outcome: 'under_review', reason: userReason };
  }

  const creditAmountInr = Math.max(
    1,
    Math.round(
      typeof targetDep.requestedPaise === 'number'
        ? targetDep.requestedPaise / 100
        : targetDep.amount
    )
  );

  finance.processedPaymentIds.unshift(paymentId);
  if (finance.processedPaymentIds.length > 2000) {
    finance.processedPaymentIds = finance.processedPaymentIds.slice(0, 2000);
  }
  if (submittedUtr && !seenUtrs.has(submittedUtr)) {
    finance.processedUtrs.unshift(submittedUtr);
  }
  const emailRefNorm = (targetDep.emailUtrOrReference || '').trim().toUpperCase();
  if (emailRefNorm && !finance.processedUtrs.includes(emailRefNorm)) {
    finance.processedUtrs.unshift(emailRefNorm);
  }
  if (finance.processedUtrs.length > 4000) {
    finance.processedUtrs = finance.processedUtrs.slice(0, 4000);
  }

  targetDep.status = 'approved';
  targetDep.reservationStatus = 'completed';
  targetDep.verificationStatus = 'success';
  targetDep.reviewedBy = 'AUTO_GMAIL_VERIFIER';
  targetDep.verificationNotes = `Auto-verified via Gmail (${paymentId}${submittedUtr ? `, UTR ${submittedUtr}` : ''}). Paid ₹${formatExactDecimalInr(amountPaise)}; credited exact requested ₹${creditAmountInr}.`;
  targetDep.updatedAtMs = now;

  targetUser.walletBalance = Math.max(
    0,
    Math.round((targetUser.walletBalance || 0) + creditAmountInr)
  );
  targetUser.totalDeposits = Math.max(
    0,
    Math.round((targetUser.totalDeposits || 0) + creditAmountInr)
  );
  targetUser.updatedAtMs = now;

  finance.transactions.unshift({
    id: callbacks.makeId('tx'),
    userId: targetDep.userId,
    userName: targetDep.userName,
    type: 'deposit',
    amount: creditAmountInr,
    status: 'completed',
    description: `Razorpay QR Deposit Verified (Paid ₹${formatExactDecimalInr(amountPaise)} · ${paymentId}${submittedUtr ? ` · UTR ${submittedUtr}` : ''})`,
    referenceId: targetDep.id,
    createdAtMs: now,
  });

  callbacks.onDepositCredited?.(targetDep, targetUser);
  callbacks.onNotifyUser?.(
    targetDep.userId,
    'Deposit Credited (SUCCESS)',
    `₹${creditAmountInr} credited to your wallet after verified Razorpay payment ₹${formatExactDecimalInr(amountPaise)} (${paymentId}).`
  );
  callbacks.onAudit?.(
    'AUTO_DEPOSIT_CREDITED',
    targetDep.id,
    `Credited ₹${creditAmountInr} (paid ₹${formatExactDecimalInr(amountPaise)}, Payment ID: ${paymentId}${submittedUtr ? `, UTR: ${submittedUtr}` : ''})`,
    creditAmountInr
  );

  return { outcome: 'credited' };
}

export function processRazorpayEmailsInState(
  finance: VerifiableFinanceState,
  users: VerifiableUserRecord[],
  emails: GmailMessagePayload[],
  options: {
    now: number;
    gmailConnected: boolean;
    mode: PaymentVerificationMode;
    requireSubmittedUtr?: boolean;
    expectedQrId?: string;
  },
  callbacks: VerificationEngineCallbacks
): ProcessEmailsResult {
  const {
    now,
    gmailConnected,
    mode,
    requireSubmittedUtr = true,
    expectedQrId = RAZORPAY_STATIC_QR_ID,
  } = options;
  const result: ProcessEmailsResult = {
    processedMessages: 0,
    matchedMonitoringCount: 0,
    autoCreditedCount: 0,
    unmatchedCount: 0,
    duplicateAlertCount: 0,
    failedVerificationCount: 0,
    underReviewCount: 0,
    skippedAlreadySeen: 0,
    abortedDisconnected: false,
    creditedDeposits: [],
  };

  if (!Array.isArray(finance.processedUtrs)) {
    finance.processedUtrs = [];
  }

  expireStaleReservations(finance, now);

  if (!gmailConnected) {
    result.abortedDisconnected = true;
    return result;
  }

  const seenMsgIds = new Set(finance.processedGmailMessageIds);
  const seenPayIds = new Set(finance.processedPaymentIds);

  // Pre-filter unseen messages & parse them first so we can detect multiple emails with same amount in one batch
  const unseenParsed = [];
  for (const email of emails) {
    if (!email?.id) continue;
    if (seenMsgIds.has(email.id)) {
      result.skippedAlreadySeen += 1;
      continue;
    }
    const parsed = parseAndVerifyRazorpayGmailMessage(email);
    unseenParsed.push(parsed);
  }

  // Count valid parsed emails per amountPaise in this batch
  const batchAmountCounts = new Map<number, number>();
  for (const p of unseenParsed) {
    if (p.validForVerification && p.amountPaise !== null) {
      batchAmountCounts.set(p.amountPaise, (batchAmountCounts.get(p.amountPaise) || 0) + 1);
    }
  }

  for (const parsed of unseenParsed) {
    result.processedMessages += 1;
    seenMsgIds.add(parsed.gmailMessageId);
    finance.processedGmailMessageIds.unshift(parsed.gmailMessageId);
    if (finance.processedGmailMessageIds.length > 2000) {
      finance.processedGmailMessageIds = finance.processedGmailMessageIds.slice(0, 2000);
    }

    // 1) Email authentication or field verification failure
    if (!parsed.validForVerification || !parsed.paymentId || parsed.amountPaise === null) {
      finance.failedVerifications.unshift({
        id: callbacks.makeId('fail'),
        gmailMessageId: parsed.gmailMessageId,
        fromHeader: parsed.fromHeader,
        subjectHeader: parsed.subjectHeader,
        paymentId: parsed.paymentId || undefined,
        amountPaise: parsed.amountPaise || undefined,
        reason: parsed.failureReason || 'Email authentication or field extraction failed',
        authSummary: parsed.authSummary,
        createdAtMs: now,
      });
      result.failedVerificationCount += 1;
      callbacks.onAudit?.(
        'PAYMENT_VERIFICATION_FAILED',
        parsed.gmailMessageId,
        parsed.failureReason || 'Invalid Razorpay email auth/fields'
      );
      continue;
    }

    const paymentId = parsed.paymentId;
    const amountPaise = parsed.amountPaise;

    // 2) Global Duplicate Payment ID Guard
    if (
      seenPayIds.has(paymentId) ||
      finance.deposits.some((d) => d.razorpayPaymentId === paymentId)
    ) {
      finance.duplicatePaymentAlerts.unshift({
        id: callbacks.makeId('dup'),
        paymentId,
        gmailMessageId: parsed.gmailMessageId,
        amountPaise,
        reason: `Duplicate Razorpay Payment ID ${paymentId} blocked from re-crediting.`,
        createdAtMs: now,
      });
      result.duplicateAlertCount += 1;
      callbacks.onAudit?.(
        'DUPLICATE_PAYMENT_ID_BLOCKED',
        paymentId,
        `Duplicate Payment ID ${paymentId} on message ${parsed.gmailMessageId}`,
        paiseToInr(amountPaise)
      );
      continue;
    }

    // 3) Check QR ID if present in Razorpay email
    if (
      expectedQrId &&
      parsed.qrId &&
      parsed.qrId.toLowerCase() !== expectedQrId.toLowerCase()
    ) {
      const qrMismatchReason = `Email QR ID (${parsed.qrId}) does not match permanent Razorpay QR (${expectedQrId}) — held Under Review.`;
      finance.unmatchedTransactions.unshift({
        id: callbacks.makeId('unm'),
        gmailMessageId: parsed.gmailMessageId,
        paymentId,
        amountPaise,
        payableAmountInr: paiseToInr(amountPaise),
        currency: parsed.currency || 'INR',
        utrOrReference: parsed.utrOrReference || undefined,
        emailTimestampMs: parsed.emailTimestampMs,
        status: 'under_review',
        reason: qrMismatchReason,
        createdAtMs: now,
      });
      result.underReviewCount += 1;
      callbacks.onNotifyAdmin?.('QR ID Mismatch Alert', qrMismatchReason);
      callbacks.onAudit?.(
        'QR_ID_MISMATCH_UNDER_REVIEW',
        paymentId,
        qrMismatchReason,
        paiseToInr(amountPaise)
      );
      continue;
    }

    // Inspect pending active deposits matching exact paid paise
    const existingPendingWithAmount = finance.deposits.filter(
      (d) =>
        d.status === 'pending' &&
        d.payablePaise === amountPaise &&
        d.reservationStatus !== 'expired' &&
        d.reservationStatus !== 'cancelled' &&
        (!d.reservationExpiresAtMs || d.reservationExpiresAtMs >= parsed.emailTimestampMs)
    );

    const expiredDepositsWithAmount = finance.deposits.filter(
      (d) =>
        d.payablePaise === amountPaise &&
        d.status === 'pending' &&
        (d.reservationStatus === 'expired' ||
          (typeof d.reservationExpiresAtMs === 'number' &&
            (d.reservationExpiresAtMs < parsed.emailTimestampMs || d.reservationExpiresAtMs < now)))
    );

    const sameAmountInBatch = (batchAmountCounts.get(amountPaise) || 0) > 1;
    const multipleDepositsMatch = existingPendingWithAmount.length > 1;
    const activeVsExpiredAmbiguous =
      existingPendingWithAmount.length === 0 && expiredDepositsWithAmount.length > 0;

    // 4) Ambiguity check: two payments same amount OR one email matching multiple deposits
    if (sameAmountInBatch || multipleDepositsMatch) {
      for (const d of existingPendingWithAmount) {
        d.verificationStatus = 'under_review';
        d.verificationNotes = sameAmountInBatch
          ? `Multiple Razorpay payments received for ₹${formatExactDecimalInr(amountPaise)} — marked UNDER REVIEW.`
          : `Multiple pending deposits matched ₹${formatExactDecimalInr(amountPaise)} — marked UNDER REVIEW.`;
        d.updatedAtMs = now;
      }
      finance.unmatchedTransactions.unshift({
        id: callbacks.makeId('unm'),
        gmailMessageId: parsed.gmailMessageId,
        paymentId,
        amountPaise,
        payableAmountInr: paiseToInr(amountPaise),
        currency: parsed.currency || 'INR',
        utrOrReference: parsed.utrOrReference || undefined,
        emailTimestampMs: parsed.emailTimestampMs,
        status: 'under_review',
        reason: sameAmountInBatch
          ? `Multiple payments with amount ₹${formatExactDecimalInr(amountPaise)} received`
          : `Ambiguous match across ${existingPendingWithAmount.length} pending deposits`,
        candidateDepositIds: existingPendingWithAmount.map((d) => d.id),
        createdAtMs: now,
      });
      result.underReviewCount += 1;
      callbacks.onAudit?.(
        'PAYMENT_UNDER_REVIEW',
        paymentId,
        `Ambiguous ₹${formatExactDecimalInr(amountPaise)} payment marked UNDER REVIEW`,
        paiseToInr(amountPaise)
      );
      continue;
    }

    // 5) Expired deposit or Wrong/Unmatched amount
    if (existingPendingWithAmount.length === 0) {
      const reason = activeVsExpiredAmbiguous
        ? `Payment ₹${formatExactDecimalInr(amountPaise)} arrived for an EXPIRED deposit reservation (${expiredDepositsWithAmount.map((d) => d.id).join(', ')}) — requires admin review.`
        : `No active pending deposit matches exact paid amount ₹${formatExactDecimalInr(amountPaise)}.`;

      if (activeVsExpiredAmbiguous) {
        for (const exp of expiredDepositsWithAmount) {
          exp.verificationStatus = 'under_review';
          exp.actualPaidPaise = amountPaise;
          exp.actualPaidInr = paiseToInr(amountPaise);
          exp.razorpayPaymentId = paymentId;
          exp.gmailMessageId = parsed.gmailMessageId;
          exp.emailUtrOrReference = parsed.utrOrReference || undefined;
          exp.emailTimestampMs = parsed.emailTimestampMs;
          exp.emailAuthSummary = parsed.authSummary;
          exp.verificationNotes = reason;
          exp.updatedAtMs = now;
        }
      }

      finance.unmatchedTransactions.unshift({
        id: callbacks.makeId('unm'),
        gmailMessageId: parsed.gmailMessageId,
        paymentId,
        amountPaise,
        payableAmountInr: paiseToInr(amountPaise),
        currency: parsed.currency || 'INR',
        utrOrReference: parsed.utrOrReference || undefined,
        emailTimestampMs: parsed.emailTimestampMs,
        status: activeVsExpiredAmbiguous ? 'under_review' : 'unmatched',
        reason,
        candidateDepositIds: expiredDepositsWithAmount.map((d) => d.id),
        createdAtMs: now,
      });
      if (activeVsExpiredAmbiguous) result.underReviewCount += 1;
      else result.unmatchedCount += 1;

      callbacks.onNotifyAdmin?.(
        activeVsExpiredAmbiguous ? 'Expired Deposit Payment Review' : 'Unmatched Razorpay Payment',
        `Received ₹${formatExactDecimalInr(amountPaise)} (Payment ID: ${paymentId}). ${reason}`
      );
      callbacks.onAudit?.(
        activeVsExpiredAmbiguous ? 'EXPIRED_DEPOSIT_PAYMENT_REVIEW' : 'UNMATCHED_PAYMENT_RECORDED',
        paymentId,
        reason,
        paiseToInr(amountPaise)
      );
      continue;
    }

    // 6) Exact 1-to-1 Active Deposit Match Found
    const targetDep = existingPendingWithAmount[0];

    const priorUnmatchedSameAmount = finance.unmatchedTransactions.some(
      (u) =>
        (u.status === 'unmatched' || u.status === 'under_review') &&
        u.amountPaise === amountPaise
    );
    if (priorUnmatchedSameAmount) {
      targetDep.verificationStatus = 'under_review';
      targetDep.verificationNotes = `Blocked auto-credit: an earlier unmatched payment of ₹${formatExactDecimalInr(amountPaise)} is still unresolved.`;
      targetDep.updatedAtMs = now;
      finance.unmatchedTransactions.unshift({
        id: callbacks.makeId('unm'),
        gmailMessageId: parsed.gmailMessageId,
        paymentId,
        amountPaise,
        payableAmountInr: paiseToInr(amountPaise),
        currency: parsed.currency || 'INR',
        utrOrReference: parsed.utrOrReference || undefined,
        emailTimestampMs: parsed.emailTimestampMs,
        status: 'under_review',
        reason: `Unresolved prior payment exists for ₹${formatExactDecimalInr(amountPaise)}`,
        candidateDepositIds: [targetDep.id],
        createdAtMs: now,
      });
      result.underReviewCount += 1;
      continue;
    }

    targetDep.razorpayPaymentId = paymentId;
    targetDep.gmailMessageId = parsed.gmailMessageId;
    targetDep.actualPaidPaise = amountPaise;
    targetDep.actualPaidInr = paiseToInr(amountPaise);
    targetDep.emailUtrOrReference = parsed.utrOrReference || undefined;
    targetDep.emailQrId = parsed.qrId || undefined;
    targetDep.emailTimestampMs = parsed.emailTimestampMs;
    targetDep.emailAuthSummary = parsed.authSummary;
    targetDep.updatedAtMs = now;

    const recon = reconcileAwaitingUtrDepositInFinance(
      finance,
      users,
      targetDep,
      {
        now,
        gmailConnected,
        mode,
        requireSubmittedUtr,
        expectedQrId,
      },
      callbacks
    );

    if (recon.outcome === 'credited') {
      seenPayIds.add(paymentId);
      result.autoCreditedCount += 1;
      result.creditedDeposits.push(targetDep);
    } else if (recon.outcome === 'monitoring') {
      result.matchedMonitoringCount += 1;
    } else if (recon.outcome === 'duplicate') {
      result.duplicateAlertCount += 1;
    } else {
      result.underReviewCount += 1;
    }
  }

  finance.updatedAtMs = now;
  return result;
}

function encodeBase64Url(text: string): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(text, 'utf8')
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  }
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function buildMockRazorpayGmailMessage(params: {
  messageId: string;
  paymentId: string;
  amountText: string;
  timestampMs: number;
  fromHeader?: string;
  subjectHeader?: string;
  spf?: string;
  dkim?: string;
  dmarc?: string;
  includeUtr?: string;
  qrId?: string;
  statusWord?: string;
}): GmailMessagePayload {
  const fromHeader = params.fromHeader ?? `Razorpay <${EXPECTED_RAZORPAY_SENDER}>`;
  const subjectHeader = params.subjectHeader ?? EXPECTED_RAZORPAY_SUBJECT;
  const spf = params.spf ?? 'pass';
  const dkim = params.dkim ?? 'pass';
  const dmarc = params.dmarc ?? 'pass';
  const statusWord = params.statusWord ?? 'Payment successful';
  const qrLine = params.qrId ?? RAZORPAY_STATIC_QR_ID;

  const bodyLines = [
    'Razorpay Payment Receipt - Digital Cash Market',
    `Status: ${statusWord}`,
    `Amount Paid: ${params.amountText}`,
    `Payment ID: ${params.paymentId}`,
    `QR Code: ${qrLine}`,
    params.includeUtr ? `UPI Ref / UTR: ${params.includeUtr}` : 'Method: UPI QR',
  ].join('\n');

  return {
    id: params.messageId,
    internalDate: String(params.timestampMs),
    snippet: bodyLines.slice(0, 140),
    payload: {
      headers: [
        { name: 'From', value: fromHeader },
        { name: 'Subject', value: subjectHeader },
        { name: 'Date', value: new Date(params.timestampMs).toUTCString() },
        {
          name: 'Authentication-Results',
          value: `mx.google.com; dkim=${dkim} header.i=@razorpay.com; spf=${spf} smtp.mailfrom=razorpay.com; dmarc=${dmarc} (p=REJECT)`,
        },
        ...(dkim === 'pass'
          ? [{ name: 'DKIM-Signature', value: 'v=1; a=rsa-sha256; d=razorpay.com; s=rzp;' }]
          : []),
      ],
      mimeType: 'text/plain',
      body: {
        data: encodeBase64Url(bodyLines),
      },
    },
  };
}

export interface VerificationTestScenarioResult {
  id: string;
  name: string;
  passed: boolean;
  details: string;
}

/**
 * Isolated 15-scenario verification runner executing against the REAL reservation,
 * UTR matching, duplicate transaction ID guard, and Gmail verification engine
 * without mutating any production user balance.
 */
export function runPaymentVerificationTestSuite(): VerificationTestScenarioResult[] {
  const results: VerificationTestScenarioResult[] = [];
  const makeFreshEnv = (mode: PaymentVerificationMode = 'automatic_credit') => {
    let seq = 0;
    const makeId = (p: string) => `${p}_test_${++seq}`;
    const finance: VerifiableFinanceState = {
      deposits: [],
      transactions: [],
      gmailConfig: {
        ...createDefaultGmailConfig(),
        razorpayQrId: RAZORPAY_STATIC_QR_ID,
        qrDestinationVerified: true,
        connected: true,
        mode,
      },
      processedGmailMessageIds: [],
      processedPaymentIds: [],
      processedUtrs: [],
      unmatchedTransactions: [],
      duplicatePaymentAlerts: [],
      failedVerifications: [],
      updatedAtMs: 1_700_000_000_000,
    };
    const users: VerifiableUserRecord[] = [
      { uid: 'u1', displayName: 'PlayerOne', walletBalance: 0, totalDeposits: 0, updatedAtMs: 0 },
      { uid: 'u2', displayName: 'PlayerTwo', walletBalance: 0, totalDeposits: 0, updatedAtMs: 0 },
      { uid: 'u3', displayName: 'PlayerThree', walletBalance: 0, totalDeposits: 0, updatedAtMs: 0 },
      { uid: 'u4', displayName: 'PlayerFour', walletBalance: 0, totalDeposits: 0, updatedAtMs: 0 },
      { uid: 'u5', displayName: 'PlayerFive', walletBalance: 0, totalDeposits: 0, updatedAtMs: 0 },
    ];
    return { finance, users, makeId, baseNow: 1_700_000_000_000 };
  };

  const submitTestUtr = (dep: VerifiableDepositRecord, utr: string) => {
    const clean = utr.trim().toUpperCase();
    dep.utrNumber = clean;
    dep.normalizedUtr = clean;
    dep.reservationStatus = 'utr_submitted';
    dep.verificationStatus = 'under_review';
  };

  // 0. Monitoring Only Mode must log match without crediting wallet
  {
    const { finance, users, makeId, baseNow } = makeFreshEnv('monitoring_only');
    const dep = reserveUniqueDepositInFinance(finance, {
      uid: 'u1',
      displayName: 'PlayerOne',
      requestedAmountInr: 100,
      now: baseNow,
      makeId,
      preferredOffset: 11,
    });
    submitTestUtr(dep, '434200000011');
    const email = buildMockRazorpayGmailMessage({
      messageId: 'msg_mon_1',
      paymentId: 'pay_MonMode00001',
      amountText: '₹100.11',
      timestampMs: baseNow + 30_000,
      includeUtr: '434200000011',
    });
    const out = processRazorpayEmailsInState(
      finance,
      users,
      [email],
      { now: baseNow + 35_000, gmailConnected: true, mode: 'monitoring_only' },
      { makeId }
    );
    const passed =
      out.matchedMonitoringCount === 1 &&
      out.autoCreditedCount === 0 &&
      users[0].walletBalance === 0 &&
      dep.verificationStatus === 'matched_monitoring';
    results.push({
      id: 'monitoring_only_mode',
      name: '0. Monitoring Only Mode logs match without auto-crediting wallet',
      passed,
      details: `matchedMonitoring=${out.matchedMonitoringCount}, balance=₹${users[0].walletBalance}`,
    });
  }

  // 1. Test ₹1 successful deposit with matching UTR
  {
    const { finance, users, makeId, baseNow } = makeFreshEnv('automatic_credit');
    const dep = reserveUniqueDepositInFinance(finance, {
      uid: 'u1',
      displayName: 'PlayerOne',
      requestedAmountInr: 1,
      now: baseNow,
      makeId,
      preferredOffset: 7,
    });
    submitTestUtr(dep, '434200000107');
    const email = buildMockRazorpayGmailMessage({
      messageId: 'msg_1inr',
      paymentId: 'pay_OneRupee0001',
      amountText: `₹${formatExactDecimalInr(dep.payablePaise!)}`,
      timestampMs: baseNow + 20_000,
      includeUtr: '434200000107',
    });
    const out = processRazorpayEmailsInState(
      finance,
      users,
      [email],
      { now: baseNow + 25_000, gmailConnected: true, mode: 'automatic_credit' },
      { makeId }
    );
    const passed =
      out.autoCreditedCount === 1 &&
      users[0].walletBalance === 1 &&
      dep.status === 'approved' &&
      dep.actualPaidPaise === 107;
    results.push({
      id: 'test_1_rupee',
      name: '1. ₹1 successful deposit + matching UTR credits exact ₹1 (excluding paise)',
      passed,
      details: `paid=₹${formatExactDecimalInr(dep.payablePaise!)}, walletCredited=₹${users[0].walletBalance}`,
    });
  }

  // 2. Test ₹100.11 unique amount deposit + matching UTR
  {
    const { finance, users, makeId, baseNow } = makeFreshEnv('automatic_credit');
    const dep = reserveUniqueDepositInFinance(finance, {
      uid: 'u1',
      displayName: 'PlayerOne',
      requestedAmountInr: 100,
      now: baseNow,
      makeId,
      preferredOffset: 11,
    });
    submitTestUtr(dep, '434210011001');
    const email = buildMockRazorpayGmailMessage({
      messageId: 'msg_10011',
      paymentId: 'pay_Test10011001',
      amountText: '₹100.11',
      timestampMs: baseNow + 20_000,
      includeUtr: '434210011001',
    });
    processRazorpayEmailsInState(
      finance,
      users,
      [email],
      { now: baseNow + 25_000, gmailConnected: true, mode: 'automatic_credit' },
      { makeId }
    );
    const passed = users[0].walletBalance === 100 && dep.actualPaidPaise === 10011;
    results.push({
      id: 'test_100_11',
      name: '2. ₹100.11 unique amount deposit + matching UTR credits exact ₹100',
      passed,
      details: `payable=₹${dep.payableAmountInr}, wallet=₹${users[0].walletBalance}`,
    });
  }

  // 3. Test ₹100.09 unique amount deposit disambiguation
  {
    const { finance, users, makeId, baseNow } = makeFreshEnv('automatic_credit');
    const depA = reserveUniqueDepositInFinance(finance, {
      uid: 'u1',
      displayName: 'PlayerOne',
      requestedAmountInr: 100,
      now: baseNow,
      makeId,
      preferredOffset: 11,
    });
    submitTestUtr(depA, '434210011999');
    const depB = reserveUniqueDepositInFinance(finance, {
      uid: 'u2',
      displayName: 'PlayerTwo',
      requestedAmountInr: 100,
      now: baseNow,
      makeId,
      preferredOffset: 9,
    });
    submitTestUtr(depB, '434210009002');
    const emailB = buildMockRazorpayGmailMessage({
      messageId: 'msg_10009',
      paymentId: 'pay_Test10009001',
      amountText: 'INR 100.09',
      timestampMs: baseNow + 20_000,
      includeUtr: '434210009002',
    });
    processRazorpayEmailsInState(
      finance,
      users,
      [emailB],
      { now: baseNow + 25_000, gmailConnected: true, mode: 'automatic_credit' },
      { makeId }
    );
    const passed =
      depA.payablePaise === 10011 &&
      depB.payablePaise === 10009 &&
      users[1].walletBalance === 100 &&
      users[0].walletBalance === 0;
    results.push({
      id: 'test_100_09',
      name: '3. ₹100.09 unique amount + UTR credits only PlayerTwo (₹100)',
      passed,
      details: `u1=₹${users[0].walletBalance}, u2=₹${users[1].walletBalance}`,
    });
  }

  // 4. Test duplicate email
  {
    const { finance, users, makeId, baseNow } = makeFreshEnv('automatic_credit');
    const dep = reserveUniqueDepositInFinance(finance, {
      uid: 'u1',
      displayName: 'PlayerOne',
      requestedAmountInr: 100,
      now: baseNow,
      makeId,
      preferredOffset: 23,
    });
    submitTestUtr(dep, '434210023001');
    const email = buildMockRazorpayGmailMessage({
      messageId: 'msg_dup_same',
      paymentId: 'pay_DupEmail0001',
      amountText: '₹100.23',
      timestampMs: baseNow + 20_000,
      includeUtr: '434210023001',
    });
    processRazorpayEmailsInState(
      finance,
      users,
      [email],
      { now: baseNow + 25_000, gmailConnected: true, mode: 'automatic_credit' },
      { makeId }
    );
    const secondRun = processRazorpayEmailsInState(
      finance,
      users,
      [email],
      { now: baseNow + 30_000, gmailConnected: true, mode: 'automatic_credit' },
      { makeId }
    );
    const passed =
      users[0].walletBalance === 100 &&
      secondRun.skippedAlreadySeen === 1 &&
      secondRun.autoCreditedCount === 0;
    results.push({
      id: 'test_duplicate_email',
      name: '4. Duplicate Gmail message ID is idempotent (no double credit)',
      passed,
      details: `wallet=₹${users[0].walletBalance}, skipped=${secondRun.skippedAlreadySeen}`,
    });
  }

  // 5. Test duplicate Payment ID
  {
    const { finance, users, makeId, baseNow } = makeFreshEnv('automatic_credit');
    const d1 = reserveUniqueDepositInFinance(finance, {
      uid: 'u1',
      displayName: 'PlayerOne',
      requestedAmountInr: 100,
      now: baseNow,
      makeId,
      preferredOffset: 11,
    });
    submitTestUtr(d1, '434200000111');
    const d2 = reserveUniqueDepositInFinance(finance, {
      uid: 'u2',
      displayName: 'PlayerTwo',
      requestedAmountInr: 100,
      now: baseNow,
      makeId,
      preferredOffset: 17,
    });
    submitTestUtr(d2, '434200000222');
    const e1 = buildMockRazorpayGmailMessage({
      messageId: 'msg_payid_1',
      paymentId: 'pay_SharedReuse99',
      amountText: '₹100.11',
      timestampMs: baseNow + 20_000,
      includeUtr: '434200000111',
    });
    const e2 = buildMockRazorpayGmailMessage({
      messageId: 'msg_payid_2',
      paymentId: 'pay_SharedReuse99',
      amountText: '₹100.17',
      timestampMs: baseNow + 25_000,
      includeUtr: '434200000222',
    });
    const out = processRazorpayEmailsInState(
      finance,
      users,
      [e1, e2],
      { now: baseNow + 30_000, gmailConnected: true, mode: 'automatic_credit' },
      { makeId }
    );
    const passed =
      users[0].walletBalance === 100 &&
      users[1].walletBalance === 0 &&
      out.duplicateAlertCount === 1;
    results.push({
      id: 'test_duplicate_payment_id',
      name: '5. Duplicate Payment ID across different emails blocked & alerted',
      passed,
      details: `duplicateAlerts=${out.duplicateAlertCount}, u2Wallet=₹${users[1].walletBalance}`,
    });
  }

  // 6. Test wrong amount
  {
    const { finance, users, makeId, baseNow } = makeFreshEnv('automatic_credit');
    const dep = reserveUniqueDepositInFinance(finance, {
      uid: 'u1',
      displayName: 'PlayerOne',
      requestedAmountInr: 100,
      now: baseNow,
      makeId,
      preferredOffset: 11,
    });
    submitTestUtr(dep, '434210055001');
    const wrongEmail = buildMockRazorpayGmailMessage({
      messageId: 'msg_wrong_amt',
      paymentId: 'pay_WrongAmt0001',
      amountText: '₹100.55',
      timestampMs: baseNow + 20_000,
      includeUtr: '434210055001',
    });
    const out = processRazorpayEmailsInState(
      finance,
      users,
      [wrongEmail],
      { now: baseNow + 25_000, gmailConnected: true, mode: 'automatic_credit' },
      { makeId }
    );
    const blockedAfter = getBlockedPayablePaiseSet(finance, baseNow + 30_000);
    const passed =
      users[0].walletBalance === 0 &&
      out.unmatchedCount === 1 &&
      blockedAfter.has(10055);
    results.push({
      id: 'test_wrong_amount',
      name: '6. Wrong payment amount logged as Unmatched & amount locked against reuse',
      passed,
      details: `unmatched=${out.unmatchedCount}, wallet=₹${users[0].walletBalance}, locked10055=${blockedAfter.has(10055)}`,
    });
  }

  // 7. Test multiple users depositing at the same time
  {
    const { finance, users, makeId, baseNow } = makeFreshEnv('automatic_credit');
    const deps = users.map((u, idx) => {
      const d = reserveUniqueDepositInFinance(finance, {
        uid: u.uid,
        displayName: u.displayName,
        requestedAmountInr: 200,
        now: baseNow,
        makeId,
      });
      submitTestUtr(d, `43429900000${idx}`);
      return d;
    });
    const uniquePayables = new Set(deps.map((d) => d.payablePaise));
    const emails = deps.map((d, i) =>
      buildMockRazorpayGmailMessage({
        messageId: `msg_multi_${i}`,
        paymentId: `pay_MultiUser00${i}`,
        amountText: `₹${formatExactDecimalInr(d.payablePaise!)}`,
        timestampMs: baseNow + 10_000 + i * 1000,
        includeUtr: `43429900000${i}`,
      })
    );
    const out = processRazorpayEmailsInState(
      finance,
      users,
      emails,
      { now: baseNow + 20_000, gmailConnected: true, mode: 'automatic_credit' },
      { makeId }
    );
    const allCredited200 = users.every((u) => u.walletBalance === 200);
    const passed = uniquePayables.size === 5 && out.autoCreditedCount === 5 && allCredited200;
    results.push({
      id: 'test_multi_user_concurrent',
      name: '7. Concurrent deposits by 5 users generate distinct paise & credit cleanly',
      passed,
      details: `uniqueAmounts=${uniquePayables.size}/5, credited=${out.autoCreditedCount}/5`,
    });
  }

  // 8. Test delayed payment notification (within active expiry window)
  {
    const { finance, users, makeId, baseNow } = makeFreshEnv('automatic_credit');
    const dep = reserveUniqueDepositInFinance(finance, {
      uid: 'u1',
      displayName: 'PlayerOne',
      requestedAmountInr: 200,
      now: baseNow,
      makeId,
      preferredOffset: 17,
    });
    submitTestUtr(dep, '434220017888');
    const delayedEmail = buildMockRazorpayGmailMessage({
      messageId: 'msg_delayed_notif',
      paymentId: 'pay_DelayedNotif1',
      amountText: '₹200.17',
      timestampMs: baseNow + 8 * 60 * 1000,
      includeUtr: '434220017888',
    });
    const out = processRazorpayEmailsInState(
      finance,
      users,
      [delayedEmail],
      { now: baseNow + 10 * 60 * 1000, gmailConnected: true, mode: 'automatic_credit' },
      { makeId }
    );
    const passed =
      out.autoCreditedCount === 1 && users[0].walletBalance === 200 && dep.status === 'approved';
    results.push({
      id: 'test_delayed_notification',
      name: '8. Delayed Razorpay email inside active window matches & credits ₹200',
      passed,
      details: `wallet=₹${users[0].walletBalance}, status=${dep.verificationStatus}`,
    });
  }

  // 9. Test Gmail disconnection
  {
    const { finance, users, makeId, baseNow } = makeFreshEnv('automatic_credit');
    const dep = reserveUniqueDepositInFinance(finance, {
      uid: 'u1',
      displayName: 'PlayerOne',
      requestedAmountInr: 100,
      now: baseNow,
      makeId,
      preferredOffset: 11,
    });
    submitTestUtr(dep, '434200000909');
    const email = buildMockRazorpayGmailMessage({
      messageId: 'msg_disconn',
      paymentId: 'pay_Disconnected1',
      amountText: '₹100.11',
      timestampMs: baseNow + 10_000,
      includeUtr: '434200000909',
    });
    const out = processRazorpayEmailsInState(
      finance,
      users,
      [email],
      { now: baseNow + 15_000, gmailConnected: false, mode: 'automatic_credit' },
      { makeId }
    );
    const passed = out.abortedDisconnected && out.autoCreditedCount === 0 && users[0].walletBalance === 0;
    results.push({
      id: 'test_gmail_disconnected',
      name: '9. Disconnected Gmail immediately halts automatic wallet approvals',
      passed,
      details: `abortedDisconnected=${out.abortedDisconnected}, wallet=₹${users[0].walletBalance}`,
    });
  }

  // 10. Test invalid email authentication
  {
    const { finance, users, makeId, baseNow } = makeFreshEnv('automatic_credit');
    const dep = reserveUniqueDepositInFinance(finance, {
      uid: 'u1',
      displayName: 'PlayerOne',
      requestedAmountInr: 100,
      now: baseNow,
      makeId,
      preferredOffset: 11,
    });
    submitTestUtr(dep, '434200001010');
    const spoofedEmail = buildMockRazorpayGmailMessage({
      messageId: 'msg_spoofed',
      paymentId: 'pay_SpoofAttempt1',
      amountText: '₹100.11',
      timestampMs: baseNow + 10_000,
      fromHeader: '"no-reply@razorpay.com" <attacker@evil-spoof.example>',
      spf: 'fail',
      dkim: 'fail',
      dmarc: 'fail',
      includeUtr: '434200001010',
    });
    const out = processRazorpayEmailsInState(
      finance,
      users,
      [spoofedEmail],
      { now: baseNow + 15_000, gmailConnected: true, mode: 'automatic_credit' },
      { makeId }
    );
    const passed =
      out.failedVerificationCount === 1 &&
      out.autoCreditedCount === 0 &&
      users[0].walletBalance === 0;
    results.push({
      id: 'test_invalid_email_auth',
      name: '10. Spoofed sender & failed SPF/DKIM/DMARC blocked & logged',
      passed,
      details: `failedVerifications=${out.failedVerificationCount}, wallet=₹${users[0].walletBalance}`,
    });
  }

  // 11. Test expired deposit
  {
    const { finance, users, makeId, baseNow } = makeFreshEnv('automatic_credit');
    const dep = reserveUniqueDepositInFinance(finance, {
      uid: 'u1',
      displayName: 'PlayerOne',
      requestedAmountInr: 100,
      now: baseNow,
      makeId,
      preferredOffset: 11,
    });
    const afterExpiryMs = (dep.reservationExpiresAtMs || baseNow + 900_000) + 60_000;
    const lateEmail = buildMockRazorpayGmailMessage({
      messageId: 'msg_expired_dep',
      paymentId: 'pay_ExpiredDep01',
      amountText: '₹100.11',
      timestampMs: afterExpiryMs,
      includeUtr: '434200001111',
    });
    const out = processRazorpayEmailsInState(
      finance,
      users,
      [lateEmail],
      { now: afterExpiryMs + 5000, gmailConnected: true, mode: 'automatic_credit' },
      { makeId }
    );
    const passed =
      out.autoCreditedCount === 0 &&
      users[0].walletBalance === 0 &&
      dep.verificationStatus === 'under_review' &&
      out.underReviewCount === 1;
    results.push({
      id: 'test_expired_deposit',
      name: '11. Expired deposit never auto-credits; routed to Under Review',
      passed,
      details: `underReview=${out.underReviewCount}, wallet=₹${users[0].walletBalance}, depStatus=${dep.verificationStatus}`,
    });
  }

  // 12. Missing user UTR keeps deposit Under Review & never auto-credits; then out-of-order UTR submission credits!
  {
    const { finance, users, makeId, baseNow } = makeFreshEnv('automatic_credit');
    const dep = reserveUniqueDepositInFinance(finance, {
      uid: 'u1',
      displayName: 'PlayerOne',
      requestedAmountInr: 150,
      now: baseNow,
      makeId,
      preferredOffset: 29,
    });
    const email = buildMockRazorpayGmailMessage({
      messageId: 'msg_wait_utr',
      paymentId: 'pay_WaitUtr00001',
      amountText: '₹150.29',
      timestampMs: baseNow + 15_000,
      includeUtr: '434215029777',
    });
    const firstPass = processRazorpayEmailsInState(
      finance,
      users,
      [email],
      { now: baseNow + 20_000, gmailConnected: true, mode: 'automatic_credit', requireSubmittedUtr: true },
      { makeId }
    );
    const heldBeforeUtr =
      firstPass.autoCreditedCount === 0 &&
      firstPass.underReviewCount === 1 &&
      users[0].walletBalance === 0 &&
      dep.verificationStatus === 'under_review';

    submitTestUtr(dep, '434215029777');
    const afterUtrPass = reconcileAwaitingUtrDepositInFinance(
      finance,
      users,
      dep,
      { now: baseNow + 25_000, gmailConnected: true, mode: 'automatic_credit', requireSubmittedUtr: true },
      { makeId }
    );
    const passed =
      heldBeforeUtr &&
      afterUtrPass.outcome === 'credited' &&
      users[0].walletBalance === 150 &&
      dep.status === 'approved';
    results.push({
      id: 'test_out_of_order_utr_submission',
      name: '12. Email before UTR stays Under Review; matching UTR submission auto-credits',
      passed,
      details: `heldBeforeUtr=${heldBeforeUtr}, afterUtr=${afterUtrPass.outcome}, wallet=₹${users[0].walletBalance}`,
    });
  }

  // 13. UTR Mismatch held Under Review (never auto-credits)
  {
    const { finance, users, makeId, baseNow } = makeFreshEnv('automatic_credit');
    const dep = reserveUniqueDepositInFinance(finance, {
      uid: 'u1',
      displayName: 'PlayerOne',
      requestedAmountInr: 100,
      now: baseNow,
      makeId,
      preferredOffset: 33,
    });
    submitTestUtr(dep, '999988887777');
    const email = buildMockRazorpayGmailMessage({
      messageId: 'msg_utr_mismatch',
      paymentId: 'pay_UtrMismatch1',
      amountText: '₹100.33',
      timestampMs: baseNow + 15_000,
      includeUtr: '434210033444',
    });
    const out = processRazorpayEmailsInState(
      finance,
      users,
      [email],
      { now: baseNow + 20_000, gmailConnected: true, mode: 'automatic_credit', requireSubmittedUtr: true },
      { makeId }
    );
    const passed =
      out.autoCreditedCount === 0 &&
      out.underReviewCount === 1 &&
      users[0].walletBalance === 0 &&
      dep.verificationStatus === 'under_review';
    results.push({
      id: 'test_utr_mismatch_under_review',
      name: '13. Mismatched user UTR vs Razorpay email keeps deposit Under Review',
      passed,
      details: `underReview=${out.underReviewCount}, wallet=₹${users[0].walletBalance}`,
    });
  }

  // 14. Wrong QR ID in Razorpay email blocked to Under Review
  {
    const { finance, users, makeId, baseNow } = makeFreshEnv('automatic_credit');
    const dep = reserveUniqueDepositInFinance(finance, {
      uid: 'u1',
      displayName: 'PlayerOne',
      requestedAmountInr: 100,
      now: baseNow,
      makeId,
      preferredOffset: 41,
    });
    submitTestUtr(dep, '434210041555');
    const wrongQrEmail = buildMockRazorpayGmailMessage({
      messageId: 'msg_wrong_qr',
      paymentId: 'pay_WrongQr00001',
      amountText: '₹100.41',
      timestampMs: baseNow + 15_000,
      includeUtr: '434210041555',
      qrId: 'qr_OTHERQR123456',
    });
    const out = processRazorpayEmailsInState(
      finance,
      users,
      [wrongQrEmail],
      {
        now: baseNow + 20_000,
        gmailConnected: true,
        mode: 'automatic_credit',
        expectedQrId: RAZORPAY_STATIC_QR_ID,
      },
      { makeId }
    );
    const passed =
      out.autoCreditedCount === 0 &&
      out.underReviewCount === 1 &&
      users[0].walletBalance === 0;
    results.push({
      id: 'test_wrong_qr_id_blocked',
      name: '14. Payment to non-permanent QR ID blocked to Under Review',
      passed,
      details: `underReview=${out.underReviewCount}, wallet=₹${users[0].walletBalance}`,
    });
  }

  return results;
}
