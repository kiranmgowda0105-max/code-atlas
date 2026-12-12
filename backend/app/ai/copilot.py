"""Graph-grounded copilot.

1. extract entity names from the question and fuzzy-match them to graph nodes
2. detect intent and run the matching graph queries (impact, callers, data flow, cycles ...)
3. assemble facts with [file:line] citations + code snippets
4. render a deterministic markdown answer from those facts (always available);
   the LLM layer (llm.py) may rephrase it, but is only ever given these facts.
"""
from __future__ import annotations

import re
from typing import Optional

from ..graph.impact import impact
from ..graph.insights import insights
from ..graph.model import CodeGraph

STOP = {
    "what", "which", "where", "when", "why", "how", "who", "the", "this", "that", "these", "those", "code", "system",
    "change", "changes", "changed", "break", "breaks", "table", "tables", "flow", "batch", "explain", "show", "does",
    "with", "from", "into", "nightly", "for", "and", "are", "is", "if", "i", "a", "an", "of", "to", "in", "on", "it",
    "me", "new", "developer", "summarize", "summary", "circular", "dependencies", "dependency", "writes", "write",
    "reads", "read", "calls", "call", "called", "uses", "use", "used", "function", "method", "class", "module",
    "file", "files", "happen", "happens", "would", "will", "can", "could", "should", "about", "tell", "give",
    "list", "all", "any", "do", "my", "we", "our", "be", "there", "dead", "unused", "risk", "impact", "safe",
}
KIND_RANK = {"function": 0, "paragraph": 0, "table": 1, "class": 2, "api": 3, "file": 4, "module": 5, "system": 6}


LANG_NAMES = {"java": "Java", "cobol": "COBOL", "python": "Python", "sql": "SQL", "jcl": "JCL",
              "multi": "multi-language"}
RULES_RE = re.compile(r"\brules?\b|business logic|formula|how is .* (calculated|computed|derived)|calculat|threshold|policy|validation")
CRUD_RE = re.compile(r"\bcrud\b|matrix|who (creates|deletes|inserts)|which programs? (create|insert|delete|update)")
MODERN_RE = re.compile(r"migrat|moderni[sz]|micro-?service|strangler|rewrite|re-?platform|decompos|what should we (move|migrate|split)|move .* first|roadmap")


def L(lang: str) -> str:
    return LANG_NAMES.get(lang, lang.title())


class Ctx:
    def __init__(self, g: CodeGraph) -> None:
        self.g = g
        self.citations: dict[str, dict] = {}
        self.highlight: list[str] = []
        self.facts = 0

    def cite(self, node_id: str, line: Optional[int] = None) -> str:
        n = self.g.nodes.get(node_id)
        if not n or not n.get("file"):
            return ""
        ln = line or n.get("line_start") or 1
        label = f"{n['file'].rsplit('/', 1)[-1]}:{ln}"
        self.citations.setdefault(label, {"file": n["file"], "line": ln, "node_id": node_id, "label": label})
        self.facts += 1
        return f" [{label}]"

    def hl(self, *ids: str) -> None:
        for i in ids:
            if i and i in self.g.nodes and i not in self.highlight:
                self.highlight.append(i)

    def name(self, node_id: str) -> str:
        return f"`{self.g.display_name(node_id)}`"


# ---------------------------------------------------------------------------- entities
def extract_entities(g: CodeGraph, question: str, focus: Optional[str] = None) -> list[str]:
    tokens = re.findall(r"[A-Za-z_][\w\-]*(?:\.[A-Za-z_][\w\-]*)*", question)
    found: list[str] = []
    by_label: dict[str, list[str]] = {}
    for nid, n in g.nodes.items():
        if n.get("parent") is None:
            continue
        lab = n["label"]
        by_label.setdefault(lab.lower(), []).append(nid)
        if n["kind"] == "file" and "." in lab:
            by_label.setdefault(lab.rsplit(".", 1)[0].lower(), []).append(nid)
    for tok in tokens:
        low = tok.lower()
        if low in STOP or len(tok) < 3:
            continue
        cands: list[str] = []
        if "." in tok:
            owner, member = tok.rsplit(".", 1)
            for nid in by_label.get(member.lower(), []):
                p = g.nodes.get(g.nodes[nid].get("parent") or "")
                if p and p["label"].lower().startswith(owner.lower()):
                    cands.append(nid)
            if not cands:
                cands = by_label.get(low, []) or by_label.get(member.lower(), [])
        else:
            cands = list(by_label.get(low, []))
            # prefer an exact-case match when the token is e.g. "LOANS"
            exact = [c for c in cands if g.nodes[c]["label"] == tok or g.nodes[c]["label"].rsplit(".", 1)[0] == tok]
            if exact:
                cands = exact
        if not cands and len(tok) >= 6 and low not in STOP:
            cands = [nid for lab, ids in by_label.items() if low in lab for nid in ids][:3]
        cands.sort(key=lambda c: KIND_RANK.get(g.nodes[c]["kind"], 9))
        for c in cands[:3]:
            if c not in found:
                found.append(c)
    if not found and focus and focus in g.nodes:
        found.append(focus)
    return found


