"""Founder admin command center: token quotas, global AI usage, business profiles,
performance, plans, provider keys and usage logs.

Every number here comes from SQL over real tables (usage_events, tenant_token_quotas,
billing_events, ...). No AI call is made to compute any statistic.

Data honesty rules the responses follow:
* Token counts are what each provider reported in its API response ("provider-reported").
  Zeroleak has no access to provider invoices, so nothing here is labelled "billed".
* Costs are ESTIMATES from app/services/pricing.py (``cost_is_estimate`` is always true).
* Revenue is "recorded" only when it comes from a payment webhook in billing_events; when a
  business has none, the plan-price estimate is used and marked ``revenue_source="estimated"``.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import AuthClaims, require_founder_admin
from app.core.config import get_settings
from app.core.db import get_db
from app.core.models import AdminAuditLog, PlanConfig, PlanStatus, ProviderApiKey, Tenant
from app.services import pricing, provider_keys
from app.services.billing import (
    _TIER_PRICES,
    TIER_REPLY_LIMITS,
    USD_TO_INR_RATE,
    estimate_tenant_mrr_inr,
    estimate_tenant_mrr_usd,
    normalize_tier,
    reply_limit_for,
    usd_to_inr,
)
from app.services.token_quota import (
    WARN_THRESHOLDS,
    QuotaAdjustmentError,
    adjust_quota,
    month_period,
)

router = APIRouter(prefix="/api/admin", tags=["admin-center"])

RangeKey = Literal["today", "7d", "30d", "this_month", "last_month", "custom"]
TOKEN_KINDS = ("llm", "ingestion")  # kinds whose tokens count against a business's quota
APPROACHING_EXPIRY_DAYS = 7


# ---------------------------------------------------------------- helpers


def _admin_email(admin: AuthClaims | None) -> str:
    return admin.email if admin else "founder-secret"


def _audit(
    db: AsyncSession,
    admin: AuthClaims | None,
    action: str,
    tenant_id: uuid.UUID | None,
    details: dict[str, Any] | None = None,
) -> None:
    db.add(
        AdminAuditLog(
            admin_email=_admin_email(admin),
            action=action,
            tenant_id=tenant_id,
            details=details or {},
        )
    )


def resolve_range(
    key: RangeKey, from_: datetime | None, to: datetime | None, now: datetime | None = None
) -> tuple[datetime, datetime]:
    """[start, end) for a dashboard date filter, in UTC."""
    now = (now or datetime.now(UTC)).astimezone(UTC)
    today = now.replace(hour=0, minute=0, second=0, microsecond=0)
    if key == "today":
        return today, now
    if key == "7d":
        return now - timedelta(days=7), now
    if key == "30d":
        return now - timedelta(days=30), now
    if key == "this_month":
        return month_period(now).start, now
    if key == "last_month":
        this = month_period(now).start
        prev = month_period(this - timedelta(days=1))
        return prev.start, prev.end
    if from_ is None or to is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Custom range needs from and to.")
    start, end = from_.astimezone(UTC), to.astimezone(UTC)
    if end <= start:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "'to' must be after 'from'.")
    if end - start > timedelta(days=400):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Range can be at most 400 days.")
    return start, end


def _f(v: Any) -> float:
    return float(v or 0)


def _i(v: Any) -> int:
    return int(v or 0)


def _pct(used: int, total: int) -> float | None:
    return round(used * 100.0 / total, 1) if total > 0 else None


def _warning(pct: float | None) -> int | None:
    if pct is None:
        return None
    hit = [t for t in WARN_THRESHOLDS if pct >= t]
    return hit[-1] if hit else None


def _money_from_minor(amount_minor: int, currency: str | None) -> tuple[float, float]:
    """(usd, inr) for a minor-unit amount; unknown currencies are treated as INR."""
    major = amount_minor / 100.0
    if (currency or "").upper() == "USD":
        return round(major, 2), round(major * USD_TO_INR_RATE, 2)
    return round(major / USD_TO_INR_RATE, 2), round(major, 2)


# The quota period of every business in one expression: its billing cycle while current,
# else the UTC calendar month. Mirrors token_quota.period_for().
_PERIOD_START_SQL = """
    CASE WHEN t.current_period_start IS NOT NULL AND t.current_period_end IS NOT NULL
              AND t.current_period_start <= :now AND :now < t.current_period_end
         THEN t.current_period_start
         ELSE date_trunc('month', :now AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' END
"""
_PERIOD_END_SQL = """
    CASE WHEN t.current_period_start IS NOT NULL AND t.current_period_end IS NOT NULL
              AND t.current_period_start <= :now AND :now < t.current_period_end
         THEN t.current_period_end
         ELSE (date_trunc('month', :now AT TIME ZONE 'UTC') + interval '1 month') AT TIME ZONE 'UTC' END
"""

_QUOTA_ROWS_SQL = f"""
WITH p AS (
    SELECT t.id, {_PERIOD_START_SQL} AS ps, {_PERIOD_END_SQL} AS pe FROM tenants t
)
SELECT t.id, t.business_name, t.owner_email, t.plan_tier, t.plan_status, t.is_suspended,
       t.monthly_token_cap, t.billing_subscription_id, t.created_at, t.trial_ends_at,
       t.subscription_started_at, t.current_period_start, t.current_period_end,
       p.ps, p.pe,
       COALESCE(q.allocated_tokens, GREATEST(t.monthly_token_cap, 0)) AS allocated,
       COALESCE(q.adjusted_tokens, 0) AS adjusted,
       COALESCE(q.consumed_tokens, 0) AS consumed,
       COALESCE(q.reserved_tokens, 0) AS reserved,
       COALESCE(q.blocked_requests, 0) AS blocked,
       COALESCE(u.prompt, 0) AS prompt, COALESCE(u.completion, 0) AS completion,
       COALESCE(u.calls, 0) AS calls, COALESCE(u.failed, 0) AS failed, COALESCE(u.cost, 0) AS cost
FROM tenants t
JOIN p ON p.id = t.id
LEFT JOIN tenant_token_quotas q ON q.tenant_id = t.id AND q.period_start = p.ps
LEFT JOIN LATERAL (
    SELECT SUM(e.prompt_tokens) AS prompt, SUM(e.completion_tokens) AS completion,
           COUNT(*) FILTER (WHERE e.kind = 'llm') AS calls,
           COUNT(*) FILTER (WHERE e.kind = 'llm' AND NOT e.success) AS failed,
           SUM(e.cost_usd) AS cost
    FROM usage_events e
    WHERE e.tenant_id = t.id AND e.created_at >= p.ps AND e.created_at < p.pe
      AND e.kind IN ('llm', 'ingestion')
) u ON TRUE
"""


class QuotaRow(BaseModel):
    id: uuid.UUID
    business_name: str
    owner_email: str
    plan_tier: str
    plan_label: str
    plan_status: str
    is_suspended: bool
    unlimited: bool
    period_start: datetime
    period_end: datetime
    period_source: Literal["billing_cycle", "calendar_month"]
    allocated_tokens: int
    adjusted_tokens: int
    allowance_tokens: int
    consumed_tokens: int
    reserved_tokens: int
    remaining_tokens: int | None
    used_pct: float | None
    warning: int | None
    blocked_requests: int
    input_tokens: int
    output_tokens: int
    ai_calls: int
    failed_calls: int
    cost_usd: float
    cost_inr: float
    cost_is_estimate: bool = True
    subscription_started_at: datetime | None
    renews_or_expires_at: datetime | None
    created_at: datetime | None


def _quota_row(r: Any, labels: dict[str, str]) -> QuotaRow:
    unlimited = (r.billing_subscription_id == _unlimited_id()) or _i(r.monthly_token_cap) <= 0
    allowance = max(0, _i(r.allocated) + _i(r.adjusted))
    used = _i(r.consumed) + _i(r.reserved)
    pct = None if unlimited else _pct(used, allowance)
    tier = normalize_tier(r.plan_tier)
    in_cycle = r.current_period_start is not None and r.ps == r.current_period_start
    renews = r.current_period_end or (r.trial_ends_at if r.plan_status == "trial" else None)
    return QuotaRow(
        id=r.id,
        business_name=r.business_name,
        owner_email=r.owner_email,
        plan_tier=tier,
        plan_label=labels.get(tier, tier.title()),
        plan_status=str(r.plan_status),
        is_suspended=bool(r.is_suspended),
        unlimited=unlimited,
        period_start=r.ps,
        period_end=r.pe,
        period_source="billing_cycle" if in_cycle else "calendar_month",
        allocated_tokens=_i(r.allocated),
        adjusted_tokens=_i(r.adjusted),
        allowance_tokens=allowance,
        consumed_tokens=_i(r.consumed),
        reserved_tokens=_i(r.reserved),
        remaining_tokens=None if unlimited else max(0, allowance - used),
        used_pct=pct,
        warning=_warning(pct),
        blocked_requests=_i(r.blocked),
        input_tokens=_i(r.prompt),
        output_tokens=_i(r.completion),
        ai_calls=_i(r.calls),
        failed_calls=_i(r.failed),
        cost_usd=round(_f(r.cost), 6),
        cost_inr=usd_to_inr(_f(r.cost), digits=4),
        subscription_started_at=r.subscription_started_at,
        renews_or_expires_at=renews,
        created_at=r.created_at,
    )


def _unlimited_id() -> str:
    from app.services.billing import FOUNDER_UNLIMITED_SUBSCRIPTION_ID

    return FOUNDER_UNLIMITED_SUBSCRIPTION_ID


async def _plan_labels(db: AsyncSession) -> dict[str, str]:
    rows = (await db.execute(text("SELECT tier, label FROM plan_configs"))).all()
    return {t: label for t, label in rows}


# Create any missing current-period ledger rows in one statement (same backfill rule as
# token_quota._ENSURE_SQL), so every listing shows the same numbers enforcement uses.
_ENSURE_ALL_SQL = f"""
INSERT INTO tenant_token_quotas (tenant_id, period_start, period_end, allocated_tokens, consumed_tokens)
SELECT p.id, p.ps, p.pe, p.alloc,
       COALESCE((SELECT SUM(e.prompt_tokens + e.completion_tokens) FROM usage_events e
                 WHERE e.tenant_id = p.id AND e.created_at >= p.ps AND e.created_at < p.pe
                   AND e.kind IN ('llm', 'ingestion') AND e.success), 0)
FROM (SELECT t.id, {_PERIOD_START_SQL} AS ps, {_PERIOD_END_SQL} AS pe,
             GREATEST(t.monthly_token_cap, 0) AS alloc FROM tenants t) p
ON CONFLICT (tenant_id, period_start) DO NOTHING
"""


async def _quota_rows(
    db: AsyncSession, now: datetime, where: str = "", params: dict | None = None
) -> list[QuotaRow]:
    await db.execute(text(_ENSURE_ALL_SQL), {"now": now})
    await db.commit()
    sql = _QUOTA_ROWS_SQL + (f" WHERE {where}" if where else "")
    rows = (await db.execute(text(sql), {"now": now, **(params or {})})).all()
    labels = await _plan_labels(db)
    return [_quota_row(r, labels) for r in rows]


# ---------------------------------------------------------------- 1. token usage (per business)


class QuotaTotals(BaseModel):
    businesses: int
    consumed_tokens: int
    reserved_tokens: int
    allowance_tokens: int
    remaining_tokens: int
    unlimited_businesses: int
    warn_75: int
    warn_90: int
    at_limit: int
    blocked_requests: int


class PlanUsage(BaseModel):
    plan_tier: str
    plan_label: str
    businesses: int
    consumed_tokens: int
    avg_tokens: int
    cost_usd: float


class TokenUsagePage(BaseModel):
    totals: QuotaTotals
    by_plan: list[PlanUsage]
    total: int
    page: int
    page_size: int
    rows: list[QuotaRow]


_SORTS = {
    "consumed_desc": lambda r: -r.consumed_tokens,
    "used_pct_desc": lambda r: -(r.used_pct if r.used_pct is not None else -1),
    "remaining_asc": lambda r: r.remaining_tokens if r.remaining_tokens is not None else 1 << 62,
    "cost_desc": lambda r: -r.cost_usd,
    "name_asc": lambda r: r.business_name.lower(),
    "renewal_asc": lambda r: r.renews_or_expires_at or datetime.max.replace(tzinfo=UTC),
}


@router.get("/token-usage", response_model=TokenUsagePage)
async def token_usage(
    search: str | None = None,
    plan: str | None = None,
    warning: Literal["any", "75", "90", "100"] | None = None,
    sort: Literal[
        "consumed_desc", "used_pct_desc", "remaining_asc", "cost_desc", "name_asc", "renewal_asc"
    ] = "consumed_desc",
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
    _admin: AuthClaims | None = Depends(require_founder_admin),
) -> TokenUsagePage:
    """Every business's quota for its current period: allocation, consumed, remaining, warnings."""
    rows = await _quota_rows(db, datetime.now(UTC))
    limited = [r for r in rows if not r.unlimited]
    totals = QuotaTotals(
        businesses=len(rows),
        consumed_tokens=sum(r.consumed_tokens for r in rows),
        reserved_tokens=sum(r.reserved_tokens for r in rows),
        allowance_tokens=sum(r.allowance_tokens for r in limited),
        remaining_tokens=sum(r.remaining_tokens or 0 for r in limited),
        unlimited_businesses=len(rows) - len(limited),
        warn_75=sum(1 for r in limited if r.warning == 75),
        warn_90=sum(1 for r in limited if r.warning == 90),
        at_limit=sum(1 for r in limited if r.warning == 100),
        blocked_requests=sum(r.blocked_requests for r in rows),
    )
    plans: dict[str, list[QuotaRow]] = {}
    for r in rows:
        plans.setdefault(r.plan_tier, []).append(r)
    by_plan = sorted(
        (
            PlanUsage(
                plan_tier=tier,
                plan_label=members[0].plan_label,
                businesses=len(members),
                consumed_tokens=sum(m.consumed_tokens for m in members),
                avg_tokens=sum(m.consumed_tokens for m in members) // len(members),
                cost_usd=round(sum(m.cost_usd for m in members), 6),
            )
            for tier, members in plans.items()
        ),
        key=lambda p: -p.consumed_tokens,
    )

    needle = (search or "").strip().lower()
    shown = [
        r
        for r in rows
        if (
            not needle
            or needle in r.business_name.lower()
            or needle in r.owner_email.lower()
            or needle == str(r.id)
        )
        and (not plan or r.plan_tier == plan)
        and (
            warning is None
            or (warning == "any" and r.warning is not None)
            or (warning is not None and warning != "any" and r.warning == int(warning))
        )
    ]
    shown.sort(key=_SORTS[sort])
    start = (page - 1) * page_size
    return TokenUsagePage(
        totals=totals,
        by_plan=by_plan,
        total=len(shown),
        page=page,
        page_size=page_size,
        rows=shown[start : start + page_size],
    )


class AdjustRequest(BaseModel):
    delta_tokens: int = Field(..., ge=-1_000_000_000, le=1_000_000_000)
    reason: str = Field(..., min_length=3, max_length=500)


@router.post("/tenants/{tenant_id}/quota/adjust", response_model=QuotaRow)
async def adjust_tenant_quota(
    tenant_id: uuid.UUID,
    body: AdjustRequest,
    db: AsyncSession = Depends(get_db),
    admin: AuthClaims | None = Depends(require_founder_admin),
) -> QuotaRow:
    """Add or remove tokens for the current period only. Logged in token_adjustments + audit."""
    if body.delta_tokens == 0:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "delta_tokens can't be 0.")
    if await db.get(Tenant, tenant_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Business not found.")
    try:
        await adjust_quota(
            tenant_id, body.delta_tokens, reason=body.reason, admin_email=_admin_email(admin)
        )
    except QuotaAdjustmentError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(exc)) from exc
    _audit(
        db,
        admin,
        "quota_adjust",
        tenant_id,
        {"delta_tokens": body.delta_tokens, "reason": body.reason},
    )
    await db.commit()
    rows = await _quota_rows(db, datetime.now(UTC), "t.id = :tid", {"tid": tenant_id})
    return rows[0]


