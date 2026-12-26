"""Recompute the paper's result tables from the released predictions, on a CPU.

The notebook needs two GPUs only to generate model outputs. Its analysis cells
read data frames, and every frame they read is released. This script loads those
frames, executes the analysis cells of the notebook unchanged, and compares or
writes the tables. No model output is generated or altered.

Usage (from the repository root, with the repo .venv plus pandas,
scipy and matplotlib):
    .venv/Scripts/python scripts/paper_reanalysis.py --as-released --out DIR
        # the retrieval metrics without the rank cutoff, as in the submitted
        # manuscript: must reproduce the tables of the Kaggle run
    .venv/Scripts/python scripts/paper_reanalysis.py --check
        # the corrected metrics: must equal the committed tables
    .venv/Scripts/python scripts/paper_reanalysis.py --out DIR
"""

from __future__ import annotations

import argparse
import ast
import io
import json
import os
import sys
import tempfile
import types
import warnings
import zipfile
from contextlib import redirect_stdout
from pathlib import Path

import nbformat
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
NOTEBOOK = ROOT / "notebooks" / "npc-memory-state-benchmark.ipynb"
OUTPUTS = ROOT / "notebooks" / "outputs"
ARCHIVE = ROOT / "notebooks" / "outputs.zip"

IMPORTS, CONFIG, FOLDERS, BUNDLE = "d031915f", "f4b0a365", "8d34fbb2", "2b1726fd"
UNPACK, BACKEND, WORLD, ORACLE = "d69e301a", "e3f456c9", "3a87f536", "1e17df28"
SCORING, STATISTICS, FRAMES = "abf16316", "f3e1ad5d", "2523b189"
TABLE_CELLS = (
    "138559ab",  # Table 1
    "67d3f435",  # Table 2
    "90fd22fe",  # Table 3
    "990ec5c5",  # Table 4
    "ebeb0801",  # Table 5
    "e5d1f24f",  # Table 6
    "d85a91c4",  # Table 7
    "a4b06f4f",  # secondary metrics
    "eada57f5",  # hypothesis tests
    "2f5c747c",  # exploratory tests
    "9ebe2973",  # error analysis
    "bb97a2e7",  # Table 8
)
# The line of the frames cell that applies the cutoff, and the cutoff it applies
CUTOFF = "_RANK_CUTOFF = bcfg.TOP_K_RETRIEVAL"
NO_CUTOFF = "_RANK_CUTOFF = np.inf"


def _substitute(source: str, old: str, new: str) -> str:
    if source.count(old) != 1:
        raise SystemExit(f"expected one occurrence of {old!r} in the notebook cell")
    return source.replace(old, new)


def _archive_text(name: str) -> str:
    with zipfile.ZipFile(ARCHIVE) as archive:
        return archive.read(name).decode("utf-8")


def _stub_embedder() -> None:
    """The analysis never embeds text, so the heavy embedding stack is not needed."""
    stub = types.ModuleType("sentence_transformers")
    stub.SentenceTransformer = object
    sys.modules.setdefault("sentence_transformers", stub)


