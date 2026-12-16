import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User as FirebaseUser } from 'firebase/auth';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  ADMIN_BOOTSTRAP_EMAIL,
  DEFAULT_SETTINGS,
  SLOT_DEFAULTS,
} from '../lib/constants';
import type {
  AppNotification,
  DepositRequest,
  MatchParticipant,
  MatchType,
  PlatformSettings,
  PlayerReport,
  ProfileChangeLog,
  PublicWinner,
  RoomSecret,
  TournamentMatch,
  UserProfile,
  WalletTransaction,
  WithdrawalRequest,
} from '../types';

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function isVerifiedAdminEmail(user: FirebaseUser | null): boolean {
  if (!user) return false;
  return (
    user.email?.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL.toLowerCase() &&
    user.emailVerified === true
  );
}

export async function ensureUserProfile(
  firebaseUser: FirebaseUser,
  authProvider: 'google' | 'apple' | 'mobile',
  mobileOverride?: string
): Promise<{ profile: UserProfile; isAdmin: boolean }> {
  const uid = firebaseUser.uid;
  const userRef = doc(db, 'users', uid);
  const adminRef = doc(db, 'admins', uid);

  let isAdmin = isVerifiedAdminEmail(firebaseUser);

  try {
    const adminSnap = await getDoc(adminRef);
    if (adminSnap.exists()) {
      isAdmin = true;
    } else if (isAdmin) {
      await setDoc(adminRef, {
        uid,
        email: firebaseUser.email || ADMIN_BOOTSTRAP_EMAIL,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    if (!isAdmin) {
      // Non-admins reading admins/{uid} are allowed by isOwner(uid)
      handleFirestoreError(err, OperationType.GET, `admins/${uid}`);
    }
  }

  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const data = snap.data() as UserProfile;
      if (data.role === 'admin') isAdmin = true;

      const googleEmail = (firebaseUser.email || '').slice(0, 120);
      const googlePhoto = (firebaseUser.photoURL || '').slice(0, 500);
      const googleName = (firebaseUser.displayName || '').slice(0, 60);

      const needsEmailSync = Boolean(googleEmail && googleEmail !== (data.email || ''));
      const needsPhotoSync = Boolean(googlePhoto && googlePhoto !== (data.photoURL || ''));
      const needsNameSync = Boolean(!data.displayName && googleName);

      if (needsEmailSync || needsPhotoSync || needsNameSync) {
        const patch: Record<string, unknown> = {
          updatedAt: serverTimestamp(),
        };
        if (needsEmailSync) patch.email = googleEmail;
        if (needsPhotoSync) patch.photoURL = googlePhoto;
        if (needsNameSync) patch.displayName = googleName;
        try {
          await updateDoc(userRef, patch);
          const refreshed = await getDoc(userRef);
          if (refreshed.exists()) {
            return { profile: refreshed.data() as UserProfile, isAdmin };
          }
        } catch {
          // Non-fatal sync fallback; return existing profile
        }
      }

      return { profile: data, isAdmin };
    }

    const cleanName = (
      firebaseUser.displayName ||
      firebaseUser.email?.split('@')[0] ||
      (mobileOverride ? `Player ${mobileOverride.slice(-4)}` : 'FF Warrior')
    ).slice(0, 60);

    const newProfilePayload = {
      uid,
      displayName: cleanName,
      email: (firebaseUser.email || '').slice(0, 120),
      photoURL: (firebaseUser.photoURL || '').slice(0, 500),
      authProvider,
      ffUid: '',
      mobileNumber: (mobileOverride || '').slice(0, 20),
      upiId: '',
      profileCompleted: true,
      role: isAdmin ? 'admin' : 'user',
      isBanned: false,
      banReason: '',
      walletBalance: 0,
      totalDeposits: 0,
      totalWinnings: 0,
      totalSpent: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(userRef, newProfilePayload);
    const createdSnap = await getDoc(userRef);
    return { profile: createdSnap.data() as UserProfile, isAdmin };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}

export async function updateUserProfile(
  uid: string,
  current: UserProfile,
  updates: {
    displayName: string;
    ffUid: string;
    mobileNumber: string;
    upiId: string;
  }
): Promise<UserProfile> {
  const userRef = doc(db, 'users', uid);
  const batch = writeBatch(db);

  const cleanDisplay = updates.displayName.trim().slice(0, 60);
  const cleanFf = updates.ffUid.trim().slice(0, 24);
  const cleanMobile = updates.mobileNumber.trim().slice(0, 20);
  const cleanUpi = updates.upiId.trim().slice(0, 80);

  const profileCompleted = cleanFf.length >= 5 && cleanMobile.length >= 10;

  batch.update(userRef, {
    displayName: cleanDisplay,
    ffUid: cleanFf,
    mobileNumber: cleanMobile,
    upiId: cleanUpi,
    profileCompleted,
    updatedAt: serverTimestamp(),
  });

  const trackedFields: Array<['displayName' | 'ffUid' | 'mobileNumber' | 'upiId', string, string]> = [
    ['displayName', current.displayName || '', cleanDisplay],
    ['ffUid', current.ffUid || '', cleanFf],
    ['mobileNumber', current.mobileNumber || '', cleanMobile],
    ['upiId', current.upiId || '', cleanUpi],
  ];

  for (const [field, oldVal, newVal] of trackedFields) {
    if (oldVal !== newVal) {
      const logId = makeId('chg');
      const logRef = doc(db, 'users', uid, 'profile_changes', logId);
      batch.set(logRef, {
        uid,
        field,
        oldValue: oldVal.slice(0, 120),
        newValue: newVal.slice(0, 120),
        changedAt: serverTimestamp(),
      });
    }
  }

  try {
    await batch.commit();
    const updated = await getDoc(userRef);
    return updated.data() as UserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function getPlatformSettings(): Promise<PlatformSettings> {
  const ref = doc(db, 'settings', 'platform');
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as PlatformSettings;
    }
    return {
      ...DEFAULT_SETTINGS,
      updatedAt: Timestamp.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'settings/platform');
  }
}

export async function savePlatformSettings(
  updates: Omit<PlatformSettings, 'updatedAt'>
): Promise<void> {
  const ref = doc(db, 'settings', 'platform');
  try {
    await setDoc(ref, {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/platform');
  }
}

export async function getMatches(maxItems = 50): Promise<TournamentMatch[]> {
  try {
    const q = query(
      collection(db, 'matches'),
      orderBy('scheduledAt', 'asc'),
      limit(maxItems)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as TournamentMatch);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'matches');
  }
}

export async function getPublicWinners(maxItems = 15): Promise<PublicWinner[]> {
  try {
    const q = query(
      collection(db, 'public_winners'),
      orderBy('createdAt', 'desc'),
      limit(maxItems)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as PublicWinner);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'public_winners');
  }
}

export async function getUserJoinedMatches(uid: string): Promise<MatchParticipant[]> {
  try {
    const q = query(
      collection(db, 'users', uid, 'joined_matches'),
      orderBy('joinedAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as MatchParticipant);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}/joined_matches`);
  }
}

export async function joinMatch(
  user: UserProfile,
  match: TournamentMatch
): Promise<void> {
  if (user.isBanned) {
    throw new Error('Your account is suspended and cannot join matches.');
  }
  if (!user.ffUid || user.ffUid.length < 5 || !user.mobileNumber || user.mobileNumber.length < 10) {
    throw new Error('Please complete your Free Fire UID and mobile number in Profile first.');
  }

  const matchRef = doc(db, 'matches', match.id);
  const userRef = doc(db, 'users', user.uid);
  const participantRef = doc(db, 'matches', match.id, 'participants', user.uid);
  const userJoinMirrorRef = doc(db, 'users', user.uid, 'joined_matches', match.id);
  const txId = makeId('tx');
  const txRef = doc(db, 'transactions', txId);

  try {
    await runTransaction(db, async (tx) => {
      const [matchSnap, userSnap, partSnap] = await Promise.all([
        tx.get(matchRef),
        tx.get(userRef),
        tx.get(participantRef),
      ]);

      if (!matchSnap.exists()) {
        throw new Error('Match not found.');
      }
      if (!userSnap.exists()) {
        throw new Error('User profile not found.');
      }
      if (partSnap.exists()) {
        throw new Error('You have already joined this match.');
      }

      const freshMatch = matchSnap.data() as TournamentMatch;
      const freshUser = userSnap.data() as UserProfile;

      if (freshUser.isBanned) {
        throw new Error('Account banned.');
      }
      if (freshMatch.status !== 'upcoming') {
        throw new Error('Registration is closed for this match.');
      }
      if (freshMatch.slotsFilled >= freshMatch.maxSlots) {
        throw new Error('All slots are full.');
      }
      if (freshUser.walletBalance < freshMatch.entryFee) {
        throw new Error('Insufficient wallet balance. Please deposit ₹ first.');
      }

      const participantData = {
        uid: user.uid,
        matchId: freshMatch.id,
        matchTitle: freshMatch.title,
        matchType: freshMatch.matchType,
        displayName: freshUser.displayName,
        ffUid: freshUser.ffUid || '',
        mobileNumber: freshUser.mobileNumber || '',
        entryFee: freshMatch.entryFee,
        paymentStatus: 'paid',
        resultPosition: 0,
        prizeWon: 0,
        joinedAt: serverTimestamp(),
      };

      tx.set(participantRef, participantData);
      tx.set(userJoinMirrorRef, participantData);

      tx.update(matchRef, {
        slotsFilled: freshMatch.slotsFilled + 1,
        updatedAt: serverTimestamp(),
      });

      if (freshMatch.entryFee > 0) {
        tx.update(userRef, {
          walletBalance: freshUser.walletBalance - freshMatch.entryFee,
          totalSpent: freshUser.totalSpent + freshMatch.entryFee,
          lastJoinMatchId: freshMatch.id,
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(txRef, {
        id: txId,
        userId: user.uid,
        userName: freshUser.displayName,
        type: 'spend',
        amount: freshMatch.entryFee,
        status: 'completed',
        description: `Joined ${freshMatch.title} (${freshMatch.matchType})`,
        referenceId: freshMatch.id,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && (
      error.message.includes('Insufficient wallet balance') ||
      error.message.includes('already joined') ||
      error.message.includes('slots are full') ||
      error.message.includes('closed') ||
      error.message.includes('suspended') ||
      error.message.includes('complete your Free Fire')
    )) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `matches/${match.id}/participants/${user.uid}`);
  }
}

export async function fetchRoomSecret(
  matchId: string
): Promise<{ locked: boolean; secret?: RoomSecret }> {
  try {
    const snap = await getDoc(doc(db, 'matches', matchId, 'room_secrets', 'credentials'));
    if (!snap.exists()) {
      return { locked: false };
    }
    return { locked: false, secret: snap.data() as RoomSecret };
  } catch {
    // Firestore rule denies reads before unlockAt or by non-participants
    return { locked: true };
  }
}

export async function submitDepositRequest(
  user: UserProfile,
  amount: number,
  utrNumber: string
): Promise<void> {
  const cleanUtr = utrNumber.trim().replace(/\s+/g, '').toUpperCase();
  const depId = makeId('dep');
  const safeName = user.displayName.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 10) || 'PLAYER';
  const referenceNote = `JKES-${safeName}-${Math.round(amount)}`;

  const payload: Record<string, unknown> = {
    id: depId,
    userId: user.uid,
    userName: user.displayName,
    amount: Math.round(amount),
    utrNumber: cleanUtr,
    referenceNote,
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'deposits', depId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `deposits/${depId}`);
  }
}

export async function getUserDeposits(uid: string): Promise<DepositRequest[]> {
  try {
    const q = query(
      collection(db, 'deposits'),
      where('userId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as DepositRequest)
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'deposits');
  }
}

export async function submitWithdrawalRequest(
  user: UserProfile,
  amount: number,
  upiId: string
): Promise<void> {
  const wdId = makeId('wd');
  try {
    await setDoc(doc(db, 'withdrawals', wdId), {
      id: wdId,
      userId: user.uid,
      userName: user.displayName,
      amount: Math.round(amount),
      upiId: upiId.trim(),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `withdrawals/${wdId}`);
  }
}

export async function getUserWithdrawals(uid: string): Promise<WithdrawalRequest[]> {
  try {
    const q = query(
      collection(db, 'withdrawals'),
      where('userId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as WithdrawalRequest)
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'withdrawals');
  }
}

export async function getUserTransactions(uid: string): Promise<WalletTransaction[]> {
  try {
    const q = query(
      collection(db, 'transactions'),
      where('userId', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as WalletTransaction)
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'transactions');
  }
}

export async function getUserNotifications(uid: string): Promise<AppNotification[]> {
  try {
    const [personalSnap, globalSnap] = await Promise.all([
      getDocs(query(collection(db, 'notifications'), where('userId', '==', uid), limit(40))),
      getDocs(query(collection(db, 'notifications'), where('userId', '==', 'ALL'), limit(20))),
    ]);
    const merged = [
      ...personalSnap.docs.map((d) => d.data() as AppNotification),
      ...globalSnap.docs.map((d) => d.data() as AppNotification),
    ];
    return merged.sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'notifications');
  }
}

export async function markNotificationRead(notifId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notifId), { isRead: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${notifId}`);
  }
}

export async function submitPlayerReport(
  user: UserProfile,
  reportedFfUid: string,
  reason: string,
  matchTitle?: string
): Promise<void> {
  const repId = makeId('rep');
  try {
    await setDoc(doc(db, 'reports', repId), {
      id: repId,
      reporterUid: user.uid,
      reporterName: user.displayName,
      reportedFfUid: reportedFfUid.trim(),
      matchTitle: (matchTitle || '').trim(),
      reason: reason.trim(),
      status: 'open',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `reports/${repId}`);
  }
}

// ==========================================
// ADMIN OPERATIONS
// ==========================================

export async function adminGetAllDeposits(): Promise<DepositRequest[]> {
  try {
    const snap = await getDocs(query(collection(db, 'deposits'), orderBy('createdAt', 'desc'), limit(150)));
    return snap.docs.map((d) => d.data() as DepositRequest);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'deposits');
  }
}

export async function adminApproveDeposit(deposit: DepositRequest, adminUid: string): Promise<void> {
  const depRef = doc(db, 'deposits', deposit.id);
  const userRef = doc(db, 'users', deposit.userId);
  const txId = makeId('tx');
  const notifId = makeId('notif');

  try {
    await runTransaction(db, async (tx) => {
      const depSnap = await tx.get(depRef);
      if (!depSnap.exists()) throw new Error('Deposit not found.');
      const current = depSnap.data() as DepositRequest;
      if (current.status !== 'pending') throw new Error('Deposit already processed.');

      tx.update(depRef, {
        status: 'approved',
        reviewedBy: adminUid,
        updatedAt: serverTimestamp(),
      });
      tx.update(userRef, {
        walletBalance: increment(deposit.amount),
        totalDeposits: increment(deposit.amount),
        updatedAt: serverTimestamp(),
      });
      tx.set(doc(db, 'transactions', txId), {
        id: txId,
        userId: deposit.userId,
        userName: deposit.userName,
        type: 'deposit',
        amount: deposit.amount,
        status: 'completed',
        description: `UPI Deposit Approved (UTR: ${deposit.utrNumber})`,
        referenceId: deposit.id,
        createdAt: serverTimestamp(),
      });
      tx.set(doc(db, 'notifications', notifId), {
        id: notifId,
        userId: deposit.userId,
        title: 'Deposit Approved',
        message: `₹${deposit.amount} has been credited to your wallet (UTR: ${deposit.utrNumber}).`,
        category: 'wallet',
        isRead: false,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `deposits/${deposit.id}`);
  }
}

export async function syncVerifiedDepositCreditToFirestore(
  deposit: DepositRequest,
  authoritativeUser?: { walletBalance?: number; totalDeposits?: number }
): Promise<boolean> {
  if (!deposit?.id || !deposit?.userId) return false;
  if (!isVerifiedAdminEmail(auth.currentUser)) return false;

  const creditAmount = Math.max(
    1,
    Math.round(
      typeof deposit.requestedPaise === 'number'
        ? deposit.requestedPaise / 100
        : deposit.amount
    )
  );
  const safeUtr = (
    deposit.utrNumber ||
    deposit.razorpayPaymentId ||
    deposit.emailUtrOrReference ||
    'VERIFIED_QR'
  )
    .replace(/\s+/g, '')
    .slice(0, 40);
  const paddedUtr = safeUtr.length >= 6 ? safeUtr : `${safeUtr}_QRPAY`.slice(0, 40);
  const safeRefNote = (deposit.referenceNote || `JKES-${deposit.id}`)
    .trim()
    .slice(0, 80);
  const finalRefNote = safeRefNote.length >= 3 ? safeRefNote : `JKES_${deposit.id}`.slice(0, 80);
  const safeUserName = (deposit.userName || 'Player').trim().slice(0, 60) || 'Player';
  const reviewedBy = (deposit.reviewedBy || 'AUTO_GMAIL_VERIFIED').slice(0, 128);

  const sentinelTxId = `tx_sync_${deposit.id}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  const notifId = `notif_sync_${deposit.id}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  const depositRef = doc(db, 'deposits', deposit.id);
  const userRef = doc(db, 'users', deposit.userId);
  const sentinelRef = doc(db, 'transactions', sentinelTxId);
  const notifRef = doc(db, 'notifications', notifId);

  try {
    let synced = false;
    await runTransaction(db, async (tx) => {
      const [sentinelSnap, depSnap, userSnap] = await Promise.all([
        tx.get(sentinelRef),
        tx.get(depositRef),
        tx.get(userRef),
      ]);

      if (sentinelSnap.exists()) {
        return;
      }

      const existingDep = depSnap.exists() ? (depSnap.data() as DepositRequest) : null;
      if (existingDep?.status === 'approved') {
        tx.set(sentinelRef, {
          id: sentinelTxId,
          userId: deposit.userId,
          userName: safeUserName,
          type: 'deposit',
          amount: creditAmount,
          status: 'completed',
          description: `Razorpay QR Deposit Synced (${paddedUtr})`.slice(0, 200),
          referenceId: deposit.id,
          createdAt: serverTimestamp(),
        });
        return;
      }

      if (userSnap.exists()) {
        const currentUser = userSnap.data() as UserProfile;
        const currentWallet = Math.max(0, Math.round(Number(currentUser.walletBalance) || 0));
        const currentTotalDep = Math.max(0, Math.round(Number(currentUser.totalDeposits) || 0));
        const targetWallet =
          typeof authoritativeUser?.walletBalance === 'number'
            ? Math.max(currentWallet, Math.round(authoritativeUser.walletBalance))
            : currentWallet + creditAmount;
        const targetTotalDep =
          typeof authoritativeUser?.totalDeposits === 'number'
            ? Math.max(currentTotalDep, Math.round(authoritativeUser.totalDeposits))
            : currentTotalDep + creditAmount;

        tx.update(userRef, {
          walletBalance: targetWallet,
          totalDeposits: targetTotalDep,
          updatedAt: serverTimestamp(),
        });
      }

      if (creditAmount >= 50) {
        if (depSnap.exists()) {
          tx.update(depositRef, {
            status: 'approved',
            utrNumber: paddedUtr,
            reviewedBy,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(depositRef, {
            id: deposit.id,
            userId: deposit.userId,
            userName: safeUserName,
            amount: creditAmount,
            utrNumber: paddedUtr,
            referenceNote: finalRefNote,
            status: 'approved',
            reviewedBy,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }

      tx.set(sentinelRef, {
        id: sentinelTxId,
        userId: deposit.userId,
        userName: safeUserName,
        type: 'deposit',
        amount: creditAmount,
        status: 'completed',
        description: `Razorpay QR Deposit Verified (${deposit.razorpayPaymentId || paddedUtr})`.slice(0, 200),
        referenceId: deposit.id,
        createdAt: serverTimestamp(),
      });

      tx.set(notifRef, {
        id: notifId,
        userId: deposit.userId,
        title: 'Deposit Credited (SUCCESS)',
        message: `₹${creditAmount} credited to your wallet via Razorpay QR (${deposit.razorpayPaymentId || paddedUtr}).`.slice(0, 400),
        category: 'wallet',
        isRead: false,
        createdAt: serverTimestamp(),
      });

      synced = true;
    });
    return synced;
  } catch (err) {
    console.warn('Firestore deposit sync notice (non-fatal):', err);
    return false;
  }
}

export async function adminRejectDeposit(
  deposit: DepositRequest,
  reason: string,
  adminUid: string
): Promise<void> {
  const depRef = doc(db, 'deposits', deposit.id);
  const txId = makeId('tx');
  const notifId = makeId('notif');

  const batch = writeBatch(db);
  batch.update(depRef, {
    status: 'rejected',
    rejectionReason: reason.trim() || 'UTR verification failed',
    reviewedBy: adminUid,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'transactions', txId), {
    id: txId,
    userId: deposit.userId,
    userName: deposit.userName,
    type: 'deposit',
    amount: deposit.amount,
    status: 'rejected',
    description: `Deposit Rejected: ${reason.trim() || 'Verification failed'}`,
    referenceId: deposit.id,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'notifications', notifId), {
    id: notifId,
    userId: deposit.userId,
    title: 'Deposit Rejected',
    message: `Your ₹${deposit.amount} deposit (UTR: ${deposit.utrNumber}) was rejected. Reason: ${reason.trim() || 'UTR not matched'}`,
    category: 'wallet',
    isRead: false,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `deposits/${deposit.id}`);
  }
}

export async function adminGetAllWithdrawals(): Promise<WithdrawalRequest[]> {
  try {
    const snap = await getDocs(query(collection(db, 'withdrawals'), orderBy('createdAt', 'desc'), limit(150)));
    return snap.docs.map((d) => d.data() as WithdrawalRequest);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'withdrawals');
  }
}

export async function adminApproveWithdrawal(
  withdrawal: WithdrawalRequest,
  adminUid: string
): Promise<void> {
  const wdRef = doc(db, 'withdrawals', withdrawal.id);
  const userRef = doc(db, 'users', withdrawal.userId);
  const txId = makeId('tx');
  const notifId = makeId('notif');

  try {
    await runTransaction(db, async (tx) => {
      const [wdSnap, userSnap] = await Promise.all([tx.get(wdRef), tx.get(userRef)]);
      if (!wdSnap.exists()) throw new Error('Withdrawal not found.');
      if (!userSnap.exists()) throw new Error('User not found.');
      const currentWd = wdSnap.data() as WithdrawalRequest;
      const currentUser = userSnap.data() as UserProfile;

      if (currentWd.status !== 'pending') throw new Error('Withdrawal already processed.');
      if (currentUser.walletBalance < currentWd.amount) {
        throw new Error('User wallet balance is lower than withdrawal amount.');
      }

      tx.update(userRef, {
        walletBalance: currentUser.walletBalance - currentWd.amount,
        updatedAt: serverTimestamp(),
      });
      tx.update(wdRef, {
        status: 'approved',
        reviewedBy: adminUid,
        updatedAt: serverTimestamp(),
      });
      tx.set(doc(db, 'transactions', txId), {
        id: txId,
        userId: withdrawal.userId,
        userName: withdrawal.userName,
        type: 'withdraw',
        amount: withdrawal.amount,
        status: 'completed',
        description: `UPI Payout Sent to ${withdrawal.upiId}`,
        referenceId: withdrawal.id,
        createdAt: serverTimestamp(),
      });
      tx.set(doc(db, 'notifications', notifId), {
        id: notifId,
        userId: withdrawal.userId,
        title: 'Withdrawal Paid',
        message: `₹${withdrawal.amount} has been transferred to ${withdrawal.upiId}.`,
        category: 'wallet',
        isRead: false,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `withdrawals/${withdrawal.id}`);
  }
}

export async function adminRejectWithdrawal(
  withdrawal: WithdrawalRequest,
  reason: string,
  adminUid: string
): Promise<void> {
  const wdRef = doc(db, 'withdrawals', withdrawal.id);
  const txId = makeId('tx');
  const notifId = makeId('notif');

  const batch = writeBatch(db);
  batch.update(wdRef, {
    status: 'rejected',
    rejectionReason: reason.trim() || 'Invalid UPI ID or verification issue',
    reviewedBy: adminUid,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'transactions', txId), {
    id: txId,
    userId: withdrawal.userId,
    userName: withdrawal.userName,
    type: 'withdraw',
    amount: withdrawal.amount,
    status: 'rejected',
    description: `Withdrawal Rejected: ${reason.trim() || 'Declined by admin'}`,
    referenceId: withdrawal.id,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'notifications', notifId), {
    id: notifId,
    userId: withdrawal.userId,
    title: 'Withdrawal Rejected',
    message: `Your withdrawal of ₹${withdrawal.amount} was rejected. No funds were deducted. Reason: ${reason.trim() || 'Verification failed'}`,
    category: 'wallet',
    isRead: false,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `withdrawals/${withdrawal.id}`);
  }
}

export async function adminSaveMatch(
  input: {
    id?: string;
    title: string;
    matchType: MatchType;
    mapName: string;
    scheduledDate: Date;
    entryFee: number;
    prizePool: number;
    prizeBreakdown: string;
    maxSlots: number;
    isSpecialEvent: boolean;
    status?: 'upcoming' | 'live' | 'completed' | 'cancelled';
  }
): Promise<string> {
  const matchId = input.id || makeId('match');
  const scheduledTs = Timestamp.fromDate(input.scheduledDate);
  const unlockTs = Timestamp.fromDate(new Date(input.scheduledDate.getTime() - 10 * 60 * 1000));
  const ref = doc(db, 'matches', matchId);

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        title: input.title.trim(),
        matchType: input.matchType,
        mapName: input.mapName.trim(),
        scheduledAt: scheduledTs,
        unlockAt: unlockTs,
        entryFee: Math.max(0, Math.round(input.entryFee)),
        prizePool: Math.max(0, Math.round(input.prizePool)),
        prizeBreakdown: input.prizeBreakdown.trim(),
        maxSlots: Math.max(2, Math.round(input.maxSlots)),
        isSpecialEvent: input.isSpecialEvent,
        status: input.status || (existingSnap.data() as TournamentMatch).status,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: matchId,
        title: input.title.trim(),
        matchType: input.matchType,
        mapName: input.mapName.trim(),
        scheduledAt: scheduledTs,
        unlockAt: unlockTs,
        entryFee: Math.max(0, Math.round(input.entryFee)),
        prizePool: Math.max(0, Math.round(input.prizePool)),
        prizeBreakdown: input.prizeBreakdown.trim(),
        maxSlots: Math.max(2, Math.round(input.maxSlots)),
        slotsFilled: 0,
        status: 'upcoming',
        hasRoomCredentials: false,
        winnersSummary: '',
        isSpecialEvent: input.isSpecialEvent,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return matchId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `matches/${matchId}`);
  }
}

export async function adminDeleteMatch(matchId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'matches', matchId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `matches/${matchId}`);
  }
}

export async function adminGetMatchParticipants(matchId: string): Promise<MatchParticipant[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'matches', matchId, 'participants'), limit(100))
    );
    return snap.docs.map((d) => d.data() as MatchParticipant);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `matches/${matchId}/participants`);
  }
}

export async function adminPublishRoomCredentials(
  match: TournamentMatch,
  roomId: string,
  roomPassword: string
): Promise<void> {
  const batch = writeBatch(db);
  batch.set(doc(db, 'matches', match.id, 'room_secrets', 'credentials'), {
    roomId: roomId.trim(),
    roomPassword: roomPassword.trim(),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'matches', match.id), {
    hasRoomCredentials: true,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    // Notify joined participants
    const participants = await adminGetMatchParticipants(match.id);
    if (participants.length > 0) {
      const notifBatch = writeBatch(db);
      for (const p of participants) {
        const nid = makeId('notif');
        notifBatch.set(doc(db, 'notifications', nid), {
          id: nid,
          userId: p.uid,
          title: 'Room Credentials Ready',
          message: `Room ID & Password published for ${match.title}. Check My Matches 10 minutes before start.`,
          category: 'room',
          isRead: false,
          createdAt: serverTimestamp(),
        });
      }
      await notifBatch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `matches/${match.id}/room_secrets/credentials`);
  }
}

export async function adminPublishMatchResults(
  match: TournamentMatch,
  winners: Array<{ uid: string; displayName: string; position: number; prizeAmount: number }>
): Promise<void> {
  const batch = writeBatch(db);
  const summary = winners
    .map((w) => `#${w.position} ${w.displayName} (₹${w.prizeAmount})`)
    .join(' · ');

  batch.update(doc(db, 'matches', match.id), {
    status: 'completed',
    winnersSummary: summary.slice(0, 500),
    updatedAt: serverTimestamp(),
  });

  for (const w of winners) {
    const partRef = doc(db, 'matches', match.id, 'participants', w.uid);
    const mirrorRef = doc(db, 'users', w.uid, 'joined_matches', match.id);
    const userRef = doc(db, 'users', w.uid);
    const txId = makeId('tx');
    const winId = makeId('win');
    const notifId = makeId('notif');

    batch.update(partRef, {
      resultPosition: w.position,
      prizeWon: w.prizeAmount,
    });
    batch.update(mirrorRef, {
      resultPosition: w.position,
      prizeWon: w.prizeAmount,
    });
    if (w.prizeAmount > 0) {
      batch.update(userRef, {
        walletBalance: increment(w.prizeAmount),
        totalWinnings: increment(w.prizeAmount),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'transactions', txId), {
        id: txId,
        userId: w.uid,
        userName: w.displayName,
        type: 'win',
        amount: w.prizeAmount,
        status: 'completed',
        description: `Prize Won #${w.position} in ${match.title}`,
        referenceId: match.id,
        createdAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'public_winners', winId), {
      id: winId,
      matchId: match.id,
      matchTitle: match.title,
      matchType: match.matchType,
      playerName: w.displayName,
      position: w.position,
      prizeAmount: w.prizeAmount,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      userId: w.uid,
      title: 'Match Results & Prize Credited',
      message: `Congrats! You placed #${w.position} in ${match.title} and won ₹${w.prizeAmount}.`,
      category: 'match',
      isRead: false,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `matches/${match.id}`);
  }
}

export async function adminCancelMatchWithRefund(match: TournamentMatch): Promise<number> {
  try {
    const participants = await adminGetMatchParticipants(match.id);
    const batch = writeBatch(db);

    batch.update(doc(db, 'matches', match.id), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });

    for (const p of participants) {
      if (p.paymentStatus === 'paid') {
        batch.update(doc(db, 'matches', match.id, 'participants', p.uid), {
          paymentStatus: 'refunded',
        });
        batch.update(doc(db, 'users', p.uid, 'joined_matches', match.id), {
          paymentStatus: 'refunded',
        });
        if (p.entryFee > 0) {
          batch.update(doc(db, 'users', p.uid), {
            walletBalance: increment(p.entryFee),
            updatedAt: serverTimestamp(),
          });
          const txId = makeId('tx');
          batch.set(doc(db, 'transactions', txId), {
            id: txId,
            userId: p.uid,
            userName: p.displayName,
            type: 'refund',
            amount: p.entryFee,
            status: 'completed',
            description: `Match Cancelled Refund: ${match.title}`,
            referenceId: match.id,
            createdAt: serverTimestamp(),
          });
        }
        const nid = makeId('notif');
        batch.set(doc(db, 'notifications', nid), {
          id: nid,
          userId: p.uid,
          title: 'Match Cancelled — Entry Refunded',
          message: `${match.title} was cancelled by admin. ₹${p.entryFee} has been refunded to your wallet.`,
          category: 'match',
          isRead: false,
          createdAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
    return participants.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `matches/${match.id}`);
  }
}

export async function adminGetAllUsers(): Promise<UserProfile[]> {
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(500)));
    return snap.docs
      .map((d) => d.data() as UserProfile)
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
}

export async function adminGetUserProfileChanges(uid: string): Promise<ProfileChangeLog[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'users', uid, 'profile_changes'), orderBy('changedAt', 'desc'), limit(30))
    );
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as ProfileChangeLog) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}/profile_changes`);
  }
}

export async function adminAdjustUserBalance(
  user: UserProfile,
  delta: number,
  reason: string
): Promise<void> {
  const newBalance = Math.max(0, Math.round(user.walletBalance + delta));
  const actualDelta = newBalance - user.walletBalance;
  const txId = makeId('tx');
  const notifId = makeId('notif');

  const batch = writeBatch(db);
  batch.update(doc(db, 'users', user.uid), {
    walletBalance: newBalance,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'transactions', txId), {
    id: txId,
    userId: user.uid,
    userName: user.displayName,
    type: 'admin_adjust',
    amount: Math.abs(actualDelta),
    status: 'completed',
    description: `${actualDelta >= 0 ? 'Admin Credit' : 'Admin Debit'}: ${reason.trim()}`,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'notifications', notifId), {
    id: notifId,
    userId: user.uid,
    title: 'Wallet Balance Updated',
    message: `Admin adjusted your wallet by ${actualDelta >= 0 ? '+' : '-'}₹${Math.abs(actualDelta)}. Reason: ${reason.trim()}`,
    category: 'wallet',
    isRead: false,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
  }
}

export async function adminToggleBanUser(
  user: UserProfile,
  ban: boolean,
  reason: string
): Promise<void> {
  const notifId = makeId('notif');
  const batch = writeBatch(db);
  batch.update(doc(db, 'users', user.uid), {
    isBanned: ban,
    banReason: ban ? reason.trim() || 'Violated anti-cheat / tournament rules' : '',
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'notifications', notifId), {
    id: notifId,
    userId: user.uid,
    title: ban ? 'Account Suspended' : 'Account Reinstated',
    message: ban
      ? `Your JK ESPORTS account was banned. Reason: ${reason.trim() || 'Rule violation'}`
      : 'Your JK ESPORTS account suspension has been lifted.',
    category: 'system',
    isRead: false,
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
  }
}

export async function adminSendNotification(
  targetUid: string,
  title: string,
  message: string,
  category: 'match' | 'wallet' | 'room' | 'system'
): Promise<void> {
  const notifId = makeId('notif');
  try {
    await setDoc(doc(db, 'notifications', notifId), {
      id: notifId,
      userId: targetUid,
      title: title.trim(),
      message: message.trim(),
      category,
      isRead: false,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `notifications/${notifId}`);
  }
}

export async function adminGetAllTransactions(): Promise<WalletTransaction[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'transactions'), orderBy('createdAt', 'desc'), limit(200))
    );
    return snap.docs.map((d) => d.data() as WalletTransaction);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'transactions');
  }
}

export async function adminGetAllReports(): Promise<PlayerReport[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'reports'), orderBy('createdAt', 'desc'), limit(100))
    );
    return snap.docs.map((d) => d.data() as PlayerReport);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'reports');
  }
}

export async function adminResolveReport(reportId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'reports', reportId), { status: 'resolved' });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `reports/${reportId}`);
  }
}

export async function adminSeedDemoData(adminUser: UserProfile): Promise<{ seeded: boolean }> {
  const sentinelRef = doc(db, 'seed_status', 'initial');
  const sentinelSnap = await getDoc(sentinelRef);
  if (sentinelSnap.exists()) {
    return { seeded: false };
  }

  const batch = writeBatch(db);
  const now = Date.now();

  // 1. Platform Settings
  batch.set(doc(db, 'settings', 'platform'), {
    ...DEFAULT_SETTINGS,
    updatedAt: serverTimestamp(),
  });

  // 2. Five Demo Matches Today (2 Solo, 2 Duo, 1 Squad)
  const demoMatches: Array<{
    id: string;
    title: string;
    matchType: MatchType;
    offsetMins: number;
    entryFee: number;
    prizePool: number;
    prizeBreakdown: string;
    slotsFilled: number;
    isSpecialEvent: boolean;
  }> = [
    {
      id: 'demo_solo_1',
      title: 'Bermuda Classic Solo #1',
      matchType: 'Solo',
      offsetMins: 45,
      entryFee: 20,
      prizePool: 750,
      prizeBreakdown: '1st: ₹400 · 2nd: ₹220 · 3rd: ₹130',
      slotsFilled: 18,
      isSpecialEvent: false,
    },
    {
      id: 'demo_solo_2',
      title: 'Bermuda Classic Solo #2',
      matchType: 'Solo',
      offsetMins: 150,
      entryFee: 30,
      prizePool: 1100,
      prizeBreakdown: '1st: ₹600 · 2nd: ₹320 · 3rd: ₹180',
      slotsFilled: 12,
      isSpecialEvent: false,
    },
    {
      id: 'demo_duo_1',
      title: 'Bermuda Classic Duo #1',
      matchType: 'Duo',
      offsetMins: 95,
      entryFee: 40,
      prizePool: 800,
      prizeBreakdown: '1st: ₹500 · 2nd: ₹300',
      slotsFilled: 9,
      isSpecialEvent: false,
    },
    {
      id: 'demo_duo_2',
      title: 'Bermuda Classic Duo #2',
      matchType: 'Duo',
      offsetMins: 210,
      entryFee: 50,
      prizePool: 1000,
      prizeBreakdown: '1st: ₹600 · 2nd: ₹250 · 3rd: ₹150',
      slotsFilled: 6,
      isSpecialEvent: false,
    },
    {
      id: 'demo_squad_1',
      title: 'Bermuda Classic Squad Clash',
      matchType: 'Squad',
      offsetMins: 270,
      entryFee: 100,
      prizePool: 1000,
      prizeBreakdown: '1st: ₹600 · 2nd: ₹300 · 3rd: ₹100',
      slotsFilled: 5,
      isSpecialEvent: false,
    },
  ];

  for (const m of demoMatches) {
    const sched = new Date(now + m.offsetMins * 60 * 1000);
    const unlock = new Date(sched.getTime() - 10 * 60 * 1000);
    batch.set(doc(db, 'matches', m.id), {
      id: m.id,
      title: m.title,
      matchType: m.matchType,
      mapName: 'Bermuda Classic',
      scheduledAt: Timestamp.fromDate(sched),
      unlockAt: Timestamp.fromDate(unlock),
      entryFee: m.entryFee,
      prizePool: m.prizePool,
      prizeBreakdown: m.prizeBreakdown,
      maxSlots: SLOT_DEFAULTS[m.matchType],
      slotsFilled: m.slotsFilled,
      status: 'upcoming',
      hasRoomCredentials: false,
      winnersSummary: '',
      isSpecialEvent: m.isSpecialEvent,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  // 3. Two Demo Player Users (plus admin makes 3 demo users total)
  batch.set(doc(db, 'users', 'demo_player_rohit'), {
    uid: 'demo_player_rohit',
    displayName: 'Rohit_FF',
    email: 'rohit.ff@demo.in',
    authProvider: 'google',
    ffUid: '2481905412',
    mobileNumber: '9876543210',
    upiId: 'rohitff@okicici',
    profileCompleted: true,
    role: 'user',
    isBanned: false,
    banReason: '',
    walletBalance: 250,
    totalDeposits: 500,
    totalWinnings: 400,
    totalSpent: 650,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'users', 'demo_player_vikram'), {
    uid: 'demo_player_vikram',
    displayName: 'VikramBooyah',
    email: 'vikram.booyah@demo.in',
    authProvider: 'mobile',
    ffUid: '3190447821',
    mobileNumber: '9811223344',
    upiId: 'vikram@ybl',
    profileCompleted: true,
    role: 'user',
    isBanned: false,
    banReason: '',
    walletBalance: 420,
    totalDeposits: 300,
    totalWinnings: 320,
    totalSpent: 200,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // 4. Sample Pending Deposit + Lock
  batch.set(doc(db, 'deposits', 'dep_demo_pending_1'), {
    id: 'dep_demo_pending_1',
    userId: 'demo_player_rohit',
    userName: 'Rohit_FF',
    amount: 200,
    utrNumber: '434289105672',
    referenceNote: 'JKES-ROHITFF-200',
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'deposit_locks', 'demo_player_rohit'), {
    uid: 'demo_player_rohit',
    depositId: 'dep_demo_pending_1',
    active: true,
    updatedAt: serverTimestamp(),
  });

  // 5. Sample Pending Withdrawal
  batch.set(doc(db, 'withdrawals', 'wd_demo_pending_1'), {
    id: 'wd_demo_pending_1',
    userId: 'demo_player_vikram',
    userName: 'VikramBooyah',
    amount: 150,
    upiId: 'vikram@ybl',
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // 6. Sample Transactions
  batch.set(doc(db, 'transactions', 'tx_demo_1'), {
    id: 'tx_demo_1',
    userId: 'demo_player_rohit',
    userName: 'Rohit_FF',
    type: 'deposit',
    amount: 500,
    status: 'completed',
    description: 'UPI Deposit Approved (UTR: 434012349871)',
    referenceId: 'dep_demo_hist_1',
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'transactions', 'tx_demo_2'), {
    id: 'tx_demo_2',
    userId: 'demo_player_vikram',
    userName: 'VikramBooyah',
    type: 'win',
    amount: 320,
    status: 'completed',
    description: 'Prize Won #1 in Bermuda Classic Solo',
    referenceId: 'demo_solo_prev',
    createdAt: serverTimestamp(),
  });

  // 7. Sample Public Winners for Ticker
  batch.set(doc(db, 'public_winners', 'win_demo_1'), {
    id: 'win_demo_1',
    matchId: 'demo_prev_1',
    matchTitle: 'Bermuda Classic Solo Night',
    matchType: 'Solo',
    playerName: 'Rohit_FF',
    position: 1,
    prizeAmount: 400,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'public_winners', 'win_demo_2'), {
    id: 'win_demo_2',
    matchId: 'demo_prev_2',
    matchTitle: 'Bermuda Classic Squad Finals',
    matchType: 'Squad',
    playerName: 'VikramBooyah',
    position: 1,
    prizeAmount: 600,
    createdAt: serverTimestamp(),
  });

  // 8. Sentinel + Welcome Broadcast
  batch.set(doc(db, 'notifications', 'notif_demo_welcome'), {
    id: 'notif_demo_welcome',
    userId: 'ALL',
    title: 'Daily Bermuda Classic Rooms Live',
    message: 'Today’s 5 fixed matches (2 Solo, 2 Duo, 1 Squad) are open for registration. Level 30+ required.',
    category: 'match',
    isRead: false,
    createdAt: serverTimestamp(),
  });

  batch.set(sentinelRef, {
    seededBy: adminUser.uid,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return { seeded: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seed_status/initial');
  }
}
