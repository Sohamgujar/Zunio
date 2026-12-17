"""Seed a LOCAL database with demo businesses, chats, costs and audit entries for the admin console.

Refuses to run against anything but a local Postgres, so it can never touch Neon/production.
Safe to re-run: it deletes and recreates only rows whose owner_email ends in @demo.zeroleak.test.

Usage:
    python backend/scripts/seed_admin_demo.py
"""

from __future__ import annotations

import json
import random
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path
from urllib.parse import urlparse

import psycopg

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "backend"))

from scripts.migrate import DEFAULT_ENV_PATH, resolve_database_url  # noqa: E402

DEMO_DOMAIN = "@demo.zeroleak.test"

BUSINESSES = [
    # name, category, type, plan_tier, plan_status, owner, suspended
    ("SmileCraft Dental", "clinic", "services", "growth", "active", "Dr. Anika Rao", False),
    ("Glow Skin Studio", "salon", "services", "starter", "trial", "Meera Shah", False),
    ("FitZone Gym", "fitness", "services", "pro", "active", "Rohan Kulkarni", False),
    ("Chai & Crumbs Cafe", "restaurant", "restaurant", "starter", "past_due", "Imran Sheikh", False),
    ("PetCare Vets", "clinic", "services", "growth", "active", "Dr. Kavya Iyer", False),
    ("UrbanThreads", "retail", "ecommerce", "starter", "cancelled", "Neha Joshi", False),
    ("Sunrise Physio", "clinic", "services", "starter", "trial", "Aditya Menon", True),
    ("BrightMinds Tutors", "education", "other", "growth", "expired", "Pooja Nair", False),
]
NAMES = ["Rahul", "Priya", "Amit", "Sneha", "Vikram", "Anjali", "Karan", "Divya", "Arjun", "Isha"]
STATES = ["NEW", "QUALIFYING", "SLOT_PROPOSED", "BOOKED", "BOOKED", "COLD", "ESCALATED"]
MODELS = [
    ("gemini", "gemini-3.5-flash-lite", 0.00000010),
    ("gemini", "gemini-3.8-flash", 0.00000030),
    ("groq", "openai/gpt-oss-20b", 0.00000010),
    ("openrouter", "openrouter/free", 0.0),
]


def _require_local(url: str) -> None:
    host = (urlparse(url).hostname or "").lower()
    if host not in ("localhost", "127.0.0.1", "::1"):
        raise SystemExit(f"Refusing to seed demo data into non-local database host {host!r}.")