class Analysis:
    """The notebook's namespace, filled from the released files."""

    def __init__(self, work: Path):
        os.environ.setdefault("MPLBACKEND", "Agg")
        notebook = nbformat.read(NOTEBOOK, as_version=4)
        self.cells = {cell["id"]: cell["source"] for cell in notebook.cells}
        self.ns: dict = {"__name__": "paper_reanalysis"}
        self.work = work
        _stub_embedder()
        self._setup()
        self._load_benchmark()
        self._load_frames()

    def run(self, cell_id: str, *replacements: tuple[str, str]) -> None:
        source = self.cells[cell_id]
        for old, new in replacements:
            source = _substitute(source, old, new)
        exec(compile(source, f"<cell {cell_id}>", "exec"), self.ns)

    def _setup(self) -> None:
        self.run(IMPORTS)
        self.ns["display"] = lambda *args, **kwargs: None
        self.run(CONFIG)
        config = self.ns["C"]
        config.WORK, config.SCRATCH = self.work / "out", self.work / "scratch"
        config.INPUT = self.work / "no-input"
        self.run(FOLDERS, ("GPU_MON.start()\n", ""))
        self.run(BUNDLE)
        # keep the helpers and the unpacking, drop the package installation
        source = self.cells[UNPACK]
        start = source.index('with stage("kernel packages")')
        end = source.index('REPO_DIR = C.SCRATCH / "backend"')
        exec(
            compile(source[:start] + source[end:], "<cell unpack>", "exec"),
            self.ns,
        )
        self.run(BACKEND)
        self.run(WORLD)

    def _load_benchmark(self) -> None:
        ns = self.ns
        stats = pd.read_csv(OUTPUTS / "metrics" / "world_stats.csv")
        for row in stats.itertuples():
            if row.world in ns["WORLDS"]:
                continue
            seed = ns["WorldState"](
                **json.loads(_archive_text(f"data/world_{row.world}.json"))
            )
            ns["WORLDS"][row.world] = ns["World"](
                row.world, row.family, row.authorship, seed
            )
        ns["WORLD_STATS"] = stats
        ns["SESSIONS"] = {
            s["sid"]: s
            for s in map(
                json.loads, _archive_text("data/recall_sessions.jsonl").splitlines()
            )
        }
        ns["PROBES"] = {
            p["pid"]: p
            for p in map(
                json.loads, _archive_text("data/adversarial_probes.jsonl").splitlines()
            )
        }
        ladder = ns["C"].LADDER
        ns["sessions_at"] = lambda level: [
            s for s in ns["SESSIONS"].values() if s["idx"] < ladder[level]["n_rec"]
        ]
        self.run(SCORING)
        self.run(ORACLE)
        self.run(STATISTICS)

    def _load_frames(self) -> None:
        ns = self.ns
        self._define("PROPOSAL_COUNTS", "2bc855fb")
        self._define("control_accuracy", "f4e3f07d")
        metrics, predictions = OUTPUTS / "metrics", OUTPUTS / "predictions"

        def read(name: str, folder: Path = predictions) -> pd.DataFrame:
            frame = pd.read_csv(folder / f"{name}.csv")
            for column in frame:
                if column.startswith("viol_"):
                    frame[column] = frame[column].fillna("")
            return frame

        ns["REC"] = pd.read_json(
            predictions / "recall_primary_replies.jsonl", lines=True
        )
        ns["REC_VAR"] = read("recall_seed_variance")
        ns["PRB"], ns["REP"] = read("probes_primary"), read("repairs_primary")
        ns["LT"], ns["LS"] = read("live_turns"), read("live_sessions", metrics)
        for frame in (ns["LT"], ns["LS"]):
            for column in frame.columns[frame.dtypes == object]:
                values = set(frame[column].dropna().map(str))
                if values and values <= {"True", "False"}:
                    # None marks a value that does not apply (as in the run)
                    frame[column] = frame[column].map(
                        {True: True, False: False, "True": True, "False": False}
                    )
        ns["ADJ"] = read("recall_adjudication")
        ns["LATR"] = read("latency_single_stream_recall", metrics)
        ns["LATL"] = read("latency_single_stream_live", metrics)
        ns["REC2"], ns["PRB2"] = read("recall_secondary"), read("probes_secondary")
        tags = [tag for _, tag, _ in ns["C"].INDEPENDENT_MODELS]
        ns["IND_REC"] = {tag: read(f"recall_{tag}") for tag in tags}
        ns["IND_PRB"] = {tag: read(f"probes_{tag}") for tag in tags}
        verdicts, controls = read("judge_desync"), read("judge_controls")
        ns["JUDGES"] = {
            tag: verdicts[verdicts.judge == tag].reset_index(drop=True) for tag in tags
        }
        ns["JUDGE"] = ns["JUDGES"][tags[0]]
        ns["JUDGE_CONTROL_RES"] = {tag: controls[controls.judge == tag] for tag in tags}
        ns["JUDGE_ACC"] = {
            tag: ns["control_accuracy"](frame)["accuracy"]
            for tag, frame in ns["JUDGE_CONTROL_RES"].items()
        }
        ns["SW"] = read("sensitivity_sweeps_rows", metrics)
        ns["BUDGET_SW"] = read("budget_sweep_rows", metrics)
        ns["RP"], ns["RT"] = (
            read("replay_sessions", metrics),
            read("recovery_timing", metrics),
        )
        ns["CRASH"] = read("crash_consistency", metrics)
        ns["FUZZ_SUMMARY"] = pd.read_csv(metrics / "validator_differential.csv")
        ns["FUZZ_TURN"] = (
            read("validator_differential_turns", metrics).iloc[0].to_dict()
        )
        ns["SECONDARY_STATUS"], ns["IND_STATUS"] = "released", "released"

    def _define(self, name: str, cell_id: str) -> None:
        """Execute one top-level definition of a cell whose other code needs a GPU."""
        for node in ast.parse(self.cells[cell_id]).body:
            targets = [getattr(t, "id", None) for t in getattr(node, "targets", [])]
            if getattr(node, "name", None) == name or name in targets:
                module = ast.Module([node], type_ignores=[])
                exec(compile(module, f"<{name}>", "exec"), self.ns)
                return
        raise SystemExit(f"{name} not found in cell {cell_id}")

    def tables(self, as_released: bool) -> dict[str, Path]:
        """Run every table cell and return the paths of the tables by file name."""
        self.run(FRAMES, *([(CUTOFF, NO_CUTOFF)] if as_released else []))
        for cell_id in TABLE_CELLS:
            self.run(cell_id)
        if self.ns["FAILURES"]:
            raise SystemExit(json.dumps(self.ns["FAILURES"], indent=1))
        return {
            path.name: path for path in sorted(self.ns["DIRS"]["metrics"].glob("*.csv"))
        }


