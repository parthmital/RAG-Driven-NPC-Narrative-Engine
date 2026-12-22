"""Request guard for a service that has no user accounts.

Any web page the player visits can make the browser call a local server. CORS
only hides the responses, and it does not cover WebSockets, so this guard
rejects state-changing requests and socket handshakes from foreign origins.
Requests without an Origin header (curl, scripts) do not come from a page.
"""

from __future__ import annotations

import logging
from typing import Collection

from starlette.datastructures import Headers, MutableHeaders
from starlette.responses import JSONResponse

log = logging.getLogger(__name__)

SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


class RequestGuard:
    """ASGI middleware: origin check, body size limit, and MIME sniffing off."""

    def __init__(self, app, allowed_origins: Collection[str], max_body_bytes: int):
        self.app = app
        self.allowed_origins = set(allowed_origins)
        self.max_body_bytes = max_body_bytes

    async def __call__(self, scope, receive, send):
        if scope["type"] not in ("http", "websocket"):
            await self.app(scope, receive, send)
            return

        rejection = self._rejection(scope)
        if rejection:
            status, detail = rejection
            log.warning(
                "request rejected",
                extra={"path": scope["path"], "status": status, "reason": detail},
            )
            response = JSONResponse({"detail": detail}, status_code=status)
            await response(scope, receive, send)
            return

        async def send_with_headers(message):
            if message["type"] == "http.response.start":
                MutableHeaders(scope=message)["X-Content-Type-Options"] = "nosniff"
            await send(message)

        await self.app(scope, receive, send_with_headers)

    def _rejection(self, scope) -> tuple[int, str] | None:
        headers = Headers(scope=scope)
        changes_state = (
            scope["type"] == "websocket" or scope["method"] not in SAFE_METHODS
        )
        if changes_state and not self._origin_allowed(headers):
            return 403, "Origin not allowed"

        if "transfer-encoding" in headers:
            return 411, "Content-Length is required"
        length = headers.get("content-length", "0")
        if not length.isdecimal():
            return 400, "Invalid Content-Length"
        if int(length) > self.max_body_bytes:
            return 413, "Request body is too large"
        return None

    def _origin_allowed(self, headers: Headers) -> bool:
        origin = headers.get("origin")
        if origin is None or origin in self.allowed_origins:
            return True
        # Same origin, such as the API's own /docs page. The Host header is
        # already limited to ALLOWED_HOSTS.
        return origin.partition("://")[2] == headers.get("host")
