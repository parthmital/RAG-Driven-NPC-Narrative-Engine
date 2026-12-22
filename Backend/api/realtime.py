"""WebSocket message construction and fan-out."""

from __future__ import annotations

import time
from typing import Any, Dict, Optional

from api.schemas import WSOutMessage
from session.game_session import GameSession
from session.manager import SessionManager

BROADCAST_FIELDS = (
    "npc_dialogue",
    "narration",
    "npc_id",
    "npc_name",
    "turn",
    "trust_change",
    "events",
)


def ws_message(msg_type: str, payload: Dict[str, Any] | None = None) -> WSOutMessage:
    return WSOutMessage(type=msg_type, payload=payload or {}, timestamp=time.time())


async def broadcast(session: GameSession, msg: WSOutMessage) -> None:
    """Send a message to all WebSocket connections for a session."""
    dead = set()
    data = msg.model_dump_json()
    # A copy: sockets can join or leave while a send is awaited.
    for ws in list(session.ws_connections):
        try:
            await ws.send_text(data)
        except Exception:
            dead.add(ws)
    session.ws_connections -= dead


async def play_turn(
    sm: SessionManager,
    session: GameSession,
    content: str,
    npc_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Run one turn, tell every connected client, and auto-save."""
    result = await sm.process_action(session, content, npc_id)
    payload = {key: result[key] for key in BROADCAST_FIELDS}
    await broadcast(session, ws_message("npc_response", payload))
    await sm.save_session(session.session_id, is_auto=True)
    return result
