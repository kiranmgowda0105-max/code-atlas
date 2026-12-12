<p align="center"><img src="docs/banner.svg" alt="CodeAtlas" width="100%"></p>

<p align="center">
  <b>Turn any codebase into an interactive, AI-explained application map.</b><br>
  Java · COBOL · Python · SQL in one graph, from system view down to a single function.
</p>

<p align="center">
  <a href="https://code-atlas-theta-ten.vercel.app"><b>Live demo</b></a> ·
  <a href="https://codeatlas-api-zke6.onrender.com/docs">API docs</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="#team">Team</a>
</p>

> **Live:** frontend on Vercel at https://code-atlas-theta-ten.vercel.app, API on Render at https://codeatlas-api-zke6.onrender.com.
> The demo still works if the API is asleep or down: the frontend falls back to a built-in engine and shows an **offline demo mode** pill.

---

## Screenshots

| Module map | Code ↔ map sync |
|---|---|
| ![Module map](docs/screenshots/module-map.png) | ![Code sync](docs/screenshots/code-sync.png) |
| **Impact analysis across languages** | **Graph-grounded copilot with citations** |
| ![Impact](docs/screenshots/impact.png) | ![Copilot](docs/screenshots/copilot.png) |
| **Architecture insights** | **Data-flow mode** |
| ![Insights](docs/screenshots/insights.png) | ![Data flow](docs/screenshots/dataflow.png) |

![Landing](docs/screenshots/landing.png)

## The problem

Enterprise systems are rarely one language. A bank runs Java services that write DB2 tables, and nightly COBOL batch jobs that read those same tables. Python scripts then reconcile the results. Nobody holds the whole picture in their head. So a "small" change to an interest formula in Java quietly breaks a COBOL statement run two systems away.

Existing tools draw a diagram for one language, or require a heavy server install. **CodeAtlas** builds a single dependency graph across languages, *including the database tables that silently couple them*. It lets you navigate that graph like a map, and it answers "what breaks if I change this?" with evidence: file and line citations for every claim.

## Features

| | |
|---|---|
| **Multi-language parsing** | Java (classes, methods, Spring endpoints, embedded SQL), COBOL (programs, paragraphs, `PERFORM`, `CALL`, `COPY`, `EXEC SQL`), Python (`ast`), SQL DDL. |
| **Cross-language links** | Code is joined through the tables it reads and writes. `LoanService.calcInterest` → `LOANS` → `INTCALC` → `TRANSACTIONS` → `STMTGEN` is one path. |
| **Semantic zoom** | System → Module → Class → Function. Double-click drills in with a breadcrumb. Compound groups, a minimap, and force / hierarchical / concentric layouts. |
| **Two-way code sync** | Click a node and Monaco opens the exact lines. Click a line and the matching node lights up on the map. COBOL syntax highlighting is included. |
| **Impact analysis** | Upstream (what may break) and downstream (what it relies on), a 0–100 risk score, cross-language ripple chains, affected APIs, and tests to run. |
| **AI copilot** | Answers are built from graph facts, and every claim carries a `[File:line]` citation chip. An LLM (Groq / Gemini / Ollama) only rephrases. There is a deterministic fallback when no key is set. |
| **Insights** | Health score, circular dependencies, dead code, hotspots, a module coupling heatmap, tables shared across languages, and dynamic calls flagged as low confidence. |
| **Data-flow mode** | Shows only the reads/writes between code and tables. |
| **Export** | PNG, SVG, JSON graph, Mermaid, and a Markdown architecture report. |
| **Never-fail demo** | The sample graph and a TypeScript mirror of every engine ship in the frontend, so it works with no backend at all. |

Keyboard: `Ctrl K` search · `I` impact · `D` data flow · `F` fit · `1`–`4` zoom levels · `Esc` clear · `?` help.

## Architecture

```mermaid
flowchart LR
  subgraph Browser["Frontend (React + Vite, Vercel)"]
    UI["Landing / Workspace<br/>Cytoscape · Monaco"]
    Local["Client engine (TS)<br/>views · impact · insights · copilot"]
    Sample[("sample-graph.json")]
    UI --> Local
    Local --> Sample
  end

  subgraph API["Backend (FastAPI, Render)"]
    Ingest["Ingest<br/>ZIP · GitHub · sample"]
    Parsers["Parsers<br/>Java · COBOL · Python · SQL"]
    Linker["Symbol index + linker"]
    Graph[("NetworkX CodeGraph<br/>in-memory LRU")]
    Engines["Views · Impact · Insights · Search · Export"]
    Copilot["Copilot<br/>facts + citations"]
    LLM["LLM (optional)<br/>Groq · Gemini · Ollama"]
    Ingest --> Parsers --> Linker --> Graph --> Engines
    Graph --> Copilot -. rephrase .-> LLM
  end

  UI -- "REST + SSE (VITE_API_URL)" --> API
  UI -. "backend asleep/down" .-> Local
```

