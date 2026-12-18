# Self-hosted UPI Gateway integration

This branch integrates the Laravel UPI Gateway API into the existing JK ESPORTS wallet deposit flow. It does not replace Firebase Authentication, Firestore, wallet ledger logic, tournament data, or withdrawal handling.

## Architecture

- JK ESPORTS remains the merchant application and authenticates players with Firebase ID tokens.
- The JK ESPORTS Render Node service creates gateway orders server-to-server using merchant API credentials.
- The Laravel UPI Gateway runs as a separate service and uses its own MySQL/MariaDB database.
- The gateway sends signed `order.paid` webhooks to `/api/webhooks/upi-gateway`.
- JK ESPORTS verifies the timestamped HMAC over the exact raw request body, checks Live INR order ID and amount, deduplicates the event ID, and only then credits the existing wallet ledger.
- Status polling is informational. It never credits a wallet; the signed paid webhook is the credit authority.

## Required gateway-side setup

1. Deploy the Laravel project from https://github.com/mynkdev-21/upi-gateway as a separate PHP service. It requires PHP 8.2+, MySQL 8+ or MariaDB 10.x+, HTTPS, writable Laravel storage/cache, a queue worker, and the Laravel scheduler.
2. **Free database option to evaluate first:** create a TiDB Cloud Starter **MySQL-compatible** instance. TiDB currently documents a no-card free quota of 5 GiB row storage, 5 GiB columnar storage, and 50 million request units/month for the first five Starter instances in an organization. It requires TLS for public connections. Save the host, port, database, username, and generated password privately; never commit them. This is a free-tier prototype option, not a production uptime guarantee. See https://docs.pingcap.com/tidbcloud/serverless-limitations/ and https://docs.pingcap.com/tidbcloud/secure-connections-to-serverless-clusters/.
3. Use the TiDB MySQL-compatible connection details as Laravel's `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, and `DB_PASSWORD`; configure the Laravel MySQL connection to use TLS certificate/identity verification as required by TiDB. Do not put the database password in GitHub or the frontend.
4. Do not use Render PostgreSQL as the gateway database: this project requires MySQL/MariaDB at runtime. TiDB supports common MySQL 5.7/8.0 syntax but not triggers, stored procedures, or user-defined functions; verify migrations and runtime queries before relying on it.
5. Complete the gateway browser installer and create the merchant account.
6. In the gateway merchant settings, set the Live webhook URL to:
   `https://jkesports.onrender.com/api/webhooks/upi-gateway`
7. Configure a Live webhook signing secret in the gateway merchant settings. Copy that same secret to `UPI_GATEWAY_WEBHOOK_SECRET` in the JK ESPORTS Render environment.
8. Add `jkesports.onrender.com` to the gateway merchant's allowed redirect domains.
9. Create/copy the merchant's Live API key and API secret.

## JK ESPORTS Render environment

Set these server-side variables on the `jkesports` service. Do not add a `VITE_` prefix and never put secrets in Firestore or frontend bundles.

- `UPI_GATEWAY_BASE_URL`: the deployed Laravel gateway origin, e.g. `https://pay.example.com`.
- `UPI_GATEWAY_MERCHANT_API_KEY`: Live merchant API key.
- `UPI_GATEWAY_MERCHANT_API_SECRET`: Live merchant API secret.
- `UPI_GATEWAY_WEBHOOK_SECRET`: exact Live webhook signing secret.
- `UPI_GATEWAY_LIVE_ENABLED`: keep `false` until sandbox, provider, webhook and persistent-storage checks pass. Then set `true` to permit live order creation and wallet crediting.

## Endpoints added to JK ESPORTS

- `POST /api/payments/upi-gateway/create-order`: Firebase-authenticated order creation, idempotency key required.
- `GET /api/payments/upi-gateway/status/:orderId`: Firebase-authenticated status lookup; no wallet credit.
- `POST /api/webhooks/upi-gateway`: raw-body HMAC webhook receiver.

## Important production gates

- Use a gateway payment account backed by an official/authorized provider verification integration. A customer-submitted UTR or frontend redirect is not proof of payment.
- Confirm the gateway emits `order.paid` only after server-side provider verification.
- Test invalid signatures, stale timestamps, amount mismatch, wrong order IDs, duplicate event IDs, delayed webhook delivery, and webhook retries.
- Confirm the JK ESPORTS Render service has durable storage for its existing JSON-backed finance/users state before accepting live payments. Its current service configuration must be checked for an attached persistent disk; an ephemeral filesystem can lose wallet and deposit records on restart/redeploy.
- This is an integration branch, not a completed production deployment. Live payment acceptance remains disabled by default.
