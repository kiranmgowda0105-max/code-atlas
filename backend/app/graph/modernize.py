"""Modernization planner.

Answers the question a modernization lead brings to CAST or ADDI: "what do we
move first, and what will it drag along?"

1. Units = Java classes, COBOL programs, Python modules, JCL jobs (tests excluded).
2. Service candidates = communities (Louvain, fixed seed) in a graph of units and the
   tables they touch. Writes weigh double: shared data is the strongest coupling.
3. Readiness 0-100 per unit, with every deduction explained.
4. Migration waves: strangler-fig order. Candidates nothing else depends on go first;
   the core that owns shared data goes last.
5. Seams: REST APIs (facade routes), batch entry steps, and multi-writer tables that
   need change-data-capture while two systems both write them.
"""
from __future__ import annotations

from collections import defaultdict

import networkx as nx

from .insights import dead_code, find_cycles
from .model import CodeGraph

DEP = ("calls", "imports", "performs", "copies")
PLATFORM_TAGS = {"SpringBootApplication", "Configuration", "EnableScheduling", "EnableWebSecurity"}


def _is_platform(g: CodeGraph, u: str) -> bool:
    n = g.nodes[u]
    if set(n.get("tags", [])) & PLATFORM_TAGS:
        return True
    return n["language"] == "python" and n["label"] == "__init__.py" and n.get("loc", 0) <= 3


def _is_test(g: CodeGraph, nid: str) -> bool:
    mod = g.module_of(nid)
    return bool(mod and "tests" in g.nodes[mod].get("tags", []))


def _unit_of(g: CodeGraph, nid: str) -> str | None:
    for a in g.ancestors(nid):
        n = g.nodes[a]
        if n["kind"] == "table":
            return a
        if n["kind"] == "class" and n["language"] == "java" and g.nodes.get(n.get("parent") or "", {}).get("kind") == "file":
            return a
        if n["kind"] == "class" and "jcl-job" in n.get("tags", []):
            return a
        if n["kind"] == "file" and n["language"] in ("cobol", "python"):
            return None if "copybook" in n.get("tags", []) else a
    return None


def _name_for(g: CodeGraph, members: list[str], tables: list[str], degree: dict[str, float]) -> str:
    jobs = [m for m in members if "jcl-job" in g.nodes[m].get("tags", [])]
    if jobs:
        return f"{g.nodes[jobs[0]]['label']} nightly batch"
    real = [t for t in tables if "dataset" not in g.nodes[t].get("tags", [])]
    if real:
        best = max(real, key=lambda t: degree.get(t, 0))
        label = g.nodes[best]["label"]
        if "dataset" not in g.nodes[best].get("tags", []):
            return f"{label.title().rstrip('s') if label.endswith('S') else label.title()} service"
    best = max(members, key=lambda m: degree.get(m, 0))
    label = g.display_name(best)
    if label.endswith(".py"):
        label = label[:-3].replace("_", " ").title().replace(" ", "")
    for suffix in ("Service", "Controller", "Repository", "Util", "Config"):
        if label.endswith(suffix) and len(label) > len(suffix):
            label = label[: -len(suffix)]
    return f"{label} {'batch' if g.nodes[best]['language'] in ('cobol', 'jcl') else 'service'}"


