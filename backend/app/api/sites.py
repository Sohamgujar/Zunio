"""Connect a business's own website to ZeroLeak ("Connect with ZeroLeak").

Flow:
1. The business pastes ZeroLeak's widget.js on its site and opens the site with
   ?zeroleak=connect. The widget calls POST /api/public/sites/connect-start from that page;
   the browser's Origin header names the site, and we hand back a signed, 30-minute
   connect link.
2. The connect link opens ZeroLeak's /connect page. The owner logs in (or registers the
   business first) and clicks Allow: POST /api/sites/{tenant_id}/connect.
3. From then on the widget on that site looks itself up (GET /api/public/sites/lookup) and
   shows that business's chat and token buttons. Chat and tokens run on ZeroLeak.
4. Running tokens/chat inside the site's own pages needs `integrated`, which only the
   ZeroLeak team can switch on (PATCH /api/admin/sites/{id}).
"""

from __future__ import annotations

import json
import uuid
from datetime import UTC, datetime
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import (
    AuthClaims,
    create_site_connect_token,
    decode_site_connect_token,
    require_founder_admin,
    require_tenant_owner,
)
from app.core.config import get_settings
from app.core.db import get_db
from app.core.models import AdminAuditLog, ConnectedSite, Tenant
from app.core.rate_limit import extract_client_ip, rate_limiter
from app.services.business_profile import booking_on
from app.services.sites import integrated_origins, normalize_origin, same_origin_url

public_sites_router = APIRouter(prefix="/api/public/sites", tags=["public-sites"])
sites_router = APIRouter(prefix="/api/sites", tags=["sites"])
admin_sites_router = APIRouter(prefix="/api/admin/sites", tags=["admin-sites"])

TAKEN_DETAIL = (
    "This website is already connected to another ZeroLeak business. "
    "If it's yours, contact the ZeroLeak team and we'll sort it out."
)


class SiteOut(BaseModel):
    id: uuid.UUID
    origin: str
    integrated: bool
    connected_by: str | None
    created_at: datetime | None
    integrated_at: datetime | None


class SiteListOut(BaseModel):
    sites: list[SiteOut]
    widget_src: str


class SiteLookupOut(BaseModel):
    connected: bool
    business_name: str | None = None
    slug: str | None = None
    booking_enabled: bool = False
    booking_mode: str | None = None
    integrated: bool = False
    chat_url: str | None = None
    token_url: str | None = None


class ConnectStartOut(BaseModel):
    connect_url: str


class ConnectPreviewOut(BaseModel):
    origin: str
    return_url: str
    taken: bool
    connected_business_name: str | None = None


class ConnectIn(BaseModel):
    connect_token: str


class ConnectOut(BaseModel):
    site: SiteOut
    redirect_url: str
    already_connected: bool


class AdminSiteOut(SiteOut):
    tenant_id: uuid.UUID
    business_name: str
    public_slug: str | None


class AdminSitePatch(BaseModel):
    integrated: bool


def _site_out(site: ConnectedSite) -> SiteOut:
    return SiteOut(
        id=site.id,
        origin=site.origin,
        integrated=bool(site.integrated),
        connected_by=site.connected_by,
        created_at=site.created_at,
        integrated_at=site.integrated_at,
    )


def _web_base() -> str:
    return get_settings().web_base_url.rstrip("/")


def _limit(request: Request, key: str, limit: int, window: int) -> None:
    ip = extract_client_ip(request, settings=get_settings())
    allowed, _retry = rate_limiter.check(f"{key}:{ip}", limit=limit, window_seconds=window)
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many attempts. Please wait a few minutes and try again.",
        )


async def _site_by_origin(db: AsyncSession, origin: str) -> ConnectedSite | None:
    stmt = select(ConnectedSite).where(ConnectedSite.origin == origin)
    return (await db.execute(stmt)).scalar_one_or_none()


def _with_param(url: str, key: str, value: str) -> str:
    parts = urlsplit(url)
    query = [(k, v) for k, v in parse_qsl(parts.query, keep_blank_values=True) if k != key]
    query.append((key, value))
    return urlunsplit(parts._replace(query=urlencode(query)))


def _decode_connect(token: str):
    try:
        claims = decode_site_connect_token(token)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This connect link has expired. Open your website and click Connect again.",
        ) from exc
    origin = normalize_origin(claims.origin)
    if origin is None or origin != claims.origin or not same_origin_url(claims.return_url, origin):
        raise HTTPException(status_code=400, detail="This connect link is not valid.")
    return claims


# --------------------------------------------------------------------- public


@public_sites_router.get("/lookup", response_model=SiteLookupOut)
async def lookup_site(
    response: Response,
    request: Request,
    origin: str | None = Query(default=None, max_length=300),
    db: AsyncSession = Depends(get_db),
) -> SiteLookupOut:
    """Which business (if any) is connected to this website. Public, read-only."""
    norm = normalize_origin(origin or request.headers.get("origin"))
    response.headers["Cache-Control"] = "public, max-age=60"
    if norm is None:
        return SiteLookupOut(connected=False)
    site = await _site_by_origin(db, norm)
    if site is None:
        return SiteLookupOut(connected=False)
    tenant = await db.get(Tenant, site.tenant_id)
    if tenant is None or getattr(tenant, "is_suspended", False) or not tenant.public_slug:
        return SiteLookupOut(connected=False)
    base, slug = _web_base(), tenant.public_slug
    enabled = booking_on(tenant)
    return SiteLookupOut(
        connected=True,
        business_name=tenant.business_name,
        slug=slug,
        booking_enabled=enabled,
        booking_mode=str(getattr(tenant, "booking_mode", "") or "") or None,
        integrated=bool(site.integrated),
        chat_url=f"{base}/b/{slug}?mode=chat",
        token_url=f"{base}/q/{slug}" if enabled else None,
    )


