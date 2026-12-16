# ZeroLeak — Benchmark Roadmap & Uncloneable Moat Strategy

> **Objective:** Elevate ZeroLeak from a strong **79 / 100** pre-launch system into a **95+ / 100** category-defining benchmark for local service SMBs (clinics, salons, spas, consultants) that cannot be trivially replicated with a weekend AI-coding prompt.

---

## 1. Current Audit Baseline vs. Benchmark Targets

| Dimension | Current Score | Weight | Weighted | Target Score | Governing Plan |
|---|---:|---:|---:|---:|---|
| **Usefulness & Commercial Potential** | 80 / 100 | 30% | 24.0 | **96 / 100** | [04_PRODUCT_MOAT_AND_GROWTH_PLAYBOOK.md](./04_PRODUCT_MOAT_AND_GROWTH_PLAYBOOK.md) |
| **Backend Work & AI Architecture** | 87 / 100 | 25% | 21.8 | **98 / 100** | [02_BACKEND_AND_UNCLONEABLE_AI_MOAT.md](./02_BACKEND_AND_UNCLONEABLE_AI_MOAT.md) |
| **Frontend, Portal UX & E2E** | 87 / 100 | 20% | 17.4 | **97 / 100** | [03_FRONTEND_AND_BENCHMARK_UX_PLAN.md](./03_FRONTEND_AND_BENCHMARK_UX_PLAN.md) |
| **Production Readiness & Security** | 62 / 100 | 25% | 15.5 | **95 / 100** | [01_SECURITY_AND_PRODUCTION_HARDENING.md](./01_SECURITY_AND_PRODUCTION_HARDENING.md) |
| **Overall Composite** | **79 / 100** | **100%** | **78.7** | **96+ / 100** | **All 4 Plans** |

---

## 2. What AI Clones Can Build in 48 Hours vs. What They Cannot Clone

If a competitor opens Claude or Antigravity tomorrow to copy ZeroLeak, they can reproduce basic FastAPI CRUD, a Next.js dashboard, and a RAG prompt in 48 hours. **They will fail on the 5 compounding moats below:**

| Moat Layer | Why a Weekend AI Clone Fails | How ZeroLeak Locks It In |
|---|---|---|
| **1. Regulatory, Meta & Payment Compliance Wall** | Meta Business Verification, Tech Provider Advanced Access, Embedded Signup v4, Coexistence rules, 24h Utility Templates, Razorpay UPI AutoPay KYC, and Resend SPF/DKIM/DMARC cannot be prompt-engineered—they take weeks of operational verification and exact webhook state handling. | Complete Meta Tech Provider + Coexistence + Razorpay UPI AutoPay + Resend/WhatsApp OTP stack ([Plan 01](./01_SECURITY_AND_PRODUCTION_HARDENING.md)). |
| **2. Real-World SMB Edge Cases** | Generic bots (and clones) break on Indian/global SMB reality: owners using personal WhatsApp Business numbers (Coexistence 14-day keep-alive), Hindi/Marathi/Hinglish voice notes, multi-chair parallel capacity, combo service durations, and mid-conversation rescheduling (*"Move my Thursday facial to Friday with Dr. Priya"*). | 3-Layer Coexistence Privacy Shield, Gemini voice-note transcription, native 2-screen WhatsApp Flows, and PG advisory-locked slot engine ([Plan 02](./02_BACKEND_AND_UNCLONEABLE_AI_MOAT.md)). |
| **3. Zero-Leakage Golden Eval Benchmark** | Prompt-only chatbots hallucinate discounts, quote unverified prices, and give unsafe medical advice—causing owners to turn them off in 48 hours. | Deterministic state machine + Agent 5 Critic + **500+ adversarial clinic/salon eval suite** gating every release at `>= 99.5%` zero-hallucination accuracy ([Plan 02](./02_BACKEND_AND_UNCLONEABLE_AI_MOAT.md)). |
| **4. Habit, Recall Revenue & Trust Surface** | Clones stop at "lead reply." When an app drives 20–30% of repeat-visit revenue, Google Maps reviews, and front-desk token queues, switching costs become prohibitive. | 90-second Magic Onboarding, Owner Mobile PWA, Repeat-Visit Recall Engine, Google Review Booster, and UPI No-Show Deposit Shield ([Plan 03](./03_FRONTEND_AND_BENCHMARK_UX_PLAN.md), [Plan 04](./04_PRODUCT_MOAT_AND_GROWTH_PLAYBOOK.md)). |
| **5. Physical + Agency Distribution Flywheel** | Software-only clones have zero distribution. | Branded QR reception standees in clinic waiting rooms + Click-to-WhatsApp Ad Agency Partner Program + Practo/Zenoti/Fresha bridges ([Plan 04](./04_PRODUCT_MOAT_AND_GROWTH_PLAYBOOK.md)). |

