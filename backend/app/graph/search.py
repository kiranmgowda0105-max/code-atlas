"""Fuzzy node search."""
from __future__ import annotations

import re

from .model import CodeGraph

KIND_BOOST = {"function": 6, "paragraph": 6, "class": 8, "table": 8, "api": 5, "file": 4, "module": 3, "system": 0}


def _subsequence(q: str, s: str) -> bool:
    it = iter(s)
    return all(c in it for c in q)


def score(q: str, label: str) -> int:
    l = label.lower()
    if l == q:
        return 100
    if l.startswith(q):
        return 80
    if q in l:
        return 60
    words = re.findall(r"[A-Z]?[a-z]+|[A-Z]+(?![a-z])|\d+", label)
    initials = "".join(w[0] for w in words).lower()
    if initials.startswith(q):
        return 50
    if len(q) >= 3 and _subsequence(q, l):
        return 25
    return 0


def search(g: CodeGraph, q: str, limit: int = 20) -> list[dict]:
    q = q.strip().lower().rstrip("()")
    if not q:
        return []
    hits = []
    for n in g.nodes.values():
        if n.get("parent") is None:
            continue
        s = score(q, n["label"])
        if s == 0 and q in n["id"].lower():
            s = 20
        if s:
            hits.append((s + KIND_BOOST.get(n["kind"], 0), n))
    hits.sort(key=lambda x: (-x[0], len(x[1]["label"])))
    return [{"id": n["id"], "label": n["label"], "display": g.display_name(n["id"]), "kind": n["kind"],
             "language": n["language"], "file": n.get("file"), "line": n.get("line_start"), "score": s}
            for s, n in hits[:limit]]