class AdjustmentRow(BaseModel):
    id: uuid.UUID
    tenant_id: uuid.UUID
    business_name: str | None
    period_start: datetime
    kind: str
    delta_tokens: int
    reason: str | None
    admin_email: str
    created_at: datetime


@router.get("/quota/adjustments", response_model=list[AdjustmentRow])
async def list_adjustments(
    tenant_id: uuid.UUID | None = None,
    limit: int = Query(default=100, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
    _admin: AuthClaims | None = Depends(require_founder_admin),
) -> list[AdjustmentRow]:
    rows = (
        await db.execute(
            text(
                """
                SELECT a.id, a.tenant_id, t.business_name, a.period_start, a.kind, a.delta_tokens,
                       a.reason, a.admin_email, a.created_at
                FROM token_adjustments a LEFT JOIN tenants t ON t.id = a.tenant_id
                WHERE (CAST(:tid AS uuid) IS NULL OR a.tenant_id = :tid)
                ORDER BY a.created_at DESC LIMIT :lim
                """
            ),
            {"tid": tenant_id, "lim": limit},
        )
    ).all()
    return [AdjustmentRow(**r._mapping) for r in rows]


# ---------------------------------------------------------------- 2. global usage center


class Bucket(BaseModel):
    key: str
    input_tokens: int
    output_tokens: int
    total_tokens: int
    requests: int
    failed: int
    cost_usd: float


class GlobalUsage(BaseModel):
    range_start: datetime
    range_end: datetime
    # 1. consumed by customers (attributed to a business), in range
    customer_input_tokens: int
    customer_output_tokens: int
    customer_total_tokens: int
    # tokens with no business attached (platform/admin jobs); documented exclusion
    unattributed_total_tokens: int
    # 2. provider-reported tokens for every call in range (customer + unattributed)
    provider_reported_input_tokens: int
    provider_reported_output_tokens: int
    provider_reported_total_tokens: int
    provider_billing_verified: bool = False
    # 3. allocated to customers but not yet consumed (current quota periods)
    allocated_unconsumed_tokens: int
    unlimited_businesses: int
    tokens_today: int
    tokens_this_month: int
    requests: int
    successful_requests: int
    failed_requests: int
    avg_tokens_per_request: float
    estimated_cost_usd: float
    estimated_cost_inr: float
    cost_is_estimate: bool = True
    claude_requests: int
    providers: list[Bucket]
    models: list[Bucket]
    daily: list[Bucket]


_BUCKET_SQL = """
SELECT {key} AS k,
       COALESCE(SUM(prompt_tokens), 0), COALESCE(SUM(completion_tokens), 0),
       COUNT(*) FILTER (WHERE kind = 'llm'), COUNT(*) FILTER (WHERE kind = 'llm' AND NOT success),
       COALESCE(SUM(cost_usd), 0)
FROM usage_events
WHERE created_at >= :s AND created_at < :e AND kind IN ('llm', 'ingestion')
GROUP BY 1 ORDER BY {order}
"""


def _buckets(rows: Any) -> list[Bucket]:
    return [
        Bucket(
            key=str(k),
            input_tokens=_i(p),
            output_tokens=_i(c),
            total_tokens=_i(p) + _i(c),
            requests=_i(n),
            failed=_i(f),
            cost_usd=round(_f(cost), 6),
        )
        for k, p, c, n, f, cost in rows
    ]


@router.get("/usage/global", response_model=GlobalUsage)
async def global_usage(
    range_: RangeKey = Query(default="this_month", alias="range"),
    from_: datetime | None = Query(default=None, alias="from"),
    to: datetime | None = None,
    db: AsyncSession = Depends(get_db),
    _admin: AuthClaims | None = Depends(require_founder_admin),
) -> GlobalUsage:
    now = datetime.now(UTC)
    start, end = resolve_range(range_, from_, to, now)
    p = {"s": start, "e": end}
    tot = (
        await db.execute(
            text(
                """
                SELECT
                  COALESCE(SUM(prompt_tokens) FILTER (WHERE tenant_id IS NOT NULL), 0),
                  COALESCE(SUM(completion_tokens) FILTER (WHERE tenant_id IS NOT NULL), 0),
                  COALESCE(SUM(prompt_tokens + completion_tokens) FILTER (WHERE tenant_id IS NULL), 0),
                  COALESCE(SUM(prompt_tokens), 0), COALESCE(SUM(completion_tokens), 0),
                  COUNT(*) FILTER (WHERE kind = 'llm'),
                  COUNT(*) FILTER (WHERE kind = 'llm' AND success),
                  COUNT(*) FILTER (WHERE kind = 'llm' AND NOT success),
                  COALESCE(SUM(cost_usd), 0),
                  COUNT(*) FILTER (WHERE provider = 'anthropic')
                FROM usage_events
                WHERE created_at >= :s AND created_at < :e AND kind IN ('llm', 'ingestion')
                """
            ),
            p,
        )
    ).one()
    cin, cout, unattr, pin, pout, reqs, ok, failed, cost, claude = tot
    # Cost of the whole range includes embeddings/WhatsApp/email too; tokens above are AI only.
    all_cost = (
        await db.execute(
            text(
                "SELECT COALESCE(SUM(cost_usd), 0) FROM usage_events WHERE created_at >= :s AND created_at < :e"
            ),
            p,
        )
    ).scalar_one()
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    month_start = month_period(now).start
    today_tokens, month_tokens = (
        await db.execute(
            text(
                """
                SELECT COALESCE(SUM(prompt_tokens + completion_tokens) FILTER (WHERE created_at >= :t), 0),
                       COALESCE(SUM(prompt_tokens + completion_tokens), 0)
                FROM usage_events WHERE created_at >= :m AND kind IN ('llm', 'ingestion')
                """
            ),
            {"t": today_start, "m": month_start},
        )
    ).one()
    quota = await _quota_rows(db, now)
    providers = _buckets(
        (await db.execute(text(_BUCKET_SQL.format(key="provider", order="6 DESC")), p)).all()
    )
    models = _buckets(
        (
            await db.execute(
                text(_BUCKET_SQL.format(key="COALESCE(model, '-')", order="6 DESC")), p
            )
        ).all()
    )
    daily = _buckets(
        (
            await db.execute(
                text(
                    _BUCKET_SQL.format(
                        key="to_char(date_trunc('day', created_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD')",
                        order="1",
                    )
                ),
                p,
            )
        ).all()
    )
    successful = _i(ok)
    return GlobalUsage(
        range_start=start,
        range_end=end,
        customer_input_tokens=_i(cin),
        customer_output_tokens=_i(cout),
        customer_total_tokens=_i(cin) + _i(cout),
        unattributed_total_tokens=_i(unattr),
        provider_reported_input_tokens=_i(pin),
        provider_reported_output_tokens=_i(pout),
        provider_reported_total_tokens=_i(pin) + _i(pout),
        allocated_unconsumed_tokens=sum(r.remaining_tokens or 0 for r in quota if not r.unlimited),
        unlimited_businesses=sum(1 for r in quota if r.unlimited),
        tokens_today=_i(today_tokens),
        tokens_this_month=_i(month_tokens),
        requests=_i(reqs),
        successful_requests=successful,
        failed_requests=_i(failed),
        avg_tokens_per_request=round((_i(pin) + _i(pout)) / successful, 1) if successful else 0.0,
        estimated_cost_usd=round(_f(all_cost), 6),
        estimated_cost_inr=usd_to_inr(_f(all_cost), digits=4),
        claude_requests=_i(claude),
        providers=providers,
        models=models,
        daily=daily,
    )


# ---------------------------------------------------------------- 3. business profile


class MaskedKey(BaseModel):
    id: uuid.UUID
    provider: str
    label: str
    environment: str
    masked: str
    fingerprint: str
    status: str
    tenant_id: uuid.UUID | None
    business_name: str | None = None
    allowed_models: list[str]
    last_used_at: datetime | None
    created_at: datetime
    requests: int = 0
    total_tokens: int = 0
    cost_usd: float = 0.0


class MonthPoint(BaseModel):
    month: str
    input_tokens: int
    output_tokens: int
    total_tokens: int
    requests: int
    cost_usd: float


class BillingRow(BaseModel):
    id: uuid.UUID
    provider: str
    event_type: str
    plan_tier: str | None
    amount_minor: int | None
    currency: str | None
    period_start: datetime | None
    period_end: datetime | None
    is_payment: bool
    created_at: datetime


class PlanInfo(BaseModel):
    tier: str
    label: str
    price_inr: int
    price_usd: int
    monthly_token_allocation: int
    monthly_reply_limit: int


def _plan_info(plan: PlanConfig) -> PlanInfo:
    """Allocation from plan_configs; prices and reply allowance from the billing code."""
    prices = _TIER_PRICES.get(plan.tier, {"INR": 0, "USD": 0})
    return PlanInfo(
        tier=plan.tier,
        label=plan.label,
        price_inr=prices["INR"],
        price_usd=prices["USD"],
        monthly_token_allocation=plan.monthly_token_allocation,
        monthly_reply_limit=TIER_REPLY_LIMITS.get(plan.tier, 0),
    )


class BusinessProfile(BaseModel):
    quota: QuotaRow
    owner_name: str
    business_category: str
    business_type: str
    timezone: str
    billing_provider: str | None
    plan: PlanInfo | None
    trial_ends_at: datetime | None
    current_period_start: datetime | None
    current_period_end: datetime | None
    days_until_renewal: int | None
    ai_replies_limit: int
    whatsapp_connected: bool
    suspended_reason: str | None
    mrr_estimate_usd: float
    mrr_estimate_inr: float
    keys: list[MaskedKey]
    platform_default_providers: list[str]
    models: list[Bucket]
    monthly: list[MonthPoint]
    billing: list[BillingRow]
    adjustments: list[AdjustmentRow]


def _masked(k: ProviderApiKey, business_name: str | None = None) -> MaskedKey:
    return MaskedKey(
        id=k.id,
        provider=k.provider,
        label=k.label,
        environment=k.environment,
        masked=provider_keys.mask_key(k.key_last4),
        fingerprint=k.fingerprint,
        status=k.status,
        tenant_id=k.tenant_id,
        business_name=business_name,
        allowed_models=list(k.allowed_models or []),
        last_used_at=k.last_used_at,
        created_at=k.created_at,
    )


async def _monthly_history(
    db: AsyncSession, tenant_id: uuid.UUID | None, months: int
) -> list[MonthPoint]:
    since = month_period(datetime.now(UTC)).start
    for _ in range(months - 1):
        since = month_period(since - timedelta(days=1)).start
    rows = (
        await db.execute(
            text(
                """
                SELECT to_char(date_trunc('month', created_at AT TIME ZONE 'UTC'), 'YYYY-MM') AS m,
                       COALESCE(SUM(prompt_tokens), 0), COALESCE(SUM(completion_tokens), 0),
                       COUNT(*) FILTER (WHERE kind = 'llm'), COALESCE(SUM(cost_usd), 0)
                FROM usage_events
                WHERE created_at >= :since AND kind IN ('llm', 'ingestion')
                  AND (CAST(:tid AS uuid) IS NULL OR tenant_id = :tid)
                GROUP BY 1 ORDER BY 1
                """
            ),
            {"since": since, "tid": tenant_id},
        )
    ).all()
    found = {m: (p, c, n, cost) for m, p, c, n, cost in rows}
    out: list[MonthPoint] = []
    cursor = since
    for _ in range(months):
        key = cursor.strftime("%Y-%m")
        p, c, n, cost = found.get(key, (0, 0, 0, 0))
        out.append(
            MonthPoint(
                month=key,
                input_tokens=_i(p),
                output_tokens=_i(c),
                total_tokens=_i(p) + _i(c),
                requests=_i(n),
                cost_usd=round(_f(cost), 6),
            )
        )
        cursor = month_period(cursor).end
    return out


@router.get("/tenants/{tenant_id}/profile", response_model=BusinessProfile)
async def business_profile(
    tenant_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _admin: AuthClaims | None = Depends(require_founder_admin),
) -> BusinessProfile:
    tenant = await db.get(Tenant, tenant_id)
    if tenant is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Business not found.")
    now = datetime.now(UTC)
    quota = (await _quota_rows(db, now, "t.id = :tid", {"tid": tenant_id}))[0]
    plan = await db.get(PlanConfig, normalize_tier(tenant.plan_tier))
    keys = (
        (
            await db.execute(
                text(
                    "SELECT id FROM provider_api_keys WHERE tenant_id = :tid ORDER BY created_at DESC"
                ),
                {"tid": tenant_id},
            )
        )
        .scalars()
        .all()
    )
    key_rows = [await db.get(ProviderApiKey, k) for k in keys]
    assigned = {k.provider for k in key_rows if k and k.status == "enabled"}
    start = quota.period_start
    models = _buckets(
        (
            await db.execute(
                text(
                    """
                    SELECT COALESCE(model, '-'), COALESCE(SUM(prompt_tokens), 0),
                           COALESCE(SUM(completion_tokens), 0), COUNT(*) FILTER (WHERE kind = 'llm'),
                           COUNT(*) FILTER (WHERE kind = 'llm' AND NOT success), COALESCE(SUM(cost_usd), 0)
                    FROM usage_events
                    WHERE tenant_id = :tid AND created_at >= :s AND kind IN ('llm', 'ingestion')
                    GROUP BY 1 ORDER BY 6 DESC
                    """
                ),
                {"tid": tenant_id, "s": start},
            )
        ).all()
    )
    billing = (
        await db.execute(
            text(
                """
                SELECT id, provider, event_type, plan_tier, amount_minor, currency, period_start,
                       period_end, is_payment, created_at
                FROM billing_events WHERE tenant_id = :tid ORDER BY created_at DESC LIMIT 50
                """
            ),
            {"tid": tenant_id},
        )
    ).all()
    adjustments = await list_adjustments(tenant_id=tenant_id, limit=50, db=db, _admin=_admin)
    renew = quota.renews_or_expires_at
    return BusinessProfile(
        quota=quota,
        owner_name=tenant.owner_name,
        business_category=tenant.business_category,
        business_type=tenant.business_type,
        timezone=tenant.timezone,
        billing_provider=tenant.billing_provider,
        plan=_plan_info(plan) if plan else None,
        trial_ends_at=tenant.trial_ends_at,
        current_period_start=tenant.current_period_start,
        current_period_end=tenant.current_period_end,
        days_until_renewal=(renew - now).days if renew else None,
        ai_replies_limit=reply_limit_for(tenant, now),
        whatsapp_connected=bool(tenant.whatsapp_phone_id and tenant.whatsapp_access_token),
        suspended_reason=tenant.suspended_reason,
        mrr_estimate_usd=estimate_tenant_mrr_usd(tenant),
        mrr_estimate_inr=estimate_tenant_mrr_inr(tenant),
        keys=[_masked(k) for k in key_rows if k],
        platform_default_providers=[p for p in provider_keys.PROVIDERS if p not in assigned],
        models=models,
        monthly=await _monthly_history(db, tenant_id, 12),
        billing=[BillingRow(**r._mapping) for r in billing],
        adjustments=adjustments,
    )


class ExtendRequest(BaseModel):
    days: int = Field(..., ge=1, le=366)
    reason: str = Field(..., min_length=3, max_length=500)


@router.post("/tenants/{tenant_id}/extend", response_model=BusinessProfile)
async def extend_subscription(
    tenant_id: uuid.UUID,
    body: ExtendRequest,
    db: AsyncSession = Depends(get_db),
    admin: AuthClaims | None = Depends(require_founder_admin),
) -> BusinessProfile:
    """Push the trial end (trial) or the current billing period end (paid) out by N days."""
    tenant = await db.get(Tenant, tenant_id)
    if tenant is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Business not found.")
    now = datetime.now(UTC)
    if tenant.plan_status == PlanStatus.TRIAL:
        field_name = "trial_ends_at"
        before = tenant.trial_ends_at
        tenant.trial_ends_at = max(before or now, now) + timedelta(days=body.days)
        after = tenant.trial_ends_at
    else:
        field_name = "current_period_end"
        before = tenant.current_period_end
        live = (
            tenant.current_period_start is not None
            and before is not None
            and tenant.current_period_start <= now < before
        )
        if live:
            tenant.current_period_end = before + timedelta(days=body.days)  # type: ignore[operator]
        else:
            # No live billing cycle on record: keep the current calendar-month quota period
            # (same period start, so the quota is NOT reset) and run it N days past its end.
            month = month_period(now)
            tenant.current_period_start = month.start
            tenant.current_period_end = month.end + timedelta(days=body.days)
        after = tenant.current_period_end
        await db.execute(
            text(
                "UPDATE tenant_token_quotas SET period_end = :pe, updated_at = NOW() "
                "WHERE tenant_id = :tid AND period_start = :ps"
            ),
            {"pe": after, "tid": tenant_id, "ps": tenant.current_period_start},
        )
    _audit(
        db,
        admin,
        "extend_subscription",
        tenant_id,
        {
            "field": field_name,
            "days": body.days,
            "reason": body.reason,
            "before": before.isoformat() if before else None,
            "after": after.isoformat() if after else None,
        },
    )
    await db.commit()
    return await business_profile(tenant_id, db=db, _admin=admin)


class RequestLogRow(BaseModel):
    id: uuid.UUID
    tenant_id: uuid.UUID | None
    business_name: str | None
    kind: str
    provider: str
    model: str | None
    agent_name: str | None
    input_tokens: int
    output_tokens: int
    cost_usd: float
    success: bool
    error: str | None
    latency_ms: int | None
    api_key_id: uuid.UUID | None
    created_at: datetime


class RequestLogPage(BaseModel):
    total: int
    page: int
    page_size: int
    rows: list[RequestLogRow]


@router.get("/usage/logs", response_model=RequestLogPage)
async def usage_logs(
    tenant_id: uuid.UUID | None = None,
    provider: str | None = None,
    kind: str | None = None,
    success: bool | None = None,
    range_: RangeKey = Query(default="30d", alias="range"),
    from_: datetime | None = Query(default=None, alias="from"),
    to: datetime | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
    _admin: AuthClaims | None = Depends(require_founder_admin),
) -> RequestLogPage:
    """Every recorded AI/API call, newest first, paginated in SQL."""
    start, end = resolve_range(range_, from_, to)
    where = """
        e.created_at >= :s AND e.created_at < :e
        AND (CAST(:tid AS uuid) IS NULL OR e.tenant_id = :tid)
        AND (CAST(:prov AS text) IS NULL OR e.provider = :prov)
        AND (CAST(:kind AS text) IS NULL OR e.kind = :kind)
        AND (CAST(:ok AS boolean) IS NULL OR e.success = :ok)
    """
    params = {"s": start, "e": end, "tid": tenant_id, "prov": provider, "kind": kind, "ok": success}
    total = (
        await db.execute(text(f"SELECT COUNT(*) FROM usage_events e WHERE {where}"), params)
    ).scalar_one()
    rows = (
        await db.execute(
            text(
                f"""
                SELECT e.id, e.tenant_id, t.business_name, e.kind, e.provider, e.model, e.agent_name,
                       e.prompt_tokens AS input_tokens, e.completion_tokens AS output_tokens,
                       e.cost_usd, e.success, e.error, e.latency_ms, e.api_key_id, e.created_at
                FROM usage_events e LEFT JOIN tenants t ON t.id = e.tenant_id
                WHERE {where}
                ORDER BY e.created_at DESC LIMIT :lim OFFSET :off
                """
            ),
            {**params, "lim": page_size, "off": (page - 1) * page_size},
        )
    ).all()
    return RequestLogPage(
        total=_i(total),
        page=page,
        page_size=page_size,
        rows=[RequestLogRow(**{**r._mapping, "cost_usd": _f(r.cost_usd)}) for r in rows],
    )


# ---------------------------------------------------------------- 4. business performance


class PerformanceRow(BaseModel):
    id: uuid.UUID
    business_name: str
    plan_label: str
    plan_status: str
    revenue_usd: float
    revenue_inr: float
    revenue_source: Literal["recorded", "estimated", "none"]
    api_cost_usd: float
    api_cost_inr: float
    profit_usd: float
    profit_inr: float
    margin_pct: float | None
    consumed_tokens: int
    utilization_pct: float | None
    payments: int
    failed_payments: int


class MonthMoney(BaseModel):
    month: str
    recorded_revenue_usd: float
    api_cost_usd: float


class Performance(BaseModel):
    range_start: datetime
    range_end: datetime
    total_businesses: int
    active_businesses: int
    trial_businesses: int
    expired_or_cancelled: int
    approaching_expiry: list[dict[str, Any]]
    renewal_success_rate: float | None
    renewal_payments: int
    renewal_failures: int
    recorded_revenue_usd: float
    estimated_revenue_usd: float
    api_cost_usd: float
    cost_is_estimate: bool = True
    profitable: int
    at_loss: int
    rows: list[PerformanceRow]
    monthly: list[MonthMoney]


_FAILED_PAYMENT_EVENTS = (
    "payment.failed",
    "subscription.pending",
    "subscription.halted",
    "subscription.on_hold",
    "subscription.failed",
)


@router.get("/performance", response_model=Performance)
async def performance(
    range_: RangeKey = Query(default="this_month", alias="range"),
    from_: datetime | None = Query(default=None, alias="from"),
    to: datetime | None = None,
    db: AsyncSession = Depends(get_db),
    _admin: AuthClaims | None = Depends(require_founder_admin),
) -> Performance:
    """Revenue (recorded payments, else plan-price estimate), API cost and profit per business."""
    now = datetime.now(UTC)
    start, end = resolve_range(range_, from_, to, now)
    p = {"s": start, "e": end}
    tenant_objs = {t.id: t for t in (await db.execute(select(Tenant))).scalars().all()}
    cost_rows = dict(
        (
            await db.execute(
                text(
                    "SELECT tenant_id, COALESCE(SUM(cost_usd), 0) FROM usage_events "
                    "WHERE created_at >= :s AND created_at < :e AND tenant_id IS NOT NULL GROUP BY 1"
                ),
                p,
            )
        ).all()
    )
    pay_rows = (
        await db.execute(
            text(
                """
            SELECT tenant_id, currency, COALESCE(SUM(amount_minor), 0),
                   COUNT(*) FILTER (WHERE is_payment),
                   COUNT(*) FILTER (WHERE event_type = ANY(:failed))
            FROM billing_events
            WHERE created_at >= :s AND created_at < :e AND tenant_id IS NOT NULL
            GROUP BY 1, 2
            """
            ),
            {**p, "failed": list(_FAILED_PAYMENT_EVENTS)},
        )
    ).all()
    recorded: dict[uuid.UUID, list[float]] = {}
    counts: dict[uuid.UUID, list[int]] = {}
    for tid, cur, amount, pays, fails in pay_rows:
        usd, inr = _money_from_minor(_i(amount), cur) if _i(amount) else (0.0, 0.0)
        acc = recorded.setdefault(tid, [0.0, 0.0])
        acc[0] += usd
        acc[1] += inr
        c = counts.setdefault(tid, [0, 0])
        c[0] += _i(pays)
        c[1] += _i(fails)
    quota = {r.id: r for r in await _quota_rows(db, now)}
    # Months in range scale the plan-price estimate (a 7-day range is ~0.23 of a month).
    months_in_range = max((end - start).total_seconds() / (30.4375 * 86400), 1 / 30.4375)

    rows: list[PerformanceRow] = []
    for tid, t in tenant_objs.items():
        q = quota[tid]
        cost = round(_f(cost_rows.get(tid)), 6)
        if tid in recorded and recorded[tid][0] > 0:
            rev_usd, rev_inr, source = (
                round(recorded[tid][0], 2),
                round(recorded[tid][1], 2),
                "recorded",
            )
        else:
            est_usd = estimate_tenant_mrr_usd(t) * months_in_range
            est_inr = estimate_tenant_mrr_inr(t) * months_in_range
            rev_usd, rev_inr = round(est_usd, 2), round(est_inr, 2)
            source = "estimated" if est_usd > 0 else "none"
        profit = round(rev_usd - cost, 4)
        c = counts.get(tid, [0, 0])
        rows.append(
            PerformanceRow(
                id=tid,
                business_name=t.business_name,
                plan_label=q.plan_label,
                plan_status="suspended" if t.is_suspended else str(t.plan_status),
                revenue_usd=rev_usd,
                revenue_inr=rev_inr,
                revenue_source=source,  # type: ignore[arg-type]
                api_cost_usd=cost,
                api_cost_inr=usd_to_inr(cost, digits=4),
                profit_usd=profit,
                profit_inr=round(rev_inr - usd_to_inr(cost, digits=4), 2),
                margin_pct=round(profit * 100 / rev_usd, 1) if rev_usd > 0 else None,
                consumed_tokens=q.consumed_tokens,
                utilization_pct=q.used_pct,
                payments=c[0],
                failed_payments=c[1],
            )
        )
    rows.sort(key=lambda r: -r.profit_usd)

    soon = now + timedelta(days=APPROACHING_EXPIRY_DAYS)
    approaching = [
        {
            "id": str(q.id),
            "business_name": q.business_name,
            "plan_status": q.plan_status,
            "expires_at": q.renews_or_expires_at.isoformat(),
        }
        for q in quota.values()
        # Trials end and past-due subscriptions lapse; an active subscription renews instead.
        if q.renews_or_expires_at
        and now <= q.renews_or_expires_at <= soon
        and q.plan_status in ("trial", "past_due")
    ]
    monthly_rev = (
        await db.execute(
            text(
                """
            SELECT to_char(date_trunc('month', created_at AT TIME ZONE 'UTC'), 'YYYY-MM'), currency,
                   COALESCE(SUM(amount_minor), 0)
            FROM billing_events WHERE is_payment AND created_at >= :since GROUP BY 1, 2
            """
            ),
            {"since": now - timedelta(days=370)},
        )
    ).all()
    rev_by_month: dict[str, float] = {}
    for m, cur, amount in monthly_rev:
        rev_by_month[m] = rev_by_month.get(m, 0.0) + _money_from_minor(_i(amount), cur)[0]
    history = await _monthly_history(db, None, 12)
    total_pay = sum(r.payments for r in rows)
    total_fail = sum(r.failed_payments for r in rows)
    statuses = [
        ("suspended" if t.is_suspended else str(t.plan_status)) for t in tenant_objs.values()
    ]
    return Performance(
        range_start=start,
        range_end=end,
        total_businesses=len(rows),
        active_businesses=statuses.count("active"),
        trial_businesses=statuses.count("trial"),
        expired_or_cancelled=statuses.count("expired") + statuses.count("cancelled"),
        approaching_expiry=sorted(approaching, key=lambda a: a["expires_at"]),
        renewal_success_rate=round(total_pay * 100 / (total_pay + total_fail), 1)
        if total_pay + total_fail
        else None,
        renewal_payments=total_pay,
        renewal_failures=total_fail,
        recorded_revenue_usd=round(
            sum(r.revenue_usd for r in rows if r.revenue_source == "recorded"), 2
        ),
        estimated_revenue_usd=round(
            sum(r.revenue_usd for r in rows if r.revenue_source == "estimated"), 2
        ),
        api_cost_usd=round(sum(r.api_cost_usd for r in rows), 6),
        profitable=sum(1 for r in rows if r.profit_usd > 0),
        at_loss=sum(1 for r in rows if r.profit_usd < 0),
        rows=rows,
        monthly=[
            MonthMoney(
                month=h.month,
                recorded_revenue_usd=round(rev_by_month.get(h.month, 0.0), 2),
                api_cost_usd=h.cost_usd,
            )
            for h in history
        ],
    )


# ---------------------------------------------------------------- 5. plans


class PlanPatchBody(BaseModel):
    label: str | None = Field(default=None, min_length=1, max_length=60)
    monthly_token_allocation: int | None = Field(default=None, ge=0, le=1_000_000_000)


class PlanRow(PlanInfo):
    businesses: int


@router.get("/plans", response_model=list[PlanRow])
async def list_plans(
    db: AsyncSession = Depends(get_db),
    _admin: AuthClaims | None = Depends(require_founder_admin),
) -> list[PlanRow]:
    plans = (await db.execute(select(PlanConfig))).scalars().all()
    counts: dict[str, int] = {}
    for (tier,) in (await db.execute(text("SELECT plan_tier FROM tenants"))).all():
        counts[normalize_tier(tier)] = counts.get(normalize_tier(tier), 0) + 1
    rows = [PlanRow(**_plan_info(p).model_dump(), businesses=counts.get(p.tier, 0)) for p in plans]
    return sorted(rows, key=lambda r: r.price_inr)


@router.patch("/plans/{tier}", response_model=list[PlanRow])
async def patch_plan(
    tier: str,
    body: PlanPatchBody,
    db: AsyncSession = Depends(get_db),
    admin: AuthClaims | None = Depends(require_founder_admin),
) -> list[PlanRow]:
    """Edit a plan's label or default token allocation.

    The allocation applies to businesses moved onto this plan from now on; existing
    businesses keep their own allocation (change it on the business).
    """
    plan = await db.get(PlanConfig, tier)
    if plan is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Plan not found.")
    changes = body.model_dump(exclude_unset=True, exclude_none=True)
    before = {k: getattr(plan, k) for k in changes}
    for k, v in changes.items():
        setattr(plan, k, v)
    plan.updated_at = datetime.now(UTC)
    _audit(
        db, admin, "plan_config_change", None, {"tier": tier, "before": before, "after": changes}
    )
    await db.commit()
    return await list_plans(db=db, _admin=admin)


# ---------------------------------------------------------------- 6. provider keys


class EnvKeyInfo(BaseModel):
    provider: str
    configured: bool
    masked: str | None
    models: list[str]
    in_fallback_order: bool


class KeyOverview(BaseModel):
    platform_keys: list[EnvKeyInfo]
    keys: list[MaskedKey]


class KeyCreate(BaseModel):
    provider: Literal["gemini", "groq", "openrouter"]
    label: str = Field(..., min_length=1, max_length=80)
    environment: Literal["production", "staging", "development"] = "production"
    secret: str = Field(..., min_length=8, max_length=400, repr=False)
    tenant_id: uuid.UUID | None = None
    allowed_models: list[str] = Field(default_factory=list, max_length=20)


class KeyPatch(BaseModel):
    label: str | None = Field(default=None, min_length=1, max_length=80)
    status: Literal["enabled", "disabled"] | None = None
    tenant_id: uuid.UUID | None = None
    unassign: bool = False
    allowed_models: list[str] | None = Field(default=None, max_length=20)


class KeyRotate(BaseModel):
    secret: str = Field(..., min_length=8, max_length=400, repr=False)


def _env_models(provider: str) -> list[str]:
    s = get_settings()
    return {
        "gemini": [s.gemini_fast_model, s.gemini_reasoning_model],
        "groq": [s.groq_fast_model, s.groq_reasoning_model],
        "openrouter": [s.openrouter_fast_model, s.openrouter_reasoning_model],
    }[provider]


@router.get("/keys", response_model=KeyOverview)
async def list_keys(
    db: AsyncSession = Depends(get_db),
    _admin: AuthClaims | None = Depends(require_founder_admin),
) -> KeyOverview:
    settings = get_settings()
    platform = []
    for prov in provider_keys.PROVIDERS:
        secret = provider_keys.env_key_for(prov, settings).strip()
        configured = bool(secret) and not secret.startswith("your-")
        platform.append(
            EnvKeyInfo(
                provider=prov,
                configured=configured,
                masked=provider_keys.mask_key(provider_keys.key_last4(secret))
                if configured
                else None,
                models=sorted(set(_env_models(prov))),
                in_fallback_order=prov in settings.fallback_providers,
            )
        )
    usage = {
        k: (n, tok, cost)
        for k, n, tok, cost in (
            await db.execute(
                text(
                    "SELECT api_key_id, COUNT(*), COALESCE(SUM(prompt_tokens + completion_tokens), 0), "
                    "COALESCE(SUM(cost_usd), 0) FROM usage_events WHERE api_key_id IS NOT NULL GROUP BY 1"
                )
            )
        ).all()
    }
    rows = (
        await db.execute(
            text(
                "SELECT k.id, t.business_name FROM provider_api_keys k LEFT JOIN tenants t ON t.id = k.tenant_id "
                "ORDER BY k.created_at DESC"
            )
        )
    ).all()
    keys = []
    for kid, bname in rows:
        k = await db.get(ProviderApiKey, kid)
        m = _masked(k, bname)  # type: ignore[arg-type]
        n, tok, cost = usage.get(kid, (0, 0, 0))
        m.requests, m.total_tokens, m.cost_usd = _i(n), _i(tok), round(_f(cost), 6)
        keys.append(m)
    return KeyOverview(platform_keys=platform, keys=keys)


async def _check_tenant(db: AsyncSession, tenant_id: uuid.UUID | None) -> None:
    if tenant_id is not None and await db.get(Tenant, tenant_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Business not found.")


async def _commit_key(db: AsyncSession, *, flush_only: bool = False) -> None:
    """Flush/commit key changes, turning unique-constraint hits into clear 409s."""
    try:
        if flush_only:
            await db.flush()
            return
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        msg = str(exc.orig)
        if "fingerprint" in msg:
            raise HTTPException(status.HTTP_409_CONFLICT, "This key is already stored.") from None
        if "uq_provider_api_keys_tenant_provider_enabled" in msg:
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                "This business already has an enabled key for that provider. Disable it first.",
            ) from None
        raise
    provider_keys.invalidate_cache()


@router.post("/keys", response_model=MaskedKey, status_code=201)
async def create_key(
    body: KeyCreate,
    db: AsyncSession = Depends(get_db),
    admin: AuthClaims | None = Depends(require_founder_admin),
) -> MaskedKey:
    """Store a new provider key (encrypted). Environment keys are never touched."""
    await _check_tenant(db, body.tenant_id)
    secret = body.secret.strip()
    key = ProviderApiKey(
        id=uuid.uuid4(),
        provider=body.provider,
        label=body.label,
        environment=body.environment,
        encrypted_key=provider_keys.encrypt_secret(secret),
        key_last4=provider_keys.key_last4(secret),
        fingerprint=provider_keys.fingerprint(secret),
        tenant_id=body.tenant_id,
        allowed_models=[m.strip() for m in body.allowed_models if m.strip()],
        status="enabled",
    )
    db.add(key)
    _audit(
        db,
        admin,
        "api_key_create",
        body.tenant_id,
        {
            "key_id": str(key.id),
            "provider": key.provider,
            "label": key.label,
            "masked": provider_keys.mask_key(key.key_last4),
        },
    )
    await _commit_key(db)
    await db.refresh(key)
    return _masked(key)


@router.patch("/keys/{key_id}", response_model=MaskedKey)
async def patch_key(
    key_id: uuid.UUID,
    body: KeyPatch,
    db: AsyncSession = Depends(get_db),
    admin: AuthClaims | None = Depends(require_founder_admin),
) -> MaskedKey:
    """Enable/disable, (un)assign to a business, rename or limit models. Never changes the secret."""
    key = await db.get(ProviderApiKey, key_id)
    if key is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Key not found.")
    if key.status == "rotated":
        raise HTTPException(status.HTTP_409_CONFLICT, "A rotated key can't be changed.")
    await _check_tenant(db, body.tenant_id)
    before = {
        "status": key.status,
        "tenant_id": str(key.tenant_id) if key.tenant_id else None,
        "label": key.label,
        "allowed_models": list(key.allowed_models or []),
    }
    if body.label is not None:
        key.label = body.label
    if body.status is not None:
        key.status = body.status
    if body.unassign:
        key.tenant_id = None
    elif body.tenant_id is not None:
        key.tenant_id = body.tenant_id
    if body.allowed_models is not None:
        key.allowed_models = [m.strip() for m in body.allowed_models if m.strip()]
    key.updated_at = datetime.now(UTC)
    _audit(
        db,
        admin,
        "api_key_update",
        key.tenant_id,
        {
            "key_id": str(key.id),
            "before": before,
            "after": {
                "status": key.status,
                "tenant_id": str(key.tenant_id) if key.tenant_id else None,
                "label": key.label,
                "allowed_models": list(key.allowed_models or []),
            },
        },
    )
    await _commit_key(db)
    await db.refresh(key)
    return _masked(key)


@router.post("/keys/{key_id}/rotate", response_model=MaskedKey)
async def rotate_key(
    key_id: uuid.UUID,
    body: KeyRotate,
    db: AsyncSession = Depends(get_db),
    admin: AuthClaims | None = Depends(require_founder_admin),
) -> MaskedKey:
    """Replace a key with a new secret: the old row is kept as 'rotated' for the usage history."""
    old = await db.get(ProviderApiKey, key_id)
    if old is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Key not found.")
    if old.status == "rotated":
        raise HTTPException(status.HTTP_409_CONFLICT, "This key was already rotated.")
    secret = body.secret.strip()
    was_enabled = old.status == "enabled"
    old.status = "rotated"
    old.updated_at = datetime.now(UTC)
    await _commit_key(db, flush_only=True)  # free the one-enabled-key slot before the insert
    new = ProviderApiKey(
        id=uuid.uuid4(),
        provider=old.provider,
        label=old.label,
        environment=old.environment,
        encrypted_key=provider_keys.encrypt_secret(secret),
        key_last4=provider_keys.key_last4(secret),
        fingerprint=provider_keys.fingerprint(secret),
        tenant_id=old.tenant_id,
        allowed_models=list(old.allowed_models or []),
        status="enabled" if was_enabled else "disabled",
        rotated_from_id=old.id,
    )
    db.add(new)
    _audit(
        db,
        admin,
        "api_key_rotate",
        old.tenant_id,
        {
            "old_key_id": str(old.id),
            "new_key_id": str(new.id),
            "old_masked": provider_keys.mask_key(old.key_last4),
            "new_masked": provider_keys.mask_key(new.key_last4),
        },
    )
    await _commit_key(db)
    await db.refresh(new)
    return _masked(new)


# ---------------------------------------------------------------- 7. settings (read-only)


class AdminSettings(BaseModel):
    llm_fallback_order: list[str]
    models: dict[str, list[str]]
    max_output_tokens: dict[str, int]
    llm_prices_per_million: dict[str, tuple[float, float]]
    fallback_price_per_million: tuple[float, float]
    embedding_usd_per_million: float
    usd_to_inr_rate: float
    warning_thresholds: list[int]
    quota_period_rule: str
    reservation_rule: str


@router.get("/settings", response_model=AdminSettings)
async def admin_settings(
    _admin: AuthClaims | None = Depends(require_founder_admin),
) -> AdminSettings:
    s = get_settings()
    return AdminSettings(
        llm_fallback_order=s.fallback_providers,
        models={p: _env_models(p) for p in provider_keys.PROVIDERS},
        max_output_tokens={
            "gemini": s.gemini_max_output_tokens,
            "groq": s.groq_max_tokens,
            "openrouter": s.openrouter_max_tokens,
        },
        llm_prices_per_million=pricing.LLM_PRICES_PER_MILLION,
        fallback_price_per_million=pricing.FALLBACK_LLM_PRICE_PER_MILLION,
        embedding_usd_per_million=pricing.EMBEDDING_USD_PER_MILLION_TOKENS,
        usd_to_inr_rate=USD_TO_INR_RATE,
        warning_thresholds=list(WARN_THRESHOLDS),
        quota_period_rule="Billing cycle from Razorpay/Dodo while current, else the UTC calendar month.",
        reservation_rule=(
            "Before each AI call: (input characters / 3) + max output tokens is reserved atomically; "
            "after it, the reservation is replaced by the provider-reported tokens."
        ),
    )
