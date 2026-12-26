"""Draw the paper's figures from the released predictions, with descriptive names.

The plots in notebooks/outputs/plots/ label conditions with the short codes of
the released files. The paper names them in words. This script executes the same
notebook plot cells, replaces the codes in every label, and writes the figures
to docs/paper/figures/. The manuscript's recall figure is drawn here.

Usage (from the repository root, with the repo .venv plus pandas,
scipy and matplotlib):
    .venv/Scripts/python scripts/paper_figures.py
"""

from __future__ import annotations

import io
import re
import sys
import tempfile
import warnings
from contextlib import redirect_stdout
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from paper_reanalysis import ROOT, Analysis  # noqa: E402

FIGURES = ROOT / "docs" / "paper" / "figures"
STYLE, SWEEP = "d1b1ff53", "b1813c42"
PLOTS = {
    "4b237568": "world-suite",
    "bd1cbd3b": "recall-by-age-all",
    "d12ade2e": "cost-against-recall",
    "3f0bb164": "retrieval-quality",
    "04119084": "attacks-by-category",
    "e4974bdc": "factorial",
    "27e5ed9a": "latency",
    "ef773358": "recovery-time",
    "08c63200": "sensitivity",
    "2ea994c2": "effects-by-world",
    "baa68fcf": "live-violations",
    "7c1f8864": "seeds-and-models",
    "6c1dc539": "budget-sweep",
}
NAMES = {
    "F4v1": "earlier version",
    "F4": "full engine",
    "B0": "full history",
    "B1": "rolling context",
    "B2": "flat vector",
    "B3": "generic RAG",
    "B4": "Generative Agents rule",
    "B5": "MemoryBank rule",
    "F1": "rolling, direct writes",
    "F2": "rolling, barrier",
    "F3": "two-tier, direct writes",
    "A1": "no long-term memory",
    "A2": "no turn buffer",
    "A3": "no scoping",
    "A4": "no fallback",
    "A5": "no barrier",
    "A6": "no event log",
    "A8": "no budget",
    "W1": "development",
    "W2a": "LIGHT 16",
    "W2b": "LIGHT 24",
    "W2c": "LIGHT 32",
    "W3": "station",
    "W4-32": "procedural 32",
    "W4-128": "procedural 128",
    "O1": "known entities",
    "O2": "single place",
    "O3": "player moves",
    "O4": "pick-ups",
    "O5": "object and character moves",
    "O6": "trust step",
    "O7": "spending",
    "O8": "currency gain",
}
PHRASES = {
    "Proposed vs baselines": "Full engine and baselines",
    "Proposed vs ablations": "Full engine and memory ablations",
    "In-context presence of the gold turn": "Correct turn in the prompt",
    "npcs": "characters",
    "barrier_canon": "barrier + canonicaliser",
    "barrier_v1": "earlier barrier",
    "reducer": "reducer only",
    "direct": "direct writes",
    "rolling (F1/F2)": "rolling context",
    "dual-tier (F3/F4)": "two-tier memory",
    "full replay (A7)": "full replay",
    "snapshot load (system)": "snapshot load",
    "H4 bound (5%)": "5% bound",
    "validator gap (unlawful accepted)": "false acceptance",
    "false rejection (twins)": "false rejection, as written",
    "buf4": "buffer 4",
    "buf8 (default)": "default",
    "buf16": "buffer 16",
    "k3": "k = 3",
    "k12": "k = 12",
    "thr0": "no fallback",
    "thr6": "threshold 6",
    "qwen2.5-7b": "Qwen2.5-7B",
    "phi4-mini": "Phi-4-mini",
}
CODE = re.compile(r"\b(" + "|".join(NAMES) + r")\b")
AGES_FIGURE = (
    ("F4", "o", "-"),
    ("B2", "s", "-"),
    ("B5", "^", "--"),
    ("B4", "D", "--"),
    ("B0", "v", ":"),
    ("B1", "x", ":"),
)


def rename(text: str) -> str:
    return PHRASES.get(text) or CODE.sub(lambda m: NAMES[m.group(1)], text)


