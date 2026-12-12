"""JCL lineage, CRUD matrix, business rules and the modernization planner."""
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.graph.builder import build_graph
from app.graph.impact import impact
from app.ingest import files_from_dir
from app.main import app
from app.parsers.base import extract_sql_ops
from app.parsers.jcl_parser import JclParser

SAMPLE = Path(__file__).resolve().parents[2] / "samples" / "unibank"


@pytest.fixture(scope="module")
def graph():
    return build_graph(files_from_dir(SAMPLE), "UniBank Core")


def test_sql_ops():
    assert extract_sql_ops("UPDATE LOANS SET X = 1 WHERE ID = ?") == {"LOANS": "U"}
    assert extract_sql_ops("INSERT INTO TXN (A) SELECT A FROM STAGE") == {"TXN": "C", "STAGE": "R"}
    assert extract_sql_ops("DELETE FROM ACCOUNTS WHERE ID = 1") == {"ACCOUNTS": "D"}
    assert extract_sql_ops("MERGE INTO RATES USING NEWRATES ON 1=1")["RATES"] == "CU"


def test_jcl_parser_steps_and_datasets():
    text = (
        "//NIGHTLY JOB (1),'X'\n"
        "//S1 EXEC PGM=PROGA\n"
        "//OUT DD DSN=A.B.C,DISP=(NEW,CATLG)\n"
        "//S2 EXEC PGM=IKJEFT01,COND=(4,LT)\n"
        "//IN DD DSN=A.B.C,DISP=SHR\n"
        "//SYSTSIN DD *\n"
        "  RUN PROGRAM(PROGB) PLAN(P)\n"
        "/*\n"
    )
    res = JclParser().parse("jcl/N.jcl", text)
    steps = [n for n in res.nodes if "jcl-step" in n["tags"]]
    assert [s["label"] for s in steps] == ["S1", "S2"]
    assert "db2" in steps[1]["tags"] and "cond (4,LT)" in steps[1]["tags"]
    calls = {e.ref["name"] for e in res.edges if e.kind == "calls"}
    assert calls == {"PROGA", "PROGB"}
    kinds = {(e.source.rsplit(".", 1)[-1], e.kind, e.ops) for e in res.edges if e.kind in ("reads", "writes")}
    assert ("S1", "writes", "C") in kinds and ("S2", "reads", "R") in kinds


def test_jcl_links_into_cobol_and_python(graph):
    calls = {(e["source"], e["target"]) for e in graph.edges if e["kind"] == "calls"}
    assert ("jcl:UBNITE01.STEP030", "cobol:cobol/INTCALC.cbl") in calls
    assert ("jcl:UBNITE01.STEP010", "py:python/scripts/load_rates.py") in calls
    # a change to the job step that runs INTCALC ripples into the Java readers of LOANS
    r = impact(graph, "cobol:INTCALC.4000-ACCRUE-INTEREST", depth=6)
    assert "table:LOANS" in {u["id"] for u in r["upstream"]}


def test_crud_matrix(graph):
    m = graph.extras["crud"]
    cell = {(c["program"], c["table"]): c["ops"] for c in m["cells"]}
    assert cell[("cobol:cobol/INTCALC.cbl", "table:TRANSACTIONS")] == "C"
    assert "U" in cell[("cobol:cobol/INTCALC.cbl", "table:LOANS")]
    assert cell[("py:python/scripts/load_rates.py", "table:RATES")] == "C"
    loans = next(t for t in m["per_table"] if t["label"] == "LOANS")
    assert "multi-language writers" in loans["flags"] and loans["writer_languages"] == ["cobol", "java"]


def test_business_rules(graph):
    r = graph.extras["rules"]
    texts = [x["text"] for x in r["rules"]]
    assert any("Daily interest =" in t and "365" in t for t in texts)
    assert any("MAX_EXPOSURE (5000000)" in t for t in texts)
    assert any("STEP030 runs only if" in t for t in texts)
    for x in r["rules"]:
        assert x["file"] in graph.files and x["line"] >= 1
    titles = [d["title"] for d in r["duplicates"]]
    assert "Same calculation in COBOL and Java" in titles
    assert "Same thresholds in COBOL and Java" in titles
    dup = next(d for d in r["duplicates"] if d["title"].startswith("Same calculation"))
    assert any("Rounding differs" in n for n in dup["notes"])
    assert {c["value"] for c in r["constant_clashes"]} >= {"365", "11.5"}


def test_modernization_plan(graph):
    m = graph.extras["modernize"]
    names = [c["name"] for c in m["candidates"]]
    assert "Loan service" in names and "UBNITE01 nightly batch" in names
    waves = {c["name"]: c["wave"] for c in m["candidates"]}
    assert waves["Payment service"] == 1  # nothing depends on it
    assert max(waves.values()) == len(m["waves"]) >= 3
    units = {u["label"]: u for u in m["units"]}
    assert units["INTCALC"]["readiness"] < units["NotificationService"]["readiness"]
    assert units["SecurityConfig"]["strategy"].startswith("Move with the platform")
    assert any(s["kind"] == "data" and s["label"] == "LOANS" for s in m["seams"])


def test_new_endpoints():
    client = TestClient(app)
    aid = client.post("/api/analyze", json={"sample": "unibank"}).json()["analysis_id"]
    assert client.get(f"/api/crud/{aid}").json()["cells"]
    biz = client.get(f"/api/rules/{aid}").json()
    full = client.get(f"/api/rules/{aid}", params={"include_technical": True}).json()
    assert 0 < len(biz["rules"]) < len(full["rules"])
    assert client.get(f"/api/modernize/{aid}").json()["waves"]
    assert client.get("/api/crud/nope").status_code == 404
