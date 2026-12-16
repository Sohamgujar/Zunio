# ZeroLeak — Founder Sales, Onboarding & Operations Playbook

> **Purpose:** Your single reference guide for Meta Tech Provider setup, client WhatsApp onboarding, personal vs. business numbers, privacy answers, OTP verification, unit economics across all plans, and selling to clinics, salons, spas, and consultants.

---

## 1. Tracking Meta Verification & Going Live as a Tech Provider

### Where to Track Your Current Meta Status
1. **Meta Business Verification (Legal entity / UDYAM / documents):**  
   `https://business.facebook.com/settings/security` → Select your Business Portfolio → check the **Business verification** card (`In review`, `Action required`, or `Verified`).
2. **App Review & Tech Provider Onboarding:**  
   `https://developers.facebook.com/apps/` → Select your app → check **App Review → Requests** and the **WhatsApp** product tab.
3. **WhatsApp Business Account & Display Name:**  
   `https://business.facebook.com/wa/manage/home/` → **Account tools → Phone numbers** (display name approval, quality rating, messaging limits).
4. **Rejections, Appeals & Extra Info Requests:**  
   `https://business.facebook.com/business-support-home/`

### Step-by-Step Checklist After Business Verification Is Approved
1. **Tech Provider Onboarding & Access Verification:**
   - Open **Meta for Developers → Your App → WhatsApp → Quickstart / Tech Provider Onboarding** and click **Start Onboarding**.
   - Accept the **Meta Tech Provider Terms** & **WhatsApp Business Solution Terms**.
   - Complete **Access Verification** describing your multi-tenant AI front-desk SaaS. Ensure `zeroleak.co.in`, footer legal details, Privacy Policy (`/privacy`), Terms (`/terms`), and Data Deletion (`/data-deletion`) match your verified business entity.
2. **Configure Facebook Login for Business (Embedded Signup v4):**
   - Go to **Facebook Login for Business → Configurations → Create Configuration** for **WhatsApp Embedded Signup**.
   - Select permissions: `whatsapp_business_management` and `whatsapp_business_messaging`.
   - Save the **Configuration ID** into `NEXT_PUBLIC_WHATSAPP_CONFIG_ID` (and `WHATSAPP_CONFIG_ID`).
   - Under **Settings**, add `https://zeroleak.co.in` to **Allowed Domains for the JavaScript SDK** and **Valid OAuth Redirect URIs**.
3. **Pass App Review (Advanced Access):**
   - Request **Advanced Access** for `whatsapp_business_management` and `whatsapp_business_messaging`.
   - Submit:
     1. A **1–3 minute screencast** showing an owner logging into `zeroleak.co.in`, clicking **Connect WhatsApp**, completing Embedded Signup, and sending/receiving a real WhatsApp message.
     2. **Demo test account credentials** (email + password) for the Meta reviewer.
     3. **Clear step-by-step reviewer instructions**.
4. **Go-Live Technical Switch:**
   - Set your production HTTPS webhook (`/api/webhooks/whatsapp`) + verify token and subscribe to `messages`.
   - Flip App Mode in Meta for Developers from **Development → Live**.

---

## 2. Client Onboarding Flow: How a Business Connects WhatsApp

### What the Business Owner Needs
1. A **Facebook account** (to log into Meta’s popup and select/create their Meta Business Portfolio).
2. A **phone number** (either a fresh SIM/eSIM for Classic Cloud API, or an existing **WhatsApp Business App** number for Coexistence).
3. A **debit/credit card** (international/online transactions enabled) to link in Meta Billing *if* they send paid outbound templates outside the 24-hour window.

### 2–3 Minute Client Flow (No Developer Portal Needed)
1. Owner logs into **ZeroLeak → Business Setup → Connect Apps** and clicks **"Connect WhatsApp"**.
2. **Meta’s Embedded Signup v4 popup** opens directly inside ZeroLeak.
3. Inside the popup, the owner:
   - Logs into Facebook and selects/creates their **Meta Business Portfolio**.
   - Chooses **Connect existing WhatsApp Business App** (QR scan) *or* **Add a new number** (Display Name + SMS/call OTP).
   - Clicks **Finish**.
4. **ZeroLeak’s backend automatically:**
   - Exchanges the returned `code` for an access token and stores `waba_id`, `phone_number_id`, and the encrypted token on the tenant record.
   - Subscribes ZeroLeak’s webhook to their WABA and registers the phone number.
5. **Live immediately:** Inbound customer messages are answered in 3–4 seconds.

