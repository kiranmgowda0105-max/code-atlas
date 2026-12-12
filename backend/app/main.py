"""CodeAtlas API."""
from __future__ import annotations

import asyncio
import json
import logging
import os
import re
from contextlib import asynccontextmanager
from typing import Optional

from fastapi import FastAPI, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse, StreamingResponse

from . import ingest
from .ai import llm
from .ai.copilot import build_answer
from .graph import store
from .graph.builder import build_graph
from .graph.export import report_markdown, to_json, to_mermaid
from .graph.impact import impact as run_impact
from .graph.insights import insights as run_insights
from .graph.model import CodeGraph
from .graph.search import search as run_search
from .graph.views import aggregate
from .models import AskRequest

log = logging.getLogger("codeatlas")
SAMPLE_ID = "sample-unibank"

def _sample_graph() -> CodeGraph:
    g = store.get(SAMPLE_ID)
    if g is None:
        files, name = ingest.sample_files("unibank")
        g = build_graph(files, name, analysis_id=SAMPLE_ID)
        store.put(g)
    return g


@asynccontextmanager
async def lifespan(_: FastAPI):
    try:
        _sample_graph()
    except Exception:  # pragma: no cover
        log.exception("could not pre-build sample graph")
    yield


app = FastAPI(
    lifespan=lifespan,
    title="CodeAtlas API",
    version="1.1.0",
    description="Turn any codebase into an interactive, AI-explained application map.",
)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
app.add_middleware(GZipMiddleware, minimum_size=2048)


def _get(analysis_id: str) -> CodeGraph:
    if analysis_id == SAMPLE_ID:
        return _sample_graph()
    g = store.get(analysis_id)
    if g is None:
        raise HTTPException(404, detail="Analysis not found (the server may have restarted). Please re-run the analysis.")
    return g


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "service": "codeatlas", "llm": llm.provider() or "none"}


@app.get("/")
def root() -> dict:
    return {"name": "CodeAtlas API", "docs": "/docs", "health": "/health"}


@app.post("/api/analyze")
async def analyze(request: Request) -> JSONResponse:
    ctype = request.headers.get("content-type", "")
    try:
        if ctype.startswith("multipart/form-data"):
            form = await request.form()
            upload = form.get("file")
            if not isinstance(upload, UploadFile) and not hasattr(upload, "read"):
                raise ingest.IngestError("Attach a .zip file in the 'file' field")
            data = await upload.read()
            files = ingest.files_from_zip(data)
            name = re.sub(r"\.zip$", "", getattr(upload, "filename", "") or "upload", flags=re.I) or "upload"
            g = await asyncio.to_thread(build_graph, files, name)
        else:
            try:
                body = await request.json()
            except Exception:
                body = {}
            if body.get("sample"):
                files, name = ingest.sample_files(str(body["sample"]))
                g = await asyncio.to_thread(build_graph, files, name, SAMPLE_ID)
            elif body.get("github_url"):
                files, name = await ingest.files_from_github(str(body["github_url"]))
                g = await asyncio.to_thread(build_graph, files, name)
            else:
                raise ingest.IngestError("Provide a ZIP upload, a github_url or sample='unibank'")
    except ingest.IngestError as exc:
        raise HTTPException(400, detail=str(exc)) from exc
    store.put(g)
    payload = g.to_dict()
    payload["files"] = sorted(g.files)
    return JSONResponse(payload)


@app.get("/api/graph/{analysis_id}")
def graph(analysis_id: str, level: Optional[str] = Query(None), focus: Optional[str] = None) -> dict:
    g = _get(analysis_id)
    if level is None:
        out = g.to_dict()
        out["files"] = sorted(g.files)
        return out
    return aggregate(g, level, focus)


@app.get("/api/impact/{analysis_id}")
def impact(analysis_id: str, node: str, depth: int = 5) -> dict:
    g = _get(analysis_id)
    try:
        return run_impact(g, node, depth)
    except KeyError as exc:
        raise HTTPException(404, detail=f"Unknown node {node}") from exc


@app.get("/api/insights/{analysis_id}")
def insights(analysis_id: str) -> dict:
    return run_insights(_get(analysis_id))


