"""Shared test fixtures.

record_usage opens its own session on the real DATABASE_URL, so without this
every pytest run inserts fake usage_events rows into the live database and
skews the admin console's cost/health numbers. Make it a no-op in tests.
Tests that exercise usage recording itself can re-patch the name they need.
"""

from __future__ import annotations

import pytest

_MODULES = (
    "app.services.usage",
    "app.services.embeddings",
    "app.services.ingestion",
    "app.services.llm_client",
    "app.services.notify",
    "app.services.whatsapp_v4",
)


@pytest.fixture(autouse=True)
def _no_usage_events_in_real_db(
    monkeypatch: pytest.MonkeyPatch, request: pytest.FixtureRequest
) -> None:
    if request.node.get_closest_marker("ledger_db"):
        return  # these tests run against a local throwaway Postgres on purpose

    async def _noop(*args: object, **kwargs: object) -> None:
        return None

    for name in _MODULES:
        monkeypatch.setattr(f"{name}.record_usage", _noop)


@pytest.fixture(autouse=True)
def _no_quota_query_in_fake_sessions(
    monkeypatch: pytest.MonkeyPatch, request: pytest.FixtureRequest
) -> None:
    """Orchestrator tests use fake sessions that can't run the monthly reply COUNT.

    Default to 0 replies used; mark a test `@pytest.mark.real_quota` to exercise the real query.
    """
    if request.node.get_closest_marker("real_quota"):
        return

    async def _zero(*args: object, **kwargs: object) -> int:
        return 0

    monkeypatch.setattr("app.core.rate_limit.count_ai_replies_this_month", _zero)


@pytest.fixture(autouse=True)
def _reset_rate_limiter() -> None:
    from app.core.rate_limit import rate_limiter

    rate_limiter.reset()


@pytest.fixture(autouse=True)
def _no_token_ledger_in_fake_sessions(
    monkeypatch: pytest.MonkeyPatch, request: pytest.FixtureRequest
) -> None:
    """Unit tests run without Postgres: skip the token-quota ledger and per-business key lookup.

    Tests marked `@pytest.mark.ledger_db` use the real local database instead
    (see tests/test_token_ledger_db.py).
    """
    if request.node.get_closest_marker("ledger_db"):
        return

    async def _no_reservation(*args: object, **kwargs: object) -> None:
        return None

    async def _no_key(*args: object, **kwargs: object) -> None:
        return None

    async def _no_status(*args: object, **kwargs: object) -> None:
        return None

    async def _noop(*args: object, **kwargs: object) -> None:
        return None

    monkeypatch.setattr("app.services.token_quota.reserve", _no_reservation)
    monkeypatch.setattr("app.services.token_quota.get_status", _no_status)
    monkeypatch.setattr("app.services.token_quota.record_block", _noop)
    monkeypatch.setattr("app.services.llm_client.resolve_for_tenant", _no_key)
    monkeypatch.setattr("app.services.llm_client.mark_used", _noop)
    monkeypatch.setattr("app.api.admin_console.sync_allocation", _noop)


def pytest_configure(config: pytest.Config) -> None:
    config.addinivalue_line("markers", "real_quota: use the real reply-count query")
    config.addinivalue_line("markers", "ledger_db: use the real local Postgres token ledger")
