"""Change-impact analysis.

Upstream  = everything that may break if the node changes ("who depends on it"),
            following callers, importers, PERFORMers and *data flow*: a node that
            writes a table affects every reader of that table, in any language.
Downstream = everything the node depends on (callees, tables it touches, ...).
"""
from __future__ import annotations

from collections import deque

from .model import CodeGraph

DEP_KINDS = {"calls", "imports", "performs", "copies"}


def _affects_adjacency(g: CodeGraph) -> dict[str, list[tuple[str, str]]]:
    """A -> [(B, edge_kind)] meaning 'a change in A impacts B'."""
    adj: dict[str, list[tuple[str, str]]] = {}

    def add(a: str, b: str, kind: str) -> None:
        adj.setdefault(a, []).append((b, kind))

    for e in g.edges:
        k, s, t = e["kind"], e["source"], e["target"]
        if k in DEP_KINDS:
            add(t, s, k)          # callee change impacts caller
        elif k == "reads":
            add(t, s, k)          # table change impacts reader
        elif k == "writes":
            add(s, t, k)          # writer change impacts table contents
        elif k == "exposes":
            add(s, t, k)          # handler change impacts the public API
    # COBOL working storage couples paragraphs of one program: data read anywhere
    # in the program can flow into any paragraph that writes.
    for nid, n in g.nodes.items():
        if n["language"] != "cobol" or n["kind"] != "file":
            continue
        writers = [c for c in g.children.get(nid, []) if any(e["kind"] == "writes" for e in g.out.get(c, []))]
        readers = [c for c in g.children.get(nid, []) if any(e["kind"] == "reads" for e in g.out.get(c, []))]
        for r in readers:
            add(r, nid, "shares")
        for w in writers:
            add(nid, w, "shares")
    return adj


def _depends_adjacency(g: CodeGraph) -> dict[str, list[tuple[str, str]]]:
    adj: dict[str, list[tuple[str, str]]] = {}
    for e in g.edges:
        k = e["kind"]
        if k == "contains":
            continue
        if k == "exposes":
            adj.setdefault(e["target"], []).append((e["source"], k))
        else:
            adj.setdefault(e["source"], []).append((e["target"], k))
    return adj


def _bfs(starts: list[str], adj: dict, depth: int) -> tuple[dict[str, int], dict[str, str], list[dict]]:
    dist = {s: 0 for s in starts}
    parent: dict[str, str] = {}
    traversed: list[dict] = []
    q = deque(starts)
    while q:
        cur = q.popleft()
        if dist[cur] >= depth:
            continue
        for nxt, kind in adj.get(cur, []):
            traversed.append({"source": cur, "target": nxt, "kind": kind})
            if nxt not in dist:
                dist[nxt] = dist[cur] + 1
                parent[nxt] = cur
                q.append(nxt)
    return dist, parent, traversed


def _lang(g: CodeGraph, nid: str) -> str:
    return g.nodes[nid]["language"]


def _is_test(g: CodeGraph, nid: str) -> bool:
    mod = g.module_of(nid)
    return bool(mod and "tests" in g.nodes[mod].get("tags", []))


