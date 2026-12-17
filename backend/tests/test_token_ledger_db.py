"""End-to-end checks of the token ledger, admin command center and key handling.

These run against a LOCAL Postgres with docs/SCHEMA.sql applied (DATABASE_URL pointing at
localhost). They are skipped anywhere else, so they can never touch Neon/production.
AI providers are replaced by an httpx MockTransport that returns provider-style `usage`
blocks; everything after the HTTP response (quota, usage_events, endpoints) is real code.

Covers the 10 required verification scenarios plus a concurrency check.
"""

from __future__ import annotations

import asyncio
import json
import logging
import uuid
from datetime import UTC, datetime, timedelta
from urllib.parse import urlparse

import httpx
import pytest
from pydantic import BaseModel
from sqlalchemy import text

from app.core import db as core_db
from app.core.config import Settings, get_settings
from app.services import llm_client as llm_mod
from app.services import provider_keys, usage
from app.services.token_quota import (
    TokenQuotaExceededError,
    get_status,
    period_for,
    reserve,
    settle,
)
from app.services.usage import usage_context

pytestmark = [pytest.mark.ledger_db, pytest.mark.asyncio]


def _local_db() -> bool:
    url = get_settings().database_url
    return bool(url) and (urlparse(url.replace("+asyncpg", "")).hostname or "") in (
        "localhost",
        "127.0.0.1",
    )


if not _local_db():
    pytest.skip("needs a local Postgres (DATABASE_URL on localhost)", allow_module_level=True)

ENV_GROQ_KEY = "env-platform-groq-key-0000"
PROMPT_TOKENS, COMPLETION_TOKENS = 1200, 300


class _Provider:
    """Fake OpenAI-compatible provider: records each request, returns fixed usage."""

    def __init__(self) -> None:
        self.calls: list[httpx.Request] = []

    def handler(self, request: httpx.Request) -> httpx.Response:
        self.calls.append(request)
        body = {
            "choices": [{"message": {"content": json.dumps({"answer": "ok"})}}],
            "usage": {
                "prompt_tokens": PROMPT_TOKENS,
                "completion_tokens": COMPLETION_TOKENS,
                "total_tokens": PROMPT_TOKENS + COMPLETION_TOKENS,
            },
        }
        return httpx.Response(200, json=body)


class _Answer(BaseModel):
    answer: str


@pytest.fixture
async def env(monkeypatch: pytest.MonkeyPatch):
    # Fresh engine per test (asyncpg pools are bound to one event loop).
    core_db._engine = None
    core_db._session_factory = None
    provider_keys.invalidate_cache()
    fake = _Provider()
    client = httpx.AsyncClient(transport=httpx.MockTransport(fake.handler))
    monkeypatch.setattr(llm_mod, "_shared_http", lambda: client)
    settings = Settings(
        _env_file=None,
        database_url=get_settings().database_url,
        llm_fallback_order="groq",
        groq_api_key=ENV_GROQ_KEY,
        groq_fast_model="openai/gpt-oss-20b",
        secret_key=get_settings().secret_key,
        token_encryption_key=get_settings().token_encryption_key,
    )
    llm = llm_mod.MultiProviderLLMClient(settings=settings)
    created: list[uuid.UUID] = []

    async def make_tenant(name: str, cap: int, **cols) -> uuid.UUID:
        tid = uuid.uuid4()
        async with core_db.get_engine().begin() as conn:
            await conn.execute(
                text(
                    "INSERT INTO tenants (id, business_name, owner_name, owner_email, owner_whatsapp_phone,"
                    " monthly_token_cap, plan_tier, plan_status, billing_provider) VALUES"
                    " (:id, :n, 'Test Owner', :e, '+910000000000', :cap, :tier, :status, 'razorpay')"
                ),
                {
                    "id": tid,
                    "n": name,
                    "e": f"{tid}@ledger.test",
                    "cap": cap,
                    "tier": cols.get("plan_tier", "growth"),
                    "status": cols.get("plan_status", "active"),
                },
            )
        created.append(tid)
        return tid

    async def call(tenant_id: uuid.UUID | None):
        with usage_context(tenant_id=tenant_id, agent_name="ledger_test"):
            res = await llm.generate_structured(
                tier="fast",
                system_prompt="Answer briefly.",
                user_prompt="Hi",
                response_schema=_Answer,
            )
        await asyncio.gather(*list(usage._background))  # wait for usage_events writes
        return res

    yield type(
        "Env",
        (),
        {
            "fake": fake,
            "llm": llm,
            "make_tenant": make_tenant,
            "call": call,
            "started": datetime.now(UTC),
        },
    )

    async with core_db.get_engine().begin() as conn:
        await conn.execute(text("DELETE FROM usage_events WHERE agent_name = 'ledger_test'"))
        await conn.execute(
            text("DELETE FROM usage_events WHERE tenant_id = ANY(:ids)"), {"ids": created}
        )
        await conn.execute(
            text("DELETE FROM admin_audit_log WHERE tenant_id = ANY(:ids)"), {"ids": created}
        )
        await conn.execute(
            text("DELETE FROM provider_api_keys WHERE tenant_id = ANY(:ids)"), {"ids": created}
        )
        await conn.execute(
            text("DELETE FROM billing_events WHERE tenant_id = ANY(:ids)"), {"ids": created}
        )
        await conn.execute(text("DELETE FROM tenants WHERE id = ANY(:ids)"), {"ids": created})
    await client.aclose()
    await core_db.get_engine().dispose()
    core_db._engine = None
    core_db._session_factory = None


