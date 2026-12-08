"""Public customer accounts for a business's own website (/api/public/{slug}/customers).

Customers register with email + password (plus name and mobile number), log in, and
then request queue tokens. The business's website polls `/tokens` to show the token
number once reception approves it.
"""

from __future__ import annotations

import uuid
from datetime import UTC, date, datetime

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import (
    CustomerClaims,
    create_customer_token,
    hash_password_async,
    require_customer_session,
    verify_dummy_password_async,
    verify_password_async,
)
from app.core.config import get_settings
from app.core.db import get_db
from app.core.models import CustomerAccount, QueueToken, QueueTokenStatus, Tenant
from app.core.phone import normalize_phone
from app.core.rate_limit import extract_client_ip, rate_limiter
from app.services.business_profile import booking_on
from app.services.customers import find_account_by_email, get_customer_account, normalize_email
from app.services.queue import get_queue_snapshot, resolve_active_session, tenant_local_date

customers_router = APIRouter(prefix="/api/public", tags=["public-customers"])

MIN_PASSWORD_LEN = 8


class CustomerRegisterIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    email: str = Field(..., min_length=3, max_length=254)
    password: str = Field(..., min_length=MIN_PASSWORD_LEN, max_length=200)
    phone: str = Field(..., min_length=6, max_length=32)


class CustomerLoginIn(BaseModel):
    email: str = Field(..., min_length=3, max_length=254)
    password: str = Field(..., min_length=1, max_length=200)


class CustomerOut(BaseModel):
    id: uuid.UUID
    name: str
    email: str
    phone: str


class CustomerSessionOut(BaseModel):
    access_token: str
    customer: CustomerOut


class CustomerTokenOut(BaseModel):
    id: uuid.UUID
    status: str
    token_number: int | None = None
    queue_date: date
    session_key: str
    session_label: str
    notes: str | None = None
    people_ahead: int | None = None
    est_wait_minutes: int | None = None
    now_serving_number: int | None = None
    created_at: datetime | None = None


class CustomerTokensOut(BaseModel):
    business_name: str
    tokens: list[CustomerTokenOut]


async def _tenant_by_slug(db: AsyncSession, slug: str) -> Tenant:
    stmt = select(Tenant).where(Tenant.public_slug == slug.strip())
    tenant = (await db.execute(stmt)).scalar_one_or_none()
    if tenant is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Business not found.")
    return tenant


def _limit(request: Request, key: str, limit: int, window: int) -> None:
    ip = extract_client_ip(request, settings=get_settings())
    allowed, _retry = rate_limiter.check(f"{key}:{ip}", limit=limit, window_seconds=window)
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many attempts. Please wait a few minutes and try again.",
        )


def _session(account: CustomerAccount, tenant: Tenant, slug: str) -> CustomerSessionOut:
    token = create_customer_token(customer_id=account.id, tenant_id=tenant.id, slug=slug)
    return CustomerSessionOut(
        access_token=token,
        customer=CustomerOut(
            id=account.id, name=account.name, email=account.email, phone=account.phone
        ),
    )


@customers_router.post(
    "/{slug}/customers/register",
    response_model=CustomerSessionOut,
    status_code=status.HTTP_201_CREATED,
)
async def register_customer(
    slug: str,
    payload: CustomerRegisterIn,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> CustomerSessionOut:
    _limit(request, f"cust_register:{slug}", limit=10, window=3600)
    tenant = await _tenant_by_slug(db, slug)
    if not booking_on(tenant):
        # No accounts for a business that isn't taking bookings on ZeroLeak.
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Online booking isn't enabled for this business.",
        )

    email = normalize_email(payload.email)
    if "@" not in email or email.startswith("@") or email.endswith("@"):
        raise HTTPException(status_code=422, detail="Enter a valid email address.")
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=422, detail="Please enter your name.")
    phone = normalize_phone(payload.phone)
    if phone is None:
        raise HTTPException(status_code=422, detail="Enter a valid 10-digit mobile number.")
    if await find_account_by_email(db, tenant.id, email) is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists. Please log in.",
        )

    account = CustomerAccount(
        id=uuid.uuid4(),
        tenant_id=tenant.id,
        email=email,
        password_hash=await hash_password_async(payload.password),
        name=name,
        phone=phone,
        is_active=True,
        last_login_at=datetime.now(UTC),
    )
    db.add(account)
    await db.flush()
    await db.commit()
    return _session(account, tenant, slug)


