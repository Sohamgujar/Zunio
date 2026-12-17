"""Hard per-business token quotas, enforced in the backend before every AI call.

How it works
------------
* Each business has one ``tenant_token_quotas`` row per quota period. The period is the
  billing cycle reported by Razorpay/Dodo (``tenants.current_period_start/end``) while it is
  current, otherwise the UTC calendar month. A new period gets a new row, so quotas reset
  automatically when the cycle rolls over.
* The allowance is ``allocated_tokens`` (copied from ``tenants.monthly_token_cap`` when the row
  is created) plus ``adjusted_tokens`` (manual admin adjustments, each one audited in
  ``token_adjustments``).
* Before a call, :func:`reserve` adds an upper-bound estimate of the call's tokens to
  ``reserved_tokens`` with a single conditional ``UPDATE``. Postgres row locking makes that
  atomic, so concurrent requests can never jointly pass the allowance: once
  ``consumed + reserved + estimate`` would exceed it, the call is refused
  (:class:`TokenQuotaExceededError`) and ``blocked_requests`` is incremented.
* After the call, :func:`settle` swaps the reservation for the provider-reported tokens.

A ``monthly_token_cap`` of 0 and the internal founder test account mean "no limit", which
matches how the cap has always behaved.
"""

from __future__ import annotations

import logging
import math
import uuid
from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import AsyncIterator

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from app.core.db import get_engine

logger = logging.getLogger(__name__)

# Characters per token used for the reservation estimate. Real tokenizers average ~4 chars
# per token for English; 3 over-estimates on purpose so the reservation is an upper bound.
CHARS_PER_TOKEN_ESTIMATE = 3

# Warning thresholds shown in the admin console (percent of the allowance).
WARN_THRESHOLDS = (75, 90, 100)


class TokenQuotaExceededError(RuntimeError):
    """The business has no token allowance left for this call. Never retry on another provider."""

    def __init__(self, tenant_id: uuid.UUID, used: int, allowance: int, needed: int) -> None:
        super().__init__(
            f"Token quota reached for business {tenant_id}: {used:,}/{allowance:,} used, "
            f"call needs up to {needed:,}."
        )
        self.tenant_id = tenant_id
        self.used = used
        self.allowance = allowance
        self.needed = needed


@dataclass(slots=True)
class QuotaPeriod:
    start: datetime
    end: datetime


@dataclass(slots=True)
class Reservation:
    tenant_id: uuid.UUID
    period_start: datetime
    estimate: int
    actual: int = 0
    settled: bool = False


@dataclass(slots=True)
class QuotaStatus:
    tenant_id: uuid.UUID
    period_start: datetime
    period_end: datetime
    unlimited: bool
    allocated: int
    adjusted: int
    consumed: int
    reserved: int
    blocked_requests: int

    @property
    def allowance(self) -> int:
        return max(0, self.allocated + self.adjusted)

    @property
    def remaining(self) -> int:
        return max(0, self.allowance - self.consumed - self.reserved)

    @property
    def used_pct(self) -> float | None:
        if self.unlimited or self.allowance == 0:
            return None
        return round((self.consumed + self.reserved) * 100.0 / self.allowance, 1)

    @property
    def warning(self) -> int | None:
        """Highest threshold reached (75, 90 or 100), or None."""
        pct = self.used_pct
        if pct is None:
            return None
        reached = [t for t in WARN_THRESHOLDS if pct >= t]
        return reached[-1] if reached else None

    @property
    def within_quota(self) -> bool:
        return self.unlimited or self.consumed + self.reserved < self.allowance


def estimate_tokens(*texts: str, max_output_tokens: int) -> int:
    """Upper-bound token estimate for one call: input characters / 3 plus the output limit."""
    chars = sum(len(t or "") for t in texts)
    return math.ceil(chars / CHARS_PER_TOKEN_ESTIMATE) + max(0, int(max_output_tokens))


def month_period(now: datetime) -> QuotaPeriod:
    start = now.astimezone(UTC).replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    end = (
        start.replace(year=start.year + 1, month=1)
        if start.month == 12
        else start.replace(month=start.month + 1)
    )
    return QuotaPeriod(start, end)


def period_for(
    current_period_start: datetime | None,
    current_period_end: datetime | None,
    now: datetime | None = None,
) -> QuotaPeriod:
    """The billing cycle while it is current, else the UTC calendar month."""
    now = (now or datetime.now(UTC)).astimezone(UTC)
    if (
        current_period_start is not None
        and current_period_end is not None
        and current_period_start <= now < current_period_end
    ):
        return QuotaPeriod(current_period_start.astimezone(UTC), current_period_end.astimezone(UTC))
    return month_period(now)


_TENANT_SQL = text(
    """
    SELECT monthly_token_cap, billing_subscription_id, current_period_start, current_period_end
    FROM tenants WHERE id = :tid
    """
)

