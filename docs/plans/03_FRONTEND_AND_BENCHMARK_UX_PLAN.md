# Plan 03: Frontend & Benchmark UX (`87 → 97+`)

> **Scope:** Complete the remaining frontend live integrations (Checkout & Embedded Signup v4), eliminate codebase monoliths/hygiene debt, and ship signature UX workflows ("90-Second Magic Onboarding", Owner Mobile PWA, Interactive Critic Simulator) that make ZeroLeak feel 10x better than Wati, Interakt, or Fresha.

---

## 1. P0 — Launch-Critical Wiring & Repo Hygiene (Weeks 1–2)

### 1.1 Wire Live Payment Checkout UI (`BILLING_LIVE=true`)
- **Audit Finding:** Onboarding Step 3 (`web/src/app/onboarding/page.tsx`) only saves plan intent via `api.selectPlan`, while `BILLING_LIVE` (`web/src/lib/features.ts`) defaults to `false`.
- **Action:**
  1. Integrate **Razorpay Checkout JS** modal in Onboarding Step 3 and `/dashboard` billing upgrade banner for India (`₹1` UPI AutoPay 7-day trial mandate → Starter ₹2,499 / Growth ₹4,999 / Business ₹9,999).
  2. Integrate **Dodo Payments Hosted Checkout** redirect + return-status polling for global USD plans (`$49 / $99 / $199`) and add-on reply packs.
  3. Add clear trial countdown, reply-quota meter, and 1-click add-on top-up inside `UpgradeBanner.tsx`.

### 1.2 Wire Meta Embedded Signup v4 (`FB.login` JS SDK)
- **Audit Finding:** WhatsApp connection in Onboarding Step 4 is currently gated behind `WHATSAPP_COMING_SOON` without the live Meta `FB.login` JS SDK flow.
- **Action:**
  1. Load Meta JS SDK in Onboarding Step 4 and Settings, configured with `NEXT_PUBLIC_WHATSAPP_CONFIG_ID` (`Embedded Signup v4`).
  2. Add an explicit **"Keep using my existing WhatsApp Business App number (Coexistence)"** vs **"Use a dedicated business number"** selector that passes `signup_type: coexistence` when chosen and explains the 14-day phone online requirement clearly.
  3. Display a live **WABA Connection Health Pill** in `/dashboard` (Webhook status, Coexistence heartbeat, 24h template readiness).

### 1.3 Repo Hygiene & Standard Frontend QA Tooling
- **Audit Finding:** `web/tsconfig.json` references stale `.next-b`/`.next-build` directories; `web/package.json` lacks `lint` and `@playwright/test` scripts.
- **Action:**
  1. Delete stale `.next-b`/`.next-build` folders and clean `web/tsconfig.json`.
  2. Add `npm run lint` (`eslint` / `next lint`) and Playwright CI execution to `web/package.json` and `.github/workflows/ci.yml`.

---

## 2. P1 — Modular Refactor & 90-Second "Magic Onboarding" (Weeks 3–5)

### 2.1 Decompose Oversized Page Monoliths
- **Audit Finding:** `web/src/app/onboarding/page.tsx` (2,367 LOC) and `web/src/app/dashboard/page.tsx` (1,268 LOC) are oversized client components.
- **Action:**
  1. Extract `web/src/components/onboarding/StepAccount.tsx`, `StepKnowledge.tsx`, `StepBilling.tsx`, and `StepChannels.tsx`.
  2. Extract `web/src/components/dashboard/InboxTab.tsx`, `HeroRoiStrip.tsx`, and `EscalationAlertBanner.tsx`.
  3. Enforce `<400 LOC` per page/component file going forward.

### 2.2 90-Second "Magic Onboarding" (Category Benchmark)
Most SaaS tools lose 60–70% of clinic/salon owners during manual setup. ZeroLeak should deliver an "aha!" moment in under 90 seconds.
- **Action:**
  1. **Step 1 Zero-Typing Pre-fill:** Owner pastes their **Google Maps / Website URL** or snaps a **photo of their printed rate card**; ZeroLeak auto-populates business name, hours, address, services, durations, and prices in ~15 seconds.
  2. **Instant Live Sandbox:** Immediately launch a split-screen preview of their own `/b/[slug]` bot pre-loaded with their real prices so they can test it before entering card/UPI details.
  3. **1-Click Vertical Blueprints:** Offer starter templates (*Dental Clinic*, *Skin & Aesthetic Clinic*, *Hair & Beauty Salon*, *Spa*, *Physiotherapy*) that pre-fill common safety intake rules and FAQs.

### 2.3 Owner "Zero-Dashboard" Mobile PWA
Clinic and salon owners work from their phones, not desktops.
- **Action:**
  1. Add PWA manifest + service worker for `/dashboard` and `/desk` (installable to iOS/Android home screen).
  2. Support **Web Push notifications** for `ESCALATED` leads (anger, discount request, clinical question) with deep links straight into the lead's thread.
  3. Add a 1-tap **"Mark as Personal Contact"** button on every Inbox card (writes to `ignored_contacts` for Coexistence privacy).
  4. Elevate the **Revenue Protected Hero Card** at the top of `/dashboard`: exact `₹ / $` recovered from after-hours inquiries, no-shows prevented by reminders, and hours of front-desk time saved.

---

## 3. P2 — Trust & Operational Benchmark UX (Weeks 6–8)

### 3.1 Interactive "Try to Break Me" Critic Simulator
- **Action:**
  1. In `/chat` and the Onboarding preview, add 1-click adversarial test chips (*"Ask for 30% discount"*, *"Ask in Hinglish"*, *"Ask about an unlisted treatment"*, *"Try double-booking 5 PM"*).
  2. Render a live **"Agent 5 Critic Trace"** badge showing the guardrail decision (`APPROVED` with clickable rate-card citation, or `ESCALATED` with reason) so owners visibly trust the AI within 60 seconds.

### 3.2 Unified Customer Timeline & Receptionist Polish
- **Action:**
  1. Add a slide-over **Customer Profile Drawer** shared across `/dashboard` Inbox, Appointments, and `/desk` Queue showing: verified mobile number, past appointments, pre-visit intake/allergy notes, no-show count, and a 1-click **"Send Rebook Invite"** button.
  2. Add keyboard shortcuts (`J`/`K` navigate leads, `A` approve draft, `E` edit) for high-volume reception desks.

---

## 4. Why Clones Fail Here
Generic admin dashboards feel like developer tools. A **90-second rate-card-to-live-bot onboarding**, **live Critic citation proof**, **1-tap personal-contact Coexistence shield**, and **installable mobile PWA** create immediate emotional trust with non-technical clinic and salon owners.

---

## 5. Verification Gates
- `npm --prefix web run typecheck`, `npm --prefix web run lint`, and `npm --prefix web run build` pass with 0 errors/warnings.
- All 9 Playwright E2E scripts pass in CI, plus new E2E specs for: Razorpay/Dodo checkout flow, Magic Onboarding URL/rate-card pre-fill, and "Mark as Personal" Coexistence action.
- Mobile viewport (`390x844`) audit confirms 0 horizontal overflow and `>= 44px` tap targets on `/dashboard`, `/desk`, `/b/[slug]`, and `/onboarding`.
