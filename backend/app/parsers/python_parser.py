"""Python parser built on the standard library ``ast`` module."""
from __future__ import annotations

import ast

from .base import BaseParser, FileResult, RawEdge, extract_sql_tables, looks_like_sql, make_node

DYNAMIC_CALLS = {"getattr", "globals", "eval", "exec", "__import__", "import_module", "locals"}
BRANCH_NODES = (ast.If, ast.For, ast.AsyncFor, ast.While, ast.ExceptHandler, ast.IfExp,
                ast.comprehension, ast.BoolOp, ast.Match if hasattr(ast, "Match") else ast.If)


def module_name(path: str) -> str:
    mod = path[:-3] if path.endswith(".py") else path
    mod = mod.replace("/", ".")
    if mod.endswith(".__init__"):
        mod = mod[: -len(".__init__")]
    return mod


class PythonParser(BaseParser):
    language = "python"
    extensions = (".py",)

    def parse(self, path: str, text: str) -> FileResult:
        res = FileResult()
        file_id = f"py:{path}"
        n_lines = text.count("\n") + 1
        fnode = make_node(file_id, path.rsplit("/", 1)[-1], "file", self.language, path, 1, n_lines)
        res.nodes.append(fnode)
        try:
            tree = ast.parse(text)
        except (SyntaxError, ValueError):
            fnode["flags"].append("parse-error")
            return res
        dotted = module_name(path)
        package = dotted.rsplit(".", 1)[0] if "." in dotted else ""
        is_pkg = path.endswith("__init__.py")
        res.meta["module"] = dotted
        fnode["_module"] = dotted

        # ---- imports (anywhere in the file, incl. function-local imports)
        bindings: dict[str, tuple] = {}
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for a in node.names:
                    res.edges.append(RawEdge(file_id, "imports", ref={"type": "py_module", "module": a.name}, line=node.lineno))
                    if a.asname:
                        bindings[a.asname] = ("mod", a.name)
                    else:
                        bindings[a.name.split(".")[0]] = ("mod", a.name.split(".")[0])
            elif isinstance(node, ast.ImportFrom):
                mod = node.module or ""
                if node.level:
                    base = dotted if is_pkg else package
                    parts = base.split(".") if base else []
                    up = node.level - 1
                    parts = parts[: len(parts) - up] if up else parts
                    mod = ".".join(parts + ([mod] if mod else []))
                res.edges.append(RawEdge(file_id, "imports", ref={"type": "py_module", "module": mod}, line=node.lineno))
                for a in node.names:
                    if a.name == "*":
                        continue
                    bindings[a.asname or a.name] = ("sym", mod, a.name)

        # ---- definitions
        local_defs: dict[str, str] = {}
        module_strings: set[str] = set()
        dynamic_sources: list[str] = []
        defs: list[tuple[ast.AST, str, str | None]] = []

        def visit(body, parent_id: str, qual: str, class_id: str | None):
            for stmt in body:
                if isinstance(stmt, ast.ClassDef):
                    cid = f"py:{dotted}.{qual}{stmt.name}"
                    res.nodes.append(make_node(cid, stmt.name, "class", self.language, path, stmt.lineno,
                                               getattr(stmt, "end_lineno", stmt.lineno), parent_id,
                                               signature=f"class {stmt.name}",
                                               tags=[_dec_name(d) for d in stmt.decorator_list]))
                    if not qual:
                        local_defs[stmt.name] = cid
                    visit(stmt.body, cid, f"{qual}{stmt.name}.", cid)
                elif isinstance(stmt, (ast.FunctionDef, ast.AsyncFunctionDef)):
                    fid = f"py:{dotted}.{qual}{stmt.name}"
                    complexity = 1 + sum(isinstance(n, BRANCH_NODES) for n in ast.walk(stmt))
                    args = ", ".join(a.arg for a in stmt.args.args)
                    res.nodes.append(make_node(fid, stmt.name, "function", self.language, path, stmt.lineno,
                                               getattr(stmt, "end_lineno", stmt.lineno), parent_id,
                                               complexity=complexity, signature=f"def {stmt.name}({args})",
                                               tags=[_dec_name(d) for d in stmt.decorator_list]))
                    if not qual:
                        local_defs[stmt.name] = fid
                    defs.append((stmt, fid, class_id))
                    visit(stmt.body, parent_id, f"{qual}{stmt.name}.", class_id)

        visit(tree.body, file_id, "", None)
        fn_nodes = {n["id"]: n for n in res.nodes}

        def scan(owner_id: str, nodes, class_id: str | None, skip_nested: bool):
            for n in nodes:
                if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                    continue
                for sub in _walk_no_defs(n) if skip_nested else ast.walk(n):
                    if isinstance(sub, ast.Call):
                        self._call(res, owner_id, sub, bindings, local_defs, class_id, fn_nodes, dynamic_sources)
                    elif isinstance(sub, ast.Constant) and isinstance(sub.value, str):
                        module_strings.add(sub.value)
                        if looks_like_sql(sub.value):
                            reads, writes = extract_sql_tables(sub.value)
                            for t in reads - writes:
                                res.edges.append(RawEdge(owner_id, "reads", ref={"type": "table", "name": t}, line=sub.lineno))
                            for t in writes:
                                res.edges.append(RawEdge(owner_id, "writes", ref={"type": "table", "name": t}, line=sub.lineno))

        for stmt, fid, class_id in defs:
            scan(fid, stmt.body, class_id, True)
        top_level = [s for s in tree.body if not isinstance(s, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef))]
        scan(file_id, top_level, None, True)
        for s in tree.body:  # class bodies (attributes) belong to the class
            if isinstance(s, ast.ClassDef):
                attrs = [b for b in s.body if not isinstance(b, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef))]
                scan(f"py:{dotted}.{s.name}", attrs, None, True)

        # Functions referenced by name in strings + dynamic lookup => heuristic edges
        if dynamic_sources:
            for name, fid in local_defs.items():
                if name in module_strings:
                    res.edges.append(RawEdge(file_id, "calls", target=fid, confidence=0.6))
        return res

    def _call(self, res, owner_id, call: ast.Call, bindings, local_defs, class_id, fn_nodes, dynamic_sources):
        f = call.func
        if isinstance(f, ast.Name):
            name = f.id
            if name in DYNAMIC_CALLS:
                owner = fn_nodes.get(owner_id)
                if owner is not None and "dynamic-call" not in owner["flags"]:
                    owner["flags"].append("dynamic-call")
                    res.unresolved += 1
                dynamic_sources.append(owner_id)
                return
            if name in local_defs:
                res.edges.append(RawEdge(owner_id, "calls", target=local_defs[name], line=call.lineno))
            elif name in bindings and bindings[name][0] == "sym":
                _, mod, sym = bindings[name]
                res.edges.append(RawEdge(owner_id, "calls", ref={"type": "py_symbol", "module": mod, "name": sym}, line=call.lineno))
        elif isinstance(f, ast.Attribute) and isinstance(f.value, ast.Name):
            recv, attr = f.value.id, f.attr
            if recv in ("self", "cls") and class_id:
                target = f"{class_id}.{attr}"
                if target in fn_nodes:
                    res.edges.append(RawEdge(owner_id, "calls", target=target, line=call.lineno))
            elif recv in bindings and bindings[recv][0] == "mod":
                res.edges.append(RawEdge(owner_id, "calls", ref={"type": "py_symbol", "module": bindings[recv][1], "name": attr}, line=call.lineno))
            elif recv in local_defs and local_defs[recv] + "." + attr in fn_nodes:
                res.edges.append(RawEdge(owner_id, "calls", target=local_defs[recv] + "." + attr, line=call.lineno))
            if attr in ("import_module",):
                dynamic_sources.append(owner_id)

    def resolve(self, ref: dict, index) -> list[tuple[str, float]]:
        t = ref["type"]
        if t == "py_module":
            ids = index.py_modules.get(ref["module"], [])
            return [(ids[0], 1.0)] if ids else []
        if t == "py_symbol":
            for mid in index.py_modules.get(ref["module"], []):
                mod = index.nodes[mid].get("_module", "")
                cand = f"py:{mod}.{ref['name']}"
                if cand in index.nodes:
                    return [(cand, 1.0)]
                # re-exported symbol: fall back to unique bare name
            cands = index.py_functions.get(ref["name"], [])
            if len(cands) == 1:
                return [(cands[0], 0.6)]
            ids = index.py_modules.get(f"{ref['module']}.{ref['name']}", [])
            return [(ids[0], 1.0)] if ids else []
        return []


def _dec_name(d: ast.AST) -> str:
    if isinstance(d, ast.Call):
        d = d.func
    if isinstance(d, ast.Attribute):
        return d.attr
    if isinstance(d, ast.Name):
        return d.id
    return "decorator"


def _walk_no_defs(node: ast.AST):
    """ast.walk that does not descend into nested function/class definitions."""
    stack = [node]
    while stack:
        n = stack.pop()
        yield n
        for child in ast.iter_child_nodes(n):
            if isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef, ast.Lambda)):
                if isinstance(child, ast.Lambda):
                    stack.append(child)
                continue
            stack.append(child)
