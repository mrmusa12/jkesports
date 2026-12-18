# JK ESPORTS Android Payment Bridge — prototype
This opt-in Android companion app is separate from the website/PWA. A website cannot read Android notification shade contents.

## Prototype behavior
- User manually enables Android Notification Access.
- User can select Google Pay, PhonePe, Paytm, BHIM, Amazon Pay, CRED, MobiKwik, Freecharge, Airtel Thanks, WhatsApp and/or Google Messages.
- A Paytm-generated merchant QR may be paid from any UPI app; enable the payer apps whose notifications should be monitored. App availability and notification formats vary by device/version.
- Google Messages support observes notifications only; it does not request SMS inbox permissions or read message history.
- Airtel Payments Bank SMS notifications are filtered to sender ID `AX-AIRBNK-S` and require an incoming/credited message with an Rs amount and a labelled `Txn ID`.
- The merchant UPI ID shown in the app is `mir-mohsin@ptyes`; this is display configuration only and does not by itself generate or verify a QR payment.
- Selected app alerts are filtered for payment-like keywords.
- Only app package, time, optional parsed INR amount, a reference-present boolean and PENDING_VERIFICATION are stored locally. Raw notification text is not persisted.
- No upload, SMS permission, Gmail access, or wallet credit is implemented.

## Privacy warning
Google Messages notifications can include OTPs, personal messages and other sensitive content. Enable that source only if you explicitly consent to monitoring its notifications. The prototype does not persist raw notification text, but notification access itself can expose notification contents to the app while processing.

## Build
Open this folder in Android Studio with JDK 17 and Android SDK 35; sync Gradle and build a debug APK.

## Production requirements
Device pairing, authenticated HTTPS upload, rate limits, replay protection, durable Firestore evidence storage, admin review UI, privacy controls, and security tests must be implemented before upload is enabled. SMS inbox permissions are intentionally excluded because Android/Google Play restricts SMS permissions. Gmail must use explicit OAuth consent and narrow payment-specific filters. Notification content is untrusted and can never trigger wallet credit; only independent bank/provider settlement reconciliation can do that.
