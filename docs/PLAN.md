# CodeAtlas improvement plan

As of 2026-12-12. Owner: Team CodeAtlas (CODERED'26, Track 5 Unisys, PS02).

This pass turns CodeAtlas from a hackathon prototype into a credible legacy-modernization tool, and prepares it for the submission video. It covers UI, backend, features and use cases. Screenshots of the starting point are in [`docs/screenshots/before/`](screenshots/before/); screenshots after each change are in [`docs/screenshots/after/`](screenshots/after/).

## 1. Baseline audit

Run locally on 2026-12-12: backend (FastAPI) on `:8000`, 9/9 tests passing; frontend (Vite) on `:5173`. Captured at 1600×900, the video frame size.

| Screen | Screenshot | Problems found |
|---|---|---|
| Landing | [01](screenshots/before/01-landing.png), [02](screenshots/before/02-landing-features.png) | Generic "AI SaaS" look: neon gradient headline word, constellation background, glowing gradient button, six identical feature cards. Shows no picture of the product. Stats band is unrelated to the product. |
| Module map | [03](screenshots/before/03-workspace-module-map.png) | Labels are 7–9 px on screen and unreadable on video. Every module is the same orange/yellow square. Compound boxes are all the same muddy brown. Cross-language edges are a fan of dashed lines with no legend. The right panel is a large empty state. |
| Code sync | [05](screenshots/before/05-code-sync.png) | Works well. The code panel is cramped at 450 px: lines are cut off at 50 characters. |
| Impact | [06](screenshots/before/06-impact.png) | Picking a node with no dependents zooms one node to fill the screen (no zoom cap on fit). Impact on a file or package gives "0 / 0 / Nothing", which is a dead end. |
| Insights | [08](screenshots/before/08-insights.png) | Content is good. Every block is the same rounded card. The health score deductions are unlabeled numbers. |
| Function level | [10](screenshots/before/10-function-level.png) | 98 nodes with unreadable labels: a hairball. Nothing guides the eye. |
| Chrome | all | "live backend" pill shown twice (header and footer). The language chips are repeated in header and footer. All-caps tracked labels everywhere. Filters are hidden below a 30-file tree. |

Backend and architecture:

- The code is clean and tested. SQL is parsed into only `reads` / `writes`: INSERT, UPDATE and DELETE are collapsed, so a CRUD matrix is impossible.
- There is no JCL. Yet the sample's own README says the COBOL runs as nightly job `UBNITE01`, and batch-job lineage is what mainframe teams ask for first.
- There is no business-rule extraction and no modernization planning, which is what the incumbent tools sell on.
- Every engine is mirrored in TypeScript for offline mode. New engines would double that cost.

## 2. Comparison with incumbent tools

Capabilities are from public product documentation, as we understand it (approximate, not benchmarked).

| Capability | CAST Imaging | IBM ADDI | OpenText (Micro Focus) Enterprise Analyzer | SciTools Understand | SonarQube | Sourcegraph | **CodeAtlas (after this pass)** |
|---|---|---|---|---|---|---|---|
| COBOL + Java + Python in one graph | Yes | Mainframe focus | Mainframe focus | Yes | Per-file rules | Search only | **Yes, joined through DB tables** |
| JCL batch-job lineage | Yes | Yes | Yes | No | No | No | **Yes (new)** |
| CRUD matrix (program × table) | Yes | Yes | Yes | Partial | No | No | **Yes (new)** |
| Business-rule extraction | Add-on | Yes | Yes (Business Rule Manager) | No | No | No | **Yes, with file:line (new)** |
| Change-impact analysis | Yes | Yes | Yes | Yes | No | References only | **Yes, cross-language, risk-scored** |
| Modernization / microservice candidates | Yes | Partial | Partial | No | No | No | **Yes: service candidates + migration waves (new)** |
| Natural-language Q&A | Recent AI add-ons | watsonx add-on | No | No | AI fix suggestions | Cody | **Yes, every claim cited to file:line; works with no LLM** |
| Setup | Server install + licence | z/OS + Windows client | Windows server | Desktop install | Server | Server or cloud | **Browser. Zero install. Runs offline.** |
| Typical cost | Enterprise licence | Enterprise licence | Enterprise licence | Per seat | Free / paid | Per seat | **Open source (MIT)** |

Where CodeAtlas wins: zero-install, browser-based, cross-language joined through shared tables, an AI that cannot hallucinate architecture, and it works offline.

Gaps we close in this pass: JCL lineage, CRUD matrix, business rules and a modernization planner. These are the four things a mainframe modernization lead looks for first in CAST, ADDI or Enterprise Analyzer.

Gaps we leave on the roadmap: PL/I and Assembler, CICS transaction maps, column-level lineage, and scale beyond about 2,000 files.

## 3. Design direction

The subject is a survey map of a legacy system, used by modernization engineers at banks and insurers. The look borrows from engineering blueprints and survey charts, not from AI-startup landing pages.

| Token | Value | Role |
|---|---|---|
| Ink | `#0D1A2B` | App background (Prussian blue, not near-black) |
| Sheet | `#12233A` | Panels |
| Raised | `#1A3050` | Hover, selected rows, inputs |
| Rule | `#294566` | Borders and dividers |
| Paper | `#E8EFF7` | Primary text (cyanotype white) |
| Faded | `#8DA4BF` | Secondary text |
| Survey | `#5FB4FF` | The one interactive accent: focus, selection, links |
| Signal | `#FFB547` | Impact, risk, warnings (sodium-lamp amber) |
| Breach | `#FF6B5E` | Upstream breakage, errors |

Language colours stay as data colours, retuned for the blue ground: Java `#F59E42`, COBOL `#7AA7FF`, Python `#E9D25A`, SQL `#4ED19A`, API `#F07AB8`, JCL `#C49BFF`.

- **Type:** IBM Plex Sans for UI. IBM Plex Sans Condensed for headings and the landing headline. IBM Plex Mono only for real code and identifiers. Plex was drawn for IBM, so it fits the mainframe subject. It replaces Inter, the default on every generated page.
- **Signature element:** the map is drawn on a faint blueprint grid. A title block in the corner, like an engineering drawing, states the system, zoom level ("scale"), node count and active mode. It replaces the floating hint text and the duplicated status chips.
- **Layout:** a three-pane tool. The zoom level moves into the top bar, because it is the main navigation. The left rail holds Explorer / Filters / Legend as collapsible sections. The right inspector opens on an Overview instead of an empty state.

```
┌ CodeAtlas | UniBank Core |  System  Module  Class  Function  | Search ⌘K | Impact  Data flow | Export ┐
├ Explorer ▾          ┬  breadcrumb                                           ┬ Overview Code Impact  ┤
│  files…             │                                                       │ Ask  Insights Rules   │
│ Filters ▸           │            (blueprint grid + graph)                   │ Data  Modernize       │
│ Legend ▸            │                                         zoom ±  fit   │                       │
│                     │  ┌ title block ──────────────┐                        │                       │
│                     │  │ UniBank Core · Module     │                        │                       │
└─────────────────────┴──┴───────────────────────────┴────────────────────────┴───────────────────────┘
```

- **Principles:** labels must read at 1080p video size, so nothing below 11 px on the canvas at default zoom. Colour is data: language and impact direction only. Sentence-case labels, no tracked all-caps. Panels are divided by rules, not stacked cards. One motion moment: the impact ripple. Nothing else animates on its own.

## 4. Work plan

Status: `[x]` done, `[ ]` to do. Updated as work lands.

### Backend

- [x] **SQL operations.** Record C/R/U/D per table access on edges (`ops`), in the Java, COBOL and Python parsers.
- [x] **JCL parser.** Jobs, steps (`EXEC PGM=`), datasets (`DD DSN=`) as nodes. Steps link to COBOL programs; datasets link step to step. Add `samples/unibank/jcl/UBNITE01.jcl` (the nightly job named in the sample README).
- [x] **CRUD matrix engine.** Program/method × table with C/R/U/D. `GET /api/crud/{id}`.
- [x] **Business-rule extraction.** COBOL `IF` / `EVALUATE` / `COMPUTE`, Java `if` conditions and arithmetic. Each rule gets plain-English text, file:line, the data names and tables it touches, and a category (validation, calculation, routing). `GET /api/rules/{id}`.
- [x] **Modernization planner.** Service candidates from community detection on the code+table graph. A readiness score per module (complexity, coupling, shared-table writes, dynamic calls, dead code, test presence). Migration waves (leaf-first order over the condensed module DAG). Strangler seams (APIs, batch entry points). `GET /api/modernize/{id}`.
- [x] Compute all three at build time into the analysis payload (`extras`). The offline sample then carries them, and no TypeScript mirror is needed.
- [x] Copilot intents for rules, CRUD and modernization ("which programs update LOANS?", "what are the interest rules?", "what should we migrate first?").
- [x] Tests for every new engine and endpoint. Regenerate the bundled sample graph.

### Frontend

- [x] Design tokens, IBM Plex fonts and rebuilt base components (buttons, chips, inputs, tabs, panels).
- [x] Workspace shell: level switch in the top bar, one status indicator, collapsible left-rail sections, Overview as the default inspector tab, an activity rail (Explore / Modernize) and a resizable inspector. *Not done: hiding the whole left rail.*
- [x] Graph: readable labels, distinct shapes per kind, per-language compound tint, quieter edges by default, a zoom cap on fit (fixes the giant-node bug), blueprint grid, title block, legend.
- [x] New inspector tabs: **Rules**, **Data** (CRUD matrix, clickable cells), **Plan** (service candidates, waves, readiness, seams). Insights restyled as **Health**.
- [x] JCL nodes in the graph (job / step / dataset shapes and colour).
- [x] Landing page rebuilt on the new identity: a real product picture in the hero, the incumbent-tool comparison, no fake stats band.
- [x] Guided demo tour: a step-through of the video scenarios inside the app, so a recording follows a fixed path.

### Light theme (round 3)

The dark blueprint read as heavy on a projector and in a video. Light becomes the default; dark stays one click
away. Inspiration: technical drawing on drafting film, and the quiet light UIs of Linear, Figma and Things: white
sheets, a grey canvas, hairline rules, one blue, nothing that doesn't carry information. Full spec in
[UI.md](UI.md#themes).

- [x] Colour tokens become CSS variables (`rgb(var(--c-…) / alpha)`), so one set of Tailwind classes renders both
      themes. Dark keeps today's values exactly.
- [x] Light palette: white sheets, `#F5F6F8` map ground with a fine dot grid instead of the blueprint grid,
      graphite text, one ink-blue accent (`#2F6BD6`), darker data colours that hold up on white.
- [x] Theme switch (sun/moon) in the top bar and on the landing page, remembered in `localStorage`, no flash on
      load. `T` toggles it in the workspace.
- [x] Map, minimap, Monaco and SVG gauges read their colours from the active theme and redraw on switch.
- [x] Quieter chrome in light: no panel shadows, borders at one hairline weight, rounded overlays.
- [x] Re-shoot the screens in light (`docs/screenshots/light/`) and dark (`after/`), landing assets per theme,
      README in light.
- [x] Inspection round 3 in [INSPECTION.md](INSPECTION.md): contrast of text and data colours on white (two tokens
      darkened).
- [x] A proper logo: a folded map with a route through three stations; favicon and README banner redrawn.
- [x] GSAP motion: logo draw, landing hero load sequence, scroll reveals for the product screens, workspace
      settle-in, animated loader. Reduced motion turns it all off.

### Verification

- [x] Typecheck and production build pass. Backend tests pass.
- [x] Re-shoot every screen into `docs/screenshots/after/` and review each against the principles above.
- [x] Update README screenshots and the feature table.

## 5. User stories and video scenarios

The full shot list and voice-over are in [`VIDEO_SCRIPT.md`](VIDEO_SCRIPT.md). The stories it is built on:

| # | As a… | I want to… | So that… | Feature shown |
|---|---|---|---|---|
| 1 | New engineer on a bank's core team | see the whole system on one map in under a minute | I stop reading 30 files to find where things live | Upload / sample, module map, semantic zoom |
| 2 | Java developer changing the interest formula | know what breaks before I touch `LoanService.calcInterest` | I don't break the nightly COBOL statement run | Impact analysis, cross-language chain, risk score, tests to run |
| 3 | Mainframe operations lead | trace the nightly batch job step by step | I know which programs and tables each step touches | JCL lineage, data-flow mode |
| 4 | Data architect | see which programs create, read, update or delete each table | I can find unsafe shared writers | CRUD matrix |
| 5 | Business analyst | read the interest and rate rules in plain English, with the source line, and see where COBOL and Java disagree | I can confirm the rules with the business without reading COBOL | Business rules |
| 6 | Modernization lead | get a ranked plan of what to move to services first | I can defend a migration roadmap to leadership | Plan tab: candidates, waves, readiness |
| 7 | Anyone | ask "what writes the LOANS table?" in plain English | I get an answer I can trust, cited to file and line | Copilot with citations |
| 8 | Architect writing a proposal | export the map and a written report | I can drop them into the modernization deck | Export PNG / Mermaid / Markdown report |

## 6. Progress log

| Date | Change | Screenshot |
|---|---|---|
| 2026-12-12 | Cloned, set up and ran locally. Baseline screenshots captured. | [before/](screenshots/before/) |
| 2026-12-12 | Backend: SQL C/R/U/D on edges, JCL parser and `UBNITE01.jcl`, CRUD matrix, business-rule extraction (with cross-language disagreement checks), modernization planner, three new endpoints, copilot intents for rules / CRUD / migration / JCL jobs, mirrored in the in-browser engine. 16 tests pass. | |
| 2026-12-12 | Frontend: blueprint identity (Plex type, ink palette, grid canvas, title block), new workspace shell, Overview / Rules / Data / Plan panels, restyled Impact and Health, zoom-compensated labels, guided tour with 7 scenario steps, landing page rebuilt around real product screens and the tool comparison. Typecheck and production build pass. | [after/](screenshots/after/) |
| 2026-12-12 | UI inspection round 2 ([INSPECTION.md](INSPECTION.md)) and UI guide ([UI.md](UI.md)). Map: labels decluttered and readable at every level (class 5.7px → 10.8px, function 4.0px → 9.3px on screen), group boxes no longer overlap (10–35 pairs → 0), no more node pile-ups after impact, overlay-aware fit. Esc, loading overlay, palette and meta-text fixes. | [inspection/](screenshots/inspection/) |
| 2026-12-12 | Light theme by default with a dark switch (`T`, sun/moon button), new logo, favicon and README banner, GSAP load and scroll motion (off with reduced motion). Contrast measured; hint and amber tokens darkened. Both themes re-shot; landing images per theme. | [light/](screenshots/light/) |
