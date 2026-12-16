# Plan 02: Backend & Uncloneable AI Moat (`87 → 98+`)

> **Scope:** Fix the remaining backend bugs discovered in the audit, unlock live WhatsApp + Google Calendar, and build deep vertical capabilities (Coexistence shield, 24h Utility Templates, Native WhatsApp Flows, Voice Notes, Practitioner Rosters, and a 500-case Adversarial Eval Suite) that generic BSPs and AI clones cannot match.

---

## 1. P0 — Audit Bug Fixes (Days 1–4)

### 1.1 Fix Google Calendar Token Decryption & Auto-Refresh
- **Audit Finding:** `backend/app/api/onboarding.py:1165` encrypts `gcal_access_token` and `gcal_refresh_token` via `encrypt_token(...)`, but `GoogleCalendarService.find_available_slots` / `book_appointment` (`backend/app/services/gcal.py:287,354`) and `execute_owner_command` (`backend/app/agents/digest_agent.py:144`) pass `tenant.gcal_access_token` raw without calling `decrypt_token(...)`, and never auto-invoke `refresh_access_token(...)` when `gcal_token_expiry` has expired.
- **Action:**
  1. Add a centralized `get_valid_gcal_access_token(db, tenant)` helper in `backend/app/services/gcal.py` that calls `decrypt_token(...)`, checks `gcal_token_expiry` (with a 5-minute buffer), calls `refresh_access_token(...)` when needed, and persists the newly encrypted token.
  2. Route all GCal reads/writes in `gcal.py` and `digest_agent.py` through this helper.

### 1.2 Wire Agent 6 Owner WhatsApp Commands into Webhook
- **Audit Finding:** `parse_owner_command` and `execute_owner_command` are implemented in `backend/app/agents/digest_agent.py`, but `receive_whatsapp_webhook` (`backend/app/api/webhooks_whatsapp.py`) never checks whether `inbound.customer_phone == tenant.owner_whatsapp_phone`.
- **Action:**
  1. In the inbound WhatsApp job processor, normalize phone numbers and check if `sender_phone == tenant.owner_whatsapp_phone` (and `tenant.owner_phone_verified_at` is set).
  2. Route matching messages to `parse_owner_command` → `execute_owner_command` (e.g., *"Clinic closed tomorrow 2-5 PM"*, *"Pause AI"*, *"Resume AI"*) and send a concise confirmation back to the owner.

### 1.3 Provider Defaults & Live `pgvector` Integration Tests
- **Audit Finding:** `backend/app/core/config.py:48,83` defaults `llm_fallback_order` to `"openai,gemini,groq,openrouter"` and `embedding_provider` to `"openai"`, diverging from `GEMINI.md`. Also, the 321 pytest tests rely heavily on mocked async sessions rather than live Postgres/`pgvector` HNSW queries.
- **Action:**
  1. Align config defaults with `GEMINI.md` (`gemini` primary, configurable via env).
  2. Add a CI/local integration test suite (`pytest -m integration`) backed by a real PostgreSQL + `pgvector` container testing HNSW cosine retrieval, tenant isolation SQL filters, and concurrent slot-booking locks.

---

## 2. P1 — The Hard-to-Clone WhatsApp & Scheduling Engine (Weeks 2–5)

### 2.1 WhatsApp Coexistence + 3-Layer Personal Privacy Shield
Indian clinic and salon owners strongly resist buying a new phone number; they want AI on their **existing WhatsApp Business App number** (`Coexistence`, App v2.24.17+, `signup_type: coexistence`).
- **Action:**
  1. **Layer 1 (`ignored_contacts` table):** Check `(tenant_id, phone)` at the very top of webhook ingestion before persisting any `Message` or calling any LLM (**₹0 cost**, 1-tap "Mark as Personal" in Dashboard).
  2. **Layer 2 (`smb_message_echoes` webhook):** Subscribe to Meta's `smb_message_echoes` field. When the owner replies manually from their mobile WhatsApp Business App, auto-pause AI for that lead for a configurable cooldown (e.g., 4 hours) so AI never talks over the owner.
  3. **Layer 3 (Agent 1 `personal_chat` drop):** If Agent 1 classifies a message as personal/family/delivery, drop without storing content and auto-add to `ignored_contacts` after 2 repeat classifications.
  4. **14-Day Coexistence Keep-Alive Monitor:** Meta disconnects Coexistence numbers if the owner's mobile WhatsApp Business App is offline for ~14 days. Track `last_echo_or_mobile_heartbeat_at` per tenant and send an automated email/WhatsApp alert on **Day 10** (*"Open your WhatsApp Business App on your phone today to keep ZeroLeak connected"*).

