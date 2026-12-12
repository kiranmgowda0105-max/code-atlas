<p align="center"><img src="docs/banner.svg" alt="CodeAtlas" width="100%"></p>

<p align="center">
  <b>Survey a legacy system before you change it.</b><br>
  COBOL, JCL, Java, Python and SQL in one graph: impact analysis, a CRUD matrix, extracted business rules and a migration plan.
</p>

<p align="center">
  <a href="https://code-atlas-theta-ten.vercel.app"><b>Live demo</b></a> ·
  <a href="https://codeatlas-api-zke6.onrender.com/docs">API docs</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="docs/presentation/README.md">Round 2 deck</a> ·
  <a href="docs/VIDEO_SCRIPT.md">Demo script</a> (<a href="docs/VIDEO_SCRIPT.md#60-second-cut">60-second cut</a>) ·
  <a href="docs/PLAN.md">Improvement plan</a> ·
  <a href="docs/UI.md">UI guide</a> ·
  <a href="docs/INSPECTION.md">UI inspection</a> ·
  <a href="#team">Team</a>
</p>

> **Live:** frontend on Vercel at https://code-atlas-theta-ten.vercel.app, API on Render at https://codeatlas-api-zke6.onrender.com.
> The demo still works if the API is asleep or down: the frontend falls back to a built-in engine and the status reads **In-browser**.

---

## Screenshots

Captured from the current build at 1600×900 in the light theme, the default. The same screens in the dark blueprint theme are in [`docs/screenshots/after/`](docs/screenshots/after/) (press `T` in the app, or use the sun/moon button), and the pre-redesign screens are kept in [`docs/screenshots/before/`](docs/screenshots/before/) for comparison.
The design rules (colour, type, layout, map encoding, writing) are in [docs/UI.md](docs/UI.md). What we audited, what we fixed, and what is still open are in [docs/INSPECTION.md](docs/INSPECTION.md).

| Overview: what this system is and where to start | Impact across Java, DB2 and COBOL |
|---|---|
| ![Overview](docs/screenshots/light/03-workspace-overview.png) | ![Impact](docs/screenshots/light/06-impact.png) |
| **Nightly JCL job, step by step** | **CRUD matrix: who writes each table** |
| ![JCL batch](docs/screenshots/light/07-jcl-batch.png) | ![CRUD matrix](docs/screenshots/light/08-crud-matrix.png) |
| **Business rules that disagree across languages** | **Migration plan in strangler-fig waves** |
| ![Business rules](docs/screenshots/light/09-business-rules.png) | ![Migration plan](docs/screenshots/light/10-migration-plan.png) |
| **Copilot answers cited to file and line** | **Guided tour for demos and onboarding** |
| ![Copilot](docs/screenshots/light/11-copilot.png) | ![Tour](docs/screenshots/light/16-tour-step2.png) |

![Landing](docs/screenshots/light/01-landing.png)

## The problem

Enterprise systems are rarely one language. A bank runs Java services that write DB2 tables, and nightly COBOL batch jobs that read those same tables. Python scripts then reconcile the results. Nobody holds the whole picture in their head. So a "small" change to an interest formula in Java quietly breaks a COBOL statement run two systems away.

Existing tools draw a diagram for one language, or require a heavy server install. **CodeAtlas** builds a single dependency graph across languages, *including the database tables that silently couple them*. It lets you navigate that graph like a map, and it answers "what breaks if I change this?" with evidence: file and line citations for every claim.

## Features

