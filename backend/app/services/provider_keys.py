"""AI provider keys managed from the admin console.

Security rules this module keeps:
* The full key is only ever held in memory to make a provider call. It is stored
  Fernet-encrypted (TOKEN_ENCRYPTION_KEY) and is never logged or returned by any API.
* Admin APIs only see ``mask_key`` output (last 4 characters) and a keyed fingerprint
  (HMAC-SHA256 with SECRET_KEY) used to reject duplicates without storing the key in clear.
* Keys set in environment variables (GEMINI_API_KEY, ...) are the platform default. They are
  never written to the database and nothing here can change or replace them.
"""

from __future__ import annotations

import hashlib
import hmac
import time
import uuid
from dataclasses import dataclass

from sqlalchemy import text

from app.core.config import Settings, get_settings
from app.core.db import get_engine
from app.core.security import decrypt_token, encrypt_token

PROVIDERS: tuple[str, ...] = ("gemini", "groq", "openrouter")

# Seconds a business's key lookup is cached in this process; changes call invalidate_cache().
_CACHE_TTL = 60.0
_cache: dict[tuple[uuid.UUID, str], tuple[float, "ResolvedKey | None"]] = {}


@dataclass(frozen=True, slots=True)
class ResolvedKey:
    key_id: uuid.UUID
    secret: str
    allowed_models: tuple[str, ...]

    def __repr__(self) -> str:  # never print the secret
        return f"ResolvedKey(key_id={self.key_id}, secret=***)"


def mask_key(last4: str) -> str:
    """What the admin UI shows instead of a key."""
    return f"••••••••{last4}" if last4 else "••••••••"


def key_last4(secret: str) -> str:
    return secret.strip()[-4:]


def fingerprint(secret: str, settings: Settings | None = None) -> str:
    cfg = settings or get_settings()
    pepper = (cfg.secret_key or "dev-secret-key-change-me").encode("utf-8")
    digest = hmac.new(pepper, secret.strip().encode("utf-8"), hashlib.sha256).hexdigest()
    return f"hmac256:{digest[:24]}"


def encrypt_secret(secret: str, settings: Settings | None = None) -> str:
    return encrypt_token(secret.strip(), settings)


def env_key_for(provider: str, settings: Settings | None = None) -> str:
    cfg = settings or get_settings()
    return {
        "gemini": cfg.gemini_api_key,
        "groq": cfg.groq_api_key,
        "openrouter": cfg.openrouter_api_key,
    }.get(provider, "") or ""


def invalidate_cache() -> None:
    _cache.clear()


_RESOLVE_SQL = text(
    """
    SELECT id, encrypted_key, allowed_models FROM provider_api_keys
    WHERE tenant_id = :tid AND provider = :provider AND status = 'enabled'
    LIMIT 1
    """
)


async def resolve_for_tenant(tenant_id: uuid.UUID | None, provider: str) -> ResolvedKey | None:
    """The enabled key assigned to this business for ``provider``, or None to use the env key."""
    if tenant_id is None:
        return None
    now = time.monotonic()
    hit = _cache.get((tenant_id, provider))
    if hit is not None and now - hit[0] < _CACHE_TTL:
        return hit[1]
    async with get_engine().connect() as conn:
        row = (await conn.execute(_RESOLVE_SQL, {"tid": tenant_id, "provider": provider})).first()
    resolved = (
        ResolvedKey(key_id=row[0], secret=decrypt_token(row[1]), allowed_models=tuple(row[2] or ()))
        if row is not None
        else None
    )
    _cache[(tenant_id, provider)] = (now, resolved)
    return resolved


async def mark_used(key_id: uuid.UUID) -> None:
    async with get_engine().begin() as conn:
        await conn.execute(
            text("UPDATE provider_api_keys SET last_used_at = NOW() WHERE id = :id"), {"id": key_id}
        )
