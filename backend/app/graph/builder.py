"""Turns a set of source files into a unified, multi-language CodeGraph.

Pipeline: detect language -> parse each file -> build hierarchy
(system > subsystem > module > file > class > function) -> link symbolic
references across files/languages -> metrics.
"""
from __future__ import annotations

import logging
import posixpath
import re
import time
import uuid
from collections import defaultdict

from ..parsers import BY_LANGUAGE, SymbolIndex, parser_for
from ..parsers.base import make_node
from .model import CodeGraph

log = logging.getLogger("codeatlas")

SUBSYSTEM_LABELS = {
    "java": "Java Services",
    "cobol": "COBOL Batch",
    "python": "Python",
    "sql": "Database",
    "jcl": "Batch Jobs (JCL)",
}
TEST_RE = re.compile(r"(^|/)(tests?|__tests__)(/|$)|(^|/)test_[^/]*\.py$|Test\.java$")


def _module_for(path: str, language: str, meta: dict) -> tuple[str, str]:
    if TEST_RE.search(path):
        return f"{language}:tests", "tests"
    if language == "java" and meta.get("package"):
        pkg = meta["package"]
        return f"java:{pkg}", pkg.rsplit(".", 1)[-1]
    d = posixpath.dirname(path)
    return f"{language}:{d or '.'}", (posixpath.basename(d) if d else "(root)")


