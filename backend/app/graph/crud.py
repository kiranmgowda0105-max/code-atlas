"""CRUD matrix: which program creates, reads, updates or deletes which table.

Rows are "programs" at the level a mainframe analyst thinks in: a COBOL program,
a Java class, a Python module, a JCL step. Columns are DB2 tables and datasets.
Each cell carries the operations (subset of "CRUD") and file:line evidence.
"""
from __future__ import annotations

from collections import defaultdict

from .model import CodeGraph

OPS = "CRUD"


def _program_of(g: CodeGraph, nid: str) -> str:
    """Roll a function/paragraph up to its program-level owner."""
    n = g.nodes[nid]
    if n["kind"] == "function" and "jcl-step" in n.get("tags", []):
        return nid
    for a in g.ancestors(nid):
        k = g.nodes[a]["kind"]
        if k == "class" and "jcl-job" not in g.nodes[a].get("tags", []):
            return a
        if k == "file":
            return a
    return nid


def _ops_of(e: dict) -> str:
    if e.get("ops"):
        return e["ops"]
    return "U" if e["kind"] == "writes" else "R"


def crud_matrix(g: CodeGraph) -> dict:
    cells: dict[tuple[str, str], dict] = {}
    for e in g.edges:
        if e["kind"] not in ("reads", "writes"):
            continue
        t = e["target"]
        if t not in g.nodes or g.nodes[t]["kind"] != "table":
            continue
        prog = _program_of(g, e["source"])
        key = (prog, t)
        cell = cells.setdefault(key, {"program": prog, "table": t, "ops": "", "evidence": []})
        ops = _ops_of(e)
        cell["ops"] = "".join(o for o in OPS if o in cell["ops"] + ops)
        src = g.nodes[e["source"]]
        cell["evidence"].append({
            "node_id": e["source"], "label": g.display_name(e["source"]), "ops": ops,
            "file": src.get("file"), "line": e.get("line") or src.get("line_start"),
        })

    programs = sorted({c["program"] for c in cells.values()},
                      key=lambda p: (g.nodes[p]["language"], g.display_name(p)))
    tables = sorted({c["table"] for c in cells.values()},
                    key=lambda t: ("dataset" in g.nodes[t].get("tags", []), g.nodes[t]["label"]))

    per_table = []
    for t in tables:
        tc = [c for c in cells.values() if c["table"] == t]
        by_op: dict[str, list[str]] = defaultdict(list)
        langs_writing: set[str] = set()
        for c in tc:
            for o in c["ops"]:
                by_op[o].append(c["program"])
            if any(o in c["ops"] for o in "CUD"):
                langs_writing.add(g.nodes[c["program"]]["language"])
        flags = []
        if len(langs_writing) > 1:
            flags.append("multi-language writers")
        if not any(o in by_op for o in "CUD"):
            flags.append("read-only here (fed from outside this codebase)")
        if "R" not in by_op:
            flags.append("written but never read here")
        per_table.append({
            "table": t, "label": g.nodes[t]["label"],
            "kind": "dataset" if "dataset" in g.nodes[t].get("tags", []) else "table",
            "creators": by_op.get("C", []), "readers": by_op.get("R", []),
            "updaters": by_op.get("U", []), "deleters": by_op.get("D", []),
            "writer_languages": sorted(langs_writing), "flags": flags,
        })

    return {
        "programs": [{"id": p, "label": g.display_name(p), "language": g.nodes[p]["language"],
                      "kind": g.nodes[p]["kind"], "file": g.nodes[p].get("file")} for p in programs],
        "tables": [{"id": t, "label": g.nodes[t]["label"],
                    "kind": "dataset" if "dataset" in g.nodes[t].get("tags", []) else "table"} for t in tables],
        "cells": sorted(cells.values(), key=lambda c: (c["program"], c["table"])),
        "per_table": per_table,
    }