def relabel(figure) -> None:
    for ax in figure.axes:
        # A single panel is described by its caption.
        title = rename(ax.get_title()) if len(figure.axes) > 1 else ""
        ax.set_title(title, fontsize=10)
        for axis in (ax.xaxis, ax.yaxis):
            old = [label.get_text() for label in axis.get_ticklabels()]
            new = [rename(text) for text in old]
            if new != old:
                axis.set_ticks(axis.get_ticklocs(), new)
                if axis is ax.xaxis and len(new) > 3:
                    ax.tick_params(axis="x", labelrotation=25)
                    for label in ax.get_xticklabels():
                        label.set_horizontalalignment("right")
        legend = ax.get_legend()
        for text in legend.get_texts() if legend else ():
            text.set_text(rename(text.get_text()))


def recall_by_age(ns: dict) -> None:
    """Strict recall by fact age, one column wide."""
    plt, held_out = ns["plt"], ns["RH"]
    with plt.rc_context(
        {"font.size": 7, "font.family": "serif", "axes.linewidth": 0.6}
    ):
        fig, ax = plt.subplots(figsize=(3.45, 2.35))
        for i, (cond, marker, line) in enumerate(AGES_FIGURE):
            color = ns["PALETTE"][(0, 1, 2, 3, 4, 6)[i]]
            ages, points = ns["C"].FACT_AGES, []
            for age in ages:
                rows = held_out[(held_out.cond == cond) & (held_out.age == age)]
                points.append(ns["boot"](rows, "correct", "sid"))
            x = [a * (1 + 0.025 * (i - 2.5)) for a in ages]
            y = [100 * p[0] for p in points]
            ax.errorbar(
                x,
                y,
                yerr=[
                    [100 * (p[0] - p[1]) for p in points],
                    [100 * (p[2] - p[0]) for p in points],
                ],
                marker=marker,
                ms=3.2,
                lw=1.1,
                ls=line,
                elinewidth=0.6,
                capsize=1.2,
                color=color,
                label=rename(cond),
            )
        ax.axvline(8, color="#888888", lw=0.6)
        ax.text(8.2, 95, "buffer ends", fontsize=6, color="#444444")
        ax.set_xscale("log")
        ax.set_xticks(ages, [str(a) for a in ages])
        ax.minorticks_off()
        ax.set_ylim(-2, 101)
        ax.set_xlabel("fact age (turns)")
        ax.set_ylabel("strict recall (%)")
        ax.legend(
            fontsize=6,
            ncol=3,
            loc="lower center",
            bbox_to_anchor=(0.46, 1.0),
            columnspacing=0.9,
            handlelength=2.2,
        )
        fig.tight_layout(pad=0.3)
        fig.savefig(FIGURES / "recall-by-age.pdf", metadata={"CreationDate": None})
        fig.savefig(FIGURES / "recall-by-age.png", dpi=300)
        plt.close(fig)


def main() -> None:
    warnings.filterwarnings("ignore")
    FIGURES.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
        with redirect_stdout(io.StringIO()):
            analysis = Analysis(Path(folder))
            analysis.tables(as_released=False)
            analysis.run(STYLE)
            analysis.run(SWEEP)
            ns, name = analysis.ns, ""
            ns["CONDITION_LABELS"] = {k: NAMES[k] for k in ns["CONDITION_LABELS"]}

            def save(figure, _):
                relabel(figure)
                if name == "seeds-and-models":
                    figure.axes[1].set_title("")
                    figure.axes[1].legend(
                        fontsize=8, ncol=4, loc="lower center", bbox_to_anchor=(0.5, 1)
                    )
                figure.tight_layout()
                figure.savefig(FIGURES / f"{name}.png", dpi=150, facecolor="white")
                ns["plt"].close(figure)

            ns["savefig"] = save
            ns["IND_CONDS"] = ["F4", "F4v1", "B1", "B2", "B3", "B4", "B5"]
            # The model comparison uses the sessions that every model answered.
            full, shared = ns["R"], ns["R"].sid.isin(set(ns["REC2"].sid))
            for cell_id, name in PLOTS.items():
                ns["R"] = full[shared] if name == "seeds-and-models" else full
                analysis.run(cell_id)
            ns["R"] = full
            recall_by_age(ns)
        for handler in list(ns["LOG"].handlers):
            handler.close()
        if ns["FAILURES"]:
            raise SystemExit(f"figures failed: {ns['FAILURES']}")
    print(f"{len(PLOTS) + 1} figures written to {FIGURES.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
