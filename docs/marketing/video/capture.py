"""Capture real ZeroLeak screens with fully mocked APIs (no database access from the browser).

Run with the web app on localhost:3000:  python docs/marketing/video/capture.py
"""

from __future__ import annotations

import json
from pathlib import Path

from playwright.sync_api import sync_playwright

WEB = "http://localhost:3000"
OUT = Path(__file__).parent / "shots"
TID = "11111111-1111-1111-1111-111111111111"
LID = "22222222-2222-2222-2222-222222222222"
SLUG = "smilecare-dental"
HOURS = {d: ["10:00", "19:00"] for d in ("mon", "tue", "wed", "thu", "fri", "sat")}

CITE = {
    "chunk_id": "c1",
    "source_label": "Dental Rate Card 2026.pdf",
    "source_type": "pdf",
    "excerpt": "Teeth Scaling & Polishing: Rs. 1,500 (30 mins). Root Canal: Rs. 4,500.",
}
TENANT = {
    "id": TID, "business_name": "SmileCare Dental", "business_category": "clinic",
    "timezone": "Asia/Kolkata", "owner_name": "Dr. Ananya", "owner_email": "ananya@example.com",
    "owner_whatsapp_phone": "+910000000000", "public_slug": SLUG, "role": "vendor",
    "monthly_token_cap": 500000, "waba_id": None, "whatsapp_phone_id": None,
    "whatsapp_display_phone": None, "whatsapp_connected": False, "gcal_calendar_id": None,
    "gcal_connected": False, "working_hours": HOURS, "automation_mode": "autopilot",
    "billing_provider": "razorpay", "plan_tier": "growth", "plan_status": "active",
    "trial_ends_at": None, "created_at": "2026-11-20T10:00:00Z",
}
STATS = {
    "total_leads": 48, "booked_leads": 31, "escalated_leads": 3, "qualifying_leads": 11,
    "cold_leads": 3, "total_messages": 412, "knowledge_chunks_count": 24,
    "confirmed_appointments": 31, "confirmed_bookings_value": 68500.0,
    "after_hours_bookings_count": 12, "after_hours_bookings_value": 27000.0,
    "bookings_currency": "INR", "price_guardrails_triggered": 7, "verified_replies_count": 164,
    "reminders_sent": 54,
}


def msg(i, direction, content, cites=False, verdict=None):
    return {
        "id": f"m{i}", "direction": direction, "content": content,
        "agent_name": "2_rag" if direction != "inbound" else None, "critic_verdict": verdict,
        "cited_sources": [CITE] if cites else [], "created_at": f"2026-12-07T16:{10 + i}:00Z",
    }


Q = msg(1, "inbound", "Hi, how much is teeth scaling?")
A = msg(2, "outbound", "Teeth Scaling & Polishing is Rs. 1,500 and takes about 30 minutes. Would you like to book a visit?", True, "approved")
Q2 = msg(3, "inbound", "हाँ, कल सुबह का समय मिलेगा?")
A2 = msg(4, "outbound", "ज़रूर! कल सुबह ये समय खाली हैं। आपको कौन सा ठीक रहेगा?", False, "approved")
Q3 = msg(5, "inbound", "10:00 AM please")
A3 = msg(6, "outbound", "You're booked for Teeth Scaling on 9 Dec at 10:00 AM. See you!", False, "approved")
SLOTS = [
    {"start_iso": f"2026-12-09T{h}:00+05:30", "end_iso": f"2026-12-09T{e}:00+05:30"}
    for h, e in (("10:00", "10:30"), ("11:00", "11:30"), ("12:30", "13:00"))
]
APPT = {
    "id": "a1", "service_name": "Teeth Scaling", "start_time": SLOTS[0]["start_iso"],
    "end_time": SLOTS[0]["end_iso"], "status": "confirmed", "quoted_price": 1500, "currency": "INR",
}
CHAT = {
    "chat0": ([], "NEW", [], None),
    "chat1": ([Q], "QUALIFYING", [], None),
    "chat2": ([Q, A], "QUALIFYING", [], None),
    "chat3": ([Q, A, Q2, A2], "SLOT_PROPOSED", SLOTS, None),
    "chat4": ([Q, A, Q2, A2, Q3, A3], "BOOKED", [], APPT),
}

LEADS = [
    {
        "id": LID if i == 0 else f"lead-{i}", "customer_phone": f"+91 90000 0000{i}",
        "customer_name": name, "preferred_language": lang, "state": state,
        "interested_service": service, "chaser_step": 0, "escalation_reason": reason,
        "message_count": count, "last_customer_msg_at": f"2026-12-07T1{7 - i}:05:00Z",
        "last_outbound_msg_at": f"2026-12-07T1{7 - i}:05:04Z", "created_at": "2026-12-07T09:00:00Z",
    }
    for i, (name, lang, state, service, reason, count) in enumerate([
        ("Priya Sharma", "en", "ESCALATED", "Root Canal", "Discount request", 3),
        ("Rahul Patil", "mr", "BOOKED", "Teeth Scaling", None, 6),
        ("Sneha Iyer", "en", "BOOKED", "Whitening", None, 8),
        ("Amit Verma", "hi", "SLOT_PROPOSED", "Consultation", None, 4),
        ("Neha Joshi", "en", "QUALIFYING", "Braces", None, 2),
    ])
]
DRAFT_THREAD = [
    msg(1, "inbound", "How much is a root canal? Any discount?"),
    msg(2, "outbound", "A Root Canal is Rs. 4,500 as per our current rate card.", True, "approved"),
    msg(3, "inbound", "Can you do it for 3,500?"),
    msg(4, "draft", "I understand! I can't change prices myself, but I've asked Dr. Ananya to check and get back to you shortly.", False, "escalate"),
]

