# Plan 01: Security & Production Hardening (`62 → 95+`)

> **Scope:** Close every security, billing, reliability, and operational gap identified in the Production Readiness Audit and `docs/LAUNCH_TODO_CHECKLIST.md` so ZeroLeak can safely onboard self-serve paying clinics and salons.

---

## 1. P0 — Immediate Pre-Launch Blockers (Days 1–3)

### 1.1 Remove Hardcoded Credential Backdoor (`CRITICAL`)
- **Audit Finding:** `backend/app/api/auth.py` (lines 59–67, 211–265, 394–401) contains hardcoded plaintext `_UNLIMITED_TESTER_EMAIL` and `_UNLIMITED_TESTER_PASSWORD` that bypass `INVITE_CODE` on `/register`, grant `plan_tier="business"`, `PlanStatus.ACTIVE`, `monthly_token_cap=10_000_000`, and match `FOUNDER_ADMIN_EMAIL` in `render.yaml:37` (granting `role="admin"` across all tenants).
- **Action:**
  1. Delete `_UNLIMITED_TESTER_EMAIL`, `_UNLIMITED_TESTER_PASSWORD`, and all special-case branches in `backend/app/api/auth.py`.
  2. Rotate the founder admin password, `SECRET_KEY`, `CRON_SECRET`, and `TOKEN_ENCRYPTION_KEY` in Render/Neon.
  3. If internal QA accounts are needed, seed them only via an explicit, non-committed CLI script in local dev or standard `INVITE_CODE` + admin panel grant.

### 1.2 JWT Session Revocation on Staff Deactivation & Password Reset
- **Audit Finding:** `require_tenant_member` and `require_tenant_owner` (`backend/app/core/auth.py:449-485`) trust stateless 7-day JWTs without checking `StaffUser.is_active` or password version, allowing a fired receptionist or compromised token to retain `/desk` or `/dashboard` access for up to 7 days.
- **Action:**
  1. Add `token_version: int = 1` to `tenants` and `staff_users` in `docs/SCHEMA.sql` and `backend/app/core/models.py`.
  2. Embed `tv` (token version) in issued JWT claims.
  3. On password reset, staff deactivation (`is_active=False`), or "Log out all devices," increment `token_version` in PostgreSQL.
  4. Validate `claims.tv == user.token_version` and `is_active == True` in `require_tenant_member` / `require_tenant_owner` (cacheable for 30s or via fast PK lookup).

### 1.3 Enforce Encryption Keys & Fail-Closed Token Decryption
- **Audit Finding:** `backend/app/core/security.py:13-40` silently derives `TOKEN_ENCRYPTION_KEY` from `SECRET_KEY` if unset, and `decrypt_token()` silently returns raw ciphertext on `InvalidToken`.
- **Action:**
  1. In `backend/app/main.py` startup guardrails, require an explicit, valid Fernet `TOKEN_ENCRYPTION_KEY` whenever `ENV=production`.
  2. Make `decrypt_token()` raise a typed `TokenDecryptionError` on `InvalidToken` (never return raw ciphertext to downstream HTTP clients).

### 1.4 Live Server-Side Billing Checkout (Razorpay + Dodo)
- **Audit Finding:** `POST /api/billing/tenants/{tenant_id}/select-plan` and `/addon` (`backend/app/api/webhooks_billing.py:54-134`) only update local DB fields and return a text `checkout_hint` (`backend/app/services/billing.py:143-160`), with `billing_live=False` (`config.py:41`).
- **Action:**
  1. Implement `RazorpayClient.create_subscription(...)` (`POST /v1/subscriptions` with 7-day trial `start_at` and `₹1` UPI AutoPay auth link / `subscription_id` for Razorpay Checkout JS).
  2. Implement `DodoClient.create_checkout_session(...)` for global USD plans (`$49 / $99 / $199`) and add-on packs.
  3. Enforce idempotency keys on checkout creation and verify webhook `event_id` deduplication so duplicate Razorpay/Dodo webhooks never double-credit reply caps.
  4. Enforce `is_trial_expired()` in `backend/app/api/external_booking.py:150` (currently checks `plan_status` only).

### 1.5 Health Check, Admin OOM & Rate Limiter Fixes
- **Audit Finding:** `GET /health` (`backend/app/main.py:263-273`) returns HTTP `200` even when `db == "unreachable"`; `backend/app/api/admin.py:82-85` loads every `Message` row of the month into Python RAM (OOM risk on 512 MB Render Starter).
- **Action:**
  1. Return HTTP `503 Service Unavailable` from `/health` when `SELECT 1` fails so Render/load balancers stop routing traffic to unhealthy instances.
  2. Rewrite `/api/admin/overview` to compute monthly counts/tokens via SQL `COUNT(*)` / `SUM(...)` aggregates grouped by `tenant_id`.

---

## 2. P1 — Reliability, Queues & Compliance (Weeks 1–2)

