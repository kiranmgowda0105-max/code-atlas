"""Pydantic models shared by the API."""
from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field

NodeKind = Literal["system", "module", "file", "class", "function", "paragraph", "table", "api"]
EdgeKind = Literal["contains", "calls", "imports", "performs", "copies", "reads", "writes", "exposes"]


class Metrics(BaseModel):
    fan_in: int = 0
    fan_out: int = 0
    complexity: int = 1


class Node(BaseModel):
    id: str
    label: str
    kind: NodeKind
    language: str = "unknown"
    file: Optional[str] = None
    line_start: Optional[int] = None
    line_end: Optional[int] = None
    parent: Optional[str] = None
    loc: int = 0
    metrics: Metrics = Field(default_factory=Metrics)
    flags: list[str] = Field(default_factory=list)
    tags: list[str] = Field(default_factory=list)
    signature: Optional[str] = None


class Edge(BaseModel):
    source: str
    target: str
    kind: EdgeKind
    confidence: float = 1.0
    weight: int = 1
    line: Optional[int] = None


class Stats(BaseModel):
    files: int
    nodes: int
    edges: int
    languages: dict[str, int]
    loc: int
    unresolved_calls: int
    analysis_ms: int
    name: str


class AnalysisResult(BaseModel):
    analysis_id: str
    stats: Stats
    nodes: list[Node]
    edges: list[Edge]


class AnalyzeRequest(BaseModel):
    github_url: Optional[str] = None
    sample: Optional[str] = None


class AskRequest(BaseModel):
    question: str
    focus_node: Optional[str] = None
