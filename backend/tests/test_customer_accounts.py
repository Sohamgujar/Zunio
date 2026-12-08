"""Customer accounts on a business's own website: register/login, login-required token
requests, and the logged-in customer's live token status."""

from __future__ import annotations

import os
import sys
import uuid
from datetime import UTC, datetime
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://test:test@localhost:5432/test")
os.environ.setdefault("SECRET_KEY", "test-secret-key-at-least-32-chars-long")
os.environ.setdefault("CRON_SECRET", "test-cron-secret")

from app.core.auth import AuthClaims, require_tenant_member
from app.core.db import get_db
from app.core.models import (
    AutomationMode,
    CustomerAccount,
    PlanStatus,
    QueueToken,
    QueueTokenStatus,
    Tenant,
)
from app.main import create_app


class _Result:
    def __init__(self, items: list[Any], scalar: Any = None) -> None:
        self._items, self._scalar = items, scalar

    def scalar_one_or_none(self) -> Any:
        return self._scalar if self._scalar is not None else (self._items[0] if self._items else None)

    def scalars(self) -> _Result:
        return self

    def all(self) -> list[Any]:
        return list(self._items)

    def first(self) -> Any:
        return self._items[0] if self._items else None


def _param(params: dict[str, Any], prefix: str) -> Any:
    return next((v for k, v in params.items() if k.startswith(prefix)), None)


class _DB:
    def __init__(self, tenants: list[Tenant]) -> None:
        self.tenants = tenants
        self.accounts: list[CustomerAccount] = []
        self.tokens: list[QueueToken] = []

    def add(self, obj: object) -> None:
        if isinstance(obj, CustomerAccount):
            self.accounts.append(obj)
        elif isinstance(obj, QueueToken):
            obj.created_at = obj.created_at or datetime.now(UTC)
            self.tokens.append(obj)

    async def flush(self) -> None:
        return None

    async def commit(self) -> None:
        return None

    async def execute(self, stmt: Any) -> _Result:
        sql = str(stmt)
        params = stmt.compile().params
        if "FROM tenants" in sql:
            slug = _param(params, "public_slug")
            if slug is not None:
                return _Result([t for t in self.tenants if t.public_slug == slug])
            tid = _param(params, "id")
            return _Result([t for t in self.tenants if tid is None or t.id == tid])
        if "FROM customer_accounts" in sql:
            tid, email, cid = _param(params, "tenant_id"), _param(params, "email"), _param(params, "id")
            return _Result(
                [
                    a
                    for a in self.accounts
                    if (tid is None or a.tenant_id == tid)
                    and (email is None or a.email == email)
                    and (cid is None or a.id == cid)
                ]
            )
        if "FROM queue_tokens" in sql:
            tid = _param(params, "tenant_id")
            acct = _param(params, "customer_account_id")
            qdate = _param(params, "queue_date")
            skey = _param(params, "session_key")
            rows = [
                t
                for t in self.tokens
                if (tid is None or t.tenant_id == tid)
                and (acct is None or t.customer_account_id == acct)
                and (qdate is None or t.queue_date == qdate)
                and (skey is None or t.session_key == skey)
                and t.status
                in (
                    QueueTokenStatus.PENDING_APPROVAL.value,
                    QueueTokenStatus.WAITING.value,
                    QueueTokenStatus.CALLED.value,
                )
            ]
            return _Result(sorted(rows, key=lambda t: t.created_at, reverse=True))
        return _Result([])


def _lounge(slug: str = "ludus", require_login: bool = True) -> Tenant:
    return Tenant(
        id=uuid.uuid4(),
        business_name="LUDUS Gaming Lounge",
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
        queue_paused=False,
        avg_token_minutes=10,
        queue_sessions=[{"key": "day", "label": "All day", "start": "11:00", "end": "23:00", "max_tokens": 80}],
        queue_notify_ahead=[3, 1],
        require_customer_login=require_login,
    )


def _client(db: _DB, owner: Tenant | None = None) -> TestClient:
    app = create_app()
    app.dependency_overrides[get_db] = lambda: db
    if owner is not None:
        app.dependency_overrides[require_tenant_member] = lambda: AuthClaims(
            sub=owner.owner_email,
            email=owner.owner_email,
            tenant_id=owner.id,
            iat=0,
            exp=9_999_999_999,
        )
    return TestClient(app)


REG = {"name": "Aarav Shah", "email": "Aarav@Example.com ", "password": "gg-wp-1234", "phone": "98765 43210"}


def _register(client: TestClient, slug: str = "ludus") -> str:
    res = client.post(f"/api/public/{slug}/customers/register", json=REG)
    assert res.status_code == 201, res.text
    return res.json()["access_token"]


def test_register_login_and_me() -> None:
    db = _DB([_lounge()])
    client = _client(db)
    token = _register(client)

    acct = db.accounts[0]
    assert acct.email == "aarav@example.com"  # normalised
    assert acct.password_hash != REG["password"]

    me = client.get("/api/public/ludus/customers/me", headers={"X-Customer-Token": token})
    assert me.status_code == 200
    assert me.json()["name"] == "Aarav Shah"

    dup = client.post("/api/public/ludus/customers/register", json=REG)
    assert dup.status_code == 409

    bad = client.post(
        "/api/public/ludus/customers/login", json={"email": "aarav@example.com", "password": "nope-nope"}
    )
    assert bad.status_code == 401
    good = client.post(
        "/api/public/ludus/customers/login", json={"email": "AARAV@example.com", "password": REG["password"]}
    )
    assert good.status_code == 200
    assert good.json()["customer"]["email"] == "aarav@example.com"