def _extra(g: CodeGraph, key: str) -> dict:
    if not g.extras.get(key):
        from .graph.builder import compute_extras
        compute_extras(g)
    if not g.extras.get(key):
        raise HTTPException(500, detail=f"The {key} engine could not analyse this codebase")
    return g.extras[key]


@app.get("/api/crud/{analysis_id}")
def crud(analysis_id: str) -> dict:
    """Program x table matrix of Create / Read / Update / Delete, with file:line evidence."""
    return _extra(_get(analysis_id), "crud")


@app.get("/api/rules/{analysis_id}")
def rules(analysis_id: str, include_technical: bool = False) -> dict:
    """Business rules mined from COBOL, Java, Python and JCL, plus cross-language duplicates."""
    out = _extra(_get(analysis_id), "rules")
    if include_technical:
        return out
    return {**out, "rules": [r for r in out["rules"] if not r["technical"]]}


@app.get("/api/modernize/{analysis_id}")
def modernize_plan(analysis_id: str) -> dict:
    """Service candidates, readiness per unit, strangler-fig migration waves and seams."""
    return _extra(_get(analysis_id), "modernize")


@app.get("/api/file/{analysis_id}")
def file(analysis_id: str, path: str) -> dict:
    g = _get(analysis_id)
    if path not in g.files:
        raise HTTPException(404, detail="File not found in this analysis")
    return {"path": path, "content": g.files[path]}


@app.get("/api/search/{analysis_id}")
def search(analysis_id: str, q: str = "", limit: int = 20) -> dict:
    return {"results": run_search(_get(analysis_id), q, limit)}


def _sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data)}\n\n"


@app.post("/api/ask/{analysis_id}")
async def ask(analysis_id: str, req: AskRequest, request: Request, stream: bool = False):
    g = _get(analysis_id)
    question = (req.question or "").strip()[:1000]
    if not question:
        raise HTTPException(400, detail="Ask a question")
    result = build_answer(g, question, req.focus_node)
    wants_stream = stream or "text/event-stream" in request.headers.get("accept", "")
    if not wants_stream:
        answer = result["answer_markdown"]
        source = "graph"
        if llm.provider():
            try:
                chunks = [c async for c in llm.stream_completion(question, answer, result["snippets"])]
                if chunks:
                    answer, source = "".join(chunks), f"llm:{llm.provider()}"
            except Exception:
                log.exception("LLM failed, using deterministic answer")
        return {**{k: v for k, v in result.items() if k != "snippets"}, "answer_markdown": answer, "source": source}

    async def gen():
        meta = {k: result[k] for k in ("intent", "entities", "citations", "highlighted_nodes", "facts")}
        prov = llm.provider()
        meta["source"] = f"llm:{prov}" if prov else "graph"
        yield _sse("meta", meta)
        produced = False
        if prov:
            try:
                async for chunk in llm.stream_completion(question, result["answer_markdown"], result["snippets"]):
                    produced = True
                    yield _sse("token", {"t": chunk})
            except Exception:
                log.exception("LLM streaming failed")
        if not produced:
            text = result["answer_markdown"]
            for m in re.finditer(r"\S+\s*", text):
                yield _sse("token", {"t": m.group(0)})
                await asyncio.sleep(0.008)
        yield _sse("done", {"source": meta["source"] if produced or not prov else "graph"})

    return StreamingResponse(gen(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@app.get("/api/export/{analysis_id}")
def export(analysis_id: str, format: str = "json", level: str = "module") -> dict:
    g = _get(analysis_id)
    slug = re.sub(r"[^a-z0-9]+", "-", g.name.lower()).strip("-") or "codeatlas"
    if format == "json":
        content, fname, mime = to_json(g), f"{slug}-graph.json", "application/json"
    elif format == "mermaid":
        content, fname, mime = to_mermaid(g, level), f"{slug}-{level}.mmd", "text/plain"
    elif format in ("markdown", "md", "report"):
        content, fname, mime = report_markdown(g), f"{slug}-architecture-report.md", "text/markdown"
    else:
        raise HTTPException(400, detail="format must be json, mermaid or markdown")
    return {"format": format, "filename": fname, "mime": mime, "content": content,
            "report_markdown": report_markdown(g) if format != "markdown" else None}


if __name__ == "__main__":  # pragma: no cover
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=int(os.environ.get("PORT", 8000)))
