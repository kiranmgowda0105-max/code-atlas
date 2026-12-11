"""COBOL parser (fixed and free format).

Extracts PROGRAM-ID, paragraphs/sections in the PROCEDURE DIVISION,
PERFORM (incl. THRU), CALL 'X' (static) / CALL WS-VAR (dynamic, flagged),
COPY members, and EXEC SQL ... END-EXEC blocks (SELECT/INSERT/UPDATE/DELETE,
cursor declarations) mapped to reads/writes edges on table nodes.
"""
from __future__ import annotations

import re

from .base import BaseParser, FileResult, RawEdge, extract_sql_tables, make_node

PARA_RE = re.compile(r"^([A-Z0-9][A-Z0-9-]*)(\s+SECTION)?\s*\.\s*$")
PERFORM_RE = re.compile(r"\bPERFORM\s+([A-Z0-9][A-Z0-9-]*)(?:\s+(?:THRU|THROUGH)\s+([A-Z0-9][A-Z0-9-]*))?")
CALL_STATIC_RE = re.compile(r"\bCALL\s+['\"]([A-Z0-9@#$-]+)['\"]")
CALL_DYNAMIC_RE = re.compile(r"\bCALL\s+([A-Z][A-Z0-9-]*)\b")
COPY_RE = re.compile(r"\bCOPY\s+['\"]?([A-Z0-9@#$-]+)['\"]?")
SQL_RE = re.compile(r"EXEC\s+SQL\b(.*?)END-EXEC", re.S)
CURSOR_RE = re.compile(r"DECLARE\s+([A-Z0-9-]+)\s+CURSOR\b.*?\bFOR\b(.*)", re.S)
COMPLEXITY_RE = re.compile(r"\b(IF|WHEN|UNTIL|VARYING)\b")
RESERVED = {"UNTIL", "VARYING", "WITH", "TEST", "TIMES", "THRU", "THROUGH", "FOREVER"}


def code_lines(text: str) -> list[str]:
    """Return code area of each line (comments blanked); index i == line i+1."""
    out = []
    for raw in text.splitlines():
        line = raw.rstrip("\r\n")
        fixed = len(line) >= 7 and re.fullmatch(r"[0-9 ]{6}", line[:6] or "      ") is not None
        if fixed:
            if line[6:7] in ("*", "/"):
                out.append("")
                continue
            code = line[7:72]
        else:
            if line.lstrip().startswith("*>") or line.startswith("*"):
                out.append("")
                continue
            code = line
        code = code.split("*>")[0]
        out.append(code.upper() if not fixed else code.upper())
    return out


