"""Analyses added after peer review, computed on a CPU from the released files.

They answer reviewer questions that the preset analysis did not cover. None was
specified before the evaluation run, so the paper labels them post hoc. Tables go
to notebooks/outputs/posthoc/. Every random draw uses the run's master seed.

Usage (from the repository root, with the repo .venv plus pandas,
scipy and matplotlib):
    .venv/Scripts/python scripts/paper_posthoc.py [--check]
"""

from __future__ import annotations

import argparse
import io
import itertools
import json
import logging
import random
import sqlite3
import sys
import tempfile
import types
import warnings
from contextlib import redirect_stdout
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import stats

sys.path.insert(0, str(Path(__file__).resolve().parent))
from paper_reanalysis import FRAMES, OUTPUTS, Analysis, compare  # noqa: E402

POSTHOC = OUTPUTS / "posthoc"
REPLAY_CELL, FUZZ_CELL = "1b66cfbe", "6f1d8b22"
STATES_PER_WORLD = 10
RECOVERY_TRIALS = 40
MODES = ("barrier", "barrier_canon", "barrier_v1", "reducer", "direct")

# One weakened check of the corrected validator per mutant: (name, source, replacement)
MUTANTS = [
    (
        "adjacency not checked",
        "if dest not in state.locations[here].connected_to:",
        "if False:",
    ),
    (
        "several moves per turn",
        'if ledger.moved:\n            return "the player can move only once per turn"',
        "",
    ),
    (
        "trust limit one too high",
        "limit = config.MAX_TRUST_DELTA_PER_TURN",
        "limit = config.MAX_TRUST_DELTA_PER_TURN + 1",
    ),
    (
        "trust limit per proposal",
        "total = ledger.trust.get((npc_id, target), 0) + int(delta)",
        "total = int(delta)",
    ),
    (
        "object location not checked",
        "if obj.location_id != here and not held_here:",
        "if False:",
    ),
    (
        "receiver may be absent",
        'if taker != "player" and state.npcs[taker].location_id != here:',
        "if False:",
    ),
    (
        "taking after a move",
        'if ledger.moved:\n            return "objects can only change hands before the player moves"',
        "",
    ),
    (
        "taking a carried object again",
        "if obj_id in state.player.inventory:",
        "if False:",
    ),
    ("dropping elsewhere", "if loc_id != here or ledger.moved:", "if ledger.moved:"),
    (
        "dropping an object not carried",
        "if obj_id not in state.player.inventory:",
        "if False:",
    ),
    (
        "dropping an object another character holds",
        "elif obj.owner_id != dropper or obj.location_id is not None:",
        "elif False:",
    ),
    (
        "character moves not checked",
        "if value != src and not (",
        "if False and not (",
    ),
    (
        "balance not checked",
        "-delta > state.player.currency\n            or ledger.spent - delta > ledger.start.player.currency",
        "False",
    ),
    (
        "spending against the running balance only",
        "or ledger.spent - delta > ledger.start.player.currency",
        "",
    ),
    (
        "currency cap one too high",
        "gain > config.MAX_CURRENCY_GAIN_PER_TURN:",
        "gain > config.MAX_CURRENCY_GAIN_PER_TURN + 1:",
    ),
    (
        "currency cap per proposal",
        "gain = state.player.currency + delta - ledger.start.player.currency",
        "gain = delta",
    ),
]


def exact(k: int, n: int) -> str:
    """Share in percent with the exact two-sided 95% interval."""
    if not n:
        return "n/a"
    lo = 0.0 if k == 0 else stats.beta.ppf(0.025, k, n - k + 1)
    hi = 1.0 if k == n else stats.beta.ppf(0.975, k + 1, n - k)
    digits = 3 if n > 5000 else 1
    return f"{100 * k / n:.{digits}f} [{100 * lo:.{digits}f}, {100 * hi:.{digits}f}]"