def main() -> int:
    db_url = resolve_database_url(DEFAULT_ENV_PATH)
    _require_local(db_url)
    rng = random.Random(42)
    now = datetime.now(UTC)

    with psycopg.connect(db_url) as conn, conn.cursor() as cur:
        cur.execute(
            "DELETE FROM billing_events WHERE tenant_id IN"
            " (SELECT id FROM tenants WHERE owner_email LIKE %s)",
            (f"%{DEMO_DOMAIN}",),
        )
        cur.execute("DELETE FROM tenants WHERE owner_email LIKE %s", (f"%{DEMO_DOMAIN}",))
        cur.execute("DELETE FROM usage_events WHERE tenant_id IS NULL")
        cur.execute("DELETE FROM admin_audit_log WHERE admin_email LIKE '%zeroleak.test'")

        for i, (name, cat, btype, tier, status, owner, suspended) in enumerate(BUSINESSES):
            slug = name.lower().replace(" & ", "-").replace(" ", "-")
            created = now - timedelta(days=rng.randint(5, 120))
            cur.execute(
                """
                INSERT INTO tenants (business_name, business_category, business_type, owner_name,
                    owner_email, owner_whatsapp_phone, public_slug, plan_tier, plan_status,
                    trial_ends_at, is_suspended, suspended_reason, suspended_at,
                    whatsapp_display_phone, automation_mode, created_at, working_hours)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                RETURNING id
                """,
                (
                    name, cat, btype, owner, f"{slug}{DEMO_DOMAIN}", f"+9198{70000000 + i:08d}",
                    slug, tier, status,
                    now + timedelta(days=7) if status == "trial" else None,
                    suspended, "Demo: spam reports" if suspended else None,
                    now - timedelta(days=2) if suspended else None,
                    f"+91 98{i}00 1234{i}" if i % 3 else None,
                    "autopilot" if i % 2 else "draft", created, json.dumps({}),
                ),
            )
            tenant_id = cur.fetchone()[0]

            if status in ("active", "past_due"):
                # A billing cycle and payment history, as Razorpay webhooks would record them.
                cycle_start = now - timedelta(days=rng.randint(3, 25))
                cycle_end = cycle_start + timedelta(days=30)
                cur.execute(
                    "UPDATE tenants SET subscription_started_at = %s, current_period_start = %s,"
                    " current_period_end = %s, billing_provider = 'razorpay' WHERE id = %s",
                    (cycle_start - timedelta(days=60), cycle_start, cycle_end, tenant_id),
                )
                price_paise = {"starter": 249900, "growth": 499900, "pro": 499900}[tier]
                for k in range(3):
                    start_k = cycle_start - timedelta(days=30 * k)
                    failed = status == "past_due" and k == 0
                    cur.execute(
                        "INSERT INTO billing_events (tenant_id, provider, event_type, plan_tier,"
                        " amount_minor, currency, period_start, period_end, is_payment, created_at)"
                        " VALUES (%s,'razorpay',%s,%s,%s,'INR',%s,%s,%s,%s)",
                        (
                            tenant_id,
                            "subscription.pending" if failed else "subscription.charged",
                            tier, None if failed else price_paise, start_k,
                            start_k + timedelta(days=30), not failed, start_k,
                        ),
                    )

            for _ in range(rng.randint(4, 14)):
                state = rng.choice(STATES)
                cname = rng.choice(NAMES)
                lead_at = now - timedelta(days=rng.randint(0, 29), hours=rng.randint(0, 23))
                cur.execute(
                    """
                    INSERT INTO leads (tenant_id, customer_phone, customer_name, state,
                        interested_service, last_customer_msg_at, created_at, escalation_reason)
                    VALUES (%s,%s,%s,%s,%s,%s,%s,%s) RETURNING id
                    """,
                    (
                        tenant_id, f"+9190{rng.randint(10000000, 99999999)}", cname, state,
                        "Consultation", lead_at, lead_at,
                        "Asked for a human" if state == "ESCALATED" else None,
                    ),
                )
                lead_id = cur.fetchone()[0]
                for j in range(rng.randint(2, 6)):
                    cur.execute(
                        "INSERT INTO messages (tenant_id, lead_id, direction, content, agent_name,"
                        " created_at) VALUES (%s,%s,%s,%s,%s,%s)",
                        (
                            tenant_id, lead_id, "inbound" if j % 2 == 0 else "outbound",
                            "Hi, is there a slot tomorrow?" if j % 2 == 0 else "Yes! 11am or 4pm?",
                            None if j % 2 == 0 else "receptionist",
                            lead_at + timedelta(minutes=j),
                        ),
                    )
                if state == "BOOKED":
                    start = lead_at + timedelta(days=1)
                    cur.execute(
                        "INSERT INTO appointments (tenant_id, lead_id, service_name, quoted_price,"
                        " start_time, end_time, customer_name) VALUES (%s,%s,%s,%s,%s,%s,%s)",
                        (tenant_id, lead_id, "Consultation", 800, start,
                         start + timedelta(minutes=30), cname),
                    )
                for _ in range(rng.randint(3, 10)):
                    provider, model, per_tok = rng.choice(MODELS)
                    pt, ct = rng.randint(400, 3000), rng.randint(50, 600)
                    ok = rng.random() > 0.06
                    cur.execute(
                        """
                        INSERT INTO usage_events (tenant_id, lead_id, agent_name, kind, provider,
                            model, prompt_tokens, completion_tokens, cost_usd, success, error,
                            latency_ms, created_at)
                        VALUES (%s,%s,%s,'llm',%s,%s,%s,%s,%s,%s,%s,%s,%s)
                        """,
                        (
                            tenant_id, lead_id, rng.choice(["receptionist", "critic", "router"]),
                            provider, model, pt, ct, round((pt + ct) * per_tok, 6), ok,
                            None if ok else "HTTP 429 quota exceeded",
                            rng.randint(300, 4000),
                            lead_at + timedelta(minutes=rng.randint(0, 60)),
                        ),
                    )
                cur.execute(
                    "INSERT INTO usage_events (tenant_id, lead_id, kind, provider, units,"
                    " cost_usd, created_at) VALUES (%s,%s,'whatsapp_send','meta',%s,%s,%s)",
                    (tenant_id, lead_id, 3, 0.0042, lead_at),
                )

            if suspended:
                cur.execute(
                    "INSERT INTO admin_audit_log (admin_email, action, tenant_id, details,"
                    " created_at) VALUES (%s,'suspend_tenant',%s,%s,%s)",
                    ("demo-admin@zeroleak.test", tenant_id,
                     json.dumps({"reason": "Demo: spam reports"}), now - timedelta(days=2)),
                )
            if tier == "pro":
                cur.execute(
                    "INSERT INTO admin_audit_log (admin_email, action, tenant_id, details,"
                    " created_at) VALUES (%s,'change_plan',%s,%s,%s)",
                    ("demo-admin@zeroleak.test", tenant_id,
                     json.dumps({"from": "growth", "to": "pro"}), now - timedelta(days=9)),
                )
        conn.commit()

    print(f"Seeded {len(BUSINESSES)} demo businesses into the local database.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
