"""Real-time WebSocket channel for gameplay events."""

from __future__ import annotations

import json
import logging

from api.dependencies import get_session_manager
from api.realtime import play_turn, ws_message
from api.schemas import PlayerActionRequest
from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from llm import LLMError
from log_config import session_id_var
from pydantic import ValidationError

log = logging.getLogger(__name__)

router = APIRouter(tags=["websocket"])


async def _send(websocket: WebSocket, msg_type: str, payload: dict | None = None):
    await websocket.send_text(ws_message(msg_type, payload).model_dump_json())


@router.websocket("/ws/game/{session_id}")
async def websocket_endpoint(websocket: WebSocket, session_id: str):
    """
    Real-time WebSocket for gameplay events.

    Incoming messages:
      - {"type": "action", "payload": {"content": "..."}}
      - {"type": "ping"}
    """
    sm = get_session_manager(websocket)
    session = sm.get_session(session_id)
    # Accept first: a close before it reaches browsers as code 1006, not 4004.
    await websocket.accept()
    if not session:
        await websocket.close(code=4004, reason="Session not found")
        return

    session.ws_connections.add(websocket)
    session_id_var.set(session.session_id)
    log.info("websocket connected")

    try:
        active_npc_obj = session.world.npcs.get(session.active_npc_id)
        await _send(
            websocket,
            "connected",
            {
                "session_id": session_id,
                "turn": session.world.turn,
                "active_npc_id": session.active_npc_id,
                "active_npc_name": active_npc_obj.name if active_npc_obj else "",
                "location": session.world.player.current_location_id,
            },
        )
    except Exception:
        log.exception("websocket handshake message failed")

    try:
        while True:
            raw = await websocket.receive_text()
            try:
                msg = json.loads(raw)
            except ValueError:
                await _send(websocket, "error", {"message": "Invalid JSON"})
                continue
            if not isinstance(msg, dict):
                await _send(websocket, "error", {"message": "Invalid message"})
                continue

            msg_type = msg.get("type")
            if msg_type == "ping":
                await _send(websocket, "pong")
                continue

            if msg_type != "action":
                continue

            try:
                action = PlayerActionRequest.model_validate(msg.get("payload"))
            except ValidationError:
                await _send(websocket, "error", {"message": "Invalid action"})
                continue
            content = action.content.strip()
            if not content:
                continue

            try:
                await play_turn(sm, session, content)
            except LLMError as exc:
                log.error("turn failed; llm unavailable", extra={"error": str(exc)})
                await _send(websocket, "error", {"message": "Game engine error"})
            except Exception:
                log.exception("turn failed")
                await _send(websocket, "error", {"message": "Game engine error"})

    except WebSocketDisconnect:
        log.info("websocket disconnected")
    except Exception:
        log.exception("websocket failed")
    finally:
        session.ws_connections.discard(websocket)