# A new period row starts from the tokens already recorded in usage_events for that period,
# so the first rollout (and any usage recorded before the row existed) is counted, not lost.
_ENSURE_SQL = text(
    """
    INSERT INTO tenant_token_quotas (tenant_id, period_start, period_end, allocated_tokens,
                                     consumed_tokens)
    SELECT :tid, :ps, :pe, :alloc,
           COALESCE((SELECT SUM(prompt_tokens + completion_tokens) FROM usage_events
                     WHERE tenant_id = :tid AND created_at >= :ps AND created_at < :pe
                       AND kind IN ('llm', 'ingestion') AND success), 0)
    ON CONFLICT (tenant_id, period_start) DO NOTHING
    """
)

_RESERVE_SQL = text(
    """
    UPDATE tenant_token_quotas
    SET reserved_tokens = reserved_tokens + :est, updated_at = NOW()
    WHERE tenant_id = :tid AND period_start = :ps
      AND consumed_tokens + reserved_tokens + :est <= allocated_tokens + adjusted_tokens
    RETURNING consumed_tokens, reserved_tokens
    """
)

_BLOCK_SQL = text(
    """
    UPDATE tenant_token_quotas
    SET blocked_requests = blocked_requests + 1, updated_at = NOW()
    WHERE tenant_id = :tid AND period_start = :ps
    RETURNING consumed_tokens + reserved_tokens, allocated_tokens + adjusted_tokens
    """
)

_SETTLE_SQL = text(
    """
    UPDATE tenant_token_quotas
    SET reserved_tokens = GREATEST(reserved_tokens - :est, 0),
        consumed_tokens = consumed_tokens + :actual,
        updated_at = NOW()
    WHERE tenant_id = :tid AND period_start = :ps
    """
)

_STATUS_SQL = text(
    """
    SELECT period_end, allocated_tokens, adjusted_tokens, consumed_tokens, reserved_tokens,
           blocked_requests
    FROM tenant_token_quotas WHERE tenant_id = :tid AND period_start = :ps
    """
)


def _is_unlimited(cap: int | None, subscription_id: str | None) -> bool:
    from app.services.billing import FOUNDER_UNLIMITED_SUBSCRIPTION_ID

    return subscription_id == FOUNDER_UNLIMITED_SUBSCRIPTION_ID or int(cap or 0) <= 0


async def _load(conn: AsyncConnection, tenant_id: uuid.UUID, now: datetime | None):
    row = (await conn.execute(_TENANT_SQL, {"tid": tenant_id})).first()
    if row is None:
        return None
    cap, sub_id, cps, cpe = row
    period = period_for(cps, cpe, now)
    unlimited = _is_unlimited(cap, sub_id)
    await conn.execute(
        _ENSURE_SQL,
        {"tid": tenant_id, "ps": period.start, "pe": period.end, "alloc": max(0, int(cap or 0))},
    )
    return period, unlimited


async def get_status(
    tenant_id: uuid.UUID, *, conn: AsyncConnection | None = None, now: datetime | None = None
) -> QuotaStatus | None:
    """Current-period quota for one business (creates the period row if missing)."""
    if conn is None:
        async with get_engine().begin() as own:
            return await get_status(tenant_id, conn=own, now=now)
    loaded = await _load(conn, tenant_id, now)
    if loaded is None:
        return None
    period, unlimited = loaded
    pe, alloc, adj, consumed, reserved, blocked = (
        await conn.execute(_STATUS_SQL, {"tid": tenant_id, "ps": period.start})
    ).one()
    return QuotaStatus(
        tenant_id=tenant_id,
        period_start=period.start,
        period_end=pe,
        unlimited=unlimited,
        allocated=int(alloc),
        adjusted=int(adj),
        consumed=int(consumed),
        reserved=int(reserved),
        blocked_requests=int(blocked),
    )


async def reserve(
    tenant_id: uuid.UUID, estimate: int, *, now: datetime | None = None
) -> Reservation | None:
    """Atomically reserve ``estimate`` tokens. Returns None for unlimited businesses.

    Raises TokenQuotaExceededError when the reservation would pass the allowance.
    """
    estimate = max(1, int(estimate))
    async with get_engine().begin() as conn:
        loaded = await _load(conn, tenant_id, now)
        if loaded is None:
            return None
        period, unlimited = loaded
        if unlimited:
            return None
        ok = (
            await conn.execute(
                _RESERVE_SQL, {"tid": tenant_id, "ps": period.start, "est": estimate}
            )
        ).first()
        if ok is not None:
            return Reservation(tenant_id=tenant_id, period_start=period.start, estimate=estimate)
        used, allowance = (
            await conn.execute(_BLOCK_SQL, {"tid": tenant_id, "ps": period.start})
        ).one()
    logger.warning(
        "Blocked AI call for business %s: %s/%s tokens used, needs up to %s",
        tenant_id,
        used,
        allowance,
        estimate,
    )
    raise TokenQuotaExceededError(tenant_id, int(used), int(allowance), estimate)


