# JK ESPORTS Android Payment Bridge — prototype
This opt-in Android companion app is separate from the website/PWA. A website cannot read Android notification shade contents.

## Prototype behavior
- User manually enables Android Notification Access.
- User selects Google Pay, PhonePe, Paytm and/or BHIM.
- Selected app alerts are filtered for payment-like keywords.
- Only app package, time, optional parsed INR amount, a reference-present boolean and PENDING_VERIFICATION are stored locally. Raw notification text is not persisted.
- No upload, SMS permission, Gmail access, or wallet credit is implemented.

## Build
Open this folder in Android Studio with JDK 17 and Android SDK 35; sync Gradle and build a debug APK.

## Production requirements
Device pairing, authenticated HTTPS upload, rate limits, replay protection, durable Firestore evidence storage, admin review UI, privacy controls, and security tests must be implemented before upload is enabled. SMS is intentionally excluded because Android/Google Play restricts SMS permissions. Gmail must use explicit OAuth consent and narrow payment-specific filters. Notification content is untrusted and can never trigger wallet credit; only independent bank/provider settlement reconciliation can do that.
