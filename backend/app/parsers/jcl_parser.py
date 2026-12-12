"""JCL parser: batch jobs, job steps and the datasets they pass between them.

Mapped onto the shared node kinds so semantic zoom works unchanged:
  JOB card      -> "class"    (tag "jcl-job")
  EXEC step     -> "function" (tag "jcl-step"), calls the program it runs
  DD DSN=...    -> "table"    (tag "dataset"); DISP decides reads vs writes

Handles ``EXEC PGM=X``, DB2 batch through ``EXEC PGM=IKJEFT01`` with
``RUN PROGRAM(X)`` in the SYSTSIN stream, ``EXEC procname`` (flagged), continuation
lines, temporary datasets (``&&TEMP``) and ``COND=`` / ``IF`` restart hints.
"""
from __future__ import annotations

import re

from .base import BaseParser, FileResult, RawEdge, make_node

JOB_RE = re.compile(r"^//([A-Z@#$][A-Z0-9@#$]{0,7})\s+JOB\b(.*)$")
EXEC_RE = re.compile(r"^//([A-Z@#$][A-Z0-9@#$]{0,7})?\s+EXEC\s+(.*)$")
DD_RE = re.compile(r"^//([A-Z@#$][A-Z0-9@#$.]{0,16})?\s+DD\b(.*)$")
PGM_RE = re.compile(r"\bPGM=([A-Z@#$][A-Z0-9@#$]{0,7})")
PROC_RE = re.compile(r"^(?:PROC=)?([A-Z@#$][A-Z0-9@#$]{0,7})\b")
DSN_RE = re.compile(r"\bDSN(?:AME)?=([&A-Z0-9@#$.()+-]+)")
DISP_RE = re.compile(r"\bDISP=\(?([A-Z]+)")
RUN_RE = re.compile(r"\bRUN\s+PROGRAM\s*\(\s*([A-Z@#$][A-Z0-9@#$]{0,7})\s*\)")
COND_RE = re.compile(r"\bCOND=(\([^)]*\)+|[^,\s]+)")
PY_RE = re.compile(r"\bpython3?\s+(\S+?\.py)\b", re.I)
NOT_DATA_DD = {"STEPLIB", "JOBLIB", "SYSTSPRT", "SYSPRINT", "SYSOUT", "SYSUDUMP", "SYSABEND"}
DB2_LAUNCHERS = {"IKJEFT01", "IKJEFT1A", "IKJEFT1B", "DSNUTILB"}
UTILITIES = {"IEFBR14", "IEBGENER", "SORT", "ICEMAN", "IDCAMS", "IEBCOPY", "DFSORT", "SYNCSORT"}


def _logical_lines(text: str) -> list[tuple[int, str]]:
    """Join JCL continuation lines. Returns (first_line_no, statement) pairs.

    Inline data (lines without //) is returned as-is so SYSTSIN can be scanned.
    """
    out: list[tuple[int, str]] = []
    pending: tuple[int, str] | None = None
    for i, raw in enumerate(text.splitlines(), start=1):
        line = raw[:72].rstrip()
        if line.startswith("//*"):
            continue
        if line.startswith("//"):
            body = line
            if pending and pending[1].endswith(","):
                pending = (pending[0], pending[1] + body[2:].strip())
                continue
            if pending:
                out.append(pending)
            pending = (i, body)
        else:
            if pending:
                out.append(pending)
                pending = None
            if line.strip() and line.strip() != "/*":
                out.append((i, line))
    if pending:
        out.append(pending)
    return out