async def settle(reservation: Reservation | None, actual_tokens: int) -> None:
    """Replace the reservation with the provider-reported token count. Never raises."""
    if reservation is None or reservation.settled:
        return
    reservation.settled = True
    try:
        async with get_engine().begin() as conn:
            await conn.execute(
                _SETTLE_SQL,
                {
                    "tid": reservation.tenant_id,
                    "ps": reservation.period_start,
                    "est": reservation.estimate,
                    "actual": max(0, int(actual_tokens)),
                },
            )
        if actual_tokens > reservation.estimate:
            logger.warning(
                "Call for business %s used %s tokens, above its %s-token reservation",
                reservation.tenant_id,
                actual_tokens,
                reservation.estimate,
            )
    except Exception:  # noqa: BLE001 - a settle failure must not break the reply
        logger.error(
            "Failed to settle token reservation for %s", reservation.tenant_id, exc_info=True
        )


@asynccontextmanager
async def token_reservation(estimate: int) -> AsyncIterator[Reservation | None]:
    """Reserve for the business in the current usage context; settle on exit.

    Set ``reservation.actual`` to the provider-reported total before leaving the block.
    Calls made outside any business context (no tenant) are not metered.
    """
    from app.services.usage import current_tenant_id

    tenant_id = current_tenant_id()
    if tenant_id is None:
        yield None
        return
    res = await reserve(tenant_id, estimate)
    try:
        yield res
    finally:
        await settle(res, res.actual if res else 0)


_ADJUST_SQL = text(
    """
    UPDATE tenant_token_quotas
    SET adjusted_tokens = adjusted_tokens + :delta, updated_at = NOW()
    WHERE tenant_id = :tid AND period_start = :ps
      AND allocated_tokens + adjusted_tokens + :delta >= 0
    RETURNING allocated_tokens + adjusted_tokens
    """
)

_ALLOCATE_SQL = text(
    """
    UPDATE tenant_token_quotas
    SET allocated_tokens = :alloc, updated_at = NOW()
    WHERE tenant_id = :tid AND period_start = :ps
    RETURNING allocated_tokens - :alloc
    """
)

_ADJUSTMENT_LOG_SQL = text(
    """
    INSERT INTO token_adjustments (tenant_id, period_start, kind, delta_tokens, reason, admin_email)
    VALUES (:tid, :ps, :kind, :delta, :reason, :admin)
    """
)


class QuotaAdjustmentError(ValueError):
    """The adjustment would take the allowance below zero."""


async def adjust_quota(
    tenant_id: uuid.UUID, delta: int, *, reason: str, admin_email: str, now: datetime | None = None
) -> QuotaStatus:
    """Add (or remove) tokens for the current period only, and log it. Atomic."""
    async with get_engine().begin() as conn:
        status = await get_status(tenant_id, conn=conn, now=now)
        if status is None:
            raise LookupError("Business not found.")
        row = (
            await conn.execute(
                _ADJUST_SQL, {"tid": tenant_id, "ps": status.period_start, "delta": int(delta)}
            )
        ).first()
        if row is None:
            raise QuotaAdjustmentError("The allowance can't go below zero.")
        await conn.execute(
            _ADJUSTMENT_LOG_SQL,
            {
                "tid": tenant_id,
                "ps": status.period_start,
                "kind": "manual",
                "delta": int(delta),
                "reason": reason[:500],
                "admin": admin_email,
            },
        )
        return await get_status(tenant_id, conn=conn, now=now)  # type: ignore[return-value]


async def sync_allocation(
    tenant_id: uuid.UUID,
    old_cap: int,
    new_cap: int,
    *,
    kind: str,
    reason: str,
    admin_email: str,
    now: datetime | None = None,
) -> None:
    """Apply a changed monthly_token_cap to the current period and log the change."""
    if int(old_cap) == int(new_cap):
        return
    async with get_engine().begin() as conn:
        status = await get_status(tenant_id, conn=conn, now=now)
        if status is None:
            return
        await conn.execute(
            _ALLOCATE_SQL,
            {"tid": tenant_id, "ps": status.period_start, "alloc": max(0, int(new_cap))},
        )
        await conn.execute(
            _ADJUSTMENT_LOG_SQL,
            {
                "tid": tenant_id,
                "ps": status.period_start,
                "kind": kind,
                "delta": int(new_cap) - int(old_cap),
                "reason": reason[:500],
                "admin": admin_email,
            },
        )


async def record_block(tenant_id: uuid.UUID, *, now: datetime | None = None) -> None:
    """Count a request refused by a pre-check (before any reservation). Never raises."""
    try:
        async with get_engine().begin() as conn:
            loaded = await _load(conn, tenant_id, now)
            if loaded is not None:
                await conn.execute(_BLOCK_SQL, {"tid": tenant_id, "ps": loaded[0].start})
    except Exception:  # noqa: BLE001 - a counter must not turn a 429 into a 500
        logger.warning("Could not count a blocked request for %s", tenant_id, exc_info=True)