### Initial Messaging Limits for Newly Onboarded Clients
- Even without doing Meta Business Verification themselves, newly onboarded businesses get:
  - **Unlimited free replies** to customers who message them first (within the 24-hour service window).
  - **250 business-initiated template messages per 24 hours** (scales automatically to 1K → 10K → 100K as they maintain a clean quality rating).

---

## 3. Personal Number vs. Dedicated Business Number (and Coexistence)

> **Hard Meta Rule:** A normal personal **WhatsApp Messenger** number *cannot* be connected directly while staying on the personal app. Meta only supports **Classic Cloud API** (number not on any mobile WhatsApp app) or **Coexistence** (requires the free **WhatsApp Business App**).

### Option 1: Dedicated Business SIM / eSIM (Strongly Recommended)
- **Cost & setup:** ₹150–₹200 prepaid SIM or eSIM on a dual-SIM phone (10 minutes).
- **Why it’s best:**
  - Zero risk of the AI replying to family, friends, or personal groups.
  - Works immediately with zero waiting period.
  - Their **personal WhatsApp** stays 100% private and becomes the destination for ZeroLeak’s **Instant Escalation Alerts** and **9:00 PM Daily Digest**.

### Option 2: Keep Their Existing Number (WhatsApp Business App → Coexistence)
If all their clients already know their number and they refuse to change it:
1. **Migrate to WhatsApp Business App (free, ~2 mins):** Install the official **WhatsApp Business** app (green **B** icon) on the same phone and log in—all existing chats, contacts, and media transfer automatically.
2. **Eligibility wait:** Meta typically requires ~7 days of active usage on the WhatsApp Business App before Coexistence QR linking is enabled.
3. **Connect via QR Scan:** Inside ZeroLeak’s Embedded Signup popup, choose **Connect existing WhatsApp Business App** and scan the QR code. Both ZeroLeak AI and their phone app now work on the same number.

### Day-1 Bridge (While They Decide or Wait)
Owners don’t have to wait for WhatsApp approval to start getting bookings. They can immediately share:
- Their **ZeroLeak Web Link** (`zeroleak.co.in/b/<slug>`) in their WhatsApp status/bio, Instagram bio, and Google Maps listing.
- Their **Counter QR Standee** (`zeroleak.co.in/q/<slug>`) at reception for walk-in bookings and live queue tokens.

### 3-Layer Zero-Hassle Personal Contact Protection (For Coexistence Numbers)
Instead of forcing owners to manually type 100 family numbers into a blocklist, protect them with 3 automatic layers:
1. **Layer 1 — Agent 1 `personal_chat` Silent-Drop (~₹0.004/msg):**  
   Agent 1 (`gemini-3.5-flash-lite`) detects non-business personal chats (*"Khana khaya?"*, *"Call me"*, casual forwards) and silently drops them—no reply, no escalation, no chaser. Auto-mute after 2 repeat personal chats from the same number. (Zero-cost Python pre-filter drops stickers, reactions, and captionless media before calling Gemini.)
2. **Layer 2 — `smb_message_echoes` Auto-Pause (₹0):**  
   In Coexistence, when the owner texts someone from their phone’s WhatsApp Business app, Meta sends an `smb_message_echoes` webhook. ZeroLeak automatically pauses AI for that contact.
3. **Layer 3 — 1-Tap `ignored_contacts` Mute Table (₹0):**  
   Checked at the very top of the webhook before any DB logging or LLM call. Owners can tap **"Mark as Personal (Mute AI)"** once inside the Dashboard Inbox thread.

---

## 4. Handling Customer Privacy Objections

### The Honest Truth First
With **WhatsApp Coexistence**, Meta’s webhook sends all incoming messages on that number to your server. Always lead with transparency:
- **Best path for 100% privacy:** Use a dedicated ₹150 business SIM/eSIM so ZeroLeak *never* receives personal or family messages.

### 4 Technical Guarantees for Coexistence Users
1. **Zero Storage for Personal Contacts:** Messages from `ignored_contacts`, `smb_message_echoes`-paused contacts, or `personal_chat` classifications are dropped immediately—never saved to `messages`, never logged, and never sent to Gemini (for ignored/paused contacts).
2. **Zero AI Training (Paid API Tier):** On the paid Google Gemini / OpenAI API tiers, prompts and customer chats are **not** used to train foundation models.
3. **Strict Tenant Isolation & Encryption:** HTTPS in transit, encrypted OAuth/Meta tokens at rest, and mandatory `tenant_id` filtering on every SQL query.
4. **1-Click Disconnect & Data Deletion:** Owners can revoke ZeroLeak’s access anytime in Meta Business Settings and request full deletion under India’s DPDP Act via `/data-deletion`.

