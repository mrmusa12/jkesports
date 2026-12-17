# Payment notification bridge — implementation contract

## Status
Design/implementation contract only. This document does not enable device notification access, Gmail access, or wallet auto-credit.

## Goal
Collect payment-related evidence from explicitly authorized sources and present it to JK ESPORTS admins in one review queue:
- Android UPI app notifications (native Android companion app + user-enabled Notification Access)
- SMS payment alerts (native Android companion app + user-granted SMS permission; distribution must comply with Google Play SMS policy)
- Payment emails (Gmail OAuth consent, narrowly filtered to configured payment senders/labels)

The website/PWA cannot read Android notification shade contents or SMS. No silent collection.

## Trust boundaries
1. A notification, SMS, email, screenshot, UTR, QR scan, or client callback is untrusted evidence, not settlement proof.
2. Evidence ingestion must never update wallet balances, mark a deposit approved, or write a completed wallet-ledger credit.
3. Evidence is displayed as `PENDING_VERIFICATION` and may be matched to a deposit by amount/reference/time, but matching is only a suggestion.
4. Only an independently authenticated bank/payment-provider settlement reconciliation may transition a deposit to `RECONCILED` and invoke the existing atomic wallet-credit path.
5. Admin manual review should remain a separate, audited decision; never label notification-only evidence as verified.

## Proposed event contract
Store minimal normalized fields only:
- `eventId`: deterministic provider/device-scoped idempotency key
- `source`: `android_notification` | `android_sms` | `gmail_payment_email`
- `sourcePackage` or `senderDomain`: allowlisted origin
- `observedAtMs`: device/provider observation time
- `amountInr`: optional parsed amount
- `utr`: optional normalized reference (mask in UI)
- `currency`: INR only
- `deviceId`: opaque paired-device id (Android only)
- `depositCandidateId`: optional suggested match
- `verificationState`: always `PENDING_VERIFICATION` at ingestion
- `payloadDigest`: digest for dedupe/audit; avoid retaining full notification bodies by default

Reject oversized payloads, unknown sources, invalid amounts, stale timestamps, replayed event IDs, and unpaired devices. Rate-limit per device/account. Use HTTPS and Firebase ID-token authentication plus a separately paired device credential stored in Android Keystore; never embed a shared secret in the APK.

## Android companion app
- Kotlin native app, user-visible setup explaining each permission.
- NotificationListenerService receives only notifications from user-selected payment apps.
- SMS receiver requires explicit runtime consent and only parses payment-alert senders; no general SMS upload.
- Local encrypted queue, retry with backoff, event dedupe, and a visible pause/revoke control.
- Never upload OTPs, personal chats, contact data, or unrelated notifications.
- The user must manually enable Notification Access in Android Settings; a website cannot grant it.

## Gmail
Use OAuth with the minimum available Gmail read scope and user consent. Process only configured payment-alert senders/subjects or a dedicated label. Do not ingest the entire mailbox. Store normalized evidence, not full email bodies or attachments.

## Storage and deployment
Use Firestore/server-side durable storage for evidence. Do not use the current JSON files or Render ephemeral filesystem for financial evidence. Firestore rules must deny client writes to evidence records; only authenticated server code may create them. Admin reads require admin authorization.

## Wallet integration gate
Do not connect evidence ingestion to `creditDepositAtomically`. The existing YouPI signed-webhook + settlement reconciliation path remains the only automated wallet-credit path until a bank/provider statement API is integrated and tested. Notification evidence must not bypass that gate.

## Acceptance tests before production
- Duplicate event ID is idempotently rejected.
- Unpaired device and invalid Firebase token are rejected.
- User can revoke/pause notification collection.
- Only selected payment apps and configured payment SMS senders are accepted.
- OTP/chat/unrelated notification contents are never stored.
- Forged SMS/UPI/email evidence never credits wallet.
- Evidence cannot be read by another player.
- Admin queue clearly shows source and PENDING VERIFICATION.
- No Render deploy until automated tests and security review pass.