def detect_intent(q: str, entities: list[str], g: CodeGraph) -> str:
    l = q.lower()
    if MODERN_RE.search(l):
        return "modernize"
    if CRUD_RE.search(l):
        return "crud"
    if RULES_RE.search(l):
        return "rules"
    if re.search(r"circular|cycle", l):
        return "cycles"
    if re.search(r"dead code|unused|never called|unreferenced|dead", l):
        return "dead"
    if re.search(r"summar|overview|new developer|onboard|architecture|at a glance|what does this (system|repo|codebase)", l):
        return "summary"
    if re.search(r"break|impact|affect|if i (change|modify|edit|refactor)|safe to|risk|ripple", l):
        return "impact" if entities else "summary"
    tables = [e for e in entities if g.nodes[e]["kind"] == "table"]
    if tables and re.search(r"writ|updat|insert|modif|read|touch|use|access", l):
        return "table"
    if re.search(r"batch|nightly|cobol|jcl|\bjobs?\b", l) or any("jcl-job" in g.nodes[e].get("tags", []) for e in entities):
        return "batch"
    if re.search(r"who calls|callers|called by|used by|where is .* used|depends on", l) and entities:
        return "callers"
    if entities:
        return "explain"
    return "summary"


# ---------------------------------------------------------------------------- answers
def _edge_line(g: CodeGraph, s: str, t: str) -> Optional[int]:
    for e in g.out.get(s, []):
        if e["target"] == t and e.get("line"):
            return e["line"]
    for e in g.out.get(t, []):
        if e["target"] == s and e.get("line"):
            return e["line"]
    return None


def _impact_answer(c: Ctx, nid: str) -> str:
    g = c.g
    r = impact(g, nid, depth=5)
    c.hl(nid, *[u["id"] for u in r["upstream"]])
    out = [f"### What breaks if you change {c.name(nid)}{c.cite(nid)}", ""]
    langs = r["languages_affected"]
    out.append(f"**Risk {r['risk_score']}/100 ({r['risk_level']}).** The change ripples to "
               f"**{len(r['upstream'])} elements** in **{r['modules_affected']} modules** and "
               f"**{len(r['affected_files'])} files**"
               + (f", across **{', '.join(L(l) for l in langs)}**" if langs else "")
               + (f", touching tables **{', '.join(r['tables_affected'])}**." if r["tables_affected"] else "."))
    direct = [u["id"] for u in r["upstream"] if u["distance"] == 1 and g.nodes[u["id"]]["kind"] not in ("table", "api")]
    if direct:
        out += ["", "**Direct dependents**"]
        for d in direct[:8]:
            out.append(f"- {c.name(d)}{c.cite(d, _edge_line(g, d, nid))}")
    writes = [e for e in g.out.get(nid, []) if e["kind"] == "writes"]
    if r["cross_language"] or writes:
        out += ["", "**Cross-language data flow**"]
        step = 1
        for e in writes:
            out.append(f"{step}. {c.name(nid)} **writes** `{g.nodes[e['target']]['label']}`{c.cite(nid, e.get('line'))}")
            step += 1
        shown = set()
        for chain in r["cross_language"]:
            for i in range(1, len(chain)):
                a, b = chain[i - 1]["id"], chain[i]["id"]
                if (a, b) in shown:
                    continue
                shown.add((a, b))
                na, nb = g.nodes[a], g.nodes[b]
                if na["kind"] == "table":
                    out.append(f"{step}. {c.name(b)} ({L(nb['language'])}) **reads** `{na['label']}`"
                               f"{c.cite(b, _edge_line(g, b, a))}")
                elif nb["kind"] == "table":
                    if (a, b) == (nid, b):
                        continue
                    out.append(f"{step}. {c.name(a)} **writes** `{nb['label']}`{c.cite(a, _edge_line(g, a, b))}")
                elif na["kind"] == "file" and nb.get("parent") == a:
                    continue
                elif nb["kind"] == "file" and na.get("parent") == b:
                    continue
                else:
                    out.append(f"{step}. {c.name(b)} depends on {c.name(a)}{c.cite(b, _edge_line(g, b, a))}")
                step += 1
        if r["cross_language"]:
            longest = r["cross_language"][0]
            pretty = " → ".join(
                (f"{s['label']}" if s["kind"] == "table" else f"{s['label']} ({L(s['language'])})")
                for s in longest if not (s["kind"] == "file" and s is not longest[-1] and s is not longest[0]))
            out += ["", f"> Path: {pretty}"]
    if r["apis_affected"]:
        out += ["", "**Public APIs affected**"]
        for a in r["apis_affected"]:
            aid = f"api:{a}"
            out.append(f"- `{a}`{c.cite(aid)}")
    if r["suggested_tests"]:
        out += ["", "**Run these before merging**"]
        for t in r["suggested_tests"][:6]:
            cite = c.cite(t["node_id"]) if t["kind"] == "existing" else ""
            out.append(f"- {t['name']}{cite}")
    return "\n".join(out)