async def _session():
    return core_db.get_session_factory()()


# 1-3: allocation, recorded usage, remaining balance --------------------------------------


async def test_s1_s2_s3_usage_recorded_and_balance_decreases(env) -> None:
    tid = await env.make_tenant("Ledger Clinic A", cap=10_000)
    before = await get_status(tid)
    assert (before.allowance, before.consumed, before.remaining) == (10_000, 0, 10_000)

    res = await env.call(tid)
    assert res.token_usage["total_tokens"] == 1500

    after = await get_status(tid)
    assert after.consumed == 1500 and after.reserved == 0
    assert after.remaining == 10_000 - 1500

    async with core_db.get_engine().connect() as conn:
        row = (
            await conn.execute(
                text(
                    "SELECT prompt_tokens, completion_tokens, provider, model, success FROM usage_events"
                    " WHERE tenant_id = :t"
                ),
                {"t": tid},
            )
        ).one()
    assert tuple(row) == (1200, 300, "groq", "openai/gpt-oss-20b", True)


# 4-5: hard block at the limit; other businesses unaffected --------------------------------


async def test_s4_s5_block_at_limit_and_isolation(env) -> None:
    small = await env.make_tenant("Ledger Clinic Small", cap=3_000)
    other = await env.make_tenant("Ledger Clinic Other", cap=10_000)
    est = env.llm.max_output_tokens() + 200  # every call reserves at least this much
    assert est > 1_000

    # First call fits (3,000 allowance > estimate); afterwards 1,500 remain, below the estimate.
    await env.call(small)
    calls_before = len(env.fake.calls)
    with pytest.raises(TokenQuotaExceededError):
        await env.call(small)
    assert len(env.fake.calls) == calls_before, "blocked call must never reach the provider"

    s = await get_status(small)
    assert s.consumed == 1500 and s.reserved == 0 and s.blocked_requests == 1

    # The other business still works and is charged only for its own call.
    await env.call(other)
    o = await get_status(other)
    assert (o.consumed, o.blocked_requests) == (1500, 0)


