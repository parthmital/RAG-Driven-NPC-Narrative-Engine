# Security

Purpose: how the game is protected and what is still at risk. Read when: changing the API, WebSocket, save files, configuration, dependencies, or CI, and before hosting the game anywhere but your own computer.
Last verified: 2026-12-22.

## Reporting

GitHub private vulnerability reporting is not enabled for this repository. Open an issue that names the affected part and asks for a private channel, and leave out the steps that reproduce the problem.

## Threat Model

The game runs on the player's own computer and has no accounts.

| Asset                   | Threat                                                                     | Boundary                           |
| ----------------------- | -------------------------------------------------------------------------- | ---------------------------------- |
| Groq API key and quota  | Theft from Git, logs, or the browser bundle. Turns started by someone else | `Backend/.env`, the HTTP API       |
| Saves and the event log | Reading, changing, or writing files outside the save folder                | Save ids, `Backend/data/sessions/` |
| World state             | An unlawful change proposed by the model or steered by player text         | `Backend/game/validator.py`        |
| The player's browser    | A script or frame injected into the interface                              | React rendering, response headers  |
| The build               | A vulnerable or replaced dependency or CI action                           | Lockfiles, workflow                |

The realistic attacker is a web page open in the same browser: it can send requests to `localhost`, and CORS alone does not stop those requests or cover WebSockets. Other people on the network are outside the model while `API_HOST` stays at `127.0.0.1`.

## Controls

| Control                                                                                                | Location                                       |
| ------------------------------------------------------------------------------------------------------ | ---------------------------------------------- |
| Foreign origins refused on state-changing requests and WebSocket handshakes                            | `Backend/api/security.py`                      |
| Bodies limited to 64 KiB, for HTTP and for each WebSocket message                                      | `Backend/api/security.py`, `Backend/server.py` |
| `Host` allowlist, against DNS rebinding                                                                | `Backend/api/app.py`, `ALLOWED_HOSTS`          |
| Loopback bind by default                                                                               | `Backend/config.py`                            |
| Field lengths and types checked on REST and WebSocket input                                            | `Backend/api/schemas.py`                       |
| Save ids must be UUIDs                                                                                 | `Backend/session/save_files.py`                |
| At most 50 open sessions, for new and loaded games                                                     | `Backend/session/manager.py`                   |
| State changes hold the session lock                                                                    | `Backend/api/dependencies.py`                  |
| Model proposals validated before commit                                                                | `Backend/game/validator.py`                    |
| Control characters escaped in logs. Exception details hidden unless `DEBUG_ERRORS=true`                | `Backend/log_config.py`, `Backend/api/app.py`  |
| Content security policy on the built app. Framing, MIME sniffing, and referrer headers on both servers | `Frontend/vite.config.ts`                      |
| CI with a read-only token and actions pinned to commit hashes                                          | `.github/workflows/check.yml`                  |

`Backend/tests/test_security.py` covers origins, HTTP body size, hosts, fields, save ids, the session cap, the session lock, and log escaping. The browser tests run under the content security policy and fail on any error in the console.

## Findings

From the review of 2026-12-22. All are fixed.

| ID  | Finding                                                          | Severity | CWE               | Fix                                    |
| --- | ---------------------------------------------------------------- | -------- | ----------------- | -------------------------------------- |
| S1  | A save id could name a path outside the save folder              | High     | CWE-22            | UUID check in `save_files.session_dir` |
| S2  | Any web page could change state or open a game WebSocket         | High     | CWE-352, CWE-1385 | `RequestGuard`                         |
| S3  | The backend listened on every interface without accounts         | Medium   | CWE-1327          | Default is `127.0.0.1`                 |
| S4  | No `Host` check, so DNS rebinding could reach the API            | Medium   | CWE-350           | `TrustedHostMiddleware`                |
| S5  | No limit on body size, and none on open sessions when loading    | Medium   | CWE-770           | 64 KiB limit, cap applied to loads     |
| S6  | A state change made during a running turn was lost from memory   | Medium   | CWE-362           | `get_locked_session`                   |
| S7  | Player input could forge log lines                               | Low      | CWE-117           | Escaping in `log_config.py`            |
| S8  | Known vulnerabilities in dependencies (28 from npm, 20 from pip) | High     | CWE-1395          | Upgraded. Both audits now report none  |

Scanners used: `npm audit`, `pip-audit`, Bandit, zizmor, and Gitleaks 8.30.1 on the full history and the working tree. Two results are false positives:

- Gitleaks reports 90,158 `generic-api-key` matches in the history. 90,155 are the SHA-1 request keys in `notebooks/outputs/predictions/llm_cache_*.jsonl`, and 3 are the game flag `claimed_2000_coins` in probe outputs.
- Bandit reports SQL built from strings (B608) in `Backend/core/event_store.py`. Only constant clauses are joined, and every value is a bound parameter.

## Residual Risks and Required Actions

- **No accounts or rate limits.** Anyone who can reach the backend can read and end games and spend the Groq quota. Add authentication, TLS, and rate limits before hosting it.
- **Local programs are trusted.** A request without an `Origin` header is accepted, so other software on the computer can use the API.
- **Malformed ids in a model reply.** By code reading, a list or object where an id belongs raises an error in the validator and fails the turn before anything is committed. The validator is frozen at the evaluated commit, so fix this with the next evaluation run.
- **Prompt injection.** Player text reaches the model. It cannot bypass the validator, but it can shape dialogue, and 2 of 154 secret-extraction attacks revealed a secret keyword.
- **Unpinned Python versions.** `Backend/requirements.txt` holds ranges, not hashes, so a new install can resolve to newer releases. Run `pip-audit` after one.
- **Inline styles.** The content security policy allows them, because Sonner and Framer Motion set them.
- **Owner action.** Enable private vulnerability reporting in the repository settings, then update the Reporting section.
