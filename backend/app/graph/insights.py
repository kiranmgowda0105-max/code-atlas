"""Architecture insights: cycles, dead code, hotspots, coupling, health."""
from __future__ import annotations

from collections import defaultdict

import networkx as nx

from .model import CodeGraph
from .views import representative

ENTRY_TAGS = {
    "Bean", "Override", "Scheduled", "PostConstruct", "PreDestroy", "EventListener", "Test", "BeforeEach",
    "AfterEach", "BeforeAll", "AfterAll", "ParameterizedTest", "GetMapping", "PostMapping", "PutMapping",
    "DeleteMapping", "PatchMapping", "RequestMapping", "KafkaListener", "JmsListener", "entry", "abstract",
    "property", "staticmethod", "classmethod", "route", "get", "post", "put", "delete", "app", "task", "fixture",
    "cached_property", "setter",
}
ENTRY_NAMES = {"main", "run", "handler", "lambda_handler", "setup", "teardown", "toString", "equals", "hashCode",
               "configure", "init"}


def _is_test(g: CodeGraph, nid: str) -> bool:
    mod = g.module_of(nid)
    return bool(mod and "tests" in g.nodes[mod].get("tags", []))


def find_cycles(g: CodeGraph, limit: int = 12) -> list[dict]:
    cache: dict = {}
    dg = nx.DiGraph()
    for e in g.edges:
        if e["kind"] not in ("calls", "imports", "performs"):
            continue
        s = representative(g, e["source"], "class", cache)
        t = representative(g, e["target"], "class", cache)
        if not s or not t or s == t:
            continue
        if g.nodes[s]["kind"] in ("table", "api") or g.nodes[t]["kind"] in ("table", "api"):
            continue
        if _is_test(g, s) or _is_test(g, t):
            continue
        dg.add_edge(s, t)
    cycles = []
    seen = set()
    try:
        gen = nx.simple_cycles(dg, length_bound=6)
    except TypeError:  # older networkx
        gen = nx.simple_cycles(dg)
    for cyc in gen:
        key = frozenset(cyc)
        if key in seen:
            continue
        seen.add(key)
        # find the concrete function-level edges that realise each hop
        evidence = []
        for i, a in enumerate(cyc):
            b = cyc[(i + 1) % len(cyc)]
            for e in g.edges:
                if e["kind"] in ("calls", "imports", "performs") and \
                        representative(g, e["source"], "class", cache) == a and \
                        representative(g, e["target"], "class", cache) == b:
                    evidence.append({"source": e["source"], "target": e["target"], "kind": e["kind"],
                                     "citation": g.cite(e["source"])})
                    break
        cycles.append({
            "nodes": cyc,
            "labels": [g.nodes[n]["label"] for n in cyc],
            "languages": sorted({g.nodes[n]["language"] for n in cyc}),
            "evidence": evidence,
        })
        if len(cycles) >= limit:
            break
    return cycles


def dead_code(g: CodeGraph) -> list[dict]:
    out = []
    for nid, n in g.nodes.items():
        if n["kind"] not in ("function", "paragraph"):
            continue
        if _is_test(g, nid):
            continue
        name = n["label"]
        if name in ENTRY_NAMES or name.startswith("__") or name.startswith("test"):
            continue
        if set(n.get("tags", [])) & ENTRY_TAGS or "jcl-step" in n.get("tags", []):
            continue  # framework entry points; JCL steps are started by the scheduler
        incoming = [e for e in g.inc.get(nid, []) if e["kind"] in ("calls", "performs")]
        if incoming:
            continue
        if any(e["kind"] == "exposes" for e in g.out.get(nid, [])):
            continue
        parent = g.nodes.get(n.get("parent") or "")
        if parent and "interface" in parent.get("tags", []):
            continue
        out.append({"id": nid, "label": g.display_name(nid), "language": n["language"], "loc": n["loc"],
                    "citation": g.cite(nid)})
    out.sort(key=lambda x: -x["loc"])
    return out