| | |
|---|---|
| **Multi-language parsing** | Java (classes, methods, Spring endpoints, embedded SQL), COBOL (programs, paragraphs, `PERFORM`, `CALL`, `COPY`, `EXEC SQL`), JCL (jobs, steps, `DD` datasets, `COND`, programs run through `IKJEFT01` and `BPXBATCH`), Python (`ast`), SQL DDL. |
| **Batch job lineage** | Each JCL step links to the COBOL or Python program it runs and the datasets it reads (`DISP=SHR/OLD`) and writes (`NEW/MOD`). Run conditions are explained in plain English. |
| **CRUD matrix** | Every SQL statement is classified as create, read, update or delete. The Data tab shows program × table with clickable cells and flags tables written from more than one language. |
| **Business rules** | Calculations, thresholds, validations, fallbacks and decision tables extracted from COBOL `COMPUTE`/`IF`/`EVALUATE`, Java and Python, each with its source line. Copies of a rule that disagree across languages are flagged, down to the rounding mode. |
| **Migration plan** | Service candidates from community detection over code and shared tables, a readiness score with the factors behind it, strangler-fig waves, and API / batch / data seams. |
| **Overview and guided tour** | The workspace opens on a summary with "needs attention" findings and seven one-click scenarios. The Tour button steps through them, so a demo or recording follows a fixed path. |
| **Cross-language links** | Code is joined through the tables it reads and writes. `LoanService.calcInterest` → `LOANS` → `INTCALC` → `TRANSACTIONS` → `STMTGEN` is one path. |
| **Semantic zoom** | System → Module → Class → Function. Double-click drills in with a breadcrumb. Compound groups, a minimap, and force / hierarchical / concentric layouts. |
| **Light and dark themes** | A quiet light theme (white sheets, graphite text, one blue accent) by default, and the dark blueprint theme one key away (`T`). The map, minimap, editor and gauges redraw in the active palette. |
| **Two-way code sync** | Click a node and Monaco opens the exact lines. Click a line and the matching node lights up on the map. COBOL syntax highlighting is included. |
| **Impact analysis** | Upstream (what may break) and downstream (what it relies on), a 0–100 risk score, cross-language ripple chains, affected APIs, and tests to run. |
| **AI copilot** | Answers are built from graph facts, and every claim carries a `[File:line]` citation chip. An LLM (Groq / Gemini / Ollama) only rephrases. There is a deterministic fallback when no key is set. |
| **Health** | Health score, circular dependencies, dead code, hotspots, a module coupling heatmap, tables shared across languages, and dynamic calls flagged as low confidence. |
| **Data-flow mode** | Shows only the reads/writes between code and tables. |
| **Export** | PNG, SVG, JSON graph, Mermaid, and a Markdown architecture report. |
| **Never-fail demo** | The sample graph and a TypeScript mirror of every engine ship in the frontend, so it works with no backend at all. Rules, CRUD and the migration plan are computed at build time into the graph payload (`extras`), so they need no mirror. |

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
    Parsers["Parsers<br/>Java · COBOL · JCL · Python · SQL"]
    Linker["Symbol index + linker"]
    Graph[("NetworkX CodeGraph<br/>in-memory LRU")]
    Engines["Views · Impact · Insights · Search · Export<br/>CRUD · Rules · Migration plan"]
    Copilot["Copilot<br/>facts + citations"]
    LLM["LLM (optional)<br/>Groq · Gemini · Ollama"]
    Ingest --> Parsers --> Linker --> Graph --> Engines
    Graph --> Copilot -. rephrase .-> LLM
  end

  UI -- "REST + SSE (VITE_API_URL)" --> API
  UI -. "backend asleep/down" .-> Local