class CobolParser(BaseParser):
    language = "cobol"
    extensions = (".cbl", ".cob", ".cpy", ".cobol", ".pco")

    def parse(self, path: str, text: str) -> FileResult:
        res = FileResult()
        file_id = f"cobol:{path}"
        lines = code_lines(text)
        n_lines = len(lines) or 1
        label = path.rsplit("/", 1)[-1]
        fnode = make_node(file_id, label, "file", self.language, path, 1, n_lines)
        res.nodes.append(fnode)
        joined = "\n".join(lines)

        if path.lower().endswith(".cpy"):
            fnode["tags"].append("copybook")
            stem = label.rsplit(".", 1)[0].upper()
            res.meta["copybook"] = stem
            fnode["_copybook"] = stem
            return res

        pm = re.search(r"PROGRAM-ID\.\s*['\"]?([A-Z0-9-]+)", joined)
        program = pm.group(1) if pm else label.rsplit(".", 1)[0].upper()
        res.meta["program"] = program
        fnode["_program"] = program
        fnode["signature"] = f"PROGRAM-ID. {program}"

        proc_line = None
        for i, l in enumerate(lines):
            if re.search(r"\bPROCEDURE\s+DIVISION\b", l):
                proc_line = i
                break

        paras: list[tuple[str, int]] = []  # (name, 0-based line)
        if proc_line is not None:
            for strict in (True, False):
                for i in range(proc_line + 1, len(lines)):
                    l = lines[i]
                    if not l or (strict and l.startswith(" ")):
                        continue
                    m = PARA_RE.match(l.strip())
                    if m and m.group(1) not in {"END-IF", "END-EXEC", "EXIT", "GOBACK", "CONTINUE", "END-PERFORM", "END-EVALUATE"}:
                        paras.append((m.group(1), i))
                if paras:
                    break
        para_ids: dict[str, str] = {}
        ranges: list[tuple[int, int, str]] = []
        for idx, (name, start) in enumerate(paras):
            end = paras[idx + 1][1] - 1 if idx + 1 < len(paras) else len(lines) - 1
            while end > start and not lines[end].strip():
                end -= 1
            pid = f"cobol:{program}.{name}"
            body = "\n".join(lines[start:end + 1])
            node = make_node(pid, name, "paragraph", self.language, path, start + 1, end + 1, file_id,
                             complexity=1 + len(COMPLEXITY_RE.findall(body)),
                             signature=f"{name}{' SECTION' if 'SECTION' in lines[start] else ''}.")
            if idx == 0:
                node["tags"].append("entry")
            res.nodes.append(node)
            para_ids[name] = pid
            ranges.append((start, end, pid))

        def owner(line0: int) -> str:
            for a, b, pid in ranges:
                if a <= line0 <= b:
                    return pid
            return file_id

        # PERFORM / CALL scanning per line (EXEC SQL blocks excluded)
        sql_spans = [(m.start(), m.end()) for m in SQL_RE.finditer(joined)]
        offset = 0
        line_offsets = []
        for l in lines:
            line_offsets.append(offset)
            offset += len(l) + 1

        def in_sql(off: int) -> bool:
            return any(a <= off < b for a, b in sql_spans)

        for i, l in enumerate(lines):
            if not l.strip() or in_sql(line_offsets[i]):
                continue
            src = owner(i)
            for m in PERFORM_RE.finditer(l):
                for target in (m.group(1), m.group(2)):
                    if target and target not in RESERVED and target in para_ids:
                        res.edges.append(RawEdge(src, "performs", target=para_ids[target], line=i + 1))
            for m in CALL_STATIC_RE.finditer(l):
                res.edges.append(RawEdge(src, "calls", ref={"type": "cobol_program", "name": m.group(1)}, line=i + 1))
            for m in CALL_DYNAMIC_RE.finditer(l):
                node = next((n for n in res.nodes if n["id"] == src), None)
                if node is not None and "dynamic-call" not in node["flags"]:
                    node["flags"].append("dynamic-call")
                res.unresolved += 1
            for m in COPY_RE.finditer(l):
                res.edges.append(RawEdge(file_id, "copies", ref={"type": "cobol_copy", "name": m.group(1)}, line=i + 1))

        # EXEC SQL blocks
        for m in SQL_RE.finditer(joined):
            sql = m.group(1).strip()
            line0 = joined.count("\n", 0, m.start())
            src = owner(line0)
            cm = CURSOR_RE.search(sql)
            if cm:
                sql = cm.group(2)
            reads, writes = extract_sql_tables(sql)
            for t in reads - writes:
                res.edges.append(RawEdge(src, "reads", ref={"type": "table", "name": t}, line=line0 + 1))
            for t in writes:
                res.edges.append(RawEdge(src, "writes", ref={"type": "table", "name": t}, line=line0 + 1))
        return res

    def resolve(self, ref: dict, index) -> list[tuple[str, float]]:
        if ref["type"] == "cobol_program":
            fid = index.cobol_programs.get(ref["name"].upper())
            return [(fid, 1.0)] if fid else []
        if ref["type"] == "cobol_copy":
            fid = index.copybooks.get(ref["name"].upper())
            return [(fid, 1.0)] if fid else []
        return []
