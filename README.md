# JK ESPORTS — Free Fire India Tournament Platform

Mobile-first Free Fire India tournament platform and admin panel powered by React, TypeScript, Tailwind CSS, Firebase Authentication, and Cloud Firestore.

## Features
- **Authentication**: Google OAuth, Apple OAuth, and Mobile Number + Password login (no OTP required), with forced Free Fire UID and Mobile Number completion after first sign-in.
- **₹ INR Wallet (`₹`)**:
  - Verified Razorpay Merchant QR deposits (min ₹50) with server-reserved unique paise amounts, UTR submission, and Gmail (`mohsinahmadmir94@gmail.com` / `no-reply@razorpay.com`) payment verification.
  - UPI withdrawals (min ₹101) to saved UPI ID, deducted only upon admin approval.
  - Full immutable ₹ INR wallet ledger (`deposit`, `spend`, `win`, `withdraw`, `refund`, `admin_adjust`).
- **Tournaments & Server-Enforced Room Unlock**:
  - Daily Bermuda Classic matches (`Solo` 48 slots, `Duo` 24 teams, `Squad` 12 teams) + Special Events.
  - Atomic match join with balance check, FF UID check, Level 30+ warning, and mandatory rules agreement.
  - Room ID & Password stored in protected `/matches/{matchId}/room_secrets/credentials` and enforced server-side by `firestore.rules` (`request.time >= match.unlockAt`, 10 minutes before start).
- **Admin Dashboard**:
  - KPI overview, Deposits Manager (verify UTR/Razorpay payment IDs, approve/reject with reason), Payment Verification Console (Gmail OAuth monitor & auto-credit rules), Withdrawals Manager, Matches Manager (create/edit/delete, view joined players, publish room credentials, enter winners with auto prize credit, cancel with auto-refund), Users Manager (search, adjust ₹ balance with log, ban/unban, profile change history), Notifications broadcaster, Reports, and Rules Settings.
  - One-click **Seed 5 Demo Matches & Data** button in the Admin Console.

## Setup
1. Install dependencies: `npm install`
2. Ensure `firebase-applet-config.json` is provisioned and `firestore.rules` is deployed.
3. Optional auth providers: Enable **Email/Password** (for Mobile + Password login) and **Apple** in Firebase Console → Authentication → Sign-in method. Google Sign-In works immediately.
4. Start dev server: `npm run dev`
5. Build for production: `npm run build`