async def test_concurrent_requests_cannot_overshoot(env) -> None:
    tid = await env.make_tenant("Ledger Concurrency", cap=10_000)
    results = await asyncio.gather(
        *(reserve(tid, 3_000) for _ in range(10)), return_exceptions=True
    )
    ok = [r for r in results if not isinstance(r, Exception)]
    blocked = [r for r in results if isinstance(r, TokenQuotaExceededError)]
    assert len(ok) == 3 and len(blocked) == 7  # 3 x 3,000 <= 10,000 < 4 x 3,000
    st = await get_status(tid)
    assert st.reserved == 9_000 and st.blocked_requests == 7
    for r in ok:
        await settle(r, 1_000)
    st = await get_status(tid)
    assert (st.reserved, st.consumed) == (0, 3_000)


async def test_manual_adjustment_unblocks_and_is_audited(env) -> None:
    from app.api.admin_center import AdjustRequest, adjust_tenant_quota

    tid = await env.make_tenant("Ledger Adjust", cap=2_000)
    with pytest.raises(TokenQuotaExceededError):
        await env.call(tid)
    async with await _session() as db:
        row = await adjust_tenant_quota(
            tid, AdjustRequest(delta_tokens=5_000, reason="test credit"), db=db, admin=None
        )
    assert row.allowance_tokens == 7_000 and row.adjusted_tokens == 5_000
    await env.call(tid)
    assert (await get_status(tid)).consumed == 1500
    async with core_db.get_engine().connect() as conn:
        adj = (
            await conn.execute(
                text(
                    "SELECT delta_tokens, reason, kind FROM token_adjustments WHERE tenant_id = :t"
                ),
                {"t": tid},
            )
        ).one()
        audit = (
            (
                await conn.execute(
                    text("SELECT action FROM admin_audit_log WHERE tenant_id = :t"), {"t": tid}
                )
            )
            .scalars()
            .all()
        )
    assert tuple(adj) == (5_000, "test credit", "manual") and "quota_adjust" in audit


# 6: global = sum of businesses (+ documented unattributed exclusion) ----------------------


async def test_s6_global_equals_sum_of_businesses(env) -> None:
    from app.api.admin_center import global_usage

    a = await env.make_tenant("Ledger Sum A", cap=50_000)
    b = await env.make_tenant("Ledger Sum B", cap=50_000)
    start = datetime.now(UTC) - timedelta(seconds=1)
    await env.call(a)
    await env.call(a)
    await env.call(b)
    await env.call(None)  # platform call with no business: provider-reported, not customer
    end = datetime.now(UTC) + timedelta(seconds=1)

    async with await _session() as db:
        g = await global_usage(range_="custom", from_=start, to=end, db=db, _admin=None)
    per_business = (await get_status(a)).consumed + (await get_status(b)).consumed
    assert per_business == 4_500
    assert g.customer_total_tokens == per_business
    assert g.unattributed_total_tokens == 1_500
    assert g.provider_reported_total_tokens == g.customer_total_tokens + g.unattributed_total_tokens
    assert g.requests == 4 and g.successful_requests == 4 and g.failed_requests == 0
    assert g.provider_billing_verified is False and g.cost_is_estimate is True


# 7-8: per-business key routing, masking, no leaks -----------------------------------------


