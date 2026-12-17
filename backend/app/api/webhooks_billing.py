"""Razorpay Subscriptions & Dodo Payments Webhook + Plan Selection endpoints (Task 4.2)."""

from __future__ import annotations

import json
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any, Literal

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.db import get_db
from app.core.models import PlanStatus, Tenant
from app.core.auth import AuthClaims, require_tenant_owner
from app.services.billing import (
    ADDON_PACK,
    PLAN_CATALOG,
    normalize_tier,
    price_hint,
    BillingDetails,
    apply_billing_event,
    verify_dodo_signature,
    verify_razorpay_signature,
)

router = APIRouter(tags=["billing"])


def _from_unix(value: Any) -> datetime | None:
    try:
        return datetime.fromtimestamp(int(value), tz=UTC) if value else None
    except (TypeError, ValueError, OverflowError):
        return None


def _from_iso(value: Any) -> datetime | None:
    if not isinstance(value, str) or not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)


def _int_or_none(value: Any) -> int | None:
    try:
        return int(value) if value is not None else None
    except (TypeError, ValueError):
        return None


def razorpay_details(payload: dict[str, Any], event_type: str) -> BillingDetails:
    """Billing cycle from the subscription entity; amount from the payment entity (paise)."""
    body = payload.get("payload") or {}
    sub = (body.get("subscription") or {}).get("entity") or {}
    pay = (body.get("payment") or {}).get("entity") or {}
    is_payment = event_type == "subscription.charged" and bool(pay)
    return BillingDetails(
        amount_minor=_int_or_none(pay.get("amount")) if is_payment else None,
        currency=pay.get("currency") if is_payment else None,
        period_start=_from_unix(sub.get("current_start")),
        period_end=_from_unix(sub.get("current_end")),
        is_payment=is_payment,
    )


def dodo_details(data: dict[str, Any], event_type: str) -> BillingDetails:
    """Billing cycle from previous/next billing dates; amount from a succeeded payment."""
    is_payment = event_type == "payment.succeeded"
    return BillingDetails(
        amount_minor=_int_or_none(data.get("total_amount")) if is_payment else None,
        currency=data.get("currency") if is_payment else None,
        period_start=_from_iso(data.get("previous_billing_date")),
        period_end=_from_iso(data.get("next_billing_date")),
        is_payment=is_payment,
    )


class SelectPlanRequest(BaseModel):
    provider: Literal["razorpay", "dodo"]
    plan_tier: Literal["starter", "growth", "business", "pro"]


class SelectPlanResponse(BaseModel):
    tenant_id: uuid.UUID
    billing_provider: str
    plan_tier: str
    plan_status: PlanStatus
    trial_ends_at: datetime | None = None
    checkout_hint: str


@router.get("/api/billing/plans")
async def get_billing_plans() -> dict[str, Any]:
    return {"plans": PLAN_CATALOG}


_TIER_RANK: dict[str, int] = {"starter": 0, "growth": 1, "business": 2}


@router.post("/api/billing/tenants/{tenant_id}/select-plan", response_model=SelectPlanResponse)
async def select_tenant_plan(
    tenant_id: uuid.UUID,
    payload: SelectPlanRequest,
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
    _claims: AuthClaims | None = Depends(require_tenant_owner),
) -> SelectPlanResponse:
    res = await db.execute(select(Tenant).where(Tenant.id == tenant_id))
    tenant = res.scalar_one_or_none()
    if tenant is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenant not found.")

    if tenant.plan_status in {PlanStatus.EXPIRED, PlanStatus.CANCELLED, PlanStatus.PAST_DUE}:
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail="Your trial or subscription is inactive. Complete payment or contact support to reactivate.",
        )

    requested_tier = normalize_tier(payload.plan_tier)
    current_tier = normalize_tier(tenant.plan_tier)
    is_admin = _claims is not None and _claims.role == "admin"

    if is_admin or requested_tier == "starter":
        tenant.plan_tier = requested_tier
    elif (
        tenant.plan_status == PlanStatus.ACTIVE
        and _TIER_RANK.get(requested_tier, 0) <= _TIER_RANK.get(current_tier, 0)
    ):
        tenant.plan_tier = requested_tier

    tenant.billing_provider = payload.provider
    if tenant.plan_status == PlanStatus.TRIAL and tenant.trial_ends_at is None:
        tenant.trial_ends_at = datetime.now(UTC) + timedelta(days=7)

    await db.commit()

    hint = price_hint(
        payload.provider,
        billing_live=settings.billing_live,
        requested_tier=requested_tier,
    )
    return SelectPlanResponse(
        tenant_id=tenant.id,
        billing_provider=tenant.billing_provider,
        plan_tier=tenant.plan_tier,
        plan_status=tenant.plan_status,
        trial_ends_at=tenant.trial_ends_at,
        checkout_hint=hint,
    )