def _explain_answer(c: Ctx, nid: str, focus_callers: bool = False) -> str:
    g = c.g
    n = g.nodes[nid]
    c.hl(nid)
    kind_word = {"function": "method/function", "paragraph": "COBOL paragraph", "table": "database table",
                 "class": "class", "file": "file", "module": "module", "api": "REST endpoint",
                 "system": "subsystem"}.get(n["kind"], n["kind"])
    out = [f"### {c.name(nid)}{c.cite(nid)}", ""]
    desc = f"{c.name(nid)} is a **{L(n['language'])} {kind_word}**"
    if n.get("signature"):
        desc += f" (`{n['signature']}`)"
    if n.get("parent") and n["parent"] in g.nodes and n["kind"] not in ("module", "system"):
        desc += f" in {c.name(n['parent'])}"
    out.append(desc + f", {n['loc']} lines, complexity {n['metrics']['complexity']}.")
    if n["kind"] == "table":
        writers = [e for e in g.inc.get(nid, []) if e["kind"] == "writes"]
        readers = [e for e in g.inc.get(nid, []) if e["kind"] == "reads"]
        c.hl(*[e["source"] for e in writers + readers])
        if writers:
            out += ["", f"**Written by ({len(writers)})**"]
            out += [f"- {c.name(e['source'])} ({L(g.nodes[e['source']]['language'])}){c.cite(e['source'], e.get('line'))}" for e in writers]
        if readers:
            out += ["", f"**Read by ({len(readers)})**"]
            out += [f"- {c.name(e['source'])} ({L(g.nodes[e['source']]['language'])}){c.cite(e['source'], e.get('line'))}" for e in readers]
        return "\n".join(out)
    callers = [e for e in g.inc.get(nid, []) if e["kind"] in ("calls", "performs", "imports", "copies")]
    callees = [e for e in g.out.get(nid, []) if e["kind"] in ("calls", "performs", "imports", "copies")]
    data = [e for e in g.out.get(nid, []) if e["kind"] in ("reads", "writes")]
    apis = [e for e in g.out.get(nid, []) if e["kind"] == "exposes"]
    c.hl(*[e["source"] for e in callers], *[e["target"] for e in callees + data + apis])
    if apis:
        out += ["", "**Exposed as** " + ", ".join(f"`{g.nodes[e['target']]['label']}`" for e in apis)]
    out += ["", f"**Called by ({len(callers)})**"]
    if callers:
        out += [f"- {c.name(e['source'])}{c.cite(e['source'], e.get('line'))}" for e in callers[:10]]
    else:
        out.append("- nothing in this codebase (entry point or dead code)")
    if not focus_callers:
        if callees:
            out += ["", f"**Depends on ({len(callees)})**"]
            out += [f"- {c.name(e['target'])}{' (heuristic link)' if e['confidence'] < 1 else ''}{c.cite(nid, e.get('line'))}"
                    for e in callees[:10]]
        if data:
            out += ["", "**Data access**"]
            out += [f"- **{e['kind']}** `{g.nodes[e['target']]['label']}`{c.cite(nid, e.get('line'))}" for e in data]
    if n.get("flags"):
        out += ["", f"⚠️ Flags: {', '.join(n['flags'])} (some links are resolved at runtime and cannot be proven statically)."]
    if n["kind"] in ("function", "paragraph", "class"):
        r = impact(g, nid, depth=4)
        out += ["", f"_Change risk: {r['risk_score']}/100 ({r['risk_level']}), {len(r['upstream'])} dependents. "
                    f"Ask \"what breaks if I change {n['label']}?\" for the full impact._"]
    return "\n".join(out)


