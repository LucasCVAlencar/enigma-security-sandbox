# Enigma Website Template

A template for studying and developing security and encryption methods. It includes account registration, email verification, manual approval, messaging, an authenticated gallery, and an admin dashboard.

## Responsible security testing

Use Enigma for security testing only on systems you own or have explicit permission to assess. Keep tests in an isolated local or staging environment and use fictional data. Do not test third-party systems or production services without explicit authorization. This template supports learning and defensive research; it does not grant permission to test any system.

## Requirements

- Node.js 20 or later
- PostgreSQL 13 or later
- A Resend account with a verified sender domain, except in local test mode
- Cloudflare Turnstile site and secret keys, except in local test mode

## Local setup

1. Install the dependencies:

   ```powershell
   npm install
   ```

2. Create a PostgreSQL database. The local `.env` file can use `LOCAL_TEST_MODE=true` to simulate Turnstile and email without external service calls. In this mode, registration accepts only the fixed local test token, and emails — including verification links — are printed to the terminal. Use fictional data only.

   Local test mode only starts with `NODE_ENV=development`, a localhost origin, and a listener bound to `127.0.0.1`; it is rejected in production. To use real services, set `LOCAL_TEST_MODE=false` and configure Resend and Turnstile credentials.

3. Configure `DATABASE_URL`, `APP_ORIGIN`, `EMAIL_FROM`, and `SENSITIVE_CONTENT_ADMIN_EMAIL` in `.env`. Generate three separate 32-byte keys and encode each one as Base64:

   ```powershell
   $bytes = New-Object byte[] 32
   [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
   [Convert]::ToBase64String($bytes)
   ```

   Run the command separately for `DATA_ENCRYPTION_KEY_BASE64`, `EMAIL_HMAC_KEY_BASE64`, and `CSRF_HMAC_KEY_BASE64`. Do not reuse keys across environments; keep backups of the encryption key. The current code uses key version `1`; changing the key without migrating the data will make encrypted values unreadable.

4. Create the tables:

   ```powershell
   npm run db:setup
   ```

   This command installs the initial schema; it is not an incremental migration tool.

   Create the local demo client account:

   ```powershell
   npm run test-user:create
   ```

   This command is available only when `LOCAL_TEST_MODE=true`.

5. Create the single admin account. The email entered in the terminal must match `SENSITIVE_CONTENT_ADMIN_EMAIL`; the password is entered without being echoed:

   ```powershell
   npm run admin:create
   ```

6. Start the website:

   ```powershell
   npm run dev
   ```

   In local test mode, visit `http://127.0.0.1:3000`. The interface includes registration, verification, login, client account, and admin dashboard pages.

7. Run the unit security tests:

   ```powershell
   npm test
   ```

## Local setup with Docker Compose

Use this workflow for local testing only. Compose runs PostgreSQL and the app in local test mode; emails are printed to the app logs instead of being sent.

1. Make sure Docker Desktop is running. Copy `.env.example` to `.env`, generate three independent keys as described above, and set `SENSITIVE_CONTENT_ADMIN_EMAIL` to a test address such as `admin@example.test`. Keep `.env` local; Compose passes its values to the app container at runtime.

   ```powershell
   Copy-Item .env.example .env
   ```

2. Start the database and create the schema:

   ```powershell
   docker compose build app
   docker compose up -d db
   docker compose run --rm app npm run db:setup
   docker compose run --rm app npm run test-user:create
   ```

3. Start the app:

   ```powershell
   docker compose up -d app
   ```

4. Create the admin account:

   ```powershell
   docker compose exec app npm run admin:create
   ```

   Enter the exact email configured in `SENSITIVE_CONTENT_ADMIN_EMAIL`, then provide the admin display name and choose a strong password of at least 12 characters. Password input is hidden, and the password is stored as an Argon2id hash rather than in `.env`.

5. Visit `http://localhost:3000/admin.html` and sign in with the admin email and password you just entered.

## Local demo client account

The following pre-approved client account is for local testing only:

- Name: `test_user`
- Email: `user@test.com`
- Password: `usertestspassword`

Create it with `npm run test-user:create`, or use `docker compose run --rm app npm run test-user:create` with Docker Compose. The script refuses to run unless `LOCAL_TEST_MODE=true`. Never deploy this shared test account or its credentials.

## Environment variables

| Variable | Purpose |
| --- | --- |
| `NODE_ENV` | `development`, `test`, or `production` |
| `LOCAL_TEST_MODE` | Set to `true` only for local testing without external services; requires development mode and localhost |
| `PORT` | Local HTTP port |
| `APP_ORIGIN` | Exact public origin used by CORS, CSRF, and email links |
| `DATABASE_URL` | PostgreSQL connection string |
| `DATA_ENCRYPTION_KEY_BASE64` | 32-byte AES-256-GCM key |
| `EMAIL_HMAC_KEY_BASE64` | Separate HMAC-SHA256 key for email lookups |
| `CSRF_HMAC_KEY_BASE64` | Separate HMAC key for CSRF tokens |
| `RESEND_API_KEY` | Resend API key; required outside local test mode |
| `EMAIL_FROM` | Sender address verified with Resend |
| `SENSITIVE_CONTENT_ADMIN_EMAIL` | Email address that must match the created admin account |
| `TURNSTILE_SECRET_KEY` | Turnstile secret key, server-side only; required outside local test mode |
| `TURNSTILE_SITE_KEY` | Public Turnstile widget site key; required outside local test mode |
| `PHOTO_STORAGE_DIR` | Private directory for photos; defaults to `./private-uploads` |
| `MAX_PHOTO_BYTES` | Upload limit; defaults to and is capped at 10 MiB |
| `TRUST_PROXY` | Set to `1` only behind a trusted proxy that sets `X-Forwarded-Proto` |