async def test_s7_s8_assigned_key_used_and_never_exposed(
    env, caplog: pytest.LogCaptureFixture
) -> None:
    from app.api.admin_center import KeyCreate, create_key, list_keys

    caplog.set_level(logging.DEBUG)
    a = await env.make_tenant("Ledger Key A", cap=50_000)
    b = await env.make_tenant("Ledger Key B", cap=50_000)
    secret = "gsk_" + uuid.uuid4().hex + uuid.uuid4().hex
    async with await _session() as db:
        created = await create_key(
            KeyCreate(provider="groq", label="B own key", secret=secret, tenant_id=b),
            db=db,
            admin=None,
        )
    await env.call(b)
    await env.call(a)
    auth = [r.headers["authorization"] for r in env.fake.calls[-2:]]
    assert auth == [f"Bearer {secret}", f"Bearer {ENV_GROQ_KEY}"]

    async with core_db.get_engine().connect() as conn:
        rows = dict(
            (
                await conn.execute(
                    text(
                        "SELECT tenant_id, api_key_id FROM usage_events WHERE tenant_id = ANY(:ids)"
                    ),
                    {"ids": [a, b]},
                )
            ).all()
        )
        stored = (
            await conn.execute(
                text("SELECT encrypted_key, key_last4 FROM provider_api_keys WHERE id = :i"),
                {"i": created.id},
            )
        ).one()
    assert rows[b] == created.id and rows[a] is None

    # Masking: the API returns only the last 4 characters; the DB holds ciphertext only.
    async with await _session() as db:
        overview = await list_keys(db=db, _admin=None)
    dump = overview.model_dump_json() + created.model_dump_json()
    assert created.masked.endswith(secret[-4:]) and created.masked.count("•") >= 8
    for i in range(0, len(secret) - 8):
        assert secret[i : i + 8] not in dump, "no 8-char run of the secret may appear in responses"
    assert secret not in stored[0] and stored[1] == secret[-4:]
    assert provider_keys.decrypt_token(stored[0]) == secret
    assert secret not in caplog.text and ENV_GROQ_KEY not in caplog.text
    assert secret not in repr(await provider_keys.resolve_for_tenant(b, "groq"))


async def test_duplicate_key_and_second_enabled_key_rejected(env) -> None:
    from fastapi import HTTPException

    from app.api.admin_center import KeyCreate, create_key

    b = await env.make_tenant("Ledger Key Dupes", cap=50_000)
    secret = "gsk_dupe_" + uuid.uuid4().hex
    async with await _session() as db:
        await create_key(
            KeyCreate(provider="groq", label="one", secret=secret, tenant_id=b), db=db, admin=None
        )
    for body in (
        KeyCreate(provider="groq", label="same secret", secret=secret),
        KeyCreate(
            provider="groq",
            label="2nd enabled",
            secret="gsk_other_" + uuid.uuid4().hex,
            tenant_id=b,
        ),
    ):
        async with await _session() as db:
            with pytest.raises(HTTPException) as exc:
                await create_key(body, db=db, admin=None)
        assert exc.value.status_code == 409


# 9: expiry, renewal and quota reset -------------------------------------------------------


async def test_s9_expiry_renewal_and_reset(env) -> None:
    from app.api.admin_center import ExtendRequest, extend_subscription

    now = datetime(2026, 12, 17, 12, tzinfo=UTC)
    cycle = period_for(datetime(2026, 12, 10, tzinfo=UTC), datetime(2027, 1, 10, tzinfo=UTC), now)
    assert (cycle.start, cycle.end) == (
        datetime(2026, 12, 10, tzinfo=UTC),
        datetime(2027, 1, 10, tzinfo=UTC),
    )
    lapsed = period_for(datetime(2026, 11, 1, tzinfo=UTC), datetime(2026, 12, 1, tzinfo=UTC), now)
    assert (lapsed.start, lapsed.end) == (
        datetime(2026, 12, 1, tzinfo=UTC),
        datetime(2027, 1, 1, tzinfo=UTC),
    )

    # Monthly reset: usage this month does not carry into next month's period.
    tid = await env.make_tenant("Ledger Reset", cap=10_000)
    await env.call(tid)
    assert (await get_status(tid)).consumed == 1500
    nxt = await get_status(tid, now=datetime.now(UTC) + timedelta(days=40))
    assert (nxt.consumed, nxt.allowance) == (0, 10_000)

    # Trial extension adds exactly N days to trial_ends_at.
    trial = await env.make_tenant("Ledger Trial", cap=10_000, plan_status="trial")
    end = datetime.now(UTC) + timedelta(days=3)
    async with core_db.get_engine().begin() as conn:
        await conn.execute(
            text("UPDATE tenants SET trial_ends_at = :e WHERE id = :t"), {"e": end, "t": trial}
        )
    async with await _session() as db:
        prof = await extend_subscription(
            trial, ExtendRequest(days=7, reason="test"), db=db, admin=None
        )
    assert abs((prof.trial_ends_at - (end + timedelta(days=7))).total_seconds()) < 1
    assert prof.days_until_renewal in (9, 10)

    # Paid plan with a live billing cycle: the period end moves, the quota is NOT reset.
    paid = await env.make_tenant("Ledger Paid", cap=10_000)
    cs, ce = datetime.now(UTC) - timedelta(days=5), datetime.now(UTC) + timedelta(days=25)
    async with core_db.get_engine().begin() as conn:
        await conn.execute(
            text(
                "UPDATE tenants SET current_period_start = :s, current_period_end = :e WHERE id = :t"
            ),
            {"s": cs, "e": ce, "t": paid},
        )
    await env.call(paid)
    async with await _session() as db:
        prof = await extend_subscription(
            paid, ExtendRequest(days=10, reason="test"), db=db, admin=None
        )
    assert abs((prof.current_period_end - (ce + timedelta(days=10))).total_seconds()) < 1
    st = await get_status(paid)
    assert (
        st.consumed == 1500 and abs((st.period_end - (ce + timedelta(days=10))).total_seconds()) < 1
    )