class AddonResponse(BaseModel):
    tenant_id: uuid.UUID
    replies: int
    price_inr: int
    price_usd: int
    checkout_hint: str


@router.post("/api/billing/tenants/{tenant_id}/addon", response_model=AddonResponse)
async def buy_reply_addon(
    tenant_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _claims: AuthClaims | None = Depends(require_tenant_owner),
) -> AddonResponse:
    """Checkout hint for the +1,000 replies pack (credited on payment confirmation or by an admin)."""
    res = await db.execute(select(Tenant).where(Tenant.id == tenant_id))
    if res.scalar_one_or_none() is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenant not found.")
    return AddonResponse(
        tenant_id=tenant_id,
        replies=ADDON_PACK["replies"],
        price_inr=ADDON_PACK["inr"],
        price_usd=ADDON_PACK["usd"],
        checkout_hint=(
            f"+{ADDON_PACK['replies']:,} AI replies for ₹{ADDON_PACK['inr']} / ${ADDON_PACK['usd']}, "
            "valid until the end of this month. Contact support to activate."
        ),
    )


@router.post("/api/webhooks/razorpay")
async def razorpay_webhook(
    request: Request,
    x_razorpay_signature: str | None = Header(default=None, alias="X-Razorpay-Signature"),
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    raw_body = await request.body()
    if not verify_razorpay_signature(raw_body, x_razorpay_signature, settings.razorpay_webhook_secret):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid X-Razorpay-Signature.",
        )

    try:
        payload = json.loads(raw_body.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Malformed JSON payload.",
        ) from exc

    event_type = str(payload.get("event") or "")
    sub_entity = (
        ((payload.get("payload") or {}).get("subscription") or {}).get("entity") or {}
    )
    notes = sub_entity.get("notes") or {}

    result = await apply_billing_event(
        db,
        provider="razorpay",
        event_type=event_type,
        tenant_id_str=notes.get("tenant_id"),
        subscription_id=sub_entity.get("id"),
        customer_id=sub_entity.get("customer_id"),
        plan_tier=normalize_tier(notes["plan_tier"]) if notes.get("plan_tier") else None,
        details=razorpay_details(payload, event_type),
    )
    return {
        "status": "processed" if result.matched else "ignored",
        "provider": result.provider,
        "event": result.event_type,
        "tenant_id": str(result.tenant_id) if result.tenant_id else None,
        "plan_status": result.new_status.value if result.new_status else None,
        "billing_active": result.billing_active,
    }


@router.post("/api/webhooks/dodo")
async def dodo_webhook(
    request: Request,
    webhook_signature: str | None = Header(default=None, alias="webhook-signature"),
    x_dodo_signature: str | None = Header(default=None, alias="X-Dodo-Signature"),
    webhook_id: str | None = Header(default=None, alias="webhook-id"),
    webhook_timestamp: str | None = Header(default=None, alias="webhook-timestamp"),
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    raw_body = await request.body()
    signature = webhook_signature or x_dodo_signature
    if not verify_dodo_signature(
        raw_body,
        signature,
        settings.dodo_webhook_secret,
        webhook_id=webhook_id,
        webhook_timestamp=webhook_timestamp,
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid Dodo webhook signature.",
        )

    try:
        payload = json.loads(raw_body.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Malformed JSON payload.",
        ) from exc

    event_type = str(payload.get("type") or payload.get("event") or "")
    data = payload.get("data") or {}
    metadata = data.get("metadata") or {}

    result = await apply_billing_event(
        db,
        provider="dodo",
        event_type=event_type,
        tenant_id_str=metadata.get("tenant_id"),
        subscription_id=data.get("subscription_id") or data.get("id"),
        customer_id=(data.get("customer") or {}).get("customer_id") or data.get("customer_id"),
        plan_tier=normalize_tier(metadata["plan_tier"]) if metadata.get("plan_tier") else None,
        details=dodo_details(data, event_type),
    )
    return {
        "status": "processed" if result.matched else "ignored",
        "provider": result.provider,
        "event": result.event_type,
        "tenant_id": str(result.tenant_id) if result.tenant_id else None,
        "plan_status": result.new_status.value if result.new_status else None,
        "billing_active": result.billing_active,
    }
