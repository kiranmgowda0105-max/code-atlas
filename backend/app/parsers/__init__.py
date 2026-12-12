"""Pluggable parser registry. Add a parser by subclassing BaseParser and listing it here."""
from __future__ import annotations

from .base import BaseParser, FileResult, RawEdge, SymbolIndex
from .cobol_parser import CobolParser
from .java_parser import JavaParser
from .jcl_parser import JclParser
from .python_parser import PythonParser
from .sql_parser import SqlParser

PARSERS: list[BaseParser] = [JavaParser(), PythonParser(), CobolParser(), SqlParser(), JclParser()]
BY_LANGUAGE: dict[str, BaseParser] = {p.language: p for p in PARSERS}


def parser_for(path: str) -> BaseParser | None:
    lower = path.lower()
    for p in PARSERS:
        if lower.endswith(p.extensions):
            return p
    return None


__all__ = ["BaseParser", "FileResult", "RawEdge", "SymbolIndex", "PARSERS", "BY_LANGUAGE", "parser_for"]