@customers_router.post("/{slug}/customers/login", response_model=CustomerSessionOut)
async def login_customer(
    slug: str,
    payload: CustomerLoginIn,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> CustomerSessionOut:
    _limit(request, f"cust_login:{slug}", limit=10, window=300)
    tenant = await _tenant_by_slug(db, slug)
    account = await find_account_by_email(db, tenant.id, payload.email)
    if account is None:
        await verify_dummy_password_async(payload.password)  # equal timing for unknown emails
        ok = False
    else:
        ok = account.is_active and await verify_password_async(payload.password, account.password_hash)
    if not ok or account is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Wrong email or password.",
        )
    account.last_login_at = datetime.now(UTC)
    await db.commit()
    return _session(account, tenant, slug)


@customers_router.get("/{slug}/customers/me", response_model=CustomerOut)
async def get_me(
    slug: str,
    claims: CustomerClaims = Depends(require_customer_session),
    db: AsyncSession = Depends(get_db),
) -> CustomerOut:
    tenant = await _tenant_by_slug(db, slug)
    account = await get_customer_account(db, tenant, claims)
    return CustomerOut(id=account.id, name=account.name, email=account.email, phone=account.phone)


@customers_router.get("/{slug}/customers/tokens", response_model=CustomerTokensOut)
async def list_my_tokens(
    slug: str,
    claims: CustomerClaims = Depends(require_customer_session),
    db: AsyncSession = Depends(get_db),
) -> CustomerTokensOut:
    """The logged-in customer's latest tokens, with live position for today's active ones."""
    tenant = await _tenant_by_slug(db, slug)
    account = await get_customer_account(db, tenant, claims)
    stmt = (
        select(QueueToken)
        .where(
            QueueToken.tenant_id == tenant.id,
            QueueToken.customer_account_id == account.id,
        )
        .order_by(QueueToken.created_at.desc())
        .limit(10)
    )
    rows = list((await db.execute(stmt)).scalars().all())

    today = tenant_local_date(tenant)
    snaps: dict[str, object] = {}
    out: list[CustomerTokenOut] = []
    for row in rows:
        label = resolve_active_session(tenant, row.session_key)["label"]
        ahead: int | None = None
        est: int | None = None
        serving: int | None = None
        live = row.queue_date == today and row.status in (
            QueueTokenStatus.WAITING.value,
            QueueTokenStatus.CALLED.value,
        )
        if live:
            snap = snaps.get(row.session_key)
            if snap is None:
                snap = await get_queue_snapshot(db, tenant, session_key=row.session_key)
                snaps[row.session_key] = snap
            serving = snap.now_serving.token_number if snap.now_serving else None
            if row.status == QueueTokenStatus.CALLED.value:
                ahead, est = 0, 0
            elif row.token_number is not None:
                ahead = sum(
                    1
                    for w in snap.waiting
                    if w.token_number is not None and w.token_number < row.token_number
                )
                if snap.now_serving is not None:
                    ahead += 1
                est = ahead * snap.avg_token_minutes
        out.append(
            CustomerTokenOut(
                id=row.id,
                status=row.status,
                token_number=row.token_number,
                queue_date=row.queue_date,
                session_key=row.session_key,
                session_label=label,
                notes=row.notes,
                people_ahead=ahead,
                est_wait_minutes=est,
                now_serving_number=serving,
                created_at=row.created_at,
            )
        )
    return CustomerTokensOut(business_name=tenant.business_name, tokens=out)