unknown: set[str] = set()


def install(page, chat="chat0", logged_in=True):
    def handler(route):
        path = route.request.url.split("?")[0].split("/api/", 1)[1]
        status, data = 200, None
        messages, state, slots, appt = CHAT[chat]
        if path == "auth/me":
            status, data = (200, TENANT) if logged_in else (401, {"detail": "Not signed in"})
        elif path == "onboarding/tenants":
            data = [TENANT]
        elif path == f"dashboard/{TID}/overview":
            data = {"tenant": TENANT, "stats": STATS}
        elif path == f"dashboard/{TID}/leads":
            data = LEADS
        elif path.startswith(f"dashboard/{TID}/leads/"):
            data = DRAFT_THREAD
        elif path == f"public/{SLUG}":
            data = {
                "slug": SLUG, "business_name": "SmileCare Dental", "business_category": "clinic",
                "timezone": "Asia/Kolkata", "working_hours": HOURS,
                "welcome_message": "Hi! Ask me about prices or book a visit.",
            }
        elif path == f"public/{SLUG}/session":
            data = {"visitor_token": "demo", "token_type": "bearer", "visitor_id": "web_demo",
                    "slug": SLUG, "tenant_id": TID, "expires_in": 86400}
        elif path == f"public/{SLUG}/history":
            data = {"slug": SLUG, "visitor_id": "web_demo", "customer_name": "Priya",
                    "contact_phone": None, "owner_notified": False, "preferred_language": "en",
                    "lead_state": state, "interested_service": "Teeth Scaling" if messages else None,
                    "proposed_slots": slots, "appointment": appt, "messages": messages}
        else:
            unknown.add(path)
            status, data = 404, {"detail": "not mocked"}
        route.fulfill(status=status, content_type="application/json", body=json.dumps(data))

    page.route("**/api/**", handler)


def shoot(browser, name, url, size, scale, *, chat="chat0", logged_in=True, act=None, full=False):
    ctx = browser.new_context(viewport={"width": size[0], "height": size[1]},
                              device_scale_factor=scale)
    page = ctx.new_page()
    errors: list[str] = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    install(page, chat, logged_in)
    page.goto(WEB + url, wait_until="networkidle", timeout=90000)
    page.add_style_tag(content="nextjs-portal{display:none!important}")
    page.wait_for_timeout(1500)
    if url.startswith("/b/"):
        btn = page.get_by_role("button", name="Continue in Browser")
        if name != "chat0" and btn.count():
            btn.first.click()
    else:
        # trigger scroll-reveal animations, then return to the top
        for y in range(0, 3600, 300):
            page.mouse.wheel(0, 300)
            page.wait_for_timeout(120)
        page.evaluate("window.scrollTo(0, 0)")
    page.wait_for_timeout(2000)
    if act:
        act(page)
        page.wait_for_timeout(800)
    page.screenshot(path=str(OUT / f"{name}.png"), full_page=full)
    print(name, "errors:" if errors else "ok", errors[:2] if errors else "")
    ctx.close()


def show_qr(page):
    page.get_by_role("button", name="Share Link & QR").click()
    page.wait_for_timeout(1200)
    # never show the local dev address in the ad
    page.evaluate("""() => document.querySelectorAll('input').forEach(i => {
        i.value = i.value.replaceAll('http://localhost:3000', 'https://…')
    })""")


def main():
    OUT.mkdir(exist_ok=True)
    desk, phone = (1440, 900), (390, 780)
    with sync_playwright() as p:
        browser = p.chromium.launch()
        shoot(browser, "landing", "/", desk, 2, logged_in=False)
        for name in CHAT:
            shoot(browser, name, f"/b/{SLUG}", phone, 3, chat=name, logged_in=False)
        shoot(browser, "dashboard", "/dashboard", desk, 2)
        shoot(browser, "dashboard_full", "/dashboard", desk, 2, full=True)
        shoot(browser, "pricing", "/pricing", desk, 2, logged_in=False)
        shoot(browser, "roi", "/dashboard", desk, 2,
              act=lambda pg: pg.get_by_text("Show AI Guardrail Details").click())
        shoot(browser, "qr", "/dashboard", desk, 2,
              act=show_qr)
        browser.close()
    print("unmocked:", sorted(unknown))


if __name__ == "__main__":
    main()
