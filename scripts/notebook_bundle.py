"""Embed the evaluated backend in the notebook, or check that both still match it.

The Kaggle notebook must not depend on a network clone of this repository, so
the backend source it evaluates is stored inside the notebook as one
compressed, hashed bundle cell (tagged `backend-bundle`). The bundle holds:

- every non-test module of Backend/ and the W1 world seed at EVALUATED_COMMIT,
  as the corrected system under test;
- Backend/game/validator.py and Backend/llm/prompt_builder.py at the commit
  evaluated before the Review-03 corrections, under legacy_v1/, as the
  "before" condition of the paired before-and-after comparison.

The published results and the hash in run_manifest.json belong to that commit,
so the bundle does not follow the working tree. The check also fails when an
engine package the notebook imports, or a limit it reads from config.py, differs
from the commit: the paper describes those files. The API, session, and server
code around them may change freely. To evaluate a changed engine, set
EVALUATED_COMMIT to its commit, rewrite the bundle, and rerun the notebook.

Usage (from the repository root, with the repo .venv):
    .venv/Scripts/python scripts/notebook_bundle.py           # rewrite the bundle cell
    .venv/Scripts/python scripts/notebook_bundle.py --check   # fail on any mismatch
"""

from __future__ import annotations

import argparse
import ast
import base64
import gzip
import hashlib
import json
import re
import subprocess
import sys
import textwrap
import zlib
from pathlib import Path, PurePosixPath

import nbformat

ROOT = Path(__file__).resolve().parents[1]
NOTEBOOK = ROOT / "notebooks" / "npc-memory-state-benchmark.ipynb"
BACKEND = ROOT / "Backend"
TAG = "backend-bundle"
# The commit whose results the paper and the README report
EVALUATED_COMMIT = "9b38dcfeb506b797c38a07a8bc357da707e34e7c"
# Packages the notebook imports as the system under test
ENGINE_PACKAGES = ("schemas", "core", "game", "memory", "llm", "graph")
# The commit whose results the Review-02 manuscript reported (the "before" system)
LEGACY_COMMIT = "0ea345fe140b359d7e82e77ffb2fdfa74caf0e7c"
LEGACY_FILES = {
    "legacy_v1/validator.py": "Backend/game/validator.py",
    "legacy_v1/prompt_builder.py": "Backend/llm/prompt_builder.py",
}
EXCLUDED_DIRS = {"tests", "data", "__pycache__", ".venv"}


def _text(raw: bytes) -> str:
    # one byte form on every checkout, whatever core.autocrlf does
    return raw.decode("utf-8").replace("\r\n", "\n")


def _git(*args: str) -> bytes:
    return subprocess.run(
        ["git", *args], cwd=ROOT, capture_output=True, check=True
    ).stdout


def _bundled(rel: PurePosixPath) -> bool:
    if EXCLUDED_DIRS.intersection(rel.parts):
        return False
    return rel.suffix == ".py" or rel.as_posix() in (
        "game/world_seed.json",
        "requirements.txt",
    )


def collect() -> dict[str, str]:
    """The bundle's files, all read from Git history."""
    listing = _git("ls-tree", "-r", "--name-only", EVALUATED_COMMIT, "Backend/")
    sources = {
        name: f"{EVALUATED_COMMIT}:{name}"
        for name in listing.decode().splitlines()
        if _bundled(PurePosixPath(name).relative_to("Backend"))
    }
    for name, source in LEGACY_FILES.items():
        sources[name] = f"{LEGACY_COMMIT}:{source}"
    return {name: _text(_git("show", ref)) for name, ref in sources.items()}


def _constants(source: str) -> dict[str, object]:
    """Module-level names assigned a plain literal."""
    values = {}
    for node in ast.parse(source).body:
        if isinstance(node, ast.Assign) and isinstance(node.targets[0], ast.Name):
            try:
                values[node.targets[0].id] = ast.literal_eval(node.value)
            except ValueError:
                pass
    return values


