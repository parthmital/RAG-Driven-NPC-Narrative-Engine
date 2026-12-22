"""Backend for the browser tests: the real API and turn graph, with the models stubbed.

Run by Frontend/playwright.config.ts. It needs no API key and downloads no
model, and it keeps its saves in a temporary folder. The scripted replies
depend on the player's words, so each test can choose what happens.
"""

import json
import re
import sys
import tempfile
from pathlib import Path
from unittest import mock

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import config  # noqa: E402
import server  # noqa: E402
from llm.groq_client import LLMError  # noqa: E402


class StubEmbedder:
    def __init__(self, *_args):
        pass

    def embed(self, text):
        seed = sum(text.encode("utf-8"))
        return np.random.default_rng(seed).normal(size=config.EMBEDDING_DIM)

    def close(self):
        pass


class ScriptedClient:
    def __init__(self, *_args, **_kwargs):
        pass

    def ping(self):
        return True

    def generate(self, prompt, **_kwargs):
        said = re.search(r'Player says: "(.*?)"', prompt, re.S)
        words = said.group(1).lower() if said else ""
        if "silence" in words:
            raise LLMError("scripted outage")
        updates = []
        if "friend" in words:
            updates = [
                {
                    "type": "RELATIONSHIP_CHANGED",
                    "payload": {
                        "npc_id": "gareth_barkeep",
                        "target_id": "player",
                        "delta": 10,
                    },
                },
                {
                    "type": "JOURNAL_ENTRY_CREATED",
                    "payload": {"content": "Gareth warmed to you."},
                },
                {"type": "CURRENCY_CHANGED", "payload": {"delta": -5}},
            ]
        return json.dumps(
            {
                "world_updates": updates,
                "memory_summary": "The player spoke.",
                "narration": "He wipes the bar slowly.",
                "npc_response": f"You said: {words}",
            }
        )


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
        with (
            mock.patch.object(config, "DATA_DIR", Path(folder)),
            mock.patch("session.manager.Embedder", StubEmbedder),
            mock.patch("session.manager.GroqClient", ScriptedClient),
        ):
            server.main()