### Ready-to-Use Sales Call Script
> *“We never want to see your personal chats—that’s why we recommend a ₹150 business SIM/eSIM so your personal WhatsApp stays 100% separate. If you still prefer using your current number, any contact you mark as Personal (or message directly from your phone) is dropped immediately without saving or sending to AI, and our paid AI tier never trains on your data.”*

---

## 5. Email & Phone OTP Verification Plan

- **Email OTP (Fastest — < 1 hour setup):**  
  Use **Resend** (already configured in `backend/app/core/config.py`) or **AWS SES** (~$0.10 / 1,000 emails). Configure **SPF, DKIM, and DMARC** DNS records on `zeroleak.co.in` so OTPs land in Inbox, not Spam.
- **Phone OTP:**
  - **Best post-Meta option:** **WhatsApp Authentication Templates** (~₹0.11–₹0.14/OTP in India, **no TRAI DLT registration required**).
  - **SMS option (pre-Meta or fallback):** **MSG91** (~₹0.15–₹0.25/SMS) or **Twilio Verify** (global). In India, SMS requires **TRAI DLT registration** (Entity ID + Header + OTP Template approval, takes ~3–7 days).
- **Backend & Anti-Abuse Guardrails:**
  - `otp_challenges` table storing **HMAC-SHA256 hashed** 6-digit codes (`secrets.randbelow`), 5–10 min expiry.
  - **60-second resend cooldown**, **max 5 OTPs/hour** per destination & IP, **5-attempt brute-force lock**, and **Cloudflare Turnstile** on the frontend Send OTP button to stop SMS pumping.

---

## 6. Complete Unit Economics: What ZeroLeak Bears vs. What the Client Pays

### A. What the Client Pays Directly to Meta (Not Your Cost)
Because you are a **Direct Tech Provider**, the client links their own card in Meta Business Manager and pays Meta directly:

| Meta Message Category (India) | Client's Cost | ZeroLeak Use Case |
| :--- | :--- | :--- |
| **Customer-initiated replies (within 24h)** | **₹0 (Unlimited Free)** | Price/FAQ answers, slot proposals, booking confirmations, **and 2-hour follow-up** |
| **Utility Templates (outside 24h)** | **~₹0.11 – ₹0.13 / msg** | Appointment reminders, 9:00 PM Daily Digest, owner escalation ping |
| **Authentication Templates** | **~₹0.11 – ₹0.14 / msg** | WhatsApp OTP verification |
| **Marketing Templates (outside 24h)** | **~₹0.78 – ₹0.88 / msg** | 24h / 72h re-engagement nudges (if classified Marketing by Meta) |

- **Typical clinic/salon Meta bill:** **~₹50 – ₹300/month** (80–90% of replies happen inside the free 24-hour window).

---

### B. What ZeroLeak Bears Per Business Per Month

#### 1. Per-Reply AI Pipeline Cost Assumptions
Every uncached inbound customer message runs:
- **Agent 1 (Router)** — `gemini-3.5-flash-lite` / `gpt-5-nano`
- **Agent 2 (RAG) or Agent 3 (Booking)** — `gemini-3.8-flash` / `gpt-5-mini` + embedding lookup
- **Agent 5 (Critic Referee)** — `gemini-3.5-flash-lite` / `gpt-5-nano`
- **Semantic Cache (`semantic_cache_enabled = True`, threshold `0.90`):** Serves ~25–35% of repeat FAQ/rate-card queries at near-zero LLM cost.
- **Blended cost per AI reply:** **~₹0.05 – ₹0.09** (with cache) | **~₹0.10 – ₹0.12** (uncached worst-case). *(Using conservative **₹0.08/reply** typical and **₹0.11/reply** worst-case below.)*

#### 2. Per-Plan Margin Breakdown (India — INR / Razorpay)

| Metric | Starter (`₹2,499/mo`) | Growth (`₹4,999/mo`) | Business (`₹9,999/mo`) |
| :--- | :---: | :---: | :---: |
| **Monthly Reply Cap** | 5,000 replies | 12,000 replies | 30,000 replies |
| **Razorpay Fee (~2.36% incl. GST)** | ₹59 | ₹118 | ₹236 |
| **Shared Infra Allocation** *(Neon DB + API + Web + Email)* | ₹80 | ₹100 | ₹140 |
| **Typical Usage (40% of cap)** | 2,000 replies | 4,800 replies | 12,000 replies |
| **Typical AI Cost (@ ₹0.08/reply)** | **₹160** | **₹384** | **₹960** |
| **Typical Net Profit / Business** | **₹2,200 (88.0%)** | **₹4,397 (88.0%)** | **₹8,663 (86.6%)** |
| **Worst-Case 100% Cap AI Cost (@ ₹0.11/reply)** | ₹550 | ₹1,320 | ₹3,300 |
| **Worst-Case Net Profit / Business** | **₹1,810 (72.4%)** | **₹3,461 (69.2%)** | **₹6,323 (63.2%)** |