def engine_changes(evaluated: dict[str, str]) -> list[str]:
    """Working-tree engine files and shared config limits that differ from the commit."""
    engine = {
        name: text
        for name, text in evaluated.items()
        if name.startswith(tuple(f"Backend/{p}/" for p in ENGINE_PACKAGES))
    }
    current = {}
    for package in ENGINE_PACKAGES:
        for path in (BACKEND / package).rglob("*"):
            rel = PurePosixPath(path.relative_to(BACKEND).as_posix())
            if path.is_file() and _bundled(rel):
                current[f"Backend/{rel}"] = _text(path.read_bytes())
    changed = [
        name
        for name in sorted(engine.keys() | current.keys())
        if engine.get(name) != current.get(name)
    ]
    before = _constants(evaluated["Backend/config.py"])
    after = _constants(_text((BACKEND / "config.py").read_bytes()))
    changed += [
        f"Backend/config.py: {name}"
        for name in sorted(before.keys() & after.keys())
        if before[name] != after[name]
    ]
    return changed


def digest(files: dict[str, str]) -> str:
    """Hash of the uncompressed contents, independent of gzip and base64 details."""
    h = hashlib.sha256()
    for name in sorted(files):
        h.update(name.encode() + b"\0" + files[name].encode("utf-8") + b"\0")
    return h.hexdigest()


def cell_source(files: dict[str, str]) -> str:
    payload = gzip.compress(
        json.dumps(files, sort_keys=True).encode("utf-8"), compresslevel=9, mtime=0
    )
    lines = textwrap.wrap(base64.b64encode(payload).decode("ascii"), 100)
    body = "\n".join(f'    "{line}"' for line in lines)
    # black-stable layout, so formatting the notebook does not make the bundle look stale
    return (
        "# Generated by scripts/notebook_bundle.py from Backend/ (do not edit by hand).\n"
        f'BACKEND_BUNDLE_SHA256 = (\n    "{digest(files)}"\n)\n'
        f"BACKEND_BUNDLE_FILES = {len(files)}\n"
        f'BACKEND_LEGACY_COMMIT = "{LEGACY_COMMIT}"\n'
        f"BACKEND_BUNDLE = (\n{body}\n)"
    )


def embedded_files(source: str) -> dict[str, str] | None:
    """Decode the files stored in a bundle cell, or None if the cell cannot be decoded."""
    try:
        body = source.split("BACKEND_BUNDLE = (", 1)[1]
        b64 = "".join(re.findall(r'^\s*"([A-Za-z0-9+/=]+)"\s*$', body, re.M))
        return json.loads(gzip.decompress(base64.b64decode(b64)))
    except (IndexError, ValueError, OSError, EOFError, zlib.error):
        return None


def bundle_cell(nb):
    cells = [c for c in nb.cells if TAG in c.get("metadata", {}).get("tags", [])]
    if len(cells) != 1:
        sys.exit(
            f"expected one cell tagged {TAG!r} in {NOTEBOOK.name}, found {len(cells)}"
        )
    return cells[0]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--check",
        action="store_true",
        help="fail if the bundle or the engine differs from the evaluated commit",
    )
    args = parser.parse_args()

    nb = nbformat.read(NOTEBOOK, as_version=4)
    cell = bundle_cell(nb)
    files = collect()
    expected = cell_source(files)
    if args.check:
        # Compare the decoded files and the declared hash, not the raw text: gzip headers
        # differ between Python versions (the OS byte), which is not a stale bundle.
        if embedded_files(cell.source) != files or digest(files) not in cell.source:
            sys.exit(
                "The notebook's backend bundle does not match the evaluated commit. Run "
                "`.venv/Scripts/python scripts/notebook_bundle.py` and commit the notebook."
            )
        changed = engine_changes(files)
        if changed:
            sys.exit(
                f"The engine differs from the evaluated commit {EVALUATED_COMMIT[:7]}, "
                "which the paper and the published results describe:\n  "
                + "\n  ".join(changed)
            )
        print(
            f"Backend bundle in sync ({len(files)} files, sha256 {digest(files)[:12]})"
        )
        return
    cell.source = expected
    cell.outputs, cell.execution_count = [], None
    nbformat.validate(nb)
    nbformat.write(nb, NOTEBOOK)
    print(f"Wrote backend bundle: {len(files)} files, sha256 {digest(files)[:12]}")


if __name__ == "__main__":
    main()