def compare(tables: dict[str, Path], reference: Path) -> list[str]:
    """Names of the tables that differ from the reference folder, numbers to 1e-9."""
    different = []
    for name, path in tables.items():
        ours, theirs = pd.read_csv(path), pd.read_csv(reference / name)
        if {"coef", "se", "t", "p"} <= set(ours):
            # A term with no variation fits exactly. Its standard error is zero and
            # its test is 0/0, which some statsmodels builds print as empty cells.
            for column, value in (("se", 0.0), ("t", 0.0), ("p", 1.0)):
                ours.loc[ours.coef.eq(0) & ours[column].isna(), column] = value
        try:
            pd.testing.assert_frame_equal(
                ours, theirs, check_dtype=False, rtol=1e-9, atol=1e-9
            )
        except AssertionError as error:
            different.append(f"{name}: {str(error).splitlines()[0]}")
    return different


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--as-released", action="store_true")
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--out", type=Path, help="copy the recomputed tables here")
    args = parser.parse_args()
    warnings.filterwarnings("ignore")
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
        with redirect_stdout(io.StringIO()):
            analysis = Analysis(Path(folder))
            tables = analysis.tables(args.as_released)
        if args.out:
            args.out.mkdir(parents=True, exist_ok=True)
            for name, path in tables.items():
                (args.out / name).write_bytes(path.read_bytes().replace(b"\r\n", b"\n"))
        different = compare(tables, OUTPUTS / "metrics")
        print(f"{len(tables)} tables recomputed, {len(different)} differ from")
        print(f"{(OUTPUTS / 'metrics').relative_to(ROOT)}")
        for line in different:
            print(f"  {line}")
        for handler in list(analysis.ns["LOG"].handlers):
            handler.close()
    if args.check and different:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