### 2.1 Async WhatsApp Webhook Ingestion (Sub-300ms ACK)
- **Audit Finding:** `receive_whatsapp_webhook` (`backend/app/api/webhooks_whatsapp.py:126-329`) runs the full multi-agent LLM pipeline synchronously before returning `200`. Meta enforces short webhook timeouts and triggers retry storms if responses exceed ~5s.
- **Action:**
  1. Add an `inbound_jobs` table (`id`, `tenant_id`, `dedupe_key`, `payload_json`, `status`, `attempts`, `next_run_at`, `last_error`) in `docs/SCHEMA.sql`.
  2. In `POST /api/webhooks/whatsapp`, verify `X-Hub-Signature-256`, insert into `inbound_jobs` with `ON CONFLICT (dedupe_key) DO NOTHING`, and return `200 OK` in `<300ms`.
  3. Run a background worker loop (using `SELECT ... FOR UPDATE SKIP LOCKED`) with exponential backoff (`5s, 30s, 2m`) and a dead-letter state (`FAILED`) surfaced in `/admin/health`.

### 2.2 Atomic Per-Lead Cron Processing & Reliable Scheduling
- **Audit Finding:** `run_chaser_batch` (`backend/app/api/cron.py:70-188`) commits once at the end of the entire loop—a mid-batch error rolls back `chaser_step` after WhatsApp messages were already sent, causing duplicate nudges. `.github/workflows/cron.yml` can be delayed 5–25 min, pauses after 60 days of repo inactivity, and exits `0` if secrets are unset (`cron.yml:43-46`).
- **Action:**
  1. Refactor `run_chaser_batch`, `reminders`, and `owner_reports` to lock and commit **per lead / per appointment** immediately after each successful send.
  2. Migrate scheduled triggers from GitHub Actions to **Render Cron Jobs** (or dedicated scheduler worker) and fail non-zero with founder alert if `CRON_SECRET` / `BACKEND_URL` is missing.
  3. Add a dead-man's-switch check in `/admin/health` alerting if any cron job has not succeeded within `2x` its schedule interval.

### 2.3 Email & Mobile OTP Anti-Abuse Stack (`LAUNCH_TODO_CHECKLIST.md` §§3–4)
- **Action:**
  1. Verify `zeroleak.co.in` SPF, DKIM, and DMARC records in Resend (moving off `onboarding@resend.dev`).
  2. Add `otp_challenges` table storing **HMAC-SHA256 hashed** 6-digit OTPs (`secrets.randbelow`), 5–10 min TTL, `email_verified_at`, and `phone_verified_at`.
  3. Implement `POST /api/auth/otp/send` and `POST /api/auth/otp/verify` with: 60s resend cooldown, max 5 OTPs/hour per destination & IP, 5-attempt brute-force lockout, and **Cloudflare Turnstile** verification.
  4. Require WhatsApp Authentication Template OTP (~₹0.11–₹0.14/OTP, zero TRAI DLT needed) on the Owner Personal WhatsApp number before enabling escalations/digests.

### 2.4 CI/CD, Alembic Migrations, Observability & Container Hardening
- **CI Pipeline:** Create `.github/workflows/ci.yml` running `pytest` (backend), `npm run typecheck` + `npm run build` (frontend), and Playwright E2E on every PR/push.
- **Versioned Migrations:** Adopt **Alembic** for forward/backward schema migrations and update `backend/scripts/migrate.py` verification to assert all tables (currently checks only 9 of 15 tables).
- **Observability:** Add Sentry SDK + structured JSON logging (`request_id`, `tenant_id`, `lead_id`, `latency_ms`) + global FastAPI exception handler.
- **Container & Rate Limiter:** Update `backend/Dockerfile` to run as a non-root user with a `HEALTHCHECK` instruction; back `SlidingWindowRateLimiter` (`backend/app/core/rate_limit.py`) with Redis (or Postgres fallback) for multi-worker deployments.
- **DPDP Act Compliance:** Record explicit patient/customer consent timestamps on `/b/[slug]` and initial WhatsApp opt-in, and implement a 1-click customer data erasure endpoint logged in `admin_audit_log`.

---

## 3. Why Clones Fail Here
A freshly generated AI clone will ship stateless JWTs, synchronous webhooks that timeout under Meta retries, in-memory rate limits, unverified `onboarding@resend.dev` emails landing in spam, and stubbed payment links. Closing all items above creates a **compliance and operational reliability barrier** that takes weeks of real-world engineering to match.

---

## 4. Verification Gates
- `pytest` passes 100% including new tests for: JWT `token_version` revocation, `503` on DB health failure, SQL-aggregated `/api/admin/overview`, async `inbound_jobs` deduplication, per-lead atomic chaser commits, and Razorpay/Dodo checkout creation.
- `.github/workflows/ci.yml` green on PRs.
- Successful end-to-end test of a live `₹1` Razorpay UPI AutoPay mandate and OTP signup in staging.