# 10: revenue, API cost and profit against known values ------------------------------------


async def test_s10_revenue_cost_profit(env) -> None:
    from app.api.admin_center import performance

    tid = await env.make_tenant("Ledger Money", cap=50_000)
    start = datetime.now(UTC) - timedelta(seconds=1)
    await env.call(tid)  # groq: 1,200 in x $0.30/M + 300 out x $0.60/M = $0.00054
    async with core_db.get_engine().begin() as conn:
        await conn.execute(
            text(
                "INSERT INTO billing_events (tenant_id, provider, event_type, amount_minor, currency, is_payment)"
                " VALUES (:t, 'razorpay', 'subscription.charged', 499900, 'INR', TRUE)"
            ),
            {"t": tid},
        )
        await conn.execute(
            text(
                "INSERT INTO billing_events (tenant_id, provider, event_type, is_payment)"
                " VALUES (:t, 'razorpay', 'subscription.pending', FALSE)"
            ),
            {"t": tid},
        )
    end = datetime.now(UTC) + timedelta(seconds=1)
    async with await _session() as db:
        perf = await performance(range_="custom", from_=start, to=end, db=db, _admin=None)
    row = next(r for r in perf.rows if r.id == tid)
    assert row.revenue_source == "recorded"
    assert row.revenue_inr == 4999.00 and row.revenue_usd == round(4999 / 84, 2) == 59.51
    assert row.api_cost_usd == 0.00054
    assert row.profit_usd == round(59.51 - 0.00054, 4) == 59.5095
    assert (row.payments, row.failed_payments) == (1, 1)


async def test_key_rotation_and_disable_change_routing(env) -> None:
    from app.api.admin_center import (
        KeyCreate,
        KeyPatch,
        KeyRotate,
        create_key,
        patch_key,
        rotate_key,
    )

    b = await env.make_tenant("Ledger Key Rotate", cap=50_000)
    first, second = "gsk_" + uuid.uuid4().hex, "gsk_" + uuid.uuid4().hex
    async with await _session() as db:
        k1 = await create_key(
            KeyCreate(provider="groq", label="rot", secret=first, tenant_id=b), db=db, admin=None
        )
    async with await _session() as db:
        k2 = await rotate_key(k1.id, KeyRotate(secret=second), db=db, admin=None)
    await env.call(b)
    assert env.fake.calls[-1].headers["authorization"] == f"Bearer {second}"
    async with core_db.get_engine().connect() as conn:
        statuses = dict(
            (
                await conn.execute(
                    text("SELECT id, status FROM provider_api_keys WHERE tenant_id = :t"), {"t": b}
                )
            ).all()
        )
    assert statuses == {k1.id: "rotated", k2.id: "enabled"}

    async with await _session() as db:
        await patch_key(k2.id, KeyPatch(status="disabled"), db=db, admin=None)
    await env.call(b)
    assert env.fake.calls[-1].headers["authorization"] == f"Bearer {ENV_GROQ_KEY}"