def _table_answer(c: Ctx, tid: str, q: str) -> str:
    g = c.g
    want_writes = bool(re.search(r"writ|updat|insert|modif", q.lower()))
    t = g.nodes[tid]
    writers = [e for e in g.inc.get(tid, []) if e["kind"] == "writes"]
    readers = [e for e in g.inc.get(tid, []) if e["kind"] == "reads"]
    c.hl(tid, *[e["source"] for e in writers + readers])
    langs = sorted({g.nodes[e["source"]]["language"] for e in writers})
    out = [f"### Code that {'writes to' if want_writes else 'uses'} `{t['label']}`{c.cite(tid)}", ""]
    if writers:
        out.append(f"`{t['label']}` is written by **{len(writers)} code paths** in "
                   f"**{', '.join(L(l) for l in langs)}**:")
        out.append("")
        for e in writers:
            s = g.nodes[e["source"]]
            out.append(f"- {c.name(e['source'])} ({L(s['language'])}){c.cite(e['source'], e.get('line'))}")
    else:
        out.append(f"No code writes to `{t['label']}`.")
    if readers:
        out += ["", f"**Read by ({len(readers)})**"]
        for e in readers:
            s = g.nodes[e["source"]]
            out.append(f"- {c.name(e['source'])} ({L(s['language'])}){c.cite(e['source'], e.get('line'))}")
    if len(langs) > 1:
        out += ["", f"> ⚠️ **Shared mutable state:** {' and '.join(L(l) for l in langs)} both write `{t['label']}`. "
                    "Business rules (e.g. interest formulas) must stay identical in both code bases; a change in one "
                    "without the other causes silent data drift."]
    return "\n".join(out)


def _cycles_answer(c: Ctx) -> str:
    ins = insights(c.g)
    cyc = ins["cycles"]
    if not cyc:
        return "### Circular dependencies\n\nNo circular dependencies were found at class/module level."
    out = [f"### {len(cyc)} circular dependenc{'y' if len(cyc) == 1 else 'ies'} found", ""]
    for i, cy in enumerate(cyc, 1):
        c.hl(*cy["nodes"])
        out.append(f"**{i}. {' → '.join(cy['labels'] + [cy['labels'][0]])}** ({', '.join(cy['languages'])})")
        for ev in cy["evidence"]:
            line = _edge_line(c.g, ev["source"], ev["target"])
            out.append(f"   - {c.name(ev['source'])} {ev['kind']} {c.name(ev['target'])}{c.cite(ev['source'], line)}")
        out.append("")
    out.append("Cycles make components impossible to deploy, test or migrate independently. Break them by "
               "extracting the shared logic into a third component or inverting one dependency with an "
               "interface/event.")
    return "\n".join(out)


def _dead_answer(c: Ctx) -> str:
    dead = insights(c.g)["dead_code"]
    if not dead:
        return "### Dead code\n\nEvery function/paragraph has at least one caller or is an entry point."
    out = [f"### {len(dead)} unreferenced function{'s' if len(dead) != 1 else ''}", ""]
    for d in dead[:12]:
        c.hl(d["id"])
        out.append(f"- {c.name(d['id'])} ({d['loc']} lines){c.cite(d['id'])}")
    out += ["", "_Entry points (main, controllers, @Bean, tests, first COBOL paragraph) are excluded. Check for "
                "reflection or external callers before deleting._"]
    return "\n".join(out)


DIFF_RE = re.compile(r"differ|disagree|mismatch|inconsisten|conflict|duplicat|clash|same (rule|logic|formula|calculation)|in both")