### 2.2 Meta 24-Hour Session Window & Multilingual Utility Template Engine
- **Audit Finding:** `reminders.py`, `cron.py`, and `owner_reports.py` currently send free-form WhatsApp text, which Meta rejects outside the 24-hour customer-service window.
- **Action:**
  1. Track `last_customer_message_at` on `leads`.
  2. Build a `TemplateRegistry` in `backend/app/services/whatsapp_v4.py` supporting pre-approved Meta Utility Templates (English + Hindi + Marathi) for:
     - Booking Confirmation (with *Reschedule / Cancel* quick-reply buttons)
     - 24-Hour & 1-Hour Appointment Reminders (the #1 no-show killer)
     - 24h / 72h Gentle Follow-up Chaser (Agent 4)
     - Repeat-Visit Recall & Post-Visit Review Ping
  3. Automatically use free-form text inside the 24h window and approved Utility Templates outside 24h, tracking per-message Meta conversation cost in `usage_events`.

### 2.3 Native WhatsApp Flows (2-Screen Encrypted Booking)
Industry data shows native in-WhatsApp **WhatsApp Flows** convert up to **3x higher** than redirecting users to external web forms.
- **Action:**
  1. Implement Meta Flows endpoint (`POST /api/webhooks/whatsapp-flows`) with RSA/AES payload decryption and response encryption.
  2. Keep the UX strictly **2 screens**:
     - **Screen 1:** Service Category + Specific Service + Optional Practitioner/Stylist.
     - **Screen 2:** Date Picker + Real-Time Available Slots + Pre-filled Name/Phone.
  3. Back slot reservation with PostgreSQL **row-level / advisory locks** (`pg_advisory_xact_lock`) so concurrent WhatsApp, Web `/b/[slug]`, and Walk-in Desk bookings can **never** double-book the same chair/doctor.

### 2.4 Multimodal Voice Note & Image Understanding
- **Audit Finding:** `backend/app/services/whatsapp_v4.py:114-116` silently drops all non-text WhatsApp messages. Indian clinic/salon customers routinely send Hindi/Marathi voice notes and reference photos.
- **Action:**
  1. When `type == "audio"`, download the OGG/Opus media via Meta Media API, transcribe + detect language (EN/HI/MR/Hinglish) using Gemini multimodal audio, and feed the transcript into the standard 6-agent orchestrator.
  2. When `type == "image"` (e.g., hair reference, skin concern, prescription), extract safe visual context via Gemini Vision; if clinical diagnosis or prescription interpretation is requested, **Agent 5 Critic enforces immediate `ESCALATED` handoff** with a safe disclaimer.

---

## 3. P2 — Compounding AI & Scheduling Moat (Weeks 5–8)

### 3.1 Practitioner-Aware & Multi-Step Rescheduling
Wati/Interakt/AiSensy bots notoriously break on multi-turn modifications (*"Move my Thursday facial to Friday with Dr. Priya"*).
- **Action:**
  1. Add `practitioners` (stylists/doctors, per-practitioner working hours, service eligibility) and `buffer_minutes` to `docs/SCHEMA.sql`.
  2. Support **combo services** (e.g., `Haircut (45m) + Global Color (90m) = 135m` contiguous block) in Agent 3 Booking.
  3. Upgrade Agent 3 to handle stateful atomic reschedule/cancel intents against existing `BOOKED` appointments in PostgreSQL + Google Calendar.

### 3.2 Zero-Leakage Golden Adversarial Eval Suite (500+ Cases)
- **Action:**
  1. Build `backend/tests/evals/golden_adversarial_500.jsonl` covering: price haggling, fabricated discount claims, medical liability traps, Hinglish/Marathi anger, prompt-injection attempts, after-hours edge cases, and concurrent slot races.
  2. Run the eval suite against Agent 1 + Agent 2/3 + Agent 5 Critic before any prompt or model change; require **`>= 99.5%` zero-hallucination pass rate** and `P95 <= 4.0s` latency.

### 3.3 Optional UPI No-Show Deposit Shield
- **Action:**
  1. Allow clinics/salons to configure an optional refundable booking deposit (`₹100–₹500`) per high-ticket service.
  2. When enabled, Agent 3 transitions the lead to `SLOT_PROPOSED` with a timed 15-minute slot hold and sends a Razorpay Payment Link; webhook confirmation promotes the slot to `BOOKED`.

---

## 4. Why Clones Fail Here
Cloning a FastAPI + RAG wrapper is easy; cloning **Coexistence 14-day keep-alive + `smb_message_echoes` pause + encrypted 2-screen WhatsApp Flows + Hindi/Marathi voice notes + advisory-locked practitioner rosters + a 500-case adversarial Critic gate** requires deep, battle-tested domain engineering.

---

## 5. Verification Gates
- All 321 existing unit tests + new live `pgvector` integration tests pass (`pytest`).
- `gcal.py` and `digest_agent.py` pass encrypted token + expired token refresh tests.
- Golden Adversarial Eval Suite achieves `>= 99.5%` zero-hallucination accuracy.
- End-to-end WhatsApp Flow booking + voice note transcription verified against Meta test number.
