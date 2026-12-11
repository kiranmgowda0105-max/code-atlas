"""Java parser: comment/string stripping + brace matching + regex heuristics.

Extracts package, imports, classes/interfaces/enums/records, methods (with
start/end lines), method calls (``obj.method(``, ``Type.method(``,
``method(``), instantiations, Spring REST endpoints and SQL embedded in
string literals. Calls are resolved later through imports, field types,
parameter/local variable types and, as a fallback, unique method names
(confidence 0.6).
"""
from __future__ import annotations

import re

from .base import BaseParser, FileResult, LineIndex, RawEdge, extract_sql_tables, looks_like_sql, make_node

KEYWORDS = {
    "if", "for", "while", "switch", "catch", "return", "new", "throw", "synchronized", "try",
    "else", "do", "case", "super", "this", "assert", "finally", "instanceof", "yield", "default",
}
SKIP_PREV = {"new", "return", "throw", "else", "record", "class", "interface", "enum", "case", "yield"}
DECL_RE = re.compile(r"\b(class|interface|enum|record)\s+([A-Za-z_]\w*)")
VAR_RE = re.compile(r"\b([A-Z]\w*)(?:\s*<[^;=(){}]*?>)?(?:\s*\[\s*\])*\s+([a-z_]\w*)\s*(?=[=;:,)])")
MAPPING_RE = re.compile(r"@(Get|Post|Put|Delete|Patch|Request)Mapping\b\s*(?:\(\s*(?:(?:value|path)\s*=\s*)?\{?\s*\"([^\"]*)\")?")
STRING_RE = re.compile(r'"((?:[^"\\\n]|\\.)*)"')
COMPLEXITY_RE = re.compile(r"\b(if|for|while|case|catch)\b|&&|\|\||\?(?![>,])")


def strip_java(text: str) -> str:
    """Blank out comments and the *contents* of string/char literals, keeping offsets."""
    out = list(text)
    n = len(text)
    i = 0

    def blank(a: int, b: int) -> None:
        for k in range(a, min(b, n)):
            if out[k] != "\n":
                out[k] = " "

    while i < n:
        c = text[i]
        nxt = text[i + 1] if i + 1 < n else ""
        if c == "/" and nxt == "/":
            j = text.find("\n", i)
            j = n if j == -1 else j
            blank(i, j)
            i = j
        elif c == "/" and nxt == "*":
            j = text.find("*/", i + 2)
            j = n if j == -1 else j + 2
            blank(i, j)
            i = j
        elif c == '"':
            if text.startswith('"""', i):
                j = text.find('"""', i + 3)
                j = n if j == -1 else j
                blank(i + 3, j)
                i = j + 3
                continue
            j = i + 1
            while j < n and text[j] != '"' and text[j] != "\n":
                j += 2 if text[j] == "\\" else 1
            blank(i + 1, j)
            i = j + 1
        elif c == "'":
            j = i + 1
            while j < n and text[j] != "'" and text[j] != "\n":
                j += 2 if text[j] == "\\" else 1
            blank(i + 1, j)
            i = j + 1
        else:
            i += 1
    return "".join(out)


def _match_pairs(s: str, open_c: str, close_c: str) -> dict[int, int]:
    stack: list[int] = []
    pairs: dict[int, int] = {}
    for i, c in enumerate(s):
        if c == open_c:
            stack.append(i)
        elif c == close_c and stack:
            pairs[stack.pop()] = i
    return pairs


def _depths(s: str) -> list[int]:
    d = 0
    res = [0] * (len(s) + 1)
    for i, c in enumerate(s):
        res[i] = d
        if c == "{":
            d += 1
        elif c == "}":
            d = max(0, d - 1)
    res[len(s)] = d
    return res


def _split_params(params: str) -> list[str]:
    parts, depth, cur = [], 0, []
    for c in params:
        if c == "<":
            depth += 1
        elif c == ">":
            depth -= 1
        if c == "," and depth == 0:
            parts.append("".join(cur))
            cur = []
        else:
            cur.append(c)
    if "".join(cur).strip():
        parts.append("".join(cur))
    return parts