def modernize(g: CodeGraph, rules: dict | None = None) -> dict:
    units: set[str] = set()
    tables: set[str] = set()
    ug = nx.Graph()
    dep_pairs: dict[tuple[str, str], int] = defaultdict(int)
    for e in g.edges:
        if e["kind"] == "contains":
            continue
        if _is_test(g, e["source"]) or _is_test(g, e["target"]):
            continue
        a, b = _unit_of(g, e["source"]), _unit_of(g, e["target"])
        if not a or not b or a == b:
            continue
        for x in (a, b):
            (tables if g.nodes[x]["kind"] == "table" else units).add(x)
        w = 2.0 if e["kind"] == "writes" else 1.0
        prev = ug.get_edge_data(a, b, {}).get("weight", 0)
        ug.add_edge(a, b, weight=prev + w * e.get("weight", 1))
        if e["kind"] in DEP:
            dep_pairs[(a, b)] += 1
    # units with no cross-unit edges still deserve a verdict
    for nid in g.nodes:
        u = _unit_of(g, nid)
        if u and g.nodes[u]["kind"] != "table" and not _is_test(g, u):
            units.add(u)
            ug.add_node(u)
    platform = {u for u in units if _is_platform(g, u)}
    ug.remove_nodes_from(platform)

    degree = dict(ug.degree(weight="weight"))
    comms = nx.community.louvain_communities(ug, weight="weight", seed=42, resolution=1.0) if ug.number_of_edges() else [{u} for u in ug.nodes]
    comms = sorted(comms, key=lambda c: (-len(c), sorted(c)[0]))
    cand_of: dict[str, str] = {}
    for i, c in enumerate(comms):
        for x in c:
            cand_of[x] = f"C{i + 1}"

    # ------------------------------------------------------------- readiness
    cyc_members = {m for c in find_cycles(g) for m in c.get("nodes", [])}
    dead_ids = {d["id"] for d in dead_code(g)}
    tested: set[str] = set()
    for e in g.edges:
        if e["kind"] in DEP and _is_test(g, e["source"]) and not _is_test(g, e["target"]):
            u = _unit_of(g, e["target"])
            if u:
                tested.add(u)
    writer_langs: dict[str, set[str]] = defaultdict(set)
    for e in g.edges:
        if e["kind"] == "writes" and e["target"] in g.nodes and not _is_test(g, e["source"]):
            writer_langs[e["target"]].add(g.nodes[e["source"]]["language"])
    twins: dict[str, str] = {}
    if rules:
        by_id = {r["id"]: r for r in rules.get("rules", [])}
        for d in rules.get("duplicates", []):
            owners = [_unit_of(g, by_id[r]["node_id"]) for r in d["rules"] if r in by_id]
            owners = [o for o in owners if o]
            for o in owners:
                others = [x for x in owners if g.nodes[x]["language"] != g.nodes[o]["language"]]
                if others:
                    twins[o] = others[0]

    unit_rows = []
    for u in sorted(units):
        n = g.nodes[u]
        desc = [u] + g.descendants(u)
        factors: list[dict] = []
        cx = max((g.nodes[d]["metrics"]["complexity"] for d in desc), default=1)
        if cx > 10:
            factors.append({"label": f"High complexity (max {cx})", "delta": -15})
        elif cx > 5:
            factors.append({"label": f"Moderate complexity (max {cx})", "delta": -8})
        links = ug.degree(u) if u in ug else 0
        if links > 8:
            factors.append({"label": f"Tightly coupled ({links} neighbours)", "delta": -15})
        elif links > 4:
            factors.append({"label": f"Coupled ({links} neighbours)", "delta": -7})
        shared = sorted({g.nodes[e["target"]]["label"] for d in desc for e in g.out.get(d, [])
                         if e["kind"] == "writes" and len(writer_langs.get(e["target"], ())) > 1})
        if shared:
            factors.append({"label": f"Writes tables other languages also write ({', '.join(shared)})", "delta": -15})
        if any(g.nodes[d].get("flags") and set(g.nodes[d]["flags"]) & {"dynamic-call", "unresolved-call"} for d in desc):
            factors.append({"label": "Dynamic or unresolved calls", "delta": -10})
        if u in cyc_members or any(d in cyc_members for d in desc):
            factors.append({"label": "Part of a circular dependency", "delta": -12})
        dead_here = [d for d in desc if d in dead_ids]
        if dead_here:
            factors.append({"label": f"{len(dead_here)} unused function(s)", "delta": -min(10, 5 * len(dead_here))})
        if u not in tested and n["language"] in ("java", "python"):
            factors.append({"label": "No tests found", "delta": -10})
        elif u in tested:
            factors.append({"label": "Covered by tests", "delta": 5})
        if u in twins:
            factors.append({"label": f"Logic duplicated in {g.display_name(twins[u])}", "delta": -8})
        if n["language"] in ("cobol", "jcl"):
            factors.append({"label": "Legacy runtime (mainframe COBOL / JCL)", "delta": -10})
        score = max(0, min(100, 100 + sum(f["delta"] for f in factors)))

        fns = [d for d in desc if g.nodes[d]["kind"] in ("function", "paragraph")]
        if u in platform:
            strategy = "Move with the platform layer (bootstrap and configuration)"
        elif fns and all(f in dead_ids for f in fns):
            strategy = "Retire: nothing calls it"
        elif u in twins:
            strategy = f"Consolidate with {g.display_name(twins[u])}, keep one implementation"
        elif n["language"] == "cobol":
            strategy = "Re-platform to Java / Spring Batch" if score >= 65 else "Wrap with an API first, then refactor"
        elif n["language"] == "jcl":
            strategy = "Move to a modern scheduler (Spring Batch, Airflow or Control-M workflows)"
        elif score >= 70:
            strategy = "Extract as a service"
        elif score >= 50:
            strategy = "Refactor, then extract"
        else:
            strategy = "Stabilize first: break cycles, add tests"
        unit_rows.append({"id": u, "label": g.display_name(u), "language": n["language"], "kind": n["kind"],
                          "readiness": score, "factors": factors, "strategy": strategy,
                          "candidate": cand_of.get(u), "citation": g.cite(u)})
    rows_by_id = {r["id"]: r for r in unit_rows}

    # ------------------------------------------------------------- candidates
    cand_rows = []
    for i, c in enumerate(comms):
        cid = f"C{i + 1}"
        members = sorted(x for x in c if x in units and x not in platform)
        ctables = sorted(x for x in c if x in tables)
        if not members:
            continue
        apis = sorted({e["target"] for m in members for d in [m] + g.descendants(m) for e in g.out.get(d, [])
                       if e["kind"] == "exposes"})
        steps = sorted({e["source"] for m in members for d in [m] + g.descendants(m) for e in g.inc.get(d, [])
                        if e["kind"] == "calls" and "jcl-step" in g.nodes[e["source"]].get("tags", [])})
        contended = []
        for t in ctables:
            outside = sorted({_unit_of(g, e["source"]) for e in g.inc.get(t, []) if e["kind"] == "writes"
                              and _unit_of(g, e["source"]) and cand_of.get(_unit_of(g, e["source"])) != cid
                              and not _is_test(g, e["source"])})
            if outside:
                contended.append({"table": g.nodes[t]["label"], "writers": [g.display_name(o) for o in outside]})
        readiness = round(sum(rows_by_id[m]["readiness"] for m in members) / len(members))
        langs = sorted({g.nodes[m]["language"] for m in members})
        cand_rows.append({
            "id": cid, "name": _name_for(g, members, ctables, degree),
            "members": [{"id": m, "label": g.display_name(m), "language": g.nodes[m]["language"]} for m in members],
            "tables": [g.nodes[t]["label"] for t in ctables], "table_ids": ctables,
            "apis": [g.nodes[a]["label"] for a in apis],
            "batch_steps": [g.display_name(s) for s in steps],
            "languages": langs, "readiness": readiness, "contended_tables": contended,
        })
    cand_ids = {c["id"] for c in cand_rows}

    # ------------------------------------------------------------- waves
    dg = nx.DiGraph()
    dg.add_nodes_from(cand_ids)
    for (a, b), _w in dep_pairs.items():
        ca, cb = cand_of.get(a), cand_of.get(b)
        if ca and cb and ca != cb and ca in cand_ids and cb in cand_ids:
            dg.add_edge(ca, cb)  # ca depends on cb
    for t in tables:  # readers depend on the candidate that owns (writes) the table
        owner = cand_of.get(t)
        for e in g.inc.get(t, []):
            if e["kind"] != "reads":
                continue
            r = _unit_of(g, e["source"])
            cr = cand_of.get(r) if r else None
            if cr and owner and cr != owner and cr in cand_ids and owner in cand_ids:
                dg.add_edge(cr, owner)
    # Peel: candidates nothing depends on go first. When only a dependency loop is
    # left, release its most ready member and keep the loop's other calls behind
    # an anti-corruption layer.
    by_c = {c["id"]: c for c in cand_rows}
    remaining = set(cand_ids)
    wave_no, broke = 0, {}
    while remaining:
        wave_no += 1
        sub = dg.subgraph(remaining)
        free = [c for c in remaining if sub.in_degree(c) == 0]
        if not free:
            best = min(remaining, key=lambda c: (sub.in_degree(c), -by_c[c]["readiness"], c))
            free = [best]
            broke[best] = sorted(sub.predecessors(best))
        for c in free:
            by_c[c]["wave"] = wave_no
        remaining -= set(free)
    for c in cand_rows:
        c["depends_on"] = sorted(dg.successors(c["id"]))
        if c["id"] in broke:
            who = [by_c[x]["name"] for x in broke[c["id"]]]
            c["note"] = (f"Breaks a dependency loop: {', '.join(who)} still {'calls' if len(who) == 1 else 'call'} it, "
                         f"so keep an anti-corruption layer until {'it moves' if len(who) == 1 else 'they move'}.")
        elif c["readiness"] < 60:
            c["note"] = "Low readiness: stabilize before moving."
    cand_rows.sort(key=lambda c: (c["wave"], -c["readiness"]))
    names = {c["id"]: c["name"] for c in cand_rows}
    waves = []
    for w in sorted({c["wave"] for c in cand_rows}):
        ids = [c["id"] for c in cand_rows if c["wave"] == w]
        first, last = w == 1, w == max(c["wave"] for c in cand_rows)
        loop = any(c["id"] in broke for c in cand_rows if c["wave"] == w)
        why = ("Nothing else depends on these: move them behind a facade with no knock-on changes." if first
               else "Last core data owner: every earlier wave reads its tables, so it moves last." if last
               else "Breaks a dependency loop: callers left behind reach it through an anti-corruption layer." if loop
               else "Only later waves depend on these. Earlier waves already reach them through the facade.")
        waves.append({"wave": w, "candidates": ids, "names": [names[i] for i in ids], "rationale": why})

    # ------------------------------------------------------------- seams
    seams = []
    for nid, n in g.nodes.items():
        if n["kind"] == "api":
            seams.append({"kind": "api", "id": nid, "label": n["label"],
                          "detail": "Route through a strangler facade, then switch the handler."})
        elif "jcl-step" in n.get("tags", []) and n.get("step_order") == 1:
            seams.append({"kind": "batch", "id": nid, "label": g.display_name(nid),
                          "detail": "Job entry point: replace step by step, keep the schedule."})
    for t, langs in writer_langs.items():
        if len(langs) > 1:
            seams.append({"kind": "data", "id": t, "label": g.nodes[t]["label"],
                          "detail": f"Written by {' and '.join(sorted(l.upper() for l in langs))}: "
                                    "needs change-data-capture or one owner before either side moves."})

    return {
        "candidates": cand_rows,
        "units": sorted(unit_rows, key=lambda r: -r["readiness"]),
        "waves": waves,
        "seams": seams,
        "summary": {
            "units": len(unit_rows), "candidates": len(cand_rows), "waves": len(waves),
            "avg_readiness": round(sum(r["readiness"] for r in unit_rows) / max(1, len(unit_rows))),
        },
    }