def _job_answer(c: Ctx, job_id: str) -> str:
    """A JCL job explained step by step: what each step runs, what it reads and writes, when it is skipped."""
    g = c.g
    job = g.nodes[job_id]
    steps = sorted((x for x in g.children.get(job_id, []) if "jcl-step" in g.nodes[x].get("tags", [])),
                   key=lambda x: g.nodes[x].get("step_order", 0))
    out_edges: dict[str, list[dict]] = {}
    for e in g.edges:
        out_edges.setdefault(e["source"], []).append(e)
    sched = {r["node_id"]: r["text"] for r in (g.extras.get("rules") or {}).get("rules", []) if r["category"] == "scheduling"}
    c.hl(job_id, *steps)
    langs = sorted({L(g.nodes[e["target"]]["language"]) for s in steps for e in out_edges.get(s, []) if e["kind"] == "calls"})
    out = [f"### Batch job `{job['label']}`{c.cite(job_id)}", "",
           f"{len(steps)} steps run in order" + (f", handing work between {' and '.join(langs)}" if langs else "") + ".", ""]
    for i, sid in enumerate(steps, 1):
        sn = g.nodes[sid]
        es = out_edges.get(sid, [])
        runs = [e["target"] for e in es if e["kind"] == "calls"]
        reads = [g.nodes[e["target"]]["label"] for e in es if e["kind"] == "reads"]
        writes = [g.nodes[e["target"]]["label"] for e in es if e["kind"] == "writes"]
        pgm = (sn.get("signature") or "").split("PGM=")[-1] if "PGM=" in (sn.get("signature") or "") else ""
        what = (f"runs {', '.join(c.name(r) for r in runs)}" if runs else f"runs the `{pgm}` utility" if pgm else "runs")
        line = f"{i}. **{sn['label']}** {what}{c.cite(sid)}"
        io = []
        if reads:
            io.append("reads " + ", ".join(f"`{x}`" for x in reads))
        if writes:
            io.append("writes " + ", ".join(f"`{x}`" for x in writes))
        if io:
            line += "; " + " and ".join(io)
        if sid in sched:
            line += f". _{sched[sid]}_"
        out.append(line)
        c.hl(*runs)
    temps = sorted({g.nodes[e["target"]]["label"] for s in steps for e in out_edges.get(s, [])
                    if g.nodes[e["target"]]["label"].startswith("&&")})
    if temps:
        out += ["", f"Temporary datasets ({', '.join(f'`{t}`' for t in temps)}) only live for the run: they pass data from one step to the next."]
    out += ["", "Select any step and press **I** to see what a failure there would hold up."]
    return "\n".join(out)


def _batch_answer(c: Ctx, q: str) -> str:
    g = c.g
    jobs = [n for n in g.nodes.values() if "jcl-job" in n.get("tags", [])]
    if jobs:
        ql = q.lower()
        hit = next((j for j in jobs if j["label"].lower() in ql), None)
        if hit or re.search(r"\bjobs?\b|jcl|schedul|nightly|step", ql):
            return _job_answer(c, (hit or jobs[0])["id"])
    words = {w.lower() for w in re.findall(r"[A-Za-z]{4,}", q)} - STOP
    programs = [n for n in g.nodes.values()
                if n["language"] == "cobol" and n["kind"] == "file" and "copybook" not in n.get("tags", [])]
    if not programs:
        return _summary_answer(c)

    def rank(p):
        text = g.files.get(p["file"], "").lower()
        return -sum(text.count(w) for w in words)

    programs.sort(key=rank)
    main = programs[0]
    mid = main["id"]
    c.hl(mid)
    paras = [x for x in g.children.get(mid, []) if g.nodes[x]["kind"] == "paragraph"]
    entry = next((p for p in paras if "entry" in g.nodes[p].get("tags", [])), paras[0] if paras else None)
    head = g.files.get(main["file"], "")
    purpose = re.search(r"PURPOSE\s*:\s*(.+?)\*\s*$", head, re.M)
    out = [f"### Batch flow: `{main['label'].rsplit('.', 1)[0]}`{c.cite(mid)}", ""]
    if purpose:
        parts = [purpose.group(1).strip()]
        for line in head[purpose.end():].splitlines()[1:4]:
            m = re.match(r"^\s*\*\s{10,}(.+?)\*\s*$", line)
            if not m or ":" in m.group(1):
                break
            parts.append(m.group(1).strip())
        text = " ".join(parts).lower()
        out.append(f"Purpose (from the program header): _{text}_")
        out.append("")
    if entry:
        out.append(f"**Control flow** starting at entry paragraph {c.name(entry)}:")
        seen = set()

        def walk(p: str, depth: int, idx: list[int]):
            for e in g.out.get(p, []):
                if e["kind"] != "performs" or e["target"] in seen:
                    continue
                t = e["target"]
                seen.add(t)
                c.hl(t)
                extras = []
                for d in g.out.get(t, []):
                    if d["kind"] in ("reads", "writes"):
                        extras.append(f"{d['kind']} `{g.nodes[d['target']]['label']}`")
                    elif d["kind"] == "calls":
                        extras.append(f"CALLs `{g.nodes[d['target']]['label'].rsplit('.', 1)[0]}`")
                        c.hl(d["target"])
                idx[0] += 1
                out.append(f"{'   ' * depth}{idx[0] if depth == 0 else '-'}{'.' if depth == 0 else ''} "
                           f"`{g.nodes[t]['label']}`{(': ' + ', '.join(extras)) if extras else ''}"
                           f"{c.cite(t)}")
                if depth < 2:
                    walk(t, depth + 1, [0])

        walk(entry, 0, [0])
    reads = sorted({g.nodes[e["target"]]["label"] for x in [mid] + paras for e in g.out.get(x, []) if e["kind"] == "reads"})
    writes = sorted({g.nodes[e["target"]]["label"] for x in [mid] + paras for e in g.out.get(x, []) if e["kind"] == "writes"})
    out += ["", f"**Data:** reads {', '.join(f'`{t}`' for t in reads) or 'nothing'}; "
                f"writes {', '.join(f'`{t}`' for t in writes) or 'nothing'}."]
    # consumers of what it writes / other writers of what it reads
    consumers, co_writers = [], []
    for t in writes:
        tid = f"table:{t}"
        for e in g.inc.get(tid, []):
            src = e["source"]
            if src == mid or g.nodes[src].get("parent") == mid:
                continue
            if e["kind"] == "reads" and g.nodes[src]["language"] != "java":
                consumers.append((src, t, e))
            elif e["kind"] == "writes" and g.nodes[src]["language"] != "cobol":
                co_writers.append((src, t, e))
    if consumers:
        out += ["", "**Downstream consumers of its output**"]
        for src, t, e in consumers[:6]:
            c.hl(src)
            out.append(f"- {c.name(src)} ({L(g.nodes[src]['language'])}) reads `{t}`{c.cite(src, e.get('line'))}")
    if co_writers:
        out += ["", "**Also written online (shared state)**"]
        for src, t, e in co_writers[:6]:
            c.hl(src)
            out.append(f"- {c.name(src)} ({L(g.nodes[src]['language'])}) writes `{t}`{c.cite(src, e.get('line'))}")
        out += ["", "> Keep the online and batch logic in sync: both write the same columns."]
    others = [p for p in programs[1:]]
    if others:
        out += ["", "**Other batch programs:** " + ", ".join(f"`{p['label'].rsplit('.', 1)[0]}`{c.cite(p['id'])}" for p in others)]
    return "\n".join(out)