Never commit `.env`, keys, credentials, a production database, or the contents of `private-uploads`.

The `.gitignore` file ignores `.env` and `.env.*` files while allowing `.env.example` to be committed.

## Data flow and security

- Registration: Turnstile is verified on the server. Before leaving the browser, the password is transformed with Argon2id using `sensitive_content:v1:<normalized-email>` as a public, site-specific salt; the backend applies Argon2id again before storing it. The name, email, and initial message are encrypted with AES-256-GCM. The email also has a deterministic HMAC for lookup and authentication.
- Verification: the random token is 256 bits; only its SHA-256 hash is stored, and it expires after 24 hours. The token is placed in the link fragment (`#`), which is not sent to the web server. After verification, a notification containing the first message is queued for Enigma.
- Approval: only accounts with verified email addresses can be approved or rejected. Login requires both a verified email address and approved status.
- Email: the `email_outbox` table stores encrypted payloads and supports retries. The worker may deliver again after failures, so notifications should be treated as *at least once* delivery.
- Sessions: HttpOnly, SameSite=Strict cookie, Secure in production, valid for three hours. The database stores only the SHA-256 hash of the session token; tokens are not stored in browser storage.
- Messages: text is encrypted at rest. Replies and messages are escaped in HTML templates and rendered via `textContent` in the frontend.
- Photos: validate file size and actual format signatures (JPEG, PNG, or WebP), use a UUID as the filename, and store files outside `public/`. Content is served only through an authenticated route.

Names and email addresses are decrypted on the server only when needed. The email HMAC supports equality checks and lookups; it cannot recover the address. Session tokens are random and high-entropy; storing their SHA-256 hashes is appropriate and does not replace Argon2id for passwords.

### Browser-side password derivation

Registration and login derive the password in the browser before sending it to the API. This step uses Argon2id and a deterministic salt made from the application prefix, format version, and normalized email address:

```text
sensitive_content:v1:<normalized-email>
```

This is not reversible encryption and does not replace HTTPS. It also does not protect against a compromised backend: the derived value received by the API acts as this site's credential and is transformed again with Argon2id on the server before being stored in the database. Likewise, anyone who captures this value could still try to reuse it on this site.

This layer protects the user's context: the original password, which may have been reused on other services, is not sent in plaintext in the request. An intercepted derived value does not directly reveal the original password or provide the same credential for other websites. HTTPS remains mandatory in production to protect all communication, including the derived credential, cookies, personal data, and messages.

## Deployment

1. Use managed PostgreSQL with TLS, encrypted backups, and restricted network access. Apply `sql/schema.sql` once to an empty database.
2. Configure secret variables in the provider's secret manager, not in the repository. Use HTTPS URLs in `APP_ORIGIN` and configure that host in Turnstile.
3. Run Node behind a trusted TLS proxy. Set `TRUST_PROXY=1` only if the proxy correctly removes or sets forwarded headers; in production, the app rejects traffic that does not arrive over HTTPS.
4. Mount `PHOTO_STORAGE_DIR` as a private persistent volume that is writable by the app user and not exposed as a static directory. For multiple instances, use shared private storage or move files to a private bucket with reads mediated by the backend.
5. Run `npm run admin:create` in an interactive admin terminal to provision the admin account. First deploy to a test environment with test email and Turnstile services.
6. Monitor email worker failures and pending queues without logging tokens, addresses, messages, secrets, or request bodies. Configure automatic restarts and graceful process shutdown.

This version does not use WebSockets. Conversations refresh when screens are opened or reloaded; real-time notifications can be added later without exposing the session cookie.

## Security checklist

- [x] Browser-side Argon2id with a site-specific salt and backend Argon2id with a per-password salt generated by the library.
- [x] Email searchable by HMAC-SHA256; email, name, and messages encrypted with AES-256-GCM.
- [x] HttpOnly, SameSite=Strict session cookie; Secure in production; only the token hash is stored in the database.
- [x] CSRF protection for mutating operations, with Origin validation and a custom header token.
- [x] Parameterized runtime queries; IDs and payloads are not concatenated into SQL.
- [x] Rate limits for registration, login, verification, and message sending.
- [x] Helmet, CSP, single-origin CORS, JSON size limit, and HTTPS required in production.
- [x] Random, single-use, expiring verification token stored only as a hash.
- [x] Generic login errors, input validation, `textContent` rendering, and email escaping.
- [x] Uploads validated by size, signature, format, and pixel limit; images are reprocessed to remove metadata before storage.
- [x] Public website images and dashboard uploads are reprocessed to remove location and camera metadata.
- [ ] Before production: configure TLS/proxy, test keys and backups, define retention/deletion policies, and validate Resend deliverability.
- [ ] Before production: review logs/alerts, update dependencies, and run an independent penetration test.

## Tests

`npm test` runs unit checks for encryption, HMAC, CSRF tokens, and template escaping. The full flow requires PostgreSQL, Turnstile, and Resend to be configured and should be validated in a staging environment before release.
