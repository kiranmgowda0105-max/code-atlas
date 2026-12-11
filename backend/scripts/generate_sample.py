"""Regenerate frontend/src/data/sample-graph.json from /samples/unibank.

The frontend ships this file so the demo works even when the backend is asleep.
Usage: python scripts/generate_sample.py
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

from app.graph.builder import build_graph  # noqa: E402
from app.ingest import files_from_dir  # noqa: E402

g = build_graph(files_from_dir(ROOT / "samples" / "unibank"), "UniBank Core", analysis_id="sample-unibank")
data = g.to_dict()
data["files"] = sorted(g.files)
data["sources"] = g.files
out = ROOT / "frontend" / "src" / "data" / "sample-graph.json"
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")
print(f"wrote {out} ({out.stat().st_size // 1024} KB): {g.stats['nodes']} nodes, {g.stats['edges']} edges")