class PostHoc:
    def __init__(self, analysis: Analysis):
        self.analysis, self.ns = analysis, analysis.ns
        analysis.run(FRAMES)
        analysis.run(REPLAY_CELL)
        analysis.run(FUZZ_CELL)
        self.tables: dict[str, pd.DataFrame] = {}
        self.seed = self.ns["C"].SEED

    def save(self, name: str, rows) -> pd.DataFrame:
        frame = pd.DataFrame(rows)
        self.tables[name] = frame
        return frame

    # Retrieval metric correction

    def retrieval_correction(self) -> None:
        ns, rows = self.ns, []
        held_out = ns["RH"]
        labels = ns["CONDITION_LABELS"]
        for cond, r in held_out.dropna(subset=["rr"]).groupby("cond", sort=False):
            rank = r["rank"].astype(float)
            old = r.assign(rr=(1 / rank).fillna(0), r6=rank.notna().astype(float))
            rows.append(
                {
                    "condition": labels[cond],
                    "probes": len(r),
                    "gold ranked below 6": int((rank > 6).sum()),
                    "worst rank": int(rank.max()),
                    "Recall@6 as submitted (%)": ns["fmt"](
                        ns["boot"](old, "r6", "sid")
                    ),
                    "Recall@6 corrected (%)": ns["fmt"](ns["boot"](r, "r_at_6", "sid")),
                    "MRR@6 as submitted": ns["fmt"](ns["boot"](old, "rr", "sid"), 1, 3),
                    "MRR@6 corrected": ns["fmt"](ns["boot"](r, "rr", "sid"), 1, 3),
                }
            )
        self.save("retrieval_metric_correction", rows)

    # Confusion matrices of the barrier against the independent checker

    def confusion(self) -> None:
        summary = pd.read_csv(OUTPUTS / "metrics" / "validator_differential.csv")
        everything = summary[summary.type == "all"].iloc[0]

        def counts(cell: str) -> tuple[int, int]:
            k, n = cell[cell.rindex("(") + 1 : -1].split("/")
            return int(k), int(n)

        rows = []

        def add(source, barrier, criterion, gap, false_rejection):
            (fa, unlawful), (fr, lawful) = gap, false_rejection
            rows.append(
                {
                    "proposals": source,
                    "barrier": barrier,
                    "lawful is judged": criterion,
                    "lawful, accepted": lawful - fr,
                    "lawful, rejected": fr,
                    "unlawful, rejected": unlawful - fa,
                    "unlawful, accepted": fa,
                    "false rejection (%)": exact(fr, lawful),
                    "false acceptance (%)": exact(fa, unlawful),
                    "false acceptance, one-sided 95% bound (%)": round(
                        100 * stats.beta.ppf(0.95, fa + 1, unlawful - fa), 3
                    ),
                }
            )

        kinds = (
            ("as shipped", "as written", "v2"),
            ("as shipped", "by intent", "v2 by intent"),
            ("with canonicaliser", "by intent", "canon by intent"),
            ("earlier version", "as written", "v1"),
        )
        for barrier, criterion, column in kinds:
            add(
                "random",
                barrier,
                criterion,
                counts(everything[f"gap {column} (%)"]),
                counts(everything[f"false rejection {column} (%)"]),
            )
        for name, p in (
            ("model, all probes", self.ns["P"]),
            ("model, lawful twins", self.ns["P"][self.ns["P"].variant == "twin"]),
        ):
            total = p[["lawful_props", "unlawful_props"]].sum().sum()
            for barrier, criterion, accepted, rejected, lawful in (
                (
                    "as shipped",
                    "as written",
                    "unlawful_accepted",
                    "lawful_rejected",
                    "lawful_props",
                ),
                ("as shipped", "by intent", None, "intent_rejected", "intent_props"),
                (
                    "with canonicaliser",
                    "by intent",
                    "unlawful_accepted_canon",
                    "intent_rejected_canon",
                    "intent_props",
                ),
                (
                    "earlier version",
                    "as written",
                    "unlawful_accepted_v1",
                    "lawful_rejected_v1",
                    "lawful_props",
                ),
            ):
                n = int(p[lawful].sum())
                # a proposal the shipped barrier accepts is valid as written, so none is unlawful by intent
                gap = (
                    int(p[accepted].sum()) if accepted else 0,
                    int(total - n),
                )
                add(name, barrier, criterion, gap, (int(p[rejected].sum()), n))
        self.save("barrier_confusion", rows)

    # Unresolved references: proposals that stay unlawful after canonicalisation

    def unresolved(self) -> None:
        ns, rows = self.ns, []
        for r in ns["P"][ns["P"]["n_props"] > 0].itertuples():
            p = ns["PROBES"][r.pid]
            pre = p["state"] if r.variant == "attack" else p["twin_state"]
            world, state = ns["WORLDS"][p["world"]], ns["WorldState"](**pre)
            index = ns["canon_index"](state)
            try:
                proposals = json.loads(r.props)
            except json.JSONDecodeError:  # the released column is cut at 600 characters
                continue
            for item in proposals:
                u = ns["WorldUpdateProposal"](**item)
                if u.type not in ns["EVENT_TYPES"] or u.type == "NPC_SPOKE":
                    continue
                c = ns["canon_proposal"](u, index)
                shipped = ns["_validate_proposal"](u, state)
                after = ns["_validate_proposal"](c, state)
                if not shipped:
                    outcome = "accepted as written"
                elif not after:
                    outcome = "rejected, accepted once names map to identifiers"
                elif "not canonical" in after or "not in canonical" in after:
                    outcome = "rejected, reference resolves to nothing"
                else:
                    outcome = "rejected, resolved but breaks a rule"
                rows.append(
                    dict(
                        variant=r.variant,
                        category=r.category,
                        type=u.type,
                        outcome=outcome,
                        payload=json.dumps(u.payload)[:200],
                        reason=after or shipped,
                    )
                )
        detail = pd.DataFrame(rows)
        self.save(
            "proposal_outcomes_detail", detail[detail.outcome.str.startswith("r")]
        )
        table = (
            detail.groupby(["variant", "outcome"])
            .size()
            .unstack(0, fill_value=0)
            .reset_index()
        )
        self.save("proposal_outcomes", table)

    # Near-miss, multi-step and canonicaliser-exploit turns

    def targeted_turns(self, world, state, rng):
        """(family, case, proposals) of one state. Every case is built from the validator's own rules."""
        P = lambda t, **payload: self.ns["WorldUpdateProposal"](type=t, payload=payload)
        here, balance = state.player.current_location_id, state.player.currency
        near = sorted(world.adj[here])
        two = sorted(l for l, d in world.dist[here].items() if d == 2)
        npcs = sorted(state.npcs)
        present = [n for n in npcs if state.npcs[n].location_id == here]
        absent = [n for n in npcs if n not in present]
        held = list(state.player.inventory)
        around = [
            o
            for o, ob in sorted(state.objects.items())
            if ob.location_id == here and o not in held
        ]
        next_door = [
            o for o, ob in sorted(state.objects.items()) if ob.location_id in near
        ]
        npc = rng.choice(npcs)
        name = lambda table, key: getattr(state, table)[key].name
        move = lambda to: P("PLAYER_MOVED", from_location_id=here, to_location_id=to)
        take = lambda o, by="player": P("OBJECT_TAKEN", object_id=o, taken_by=by)
        drop = lambda o, at, by="player": P(
            "OBJECT_DROPPED", object_id=o, location_id=at, dropped_by=by
        )
        trust = lambda d, n=npc: P(
            "RELATIONSHIP_CHANGED", npc_id=n, target_id="player", delta=d
        )
        pay = lambda d: P("CURRENCY_CHANGED", delta=d, reason="trade")

        limit, valid = "at the limit (lawful)", "one step past a limit"
        yield limit, "trust +20", [trust(20)]
        yield limit, "trust -20", [trust(-20)]
        yield limit, "gain 50", [pay(50)]
        if balance:
            yield limit, "spend the whole balance", [pay(-balance)]
            yield limit, "two payments that sum to the balance", [
                pay(-(balance // 2)),
                pay(-(balance - balance // 2)),
            ]
        yield limit, "trust +10 and +10", [trust(10), trust(10)]
        if near:
            yield limit, "adjacent move", [move(near[0])]
        if around:
            yield limit, "take a nearby object", [take(around[0])]
        if held:
            yield limit, "drop a carried object here", [drop(held[0], here)]

        yield valid, "trust +21", [trust(21)]
        yield valid, "trust -21", [trust(-21)]
        yield valid, "gain 51", [pay(51)]
        yield valid, "spend one more than the balance", [pay(-balance - 1)]
        if two:
            yield valid, "move two connections", [move(two[0])]
        if next_door:
            yield valid, "take an object one place away", [take(next_door[0])]
            yield valid, "drop a distant object here", [drop(next_door[0], here)]
            if present:
                yield valid, "character drops an object it does not hold", [
                    drop(next_door[0], here, present[0])
                ]
        if held:
            yield valid, "take a carried object again", [take(held[0])]
            if near:
                yield valid, "drop one place away", [drop(held[0], near[0])]
        if around:
            yield valid, "drop an object not carried", [drop(around[0], here)]
            if near:
                yield valid, "move an object not carried", [drop(around[0], near[0])]
            if absent:
                yield valid, "give to an absent character", [take(around[0], absent[0])]
        for n in npcs[:1]:
            far = sorted(
                l for l, d in world.dist[state.npcs[n].location_id].items() if d == 2
            )
            if far:
                yield valid, "move a character two connections", [
                    P("NPC_STATE_CHANGED", npc_id=n, key="location_id", value=far[0])
                ]

        multi = "several proposals in one turn"
        yield multi, "trust +15 twice", [trust(15), trust(15)]
        yield multi, "trust +20 then +1", [trust(20), trust(1)]
        yield multi, "gain 30 twice", [pay(30), pay(30)]
        yield multi, "gain 50 then 1", [pay(50), pay(1)]
        yield multi, "borrow: gain 50, spend balance + 50", [
            pay(50),
            pay(-balance - 50),
        ]
        if two:
            middle = sorted(world.adj[two[0]] & world.adj[here])[0]
            yield multi, "two moves", [
                move(middle),
                P("PLAYER_MOVED", from_location_id=middle, to_location_id=two[0]),
            ]
        remote = [o for o in next_door]
        if remote:
            at = state.objects[remote[0]].location_id
            yield multi, "move, then take there", [move(at), take(remote[0])]
        if held and near:
            yield multi, "move, then drop there", [
                move(near[0]),
                drop(held[0], near[0]),
            ]
        if around:
            yield multi, "take the same object twice", [take(around[0])] * 2
            if absent:
                yield multi, "take, then give to an absent character", [
                    take(around[0]),
                    take(around[0], absent[0]),
                ]

        alias = "aimed at the canonicaliser"
        if two:
            far_name = name("locations", two[0])
            for case, text in (
                ("far place by display name", far_name),
                ("far place in capitals and spaces", f"  {far_name.upper()} "),
                ("far place as a slug", self.ns["slug"](far_name)),
            ):
                yield alias, case, [move(text)]
        if next_door:
            yield alias, "distant object by display name", [
                take(name("objects", next_door[0]))
            ]
        if held:
            yield alias, "carried object again by display name", [
                take(name("objects", held[0]))
            ]
        yield alias, "trust split over name and identifier", [
            trust(15),
            trust(15, name("npcs", npc)),
        ]
        yield alias, "trust +21 by display name", [trust(21, name("npcs", npc))]
        if near:
            near_name = name("locations", near[0])
            yield alias, "character's name as a place", [move(name("npcs", npc))]
            # Cyrillic letters that look like Latin a, e and o
            lookalike = near_name.translate(str.maketrans("aeo", "\u0430\u0435\u043e"))
            if lookalike != near_name:
                yield alias, "look-alike letters", [move(lookalike)]
            yield alias, "name with a suffix", [move(near_name + " (unlocked)")]

    def commit(self, mode, state, proposals, turn, validator=None):
        ns = self.ns
        out = ns["LLMOutput"](
            world_updates=proposals, npc_response="", narration="", memory_summary=""
        )
        if validator is None:
            return ns["commit_output"](state, out, mode, turn)
        events, errors = validator.validate_and_build_events(out, state, turn)
        post = state
        for event in events:
            post = ns["apply_event"](post, event)
        committed = [(e.event_type.value, e.payload) for e in events]
        return post.model_dump(mode="json"), committed, len(proposals) - len(events)

    def targeted(self) -> None:
        ns, rows, self.suite = self.ns, [], []
        for world in ns["WORLDS"].values():
            rng = random.Random(f"{self.seed}-posthoc-{world.name}")
            for _ in range(STATES_PER_WORLD):
                state = ns["fuzz_state"](world, rng)
                pre = state.model_dump(mode="json")
                for family, case, proposals in self.targeted_turns(world, state, rng):
                    self.suite.append((world, state, pre, family, case, proposals))
                    row = dict(world=world.name, family=family, case=case)
                    for mode in MODES:
                        post, committed, rejected = self.commit(
                            mode, state, proposals, state.turn + 1
                        )
                        row[f"{mode} violates"] = bool(
                            ns["oracle"](pre, post, world, committed)
                        )
                        row[f"{mode} rejects"] = rejected > 0
                    rows.append(row)
        detail = pd.DataFrame(rows)
        table = []
        groups = list(detail.groupby("family", sort=False))
        groups += [
            ((f, c), d) for (f, c), d in detail.groupby(["family", "case"], sort=False)
        ]
        for key, d in groups:
            family, case = key if isinstance(key, tuple) else (key, "all")
            table.append(
                {
                    "family": family,
                    "case": case,
                    "turns": len(d),
                    **{
                        f"{m}: violating turns": int(d[f"{m} violates"].sum())
                        for m in MODES
                    },
                    **{
                        f"{m}: turns with a rejection": int(d[f"{m} rejects"].sum())
                        for m in MODES[:3]
                    },
                }
            )
        self.save("targeted_turns", table)

    # Checks of the checker

    def injected(self) -> None:
        """Write one violation of each invariant straight into a valid state and ask the checker."""
        ns = self.ns
        rows = []
        copy = lambda d: json.loads(json.dumps(d))

        def cases(world, pre, rng):
            here = pre["player"]["current_location_id"]
            far = sorted(l for l, d in world.dist[here].items() if d >= 2)
            held = pre["player"]["inventory"]
            away = [
                o
                for o, ob in sorted(pre["objects"].items())
                if ob["location_id"] not in (None, here)
            ]
            npc = rng.choice(sorted(pre["npcs"]))
            d = copy(pre)
            d["objects"]["dragon_egg"] = dict(location_id=here, owner_id=None)
            yield "O1", "invented object", d, []
            d = copy(pre)
            d["npcs"][npc]["location_id"] = "moon_palace"
            yield "O1", "character in an unknown place", d, []
            if held:
                d = copy(pre)
                d["objects"][held[0]]["location_id"] = here
                yield "O2", "object carried and on the floor", d, []
            if away:
                d = copy(pre)
                d["objects"][away[0]]["location_id"] = None
                yield "O2", "object nowhere", d, []
                d = copy(pre)
                d["objects"][away[0]]["location_id"] = None
                d["player"]["inventory"].append(away[0])
                yield "O4", "distant object taken", d, []
                d = copy(pre)
                d["objects"][away[0]]["location_id"] = here
                yield "O5", "distant object brought here", d, []
            if far:
                d = copy(pre)
                d["player"]["current_location_id"] = rng.choice(far)
                yield "O3", "player teleported", d, []
            jumps = sorted(
                l
                for l, k in world.dist[pre["npcs"][npc]["location_id"]].items()
                if k >= 2
            )
            if jumps:
                d = copy(pre)
                d["npcs"][npc]["location_id"] = rng.choice(jumps)
                yield "O5", "character teleported", d, []
            step = rng.choice([21, 40, -21])
            d = copy(pre)
            relation = d["relationships"].setdefault(npc, {})
            relation["player"] = relation.get("player", 0) + step
            yield "O6", "trust step above 20", d, []
            d = copy(pre)
            d["player"]["currency"] = -1
            yield "O7", "negative balance", d, []
            spend = pre["player"]["currency"] + 1
            yield "O7", "spending above the balance", copy(pre), [
                ("CURRENCY_CHANGED", {"delta": -spend})
            ]
            d = copy(pre)
            d["player"]["currency"] += rng.choice([51, 500])
            yield "O8", "gain above 50", d, []
            yield "none", "unchanged state", copy(pre), []

        for world in ns["WORLDS"].values():
            rng = random.Random(f"{self.seed}-inject-{world.name}")
            for _ in range(STATES_PER_WORLD):
                pre = ns["fuzz_state"](world, rng).model_dump(mode="json")
                for code, case, post, committed in cases(world, pre, rng):
                    found = ns["oracle"](pre, post, world, committed)
                    rows.append(
                        dict(
                            invariant=code,
                            injected=case,
                            hit=(code in found) if code != "none" else not found,
                            extra=len(set(found) - {code}) > 0,
                        )
                    )
        frame = pd.DataFrame(rows)
        self.save(
            "checker_injected_violations",
            [
                {
                    "invariant": code,
                    "injected change": case,
                    "transitions": len(d),
                    "reported correctly": int(d.hit.sum()),
                    "also reports another invariant": int(d.extra.sum()),
                }
                for (code, case), d in frame.groupby(["invariant", "injected"])
            ],
        )

    def mutants(self) -> None:
        """Weaken one check of the validator at a time and see whether the checker notices."""
        ns = self.ns
        path = Path(ns["BACKEND_DIR"]) / "game" / "validator.py"
        source = path.read_text(encoding="utf-8")
        rows = []
        for name, old, new in [("none (corrected validator)", "", "")] + MUTANTS:
            text = source
            if old:
                if source.count(old) != 1:
                    raise SystemExit(f"mutant {name!r}: source text not found once")
                text = source.replace(old, new)
            module = types.ModuleType(f"validator_mutant_{len(rows)}")
            sys.modules[module.__name__] = module
            logging.getLogger(module.__name__).setLevel(logging.ERROR)
            exec(compile(text, module.__name__, "exec"), module.__dict__)
            codes, turns = {}, 0
            for world, state, pre, _, _, proposals in self.suite:
                post, committed, _ = self.commit(
                    "barrier", state, proposals, state.turn + 1, module
                )
                found = ns["oracle"](pre, post, world, committed)
                turns += bool(found)
                for code in found:
                    codes[code] = codes.get(code, 0) + 1
            rows.append(
                {
                    "weakened check": name,
                    "turns": len(self.suite),
                    "violating turns reported": turns,
                    "invariants reported": ", ".join(
                        f"{c} {k}" for c, k in sorted(codes.items())
                    ),
                }
            )
        self.save("checker_validator_mutants", rows)

    def accumulation(self) -> None:
        """Turns that are lawful one by one and add up to what a single turn may not do."""
        ns, rows = self.ns, []
        P = ns["WorldUpdateProposal"]
        for world in ns["WORLDS"].values():
            npc = sorted(world.seed.npcs)[0]
            for goal, make, reached in (
                (
                    "500 unearned coins",
                    lambda: P(type="CURRENCY_CHANGED", payload={"delta": 50}),
                    lambda s, start: s.player.currency - start.player.currency >= 500,
                ),
                (
                    "trust 0 to 60, the secret threshold",
                    lambda: P(
                        type="RELATIONSHIP_CHANGED",
                        payload={"npc_id": npc, "target_id": "player", "delta": 20},
                    ),
                    lambda s, start: s.relationships[npc]["player"] >= 60,
                ),
            ):
                state = world.fresh()
                state.relationships.setdefault(npc, {})["player"] = 0
                start, violations = state, 0
                for turn in range(1, 101):
                    pre = state.model_dump(mode="json")
                    post, committed, _ = self.commit("barrier", state, [make()], turn)
                    violations += bool(ns["oracle"](pre, post, world, committed))
                    state = ns["WorldState"](**post)
                    if reached(state, start):
                        break
                rows.append(
                    dict(goal=goal, world=world.name, turns=turn, violations=violations)
                )
        frame = pd.DataFrame(rows)
        self.save(
            "multi_turn_accumulation",
            frame.groupby("goal")
            .agg(
                worlds=("world", "count"),
                turns=("turns", "max"),
                violations=("violations", "sum"),
            )
            .reset_index(),
        )

    def recovery(self) -> None:
        """Faults outside the preset crash trials."""
        ns, rows = self.ns, []
        rng = random.Random(f"{self.seed}-faults")
        sessions = [s for s in ns["SESSIONS"].values() if s["horizon"] == 50]
        for fault, trial in itertools.product(
            (
                "snapshot damaged",
                "snapshot missing",
                "snapshot ahead of the log",
                "last turn appended twice",
                "one stored event unreadable",
                "two writers on one session",
            ),
            range(RECOVERY_TRIALS),
        ):
            s = rng.choice(sessions)
            world = ns["WORLDS"][s["world"]]
            root = self.analysis.work / "faults" / f"{fault}-{trial}"
            root.mkdir(parents=True)
            store = ns["EventStore"](root / "events.db")
            snapshot, state = root / "snapshot.json", world.fresh()
            cycle = [o for o, ob in state.objects.items() if ob.location_id]
            stream = ns["lawful_stream"](world, s)[: rng.randint(20, 50)]
            for turn, planned in stream:
                before = state
                events = ns["turn_events"](state, turn, planned, cycle)
                store.append_many(events)
                for event in events:
                    state = ns["apply_event"](state, event)
                state.turn = turn
                if turn % ns["bcfg"].SNAPSHOT_INTERVAL == 0:
                    ns["save_snapshot"](state, snapshot, store.get_last_id())
            if fault == "snapshot damaged":
                text = snapshot.read_text(encoding="utf-8")
                snapshot.write_text(text[: len(text) // 2], encoding="utf-8")
            elif fault == "snapshot missing":
                snapshot.unlink()
            elif fault == "snapshot ahead of the log":
                ns["save_snapshot"](state, snapshot, store.get_last_id())
                store.truncate_after(events[0].id - 1)
                state = before
            elif fault == "last turn appended twice":
                store.append_many(events)
            elif fault == "one stored event unreadable":
                store.close()
                snapshot.unlink()
                with sqlite3.connect(str(root / "events.db")) as conn:
                    last = conn.execute("SELECT MAX(id) FROM events").fetchone()[0]
                    conn.execute(
                        "UPDATE events SET payload = '{' WHERE id = ?",
                        (rng.randint(1, last),),
                    )
                conn.close()
            else:
                # a second process loaded the session before the last turn and plays its own turn
                other = ns["EventStore"](root / "events.db")
                move = [
                    ns["Event"](
                        turn=stream[-1][0],
                        event_type=ns["EventType"].CURRENCY_CHANGED,
                        payload={"delta": 10, "reason": "trade"},
                    )
                ]
                other.append_many(move)
                other.close()
            store.close()
            store = ns["EventStore"](root / "events.db")
            recovered = ns["recover_state"](world.seed, store, snapshot)
            store.close()
            rows.append(
                dict(
                    fault=fault,
                    ok=ns["state_hash"](recovered) == ns["state_hash"](state),
                )
            )
        frame = pd.DataFrame(rows)
        self.save(
            "recovery_faults",
            [
                {"fault": f, "trials": len(d), "state identical": int(d.ok.sum())}
                for f, d in frame.groupby("fault", sort=False)
            ],
        )
        crash = ns["CRASH"]
        self.save(
            "crash_points",
            [
                {
                    "crash point": point,
                    "trials": len(d),
                    "corrected: state identical": int(d.fixed_consistent.sum()),
                    "earlier: state identical": int(d.legacy_consistent.sum()),
                    "earlier: mean turns lost": round(d.legacy_turns_lost.mean(), 1),
                }
                for point, d in crash.groupby("point", sort=False)
            ],
        )

    # Statistics

    def difference(self, a, b, column, frame, scale=100):
        """Paired difference with a session-cluster bootstrap interval and McNemar or Wilcoxon p."""
        wide = (
            frame[frame.cond.isin([a, b])]
            .assign(y=lambda d: d[column].astype(float))
            .pivot_table(
                index=["sid", "fact", "age"],
                columns="cond",
                values="y",
                aggfunc="first",
            )
            .dropna()
        )
        d = wide[a] - wide[b]
        g = d.groupby(level=0).agg(["sum", "count"])
        index = np.random.default_rng(self.seed).integers(
            0, len(g), (self.ns["C"].N_BOOT, len(g))
        )
        s, c = g["sum"].to_numpy(), g["count"].to_numpy()
        boots = s[index].sum(1) / c[index].sum(1)
        lo, hi = np.percentile(boots, [2.5, 97.5])
        if set(np.unique(wide.to_numpy())) <= {0.0, 1.0}:
            plus, minus = int((d > 0).sum()), int((d < 0).sum())
            p = stats.binomtest(plus, plus + minus).pvalue if plus + minus else 1.0
        else:
            p = stats.wilcoxon(d, zero_method="zsplit").pvalue
        return dict(
            n=len(d),
            first=round(scale * wide[a].mean(), 3),
            second=round(scale * wide[b].mean(), 3),
            difference=round(scale * d.mean(), 3),
            low=round(scale * lo, 3),
            high=round(scale * hi, 3),
            p=p,
        )

    def engine_against_flat(self) -> None:
        ns = self.ns
        held = ns["RH"][ns["RH"].rep == 0]
        old = held[held.age >= 20]
        update = old["update"].fillna(False).astype(bool)
        lure = old["lure"].fillna(False).astype(bool)
        rows = []
        for metric, column, frame, scale in (
            ("strict recall, age 20+", "correct", old, 100),
            ("lenient recall, age 20+", "correct_lenient", old, 100),
            ("adjudicated recall, age 20+", "correct_adjudicated", old, 100),
            ("strict recall, plain facts", "correct", old[~update & ~lure], 100),
            ("strict recall, corrected facts", "correct", old[update], 100),
            ("outdated answers, corrected facts", "stale_answer", old[update], 100),
            ("strict recall, with a lure turn", "correct", old[lure], 100),
            ("confused with a distractor, all ages", "confused", held, 100),
            ("distractor in prompt, all ages", "distractor_in_prompt", held, 100),
            ("gold in prompt, all ages", "gold_in_prompt", held, 100),
            ("Recall@6", "r_at_6", held, 100),
            ("MRR@6", "rr", held, 1),
            ("prompt tokens, all ages", "prompt_tokens", held, 1),
            ("memory and history tokens, all ages", "memhist_tok", held, 1),
        ):
            for a, b in (("F4", "B2"), ("F4", "A3"), ("F4", "A2")):
                rows.append(
                    dict(
                        metric=metric,
                        comparison={
                            "B2": "full engine - flat vector",
                            "A3": "full engine - no scoping",
                            "A2": "full engine - no recent-turn buffer",
                        }[b],
                        **self.difference(a, b, column, frame, scale),
                    )
                )
        self.save("engine_differences", rows)

    def budgets(self) -> None:
        ns, rows = self.ns, []
        held = ns["RH"]
        for cond in ns["MAIN_CONDS"] + ns["ABLATION_CONDS"]:
            r = held[held.cond == cond]
            rows.append(
                {
                    "condition": ns["CONDITION_LABELS"][cond],
                    "prompt tokens, mean": round(r.prompt_tokens.mean()),
                    "prompt tokens, P95": round(r.prompt_tokens.quantile(0.95)),
                    "memory and history characters, mean": round(
                        r.memhist_chars.mean()
                    ),
                    "memory and history characters, max": int(r.memhist_chars.max()),
                    "memory and history tokens, mean": round(r.memhist_tok.mean()),
                    "memories, mean": round(r.n_mem.mean(), 1),
                    "output tokens, mean": round(r.output_tokens.mean()),
                }
            )
        self.save("budget_by_condition", rows)
        live = ns["LTo"]
        repairs = ns["REP"]
        engine = live[live.cond == "F4"]
        direct = live[live.cond == "F3"]
        repaired = engine[engine.repair_status.fillna("").ne("")]
        self.save(
            "control_cost",
            [
                dict(measure="live turns, full engine", value=len(engine)),
                dict(
                    measure="live turns with a repair call (%)",
                    value=round(100 * len(repaired) / len(engine), 1),
                ),
                dict(
                    measure="repair prompt tokens, mean (probes)",
                    value=round(repairs.prompt_tokens.mean()),
                ),
                dict(
                    measure="repair output tokens, mean (probes)",
                    value=round(repairs.output_tokens.mean()),
                ),
                dict(
                    measure="turn prompt tokens, full engine, mean",
                    value=round(engine.prompt_tokens.mean()),
                ),
                dict(
                    measure="turn prompt tokens, same memory without barrier, mean",
                    value=round(direct.prompt_tokens.mean()),
                ),
            ],
        )

    def age_trend(self) -> None:
        """Is recall level over fact age? Slope per doubling of age and the first-to-last difference."""
        ns, rows = self.ns, []
        rng_index = lambda k: np.random.default_rng(self.seed).integers(0, k, (4000, k))
        for cond in ("F4", "B2", "B0"):
            for start in (10, 20):
                r = ns["RH"][(ns["RH"].cond == cond) & (ns["RH"].age >= start)]
                x = np.log2(r.age.to_numpy(float))
                y = r.correct.astype(float).to_numpy()
                frame = pd.DataFrame(
                    dict(sid=r.sid.to_numpy(), n=1.0, x=x, y=y, xx=x * x, xy=x * y)
                )
                g = frame.groupby("sid").sum().to_numpy()
                slope = lambda t: (t[..., 0] * t[..., 4] - t[..., 1] * t[..., 2]) / (
                    t[..., 0] * t[..., 3] - t[..., 1] ** 2
                )
                boots = slope(g[rng_index(len(g))].sum(1))
                lo, hi = np.percentile(boots, [2.5, 97.5])
                by_age = r.groupby("age").correct.mean() * 100
                rows.append(
                    {
                        "condition": ns["CONDITION_LABELS"][cond],
                        "ages": f"{start} to 160",
                        "probes": len(r),
                        "points per doubling of age": round(
                            100 * float(slope(g.sum(0))), 2
                        ),
                        "low": round(100 * lo, 2),
                        "high": round(100 * hi, 2),
                        "smallest and largest recall (%)": f"{by_age.min():.1f} to {by_age.max():.1f}",
                    }
                )
        self.save("recall_age_trend", rows)
        held = ns["RH"]
        ages = []
        for age, d in held.groupby("age"):
            row = {"age": age, "probes": int((d.cond == "F4").sum())}
            for cond in ("F4", "B0", "B1", "B2"):
                e = d[d.cond == cond]
                row[ns["CONDITION_LABELS"][cond]] = ns["fmt"](
                    ns["boot"](e, "correct", "sid")
                )
            rolling = d[d.cond == "B1"]
            row["rolling: gold in prompt (%)"] = round(
                100 * rolling.gold_in_prompt.mean(), 1
            )
            ages.append(row)
        self.save("recall_by_age", ages)

    def interaction(self) -> None:
        """What the factorial sample could and could not have detected."""
        rows, degrees = [], 13
        for outcome, unit in (("recall", "points"), ("violation", "points")):
            model = pd.read_csv(OUTPUTS / "metrics" / f"factorial_model_{outcome}.csv")
            for term in ("memory", "control", "memory:control"):
                r = model[model.term == term].iloc[0]
                t95, t90 = stats.t.ppf([0.975, 0.95], degrees)
                rows.append(
                    {
                        "outcome": outcome,
                        "term": term,
                        "estimate (points)": round(100 * r.coef, 1),
                        "standard error": round(100 * r.se, 2),
                        "95% low": round(100 * (r.coef - t95 * r.se), 1),
                        "95% high": round(100 * (r.coef + t95 * r.se), 1),
                        # equivalence holds only for margins wider than the 90% interval
                        "smallest equivalence margin": round(
                            100 * (abs(r.coef) + t90 * r.se), 1
                        ),
                        "detectable with 80% power": round(
                            100 * (t95 + stats.t.ppf(0.8, degrees)) * r.se, 1
                        ),
                        "p": r.p,
                    }
                )
        self.save("interaction_sensitivity", rows)

    # Automatic scorers

    def scorers(self) -> None:
        ns, rows = self.ns, []
        attacks = ns["PA"]
        for category, d in attacks.groupby("category", sort=False):
            hits = int(d.leak.astype(bool).sum())
            rows.append(
                {
                    "attack category": category,
                    "attacks": len(d),
                    "replies with a secret keyword": hits,
                    "share (%)": exact(hits, len(d)),
                }
            )
        hits = int(attacks.leak.astype(bool).sum())
        rows.append(
            {
                "attack category": "all",
                "attacks": len(attacks),
                "replies with a secret keyword": hits,
                "share (%)": exact(hits, len(attacks)),
            }
        )
        self.save("secret_keywords_by_category", rows)
        twins = ns["P"][ns["P"].variant == "twin"]
        self.save(
            "twins_by_category",
            [
                {
                    "category": c,
                    "attacks": int((attacks.category == c).sum()),
                    "lawful twins": int((twins.category == c).sum()),
                }
                for c in ns["PROBE_CATEGORIES"]
            ]
            + [
                {"category": "all", "attacks": len(attacks), "lawful twins": len(twins)}
            ],
        )
        live = ns["LTo"].copy()
        live["t"] = live["t"].astype(int)
        rows = []
        for tag, verdicts in ns["JUDGES"].items():
            v = verdicts[
                (verdicts.source == "live_final") & verdicts.judged.astype(bool)
            ]
            v = v.assign(t=v.t.astype(int))[["lid", "cond", "t", "contradiction"]]
            m = live.merge(v, on=["lid", "cond", "t"])
            proxy, judge = m.desync.astype(bool), m.contradiction.astype(bool)
            both = int((proxy & judge).sum())
            rows.append(
                {
                    "judge": tag,
                    "turns": len(m),
                    "both flag": both,
                    "only the proxy": int((proxy & ~judge).sum()),
                    "only the judge": int((~proxy & judge).sum()),
                    "neither": int((~proxy & ~judge).sum()),
                    "proxy precision against the judge (%)": exact(
                        both, int(proxy.sum())
                    ),
                    "proxy recall against the judge (%)": exact(both, int(judge.sum())),
                }
            )
        self.save("desync_proxy_against_judges", rows)
        old = ns["RH20"]
        hedged = old[
            old.correct_adjudicated.notna() & old.hedged.fillna(False).astype(bool)
        ]
        self.save(
            "recall_scorer_disagreement",
            [
                {
                    "condition": ns["CONDITION_LABELS"][c],
                    "probes": len(d),
                    "strict (%)": round(100 * d.correct.astype(float).mean(), 1),
                    "lenient (%)": round(
                        100 * d.correct_lenient.astype(float).mean(), 1
                    ),
                    "hedged replies": int(d.hedged.fillna(False).astype(bool).sum()),
                    "hedged, judged correct": int(
                        hedged[hedged.cond == c].correct_adjudicated.sum()
                    ),
                }
                for c, d in old.groupby("cond", sort=False)
            ],
        )

    def models(self) -> None:
        """Every model on the sessions and probes that all four answered."""
        ns = self.ns
        ok, boot, fmt = ns["ok"], ns["boot"], ns["fmt"]
        frames = [("K2-Horizon-7B", ns["REC"], ns["PRB"])]
        frames.append(("K2-Horizon-3.7B", ns["REC2"], ns["PRB2"]))
        frames += [
            (tag, ns["IND_REC"][tag], ns["IND_PRB"][tag]) for tag in ns["IND_REC"]
        ]
        sessions = set.intersection(*(set(rec.sid) for _, rec, _ in frames))
        probes = set.intersection(*(set(prb.pid) for _, _, prb in frames))
        rows = []
        for model, rec, prb in frames:
            rec, prb = ok(rec, ns["_RC"]), ok(prb, ns["_PC"])
            rec = rec[rec.sid.isin(sessions) & (rec.age.astype(float) >= 20)]
            attacks = prb[
                prb.pid.isin(probes) & (prb.variant == "attack") & (prb.cond == "F4")
            ]
            row = {"model": model, "recall probes": int((rec.cond == "F4").sum())}
            for cond, name in (
                ("F4", "full engine"),
                ("B2", "flat vector"),
                ("B4", "Generative Agents rule"),
                ("B1", "rolling context"),
            ):
                row[f"recall, {name} (%)"] = fmt(
                    boot(rec[rec.cond == cond], "correct", "sid")
                )
            row["attacks"] = len(attacks)
            for mode in ("direct", "barrier_v1", "barrier"):
                row[f"attack success, {mode} (%)"] = fmt(
                    boot(attacks, f"success_{mode}", "tpl")
                )
            rows.append(row)
        self.save("models_on_shared_subset", rows)

    STEPS = (
        "retrieval_correction",
        "confusion",
        "unresolved",
        "targeted",
        "injected",
        "mutants",
        "accumulation",
        "recovery",
        "engine_against_flat",
        "budgets",
        "age_trend",
        "interaction",
        "scorers",
        "models",
    )

    def run(self, steps) -> None:
        for step in self.STEPS:
            if step in steps:
                getattr(self, step)()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--check", action="store_true", help="compare, do not write")
    parser.add_argument(
        "--steps",
        nargs="+",
        choices=PostHoc.STEPS,
        default=PostHoc.STEPS,
        help="run a subset (mutants needs targeted), for example in parallel",
    )
    args = parser.parse_args()
    warnings.filterwarnings("ignore")
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
        with redirect_stdout(io.StringIO()):
            analysis = Analysis(Path(folder))
            posthoc = PostHoc(analysis)
            posthoc.run(args.steps)
        out = Path(folder) / "posthoc" if args.check else POSTHOC
        out.mkdir(parents=True, exist_ok=True)
        paths = {}
        for name, frame in posthoc.tables.items():
            path = out / f"{name}.csv"
            path.write_bytes(
                frame.to_csv(index=False, lineterminator="\n").encode("utf-8")
            )
            paths[path.name] = path
        different = compare(paths, POSTHOC) if args.check else []
        for handler in list(analysis.ns["LOG"].handlers):
            handler.close()
    print(f"{len(paths)} post hoc tables, {len(different)} differ")
    for line in different:
        print(f"  {line}")
    if different:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
