"""In-memory unified code graph."""
from __future__ import annotations

from collections import defaultdict
from typing import Iterable, Optional


class CodeGraph:
    def __init__(self, analysis_id: str, name: str, nodes: dict[str, dict], edges: list[dict],
                 files: dict[str, str], stats: dict) -> None:
        self.id = analysis_id
        self.name = name
        self.nodes = nodes
        self.edges = edges
        self.files = files
        self.stats = stats
        self.extras: dict = {}  # crud / rules / modernize, computed once at build time
        self.children: dict[str, list[str]] = defaultdict(list)
        self.out: dict[str, list[dict]] = defaultdict(list)
        self.inc: dict[str, list[dict]] = defaultdict(list)
        for n in nodes.values():
            if n.get("parent"):
                self.children[n["parent"]].append(n["id"])
        for e in edges:
            if e["kind"] == "contains":
                continue
            self.out[e["source"]].append(e)
            self.inc[e["target"]].append(e)

    # ---------------------------------------------------------------- hierarchy
    def ancestors(self, node_id: str) -> list[str]:
        """node itself first, root last."""
        chain = []
        cur: Optional[str] = node_id
        seen = set()
        while cur and cur in self.nodes and cur not in seen:
            seen.add(cur)
            chain.append(cur)
            cur = self.nodes[cur].get("parent")
        return chain

    def descendants(self, node_id: str) -> list[str]:
        out, stack = [], list(self.children.get(node_id, []))
        while stack:
            c = stack.pop()
            out.append(c)
            stack.extend(self.children.get(c, []))
        return out

    def ancestor_of_kind(self, node_id: str, kinds: Iterable[str]) -> Optional[str]:
        kinds = set(kinds)
        for a in self.ancestors(node_id):
            if self.nodes[a]["kind"] in kinds:
                return a
        return None

    def module_of(self, node_id: str) -> Optional[str]:
        return self.ancestor_of_kind(node_id, ["module"])

    def display_name(self, node_id: str) -> str:
        n = self.nodes[node_id]
        if n["kind"] in ("function", "paragraph"):
            parent = self.nodes.get(n.get("parent") or "")
            if parent and parent["kind"] in ("class", "file"):
                plabel = parent["label"].rsplit(".", 1)[0] if parent["kind"] == "file" else parent["label"]
                return f"{plabel}.{n['label']}"
        if n["kind"] == "file" and n["language"] == "cobol":
            return n["label"].rsplit(".", 1)[0]
        return n["label"]

    def cite(self, node_id: str) -> Optional[dict]:
        n = self.nodes.get(node_id)
        if not n or not n.get("file"):
            return None
        line = n.get("line_start") or 1
        return {"file": n["file"], "line": line, "node_id": node_id,
                "label": f"{n['file'].rsplit('/', 1)[-1]}:{line}"}

    def to_dict(self) -> dict:
        return {
            "analysis_id": self.id,
            "stats": self.stats,
            "nodes": list(self.nodes.values()),
            "edges": self.edges,
            "extras": self.extras,
        }