RULE_WORDS = {"rule", "rules", "business", "logic", "formula", "calculation", "calculated", "computed", "threshold",
              "thresholds", "policy", "validation", "validations", "show", "list", "what", "where", "applied"}


def _rules_answer(c: Ctx, entities: list[str], q: str = "") -> str:
    g = c.g
    data = g.extras.get("rules") or {"rules": [], "duplicates": [], "constant_clashes": []}
    rules = [r for r in data["rules"] if not r["technical"]]
    by_id = {r["id"]: r for r in data["rules"]}
    if DIFF_RE.search(q.lower()) and (data["duplicates"] or data["constant_clashes"]):
        n = len(data["duplicates"]) + len(data["constant_clashes"])
        out = ["### Business rules that disagree across languages", "",
               f"{n} places where the same rule or value is implemented more than once. A rewrite that ports only one copy changes behaviour.", ""]
        for d in data["duplicates"]:
            rs = [by_id[i] for i in d["rules"] if i in by_id]
            out.append(f"**{d['title']}**")
            for r in rs[:3]:
                out.append(f"- {c.name(r['node_id'])}: {r['text']}{c.cite(r['node_id'], r['line'])}")
                c.hl(r["node_id"])
            for note in d["notes"][1:2]:
                out.append(f"- _{note}_")
            out.append("")
        for k in data["constant_clashes"]:
            uses = ", ".join(f"`{u['name']}` ({L(u['language'])}){c.cite(u['node_id'], u['line'])}" for u in k["uses"][:3])
            out.append(f"**`{k['value']}` is hard-coded in {len(k['uses'])} places**: {uses}")
        out += ["", "Open the **Rules** tab to read each rule next to its code."]
        return "\n".join(out)
    entities = [e for e in entities if g.nodes[e]["kind"] not in ("module", "system")]
    scope = set()
    for e in entities:
        scope |= {e, *g.descendants(e)}
        scope |= {a for a in g.ancestors(e)} if g.nodes[e]["kind"] in ("function", "paragraph") else set()
    picked = [r for r in rules if r["node_id"] in scope] if scope else []
    from_scope = bool(picked)
    if not picked:
        words = [w for w in re.findall(r"[a-z]{4,}", q.lower()) if w not in STOP and w not in RULE_WORDS]
        picked = [r for r in rules if any(w.rstrip("s") in (r["text"] + " " + r["owner"]).lower() for w in words)]
    title = (f"Business rules in {', '.join(c.name(e) for e in entities[:2])}" if from_scope
             else "Business rules matching your question" if picked else "Business rules found in the code")
    if not picked:
        order = ["calculation", "decision table", "validation", "fallback", "scoring", "threshold", "scheduling", "guard", "condition"]
        picked = sorted(rules, key=lambda r: order.index(r["category"]) if r["category"] in order else 99)[:10]
    out = [f"### {title}", "", f"{data['summary']['business'] if data.get('summary') else len(rules)} business rules were "
           "extracted deterministically from the source. Each one links to its line.", ""]
    for r in picked[:12]:
        out.append(f"- **{r['category'].capitalize()}** in {c.name(r['node_id'])}: {r['text']}{c.cite(r['node_id'], r['line'])}")
        c.hl(r["node_id"])
    if data["duplicates"]:
        out += ["", "**Logic that exists in more than one language**"]
        for d in data["duplicates"][:3]:
            owners = " and ".join(f"{c.name(by_id[i]['node_id'])}{c.cite(by_id[i]['node_id'], by_id[i]['line'])}"
                                  for i in d["rules"][:2] if i in by_id)
            out.append(f"- {d['title']}: {owners}. {' '.join(d['notes'][1:2] or d['notes'][:1])}")
    if data["constant_clashes"]:
        out += ["", "**Hard-coded values repeated across languages**"]
        for k in data["constant_clashes"][:3]:
            uses = ", ".join(f"`{u['name']}` ({L(u['language'])}){c.cite(u['node_id'], u['line'])}" for u in k["uses"][:3])
            out.append(f"- `{k['value']}`: {uses}")
    return "\n".join(out)