#### 3. Global Plans (USD / Dodo Payments MoR)
- **Plans:** Starter `$49` · Growth `$99` · Business `$199` · Add-on `$5 / 1,000 replies` (India add-on: `₹299 / 1,000 replies`).
- **Dodo Payments MoR fee:** ~4–5% + international tax handling (higher fee than Razorpay, but **~2x higher ARPU** keeps gross margins at **88–92%**).

#### 4. Fixed Monthly Platform Overhead (Before Scaling)
- **Neon PostgreSQL (Launch/Scale):** ~₹1,600 – ₹3,500/mo
- **Backend + Frontend Hosting (Render/Railway/Vercel/Fly):** ~₹1,500 – ₹3,500/mo
- **Resend Email + Domain:** ₹0 (free tier up to 3,000 emails/mo) – ₹1,600/mo
- **Total Fixed Overhead:** **~₹3,500 – ₹7,000/month** → **2 to 3 paying Starter/Growth businesses cover 100% of your fixed infrastructure.**

---

## 7. Pre-Sales & Demo Checklist (Before Selling to Your First Client)

### Ideal Customer Profile (ICP)
- **Best fit:** Dental/skin/physio clinics, hair/beauty salons, spas, diagnostic centers, and consultants getting **15–100+ WhatsApp/call inquiries daily** with a fixed service/price list.
- **Avoid in v1:** Businesses with zero fixed pricing ("depends on everything"), restaurants needing complex multi-item cart/delivery logistics, or clients demanding bulk spam broadcasts.

### 5-Minute Live Demo Script
1. Open their custom demo link (`/b/<demo-slug>`) on your phone.
2. Ask a price question in **Hinglish or Marathi** → show the **3-second grounded reply** + `Verified from Rate Card` badge.
3. Ask to **book a slot** → show real-time **Google Calendar** slot confirmation (or **OPD Queue Token**).
4. Ask for a **20% discount** → show the AI **immediately pausing** and pinging the owner's WhatsApp with a 1-tap `wa.me` link.

### Top 7 Owner Objections & Crisp Answers
1. **“₹2,499–₹4,999 is expensive.”** → *“One missed root canal, facial package, or consultation pays for the entire month. ZeroLeak recovers 30–50% of after-hours inquiries.”*
2. **“What if the AI quotes a wrong price or promises a discount?”** → *“Our Critic agent checks every number against your rate card before sending. Any unlisted price or discount request pauses the AI and pings you.”*
3. **“What if I want to reply myself?”** → *“You can jump in anytime from your Dashboard or phone—ZeroLeak pauses automatically so it never talks over you.”*
4. **“Will I lose my existing WhatsApp chats?”** → *“No. Either use a ₹150 business SIM (keeping your personal WhatsApp untouched) or switch to the official WhatsApp Business App which preserves 100% of your chats.”*
5. **“Are there extra Meta charges?”** → *“Replying to customers who message you is ₹0 on Meta. You only pay Meta ~₹0.11–₹0.80 if you send automated reminders/nudges outside 24 hours—typically ₹50–₹300/month total.”*
6. **“What about my privacy?”** → *“Use a ₹150 business SIM for 100% separation, or use our 1-tap Personal mute + zero-storage drop on Coexistence. Our paid AI tier never trains on your chats.”*
7. **“How long does setup take?”** → *“10 minutes. Upload your rate card PDF or website link, connect Google Calendar, and your booking link + QR standee are live the same day.”*

### Final Launch Readiness Checklist
- [ ] **Meta Business Verification & Tech Provider App Review** approved and App Mode flipped to **Live**.
- [ ] **Razorpay Live KYC** approved + `BILLING_LIVE=true` tested with a real ₹1 UPI AutoPay mandate.
- [ ] **Paid Gemini / OpenAI API key** active with billing alerts set (never ship on free-tier rate limits).
- [ ] **Email OTP (Resend + SPF/DKIM/DMARC)** active for signup verification.
- [ ] **Legal & Trust Pages** (`/privacy`, `/terms`, `/data-deletion`, `/pricing`) verified with `ZEROLEAK`, UDYAM `UDYAM-MH-33-0866139`, address, and `support@zeroleak.co.in`.
