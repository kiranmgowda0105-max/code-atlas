# UI inspection

An audit of the CodeAtlas interface: what we looked for, what we found, and what has been fixed. The rules each
finding is checked against are in [UI.md](UI.md). Screens referenced here are in
[`screenshots/inspection/`](screenshots/inspection/), [`screenshots/before/`](screenshots/before/) (the app as
cloned) and [`screenshots/after/`](screenshots/after/) (the app today).

## How it was inspected

- Every screen and secondary state was captured headless in Chrome at 1600×900 (a 16:9 video frame) with the
  UniBank sample loaded: loading overlay, first paint, all eight inspector panels, empty states, command palette,
  shortcuts sheet, export menu, hover card, filters, the guided tour, and each scale level.
- Label sizes and box overlaps on the map were measured, not eyeballed: the script reads the zoom and the computed font size after
  the map settles and reports the size on screen. A second script runs the layout three times per level and counts
  overlapping group boxes.
- Each screen was checked for six things:
  1. **Readable**: text at least 11px on screen; contrast on the dark sheets.
  2. **Clear hierarchy**: one obvious primary thing per view.
  3. **Consistent**: same components, words and colours for the same idea.
  4. **Plain writing**: sentence case, no jargon labels, actions named by what they do.
  5. **Keyboard**: Esc, Ctrl K, 1–4, I, F, D, ? behave predictably; focus is visible.
  6. **States**: loading, empty and error states tell the user what to do.

Severity: **High** means it blocks the task or misleads. **Medium** means it slows the user or looks broken.
**Low** means polish.

## Round 1: the cloned app

Captured in [`screenshots/before/`](screenshots/before/). It worked, but it read as a generic dark dashboard, not
a tool for surveying a legacy system.

| # | Finding | Severity | Status |
|---|---|---|---|
| B-01 | Glow, gradients and glass cards everywhere; nothing stood out because everything did | Medium | Fixed: flat sheets, one accent (see UI.md) |
| B-02 | ALL CAPS, tracked-out labels and Title Case headings | Low | Fixed: sentence case; `sentence()` for data values |
| B-03 | Scale levels hidden in the sidebar; the most important control was the hardest to find | High | Fixed: level tabs in the top bar, keys 1–4 |
| B-04 | Inspector was one long column of cards with no order; impact, insights and copilot competed | Medium | Fixed: activity rail, one panel at a time, two groups (Explore, Modernize) |
| B-05 | Impact panel showed counts but not *why*; no path from the change to the far end | High | Fixed: "How the change crosses languages" hop chains, grouped by distance |
| B-06 | No answer to the questions a legacy team asks: who writes this table, which rules disagree, what moves first, what does the nightly job do | High | Fixed: Data (CRUD), Rules, Plan panels and JCL parsing |
| B-07 | Animated graph background on the landing page; no picture of the product | Medium | Fixed: real screenshots with title-block captions; background removed |
| B-08 | First visit had no starting point | Medium | Fixed: Overview panel with "Needs attention", scenarios and a guided tour |
| B-09 | Risk gauge with neon glow, label "CRITICAL" | Low | Fixed: flat gauge, "Critical risk" |

## Round 2: after the redesign

Run against the redesigned app on 12 December 2026.

### Map