def _crud_answer(c: Ctx, entities: list[str]) -> str:
    g = c.g
    m = g.extras.get("crud") or {"per_table": [], "cells": []}
    tables = [e for e in entities if g.nodes[e]["kind"] == "table"]
    rows = [t for t in m["per_table"] if not tables or t["table"] in tables]
    out = ["### Create / read / update / delete by table", ""]
    word = {"creators": "Creates (C)", "readers": "Reads (R)", "updaters": "Updates (U)", "deleters": "Deletes (D)"}
    for t in rows[:6]:
        c.hl(t["table"])
        out.append(f"**`{t['label']}`**{c.cite(t['table'])}" + (f": {', '.join(t['flags'])}" if t["flags"] else ""))
        for k, w in word.items():
            if t[k]:
                out.append(f"- {w}: " + ", ".join(f"{c.name(p)}{c.cite(p)}" for p in t[k][:5]))
                c.hl(*t[k][:5])
        out.append("")
    out.append("Open the **Data** tab for the full matrix, with every cell linked to its SQL statement.")
    return "\n".join(out)


def _modernize_answer(c: Ctx) -> str:
    g = c.g
    m = g.extras.get("modernize")
    if not m:
        return "No modernization plan could be computed for this codebase."
    out = ["### Suggested migration order (strangler fig)", "",
           f"{m['summary']['units']} units grouped into **{m['summary']['candidates']} service candidates** "
           f"over **{m['summary']['waves']} waves**. Average readiness {m['summary']['avg_readiness']}/100.", ""]
    for w in m["waves"]:
        cands = [x for x in m["candidates"] if x["wave"] == w["wave"]]
        out.append(f"**Wave {w['wave']}**: {w['rationale']}")
        for x in cands:
            mem = ", ".join(f"{c.name(u['id'])}{c.cite(u['id'])}" for u in x["members"][:4])
            extra = f" Owns {', '.join('`' + t + '`' for t in x['tables'][:3])}." if x["tables"] else ""
            out.append(f"- **{x['name']}** (readiness {x['readiness']}): {mem}.{extra}"
                       + (f" {x['note']}" if x.get("note") else ""))
            c.hl(*[u["id"] for u in x["members"]])
        out.append("")
    data_seams = [s for s in m["seams"] if s["kind"] == "data"]
    if data_seams:
        out += ["**Resolve before moving**"] + [f"- `{s['label']}`: {s['detail']}{c.cite(s['id'])}" for s in data_seams]
    return "\n".join(out)