def test_unknown_business_or_booking_off_gets_no_account_or_token() -> None:
    off = _lounge("closed-cafe")
    off.booking_enabled = False
    db = _DB([_lounge(), off])
    client = _client(db)
    assert client.post("/api/public/not-on-zeroleak/customers/register", json=REG).status_code == 404
    assert client.post("/api/public/closed-cafe/customers/register", json=REG).status_code == 404
    assert client.get("/api/public/not-on-zeroleak/queue").status_code == 404
    token = _register(client)
    res = client.post(
        "/api/public/not-on-zeroleak/queue/request", json={"notes": "PC 1"}, headers={"X-Customer-Token": token}
    )
    assert res.status_code in (403, 404)  # refused: no such business, or not your business
    assert db.accounts and all(a.tenant_id == db.tenants[0].id for a in db.accounts)
    assert db.tokens == []


def test_me_requires_login() -> None:
    client = _client(_DB([_lounge()]))
    assert client.get("/api/public/ludus/customers/me").status_code == 401
    assert (
        client.get("/api/public/ludus/customers/me", headers={"X-Customer-Token": "junk"}).status_code
        == 401
    )


def test_login_required_blocks_anonymous_token_request() -> None:
    db = _DB([_lounge(require_login=True)])
    client = _client(db)
    res = client.post(
        "/api/public/ludus/queue/request",
        json={"customer_name": "Anon", "customer_phone": "9876543210", "notes": "PC 1"},
    )
    assert res.status_code == 401
    assert "log in" in res.json()["detail"]
    assert db.tokens == []


def test_logged_in_request_uses_account_and_links_token() -> None:
    db = _DB([_lounge(require_login=True)])
    client = _client(db)
    token = _register(client)
    res = client.post(
        "/api/public/ludus/queue/request",
        json={"notes": "PC 1 (bean bag), PC 4 (sofa) · 7pm–9pm"},
        headers={"X-Customer-Token": token},
    )
    assert res.status_code == 201, res.text
    tok = db.tokens[0]
    assert tok.customer_account_id == db.accounts[0].id
    assert tok.customer_name == "Aarav Shah"
    assert tok.customer_phone.endswith("9876543210")
    assert tok.status == QueueTokenStatus.PENDING_APPROVAL.value


def test_my_tokens_shows_number_after_approval(monkeypatch: pytest.MonkeyPatch) -> None:
    db = _DB([_lounge()])
    client = _client(db)
    token = _register(client)
    headers = {"X-Customer-Token": token}
    client.post("/api/public/ludus/queue/request", json={"notes": "PC 2"}, headers=headers)

    pending = client.get("/api/public/ludus/customers/tokens", headers=headers).json()["tokens"]
    assert pending[0]["status"] == "pending_approval"
    assert pending[0]["token_number"] is None
    assert pending[0]["notes"] == "PC 2"

    # Reception approves: token #5 with #3 serving and #4 waiting ahead.
    mine = db.tokens[0]
    mine.status, mine.token_number = QueueTokenStatus.WAITING.value, 5

    async def _snap(_db: Any, _tenant: Any, **_kw: Any) -> SimpleNamespace:
        return SimpleNamespace(
            now_serving=SimpleNamespace(token_number=3),
            waiting=[SimpleNamespace(token_number=4), SimpleNamespace(token_number=5)],
            avg_token_minutes=10,
        )

    monkeypatch.setattr("app.api.customers.get_queue_snapshot", _snap)
    live = client.get("/api/public/ludus/customers/tokens", headers=headers).json()["tokens"][0]
    assert live["status"] == "waiting"
    assert live["token_number"] == 5
    assert live["people_ahead"] == 2
    assert live["est_wait_minutes"] == 20
    assert live["now_serving_number"] == 3


def test_login_from_another_business_is_rejected() -> None:
    db = _DB([_lounge("ludus"), _lounge("other-cafe")])
    client = _client(db)
    token = _register(client, "ludus")
    res = client.post(
        "/api/public/other-cafe/queue/request", json={"notes": "x"}, headers={"X-Customer-Token": token}
    )
    assert res.status_code == 403


def test_anonymous_still_allowed_when_login_not_required() -> None:
    db = _DB([_lounge(require_login=False)])
    client = _client(db)
    res = client.post(
        "/api/public/ludus/queue/request",
        json={"customer_name": "Walk In", "customer_phone": "9876500000"},
    )
    assert res.status_code == 201, res.text
    assert db.tokens[0].customer_account_id is None


def test_public_queue_and_desk_config_expose_login_setting() -> None:
    owner = _lounge(require_login=False)
    db = _DB([owner])
    client = _client(db, owner)


    res = client.patch(f"/api/desk/{owner.id}/config", json={"require_customer_login": True})
    assert res.status_code == 200, res.text
    assert res.json()["require_customer_login"] is True
    assert owner.require_customer_login is True

    pub = client.get("/api/public/ludus/queue")
    assert pub.status_code == 200
    assert pub.json()["require_customer_login"] is True


def test_public_site_origin_gets_cors(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.core.config import get_settings

    monkeypatch.setenv("PUBLIC_SITE_ORIGINS", "https://ludus.example")
    get_settings.cache_clear()
    try:
        client = _client(_DB([_lounge()]))
        res = client.options(
            "/api/public/ludus/customers/login",
            headers={
                "Origin": "https://ludus.example",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "content-type,x-customer-token",
            },
        )
        assert res.headers.get("access-control-allow-origin") == "https://ludus.example"
        blocked = client.options(
            "/api/public/ludus/customers/login",
            headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "POST"},
        )
        assert blocked.headers.get("access-control-allow-origin") is None
    finally:
        get_settings.cache_clear()
