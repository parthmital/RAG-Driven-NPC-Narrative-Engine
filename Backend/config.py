"""Central configuration for backend runtime tunables."""

from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()


def _env_bool(name: str, default: bool = False) -> bool:
    value = os.getenv(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _env_csv(name: str, default: str) -> list[str]:
    value = os.getenv(name, default)
    return [item.strip() for item in value.split(",") if item.strip()]


def _env_choice(name: str, default: str, choices: set[str]) -> str:
    value = os.getenv(name, default).strip().lower()
    if value not in choices:
        raise ValueError(f"{name} must be one of {sorted(choices)}, got {value!r}")
    return value


# Paths
BASE_DIR = Path(__file__).parent
DATA_DIR = BASE_DIR / "data"
DATA_DIR.mkdir(exist_ok=True)

# Session filenames
EVENTS_DB_FILENAME = "events.db"
FAISS_INDEX_FILENAME = "faiss.index"
FAISS_META_FILENAME = "faiss_meta.json"
SNAPSHOT_FILENAME = "snapshot.json"
SNAPSHOT_AUTO_FILENAME = "snapshot_auto.json"
DIALOGUE_FILENAME = "dialogue.json"
DIALOGUE_AUTO_FILENAME = "dialogue_auto.json"

WORLD_SEED_PATH = BASE_DIR / "game" / "world_seed.json"
EMBED_CACHE_PATH = DATA_DIR / "embed_cache.db"

# Groq LLM
GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")
MODEL_NAME = "openai/gpt-oss-120b"

TEMPERATURE = 0.35
MAX_GENERATION_TOKENS = 4096
REQUEST_TIMEOUT = 30
LLM_MAX_RETRIES = 3
LLM_RETRY_BACKOFF = 1.0

# Embedding
EMBEDDING_MODEL = "sentence-transformers/all-MiniLM-L12-v2"
EMBEDDING_DIM = 384
EMBEDDING_WARMUP_TEXT = "warm up sentence"

# Memory
MAX_SHORT_TERM_TURNS = 8
TOP_K_RETRIEVAL = 6
FAISS_OVERFETCH_FACTOR = 5
SNAPSHOT_INTERVAL = 16
MEMORY_PRUNE_THRESHOLD = 1000
MEMORY_PRUNE_KEEP_RATIO = 0.5
RETRIEVAL_MIN_CANDIDATES = 3

# Context budget: retrieved memories and recent dialogue share this many prompt
# characters; the newest MIN_RECENT_TURNS are always kept for coherence.
MEMORY_CONTEXT_CHARS = 1600
MIN_RECENT_TURNS = 2

# Truncation
DIALOGUE_EVENT_TRUNCATE_CHARS = 4096
MEMORY_FALLBACK_TRUNCATE_CHARS = 512

# Game logic
INITIAL_MORAL_ALIGNMENT = 50
# Per-turn invariants enforced by the validator (game/validator.py)
MAX_TRUST_DELTA_PER_TURN = 20
MAX_CURRENCY_GAIN_PER_TURN = 50
# An NPC's secrets enter the prompt only once its trust in the player reaches this
SECRET_REVEAL_TRUST = 60

# Dialogue repair: regenerate the reply when the validator rejects a proposal
DIALOGUE_REPAIR = True
REPAIR_MAX_TOKENS = 1024

# Prompt and context
MAX_CONTEXT_CHARS = 16384

# API server
# Loopback by default: the API has no authentication.
API_HOST = os.getenv("API_HOST", "127.0.0.1")
API_PORT = int(os.getenv("API_PORT", "8000"))
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:8080")
# Origins that may read responses, change state, and open WebSockets
CORS_ORIGINS = _env_csv("CORS_ORIGINS", FRONTEND_URL)
# Accepted Host headers, against DNS rebinding
ALLOWED_HOSTS = _env_csv("ALLOWED_HOSTS", "localhost,127.0.0.1")
MAX_REQUEST_BYTES = 64 * 1024
DEBUG_ERRORS = _env_bool("DEBUG_ERRORS", False)
MAX_CONCURRENT_SESSIONS = 50

# Logging
LOG_LEVEL = _env_choice(
    "LOG_LEVEL", "info", {"debug", "info", "warning", "error"}
).upper()
LOG_FORMAT = _env_choice("LOG_FORMAT", "text", {"text", "json"})