def build_graph(files: dict[str, str], name: str, analysis_id: str | None = None) -> CodeGraph:
    t0 = time.perf_counter()
    analysis_id = analysis_id or uuid.uuid4().hex[:10]
    nodes: dict[str, dict] = {}
    raw_edges = []
    unresolved = 0
    file_lang: dict[str, str] = {}
    lang_files: dict[str, int] = defaultdict(int)
    kept_files: dict[str, str] = {}

    root_id = "sys:root"
    nodes[root_id] = make_node(root_id, name, "system", "multi", signature="system")

    for path in sorted(files):
        parser = parser_for(path)
        if parser is None:
            continue
        text = files[path]
        try:
            result = parser.parse(path, text)
        except Exception:  # never let one odd file kill the analysis
            n_lines = text.count("\n") + 1
            fid = f"{parser.language}:{path}"
            node = make_node(fid, posixpath.basename(path), "file", parser.language, path, 1, n_lines)
            node["flags"].append("parse-error")
            nodes[fid] = node
            result = None
        kept_files[path] = text
        file_lang[path] = parser.language
        lang_files[parser.language] += 1
        file_node_id = None
        if result is not None:
            unresolved += result.unresolved
            for n in result.nodes:
                if n["id"] in nodes and n["kind"] == "table":
                    continue  # duplicate DDL
                nodes[n["id"]] = n
                if n["kind"] == "file":
                    file_node_id = n["id"]
            for e in result.edges:
                raw_edges.append((parser.language, e))
        else:
            file_node_id = f"{parser.language}:{path}"
        # hierarchy: subsystem / module
        lang = parser.language
        sub_id = f"sub:{lang}"
        if sub_id not in nodes:
            nodes[sub_id] = make_node(sub_id, SUBSYSTEM_LABELS.get(lang, lang.title()), "system", lang,
                                      parent=root_id, signature="subsystem")
        mkey, mlabel = _module_for(path, lang, result.meta if result else {})
        mod_id = f"mod:{mkey}"
        if mod_id not in nodes:
            nodes[mod_id] = make_node(mod_id, mlabel, "module", lang, parent=sub_id,
                                      signature=mkey.split(":", 1)[1])
            if mlabel == "tests":
                nodes[mod_id]["tags"].append("tests")
        if file_node_id and file_node_id in nodes:
            nodes[file_node_id]["parent"] = mod_id

    # ---------------------------------------------------------------- index
    index = SymbolIndex()
    for n in nodes.values():
        index.add(n)
        nid, kind = n["id"], n["kind"]
        if n["language"] == "java" and kind == "class":
            fq = nid[len("java:"):]
            index.java_classes.setdefault(fq.rsplit(".", 1)[-1], []).append(fq)
        elif n["language"] == "java" and kind == "function":
            index.java_methods.setdefault(n["label"], []).append(nid)
        elif n["language"] == "cobol" and kind == "file":
            if n.get("_program"):
                index.cobol_programs[n["_program"]] = nid
            if n.get("_copybook"):
                index.copybooks[n["_copybook"]] = nid
        elif n["language"] == "python" and kind == "file" and n.get("_module"):
            parts = n["_module"].split(".")
            for i in range(len(parts)):
                index.py_modules.setdefault(".".join(parts[i:]), []).append(nid)
        elif n["language"] == "python" and kind == "function":
            index.py_functions.setdefault(n["label"], []).append(nid)
        elif kind == "table":
            index.tables[n["label"].upper()] = nid
    # prefer shortest module path match first
    for k in index.py_modules:
        index.py_modules[k].sort(key=lambda i: len(i))

    # ---------------------------------------------------------------- link
    edge_map: dict[tuple, dict] = {}

    def add_edge(s: str, t: str, kind: str, conf: float, line: int | None = None, ops: str | None = None) -> None:
        if s == t or s not in nodes or t not in nodes:
            return
        key = (s, t, kind)
        if ops:
            prev = edge_map.get(key, {}).get("ops", "")
            ops = "".join(o for o in "CRUD" if o in prev + ops)
        if key in edge_map:
            if ops:
                edge_map[key]["ops"] = ops
            edge_map[key]["weight"] += 1
            edge_map[key]["confidence"] = max(edge_map[key]["confidence"], conf)
            if edge_map[key].get("line") is None:
                edge_map[key]["line"] = line
        else:
            edge_map[key] = {"source": s, "target": t, "kind": kind, "confidence": round(conf, 2), "weight": 1,
                             "line": line}
            if ops:
                edge_map[key]["ops"] = ops

    inferred_mod = None
    for lang, e in raw_edges:
        if e.target:
            add_edge(e.source, e.target, e.kind, e.confidence, e.line, e.ops)
            continue
        ref = e.ref or {}
        if ref.get("type") == "table":
            tname = ref["name"].upper()
            tid = index.tables.get(tname)
            if tid is None:
                if not re.fullmatch(r"[A-Z_][A-Z0-9_$#]*", tname) or len(tname) < 2:
                    continue
                if inferred_mod is None:
                    if "sub:sql" not in nodes:
                        nodes["sub:sql"] = make_node("sub:sql", "Database", "system", "sql", parent=root_id,
                                                     signature="subsystem")
                    inferred_mod = "mod:sql:(inferred)"
                    nodes[inferred_mod] = make_node(inferred_mod, "inferred tables", "module", "sql",
                                                    parent="sub:sql", signature="tables referenced in code")
                tid = f"table:{tname}"
                nodes[tid] = make_node(tid, tname, "table", "sql", parent=inferred_mod,
                                       signature=f"TABLE {tname} (inferred from SQL in code)")
                nodes[tid]["flags"].append("inferred")
                index.tables[tname] = tid
                index.add(nodes[tid])
            add_edge(e.source, tid, e.kind, e.confidence, e.line, e.ops)
            continue
        parser = BY_LANGUAGE.get(lang)
        targets = parser.resolve(ref, index) if parser else []
        for tid, conf in targets:
            if tid == "__unresolved__":
                unresolved += 1
                src = nodes.get(e.source)
                if src is not None and "unresolved-call" not in src["flags"]:
                    src["flags"].append("unresolved-call")
                continue
            add_edge(e.source, tid, e.kind, min(conf, e.confidence) if conf < 1 else e.confidence, e.line)

    edges = list(edge_map.values())
    for n in nodes.values():
        if n.get("parent") and n["parent"] in nodes:
            edges.append({"source": n["parent"], "target": n["id"], "kind": "contains", "confidence": 1.0, "weight": 1})

    # ---------------------------------------------------------------- metrics
    def chain(nid: str) -> list[str]:
        out, cur, seen = [], nid, set()
        while cur and cur in nodes and cur not in seen:
            seen.add(cur)
            out.append(cur)
            cur = nodes[cur].get("parent")
        return out

    chains: dict[str, list[str]] = {}
    for e in edges:
        if e["kind"] == "contains":
            continue
        a = chains.setdefault(e["source"], chain(e["source"]))
        b = chains.setdefault(e["target"], chain(e["target"]))
        sa, sb = set(a), set(b)
        for x in a:
            if x not in sb:
                nodes[x]["metrics"]["fan_out"] += 1
        for y in b:
            if y not in sa:
                nodes[y]["metrics"]["fan_in"] += 1

    # LOC for containers = sum of file LOC
    for n in nodes.values():
        if n["kind"] == "file":
            for a in chain(n["id"])[1:]:
                nodes[a]["loc"] += n["loc"]

    for n in nodes.values():
        for k in [k for k in n if k.startswith("_")]:
            del n[k]

    lang_loc: dict[str, int] = defaultdict(int)
    for path, text in kept_files.items():
        lang_loc[file_lang[path]] += text.count("\n") + 1
    stats = {
        "name": name,
        "files": len(kept_files),
        "nodes": len(nodes),
        "edges": len(edge_map),
        "languages": dict(lang_files),
        "language_loc": dict(lang_loc),
        "loc": sum(lang_loc.values()),
        "unresolved_calls": unresolved,
        "low_confidence_edges": sum(1 for e in edge_map.values() if e["confidence"] < 1),
        "analysis_ms": int((time.perf_counter() - t0) * 1000),
    }
    g = CodeGraph(analysis_id, name, nodes, edges, kept_files, stats)
    compute_extras(g)
    stats["analysis_ms"] = int((time.perf_counter() - t0) * 1000)
    return g


def compute_extras(g: CodeGraph) -> None:
    """Modernization views computed once per analysis (and shipped with the offline sample)."""
    from .crud import crud_matrix
    from .modernize import modernize
    from .rules import extract_rules

    for key, fn in (("crud", crud_matrix), ("rules", extract_rules)):
        try:
            g.extras[key] = fn(g)
        except Exception:  # an engine failure must never sink the whole analysis
            log.exception("%s engine failed", key)
            g.extras[key] = None
    try:
        g.extras["modernize"] = modernize(g, g.extras.get("rules"))
    except Exception:
        log.exception("modernize engine failed")
        g.extras["modernize"] = None