def _param_types(params: str) -> dict[str, str]:
    res = {}
    for p in _split_params(params):
        p = re.sub(r"@\w+(\([^)]*\))?", " ", p)
        p = re.sub(r"\bfinal\b", " ", p)
        p = re.sub(r"<.*>", "", p).replace("...", " ").replace("[]", " ")
        toks = p.split()
        if len(toks) >= 2:
            res[toks[-1]] = toks[-2].split(".")[-1]
    return res


class JavaParser(BaseParser):
    language = "java"
    extensions = (".java",)

    def parse(self, path: str, text: str) -> FileResult:
        res = FileResult()
        s = strip_java(text)
        lines = LineIndex(text)
        n_lines = text.count("\n") + 1
        file_id = f"java:{path}"
        res.nodes.append(make_node(file_id, path.rsplit("/", 1)[-1], "file", self.language, path, 1, n_lines))

        pkg_m = re.search(r"^\s*package\s+([\w.]+)\s*;", s, re.M)
        package = pkg_m.group(1) if pkg_m else ""
        res.meta["package"] = package
        imports: dict[str, str] = {}
        wildcard: list[str] = []
        for m in re.finditer(r"^\s*import\s+(static\s+)?([\w.]+)(\.\*)?\s*;", s, re.M):
            if m.group(1):
                continue
            if m.group(3):
                wildcard.append(m.group(2))
            else:
                imports[m.group(2).split(".")[-1]] = m.group(2)
        for fq in imports.values():
            res.edges.append(RawEdge(file_id, "imports", ref={"type": "java_class", "fqcn": fq}))

        braces = _match_pairs(s, "{", "}")
        parens = _match_pairs(s, "(", ")")
        depth = _depths(s)

        for dm in DECL_RE.finditer(s):
            kind_kw, cname = dm.group(1), dm.group(2)
            open_i = s.find("{", dm.end())
            if open_i == -1 or open_i not in braces:
                continue
            # guard against "class" inside expressions: nothing but header chars allowed
            header = s[dm.end():open_i]
            if ";" in header or "=" in header:
                continue
            close_i = braces[open_i]
            fqcn = f"{package}.{cname}" if package else cname
            class_id = f"java:{fqcn}"
            # class-level annotations: text between previous ; } { and the declaration
            prev_b = max(s.rfind(";", 0, dm.start()), s.rfind("}", 0, dm.start()), s.rfind("{", 0, dm.start()))
            ann_region_orig = text[prev_b + 1:dm.start()]
            class_tags = re.findall(r"@(\w+)", s[prev_b + 1:dm.start()])
            prefix = ""
            rm = re.search(r"@RequestMapping\s*\(\s*(?:(?:value|path)\s*=\s*)?\{?\s*\"([^\"]*)\"", ann_region_orig)
            if rm:
                prefix = rm.group(1)
            cnode = make_node(class_id, cname, "class", self.language, path,
                              lines.line(dm.start()), lines.line(close_i), file_id,
                              signature=f"{kind_kw} {cname}", tags=class_tags)
            if kind_kw == "interface":
                cnode["tags"].append("interface")
            res.nodes.append(cnode)
            res.meta.setdefault("classes", []).append(fqcn)

            body_depth = depth[open_i] + 1
            # fields
            fields: dict[str, str] = {}
            body = s[open_i + 1:close_i]
            for vm in VAR_RE.finditer(body):
                if depth[open_i + 1 + vm.start()] == body_depth:
                    fields[vm.group(2)] = vm.group(1)
            ctx = {"fqcn": fqcn, "package": package, "imports": imports, "wildcard": wildcard,
                   "fields": fields, "class_id": class_id}

            seen_names: dict[str, int] = {}
            for mm in re.finditer(r"([A-Za-z_]\w*)\s*\(", body):
                pos = open_i + 1 + mm.start()
                if depth[pos] != body_depth:
                    continue
                name = mm.group(1)
                if name in KEYWORDS:
                    continue
                pre = s[open_i + 1:pos].rstrip()
                if not pre or not (pre[-1].isalnum() or pre[-1] in ">]_$"):
                    continue
                prev_word_m = re.search(r"([A-Za-z_]\w*)\s*$", pre)
                if prev_word_m and prev_word_m.group(1) in SKIP_PREV:
                    continue
                po = open_i + 1 + mm.end() - 1
                if po not in parens:
                    continue
                pc = parens[po]
                after = s[pc + 1:pc + 400]
                am = re.match(r"\s*(throws\s+[\w.,\s]+?)?\s*([{;])", after)
                if not am:
                    continue
                if name == cname:  # constructor
                    continue
                member_start = max(s.rfind(";", open_i, pos), s.rfind("}", open_i, pos), s.rfind("{", open_i, pos)) + 1
                region = s[member_start:pos]
                tags = re.findall(r"@(\w+)", region)
                sig_text = re.sub(r"@\w+(\s*\([^)]*\))?", " ", s[member_start:pc + 1])
                signature = re.sub(r"\s+", " ", sig_text).strip()
                start_line = lines.line(member_start + (len(region) - len(region.lstrip())))
                mid_base = f"{class_id}#{name}"
                if mid_base in seen_names:
                    seen_names[mid_base] += 1
                    mid = f"{mid_base}~{seen_names[mid_base]}"
                else:
                    seen_names[mid_base] = 1
                    mid = mid_base
                params = _param_types(s[po + 1:pc])
                if am.group(2) == "{":
                    b_open = pc + 1 + am.end() - 1
                    b_close = braces.get(b_open, b_open)
                    mbody = s[b_open + 1:b_close]
                    complexity = 1 + len(COMPLEXITY_RE.findall(mbody))
                    mnode = make_node(mid, name, "function", self.language, path, start_line,
                                      lines.line(b_close), class_id, complexity=complexity,
                                      signature=signature, tags=tags)
                    self._scan_body(res, mnode, mbody, text[b_open + 1:b_close], ctx, params, lines, b_open + 1)
                else:
                    mnode = make_node(mid, name, "function", self.language, path, start_line,
                                      lines.line(pc + 1 + am.end()), class_id, signature=signature,
                                      tags=tags + ["abstract"])
                if "private" in signature.split("(")[0].split():
                    mnode["tags"].append("private")
                res.nodes.append(mnode)
                # Spring endpoints
                mp = MAPPING_RE.search(text[member_start:pos])
                if mp:
                    verb = mp.group(1).upper()
                    if verb == "REQUEST":
                        vm2 = re.search(r"RequestMethod\.(\w+)", text[member_start:pos])
                        verb = vm2.group(1) if vm2 else "ANY"
                    route = (prefix.rstrip("/") + "/" + (mp.group(2) or "").lstrip("/")).rstrip("/") or "/"
                    api_id = f"api:{verb} {route}"
                    res.nodes.append(make_node(api_id, f"{verb} {route}", "api", self.language, path,
                                               start_line, start_line, mid, signature=f"HTTP {verb} {route}"))
                    res.edges.append(RawEdge(mid, "exposes", target=api_id))
        return res

    def _scan_body(self, res: FileResult, mnode: dict, body: str, body_orig: str, ctx: dict,
                   params: dict[str, str], lines: LineIndex, base: int) -> None:
        src = mnode["id"]

        def ln(off: int) -> int:
            return lines.line(base + off)
        locals_: dict[str, str] = dict(ctx["fields"])
        locals_.update(params)
        for vm in VAR_RE.finditer(body):
            locals_[vm.group(2)] = vm.group(1)

        def type_ref(type_name: str) -> dict:
            return {"type_name": type_name, "package": ctx["package"], "imports": ctx["imports"],
                    "wildcard": ctx["wildcard"]}

        # receiver.method(
        for m in re.finditer(r"([A-Za-z_]\w*)\s*\.\s*([A-Za-z_]\w*)\s*\(", body):
            recv, meth = m.group(1), m.group(2)
            if recv == "super":
                continue
            if recv == "this":
                res.edges.append(RawEdge(src, "calls", ref={"type": "java_member", "fqcn": ctx["fqcn"], "method": meth}, line=ln(m.start())))
            elif recv in locals_:
                res.edges.append(RawEdge(src, "calls", ref={"type": "java_typed", "method": meth, **type_ref(locals_[recv])}, line=ln(m.start())))
            elif recv[0].isupper():
                res.edges.append(RawEdge(src, "calls", ref={"type": "java_typed", "method": meth, "static": True, **type_ref(recv)}, line=ln(m.start())))
            else:
                res.edges.append(RawEdge(src, "calls", ref={"type": "java_unknown", "method": meth}, confidence=0.6, line=ln(m.start())))
        # bare calls -> same class
        for m in re.finditer(r"(?<![\w$])([a-z_]\w*)\s*\(", body):
            name = m.group(1)
            if name in KEYWORDS:
                continue
            pre = body[:m.start()].rstrip()
            if pre.endswith(".") or pre.endswith("::") or re.search(r"\bnew\s*$", pre):
                continue
            if re.search(r"[A-Za-z_]\w*\s*>?\s*$", pre) and re.search(r"\b(?:[A-Z]\w*|int|long|void|boolean|double)\s*$", pre):
                continue  # local declaration of a lambda/var named like a call
            res.edges.append(RawEdge(src, "calls", ref={"type": "java_member", "fqcn": ctx["fqcn"], "method": name, "quiet": True}, line=ln(m.start())))
        # instantiations
        for m in re.finditer(r"\bnew\s+([A-Z]\w*)\s*[(<]", body):
            res.edges.append(RawEdge(src, "calls", ref={"type": "java_typed", "method": None, **type_ref(m.group(1))}, line=ln(m.start())))
        # dynamic invocation
        if re.search(r"Class\s*\.\s*forName\s*\(|\.\s*getMethod\s*\(|\.\s*invoke\s*\(|\.\s*newInstance\s*\(", body):
            mnode["flags"].append("dynamic-call")
            res.unresolved += 1
        # SQL inside string literals (adjacent literals joined with '+')
        lits = [(m.start(), m.end(), m.group(1)) for m in STRING_RE.finditer(body_orig)]
        merged: list[list] = []
        prev_end = None
        for a, b, val in lits:
            if prev_end is not None and re.fullmatch(r"\s*\+\s*", body_orig[prev_end:a]):
                merged[-1][0] += " " + val
            else:
                merged.append([val, a])
            prev_end = b
        for lit, lit_off in merged:
            if looks_like_sql(lit):
                reads, writes = extract_sql_tables(lit)
                for t in reads - writes:
                    res.edges.append(RawEdge(src, "reads", ref={"type": "table", "name": t}, line=ln(lit_off)))
                for t in writes:
                    res.edges.append(RawEdge(src, "writes", ref={"type": "table", "name": t}, line=ln(lit_off)))

    # ------------------------------------------------------------------ linking
    def _class_candidates(self, ref: dict, index) -> list[str]:
        tn = ref.get("type_name") or ""
        if "." in tn:
            return [tn] if f"java:{tn}" in index.nodes else []
        imports = ref.get("imports") or {}
        if tn in imports:
            fq = imports[tn]
            return [fq] if f"java:{fq}" in index.nodes else []
        pkg = ref.get("package") or ""
        same = f"{pkg}.{tn}" if pkg else tn
        if f"java:{same}" in index.nodes:
            return [same]
        for w in ref.get("wildcard") or []:
            if f"java:{w}.{tn}" in index.nodes:
                return [f"{w}.{tn}"]
        cands = index.java_classes.get(tn, [])
        return cands if len(cands) == 1 else []

    def resolve(self, ref: dict, index) -> list[tuple[str, float]]:
        t = ref["type"]
        if t == "java_class":
            fq = ref["fqcn"]
            return [(f"java:{fq}", 1.0)] if f"java:{fq}" in index.nodes else []
        if t == "java_member":
            mid = f"java:{ref['fqcn']}#{ref['method']}"
            if mid in index.nodes:
                return [(mid, 1.0)]
            return []
        if t == "java_typed":
            out = []
            for fq in self._class_candidates(ref, index):
                if ref.get("method") is None:
                    out.append((f"java:{fq}", 1.0))
                    continue
                mid = f"java:{fq}#{ref['method']}"
                if mid in index.nodes:
                    out.append((mid, 1.0))
                else:
                    # generated accessor (Lombok) or inherited method: link to the class
                    out.append((f"java:{fq}", 0.6))
            return out
        if t == "java_unknown":
            cands = index.java_methods.get(ref["method"], [])
            if len(cands) == 1:
                return [(cands[0], 0.6)]
            if len(cands) > 1:
                return [("__unresolved__", 0.0)]
            return []
        return []
