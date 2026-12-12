"""Business-rule extraction.

Mines the decisions and formulas buried in code and restates them in plain
English, each with its file:line. Deterministic: no LLM involved.

  COBOL   COMPUTE (calculations), IF (conditions, fallbacks), EVALUATE (decision tables)
  Java    if-guards that throw or return, BigDecimal / arithmetic formulas, named constants
  Python  if / conditional-expression decisions and min/max caps (via ast)

It also cross-checks languages: the same formula implemented twice (with the
rounding modes compared) and the same hard-coded value repeated in several
languages. Those are the places where a legacy rewrite silently changes results.
"""
from __future__ import annotations

import ast
import re
from collections import defaultdict
from decimal import Decimal, InvalidOperation
from typing import Optional

from ..parsers.cobol_parser import code_lines
from .model import CodeGraph

LANG = {"cobol": "COBOL", "java": "Java", "python": "Python", "jcl": "JCL", "sql": "SQL"}

TECH_WORDS = re.compile(r"\b(SQLCODE|SQLSTATE|RETURN-CD|RETURN-CODE|FILE-STATUS|EOF|WS-EOF\w*|ERRORS?)\b")
COBOL_VERBS = ("MOVE", "ADD", "SUBTRACT", "MULTIPLY", "DIVIDE", "COMPUTE", "PERFORM", "CALL", "DISPLAY",
               "SET", "EXEC", "STRING", "WRITE", "READ", "GO", "CONTINUE", "INITIALIZE", "STOP", "GOBACK",
               "IF", "EVALUATE", "ELSE", "END-IF", "END-EVALUATE", "WHEN", "OPEN", "CLOSE", "ACCEPT")
ABBREV = {
    "INT": "interest", "AMT": "amount", "CD": "code", "MM": "months", "TOT": "total", "CR": "credit",
    "DR": "debit", "ACCT": "account", "TXN": "transaction", "DT": "date", "NBR": "number", "NO": "number",
    "BAL": "balance", "CUST": "customer", "PCT": "percent", "QTY": "quantity", "RT": "rate", "STMT": "statement",
    "calc": "calculate", "emi": "EMI", "acct": "account", "txn": "transaction",
}
TRIVIAL = {Decimal(0), Decimal(1), Decimal(2), Decimal(100)}


# ---------------------------------------------------------------- helpers
def humanize(name: str) -> str:
    """WS-DAILY-INT -> 'daily interest'; calcInterest -> 'calculate interest'."""
    if "-" in name or name.isupper():
        parts = [p for p in name.split("-") if p]
        if parts and len(parts[0]) <= 2 and len(parts) > 1:  # WS-, LR-, RP-, LK- prefixes
            parts = parts[1:]
        return " ".join(ABBREV.get(p, p.lower()) for p in parts)
    words = re.sub(r"([a-z0-9])([A-Z])", r"\1 \2", name).split()
    return " ".join(ABBREV.get(w.lower(), w.lower()) for w in words)


def _num(s: str) -> Optional[Decimal]:
    try:
        return Decimal(s.strip("'\"")).normalize()
    except (InvalidOperation, ValueError):
        return None


def _cap(s: str) -> str:
    return s[:1].upper() + s[1:]


def _fmt(v: Decimal) -> str:
    return format(v, "f")


