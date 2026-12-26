"""Trust-boundary tests: who may call the API, and what an id or message may do."""

import asyncio
import json
import logging
import sys
import threading
import unittest
import uuid
from pathlib import Path
from unittest import mock

TESTS = Path(__file__).resolve().parent
sys.path[:0] = [str(TESTS.parent), str(TESTS)]

import config  # noqa: E402
from log_config import TextFormatter  # noqa: E402
from test_api import WS_BASE, ApiTestCase  # noqa: E402

UI = {"Origin": "http://localhost:8080"}
FOREIGN = {"Origin": "https://evil.example"}


class OriginTests(ApiTestCase):
    def test_foreign_page_cannot_change_state(self):
        session_id = self._create()
        path = f"/api/game/save/{session_id}"
        for origin in ("https://evil.example", "null", "http://localhost:8080.evil.io"):
            with self.subTest(origin=origin):
                response = self.client.post(path, headers={"Origin": origin})
                self.assertEqual(403, response.status_code)
        self.assertEqual(200, self.client.post(path, headers=UI).status_code)
        self.assertEqual(200, self.client.post(path).status_code)

    def test_foreign_page_cannot_open_a_websocket(self):
        path = f"{WS_BASE}/{self._create()}"
        with self.assertRaises(Exception) as caught:
            with self.client.websocket_connect(path, headers=FOREIGN):
                pass
        self.assertEqual(403, caught.exception.status_code)
        with self.client.websocket_connect(path, headers=UI) as ws:
            self.assertEqual("connected", ws.receive_json()["type"])

    def test_unknown_host_is_rejected(self):
        response = self.client.get("/health", headers={"Host": "rebound.example"})
        self.assertEqual(400, response.status_code)

    def test_responses_forbid_mime_sniffing(self):
        headers = self.client.get("/health").headers
        self.assertEqual("nosniff", headers["X-Content-Type-Options"])


class InputLimitTests(ApiTestCase):
    def test_oversized_and_unmeasured_bodies_are_rejected(self):
        big = b"x" * (config.MAX_REQUEST_BYTES + 1)
        self.assertEqual(
            413, self.client.post("/api/game/session", content=big).status_code
        )
        chunked = self.client.post("/api/game/session", content=iter([b"{}"]))
        self.assertEqual(411, chunked.status_code)

    def test_player_details_are_bounded(self):
        valid = {"name": "Ada", "gender": "f", "age": 30, "occupation": "clerk"}
        for field, value in (("name", "x" * 81), ("age", 121), ("occupation", "")):
            with self.subTest(field=field):
                response = self.client.post(
                    "/api/game/session", json={**valid, field: value}
                )
                self.assertEqual(422, response.status_code)

    def test_save_ids_cannot_leave_the_sessions_folder(self):
        outside = Path(config.DATA_DIR) / "outside"
        outside.mkdir()
        before = sorted(Path(config.DATA_DIR).rglob("*"))
        for save_id in ("..%5Coutside", "..%5Coutside:auto", "..:auto", "%2E%2E:auto"):
            with self.subTest(save_id=save_id):
                response = self.client.post(f"/api/game/load/{save_id}")
                self.assertEqual(404, response.status_code)
        missing = self.client.post(f"/api/game/load/{uuid.uuid4()}")
        self.assertEqual(404, missing.status_code)
        self.assertEqual(before, sorted(Path(config.DATA_DIR).rglob("*")))

    def test_open_sessions_are_capped_for_new_and_loaded_games(self):
        closed = self._create()
        self.client.delete(f"/api/game/session/{closed}")
        self._create()
        player = {"name": "Ada", "gender": "f", "age": 30, "occupation": "clerk"}
        with mock.patch.object(config, "MAX_CONCURRENT_SESSIONS", 1):
            created = self.client.post("/api/game/session", json=player)
            loaded = self.client.post(f"/api/game/load/{closed}:auto")
        self.assertEqual([429, 429], [created.status_code, loaded.status_code])
        reopened = self.client.post(f"/api/game/load/{closed}:auto")
        self.assertEqual(200, reopened.status_code)

    def test_action_target_must_be_in_the_room(self):
        session_id = self._create()
        world = self.manager.get_session(session_id).world
        away = next(
            npc.id
            for npc in world.npcs.values()
            if npc.location_id != world.player.current_location_id
        )
        for npc_id, status in (("ghost", 404), (away, 400), ("narrator", 200)):
            with self.subTest(npc_id=npc_id):
                response = self.client.post(
                    f"/api/game/action/{session_id}",
                    json={"content": "hello", "npc_id": npc_id},
                )
                self.assertEqual(status, response.status_code)

    def test_malformed_websocket_messages_keep_the_socket_open(self):
        session_id = self._create()
        too_long = {"type": "action", "payload": {"content": "x" * 2001}}
        with self.client.websocket_connect(f"{WS_BASE}/{session_id}") as ws:
            ws.receive_json()
            for raw in ("{", "[]", '{"type": "action"}', json.dumps(too_long)):
                with self.subTest(raw=raw[:20]):
                    ws.send_text(raw)
                    self.assertEqual("error", ws.receive_json()["type"])
            ws.send_json({"type": "ping"})
            self.assertEqual("pong", ws.receive_json()["type"])


class LogInjectionTests(unittest.TestCase):
    def test_line_breaks_cannot_forge_a_log_line(self):
        record = logging.makeLogRecord(
            {"msg": "GET /a\nforged", "levelname": "INFO", "name": "api.http"}
        )
        record.player = "Ada\nforged\x1b[2J"
        line = TextFormatter().format(record)
        self.assertEqual(1, len(line.splitlines()))
        self.assertNotIn("\x1b", line)


class ConcurrencyTests(ApiTestCase):
    """A turn spends seconds in the LLM; other requests arrive meanwhile."""

    def _during_a_turn(self, session, action):
        """Start `action` while a turn is blocked in the graph, then let both finish."""
        entered, release = threading.Event(), threading.Event()
        inner = session.graph

        class Blocking:
            def invoke(self, state):
                entered.set()
                release.wait(5)
                return inner.invoke(state)

        session.graph = Blocking()

        async def scenario():
            turn = asyncio.create_task(self.manager.process_action(session, "hello"))
            await asyncio.to_thread(entered.wait, 5)
            other = asyncio.create_task(action())
            await asyncio.sleep(0.05)
            self.assertFalse(other.done())
            release.set()
            await turn
            return await other

        return self.client.portal.call(scenario)

    def test_a_save_change_waits_for_the_running_turn(self):
        from api.dependencies import get_locked_session

        session = self.manager.get_session(self._create())

        async def hold():
            async for held in get_locked_session(session, self.manager):
                return held.world.turn

        self.assertEqual(1, self._during_a_turn(session, hold))

    def test_loading_waits_for_the_running_turn_and_keeps_its_dialogue(self):
        session_id = self._create()
        session = self.manager.get_session(session_id)

        async def load():
            return await self.manager.load_session(f"{session_id}:auto")

        loaded = self._during_a_turn(session, load)
        self.assertIsNot(session, loaded)
        self.assertFalse(self.manager.is_open(session))
        self.assertIsNone(session.store._conn)

    def test_a_closed_session_refuses_turns(self):
        from session.manager import SessionClosedError

        session = self.manager.get_session(self._create())

        async def scenario():
            await self.manager.destroy_session(session.session_id)
            with self.assertRaises(SessionClosedError):
                await self.manager.process_action(session, "hello")

        self.client.portal.call(scenario)


if __name__ == "__main__":
    unittest.main()
