"""Semantic zoom: collapse the full graph to system / module / class / function level."""
from __future__ import annotations

from typing import Optional

from .model import CodeGraph

LEVELS = ("system", "module", "class", "function")


def _has_child_kind(g: CodeGraph, node_id: str, kinds: set[str]) -> bool:
    return any(g.nodes[c]["kind"] in kinds for c in g.children.get(node_id, []))


def is_visible(g: CodeGraph, node_id: str, level: str) -> bool:
    n = g.nodes[node_id]
    kind = n["kind"]
    if level == "system":
        return kind == "system" and n.get("parent") is not None
    if level == "module":
        if kind == "table":
            return True
        if kind != "module":
            return False
        # a module that only holds DDL is represented by its tables
        return any(
            g.nodes[d]["kind"] != "table"
            and not (g.nodes[d]["kind"] == "file" and _has_child_kind(g, d, {"table"})
                     and not _has_child_kind(g, d, {"class", "function", "paragraph"}))
            for d in g.descendants(node_id)
        )
    if level == "class":
        if kind in ("class", "table", "api"):
            return kind != "class" or g.nodes.get(n.get("parent") or "", {}).get("kind") == "file"
        if kind == "file":
            return not _has_child_kind(g, node_id, {"class", "table"}) or _has_child_kind(g, node_id, {"function", "paragraph"})
        return False
    # function level
    if kind in ("function", "paragraph", "table", "api"):
        return True
    if kind in ("class", "file"):
        return not g.children.get(node_id)
    return False


def representative(g: CodeGraph, node_id: str, level: str, cache: dict) -> Optional[str]:
    if node_id in cache:
        return cache[node_id]
    rep = None
    for a in g.ancestors(node_id):
        if is_visible(g, a, level):
            rep = a
            break
    cache[node_id] = rep
    return rep


def display_parent(g: CodeGraph, node_id: str, level: str) -> Optional[str]:
    kinds = {"system": set(), "module": {"system"}, "class": {"module"}, "function": {"class", "file"}}[level]
    if not kinds:
        return None
    for a in g.ancestors(node_id)[1:]:
        n = g.nodes[a]
        if n["kind"] in kinds and n.get("parent") is not None:
            return a
    return None


def aggregate(g: CodeGraph, level: str = "module", focus: Optional[str] = None) -> dict:
    if level not in LEVELS:
        level = "module"
    cache: dict = {}
    visible = [nid for nid in g.nodes if is_visible(g, nid, level)]
    agg: dict[tuple, dict] = {}
    for e in g.edges:
        if e["kind"] == "contains":
            continue
        s = representative(g, e["source"], level, cache)
        t = representative(g, e["target"], level, cache)
        if not s or not t or s == t:
            continue
        key = (s, t, e["kind"])
        if key in agg:
            agg[key]["weight"] += e.get("weight", 1)
            agg[key]["confidence"] = max(agg[key]["confidence"], e["confidence"])
        else:
            agg[key] = {"source": s, "target": t, "kind": e["kind"], "confidence": e["confidence"],
                        "weight": e.get("weight", 1)}
    keep = set(visible)
    context: set[str] = set()
    if focus and focus in g.nodes:
        inner = {v for v in visible if focus in g.ancestors(v)}
        if not inner and is_visible(g, focus, level):
            inner = {focus}
        for e in agg.values():
            if e["source"] in inner and e["target"] not in inner:
                context.add(e["target"])
            elif e["target"] in inner and e["source"] not in inner:
                context.add(e["source"])
        keep = inner | context
    edges = [e for e in agg.values() if e["source"] in keep and e["target"] in keep]
    out_nodes = []
    parents: set[str] = set()
    for nid in keep:
        n = dict(g.nodes[nid])
        dp = display_parent(g, nid, level)
        n["display_parent"] = dp
        n["context"] = nid in context
        if dp:
            parents.add(dp)
        out_nodes.append(n)
    for pid in parents:
        p = dict(g.nodes[pid])
        p["display_parent"] = None
        p["compound"] = True
        out_nodes.append(p)
    return {"level": level, "focus": focus, "nodes": out_nodes, "edges": edges}