def _clean(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip()


def _balanced(text: str, start: int, open_ch: str = "(", close_ch: str = ")") -> int:
    """Index just past the bracket matching text[start] (which must be open_ch)."""
    depth = 0
    i = start
    in_str = None
    while i < len(text):
        c = text[i]
        if in_str:
            if c == "\\":
                i += 2
                continue
            if c == in_str:
                in_str = None
        elif c in "\"'":
            in_str = c
        elif c == open_ch:
            depth += 1
        elif c == close_ch:
            depth -= 1
            if depth == 0:
                return i + 1
        i += 1
    return len(text)


class _Collector:
    def __init__(self, g: CodeGraph) -> None:
        self.g = g
        self.rules: list[dict] = []
        self.constants: list[dict] = []  # {value, name, language, file, line}
        self._tables: dict[str, list[str]] = {}

    def tables_of(self, nid: str) -> list[str]:
        if nid not in self._tables:
            self._tables[nid] = sorted({self.g.nodes[e["target"]]["label"] for e in self.g.out.get(nid, [])
                                        if e["kind"] in ("reads", "writes") and e["target"] in self.g.nodes})
        return self._tables[nid]

    def add(self, nid: str, category: str, text: str, code: str, line: int, line_end: Optional[int] = None,
            technical: bool = False, **extra) -> dict:
        n = self.g.nodes[nid]
        rule = {
            "id": f"R{len(self.rules) + 1:03d}",
            "node_id": nid,
            "owner": self.g.display_name(nid),
            "language": n["language"],
            "category": category,
            "text": text,
            "code": code.strip("\n"),
            "file": n.get("file"),
            "line": line,
            "line_end": line_end or line,
            "technical": technical,
            "tables": self.tables_of(nid),
        }
        rule.update(extra)
        self.rules.append(rule)
        return rule


# ---------------------------------------------------------------- COBOL
def _cobol_statements(lines: list[str], start0: int, end0: int) -> list[tuple[int, str]]:
    """Group a paragraph's code lines into statements: (first line no, text)."""
    out: list[tuple[int, str]] = []
    for i in range(start0, end0 + 1):
        raw = lines[i].strip()
        if not raw:
            continue
        first = raw.split()[0].rstrip(".")
        if out and first not in COBOL_VERBS and not raw.startswith("EXEC") and not out[-1][1].endswith("."):
            out[-1] = (out[-1][0], out[-1][1] + " " + raw)
        else:
            out.append((i + 1, raw))
    return out


def _cobol_cond(cond: str) -> str:
    c = _clean(cond)
    c = re.sub(r"\bNOT\s*=\s*", "≠ ", c)
    c = re.sub(r"\bNOT\s+GREATER\s+THAN\b", "≤", c)
    c = re.sub(r"\bGREATER\s+THAN\b", ">", c)
    c = re.sub(r"\bLESS\s+THAN\b", "<", c)
    c = c.replace(">=", "≥").replace("<=", "≤")
    return c


def _cobol_action(stmt: str) -> str:
    s = _clean(stmt).rstrip(".")
    m = re.match(r"MOVE\s+(.+?)\s+TO\s+(\S+)", s)
    if m:
        return f"set {m.group(2)} to {m.group(1)}"
    m = re.match(r"ADD\s+(.+?)\s+TO\s+(\S+)", s)
    if m:
        return f"add {m.group(1)} to {m.group(2)}"
    m = re.match(r"PERFORM\s+(\S+)", s)
    if m:
        return f"run {m.group(1)}"
    m = re.match(r"SET\s+(\S+)\s+TO\s+TRUE", s)
    if m:
        return f"flag {m.group(1)}"
    if s.startswith("EXEC SQL"):
        return "run SQL"
    if s.startswith("EVALUATE"):
        return f"apply the {s.split()[1] if len(s.split()) > 1 else ''} decision table"
    return s.lower()


def _cobol_rules(c: _Collector, nid: str) -> None:
    g = c.g
    n = g.nodes[nid]
    text = g.files.get(n["file"] or "")
    if not text or not n.get("line_start"):
        return
    lines = code_lines(text)
    raw_lines = text.splitlines()
    s0, e0 = n["line_start"] - 1, min(n["line_end"] or n["line_start"], len(lines)) - 1
    stmts = _cobol_statements(lines, s0, e0)
    i = 0
    while i < len(stmts):
        ln, st = stmts[i]
        word = st.split()[0]
        if word == "COMPUTE":
            m = re.match(r"COMPUTE\s+(\S+)(\s+ROUNDED)?\s*=\s*(.+?)\.?$", _clean(st))
            if m:
                target, rounded, expr = m.group(1), bool(m.group(2)), m.group(3)
                end = ln + st.count("  ")  # approximate; refined below
                end = ln
                while end < len(raw_lines) and not raw_lines[end - 1].rstrip().endswith((".", expr[-6:])) and end < e0 + 1:
                    end += 1
                for num in re.findall(r"(?<![\w-])(\d+(?:\.\d+)?)(?![\w-])", expr):
                    v = _num(num)
                    if v is not None and v not in TRIVIAL:
                        c.constants.append({"value": _fmt(v), "name": f"literal in {target}", "language": "cobol",
                                            "file": n["file"], "line": ln, "node_id": nid})
                c.add(nid, "calculation",
                      f"{_cap(humanize(target))} = {expr.replace(' * ', ' × ').replace(' / ', ' ÷ ')}" + (" (rounded half away from zero)" if rounded else " (truncated)"),
                      "\n".join(raw_lines[ln - 1:end]), ln, end, target=target, expression=expr,
                      rounding="HALF_UP" if rounded else "TRUNCATE")
        elif word == "IF":
            cond = st[2:].strip()
            then, other, depth, j = [], [], 0, i + 1
            branch = then
            while j < len(stmts):
                w = stmts[j][1].split()[0].rstrip(".")
                if w == "IF":
                    depth += 1
                elif w == "END-IF":
                    if depth == 0:
                        break
                    depth -= 1
                elif w == "ELSE" and depth == 0:
                    branch = other
                    j += 1
                    continue
                branch.append(stmts[j][1])
                if stmts[j][1].endswith(".") and depth == 0:
                    break
                j += 1
            end_ln = stmts[min(j, len(stmts) - 1)][0]
            acts = [_cobol_action(a) for a in then]
            alt = [_cobol_action(a) for a in other]
            literals = [m.group(1) for a in then for m in [re.match(r"MOVE\s+([\d.]+)\s+TO", _clean(a))] if m]
            business_literals = [x for x in literals if (_num(x) or Decimal(0)) not in TRIVIAL
                                 and not re.search(rf"MOVE\s+{re.escape(x)}\s+TO\s+\S*(RETURN|ERR|STATUS)", " ".join(then))]
            technical = bool(TECH_WORDS.search(cond)) and not business_literals
            category = "fallback" if business_literals else ("condition" if not technical else "error handling")
            for lit in business_literals:
                tgt = re.search(rf"MOVE\s+{re.escape(lit)}\s+TO\s+(\S+)", " ".join(then))
                c.constants.append({"value": _fmt(_num(lit)), "name": tgt.group(1) if tgt else "literal",
                                    "language": "cobol", "file": n["file"], "line": ln, "node_id": nid})
            sentence = f"If {_cobol_cond(cond)}: {'; '.join(acts) or 'continue'}"
            if alt:
                sentence += f". Otherwise: {'; '.join(alt)}"
            if business_literals:
                sentence += f". Hard-coded default {', '.join(business_literals)}."
            c.add(nid, category, sentence, "\n".join(raw_lines[ln - 1:end_ln]), ln, end_ln, technical=technical)
        elif word == "EVALUATE":
            subject = _clean(st[len("EVALUATE"):])
            rows: list[dict] = []
            j = i + 1
            while j < len(stmts) and not stmts[j][1].startswith("END-EVALUATE"):
                s = stmts[j][1]
                if s.startswith("WHEN"):
                    body = _clean(s[4:])
                    # inline action: WHEN 'CR' ADD X TO Y
                    m = re.match(r"(.+?)\s+((?:MOVE|ADD|SUBTRACT|PERFORM|SET|COMPUTE)\b.*)$", body)
                    rows.append({"when": _cobol_cond(m.group(1) if m else body),
                                 "then": [_cobol_action(m.group(2))] if m else []})
                elif rows:
                    rows[-1]["then"].append(_cobol_action(s))
                j += 1
            end_ln = stmts[min(j, len(stmts) - 1)][0]
            technical = bool(TECH_WORDS.search(subject))
            human_rows = "; ".join(f"{r['when'].replace('OTHER', 'otherwise')} → {', '.join(r['then']) or 'nothing'}"
                                   for r in rows)
            what = "conditions" if subject == "TRUE" else subject
            c.add(nid, "error handling" if technical else "decision table",
                  f"Decides on {what}: {human_rows}", "\n".join(raw_lines[ln - 1:end_ln]), ln, end_ln,
                  technical=technical, rows=rows)
            i = j
        i += 1


# ---------------------------------------------------------------- Java
JAVA_CONST_RE = re.compile(
    r"static\s+final\s+\w+\s+([A-Z][A-Z0-9_]*)\s*=\s*(?:new\s+BigDecimal\(\s*\"([^\"]+)\"\s*\)"
    r"|BigDecimal\.valueOf\(\s*([\d.]+)\s*\)|([\d.]+)[dDfFlL]?)\s*;")


def _java_constants(c: _Collector, path: str, text: str, nid: str) -> dict[str, str]:
    out = {}
    for m in JAVA_CONST_RE.finditer(text):
        val = m.group(2) or m.group(3) or m.group(4)
        out[m.group(1)] = val
        v = _num(val)
        if v is not None and v not in TRIVIAL:
            c.constants.append({"value": _fmt(v), "name": m.group(1), "language": "java", "file": path,
                                "line": text.count("\n", 0, m.start()) + 1, "node_id": nid})
    return out


def _java_cond(cond: str, consts: dict[str, str]) -> str:
    s = _clean(cond)
    s = re.sub(r"(\S+?)\.compareTo\((.+?)\)\s*>\s*0", r"\1 > \2", s)
    s = re.sub(r"(\S+?)\.compareTo\((.+?)\)\s*<\s*0", r"\1 < \2", s)
    s = re.sub(r"(\S+?)\.compareTo\((.+?)\)\s*>=\s*0", r"\1 ≥ \2", s)
    s = re.sub(r"(\S+?)\.compareTo\((.+?)\)\s*<=\s*0", r"\1 ≤ \2", s)
    s = re.sub(r"(\S+?)\.signum\(\)\s*==\s*0", r"\1 = 0", s)
    s = re.sub(r"(\S+?)\.signum\(\)\s*>\s*0", r"\1 > 0", s)
    s = re.sub(r"!\s*(\"[^\"]*\")\.equals\(([\w.]+(?:\(\))?)\)", r"\2 ≠ \1", s)
    s = re.sub(r"(\"[^\"]*\")\.equals\(([\w.]+(?:\(\))?)\)", r"\2 = \1", s)
    s = re.sub(r"(\w+)\.equals\((\w+)\)", r"\1 = \2", s)
    s = re.sub(r"!\s*([\w.]+)\.is(\w+)\(\)", lambda m: f"{m.group(1)} is not {humanize(m.group(2))}", s)
    s = re.sub(r"([\w.]+)\.is(\w+)\(\)", lambda m: f"{m.group(1)} is {humanize(m.group(2))}", s)
    s = re.sub(r"\.get(\w+)\(\)", lambda m: "." + m.group(1)[0].lower() + m.group(1)[1:], s)
    s = re.sub(r"new BigDecimal\(\"([^\"]+)\"\)", r"\1", s)
    s = s.replace("==", "=").replace(">=", "≥").replace("<=", "≤").replace("&&", "and").replace("||", "or")
    for name, val in consts.items():
        s = re.sub(rf"\b{name}\b", f"{name} ({val})", s)
    return s


_ARITH = re.compile(r"\.(multiply|divide|add|subtract|pow)\(")
_ARITH_SYM = {"multiply": "×", "divide": "÷", "add": "+", "subtract": "−", "pow": "^"}


def _first_arg(args: str) -> str:
    depth = 0
    for i, ch in enumerate(args):
        if ch in "([":
            depth += 1
        elif ch in ")]":
            depth -= 1
        elif ch == "," and depth == 0:
            return args[:i]
    return args


def java_arith(e: str) -> str:
    """loan.getOutstanding().multiply(rate.divide(new BigDecimal("100"), MC)) -> loan.getOutstanding() × (rate ÷ 100)"""
    e = re.sub(r"BigDecimal\.valueOf\(([^()]+)\)", r"\1", e)
    e = re.sub(r"new BigDecimal\(\"([^\"]+)\"\)", r"\1", e)
    e = e.replace("BigDecimal.ONE", "1").replace("BigDecimal.ZERO", "0")
    out, i = "", 0
    while i < len(e):
        m = _ARITH.match(e, i)
        if m:
            close = _balanced(e, m.end() - 1)
            inner = java_arith(_first_arg(e[m.end():close - 1]).strip())
            if " " in inner:
                inner = f"({inner})"
            out += f" {_ARITH_SYM[m.group(1)]} {inner}"
            i = close
        else:
            out += e[i]
            i += 1
    return _clean(out)


def _java_rules(c: _Collector, nid: str, consts: dict[str, str]) -> None:
    g = c.g
    n = g.nodes[nid]
    text = g.files.get(n["file"] or "")
    if not text or not n.get("line_start"):
        return
    lines = text.splitlines()
    s0, e0 = n["line_start"] - 1, (n["line_end"] or n["line_start"])
    body = "\n".join(lines[s0:e0])
    base = n["line_start"]

    def ln(off: int) -> int:
        return base + body.count("\n", 0, off)

    for m in re.finditer(r"\bif\s*\(", body):
        cstart = m.end() - 1
        cend = _balanced(body, cstart)
        cond = body[cstart + 1:cend - 1]
        rest = body[cend:].lstrip()
        roff = cend + (len(body[cend:]) - len(rest))
        if rest.startswith("{"):
            bend = _balanced(body, roff, "{", "}")
            block = body[roff + 1:bend - 1]
        else:
            bend = body.find(";", roff) + 1
            block = body[roff:bend]
        human = _java_cond(cond, consts)
        thr = re.search(r"throw\s+new\s+(\w+)\(", block)
        ret = re.search(r"return\s+([^;]+);", block)
        incr = re.search(r"(\w+)\s*\+=\s*([^;]+);", block)
        code = body[m.start():bend]
        if thr:
            args = block[thr.end() - 1:_balanced(block, thr.end() - 1)][1:-1]
            parts = re.findall(r'"([^"]*)"|([\w.()]+)', args)
            msg = "".join(lit if lit else "{" + re.sub(r"\(\)$", "", ident) + "}" for lit, ident in parts
                          if lit or ident.strip("+")) or thr.group(1)
            side = re.findall(r"(\w+)\.(update\w*|save\w*|set\w+)\(", block)
            text_ = f"Rejects when {human}: \"{msg.strip()}\""
            if side:
                text_ += f" (first calls {side[0][0]}.{side[0][1]})"
            c.add(nid, "validation", text_, code, ln(m.start()), ln(bend), exception=thr.group(1))
        elif incr:
            c.add(nid, "scoring", f"When {human}: {incr.group(1)} increases by {_java_cond(incr.group(2), consts)}",
                  code, ln(m.start()), ln(bend))
        elif ret:
            val = _java_cond(ret.group(1), consts)
            c.add(nid, "guard", f"Returns {val} early when {human}", code, ln(m.start()), ln(bend))

    # formulas: statements with BigDecimal arithmetic or numeric operators on named values
    for st in re.finditer(r"(?:(?:[\w<>]+\s+)?(\w+)\s*=|return)\s+([^;{}]*?(?:\.multiply\(|\.divide\(|\.pow\()[^;]*);", body, re.S):
        expr = _clean(st.group(2))
        target = st.group(1) or n["label"]
        rmode = re.search(r"RoundingMode\.(\w+)", expr)
        scale = re.search(r"\.divide\([^,]+,\s*(\d+),\s*RoundingMode", expr)
        pretty = _java_cond(java_arith(expr), consts)
        tiny = len(target) <= 3 or target.lower() in {"pow", "tmp", "result", "temp"}
        c.add(nid, "calculation",
              f"{_cap(humanize(target))} = {pretty}"
              + (f" (rounded {rmode.group(1)}" + (f" to {scale.group(1)} decimals)" if scale else ")") if rmode else ""),
              body[st.start():st.end()], ln(st.start()), ln(st.end()), target=target, expression=expr,
              rounding=rmode.group(1) if rmode else None, technical=tiny)


# ---------------------------------------------------------------- Python
def _py_expr(node: ast.AST) -> str:
    s = ast.unparse(node)
    s = re.sub(r"Decimal\('([^']+)'\)", r"\1", s)
    return s.replace("==", "=").replace(">=", "≥").replace("<=", "≤").replace("!=", "≠")


def _python_rules(c: _Collector, nid: str, trees: dict) -> None:
    g = c.g
    n = g.nodes[nid]
    path = n.get("file")
    if not path or not n.get("line_start"):
        return
    if path not in trees:
        try:
            trees[path] = ast.parse(g.files[path])
        except SyntaxError:
            trees[path] = None
    tree = trees[path]
    if tree is None:
        return
    fn = next((x for x in ast.walk(tree) if isinstance(x, (ast.FunctionDef, ast.AsyncFunctionDef))
               and x.lineno == n["line_start"]), None)
    if fn is None:
        return
    lines = g.files[path].splitlines()
    for node in ast.walk(fn):
        if isinstance(node, ast.If):
            first = node.body[0] if node.body else None
            cond = _py_expr(node.test)
            code = "\n".join(lines[node.lineno - 1:(first.end_lineno if first is not None else node.lineno)])
            if isinstance(first, ast.Return) and first.value is not None:
                c.add(nid, "threshold", f"Returns {_py_expr(first.value)} when {cond}", code, node.lineno,
                      first.end_lineno, technical=fn.name == "main")
            elif isinstance(first, ast.Raise):
                c.add(nid, "validation", f"Rejects when {cond}", code, node.lineno, first.end_lineno)
        elif isinstance(node, ast.Return) and isinstance(node.value, ast.IfExp):
            ie = node.value
            c.add(nid, "threshold",
                  f"Returns {_py_expr(ie.body)} when {_py_expr(ie.test)}, otherwise {_py_expr(ie.orelse)}",
                  lines[node.lineno - 1], node.lineno, technical=fn.name == "main")
            for k in ast.walk(ie.test):
                if isinstance(k, ast.Constant) and isinstance(k.value, (int, float, str)):
                    v = _num(str(k.value))
                    if v is not None and v not in TRIVIAL:
                        c.constants.append({"value": _fmt(v), "name": f"threshold in {n['label']}",
                                            "language": "python", "file": path, "line": node.lineno, "node_id": nid})
        elif isinstance(node, ast.Return) and isinstance(node.value, ast.Call) and \
                isinstance(node.value.func, ast.Name) and node.value.func.id in ("min", "max"):
            bound = [a for a in node.value.args if isinstance(a, ast.Constant)]
            if bound:
                word = "Caps" if node.value.func.id == "min" else "Floors"
                c.add(nid, "threshold", f"{word} the result at {bound[0].value}", lines[node.lineno - 1], node.lineno)


# ---------------------------------------------------------------- JCL
def _jcl_rules(c: _Collector, nid: str) -> None:
    n = c.g.nodes[nid]
    text = c.g.files.get(n.get("file") or "", "")
    line = text.splitlines()[n["line_start"] - 1] if n.get("line_start") and text else n.get("signature", "")
    for tag in n.get("tags", []):
        m = re.match(r"cond \((\d+),(LT|LE|GT|GE|EQ|NE)\)", tag)
        if not m:
            continue
        code, op = int(m.group(1)), m.group(2)
        # COND=(code,op): the step is BYPASSED if "code op RC" is true for any earlier step
        keep = {"LT": f"≤ {code}", "LE": f"< {code}", "GT": f"≥ {code}", "GE": f"> {code}",
                "EQ": f"≠ {code}", "NE": f"= {code}"}[op]
        c.add(nid, "scheduling", f"{n['label']} runs only if every earlier step ended with return code {keep}",
              line, n["line_start"], n["line_start"])


# ---------------------------------------------------------------- cross-language checks
_TOKEN_RE = re.compile(r"[A-Za-z]+|\d+(?:\.\d+)?")


def _tokens(expr: str, consts: dict[str, str]) -> set[str]:
    out = set()
    expr = re.sub(r"MathContext\.\w+|RoundingMode\.\w+|,\s*\d+\s*,", " ", expr)
    for t in _TOKEN_RE.findall(expr):
        if t.upper() in consts:
            t = consts[t.upper()]
        v = _num(t) if t[0].isdigit() else None
        if v is not None:
            out.add(_fmt(v))
            continue
        for w in humanize(t).split():
            if len(w) > 2 and w not in {"big", "decimal", "math", "context", "rounding", "mode", "value", "new",
                                        "multiply", "divide", "add", "subtract", "half", "even", "pow", "of", "get"}:
                out.add(w.rstrip("s"))
    return out


def _duplicates(rules: list[dict], consts: dict[str, str]) -> list[dict]:
    calcs = [r for r in rules if r["category"] == "calculation" and r.get("expression")]
    found = []
    for i, a in enumerate(calcs):
        ta = _tokens(a["expression"] + " " + a.get("target", ""), consts)
        for b in calcs[i + 1:]:
            if a["language"] == b["language"]:
                continue
            tb = _tokens(b["expression"] + " " + b.get("target", ""), consts)
            if not ta or not tb:
                continue
            jac = len(ta & tb) / len(ta | tb)
            if jac < 0.3:
                continue
            notes = [f"Shared terms: {', '.join(sorted(ta & tb))}."]
            ra, rb = a.get("rounding"), b.get("rounding")
            if ra != rb:
                notes.append(f"Rounding differs: {a['owner']} uses {ra or 'none'}, {b['owner']} uses {rb or 'none'}. "
                             "Results can differ by a cent per record.")
            only_a, only_b = ta - tb, tb - ta
            if only_a or only_b:
                notes.append(f"Only in {a['owner']}: {', '.join(sorted(only_a)) or '-'}. "
                             f"Only in {b['owner']}: {', '.join(sorted(only_b)) or '-'}.")
            found.append({"rules": [a["id"], b["id"]], "similarity": round(jac, 2),
                          "title": f"Same calculation in {LANG.get(a['language'], a['language'])} and {LANG.get(b['language'], b['language'])}",
                          "notes": notes})
    return found


def _threshold_twins(rules: list[dict]) -> list[dict]:
    """Two owners in different languages branching on the same set of numbers (e.g. tenure bands)."""
    sets: dict[str, dict] = {}
    for r in rules:
        if r["category"] not in ("decision table", "guard", "threshold", "condition"):
            continue
        nums = {_fmt(v) for t in re.findall(r"[<>≤≥=]\s*(\d+(?:\.\d+)?)", r["text"])
                for v in [_num(t)] if v is not None and v not in TRIVIAL}
        if nums:
            entry = sets.setdefault(r["node_id"], {"nums": set(), "rules": [], "language": r["language"],
                                                   "owner": r["owner"]})
            entry["nums"] |= nums
            entry["rules"].append(r["id"])
    out = []
    items = list(sets.values())
    for i, a in enumerate(items):
        for b in items[i + 1:]:
            if a["language"] == b["language"]:
                continue
            common = a["nums"] & b["nums"]
            if len(common) >= 2:
                vals = ", ".join(sorted(common, key=lambda x: Decimal(x)))
                out.append({"rules": a["rules"] + b["rules"], "similarity": round(len(common) / len(a["nums"] | b["nums"]), 2),
                            "title": f"Same thresholds in {LANG.get(a['language'], a['language'])} and {LANG.get(b['language'], b['language'])}",
                            "notes": [f"{a['owner']} and {b['owner']} both branch on {vals}. "
                                      "Change one and the other silently disagrees."]})
    return out


def _constant_clashes(constants: list[dict]) -> list[dict]:
    by_val: dict[str, list[dict]] = defaultdict(list)
    for k in constants:
        by_val[k["value"]].append(k)
    out = []
    for val, uses in by_val.items():
        langs = sorted({u["language"] for u in uses})
        if len(langs) < 2:
            continue
        out.append({"value": val, "languages": langs, "uses": uses,
                    "title": f"{val} is hard-coded in {' and '.join(LANG.get(l, l) for l in langs)}"})
    return sorted(out, key=lambda x: -len(x["uses"]))


# ---------------------------------------------------------------- entry point
def extract_rules(g: CodeGraph) -> dict:
    c = _Collector(g)
    trees: dict = {}
    java_consts: dict[str, dict[str, str]] = {}
    all_consts: dict[str, str] = {}
    for nid, n in g.nodes.items():
        if n["language"] == "java" and n["kind"] == "file" and n.get("file") in g.files:
            java_consts[n["file"]] = _java_constants(c, n["file"], g.files[n["file"]], nid)
            all_consts.update(java_consts[n["file"]])
    test_mods = {m for m, n in g.nodes.items() if n["kind"] == "module" and "tests" in n.get("tags", [])}
    for nid, n in sorted(g.nodes.items(), key=lambda kv: (kv[1].get("file") or "", kv[1].get("line_start") or 0)):
        mod = g.module_of(nid)
        if mod in test_mods:
            continue
        try:
            if n["language"] == "cobol" and n["kind"] == "paragraph":
                _cobol_rules(c, nid)
            elif n["language"] == "java" and n["kind"] == "function":
                _java_rules(c, nid, java_consts.get(n.get("file") or "", {}))
            elif n["language"] == "python" and n["kind"] == "function":
                _python_rules(c, nid, trees)
            elif n["language"] == "jcl" and "jcl-step" in n.get("tags", []):
                _jcl_rules(c, nid)
        except Exception:  # one odd method must not sink the catalogue
            continue
    by_cat: dict[str, int] = defaultdict(int)
    for r in c.rules:
        by_cat[r["category"]] += 1
    return {
        "rules": c.rules,
        "duplicates": _duplicates(c.rules, all_consts) + _threshold_twins(c.rules),
        "constant_clashes": _constant_clashes(c.constants),
        "summary": {"total": len(c.rules), "business": sum(1 for r in c.rules if not r["technical"]),
                    "by_category": dict(by_cat)},
    }
