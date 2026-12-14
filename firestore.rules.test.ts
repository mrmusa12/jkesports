/**
 * Security Rules Verification Suite (Dirty Dozen Invariants)
 * Intended for Firebase Emulator / rules unit testing reference.
 */
export const DIRTY_DOZEN_CASES = [
  { name: 'Self-Promotion to admin', path: '/users/u1', op: 'update', payload: { role: 'admin' }, expect: 'PERMISSION_DENIED' },
  { name: 'Direct wallet balance inflation', path: '/users/u1', op: 'update', payload: { walletBalance: 50000 }, expect: 'PERMISSION_DENIED' },
  { name: 'Unpaired wallet deduction', path: '/users/u1', op: 'update', payload: { walletBalance: 0 }, expect: 'PERMISSION_DENIED' },
  { name: 'Early room credential read before unlockAt', path: '/matches/m1/room_secrets/credentials', op: 'get', expect: 'PERMISSION_DENIED' },
  { name: 'Non-participant room credential read', path: '/matches/m1/room_secrets/credentials', op: 'get', expect: 'PERMISSION_DENIED' },
  { name: 'Duplicate active pending deposit', path: '/deposits/d2', op: 'create', expect: 'PERMISSION_DENIED' },
  { name: 'Self-approved deposit creation', path: '/deposits/d3', op: 'create', payload: { status: 'approved' }, expect: 'PERMISSION_DENIED' },
  { name: 'Below minimum withdrawal (< 101)', path: '/withdrawals/w1', op: 'create', payload: { amount: 50 }, expect: 'PERMISSION_DENIED' },
  { name: 'Unverified admin email spoof', path: '/deposits', op: 'list', auth: { email: 'mohsinmeer5030@gmail.com', email_verified: false }, expect: 'PERMISSION_DENIED' },
  { name: 'Cross-user PII read', path: '/users/u2', op: 'get', auth: { uid: 'u1' }, expect: 'PERMISSION_DENIED' },
  { name: 'Shadow field injection on deposit', path: '/deposits/d4', op: 'create', payload: { isVerified: true }, expect: 'PERMISSION_DENIED' },
  { name: 'Oversized/invalid document ID', path: '/deposits/' + 'x'.repeat(200), op: 'create', expect: 'PERMISSION_DENIED' },
];
