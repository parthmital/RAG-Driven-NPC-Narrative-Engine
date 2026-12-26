# Agent Guide

Purpose: rules and commands every agent task in this repository needs. Read when: always.
Last verified: 2026-12-26.

## Commands

- Setup and run both services: `npm run dev` (repository root). The first run installs everything into `.venv`, `node_modules`, and `.cache`.
- All checks: `npm run check`. Browser tests: `npm run e2e` (needs ports 8000 and 8080 free, no API key). CI runs both.
- Backend tests, all: `cd Backend && ../.venv/Scripts/python.exe -m unittest discover -s tests` (POSIX: `../.venv/bin/python`).
- Backend tests, one file: `cd Backend && ../.venv/Scripts/python.exe -m unittest tests.test_state_integrity`.
- Backend format: `cd Backend && ../.venv/Scripts/python.exe -m black .`
- Frontend: `npm --prefix Frontend run format`, `typecheck`, `lint`, `test`, `build`.
- Notebook backend bundle: `.venv/Scripts/python.exe scripts/notebook_bundle.py --check`. Without `--check` it rewrites the notebook from `EVALUATED_COMMIT`.
- Paper, all six PDFs (manuscript, supplement, variants), plus the local `response.tex` when present: `npm run paper`.
- Journal upload packages (anonymised LaTeX zips, title page, conflict of interest, response, highlighted copies) into the Git-ignored `submission/`: `.venv/Scripts/python.exe scripts/paper_submission.py`.
- Paper tables on a CPU: `scripts/paper_reanalysis.py --check` and `scripts/paper_posthoc.py --check`. Paper figures: `scripts/paper_figures.py`. They need `pandas`, `scipy`, and `matplotlib`.

## Conventions

- Every world change is an event in `Backend/schemas/events.py`, applied by `Backend/core/reducer.py`, after `Backend/game/validator.py` accepts it.
- The engine packages (`Backend/schemas`, `core`, `game`, `memory`, `llm`, `graph`) are frozen at the evaluated commit. Change them only as part of a new evaluation run.
- A route that changes a session takes it from `get_locked_session` in `Backend/api/dependencies.py`.
- Layer rules are in `ARCHITECTURE.md` and enforced by `Backend/tests/test_architecture.py`.
- Validator limits live in `Backend/config.py`. The prompt reads the same constants.
- Launcher code is Node ESM in `scripts/`. Shared setup lives in `scripts/lib/workspace.mjs`.
- Paper numbers come only from `notebooks/outputs/`. The paper has no semicolons in its text. It names conditions in words, never by the codes of the released files (F4, B2), except in supplement Table S1.
- The manuscript `docs/paper/main.tex` must stay within 10 pages including references (IEEE Transactions on Games). Detail goes in `docs/paper/supplementary.tex`. Cross-document references use the xr-hyper prefixes `S-` (manuscript to supplement) and `M-` (supplement to manuscript). Shared packages and macros live in `docs/paper/paper-preamble.tex`.
- The paper is written in the third person. Figure, table and algorithm captions are one line, and what a float shows is described in the text that cites it.
- `docs/paper/main.aux`, `main-anonymised.aux`, `supplementary.aux` and `supplementary-anonymised.aux` are tracked so that a standalone compile of either document resolves the `S-` and `M-` references. `npm run paper` rewrites them.
- Paper variants are wrappers that define `\Anonymised`, `\TitlePage`, or `\NoReferences` and then `\input{main}` or `\input{supplementary}`. Guard variant-specific parts with `\ifdefined`.
- Formatting: tabs in JS and TS (`.prettierrc.json`), `black` for Python, LF line endings (`.gitattributes`).

- Branches: `main` is the project. `review` is its anonymised copy, served to reviewers by the mirror. After a push to `main` that reviewers must see, merge `main` into `review` in a worktree and repeat the anonymisation: keep the named PDFs, `scripts/paper_submission.py`, and `scripts/paper_highlight.py` out, keep the anonymous author block, and keep the mirror URL in the notebook and `run_manifest.json`. Search text, PDFs, and `outputs.zip` for names before the push. Never merge `review` into `main`.
- Peer review is confidential. The decision letter (`private/`) and `docs/paper/response.*` are Git-ignored. Do not commit or quote them.

## Gotchas

- **`npm run check` fails at Notebook backend**: an engine package or a limit in `Backend/config.py` differs from the evaluated commit. Revert it. For a new evaluation, follow `ARCHITECTURE.md` (Evaluation harness).
- **First setup takes minutes**: PyTorch downloads and unpacks into `.venv`. The `Still ...` lines show progress. pip's log is `.cache/pip-install.log`.
- **pip backtracks (`This is taking longer than usual`)**: a version cap in `Backend/requirements.txt` conflicts with a transitive dependency. Widen the cap. Do not re-add a `websockets` pin, because `uvicorn[standard]` owns it.
- **`paper_reanalysis.py --check` reports a difference**: an analysis cell of the notebook or a table in `notebooks/outputs/metrics/` was edited alone. Change the cell, then write the tables with `--out notebooks/outputs/metrics`. `notebooks/outputs.zip` stays the original archive of the run.
- **Never run the notebook locally**: it needs Kaggle GPU T4 x2. Refresh `notebooks/outputs/` from a Kaggle run.
- **`Reference 'S-...' undefined` in a paper log**: the manuscript was compiled alone without `supplementary.aux` (plain `tectonic main.tex` keeps no intermediates). Run `npm run paper`, which builds the pair in order and keeps the `.aux` files.
- **Anonymised paper still identifies authors**: a new repository link bypassed the macros in `docs/paper/paper-preamble.tex` (`\bsrc`, `\esrc`, `\msrc`, `\mdir`, `\osrc`, `\repolink` with `\evaltree`, `\commit`, `\codeavailability`). Use them: the anonymised copies point them at the anonymous mirror `https://anonymous.4open.science/r/RAG-Driven-NPC-Narrative-Engine/`, which serves the `review` branch and expires on 2027-04-17.
- **A VS Code terminal is not in `.venv`**: it opened before setup created `.venv`, or it uses another profile. `.vscode/settings.json` makes `PowerShell (.venv)` the default. Open a new terminal, or call `.venv/Scripts/python.exe` directly.
- **Python writes CRLF on Windows**: write files with `newline="\n"` or bytes.

## Docs

- `README.md`: setup, scripts, API, evaluation results, troubleshooting.
- `ARCHITECTURE.md`: module map, dependency rules, decisions, growth signals.
- `DESIGN.md`: UI tokens, components, and patterns.
- `RESEARCH.md`: dated research behind references, venue, and dependencies.
- `SECURITY.md`: threat model, controls, findings, and residual risks.
- `docs/human-evaluation.md`: the rating protocol for the annotation sheets.
