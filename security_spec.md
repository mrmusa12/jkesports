# JK ESPORTS Security Specification

## 1. Data Invariants
1. **Identity & Role Integrity**: A player cannot assign themselves `role: "admin"`, `isBanned: true/false`, or directly inflate `walletBalance`, `totalDeposits`, or `totalWinnings` on `/users/{uid}`.
2. **Wallet Atomicity**: A player's `walletBalance` may only decrease on client write when paired atomically (`existsAfter` / `getAfter`) with creating `/matches/{matchId}/participants/{uid}`, `/users/{uid}/joined_matches/{matchId}`, `/transactions/{txId}`, and incrementing `matches/{matchId}.slotsFilled`.
3. **Room Credential Time Lock**: `/matches/{matchId}/room_secrets/credentials` is unreadable to non-participants at all times, and unreadable to participants whenever `request.time < match.unlockAt` (10 minutes before match start).
4. **Single Active Pending Deposit**: A player cannot submit a second deposit while `/deposit_locks/{uid}.active == true`.
5. **PII Isolation**: User documents containing `email`, `mobileNumber`, and `upiId` are readable only by the document owner or verified admin (`email_verified == true` for bootstrapped admin email).
6. **Banned User Block**: Banned users (`isBanned == true`) cannot create deposits, withdrawals, or join matches.
7. **Terminal State Locking**: Once a deposit or withdrawal reaches `approved` or `rejected`, non-admin updates are strictly blocked.

## 2. Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. **Self-Promotion**: Player updates `/users/{uid}` with `{ role: "admin" }`.
2. **Wallet Inflation**: Player updates `/users/{uid}` with `{ walletBalance: 99999 }`.
3. **Unpaired Spend**: Player decrements `/users/{uid}.walletBalance` without creating a participant record.
4. **Early Room Peek**: Joined player reads `/matches/{matchId}/room_secrets/credentials` when `request.time < match.unlockAt`.
5. **Non-Participant Room Peek**: Unjoined user reads `/matches/{matchId}/room_secrets/credentials` even after `unlockAt`.
6. **Duplicate Pending Deposit**: User submits `/deposits/{id2}` while `/deposit_locks/{uid}.active == true`.
7. **Self-Approved Deposit**: User creates `/deposits/{id}` with `status: "approved"`.
8. **Below-Minimum Withdrawal**: User creates `/withdrawals/{id}` with `amount: 50` (below ₹101).
9. **Spoofed Email Admin**: Unverified token (`email_verified: false`) matching admin email tries to read `/deposits`.
10. **PII Scrape**: Authenticated user A reads `/users/{userB}` or lists `/users`.
11. **Shadow Ghost Field**: User creates `/deposits/{id}` with extra field `{ isVerified: true }`.
12. **ID Poisoning**: User writes `/matches/{1500-char-id}` or non-alphanumeric path traversal ID.