```

## Tech stack

- **Frontend:** React 18, TypeScript (strict), Vite, Tailwind CSS, Cytoscape.js (fcose, dagre, svg), Monaco Editor (bundled locally, no CDN), GSAP (load and scroll sequences) and framer-motion (panel transitions), lucide-react.
- **Backend:** Python 3.11, FastAPI, NetworkX, Pydantic v2, httpx (LLM + GitHub), pytest.
- **Deploy:** Vercel (static SPA), Render (free web service).

## How the parsers work

Every parser implements one interface: `BaseParser.parse(path, text) -> FileResult`. The result holds nodes, raw edges and unresolved references. Adding a language means adding one class to `backend/app/parsers/`.

1. **Per-file parse.** This emits nodes (file, class, function, paragraph, table, API) and raw edges. An edge has either a resolved `target` or a symbolic `ref`, such as `LoanRepository.findById` or `CALL 'RATELKP'`. Every node and edge keeps its source line.
   - **Java:** comment/string-aware stripping and brace matching. It also extracts fields, parameters and local variable types so `repo.findById()` resolves to `LoanRepository.findById`. Spring `@GetMapping`/`@PostMapping` become API nodes. SQL inside string literals becomes `reads`/`writes` edges to tables.
   - **COBOL:** fixed-format aware (columns 7–72). It finds `PROGRAM-ID`, paragraphs, `PERFORM`, static `CALL 'X'`, `COPY`, and `EXEC SQL … END-EXEC` blocks, including cursors declared in WORKING-STORAGE. A dynamic `CALL WS-VAR` is kept with confidence 0.6.
   - **Python:** the standard `ast` module. It covers imports (including function-local ones), defs/classes, calls resolved through import aliases, and SQL in strings. `globals().get(name)` is flagged as dynamic.
   - **JCL:** continuation-aware. `EXEC PGM=` steps become ordered step nodes under their job; `DD DSN=` datasets become dataset nodes (system libraries such as `STEPLIB` are skipped). `RUN PROGRAM(X)` under `IKJEFT01` and `python x.py` under `BPXBATCH` link the step to the real program.
   - **SQL:** `CREATE TABLE` → table nodes with columns. Every embedded SQL statement is also classified C/R/U/D per table, stored on the edge as `ops`.
2. **Link.** A global `SymbolIndex` resolves symbolic refs across files and languages. Exact matches get confidence **1.0**. Name-only heuristics get **0.6** and are drawn dashed, and you can hide them with a filter.
3. **Graph.** Everything lands in a NetworkX `DiGraph` with a containment hierarchy: system → subsystem (language) → module (package / folder) → file → class → function. That hierarchy drives semantic zoom: each view shows the nearest visible ancestor of every node, and edges are aggregated between those ancestors.
4. **Impact.** A BFS over an "affects" relation. Callers depend on callees; a table's readers are affected by its writers. COBOL working-storage coupling links paragraphs within a program. Risk score = base + reach + depth + DB writes + modules touched, capped at 100.

## AI grounding (no hallucinated architecture)

The copilot never asks an LLM to *discover* facts about the code.

1. It extracts entities from the question (fuzzy-matched against node names) and detects the intent: impact, table usage, CRUD, business rules, migration plan, cycles, dead code, batch job, callers, explain, or summary.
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
pytest -q                        # 16 tests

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
| `GET` | `/api/crud/{id}` | CRUD matrix: programs, tables, cells with evidence, per-table flags |
| `GET` | `/api/rules/{id}?include_technical=false` | Business rules, cross-language duplicates and repeated constants |
| `GET` | `/api/modernize/{id}` | Service candidates, readiness per unit, waves and seams |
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
- **Client-side engine mirror.** The impact, insights, views, search and copilot logic are duplicated in TypeScript. That costs some code, but a judge's click-through can never fail on a sleeping free-tier server. Results are identical (checked against the backend on the UniBank sample: risk 100, 33 upstream, same first chain).
- **The LLM only rephrases.** This gives correctness over eloquence: every sentence traces to a graph fact and a line.
- **Labels are decluttered like a map, not shrunk.** At class and function level there are 60–140 names on one screen. Labels grow as you zoom out and with how much a node is used, and a collision pass hides the minor ones until you zoom in or hover. Before this, labels were 4–6px on screen.
- **Layouts don't animate node positions.** Animated layouts piled nodes up when highlight transitions ran at the same moment, so nodes are placed at once and only the camera moves.
- **One set of classes, two themes.** Colour tokens are CSS variables of RGB channels, so Tailwind's `bg-ink-800/70` style classes work in both themes and no component needed a second set of styles. Canvas-drawn parts (Cytoscape, minimap, Monaco) can't read CSS variables, so `lib/colors.ts` holds both palettes and swaps them in place when the theme changes.
- **Motion only where it carries meaning.** GSAP draws the logo, assembles the landing hero once, unrolls each product screen as it scrolls in, and settles the workspace in under a second. Nothing loops except the loading screen, and `prefers-reduced-motion` turns all of it off.
- **Function-level views fade instead of hiding during impact.** You keep the spatial context of the whole system while the blast radius is lit.
- **Sample repo is purpose-built** (`samples/unibank`). It deliberately contains a Java↔Java cycle, a Python import cycle, one dead method, a dynamic COBOL `CALL`, and the `LOANS` table shared by Java, COBOL and Python. That makes every feature visible in a 2-minute demo.
- **Monaco is bundled** (only Java, Python, SQL plus a custom COBOL tokenizer) instead of loaded from a CDN, so offline demos have syntax highlighting. It is code-split, so the landing page loads about 120 KB gzipped.

## Roadmap

- Tree-sitter parsers for C#, Go, TypeScript and PL/I; CICS transaction maps; JCL `PROC` expansion.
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