def _summary_answer(c: Ctx) -> str:
    g = c.g
    s = g.stats
    ins = insights(g)
    langs = ", ".join(f"{L(k)} ({v} files)" for k, v in s["languages"].items())
    out = [f"### {g.name} at a glance", "",
           f"**{s['files']} files, {s['loc']:,} lines** across {langs}. The unified graph has "
           f"{s['nodes']} nodes and {s['edges']} relationships. Health score **{ins['health']['score']}/100**.", "",
           "**Subsystems**"]
    for sub in g.children.get("sys:root", []):
        mods = [m for m in g.children.get(sub, []) if "tests" not in g.nodes[m].get("tags", [])]
        out.append(f"- **{g.nodes[sub]['label']}**: {', '.join('`' + g.nodes[m]['label'] + '`' for m in mods)}")
        c.hl(sub)
    apis = [n for n in g.nodes.values() if n["kind"] == "api"]
    progs = [n for n in g.nodes.values() if n["language"] == "cobol" and n["kind"] == "file" and "copybook" not in n["tags"]]
    if apis or progs:
        out += ["", "**Entry points**"]
        for a in apis[:6]:
            out.append(f"- `{a['label']}` → {c.name(a['parent'])}{c.cite(a['parent'])}")
        for p in progs:
            out.append(f"- Batch program `{p['label'].rsplit('.', 1)[0]}`{c.cite(p['id'])}")
    tables = ins["shared_tables"]
    if tables:
        out += ["", "**Core data**"]
        for t in tables[:6]:
            warn = " ⚠️ written from " + " + ".join(L(l) for l in t["writer_languages"]) if t["multi_writer"] else ""
            out.append(f"- `{t['label']}`: {len(t['writers'])} writers, {len(t['readers'])} readers{warn}{c.cite(t['id'])}")
    hot = ins["hotspots"]["fan_in"][:3]
    if hot:
        out += ["", "**Most depended-on code**"]
        for h in hot:
            out.append(f"- {c.name(h['id'])}: fan-in {h['fan_in']}{c.cite(h['id'])}")
    warn = []
    if ins["cycles"]:
        warn.append(f"{len(ins['cycles'])} circular dependenc{'y' if len(ins['cycles']) == 1 else 'ies'} "
                    f"({'; '.join(' ↔ '.join(cy['labels']) for cy in ins['cycles'][:2])})")
    if ins["dead_code"]:
        warn.append(f"{len(ins['dead_code'])} unreferenced function(s), e.g. {c.name(ins['dead_code'][0]['id'])}"
                    f"{c.cite(ins['dead_code'][0]['id'])}")
    if ins["unresolved_calls"]:
        warn.append(f"{ins['unresolved_calls']} dynamic call(s) that can only be resolved at runtime")
    if warn:
        out += ["", "**Watch out for**"] + [f"- {w}" for w in warn]
    out += ["", "**Suggested reading order:** REST controllers → services → repositories → shared tables → "
                "batch programs that consume the same tables."]
    return "\n".join(out)


def build_answer(g: CodeGraph, question: str, focus: Optional[str] = None) -> dict:
    c = Ctx(g)
    entities = extract_entities(g, question, focus)
    intent = detect_intent(question, entities, g)
    primary = entities[0] if entities else None
    if intent == "impact" and primary:
        # prefer a function over its class when both matched
        md = _impact_answer(c, primary)
    elif intent == "table":
        tid = next(e for e in entities if g.nodes[e]["kind"] == "table")
        md = _table_answer(c, tid, question)
    elif intent == "rules":
        md = _rules_answer(c, entities, question)
    elif intent == "crud":
        md = _crud_answer(c, entities)
    elif intent == "modernize":
        md = _modernize_answer(c)
    elif intent == "cycles":
        md = _cycles_answer(c)
    elif intent == "dead":
        md = _dead_answer(c)
    elif intent == "batch":
        md = _batch_answer(c, question)
    elif intent in ("explain", "callers") and primary:
        md = _explain_answer(c, primary, focus_callers=intent == "callers")
        for extra in entities[1:3]:
            if g.nodes[extra]["kind"] in ("function", "paragraph", "table", "class") and extra != primary:
                md += "\n\n" + _explain_answer(c, extra)
    else:
        md = _summary_answer(c)
    snippets = []
    for e in entities[:2]:
        n = g.nodes[e]
        if n.get("file") and n.get("line_start") and n["file"] in g.files:
            lines = g.files[n["file"]].splitlines()
            a = n["line_start"]
            b = min(n.get("line_end") or a, a + 40)
            body = "\n".join(f"{i:>4} | {lines[i - 1]}" for i in range(a, min(b, len(lines)) + 1))
            snippets.append({"file": n["file"], "start": a, "end": b, "code": body})
    return {
        "intent": intent,
        "entities": entities,
        "answer_markdown": md,
        "citations": list(c.citations.values()),
        "highlighted_nodes": c.highlight[:60],
        "snippets": snippets,
        "facts": c.facts,
    }
