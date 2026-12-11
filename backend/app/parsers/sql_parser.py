"""SQL DDL parser: CREATE TABLE / CREATE VIEW -> table nodes."""
from __future__ import annotations

import re

from .base import BaseParser, FileResult, LineIndex, RawEdge, extract_sql_tables, make_node

_CREATE_TABLE = re.compile(r"\bcreate\s+(?:global\s+temporary\s+)?table\s+(?:if\s+not\s+exists\s+)?([\w.\"`\[\]]+)", re.I)
_CREATE_VIEW = re.compile(r"\bcreate\s+(?:or\s+replace\s+)?view\s+([\w.\"`\[\]]+)\s+as\s+(.*?);", re.I | re.S)


def _clean(name: str) -> str:
    return re.sub(r"[\"`\[\]]", "", name).split(".")[-1].upper()


class SqlParser(BaseParser):
    language = "sql"
    extensions = (".sql", ".ddl")

    def parse(self, path: str, text: str) -> FileResult:
        res = FileResult()
        lines = LineIndex(text)
        file_id = f"sql:{path}"
        n_lines = text.count("\n") + 1
        res.nodes.append(make_node(file_id, path.rsplit("/", 1)[-1], "file", self.language, path, 1, n_lines))
        # strip -- comments but keep offsets
        clean = re.sub(r"--[^\n]*", lambda m: " " * len(m.group(0)), text)
        for m in _CREATE_TABLE.finditer(clean):
            name = _clean(m.group(1))
            end = clean.find(";", m.end())
            end = len(clean) - 1 if end == -1 else end
            cols = len(re.findall(r"^\s+[A-Za-z_]\w*\s+[A-Za-z]", clean[m.end():end], re.M))
            res.nodes.append(make_node(f"table:{name}", name, "table", self.language, path,
                                       lines.line(m.start()), lines.line(end), file_id,
                                       signature=f"TABLE {name} ({cols} columns)"))
        for m in _CREATE_VIEW.finditer(clean):
            name = _clean(m.group(1))
            vid = f"table:{name}"
            res.nodes.append(make_node(vid, name, "table", self.language, path,
                                       lines.line(m.start()), lines.line(m.end()), file_id,
                                       signature=f"VIEW {name}", tags=["view"]))
            reads, _ = extract_sql_tables(m.group(2))
            for t in reads:
                res.edges.append(RawEdge(vid, "reads", ref={"type": "table", "name": t}))
        return res

    def resolve(self, ref, index):
        return []