## Tech stack

- **Frontend:** React 18, TypeScript (strict), Vite, Tailwind CSS, Cytoscape.js (fcose, dagre, svg), Monaco Editor (bundled locally, no CDN), framer-motion, lucide-react.
- **Backend:** Python 3.11, FastAPI, NetworkX, Pydantic v2, httpx (LLM + GitHub), pytest.
- **Deploy:** Vercel (static SPA), Render (free web service).

## How the parsers work

Every parser implements one interface: `BaseParser.parse(path, text) -> FileResult`. The result holds nodes, raw edges and unresolved references. Adding a language means adding one class to `backend/app/parsers/`.

1. **Per-file parse.** This emits nodes (file, class, function, paragraph, table, API) and raw edges. An edge has either a resolved `target` or a symbolic `ref`, such as `LoanRepository.findById` or `CALL 'RATELKP'`. Every node and edge keeps its source line.
   - **Java:** comment/string-aware stripping and brace matching. It also extracts fields, parameters and local variable types so `repo.findById()` resolves to `LoanRepository.findById`. Spring `@GetMapping`/`@PostMapping` become API nodes. SQL inside string literals becomes `reads`/`writes` edges to tables.
   - **COBOL:** fixed-format aware (columns 7–72). It finds `PROGRAM-ID`, paragraphs, `PERFORM`, static `CALL 'X'`, `COPY`, and `EXEC SQL … END-EXEC` blocks, including cursors declared in WORKING-STORAGE. A dynamic `CALL WS-VAR` is kept with confidence 0.6.
   - **Python:** the standard `ast` module. It covers imports (including function-local ones), defs/classes, calls resolved through import aliases, and SQL in strings. `globals().get(name)` is flagged as dynamic.
   - **SQL:** `CREATE TABLE` → table nodes with columns.
2. **Link.** A global `SymbolIndex` resolves symbolic refs across files and languages. Exact matches get confidence **1.0**. Name-only heuristics get **0.6** and are drawn dashed, and you can hide them with a filter.
3. **Graph.** Everything lands in a NetworkX `DiGraph` with a containment hierarchy: system → subsystem (language) → module (package / folder) → file → class → function. That hierarchy drives semantic zoom: each view shows the nearest visible ancestor of every node, and edges are aggregated between those ancestors.
4. **Impact.** A BFS over an "affects" relation. Callers depend on callees; a table's readers are affected by its writers. COBOL working-storage coupling links paragraphs within a program. Risk score = base + reach + depth + DB writes + modules touched, capped at 100.

## AI grounding (no hallucinated architecture)

The copilot never asks an LLM to *discover* facts about the code.

1. It extracts entities from the question (fuzzy-matched against node names) and detects the intent: impact, table usage, cycles, dead code, batch flow, callers, explain, or summary.
2. It runs the matching graph query and writes a **deterministic markdown answer** in which every claim carries a citation (`LoanService.java:49`, `INTCALC.cbl:118`). These answers are fully usable on their own. This is what you get with no API key, and offline.
3. If a provider is configured, the LLM receives *only those facts* with a strict "rephrase, don't add" prompt, and the answer streams back over SSE. Citation chips come from the facts, never from the model's text.

| Env var | Effect |
|---|---|
| `GROQ_API_KEY` (+ optional `GROQ_MODEL`, default `llama-3.3-70b-versatile`) | Use Groq. |
| `GEMINI_API_KEY` (+ optional `GEMINI_MODEL`, default `gemini-2.0-flash`) | Use Google Gemini. |
| `OLLAMA_URL` (+ optional `OLLAMA_MODEL`, default `llama3.1`) | Use a local or self-hosted Ollama. Nothing leaves your network. |
| *(none)* | Deterministic graph-grounded answers. |

Uploaded code is held **in memory only** (LRU of 24 analyses) and never written to disk.

## Run locally

Prerequisites: Python 3.11+, Node 18+.

```bash
# backend
cd backend
python -m venv .venv
. .venv/bin/activate            # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
pytest -q                        # 9 tests

# frontend (new terminal)
cd frontend
npm install
echo VITE_API_URL=http://localhost:8000 > .env.local
npm run dev                      # http://localhost:5173
```

