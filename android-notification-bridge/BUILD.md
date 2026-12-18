# Building the JK ESPORTS Payment Bridge debug APK

The project is an opt-in Android companion prototype.

## Build

- JDK 17
- Android SDK platform 35 and build tools 35.0.0
- Gradle 8.9
- From this directory run: `gradle --no-daemon assembleDebug`
- APK output: `app/build/outputs/apk/debug/app-debug.apk`

The GitHub Actions workflow at `.github/workflows/android-bridge-debug.yml` builds and uploads the APK artifact for 14 days.

## Scope and safety

- Notification access is explicitly enabled by the phone owner in Android Settings.
- The owner selects which payment-app notifications are observed.
- The app stores only minimal parsed candidates locally.
- It does not read the SMS inbox, upload notification content, or credit a wallet.
- Notification/SMS text and UTR values are not authoritative settlement evidence. Wallet credits require independent bank/provider confirmation.
