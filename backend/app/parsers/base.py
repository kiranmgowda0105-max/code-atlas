"""Parser plumbing shared by all language parsers.

Every parser implements ``BaseParser.parse(path, text) -> (nodes, edges)``.
Nodes are plain dicts following the Node schema. Edges may point at a concrete
node id (``target``) or carry a symbolic ``ref`` that is resolved later by the
linker once every file has been parsed (cross-file / cross-language links).
"""
from __future__ import annotations

import bisect
import re
from dataclasses import dataclass, field
from typing import Any, Optional


def make_node(id: str, label: str, kind: str, language: str, file: Optional[str] = None,
              line_start: Optional[int] = None, line_end: Optional[int] = None,
              parent: Optional[str] = None, complexity: int = 1, **extra: Any) -> dict:
    node = {
        "id": id,
        "label": label,
        "kind": kind,
        "language": language,
        "file": file,
        "line_start": line_start,
        "line_end": line_end,
        "parent": parent,
        "loc": (line_end - line_start + 1) if (line_start and line_end) else 0,
        "metrics": {"fan_in": 0, "fan_out": 0, "complexity": complexity},
        "flags": [],
        "tags": [],
        "signature": None,
    }
    node.update(extra)
    return node


@dataclass
class RawEdge:
    source: str
    kind: str
    target: Optional[str] = None
    ref: Optional[dict] = None
    confidence: float = 1.0
    line: Optional[int] = None
    ops: Optional[str] = None  # SQL operations on a table edge: any of "CRUD"


@dataclass
class FileResult:
    nodes: list[dict] = field(default_factory=list)
    edges: list[RawEdge] = field(default_factory=list)
    meta: dict = field(default_factory=dict)
    unresolved: int = 0


class BaseParser:
    language: str = "unknown"
    extensions: tuple[str, ...] = ()

    def parse(self, path: str, text: str) -> FileResult:  # pragma: no cover - interface
        raise NotImplementedError

    # Resolve symbolic refs produced by this parser. Returns [(target_id, confidence)].
    def resolve(self, ref: dict, index: "SymbolIndex") -> list[tuple[str, float]]:
        return []


class SymbolIndex:
    """Global lookup tables used by the linker."""

    def __init__(self) -> None:
        self.nodes: dict[str, dict] = {}
        self.java_classes: dict[str, list[str]] = {}      # simple name -> [fqcn]
        self.java_methods: dict[str, list[str]] = {}      # method name -> [node ids]
        self.cobol_programs: dict[str, str] = {}          # PROGRAM-ID -> file node id
        self.copybooks: dict[str, str] = {}               # COPY name -> file node id
        self.py_modules: dict[str, list[str]] = {}        # dotted suffix -> [file node ids]
        self.py_functions: dict[str, list[str]] = {}      # bare name -> [node ids]
        self.tables: dict[str, str] = {}                  # TABLE -> node id

    def add(self, node: dict) -> None:
        self.nodes[node["id"]] = node


class LineIndex:
    """Map character offsets to 1-based line numbers."""

    def __init__(self, text: str) -> None:
        self.starts = [0] + [m.end() for m in re.finditer(r"\n", text)]

    def line(self, offset: int) -> int:
        return bisect.bisect_right(self.starts, offset)


_SQL_START = re.compile(r"^\s*(select|insert|update|delete|with|merge|declare|create\s+view)\b", re.I)
_WRITE_PATTERNS = [
    re.compile(r"\binsert\s+into\s+([A-Za-z_][\w.$#]*)", re.I),
    re.compile(r"\bupdate\s+([A-Za-z_][\w.$#]*)\s+set\b", re.I),
    re.compile(r"\bdelete\s+from\s+([A-Za-z_][\w.$#]*)", re.I),
    re.compile(r"\bmerge\s+into\s+([A-Za-z_][\w.$#]*)", re.I),
]
_READ_PATTERNS = [
    re.compile(r"(?<!delete\s)\bfrom\s+([A-Za-z_][\w.$#]*)", re.I),
    re.compile(r"\bjoin\s+([A-Za-z_][\w.$#]*)", re.I),
]
_NOT_TABLES = {"DUAL", "SYSDUMMY1", "SYSIBM", "TABLE", "LATERAL", "UNNEST", "SELECT"}


def looks_like_sql(s: str) -> bool:
    return bool(_SQL_START.match(s))


def extract_sql_tables(sql: str) -> tuple[set[str], set[str]]:
    """Return (reads, writes) table names (upper-case, schema stripped)."""
    reads: set[str] = set()
    writes: set[str] = set()
    norm = re.sub(r"\s+", " ", sql)
    for pat in _WRITE_PATTERNS:
        for m in pat.finditer(norm):
            writes.add(m.group(1).split(".")[-1].upper())
    for pat in _READ_PATTERNS:
        for m in pat.finditer(norm):
            start = m.start()
            before = norm[max(0, start - 8):start].upper()
            if before.rstrip().endswith("DELETE"):
                continue
            reads.add(m.group(1).split(".")[-1].upper())
    reads -= _NOT_TABLES
    writes -= _NOT_TABLES
    return reads, writes


_OP_PATTERNS = [
    ("C", re.compile(r"\binsert\s+into\s+([A-Za-z_][\w.$#]*)", re.I)),
    ("U", re.compile(r"\bupdate\s+([A-Za-z_][\w.$#]*)\s+set\b", re.I)),
    ("D", re.compile(r"\bdelete\s+from\s+([A-Za-z_][\w.$#]*)", re.I)),
    ("C", re.compile(r"\bmerge\s+into\s+([A-Za-z_][\w.$#]*)", re.I)),
    ("U", re.compile(r"\bmerge\s+into\s+([A-Za-z_][\w.$#]*)", re.I)),
]
_OP_ORDER = "CRUD"


def extract_sql_ops(sql: str) -> dict[str, str]:
    """Return {TABLE: ops} where ops is a subset of "CRUD" in that order."""
    found: dict[str, set[str]] = {}
    norm = re.sub(r"\s+", " ", sql)
    for op, pat in _OP_PATTERNS:
        for m in pat.finditer(norm):
            found.setdefault(m.group(1).split(".")[-1].upper(), set()).add(op)
    reads, _ = extract_sql_tables(sql)
    for t in reads:
        found.setdefault(t, set()).add("R")
    return {t: "".join(o for o in _OP_ORDER if o in ops) for t, ops in found.items() if t not in _NOT_TABLES}


def sql_edges(src: str, sql: str, line: Optional[int]) -> list[RawEdge]:
    """reads/writes edges for one SQL statement, each tagged with its CRUD ops."""
    out = []
    for table, ops in extract_sql_ops(sql).items():
        kind = "writes" if any(o in ops for o in "CUD") else "reads"
        out.append(RawEdge(src, kind, ref={"type": "table", "name": table}, line=line, ops=ops))
    return out
