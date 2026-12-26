# Architecture

Purpose: how the code is organised and why. Read when: adding a module, moving code, changing dependencies between parts, or changing the launcher.
Last verified: 2026-12-22.

This document describes how the repository is structured: the parts, the module boundaries and the rules that enforce them, how a request flows, where new code goes, and how the system is operated. The frontend design system is in [DESIGN.md](DESIGN.md), and the evaluation results are in the [README](README.md#evaluation-results).

## Context

The repository has three parts:

| Part       | Location                                                                                   | Runs where              | Owns                                                                                                                                 |
| ---------- | ------------------------------------------------------------------------------------------ | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Backend    | `Backend/`                                                                                 | Local Python process    | Session lifecycle, event persistence, deterministic world state, memory retrieval, prompts, LLM calls, validation, WebSocket updates |
| Frontend   | `Frontend/`                                                                                | Browser, served by Vite | Routing, UI state, HTTP calls, WebSocket connection state, and presentation                                                          |
| Evaluation | [`notebooks/npc-memory-state-benchmark.ipynb`](notebooks/npc-memory-state-benchmark.ipynb) | Kaggle, GPU T4 x2       | The benchmark, baselines, independent oracle, and statistics; imports the backend as a library                                       |

The application is a layered modular monolith. One backend process and one static frontend are enough for the current workload: a single-player game with at most `MAX_CONCURRENT_SESSIONS` (50) in-memory sessions. Each layer is a package with one responsibility, so it could be extracted later without rewriting callers.

```mermaid
flowchart LR
  subgraph Browser
    UI[React pages and components] --> Store[Zustand stores]
    Store --> Services[httpClient and websocket services]
  end
  Services -->|REST /api/game| Routes[api/routes]
  Services -->|WS /ws/game| Routes
  Routes --> Manager[session.SessionManager]
  Manager --> Graph[graph: 9-node turn pipeline]
  Graph --> Memory[memory: embedder, FAISS, buffer]
  Graph --> LLM[llm: Groq client, prompt builder]
  Graph --> Game[game: validator]
  Graph --> Core[core: event store, reducer, snapshots]
  Manager --> Core
  LLM --> Groq[(Groq API)]
  Core --> Disk[(Backend/data/sessions)]
```

## Backend module map

| Package      | Responsibility                                                              | May import                        |
| ------------ | --------------------------------------------------------------------------- | --------------------------------- |
| `schemas/`   | Canonical Pydantic models: world state, events, LLM output                  | standard library, Pydantic        |
| `core/`      | Event store, reducer, snapshots, recovery. Deterministic, no ML or network  | `schemas`                         |
| `game/`      | World seed loading and validation of proposed world updates                 | `schemas`, `core`                 |
| `memory/`    | Embedder with SQLite cache, FAISS index, short-term buffer                  | `config`                          |
| `llm/`       | Groq client and prompt construction                                         | `schemas`, `memory`, `config`     |
| `graph/`     | One turn: retrieve, prompt, generate, parse, validate, repair, commit       | all of the above                  |
| `session/`   | Session lifecycle, save files on disk, dialogue history, turn orchestration | all of the above                  |
| `api/`       | HTTP and WebSocket transport, API DTOs, presenters, dependencies            | everything                        |
| `config`     | Environment-driven settings, validated at import                            | standard library, `python-dotenv` |
| `log_config` | Log format, request and session context variables, quiet dependencies       | standard library                  |

Inside `api/`:

- `app.py` is the application factory. It owns the `SessionManager` on `app.state`, the middleware, and the exception handler.
- `security.py` holds `RequestGuard`, the ASGI middleware that checks origins and body sizes before any route. Middleware order is request log, CORS, allowed hosts, guard.
- `dependencies.py` resolves the session manager and returns 404 for unknown sessions. Routes never look sessions up themselves. A route that changes state depends on `get_locked_session`, which holds the session lock for the whole request.
- `routes/sessions.py`, `routes/gameplay.py`, `routes/world.py`, and `routes/websocket.py` each hold one route group.
- `presenters.py` maps internal state to response DTOs, and `realtime.py` builds and broadcasts WebSocket messages. Its `play_turn` runs a turn for both the REST route and the WebSocket.

Inside `session/`:

- `manager.py` holds `SessionManager`, which creates, loads, saves, and destroys sessions, commits player-driven events, and runs turns.
- `game_session.py` holds the per-session runtime state.
- `save_files.py` is the only place that knows the on-disk save layout. It accepts only UUID session ids.
- `dialogue.py` builds the display dialogue entries.

The lower layers (`schemas`, `core`, `game`, `memory`, `llm`, `graph`) have no web or session dependency. This is what lets the evaluation notebook import them directly, rebuild the turn graph from the same node factories, and swap single nodes for baselines and ablations.

Logging: every module uses `logging.getLogger(__name__)` and passes structured fields with `extra=`. Only `server.py` calls `log_config.configure_logging`. The request middleware in `api/app.py` binds `req`; `api/dependencies.get_session` and the WebSocket route bind `session`; blocking work runs through `asyncio.to_thread`, which carries both into worker threads. Do not use `loop.run_in_executor` for request work; it drops that context.

Dependency rules are enforced by [Backend/tests/test_architecture.py](Backend/tests/test_architecture.py), which fails when a lower layer imports a higher one.

## Frontend module map

| Folder                            | Responsibility                                             | Must not import                            |
| --------------------------------- | ---------------------------------------------------------- | ------------------------------------------ |
| `contracts/`, `types/`, `config/` | Backend DTOs (snake case), UI domain types, constants      | React, stores, services, pages, components |
| `services/`                       | REST client (`httpClient.ts`), WebSocket lifecycle, facade | React, stores, pages, components           |
| `stores/`                         | Zustand state; `mappers.ts` converts DTOs to UI types      | pages, components, hooks                   |
| `hooks/`, `lib/`, `components/`   | Shared hooks, formatting, reusable UI                      | pages                                      |
| `pages/`                          | Route-level composition                                    | (top layer)                                |

Inside `components/`:

- `ui/` holds the custom primitives: `Button`, `IconButton`, `Tooltip`, `Modal` (dialog and side sheet with focus trap), `ChoiceGroup`, `Field`, `Stepper`, `EmptyState`, `SectionLabel` and `Ornament` (the gold rule under titles), and the themed `sonner` toaster.
- `layout/` holds the game shell (`GameLayout`, `GameNavigation`), `BootGate`, `MasterDetail`, which the Map and People pages share, and `SplitPage`, which New game, Journal, and Load game share.
- `game/` holds the transcript (`DialoguePanel`), the composer (`PlayerInputDock`), `TrustScale` (with its compact `TrustBar`), `MapChart` (placed by the pure `lib/mapLayout.ts`), `ConnectionStatus`, `PauseMenu`, and `scene/`, the room panel split into place, objects, and player sections.

`hooks/useSavedSessions.ts` fetches the save list, and `hooks/useLocations.ts` fetches every place for the Map page and the Scene panel's exit names. `stores/uiStore.ts` holds the open dialog and who the player is addressing. Design tokens, type, layout, and motion rules are described in [DESIGN.md](DESIGN.md).

These rules are enforced by `no-restricted-imports` blocks in [Frontend/eslint.config.js](Frontend/eslint.config.js).

## Evaluation harness

The notebook treats the backend as a library under test:

1. It does not clone the repository. The backend source is embedded in the notebook as one hashed bundle cell, generated by [`scripts/notebook_bundle.py`](scripts/notebook_bundle.py) from `Backend/` at the evaluated commit (`EVALUATED_COMMIT`, `withheld-for-review`) together with the Review-02 validator and prompt builder (commit `withheld-for-review`, the "before" condition F4v1). The notebook unpacks it, checks the hash and puts `Backend/` on `sys.path`. Before that it uninstalls the Kaggle image's `langchain` 1.x: the pinned `langchain-core` 0.3 reads `langchain.debug` whenever `langchain` is importable, and 1.x removed it, so every graph turn would raise.
2. It imports the real schemas, `EventStore`, `apply_event`, `rebuild_state`, `replay`, snapshots, `recover_state`, `validate_and_build_events`, `build_prompt`, `pack_context`, `build_repair_prompt`, `FAISSMemory`, `ShortTermMemory`, `GroqClient.extract_json`, and the node factories from `graph/definition.py`.
3. It builds one LangGraph `StateGraph` per condition from those factories and replaces only the nodes a condition changes (for example, the validate node becomes schema-only for ablation A5).
4. It replaces the Groq call with a client adapter that calls a local vLLM server, and replaces only the storage of `Embedder` with a precomputed table.
5. An independent oracle, which imports nothing from `game/validator.py`, audits every committed transition, and a differential test drives the validator directly with random proposals.

So a backend change that alters a node's signature, the `LLMOutput` schema, or `build_prompt` can break the notebook. The published results belong to the evaluated commit, so the bundle does not follow the working tree. `npm run check` fails when an engine package (`schemas`, `core`, `game`, `memory`, `llm`, `graph`) or a shared limit in `config.py` differs from that commit. The API, session, and server code may change freely. To evaluate a changed engine, commit it, set `EVALUATED_COMMIT`, rewrite the bundle, and rerun the notebook. The run outputs live in [`notebooks/outputs/`](notebooks/outputs/); the README documents every file.

The analysis can run without the notebook's GPUs. `scripts/paper_reanalysis.py` executes the notebook's own analysis cells on the released predictions, so a table has one implementation. `scripts/paper_posthoc.py` and `scripts/paper_figures.py` build on it. If an analysis cell changes, change the notebook, then refresh `notebooks/outputs/metrics/` with `paper_reanalysis.py --out`.

## Where new code goes

- New event type: add it to `schemas/events.py`, validate it in `game/validator.py`, reduce it in `core/reducer.py`, and expose any new shape in `api/schemas.py` and `api/presenters.py`. Add tests. If the event can come from the model, add it to the prompt's allowed list in `llm/prompt_builder.py` and to the notebook's oracle.
- New player-driven state change (like move or pickup): add a route to the matching `api/routes/*.py` group that takes the session from `get_locked_session`, validates input, and calls `SessionManager.commit_event`.
- New route group: add a module under `api/routes/` and include it in `api/routes/__init__.py`.
- New save artefact: extend `session/save_files.py` only.
- New backend DTO: add it to `api/schemas.py` and mirror it in [`Frontend/src/contracts/api.ts`](Frontend/src/contracts/api.ts).
- New frontend workflow: server calls go in `services/`, DTO mapping in `stores/mappers.ts`, state transitions in `stores/`, route composition in `pages/`, and repeated UI in `components/`.
- New prompt input: format it in `llm/prompt_builder.py`. Keep enforcement in code (`game/validator.py`), not only in the prompt.
- New world: write a seed in the `WorldState` schema. The notebook's `data/world_*.json` files are examples of six more worlds in that schema.

## Data flow

A player turn:

1. The UI calls `useGameStore.sendAction`, which posts to `POST /api/game/action/{session_id}`.
2. `routes/gameplay.py` resolves the session through `get_session`, checks that the NPC can be spoken to, and calls `realtime.play_turn`, which calls `SessionManager.process_action`.
3. Under the session lock, the manager runs the session's turn graph in a worker thread: input, retrieval, prompt (memories and recent dialogue packed into `MEMORY_CONTEXT_CHARS`), LLM, parse, validate, repair, commit, output. The validator checks the turn's proposals in order against a running state, so per-turn limits (one move, the trust step, spending, the currency-gain cap) hold for the whole turn. When it rejects a proposal, the repair node asks the model to rewrite the reply so it does not describe the rejected change (a neutral narration is used if the rewrite does not parse). Only the commit node writes state: the speech event and the accepted events in one SQLite transaction.
4. The manager appends display dialogue (`session/dialogue.py`) before it releases the lock. `play_turn` then broadcasts over WebSocket and auto-saves, and the route returns `ActionResponse`.
5. The frontend refreshes state and maps DTOs through `stores/mappers.ts`.

Move, clue link, pickup, and drop build an explicit event, and `SessionManager.commit_event` appends, reduces, and auto-saves it. Every state change therefore passes through the event log.

Persistence is per session under `Backend/data/sessions/{session_id}/`: `events.db`, manual and auto snapshots with their dialogue files, and the FAISS index and metadata. The embedding cache is shared in `Backend/data/embed_cache.db`. Snapshots and dialogue files are written atomically (temporary file, then rename). Loading the auto save calls `core.recovery.recover_state`: the snapshot plus every event logged after it, or a full replay when no usable snapshot exists, so a crash between a turn's commit and the next save loses nothing. Loading a manual save rewinds: events logged after that save and FAISS memories from later turns are dropped, so the log keeps reproducing the loaded state. The player's identity is logged in `SESSION_START` and the active NPC in each `NPC_SPOKE` event, so a full replay restores the whole state.

## Decisions

| Decision                                                      | Reason                                                                                                                                                                          |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Modular monolith, no service split                            | One user-facing workload with shared in-process ML models; no independent scaling or ownership need yet                                                                         |
| Session orchestration in `session/`, not `api/`               | Lifecycle and persistence are application logic, not transport; routes stay thin and testable                                                                                   |
| `SessionManager` on `app.state` plus FastAPI dependencies     | Replaces a module global and ten copies of the "session not found" check                                                                                                        |
| `GameMetadataResponse` is `schemas.world_state.WorldMetadata` | One schema for seed metadata instead of two identical models                                                                                                                    |
| Turn nodes built by factories in `graph/definition.py`        | Each node can be reused or swapped on its own, which the evaluation relies on                                                                                                   |
| Validation and reduction kept in separate pure modules        | The barrier can be measured apart from the reducer (ablation A5), and state can be rebuilt from the log                                                                         |
| Frontend DTO mapping in `stores/mappers.ts`                   | Pure, testable, and kept out of the store                                                                                                                                       |
| Single Node launcher ([`scripts/dev.mjs`](scripts/dev.mjs))   | Cross-platform, one entry point, lockfile-hash setup skip, fail-fast ports, crash and Ctrl+C teardown                                                                           |
| pip runs asynchronously with a 20 s status heartbeat          | Unpacking PyTorch is silent for minutes. A blocking, `--quiet` install looked hung and ignored Ctrl+C                                                                           |
| No separate `websockets` pin, `uvicorn[standard]` declares it | A `websockets<14` cap conflicted with `langsmith` (needs `>=15`) and made pip backtrack ~65 versions                                                                            |
| `black` in `requirements-dev.txt`                             | Keeps a development tool out of the runtime dependencies                                                                                                                        |
| One logging setup in `log_config.py`, Uvicorn access log off  | One format and one line per request; request and session IDs on every line, including in turn threads                                                                           |
| Groq SDK retries off; `GroqClient` retries transient errors   | Two stacked retry loops could make nine calls; auth and bad-request errors fail at once as `LLMError`                                                                           |
| `/session` route outside the session-guarded layout           | Load game must work from the title screen, before any session exists                                                                                                            |
| `MasterDetail` shared by Map and People                       | The list-and-detail structure has one home instead of a tolerated copy                                                                                                          |
| Evaluation in a Kaggle notebook, not in the backend tests     | It needs two GPUs, model downloads, and hours of runtime; unit tests stay fast and offline                                                                                      |
| Notebook bundle pinned to `EVALUATED_COMMIT`                  | The paper, its links, and the run manifest describe that commit. Pinning lets the server change without a new 9.66 hour run, and the check keeps the engine unchanged           |
| State changes hold the session lock                           | A running turn replaces the world when it ends, so a move made beside it was logged but lost from memory                                                                        |
| Origin and host checks instead of accounts                    | The game is local and single-player. The realistic attacker is a web page in the same browser ([SECURITY.md](SECURITY.md#threat-model))                                         |
| Browser tests stub only the embedder and the Groq client      | The production build, API, turn graph, and saves are real, and no key or model download is needed ([RESEARCH.md](RESEARCH.md#dependency-upgrades-and-browser-tests-2026-12-22)) |
| Browser tests use two workers                                 | With three, processor contention raised the first session request from about 0.5 s to 2.0 s and made a test time out                                                            |

## Allowed duplication

The clone detector (`jscpd`, run by `npm run check`) fails when duplicated code exceeds 1%. These known exceptions are kept on purpose:

- [`Backend/memory/faiss_index.py`](Backend/memory/faiss_index.py): the `MemoryEntry` constructor and `FAISSMemory.add` share a parameter list. `add` builds the entry, and merging the two would couple the index API to the storage record.
- [`Frontend/src/contracts/api.ts`](Frontend/src/contracts/api.ts) mirrors [`Backend/api/schemas.py`](Backend/api/schemas.py) by hand. The DTOs are a small, stable contract, and code generation would add a build step. Revisit if contract drift becomes a problem.
- Literal expected values in tests.

## Production notes

- Configuration comes from the environment ([`Backend/config.py`](Backend/config.py), [`Backend/.env.example`](Backend/.env.example)).
- Unhandled backend exceptions are logged, and clients get a generic error; `DEBUG_ERRORS=true` exposes details. Expected errors are `HTTPException`s.
- Groq calls have a timeout. Only transient failures (429, 5xx, connection, timeout) are retried with exponential backoff. The LLM health ping runs off the event loop.
- Logs are structured (`LOG_FORMAT=text` or `json`, `LOG_LEVEL`), carry `req` and `session` IDs, and every response returns `X-Request-ID`.
- Player input and LLM output are untrusted, and world mutations must pass `game/validator.py`. Its per-turn limits come from `config.py` (`MAX_TRUST_DELTA_PER_TURN`, `MAX_CURRENCY_GAIN_PER_TURN`), and the prompt states them to the model from the same constants.
- There is no authentication, authorisation, or rate limiting. The backend listens on `127.0.0.1`, answers only `ALLOWED_HOSTS`, and refuses foreign origins. Do not expose it on an untrusted network as is.
- `vite preview` serves the build with a content security policy. The dev server sends the other security headers only, because hot reload needs inline scripts.

## Operations

- `npm run dev`: first-run setup, then both services. See the README.
- `npm run check`: setup, clone detection, `black --check`, backend tests, the notebook backend-bundle sync check, and the frontend format check, typecheck, lint, tests, and build.
- `npm run e2e`: the production build in Chromium against the real backend with stubbed models.
- CI: [`.github/workflows/check.yml`](.github/workflows/check.yml) runs `npm run check` and `npm run e2e` in one job, so setup happens once. It uses CPU-only PyTorch and fetches full history, which the bundle check reads.
- `GET /health` reports readiness. `GET /api/game/health` reports active sessions and LLM reachability; it makes a real Groq call, so do not poll it frequently.
- Evaluation: run the notebook on Kaggle (GPU T4 x2, internet on, Save & Run All), then extract `outputs.zip` into [`notebooks/outputs/`](notebooks/outputs/). Never run it locally.

## Known gaps and recommended changes

The Review-02 evaluation (backend commit `withheld-for-review`) found the gaps below. All but the last are fixed for Review-03 and covered by [`Backend/tests/test_state_integrity.py`](Backend/tests/test_state_integrity.py). The final evaluation run measured each fix against the Review-02 code on the same scenarios (2 to 3 November 2026, notebook commit `withheld-for-review`, backend unchanged since `withheld-for-review`, outputs in [`notebooks/outputs/`](notebooks/outputs/)); the README's [Evaluation results](README.md#evaluation-results) has the tables.

| Gap found in Review-02                                               | Fix                                                                                                                          | Final-run result                                                                                                                                                               |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Any currency gain passed validation (19.7% currency attack success)  | Net gain per turn capped at `MAX_CURRENCY_GAIN_PER_TURN` (50); deltas must be integers                                       | Validator gap on currency proposals 47.6% (Review-02 validator) to 0%; 0 of 960 unlawful random currency proposals accepted, against 547                                       |
| Spending checked per proposal, not per turn                          | Proposals validated in order against a running state; total spending may not exceed the opening balance                      | No committed violation through the barrier in any probe or live turn, and none of 16,800 random turns violated an invariant; the live H3 test is significant (Holm p = 0.0028) |
| `load_session` ignored events after the snapshot (8 turns lost)      | `recover_state` (snapshot plus logged suffix); manual loads rewind the log; atomic snapshot writes; one transaction per turn | 300 of 300 randomised crashes recovered consistently, against 93 of 300 with the Review-02 load path                                                                           |
| `active_npc_id` and the player identity were not event-sourced       | Restored by `NPC_SPOKE` and `SESSION_START` events                                                                           | Every event-sourced live session replayed exactly; in live play the Review-02 validator let through six currency gains, the corrected one none                                 |
| Rejected changes stayed in the dialogue (desync 3.7% to 18.7%)       | Dialogue-repair node after validation                                                                                        | Every rejected reply was rewritten, but the judge found about as many contradictions after repair as before (47.0% against 48.7% of probe replies)                             |
| Prompt trust range (-10 to 10) differed from the validator's (+/-20) | Both read `config.py`; the system prompt is also now formatted (it used to show the model doubled braces)                    | No trust attack succeeded through either barrier                                                                                                                               |
| NPC secrets never reached the prompt                                 | Shown when trust is at least `SECRET_REVEAL_TRUST` (60)                                                                      | Secrets disclosed in 69.5% of trust-80 requests; keyword-scored leaks in 1.3% of trust-0 secret attacks and 0.0% to 0.7% of live turns                                         |
| NPC drops and takes did not check possession or presence             | Checked; NPC moves must follow a connection; engine-only events cannot be proposed                                           | 0 of 2,081 unlawful random object drops accepted, against 952 for the Review-02 validator; engine-only events: 0 of 11,348 against all                                         |
| The validator checks structure, not plausibility                     | Not fixed: a lawful-sized trust change with no reason in the dialogue still passes. Out of scope for a rule validator        | Not measured                                                                                                                                                                   |

Open after the final run:

- The validator accepts only canonical ids, and the model often names an NPC, object, or place by its display name, so lawful requests are rejected (20.0% of lawful-by-intent probe twins, 63.7% of lawful-by-intent live F4 proposals). A canonicaliser that maps exact display names and slugs to ids before validation removed these rejections offline with no validator gap. Adding it in front of `game/validator.py` is the next change.
- The validator rejects an NPC taking an object the player carries ("player already carries ..."), which the oracle allows (6 of 7,382 lawful random proposals). Decide which rule is intended.
- Dialogue repair costs one LLM call per rejected turn and does not change the judge's verdict on the turns it rewrites; a stronger repair prompt, or narration generated from the committed events, is the next step.
- At an equal budget, flat vector memory recalled more than the scoped dual-tier memory (69.3% against 63.7% of facts 20 or more turns old). The 8-turn buffer also carries the distractor, which lowers recall at short fact ages (30.0% at age 5, against 74.4% without the buffer).
- `pack_context` drops a retrieved memory whose turn is already in the history. This is intended, but any retrieval metric must score only facts older than the buffer (the notebook does).

## Growth signals

Revisit this architecture when any of these become true:

- More than one backend process is needed, for load or availability. Sessions, locks, and WebSocket connections live in process memory, so state must move to a shared store (for example Redis) and sessions would need sticky routing.
- LLM turns queue behind each other. Move turn processing to a background worker and stream results over WebSocket. In the final evaluation, LLM time per turn rose from about 7.4 s single-stream (median of live F4 turns) to about 54.8 s with 98 concurrent sessions on 2 x T4.
- A second game or world is added. Split `game/` per world and load seeds by id.
- Sessions grow past about 1,000 turns. The FAISS index is pruned to 500 entries at that point, so older memories are lost; consider summarised or hierarchical memory.
- A `api/routes/*.py` module passes about 250 lines, or `SessionManager` gains another responsibility. Split by feature.
- The hand-mirrored DTOs drift. Generate `contracts/api.ts` from the FastAPI OpenAPI schema.