If the sample repo changes, regenerate the bundled offline graph with `python backend/scripts/generate_sample.py`.

## API

Base URL: `VITE_API_URL`. Interactive docs are at `/docs`.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/health` | Liveness + configured LLM provider |
| `POST` | `/api/analyze` | Multipart `file=<repo.zip>`, **or** JSON `{"github_url": "..."}`, **or** `{"sample": "unibank"}`. Returns the full graph + file list |
| `GET` | `/api/graph/{id}?level=system\|module\|class\|function&focus=<node>` | Aggregated view at a zoom level (no `level` = full graph) |
| `GET` | `/api/impact/{id}?node=<node>&depth=5` | Upstream/downstream, risk, cross-language chains, tests |
| `GET` | `/api/insights/{id}` | Health, cycles, dead code, hotspots, coupling, shared tables |
| `GET` | `/api/file/{id}?path=<path>` | Source text of one file |
| `GET` | `/api/search/{id}?q=<text>` | Fuzzy node search |
| `POST` | `/api/ask/{id}?stream=true` | `{"question", "focus_node"}`. SSE events `meta`, `token`, `done` (or JSON without `stream`) |
| `GET` | `/api/export/{id}?format=json\|mermaid\|markdown&level=module` | Export graph, diagram or report |

Limits: ZIP ≤ 20 MB, ≤ 2,000 source files, 1 MB per file. Zip-slip paths are rejected. GitHub repos are fetched as a public archive.

## Deploy

**Backend → Render.** Use *New → Blueprint* with this repo. `render.yaml` sets root `backend`, builds with `pip install -r requirements.txt`, starts with `uvicorn app.main:app --host 0.0.0.0 --port $PORT`, and health-checks `/health`. Optionally set `GROQ_API_KEY` (or `GEMINI_API_KEY` / `OLLAMA_URL`) in the dashboard.

**Frontend → Vercel.** Import the repo, set **Root Directory** = `frontend` (Vite preset), and set the env var `VITE_API_URL=https://<your-render-service>.onrender.com`. `vercel.json` rewrites every route to `index.html` so `/atlas/:id` deep links work.

Render's free tier sleeps. On load, the frontend pings `/health` and shows **"waking backend…"** for up to 90 s. Meanwhile, and if the API never answers, the sample runs on the built-in engine.

## Decisions & trade-offs

- **Regex/structure parsers instead of full grammars.** Tree-sitter or ANTLR would need native builds on the free tiers, and the COBOL grammars are heavy. Our parsers are comment- and string-aware, keep line numbers, and mark anything uncertain with confidence 0.6 instead of guessing silently.
- **Tables as first-class nodes.** This is the only reliable bridge between COBOL batch and Java services in real banks, and the main reason the impact analysis crosses languages.
- **In-memory store.** No database to provision. Analyses expire on restart. The UI notices and falls back to the sample.
- **Client-side engine mirror.** The impact, insights, views, search and copilot logic are duplicated in TypeScript. That costs some code, but a judge's click-through can never fail on a sleeping free-tier server. Results are identical (checked against the backend: risk 95, 31 upstream, same first chain).
- **The LLM only rephrases.** This gives correctness over eloquence: every sentence traces to a graph fact and a line.
- **Function-level views fade instead of hiding during impact.** You keep the spatial context of the whole system while the blast radius is lit.
- **Sample repo is purpose-built** (`samples/unibank`). It deliberately contains a Java↔Java cycle, a Python import cycle, one dead method, a dynamic COBOL `CALL`, and the `LOANS` table shared by Java, COBOL and Python. That makes every feature visible in a 2-minute demo.
- **Monaco is bundled** (only Java, Python, SQL plus a custom COBOL tokenizer) instead of loaded from a CDN, so offline demos have syntax highlighting. It is code-split, so the landing page loads about 120 KB gzipped.

## Roadmap

- Tree-sitter parsers for C#, Go, TypeScript and PL/I; JCL job-step graphs for batch scheduling.
- Column-level data lineage (`LOANS.ACCRUED_INT`), not just table-level.
- Git history overlay: churn × coupling hotspots, and "who to ask" per module.
- PR bot: comment the impact radius and risk score on every pull request.
- Persistent workspaces with shareable annotated views.

## Team

**Team CodeAtlas · CODERED'26, Track 5 (Unisys), PS02**

- **Kiran M** (team lead)
- **Pradhyumna B U**
- **Abhishek MS**
- **Lithish Kumar P**

## License

[MIT](LICENSE) © 2026 Team CodeAtlas
