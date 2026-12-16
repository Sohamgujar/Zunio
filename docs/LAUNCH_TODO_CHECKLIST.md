# ZeroLeak — Pre-Launch Action Checklist

> **Purpose:** Step-by-step todo list for everything needed before launching & selling (Meta Tech Provider, Razorpay, Email OTP, Mobile OTP, Personal Number Privacy, and UI Redesign).  
> For full sales scripts, client onboarding steps, and unit economics, see [FOUNDER_SALES_AND_OPS_PLAYBOOK.md](./FOUNDER_SALES_AND_OPS_PLAYBOOK.md).

---

## 1. Meta Verification & WhatsApp Tech Provider Setup
- [ ] **Track Business Verification:** Check `https://business.facebook.com/settings/security` (and `https://business.facebook.com/business-support-home/` for any document requests).
- [ ] **Complete Tech Provider Onboarding & Access Verification:** In Meta for Developers → WhatsApp → Quickstart / Tech Provider Onboarding, accept terms and submit your SaaS use case.
- [ ] **Create Embedded Signup v4 Configuration:** In **Facebook Login for Business → Configurations**, enable `whatsapp_business_management` and `whatsapp_business_messaging`, copy the Configuration ID to `NEXT_PUBLIC_WHATSAPP_CONFIG_ID`, and add `https://zeroleak.co.in` to Allowed Domains & Redirect URIs.
- [ ] **Submit App Review (Advanced Access):** Request `whatsapp_business_management` + `whatsapp_business_messaging` with:
  - 1–3 min screencast showing login → Connect WhatsApp → Embedded Signup → live message.
  - Demo test account credentials + clear reviewer instructions.
- [ ] **Go Live:** Configure production webhook (`/api/webhooks/whatsapp` + verify token, subscribe to `messages`) and flip App Mode from **Development → Live**.

---

## 2. Razorpay Subscriptions & Billing Setup
- **Pricing & Fees:** **₹0 setup fee**, **₹0 AMC**. Domestic payments (UPI AutoPay, cards, netbanking): **~2.36% effective** (2% + 18% GST on fee). International cards: **~3.54%**. Settlement: **T+2 working days**.
- [ ] **Complete Razorpay KYC (Free):** Submit PAN, bank account, and UDYAM (`UDYAM-MH-33-0866139`). Ensure live `/pricing`, `/privacy`, `/terms`, `/data-deletion`, and contact info are visible on `zeroleak.co.in`.
- [ ] **Enable Subscriptions + UPI AutoPay:** Request activation from Razorpay Dashboard after basic KYC approval (~2–5 business days, ₹0 extra setup fee).
- [ ] **Configure Live Keys & Test Mandate:** Set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, and `BILLING_LIVE=true`, then test a real **₹1 UPI AutoPay** 7-day trial mandate.
- [ ] *(Optional Global)* Configure **Dodo Payments (MoR)** for USD plans (`$49 / $99 / $199`).

---

## 3. Email OTP Verification (Resend)
- **Cost:** **₹0** on Resend Free tier (up to 3,000 emails/mo, 100/day). Resend Pro is $20/mo (50k emails); AWS SES fallback is ~$0.10 / 1,000 emails (~₹0.0085/email).
- [ ] **Verify Domain DNS:** Add **SPF, DKIM, and DMARC** records for `zeroleak.co.in` in Resend so OTPs land in Inbox, not Spam.
- [ ] **Build `otp_challenges` Table & Endpoints:**
  - Store **HMAC-SHA256 hashed** 6-digit OTPs (`secrets.randbelow`), 5–10 min expiry, `email_verified_at` on tenant/user.
  - `POST /api/auth/otp/send` and `POST /api/auth/otp/verify`.
- [ ] **Add Anti-Abuse Guardrails:** 60-second resend cooldown, max 5 OTPs/hour per destination & IP, 5-attempt brute-force lock, and **Cloudflare Turnstile** on the Send OTP button.

---

## 4. Mobile Number Verification (WhatsApp Auth OTP)
- **Cost:** **~₹0.11 – ₹0.14 per OTP** in India via Meta WhatsApp Authentication Template (**no TRAI DLT required**). Combined with Resend Free Email OTP, total verification cost per new India business signup is **~₹0.12**.
- [ ] **Create Meta Authentication Template:** In WhatsApp Manager, create an OTP Authentication template with the 1-tap **Copy Code** button (once Meta is live).
- [ ] **Wire Phone OTP into Signup/Onboarding:** Require Phone OTP on the **Owner Personal WhatsApp** field (where escalations and 9 PM digests go) and save `phone_verified_at`.
- [ ] *(Optional SMS Fallback)* If SMS OTP is ever needed before/alongside WhatsApp, register on **TRAI DLT** (Entity ID + Header + OTP Template, 3–7 days) and connect **MSG91** (~₹0.15–₹0.25/SMS).

---

## 5. WhatsApp Coexistence & Personal Number Privacy (If Supporting Mixed Numbers)
- [ ] **Default Onboarding Recommendation:** Recommend a dedicated ₹150–₹200 business SIM/eSIM first for 100% personal/business separation.
- [ ] **3-Layer Protection for Coexistence Users:**
  1. `ignored_contacts` table checked at the top of the WhatsApp webhook before saving or calling AI (**₹0**, 1-tap **"Mark as Personal"** button in Dashboard).
  2. `smb_message_echoes` webhook auto-pause when the owner replies manually from their phone (**₹0**).
  3. Agent 1 `personal_chat` silent-drop + zero-storage discard (auto-mute after 2 repeat personal chats; **~₹0.004/msg**).

---

## 6. Website UI Redesign
- [ ] **Review Mockup Studio:** Open `zeroleak-mockups.html` in your browser and decide which page layouts/changes to keep or tweak across all 8 pages (`/`, `/pricing`, `/login`, `/onboarding`, `/dashboard`, `/desk`, `/b/[slug]`, `/admin`).
- [ ] **Implement Approved Changes in `web/`:** Build page-by-page and verify with `npm run typecheck` and Playwright.

---

## 7. Final Go-Live Checks
- [ ] **Paid AI API Keys:** Ensure paid Gemini / OpenAI keys are active with monthly spend alerts configured.
- [ ] **Database & Env Check:** Confirm Neon PostgreSQL `docs/SCHEMA.sql` is applied, `AUTH_REQUIRED=true`, and `TOKEN_ENCRYPTION_KEY` / `SECRET_KEY` are strong production values.
- [ ] **Trust Pages Check:** Verify `/privacy`, `/terms`, `/data-deletion`, and `/pricing` show `ZEROLEAK`, `UDYAM-MH-33-0866139`, address, and `support@zeroleak.co.in`.