---

## 3. Sequenced 90-Day Master Timeline

### Phase A (Days 1–14): Launch-Safe & Revenue-Live
- **Security & Auth P0s:** Remove hardcoded tester/admin backdoor in `backend/app/api/auth.py`, add JWT session revocation (`token_version` / `is_active`), enforce `TOKEN_ENCRYPTION_KEY`, fail closed on `InvalidToken`.
- **Billing & Ops P0s:** Implement live Razorpay Subscriptions (`₹1` UPI AutoPay 7-day trial) and Dodo Checkout creation; fix `/health` HTTP `503` on DB outage, SQL-aggregate `/api/admin/overview`, and enforce `is_trial_expired()` on external booking.
- **Backend P0 Bug Fixes:** Fix `decrypt_token` + token refresh in `gcal.py` and `digest_agent.py`; wire Agent 6 owner WhatsApp commands into `webhooks_whatsapp.py`.
- **CI/CD & Repo Hygiene:** Add `.github/workflows/ci.yml` (`pytest`, `npm run typecheck`, `npm run build`), remove stale `.next-b`/`.next-build` refs in `web/tsconfig.json`, and add `@playwright/test` + `lint` scripts.

### Phase B (Days 15–35): The WhatsApp Uncloneable Core
- **Async Ingestion & Scheduling:** Decouple WhatsApp webhook acknowledgment (`<300ms` HTTP 200) into a durable Postgres `SKIP LOCKED` worker queue; make cron chaser/reminder commits atomic per lead; move off GitHub Actions cron to Render Cron + dead-man's-switch alerts.
- **Meta Tech Provider & Coexistence:** Go live with Embedded Signup v4 (`FB.login` JS SDK), `ignored_contacts`, `smb_message_echoes` auto-pause, Agent 1 `personal_chat` drop, and **14-day Coexistence keep-alive monitoring**.
- **24h Template Engine & Native Flows:** Auto-switch to Meta-approved multilingual Utility Templates outside the 24h window; launch 2-screen encrypted **WhatsApp Flows** for in-chat booking; add Gemini transcription for **Hindi/Marathi/Hinglish voice notes**.
- **OTP Anti-Abuse:** Ship Resend SPF/DKIM/DMARC Email OTP + Meta Auth Template Mobile OTP + Cloudflare Turnstile.

### Phase C (Days 36–60): Zero-Churn Revenue & Magic UX
- **Frontend Modularity & Magic Onboarding:** Split `onboarding/page.tsx` (2,367 LOC) and `dashboard/page.tsx` (1,268 LOC); ship **90-Second Magic Onboarding** (Google Maps URL / rate-card photo → instant live sandbox) and **Owner Mobile PWA** with Web Push escalation alerts.
- **Golden Eval & Practitioner Rosters:** Build the 500-case adversarial Critic benchmark (`>= 99.5%` pass gate) and multi-step stylist/doctor rescheduling + optional **UPI No-Show Deposit Shield**.
- **Retention Engines:** Launch Automated Repeat-Visit Recall Engine and Post-Visit Google Review Booster.

### Phase D (Days 61–90): Category Dominance & Distribution
- **Pilot-to-Scale Execution:** Convert first 10–50 paying clinics/salons (Pune & Mumbai Dental/Derma/Salons) via the 7-day Draft-Mode-to-ROI-Proof funnel.
- **Vertical Blueprints & Partner Flywheel:** Ship 1-click Dental, Derma, Salon, Spa, Physio starter packs; launch the **Click-to-WhatsApp Ad Agency Partner Program** (20% rev-share); build 2-way calendar bridges for Practo, Zenoti, and Fresha.

---

## 4. Plan Documents
1. [01_SECURITY_AND_PRODUCTION_HARDENING.md](./01_SECURITY_AND_PRODUCTION_HARDENING.md) — Production Readiness Plan (`62 → 95+`)
2. [02_BACKEND_AND_UNCLONEABLE_AI_MOAT.md](./02_BACKEND_AND_UNCLONEABLE_AI_MOAT.md) — Backend & AI Benchmark Plan (`87 → 98+`)
3. [03_FRONTEND_AND_BENCHMARK_UX_PLAN.md](./03_FRONTEND_AND_BENCHMARK_UX_PLAN.md) — Frontend & UX Benchmark Plan (`87 → 97+`)
4. [04_PRODUCT_MOAT_AND_GROWTH_PLAYBOOK.md](./04_PRODUCT_MOAT_AND_GROWTH_PLAYBOOK.md) — Commercial, Growth & Defensibility Plan (`80 → 96+`)
