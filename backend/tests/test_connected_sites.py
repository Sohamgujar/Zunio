"""Connect with ZeroLeak: a business connects its own website, the widget finds it, and
only sites the ZeroLeak team marks "integrated" may call the public APIs themselves."""

from __future__ import annotations

import json
import os
import sys
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlsplit

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://test:test@localhost:5432/test")
os.environ.setdefault("SECRET_KEY", "test-secret-key-at-least-32-chars-long")
os.environ.setdefault("CRON_SECRET", "test-cron-secret")

from app.core.auth import (
    AuthClaims,
    create_site_connect_token,
    decode_site_connect_token,
    require_founder_admin,
    require_tenant_owner,
)
from app.core.db import get_db
from app.core.models import AdminAuditLog, AutomationMode, ConnectedSite, PlanStatus, Tenant
from app.main import create_app
from app.services.sites import normalize_origin, same_origin_url


class _Result:
    def __init__(self, items: list[Any]) -> None:
        self._items = items

    def scalar_one_or_none(self) -> Any:
        return self._items[0] if self._items else None

    def scalars(self) -> _Result:
        return self

    def all(self) -> list[Any]:
        return list(self._items)


class _DB:
    def __init__(self, tenants: list[Tenant]) -> None:
        self.tenants = {t.id: t for t in tenants}
        self.sites: list[ConnectedSite] = []
        self.audit: list[AdminAuditLog] = []

    def add(self, obj: object) -> None:
        if isinstance(obj, ConnectedSite):
            obj.id = obj.id or uuid.uuid4()
            obj.created_at = obj.created_at or datetime.now(UTC)
            self.sites.append(obj)
        elif isinstance(obj, AdminAuditLog):
            self.audit.append(obj)

    async def get(self, model: Any, key: Any) -> Any:
        if model is Tenant:
            return self.tenants.get(key)
        if model is ConnectedSite:
            return next((s for s in self.sites if s.id == key), None)
        return None

    async def delete(self, obj: object) -> None:
        self.sites = [s for s in self.sites if s is not obj]

    async def commit(self) -> None:
        return None

    async def execute(self, stmt: Any) -> _Result:
        sql = str(stmt)
        params = stmt.compile().params
        origin = next((v for k, v in params.items() if k.startswith("origin")), None)
        tid = next((v for k, v in params.items() if k.startswith("tenant_id")), None)
        rows = [
            s
            for s in self.sites
            if (origin is None or s.origin == origin) and (tid is None or s.tenant_id == tid)
        ]
        if "JOIN tenants" in sql:
            return _Result([(s, self.tenants[s.tenant_id]) for s in rows])
        return _Result(rows)


def _biz(slug: str, name: str) -> Tenant:
    return Tenant(
        id=uuid.uuid4(),
        business_name=name,
        business_category="gaming",
        timezone="Asia/Kolkata",
        owner_name="Owner",
        owner_email=f"{slug}@example.com",
        owner_whatsapp_phone="+919820012345",
        public_slug=slug,
        working_hours={},
        automation_mode=AutomationMode.AUTOPILOT,
        plan_status=PlanStatus.ACTIVE,
        booking_mode="token_queue",
        booking_enabled=True,
        is_suspended=False,
    )


def _client(db: _DB, owner: Tenant) -> TestClient:
    app = create_app()
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[require_tenant_owner] = lambda: AuthClaims(
        sub=owner.owner_email, email=owner.owner_email, tenant_id=owner.id, iat=0, exp=9_999_999_999
    )
    app.dependency_overrides[require_founder_admin] = lambda: None
    return TestClient(app)


SITE = "https://ludus.example"


def _start(client: TestClient, origin: str = SITE, page: str = f"{SITE}/book?zeroleak=connect") -> str:
    res = client.post(
        "/api/public/sites/connect-start",
        content=json.dumps({"return_url": page}),
        headers={"Origin": origin, "Content-Type": "text/plain"},
    )
    assert res.status_code == 200, res.text
    assert res.headers.get("access-control-allow-origin") == origin
    return parse_qs(urlsplit(res.json()["connect_url"]).query)["t"][0]


def test_normalize_origin() -> None:
    assert normalize_origin("https://Ludus.Example/book?x=1") == "https://ludus.example"
    assert normalize_origin("ludus.example") == "https://ludus.example"
    assert normalize_origin("https://ludus.example:443") == "https://ludus.example"
    assert normalize_origin("https://ludus.example:8443") == "https://ludus.example:8443"
    assert normalize_origin("http://ludus.example") is None  # public sites need https
    assert normalize_origin("http://localhost:5500") == "http://localhost:5500"
    assert normalize_origin("https://10.0.0.5") is None
    assert normalize_origin("javascript:alert(1)") is None
    assert normalize_origin("https://user:pw@ludus.example") is None
    assert same_origin_url(f"{SITE}/a?b=c", SITE)
    assert not same_origin_url("https://evil.example/", SITE)


