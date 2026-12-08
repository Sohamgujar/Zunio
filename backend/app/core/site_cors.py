"""CORS for businesses' own websites calling ZeroLeak's public APIs from the browser.

The main CORSMiddleware only allows ZeroLeak's own web app (with credentials). This
middleware sits outside it and handles cross-site calls to /api/public/* only, never with
credentials:

- /api/public/sites/lookup and /connect-start answer any website (the widget needs them
  before a site is connected; they reveal nothing private).
- Every other /api/public/* path answers a website only if the ZeroLeak team switched on
  "integrated" for it (connected_sites.integrated) or it is in PUBLIC_SITE_ORIGINS.
"""

from __future__ import annotations

from collections.abc import Callable, Iterable

from starlette.datastructures import Headers, MutableHeaders
from starlette.responses import PlainTextResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.services.sites import is_integrated_origin

OPEN_PATHS = frozenset({"/api/public/sites/lookup", "/api/public/sites/connect-start"})
ALLOW_METHODS = "GET, POST, OPTIONS"
ALLOW_HEADERS = "Content-Type, X-Customer-Token, X-Visitor-Token"


class PublicSiteCORSMiddleware:
    def __init__(
        self,
        app: ASGIApp,
        *,
        first_party_origins: Iterable[str],
        static_origins: Callable[[], Iterable[str]],
    ) -> None:
        self.app = app
        self.first_party = frozenset(first_party_origins)
        self.static_origins = static_origins

    async def _allowed(self, path: str, origin: str) -> bool:
        if path in OPEN_PATHS:
            return True
        if origin in set(self.static_origins()):
            return True
        return await is_integrated_origin(origin)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or not scope["path"].startswith("/api/public/"):
            await self.app(scope, receive, send)
            return
        headers = Headers(scope=scope)
        origin = (headers.get("origin") or "").rstrip("/")
        if not origin or origin in self.first_party:
            await self.app(scope, receive, send)  # ZeroLeak's own app: main CORS handles it
            return
        if not await self._allowed(scope["path"], origin):
            await self.app(scope, receive, send)  # no CORS headers -> the browser blocks it
            return

        if scope["method"] == "OPTIONS" and headers.get("access-control-request-method"):
            response = PlainTextResponse(
                "OK",
                headers={
                    "Access-Control-Allow-Origin": origin,
                    "Access-Control-Allow-Methods": ALLOW_METHODS,
                    "Access-Control-Allow-Headers": ALLOW_HEADERS,
                    "Access-Control-Max-Age": "600",
                    "Vary": "Origin",
                },
            )
            await response(scope, receive, send)
            return

        async def send_with_cors(message: Message) -> None:
            if message["type"] == "http.response.start":
                out = MutableHeaders(scope=message)
                out["Access-Control-Allow-Origin"] = origin
                if "access-control-allow-credentials" in out:
                    del out["access-control-allow-credentials"]
                out.add_vary_header("Origin")
            await send(message)

        await self.app(scope, receive, send_with_cors)
