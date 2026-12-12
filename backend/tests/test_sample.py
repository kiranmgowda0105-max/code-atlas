"""Tests against the bundled UniBank Core sample repository."""
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.ai.copilot import build_answer
from app.graph.builder import build_graph
from app.graph.impact import impact
from app.graph.insights import insights
from app.graph.views import aggregate
from app.ingest import files_from_dir, parse_github_url, IngestError
from app.main import app

SAMPLE = Path(__file__).resolve().parents[2] / "samples" / "unibank"
CALC = "java:com.unibank.service.LoanService#calcInterest"


@pytest.fixture(scope="module")
def graph():
    return build_graph(files_from_dir(SAMPLE), "UniBank Core")


def test_parses_all_languages(graph):
    langs = graph.stats["languages"]
    assert set(langs) == {"java", "cobol", "python", "sql", "jcl"}
    assert graph.stats["files"] >= 25
    kinds = {n["kind"] for n in graph.nodes.values()}
    assert {"system", "module", "file", "class", "function", "paragraph", "table", "api"} <= kinds


def test_java_methods_have_line_ranges(graph):
    n = graph.nodes[CALC]
    assert n["line_start"] < n["line_end"]
    assert graph.files[n["file"]].splitlines()[n["line_start"]].strip().startswith("public BigDecimal calcInterest")


def test_cross_language_links(graph):
    loans_writers = {e["source"] for e in graph.inc["table:LOANS"] if e["kind"] == "writes"}
    assert CALC in loans_writers
    assert "cobol:INTCALC.4000-ACCRUE-INTEREST" in loans_writers
    calls = {(e["source"], e["target"]) for e in graph.edges if e["kind"] == "calls"}
    assert ("cobol:INTCALC.3000-LOOKUP-RATE", "cobol:cobol/RATELKP.cbl") in calls
    assert ("java:com.unibank.service.LoanService#calcInterest", "java:com.unibank.util.RateTable#lookup") in calls


def test_impact_crosses_java_db_cobol(graph):
    r = impact(graph, CALC, depth=5)
    ups = {u["id"] for u in r["upstream"]}
    assert "table:LOANS" in ups
    assert "cobol:cobol/INTCALC.cbl" in ups
    assert "cobol:cobol/STMTGEN.cbl" in ups
    assert r["risk_score"] >= 60
    chain = [s["label"] for s in r["cross_language"][0]]
    assert chain[0] == "LoanService.calcInterest" and "LOANS" in chain and chain[-1] == "STMTGEN"


def test_insights(graph):
    ins = insights(graph)
    cycle_sets = [set(c["labels"]) for c in ins["cycles"]]
    assert {"AccountService", "FraudCheckService"} in cycle_sets
    dead = [d["label"] for d in ins["dead_code"]]
    assert dead == ["LegacyReportUtil.exportFixedWidth"]
    assert any(t["label"] == "LOANS" and t["multi_writer"] for t in ins["shared_tables"])


def test_semantic_zoom(graph):
    mod = aggregate(graph, "module")
    assert all(n["kind"] in ("module", "table", "system") for n in mod["nodes"])
    fn = aggregate(graph, "function", focus="java:com.unibank.service.LoanService")
    ids = {n["id"] for n in fn["nodes"]}
    assert CALC in ids and "table:LOANS" in ids


def test_copilot_is_grounded(graph):
    a = build_answer(graph, "What breaks if I change calcInterest()?")
    assert a["intent"] == "impact"
    assert "[LoanService.java:" in a["answer_markdown"]
    assert any(c["file"].endswith("INTCALC.cbl") for c in a["citations"])
    for c in a["citations"]:
        assert c["file"] in graph.files


def test_github_url_validation():
    assert parse_github_url("https://github.com/owner/repo")[:2] == ("owner", "repo")
    with pytest.raises(IngestError):
        parse_github_url("https://example.com/x/y")


def test_api_endpoints():
    client = TestClient(app)
    assert client.get("/health").json()["status"] == "ok"
    r = client.post("/api/analyze", json={"sample": "unibank"})
    assert r.status_code == 200
    aid = r.json()["analysis_id"]
    assert client.get(f"/api/impact/{aid}", params={"node": CALC}).status_code == 200
    assert client.get(f"/api/insights/{aid}").json()["health"]["score"] > 0
    assert client.get(f"/api/search/{aid}", params={"q": "calcint"}).json()["results"][0]["label"] == "calcInterest"
    assert "graph LR" in client.get(f"/api/export/{aid}", params={"format": "mermaid"}).json()["content"]
    ans = client.post(f"/api/ask/{aid}", json={"question": "Which code writes to the LOANS table?"}).json()
    assert ans["intent"] == "table" and ans["citations"]
    with client.stream("POST", f"/api/ask/{aid}?stream=true", json={"question": "Where are the circular dependencies?"}) as s:
        body = "".join(s.iter_text())
    assert "event: meta" in body and "event: done" in body
    assert client.get("/api/graph/nope").status_code == 404
