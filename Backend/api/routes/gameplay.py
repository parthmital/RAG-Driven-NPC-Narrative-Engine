"""Player action and NPC conversation routes."""

from __future__ import annotations

import logging

from api.dependencies import get_locked_session, get_session, get_session_manager
from api.presenters import build_npc_info
from api.realtime import broadcast, play_turn, ws_message
from api.schemas import ActionResponse, NPCListResponse, PlayerActionRequest
from fastapi import APIRouter, Depends, HTTPException, Query
from llm import LLMError
from schemas.world_state import NPC
from session.game_session import GameSession
from session.manager import NARRATOR_ID, SessionClosedError, SessionManager

log = logging.getLogger(__name__)

router = APIRouter()


def _npc_in_reach(session: GameSession, npc_id: str) -> NPC:
    """The NPC, if the player can speak to them where they stand."""
    npc = session.world.npcs.get(npc_id)
    if npc is None:
        raise HTTPException(404, f"NPC '{npc_id}' not found")
    if npc.location_id != session.world.player.current_location_id:
        raise HTTPException(400, f"{npc.name} is not in this location")
    if not npc.alive:
        raise HTTPException(400, f"{npc.name} is no longer available")
    return npc


@router.post("/action/{session_id}", response_model=ActionResponse)
async def submit_action(
    req: PlayerActionRequest,
    session: GameSession = Depends(get_session),
    sm: SessionManager = Depends(get_session_manager),
):
    """Submit a player action and return the NPC response."""
    if req.npc_id and req.npc_id != NARRATOR_ID:
        _npc_in_reach(session, req.npc_id)

    try:
        result = await play_turn(sm, session, req.content.strip(), req.npc_id)
    except SessionClosedError as exc:
        raise HTTPException(404, "Session not found") from exc
    except Exception as exc:
        if isinstance(exc, LLMError):
            log.error("turn failed; llm unavailable", extra={"error": str(exc)})
        else:
            log.exception("turn failed")
        raise HTTPException(500, "Game engine error") from exc

    return ActionResponse(**result)


@router.get("/npcs/{session_id}", response_model=NPCListResponse)
async def list_npcs(
    location_only: bool = Query(True), session: GameSession = Depends(get_session)
):
    """List NPCs for the session."""
    world = session.world
    npcs = [
        build_npc_info(session, npc)
        for npc in world.npcs.values()
        if npc.alive
        and (not location_only or npc.location_id == world.player.current_location_id)
    ]
    return NPCListResponse(npcs=npcs, active_npc_id=session.active_npc_id)


@router.post("/npc/{session_id}/{npc_id}")
async def switch_npc(npc_id: str, session: GameSession = Depends(get_locked_session)):
    """Switch the active NPC for a session."""
    npc = _npc_in_reach(session, npc_id)
    session.active_npc_id = npc_id
    npc_info = build_npc_info(session, npc).model_dump()
    await broadcast(session, ws_message("npc_switched", npc_info))

    return {"status": "switched", "npc": npc_info}