def impact(g: CodeGraph, node_id: str, depth: int = 5) -> dict:
    if node_id not in g.nodes:
        raise KeyError(node_id)
    depth = max(1, min(depth, 10))
    start = g.nodes[node_id]
    starts = [node_id]
    if start["kind"] in ("system", "module", "file", "class"):
        starts += g.descendants(node_id)
    start_set = set(starts)

    up_dist, up_parent, up_trav = _bfs(starts, _affects_adjacency(g), depth)
    down_dist, _, down_trav = _bfs(starts, _depends_adjacency(g), depth)

    upstream = [{"id": n, "distance": d} for n, d in up_dist.items() if n not in start_set]
    downstream = [{"id": n, "distance": d} for n, d in down_dist.items() if n not in start_set]
    upstream.sort(key=lambda x: (x["distance"], g.nodes[x["id"]]["label"]))
    downstream.sort(key=lambda x: (x["distance"], g.nodes[x["id"]]["label"]))

    up_ids = [u["id"] for u in upstream]
    affected_files = sorted({g.nodes[n]["file"] for n in up_ids if g.nodes[n].get("file")})
    modules = {g.module_of(n) for n in up_ids} - {None}
    tables = sorted({g.nodes[n]["label"] for n in up_ids if g.nodes[n]["kind"] == "table"})
    apis = sorted({g.nodes[n]["label"] for n in up_ids if g.nodes[n]["kind"] == "api"})
    languages = sorted({_lang(g, n) for n in up_ids if _lang(g, n) not in ("sql", "multi")})

    # cross-language chains (paths that leave the start language)
    start_lang = start["language"]
    chains: list[list[str]] = []
    for n in up_ids:
        node = g.nodes[n]
        if node["kind"] == "table" or node["language"] in (start_lang, "multi", "sql"):
            continue
        path = [n]
        while path[-1] in up_parent:
            path.append(up_parent[path[-1]])
        path.reverse()
        if _is_test(g, n):
            continue
        if any(g.nodes[p]["kind"] == "table" for p in path):
            chains.append(path)
    # most tables crossed first; ties go to chains ending in a batch (COBOL) program, then by label
    chains.sort(key=lambda c: (-sum(1 for p in c if g.nodes[p]["kind"] == "table"), len(c),
                               0 if g.nodes[c[-1]].get("language") == "cobol" else 1, g.nodes[c[-1]]["label"]))
    picked: list[list[str]] = []
    for c in chains:
        sig = tuple(c)
        if any(tuple(p[: len(c)]) == sig for p in picked):
            continue
        # one chain per destination file keeps the list readable
        if any(g.nodes[c[-1]].get("file") == g.nodes[p[-1]].get("file") for p in picked):
            continue
        picked.append(c)
        if len(picked) >= 4:
            break
    cross = [[{"id": n, "label": g.display_name(n), "language": _lang(g, n), "kind": g.nodes[n]["kind"]} for n in c]
             for c in picked]
    hops = 0
    for child, par in up_parent.items():
        if _lang(g, child) != _lang(g, par):
            hops += 1

    db_writes = len({e["target"] for s in start_set | set(up_ids) for e in g.out.get(s, []) if e["kind"] == "writes"})
    non_table = [n for n in up_ids if g.nodes[n]["kind"] not in ("table",)]
    score = 12 + min(30, 2 * len(non_table)) + min(24, 4 * hops) + min(20, 5 * db_writes) + min(14, 3 * len(modules))
    if start["metrics"]["fan_in"] == 0 and not up_ids:
        score = 5
    score = max(0, min(100, score))
    level = "Low" if score < 35 else "Medium" if score < 60 else "High" if score < 80 else "Critical"

    # suggested tests
    tests: list[dict] = []
    seen_t = set()
    for n in up_ids:
        if _is_test(g, n) and g.nodes[n]["kind"] in ("function",):
            label = g.display_name(n)
            if label not in seen_t:
                seen_t.add(label)
                tests.append({"name": label, "reason": "existing test reaches the changed code", "node_id": n,
                              "kind": "existing"})
    for n in up_ids:
        node = g.nodes[n]
        if node["kind"] == "file" and node["language"] == "cobol" and "copybook" not in node["tags"]:
            name = f"Batch regression: run {node['label'].rsplit('.', 1)[0]} on a DB2 snapshot and diff outputs"
            if name not in seen_t:
                seen_t.add(name)
                tests.append({"name": name, "reason": "COBOL program consumes changed data", "node_id": n,
                              "kind": "batch"})
    for t in tables:
        writers_langs = {_lang(g, e["source"]) for e in g.inc.get(f"table:{t}", []) if e["kind"] == "writes"}
        if len(writers_langs) > 1:
            name = f"Data parity check on {t} ({' vs '.join(sorted(writers_langs))} writers)"
        else:
            name = f"Data contract check on {t}"
        tests.append({"name": name, "reason": "table written in the impact path", "node_id": f"table:{t}",
                      "kind": "data"})
    for a in apis:
        tests.append({"name": f"API contract test: {a}", "reason": "public endpoint affected", "node_id": f"api:{a}",
                      "kind": "api"})
    for n in up_ids:
        node = g.nodes[n]
        if node["language"] == "python" and node["kind"] == "file" and not _is_test(g, n):
            tests.append({"name": f"pytest {node['file']}", "reason": "Python module affected", "node_id": n,
                          "kind": "unit"})
    if not any(t["kind"] == "existing" for t in tests) and start["kind"] in ("function", "class"):
        tests.insert(0, {"name": f"Add a unit test for {g.display_name(node_id)} (none found)",
                         "reason": "no existing test reaches this code", "node_id": node_id, "kind": "missing"})
    tests = tests[:8]

    up_set = set(up_ids) | start_set
    down_set = {d["id"] for d in downstream} | start_set
    edges = []
    seen_e = set()
    for e in up_trav:
        if e["source"] in up_set and e["target"] in up_set:
            key = (e["source"], e["target"], "up")
            if key not in seen_e:
                seen_e.add(key)
                edges.append({**e, "direction": "up"})
    for e in down_trav:
        if e["source"] in down_set and e["target"] in down_set:
            key = (e["source"], e["target"], "down")
            if key not in seen_e:
                seen_e.add(key)
                edges.append({**e, "direction": "down"})

    return {
        "node": node_id,
        "label": g.display_name(node_id),
        "depth": depth,
        "upstream": upstream,
        "downstream": downstream,
        "edges": edges,
        "affected_files": affected_files,
        "modules_affected": len(modules),
        "tables_affected": tables,
        "apis_affected": apis,
        "languages_affected": languages,
        "cross_language": cross,
        "cross_language_hops": hops,
        "db_writes": db_writes,
        "risk_score": score,
        "risk_level": level,
        "suggested_tests": tests,
        "citation": g.cite(node_id),
    }