| # | Finding | Severity | Status |
|---|---|---|---|
| M-01 | **Labels unreadable at class and function level.** Measured on screen: 10.5px at module, **5.7px** at class, **4.0px** at function. Most labels were below the cull threshold, so the map was unlabelled dots. ![before](screenshots/inspection/before-class-level.png) | High | **Fixed.** Labels grow as you zoom out (up to 2.2×) and with node importance. Now 13.9px, 10.7px and 8.2px on screen. Important names are drawn larger, and only names that fit are shown. ![after](screenshots/inspection/after-class-level.png) |
| M-02 | Where labels were large enough, they overlapped (TransactionRepository over LoanRepository, dataset names on top of each other) | Medium | **Fixed.** Collision pass: labels placed in priority order (selected, impacted, highlighted, then most-used); overlapping minor labels hidden until you zoom in or hover. ![function level](screenshots/inspection/after-function-level.png) |
| M-03 | Choosing a result in search zoomed to 1.6× on that node; at module level one table filled the map | Medium | **Fixed.** Reveal fits the node *and its neighbours*, capped at 0.95× |
| M-04 | Fit-to-screen ignored the overlays; the title block and minimap covered nodes in the bottom corners, and the impact strip covered the top row | Medium | **Fixed.** `fitView` keeps a safe area clear of the breadcrumb, impact strip, toolbar, title block and minimap |
| M-05 | **After running impact, a dozen unrelated nodes sat in a pile in the middle of the map.** This was in the landing page hero image. Cause: animated layouts queue a position animation per node, and the highlight style transitions starting at the same moment stalled them, so `layoutstop` never fired | High | **Fixed.** Layouts place nodes at once and only the camera animates. Checked: no two nodes closer than 12px (before: at least 18 such pairs) |
| M-06 | Highlighted nodes zoomed to 1.2×, which made module-level nodes very large | Low | **Fixed.** Focus cap 0.85× |
| M-08 | **Group boxes overlapped** at class and function level (model, tests, repository and service drawn on top of each other; 10–35 overlapping pairs per layout) ![before](screenshots/inspection/plan-highlight.png) | Medium | **Fixed.** Root cause: a box sizes itself to fit its children's labels, and labels grow as the map zooms out, so boxes swelled after the layout had placed them. Boxes now ignore label size, and a separation pass pushes any remaining overlaps apart. Measured over three layouts per level: 0 overlapping pairs at every level. Function level now shows about 30 names instead of 3 ![after](screenshots/inspection/after-function-level.png) |
| M-07 | Small highlighted nodes (e.g. PaymentController from the Plan panel) kept tiny labels | Low | **Fixed.** Highlighted and impacted nodes never drop below normal label size |

### Panels and overlays

| # | Finding | Severity | Status |
|---|---|---|---|
| P-01 | Loading overlay had an "Analyzing" eyebrow above the title and a row of stage chips that repeated the step list below it ![before](screenshots/inspection/before-loading.png) | Low | **Fixed.** Title plus "2 of 5 steps done", one list ![after](screenshots/inspection/after-loading.png) |
| P-02 | Command palette meta was mono with middle dots: `table · sql/schema.sql:17`, and API routes said "api" ![before](screenshots/inspection/before-palette.png) | Low | **Fixed.** "Table" in sans, the path in mono (it is a path); kinds read "API route", "COBOL paragraph" ![after](screenshots/inspection/after-palette.png) |
| P-03 | Code header read `in 8 · out 0 · cx 1` | Low | **Fixed.** "8 callers, 0 calls, complexity 1" as separate words |
| P-04 | Hover card read `fan-in 3 · fan-out 2 · 40 loc` | Low | **Fixed.** "3 callers, 2 calls, 40 lines" |
| P-05 | Filters said "1 files" for JCL and SQL | Low | **Fixed.** Plural computed |
| P-06 | Assistant source chip said `LLM: groq · grounded` or `graph-grounded` | Low | **Fixed.** "Answered by groq, grounded in the graph" / "Answered from the graph" |
| P-07 | Lowercase kind column showed "api" in Impact and Data | Low | **Fixed.** `kindWord()` gives "API route" |

### Keyboard

| # | Finding | Severity | Status |
|---|---|---|---|
| K-01 | **Esc did not close the export menu** when focus was in the code editor; the menu stayed over the inspector ([before](screenshots/inspection/before-class-level.png), top right) | Medium | **Fixed.** Esc closes menus wherever focus is ([after](screenshots/inspection/after-export-esc.png)) |
| K-02 | Esc on an open menu also cleared the selection and the impact you were looking at | Medium | **Fixed.** Closing a menu leaves the selection alone; a second Esc clears it |

## Still open

| # | Finding | Severity | Notes |
|---|---|---|---|
| O-02 | In one long scripted session, the map stayed zoomed in after switching to function level. A copilot answer and a health check had run earlier in that session | Low | Not reproduced on a fresh page or after data flow (traced zoom over 4.4s: fits correctly). Watch for it |
| O-03 | A node's label can still run over a neighbouring node (the collision pass checks labels against labels, not against nodes) | Low | Add node boxes to the collision pass |
| O-04 | The workspace bundle is 3.2 MB (887 KB gzipped), mostly the Monaco editor | Medium | Load Monaco only when the Code panel opens |
| O-05 | Neither the workspace nor the landing page was checked below 1280px wide | Medium | The three-column workspace needs a narrow layout or a "use a wider screen" notice |
| O-06 | Colour contrast checked by eye only (slate-400 on ink-800 for meta text) | Low | Run an automated WCAG check |

## Checks after the fixes

- `npx tsc -b` passes; `npm run build` passes.
- `pytest`: 16 passed.
- Screenshot run of all 17 states in `screenshots/after/`: no console errors, no page errors.
- Guided tour: all seven steps captured without errors.
