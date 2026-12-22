"""FastAPI dependencies shared by HTTP and WebSocket routes."""

from __future__ import annotations

from typing import AsyncIterator

from fastapi import Depends, HTTPException
from log_config import session_id_var
from starlette.requests import HTTPConnection

from session.game_session import GameSession
from session.manager import SessionManager


def get_session_manager(connection: HTTPConnection) -> SessionManager:
    return connection.app.state.session_manager


async def get_session(
    session_id: str, sm: SessionManager = Depends(get_session_manager)
) -> GameSession:
    session = sm.get_session(session_id)
    if not session:
        raise HTTPException(404, "Session not found")
    # Async so the binding reaches the route; request middleware scopes it.
    session_id_var.set(session.session_id)
    return session


async def get_locked_session(
    session: GameSession = Depends(get_session),
    sm: SessionManager = Depends(get_session_manager),
) -> AsyncIterator[GameSession]:
    """The session, held for the whole request.

    A running turn replaces the world when it ends, so a state change made
    beside it would be logged but lost from memory.
    """
    async with session.lock:
        if not sm.is_open(session):
            raise HTTPException(404, "Session not found")
        yield session