def hotspots(g: CodeGraph, top: int = 6) -> dict:
    fns = [n for n in g.nodes.values() if n["kind"] in ("function", "paragraph") and not _is_test(g, n["id"])]
    tables = [n for n in g.nodes.values() if n["kind"] == "table"]

    def item(n):
        return {"id": n["id"], "label": g.display_name(n["id"]), "language": n["language"],
                "fan_in": n["metrics"]["fan_in"], "fan_out": n["metrics"]["fan_out"],
                "complexity": n["metrics"]["complexity"], "loc": n["loc"], "citation": g.cite(n["id"])}

    return {
        "fan_in": [item(n) for n in sorted(fns + tables, key=lambda n: -n["metrics"]["fan_in"])[:top]],
        "fan_out": [item(n) for n in sorted(fns, key=lambda n: -n["metrics"]["fan_out"])[:top]],
        "complexity": [item(n) for n in sorted(fns, key=lambda n: -n["metrics"]["complexity"])[:top]],
    }


def coupling(g: CodeGraph) -> dict:
    cache: dict = {}
    counts: dict[tuple, int] = defaultdict(int)
    for e in g.edges:
        if e["kind"] == "contains":
            continue
        s = representative(g, e["source"], "module", cache)
        t = representative(g, e["target"], "module", cache)
        if not s or not t or s == t:
            continue
        sm = s if g.nodes[s]["kind"] == "module" else g.module_of(s)
        tm = t if g.nodes[t]["kind"] == "module" else g.module_of(t)
        if not sm or not tm or sm == tm:
            continue
        counts[(sm, tm)] += e.get("weight", 1)
    mods = sorted({m for k in counts for m in k}, key=lambda m: (g.nodes[m]["language"], g.nodes[m]["label"]))
    matrix = [[counts.get((a, b), 0) for b in mods] for a in mods]
    return {"modules": [{"id": m, "label": g.nodes[m]["label"], "language": g.nodes[m]["language"]} for m in mods],
            "matrix": matrix}


def shared_tables(g: CodeGraph) -> list[dict]:
    out = []
    for nid, n in g.nodes.items():
        if n["kind"] != "table":
            continue
        writers = [e["source"] for e in g.inc.get(nid, []) if e["kind"] == "writes"]
        readers = [e["source"] for e in g.inc.get(nid, []) if e["kind"] == "reads"]
        w_langs = sorted({g.nodes[w]["language"] for w in writers})
        r_langs = sorted({g.nodes[r]["language"] for r in readers})
        out.append({"id": nid, "label": n["label"], "writers": [g.display_name(w) for w in writers],
                    "readers": [g.display_name(r) for r in readers], "writer_languages": w_langs,
                    "reader_languages": r_langs, "multi_writer": len(w_langs) > 1})
    out.sort(key=lambda t: (not t["multi_writer"], -len(t["writers"]) - len(t["readers"])))
    return out


def insights(g: CodeGraph) -> dict:
    cyc = find_cycles(g)
    dead = dead_code(g)
    hot = hotspots(g)
    shared = shared_tables(g)
    stats = g.stats
    languages = [{"language": k, "files": v, "loc": stats.get("language_loc", {}).get(k, 0)}
                 for k, v in sorted(stats.get("languages", {}).items(), key=lambda kv: -kv[1])]
    total_edges = max(1, stats.get("edges", 1))
    low_conf = stats.get("low_confidence_edges", 0)
    complex_fns = [h for h in hot["complexity"] if h["complexity"] > 10]
    multi_writer = [t for t in shared if t["multi_writer"]]
    penalties = {
        "cycles": min(24, 8 * len(cyc)),
        "dead_code": min(15, 3 * len(dead)),
        "complexity": min(15, 5 * len(complex_fns)),
        "low_confidence": min(10, round(100 * low_conf / total_edges / 5)),
        "shared_writes": min(12, 6 * len(multi_writer)),
        "unresolved": min(6, 2 * stats.get("unresolved_calls", 0)),
    }
    health = max(0, 100 - sum(penalties.values()))
    return {
        "cycles": cyc,
        "dead_code": dead,
        "hotspots": hot,
        "coupling": coupling(g),
        "shared_tables": shared,
        "languages": languages,
        "loc": stats.get("loc", 0),
        "health": {"score": health, "penalties": penalties,
                   "grade": "A" if health >= 85 else "B" if health >= 70 else "C" if health >= 55 else "D"},
        "unresolved_calls": stats.get("unresolved_calls", 0),
        "dynamic_nodes": [{"id": n["id"], "label": g.display_name(n["id"]), "flags": n["flags"],
                           "citation": g.cite(n["id"])}
                          for n in g.nodes.values() if n.get("flags")],
    }
