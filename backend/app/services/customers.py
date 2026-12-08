"""Customer accounts: a business's website visitors who log in before requesting a token."""

from __future__ import annotations

import uuid

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CustomerClaims
from app.core.models import CustomerAccount, Tenant


def normalize_email(email: str) -> str:
    return email.strip().lower()


def login_required(tenant: Tenant) -> bool:
    return bool(getattr(tenant, "require_customer_login", False))


async def get_customer_account(
    db: AsyncSession, tenant: Tenant, claims: CustomerClaims
) -> CustomerAccount:
    """Load the logged-in customer for this tenant, or 401 if the account is gone/disabled."""
    if claims.tenant_id != tenant.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This login belongs to a different business.",
        )
    stmt = select(CustomerAccount).where(
        CustomerAccount.id == claims.customer_id,
        CustomerAccount.tenant_id == tenant.id,
    )
    account = (await db.execute(stmt)).scalar_one_or_none()
    if account is None or not account.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Your account was not found. Please log in again.",
        )
    return account


async def find_account_by_email(
    db: AsyncSession, tenant_id: uuid.UUID, email: str
) -> CustomerAccount | None:
    stmt = select(CustomerAccount).where(
        CustomerAccount.tenant_id == tenant_id,
        CustomerAccount.email == normalize_email(email),
    )
    return (await db.execute(stmt)).scalar_one_or_none()