class JclParser(BaseParser):
    language = "jcl"
    extensions = (".jcl", ".job", ".proc")

    def parse(self, path: str, text: str) -> FileResult:
        res = FileResult()
        file_id = f"jcl:{path}"
        n_lines = text.count("\n") + 1
        label = path.rsplit("/", 1)[-1]
        res.nodes.append(make_node(file_id, label, "file", self.language, path, 1, n_lines))

        job_id = None
        steps: list[dict] = []
        datasets: dict[str, str] = {}
        cur_step: dict | None = None
        for line_no, stmt in _logical_lines(text):
            upper = stmt.upper()
            m = JOB_RE.match(upper)
            if m:
                name = m.group(1)
                job_id = f"jcl:job:{name}"
                res.nodes.append(make_node(job_id, name, "class", self.language, path, line_no, n_lines, file_id,
                                           signature=f"JOB {name}", tags=["jcl-job"]))
                continue
            m = EXEC_RE.match(upper)
            if m:
                step_name = m.group(1) or f"STEP{len(steps) + 1:02d}"
                params = m.group(2)
                pgm = PGM_RE.search(params)
                step = {"name": step_name, "line": line_no, "program": pgm.group(1) if pgm else None,
                        "proc": None, "cond": None, "script": None}
                py = PY_RE.search(stmt)
                if py:  # BPXBATCH / shell step running a Python script
                    step["script"] = py.group(1)
                if not pgm:
                    pm = PROC_RE.match(params.strip())
                    step["proc"] = pm.group(1) if pm else None
                cm = COND_RE.search(params)
                step["cond"] = cm.group(1) if cm else None
                steps.append(step)
                cur_step = step
                continue
            m = DD_RE.match(upper)
            if m and cur_step is not None:
                params = m.group(2)
                dm = DSN_RE.search(params)
                if not dm or (m.group(1) or "") in NOT_DATA_DD:
                    continue
                dsn = dm.group(1).rstrip(",")
                disp = (DISP_RE.search(params).group(1) if DISP_RE.search(params) else "SHR")
                cur_step.setdefault("dd", []).append((m.group(1) or "", dsn, disp, line_no))
                datasets.setdefault(dsn, "")
                continue
            if cur_step is not None and not stmt.startswith("//"):
                rm = RUN_RE.search(upper)
                if rm:
                    cur_step["program"] = rm.group(1)
                    cur_step["db2"] = True

        if job_id is None:  # a PROC member or a fragment: hang steps off the file
            job_id = file_id

        for dsn in datasets:
            temp = dsn.startswith("&&")
            did = f"dataset:{dsn}"
            node = make_node(did, dsn, "table", self.language, path, None, None, file_id,
                             signature=f"{'temporary ' if temp else ''}dataset {dsn}", tags=["dataset"])
            res.nodes.append(node)

        for idx, s in enumerate(steps):
            end = steps[idx + 1]["line"] - 1 if idx + 1 < len(steps) else n_lines
            sid = f"jcl:{job_id.rsplit(':', 1)[-1]}.{s['name']}"
            prog = s["program"]
            sig = f"{s['name']} EXEC PGM={prog}" if prog else f"{s['name']} EXEC {s['proc'] or '?'}"
            node = make_node(sid, s["name"], "function", self.language, path, s["line"], end, job_id,
                             signature=sig, tags=["jcl-step"])
            node["step_order"] = idx + 1
            if s.get("db2"):
                node["tags"].append("db2")
            if s["cond"]:
                node["tags"].append(f"cond {s['cond']}")
            if idx == 0:
                node["tags"].append("entry")
            res.nodes.append(node)
            if s["script"]:
                node["signature"] = f"{s['name']} EXEC PGM={prog} (python {s['script'].rsplit('/', 1)[-1]})"
                node["tags"].append("python")
                res.edges.append(RawEdge(sid, "calls", ref={"type": "py_script", "path": s["script"]}, line=s["line"]))
            elif prog and prog not in UTILITIES and prog not in DB2_LAUNCHERS and prog != "BPXBATCH":
                res.edges.append(RawEdge(sid, "calls", ref={"type": "cobol_program", "name": prog}, line=s["line"]))
            elif prog in UTILITIES:
                node["tags"].append("utility")
            elif s["proc"]:
                node["flags"].append("unresolved-call")
                res.unresolved += 1
            for _dd, dsn, disp, ln in s.get("dd", []):
                kind = "writes" if disp in ("NEW", "MOD") else "reads"
                ops = "C" if disp == "NEW" else ("U" if disp == "MOD" else "R")
                res.edges.append(RawEdge(sid, kind, target=f"dataset:{dsn}", line=ln, ops=ops))
        res.meta["job"] = job_id
        return res

    def resolve(self, ref: dict, index) -> list[tuple[str, float]]:
        if ref["type"] == "cobol_program":
            fid = index.cobol_programs.get(ref["name"].upper())
            return [(fid, 1.0)] if fid else []
        if ref["type"] == "py_script":
            parts = ref["path"].replace("\\", "/").rsplit(".", 1)[0].split("/")
            for n in (2, 1):  # "scripts.load_rates", then "load_rates"
                hits = index.py_modules.get(".".join(parts[-n:]))
                if hits:
                    return [(hits[0], 1.0 if n == 2 else 0.6)]
        return []