def test_full_connect_flow_and_lookup() -> None:
    ludus = _biz("ludus", "LUDUS Gaming Lounge")
    db = _DB([ludus])
    client = _client(db, ludus)

    before = client.get("/api/public/sites/lookup", params={"origin": SITE}, headers={"Origin": SITE})
    assert before.json()["connected"] is False
    assert before.headers.get("access-control-allow-origin") == SITE

    token = _start(client)
    claims = decode_site_connect_token(token)
    assert claims.origin == SITE and claims.return_url.startswith(f"{SITE}/book")

    preview = client.get("/api/public/sites/connect-preview", params={"t": token}).json()
    assert preview["origin"] == SITE and preview["taken"] is False

    res = client.post(f"/api/sites/{ludus.id}/connect", json={"connect_token": token})
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["already_connected"] is False
    assert body["site"]["integrated"] is False
    assert parse_qs(urlsplit(body["redirect_url"]).query)["zeroleak"] == ["connected"]
    assert db.sites[0].connected_by == ludus.owner_email

    found = client.get("/api/public/sites/lookup", params={"origin": f"{SITE}/any/page"}).json()
    assert found["connected"] is True
    assert found["slug"] == "ludus" and found["business_name"] == "LUDUS Gaming Lounge"
    assert found["token_url"].endswith("/q/ludus")
    assert found["chat_url"].endswith("/b/ludus?mode=chat")

    again = client.post(f"/api/sites/{ludus.id}/connect", json={"connect_token": token})
    assert again.json()["already_connected"] is True
    assert len(db.sites) == 1

    listed = client.get(f"/api/sites/{ludus.id}").json()
    assert [s["origin"] for s in listed["sites"]] == [SITE]
    assert listed["widget_src"].endswith("/widget.js")


def test_site_belongs_to_one_business() -> None:
    ludus, other = _biz("ludus", "LUDUS"), _biz("other", "Other Cafe")
    db = _DB([ludus, other])
    token = _start(_client(db, ludus))
    assert _client(db, ludus).post(f"/api/sites/{ludus.id}/connect", json={"connect_token": token}).status_code == 200

    res = _client(db, other).post(f"/api/sites/{other.id}/connect", json={"connect_token": token})
    assert res.status_code == 409
    assert "already connected" in res.json()["detail"]
    preview = _client(db, other).get("/api/public/sites/connect-preview", params={"t": token}).json()
    assert preview["taken"] is True and preview["connected_business_name"] == "LUDUS"


def test_connect_needs_a_real_site_and_a_valid_link() -> None:
    ludus = _biz("ludus", "LUDUS")
    client = _client(_DB([ludus]), ludus)
    no_origin = client.post("/api/public/sites/connect-start", content="{}")
    assert no_origin.status_code == 400
    plain_http = client.post(
        "/api/public/sites/connect-start", content="{}", headers={"Origin": "http://ludus.example"}
    )
    assert plain_http.status_code == 400

    # A return link to another site is replaced by the connecting site's home page.
    token = _start(client, page="https://evil.example/steal")
    assert decode_site_connect_token(token).return_url == f"{SITE}/"

    assert client.post(f"/api/sites/{ludus.id}/connect", json={"connect_token": "junk"}).status_code == 400
    forged = create_site_connect_token(origin=SITE, return_url="https://evil.example/")
    assert client.post(f"/api/sites/{ludus.id}/connect", json={"connect_token": forged}).status_code == 400


def test_suspended_business_is_not_shown_and_disconnect_works() -> None:
    ludus = _biz("ludus", "LUDUS")
    db = _DB([ludus])
    client = _client(db, ludus)
    client.post(f"/api/sites/{ludus.id}/connect", json={"connect_token": _start(client)})
    site_id = db.sites[0].id

    ludus.is_suspended = True
    assert client.get("/api/public/sites/lookup", params={"origin": SITE}).json()["connected"] is False
    ludus.is_suspended = False

    assert client.delete(f"/api/sites/{ludus.id}/{site_id}").status_code == 204
    assert client.get("/api/public/sites/lookup", params={"origin": SITE}).json()["connected"] is False


def test_only_team_integrated_sites_get_api_access(monkeypatch: pytest.MonkeyPatch) -> None:
    ludus = _biz("ludus", "LUDUS")
    db = _DB([ludus])

    async def _integrated(origin: str) -> bool:
        return any(s.origin == origin and s.integrated for s in db.sites)

    monkeypatch.setattr("app.core.site_cors.is_integrated_origin", _integrated)
    client = _client(db, ludus)
    client.post(f"/api/sites/{ludus.id}/connect", json={"connect_token": _start(client)})

    def preflight(origin: str = SITE) -> Any:
        return client.options(
            "/api/public/ludus/customers/login",
            headers={
                "Origin": origin,
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "content-type,x-customer-token",
            },
        )

    # Connected, but not integrated: chat and tokens stay on ZeroLeak.
    assert preflight().headers.get("access-control-allow-origin") is None

    res = client.patch(f"/api/admin/sites/{db.sites[0].id}", json={"integrated": True})
    assert res.status_code == 200 and res.json()["integrated"] is True
    assert db.audit and db.audit[0].action == "site_integration_on"
    ok = preflight()
    assert ok.headers.get("access-control-allow-origin") == SITE
    assert "x-customer-token" in ok.headers.get("access-control-allow-headers", "").lower()
    assert ok.headers.get("access-control-allow-credentials") is None
    assert preflight("https://evil.example").headers.get("access-control-allow-origin") is None

    admin_list = client.get("/api/admin/sites").json()
    assert admin_list[0]["business_name"] == "LUDUS" and admin_list[0]["integrated"] is True

    client.patch(f"/api/admin/sites/{db.sites[0].id}", json={"integrated": False})
    assert preflight().headers.get("access-control-allow-origin") is None