@public_sites_router.post("/connect-start", response_model=ConnectStartOut)
async def connect_start(request: Request) -> ConnectStartOut:
    """Start connecting the website this request comes from (called by widget.js).

    The body may be sent as text/plain so the browser makes a simple request (no preflight).
    """
    _limit(request, "site_connect_start", limit=20, window=3600)
    origin = normalize_origin(request.headers.get("origin"))
    if origin is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Open your website (https) and click Connect from there.",
        )
    try:
        body = json.loads((await request.body()) or b"{}")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Invalid request.") from exc
    return_url = str(body.get("return_url") or "").strip()[:2000] if isinstance(body, dict) else ""
    if not same_origin_url(return_url, origin):
        return_url = f"{origin}/"
    token = create_site_connect_token(origin=origin, return_url=return_url)
    return ConnectStartOut(connect_url=f"{_web_base()}/connect?{urlencode({'t': token})}")


@public_sites_router.get("/connect-preview", response_model=ConnectPreviewOut)
async def connect_preview(
    t: str = Query(..., max_length=4000),
    db: AsyncSession = Depends(get_db),
) -> ConnectPreviewOut:
    claims = _decode_connect(t)
    site = await _site_by_origin(db, claims.origin)
    name = None
    if site is not None:
        tenant = await db.get(Tenant, site.tenant_id)
        name = tenant.business_name if tenant is not None else None
    return ConnectPreviewOut(
        origin=claims.origin,
        return_url=claims.return_url,
        taken=site is not None,
        connected_business_name=name,
    )


# ---------------------------------------------------------------- business owner


@sites_router.get("/{tenant_id}", response_model=SiteListOut)
async def list_sites(
    tenant_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _claims: AuthClaims | None = Depends(require_tenant_owner),
) -> SiteListOut:
    stmt = (
        select(ConnectedSite)
        .where(ConnectedSite.tenant_id == tenant_id)
        .order_by(ConnectedSite.created_at)
    )
    sites = (await db.execute(stmt)).scalars().all()
    return SiteListOut(sites=[_site_out(s) for s in sites], widget_src=f"{_web_base()}/widget.js")


@sites_router.post("/{tenant_id}/connect", response_model=ConnectOut)
async def connect_site(
    tenant_id: uuid.UUID,
    body: ConnectIn,
    db: AsyncSession = Depends(get_db),
    claims: AuthClaims | None = Depends(require_tenant_owner),
) -> ConnectOut:
    connect = _decode_connect(body.connect_token)
    tenant = await db.get(Tenant, tenant_id)
    if tenant is None:
        raise HTTPException(status_code=404, detail="Business not found.")
    redirect_url = _with_param(connect.return_url, "zeroleak", "connected")
    existing = await _site_by_origin(db, connect.origin)
    if existing is not None:
        if existing.tenant_id != tenant_id:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=TAKEN_DETAIL)
        return ConnectOut(site=_site_out(existing), redirect_url=redirect_url, already_connected=True)
    site = ConnectedSite(
        tenant_id=tenant_id,
        origin=connect.origin,
        integrated=False,
        connected_by=(claims.email if claims is not None else None),
        created_at=datetime.now(UTC),
    )
    db.add(site)
    await db.commit()
    return ConnectOut(site=_site_out(site), redirect_url=redirect_url, already_connected=False)


@sites_router.delete("/{tenant_id}/{site_id}", status_code=status.HTTP_204_NO_CONTENT)
async def disconnect_site(
    tenant_id: uuid.UUID,
    site_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _claims: AuthClaims | None = Depends(require_tenant_owner),
) -> Response:
    site = await db.get(ConnectedSite, site_id)
    if site is None or site.tenant_id != tenant_id:
        raise HTTPException(status_code=404, detail="Website not found.")
    was_integrated = bool(site.integrated)
    await db.delete(site)
    await db.commit()
    if was_integrated:
        integrated_origins.invalidate()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ------------------------------------------------------------------ ZeroLeak team


@admin_sites_router.get("", response_model=list[AdminSiteOut])
async def admin_list_sites(
    tenant_id: uuid.UUID | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
    _admin: AuthClaims | None = Depends(require_founder_admin),
) -> list[AdminSiteOut]:
    stmt = select(ConnectedSite, Tenant).join(Tenant, Tenant.id == ConnectedSite.tenant_id)
    if tenant_id is not None:
        stmt = stmt.where(ConnectedSite.tenant_id == tenant_id)
    rows = (await db.execute(stmt.order_by(ConnectedSite.created_at.desc()))).all()
    return [
        AdminSiteOut(
            **_site_out(site).model_dump(),
            tenant_id=tenant.id,
            business_name=tenant.business_name,
            public_slug=tenant.public_slug,
        )
        for site, tenant in rows
    ]


@admin_sites_router.patch("/{site_id}", response_model=SiteOut)
async def admin_set_integrated(
    site_id: uuid.UUID,
    body: AdminSitePatch,
    db: AsyncSession = Depends(get_db),
    admin: AuthClaims | None = Depends(require_founder_admin),
) -> SiteOut:
    site = await db.get(ConnectedSite, site_id)
    if site is None:
        raise HTTPException(status_code=404, detail="Website not found.")
    site.integrated = body.integrated
    site.integrated_at = datetime.now(UTC) if body.integrated else None
    db.add(
        AdminAuditLog(
            admin_email=admin.email if admin is not None else "founder-secret",
            action="site_integration_on" if body.integrated else "site_integration_off",
            tenant_id=site.tenant_id,
            details={"origin": site.origin},
        )
    )
    await db.commit()
    integrated_origins.invalidate()
    return _site_out(site)
