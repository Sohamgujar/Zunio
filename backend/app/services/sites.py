"""Connected websites: origin normalisation and the cached set of integrated origins.

The public-site CORS middleware asks `is_integrated_origin` on every cross-site call to
/api/public/*, so the integrated origins are cached in memory for a short while and the
cache is dropped whenever the ZeroLeak team switches a site on or off.
"""

from __future__ import annotations

import asyncio
import ipaddress
import logging
import time
from urllib.parse import urlsplit

from sqlalchemy import select

from app.core.config import get_settings
from app.core.db import get_session_factory
from app.core.models import ConnectedSite

logger = logging.getLogger(__name__)

_CACHE_TTL_SECONDS = 60.0
_LOCAL_HOSTS = {"localhost", "127.0.0.1", "[::1]"}


def _is_local(host: str) -> bool:
    return host in _LOCAL_HOSTS or host.endswith(".localhost")


def normalize_origin(raw: str | None) -> str | None:
    """Return "scheme://host[:port]" for a website URL or origin, or None if unusable.

    Public sites must use https. Plain http is accepted for localhost outside production
    so the flow can be tried on a laptop.
    """
    if not raw:
        return None
    value = raw.strip()
    if "://" not in value:
        value = f"https://{value}"
    try:
        parts = urlsplit(value)
        port = parts.port
    except ValueError:
        return None
    scheme = (parts.scheme or "").lower()
    host = (parts.hostname or "").lower().rstrip(".")
    if not host or parts.username or parts.password:
        return None
    if scheme == "http":
        if not (_is_local(host) and get_settings().app_env.strip().lower() != "production"):
            return None
    elif scheme != "https":
        return None
    if not _is_local(host):
        try:
            ipaddress.ip_address(host.strip("[]"))
            return None  # a real website has a domain name
        except ValueError:
            pass
        if "." not in host:
            return None
    if ":" in host and not host.startswith("["):
        host = f"[{host}]"
    default_port = 443 if scheme == "https" else 80
    netloc = host if port in (None, default_port) else f"{host}:{port}"
    return f"{scheme}://{netloc}"


def same_origin_url(url: str | None, origin: str) -> bool:
    """True when `url` is an absolute URL on exactly `origin` (used for return links)."""
    if not url:
        return False
    try:
        parts = urlsplit(url.strip())
    except ValueError:
        return False
    if parts.scheme not in ("http", "https") or not parts.netloc:
        return False
    return normalize_origin(f"{parts.scheme}://{parts.netloc}") == origin


class _IntegratedOrigins:
    def __init__(self) -> None:
        self._origins: frozenset[str] = frozenset()
        self._loaded_at = 0.0
        self._lock = asyncio.Lock()

    def invalidate(self) -> None:
        self._loaded_at = 0.0

    def set_for_tests(self, origins: set[str]) -> None:
        self._origins = frozenset(origins)
        self._loaded_at = time.monotonic() + 10**9

    async def get(self) -> frozenset[str]:
        if time.monotonic() - self._loaded_at < _CACHE_TTL_SECONDS:
            return self._origins
        async with self._lock:
            if time.monotonic() - self._loaded_at < _CACHE_TTL_SECONDS:
                return self._origins
            try:
                async with get_session_factory()() as db:
                    rows = await db.execute(
                        select(ConnectedSite.origin).where(ConnectedSite.integrated.is_(True))
                    )
                    self._origins = frozenset(str(o) for o in rows.scalars().all())
            except Exception:  # keep serving the last known set
                logger.warning("Could not refresh integrated site origins", exc_info=True)
            self._loaded_at = time.monotonic()
            return self._origins


integrated_origins = _IntegratedOrigins()


async def is_integrated_origin(origin: str) -> bool:
    return origin in await integrated_origins.get()
