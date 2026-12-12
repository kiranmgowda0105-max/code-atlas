# CodeAtlas UI guide

The rules the interface follows. Read this before you add a panel, a colour, or a label. The tokens live in
[`frontend/tailwind.config.js`](../frontend/tailwind.config.js) and [`frontend/src/index.css`](../frontend/src/index.css);
the shared panel components live in [`frontend/src/components/ui.tsx`](../frontend/src/components/ui.tsx).
What we checked against these rules, and what is still open, is in [INSPECTION.md](INSPECTION.md).

## The idea: a survey drawing

CodeAtlas is used before someone changes a legacy system. They want to know what is there and what a change will
touch. The interface borrows from a surveyor's blueprint:

- the map is drawn on blueprint paper with a measured grid
- every view carries an engineering title block (what this sheet shows, at what scale)
- one survey blue marks what you are looking at
- amber and red are kept for impact, the only thing that should shout

The rest stays quiet: flat sheets divided by rules, sentence-case text, no glow, no gradients. This is the dark
theme; the light theme (the default, below) keeps the same ideas on drafting film instead of blueprint paper.

## Themes

There are two themes. **Light is the default**; dark is the original blueprint. The switch (sun/moon) sits in the
top bar and the landing page header, `T` toggles it in the workspace, and the choice is kept in `localStorage`.

Light is drawn like a technical drawing on drafting film, kept as plain as the quiet light tools people already
use (Linear, Figma, Things):

- white sheets and top bar; the map sits on a light grey ground (`#F5F6F8`) with a fine dot grid, so the drawing
  area reads as a separate surface without a border
- graphite text in three steps (primary, secondary, hint), never pure black
- one ink-blue accent (`#2F6BD6`) for selection, focus and the primary button
- one hairline weight (`#E2E5EA`) for every border; no shadows on panels, one soft shadow on things that float
  (menus, the palette, the hover card)
- data colours darkened so they hold up on white (Python yellow becomes ochre, SQL green becomes jade)

Both themes come from the same classes. Every colour token is a CSS variable holding RGB channels
(`--c-ink-800: 255 255 255`), and Tailwind reads it as `rgb(var(--c-ink-800) / <alpha-value>)`, so `bg-ink-800`,
`text-slate-300` and `border-rule/70` work in both. The token names come from the dark theme: in light, the `ink`
steps are the light surfaces and the `slate` scale runs the other way (`slate-100` is the darkest text). Code that
draws on a canvas (the map, the minimap, Monaco, the risk gauge) reads the active palette from
`frontend/src/lib/colors.ts` and redraws when the theme changes.

### Light palette

| Token | Light | Dark | Use |
|---|---|---|---|
| `ink-950` | `#EEF0F3` | `#0A1422` | Behind modals, code wells |
| `ink-900` | `#FFFFFF` | `#0D1A2B` | App background, top bar |
| `ink-850` | `#F4F5F7` | `#102034` | Chips, kbd, inset wells |
| `ink-800` | `#FFFFFF` | `#13243B` | Sheets (panels, menus, cards) |
| `ink-700` | `#EEF0F3` | `#1A3050` | Hover fill |
| `rule` | `#E2E5EA` | `#294566` | Every border and divider |
| map ground | `#F5F6F8` + dots | `#0E1D31` + grid | The map canvas only (`.blueprint`) |
| `slate-100` | `#161A20` | `#EAF0F7` | Primary text |
| `slate-300` | `#3E4651` | `#BCCADC` | Body text |
| `slate-400` | `#5E6775` | `#8DA4BF` | Secondary text, meta |
| `slate-500` | `#687180` | `#6E87A4` | Hints, placeholders, units |
| `cyan-400` | `#2F6BD6` | `#5FB4FF` | The accent |
| `signal` | `#A15F00` | `#FFB547` | Downstream impact, warnings |
| `breach` | `#D33F31` | `#FF6B5E` | Upstream impact, errors |
| `violet-400` | `#6C4BD3` | `#B49BFF` | Highlights |

Language colours in light: Java `#D46B17`, COBOL `#3D6FD9`, Python `#A88812`, SQL `#1C9A67`, API `#CC4A8E`,
JCL `#8A5BD4`. On the map, light-theme nodes get a border darker than their fill (dark theme: lighter).
Small-text tokens all pass WCAG AA on white; the measured table is in [INSPECTION.md](INSPECTION.md#round-3-light-theme-logo-and-motion).

## Logo

A folded map sheet (three panels) with one route crossing it from station to station; the last station is filled
with the accent, "you are here". It is drawn in `currentColor` with the accent from the theme, so one component
(`LogoMark` in `components/Logo.tsx`) works on both themes and at 16px. The favicon and the README banner use the
same geometry. Don't recolour the mark, add a gradient, or put it in a coloured tile in the app.

## Motion

Motion is used for a few moments that orient the user, built with GSAP (`lib/motion.ts`). Panel changes and menus
keep their small framer-motion transitions.

| Moment | What moves | Length |
|---|---|---|
| Logo | The sheet unfolds, the route is drawn from the first station to the last, the stations land in turn. On the landing header at load; again when you hover the logo | 1.4s |
| Landing hero | The headline rises word by word from behind its baseline, the copy follows, the product sheet unrolls left to right and its title block settles on it | 1.6s, once |
| Landing screens | Each of the five product screens unrolls downward as it scrolls into view, its text follows | 0.9s, once each |
| Workspace open | Top bar drops in, the side panels slide in from their edges, the map fades up, then the map overlays | under 1s |
| Loading | The logo's route is surveyed over and over, with a thin progress sweep | loops until ready |

Rules: easing is `power3.out` (things arrive and settle; nothing bounces except the logo's stations). Nothing
loops except the loader. Never animate something the user is waiting to use: the workspace sequence finishes
before the layout does. Every timeline is registered inside `gsap.matchMedia('(prefers-reduced-motion:
no-preference)')`, so with reduced motion nothing moves and everything is there from the first frame.

## Colour

| Token | Hex | Use |
|---|---|---|
| `ink-950` | `#0A1422` | Behind modals |
| `ink-900` | `#0D1A2B` | App background, top bar |
| `ink-850` | `#102034` | Chips, kbd, inset wells |
| `ink-800` | `#13243B` | Sheets (panels, menus, cards) |
| `ink-700` | `#1A3050` | Hover fill |
| `rule` / `ink-600` | `#294566` | Every border and divider |
| blueprint paper | `#0E1D31` + grid | The map canvas only (`.blueprint`) |
| `slate-100` | `#EAF0F7` | Primary text |
| `slate-300` | `#BCCADC` | Body text |
| `slate-400` | `#8DA4BF` | Secondary text, meta |
| `slate-500` | `#6E87A4` | Hints, placeholders, units |
| `cyan-400` | `#5FB4FF` | **The accent.** Selection, focus ring, primary button, active tab |
| `signal` | `#FFB547` | Downstream impact ("relied on"), warnings, rule findings |
| `breach` | `#FF6B5E` | Upstream impact ("may break"), errors, critical risk |
| `violet-400` | `#B49BFF` | Highlights from the assistant and from panels ("show on map") |

Language colours are data, not decoration. They appear on the map, in badges and in legends, and nowhere else:

| Language | Token | Hex |
|---|---|---|
| Java | `lang-java` | `#F59E42` |
| COBOL | `lang-cobol` | `#7AA7FF` |
| Python | `lang-python` | `#E9D25A` |
| SQL / tables | `lang-sql` | `#4ED19A` |
| API routes | `lang-api` | `#F07AB8` |
| JCL | `lang-jcl` | `#C49BFF` |

Rules:

- One accent. If something new needs attention, it is either impact (amber/red) or it isn't special.
- No gradients, no coloured shadows, no glow. Depth comes from `ink` steps and a 1px `rule` border.
- Text on `ink-800` is `slate-300` or lighter. `slate-500` is only for units and hints, never for content.

## Type

IBM Plex throughout, loaded locally through `@fontsource` (works offline):

| Family | Class | Use |
|---|---|---|
| IBM Plex Sans | `font-sans` | Everything by default |
| IBM Plex Sans Condensed | `font-display` | Panel titles, big figures, landing headlines |
| IBM Plex Mono | `font-mono` | Code, file paths with line numbers, table and dataset names. Nothing else |

Scale (px): 11 (minimum, legends only), 12 (meta), 13 (secondary), 13.5–14 (body), 15 (panel title), 18 (sheet
title), 28–34 (figures), 44–56 (landing headline). Numbers that line up in columns use `.tabular`.

Writing rules:

- **Sentence case everywhere.** "What may break", not "What May Break". Never CSS `uppercase` or `capitalize`.
  When a value comes from data (`critical`, `function`), run it through `sentence()` from `ui.tsx`.
- **No eyebrow labels** (a small tracked-out label above a heading). The heading says it.
- **No middle-dot meta strings** (`in 3 · out 2 · cx 4`). Write separate spans with words: "3 callers", "2 calls",
  "complexity 4".
- **Say what happens.** Buttons name the action ("Show on map", "Take the guided tour"). Empty states say what to do
  next ("Pick a function on the map, then press I").
- **Use the system's words.** COBOL, JCL, Java, Python, SQL are proper names: never "Cobol" or "JAVA".
- **Plurals are computed:** "1 file", "2 files".

## Layout

```
┌───────────────────────────────────────────────────────────────────────────────────────────────┐
│ Logo  System name │ System  Module  Class  Function │   Search (Ctrl K) │ Impact  Data flow … │  top bar, 48px
├──────────────┬───────────────────────────────────────────────────┬──────────────────────┬─────┤
│ Explorer     │ breadcrumb                          map toolbar   │ Inspector            │ Rail│
│ (file tree)  │ status strip (impact / highlight, Esc to clear)   │ (one panel at a time,│     │
│              │                                                   │  resizable 340–720px)│ Ov. │
│ Filters      │                 blueprint map                     │                      │ Code│
│ Legend       │                                                   │                      │ Imp.│
│              │ ┌ title block ┐                        ┌ minimap ┐│                      │ Ask │
│              │ └─────────────┘                        └─────────┘│                      │ ... │
└──────────────┴───────────────────────────────────────────────────┴──────────────────────┴─────┘
```

- **Top bar**: identity, the four scale levels (a tablist, keys 1–4), search, and the map actions.
- **Left sidebar**: Explorer (open), Filters and Legend (closed by default).
- **Map**: the only place with the blueprint grid. Overlays sit in fixed corners: breadcrumb top-left, toolbar
  top-right, title block bottom-left, minimap bottom-right. `fitView` keeps the drawing clear of all four.
- **Inspector**: one panel at a time, chosen from the activity rail on the far right. The rail has two groups:
  *Explore* (Overview, Code, Impact, Ask) and *Modernize* (Rules, Data, Plan, Health). The inspector is resizable
  by its left edge.

## Components

All panel content is built from the pieces in `ui.tsx`. Don't make new card styles.

| Component | What it is | Notes |
|---|---|---|
| `Panel` | The inspector sheet: title, one-line `sub`, optional actions, scrolling body | One per tab |
| `Block` | A section inside a panel, divided by a top rule | Title + optional `meta` count |
| `Figure` | A big number with a label under it | `tone`: `breach`, `signal` or `ok`. Max four in a row |
| `Meter` | A thin horizontal bar for 0–100 values | Readiness, coupling |
| `Empty` | The empty state | Always tells the user what to do |
| `CodeRef` | A `file:line` chip that opens the code | Mono, the only clickable mono text |

Controls in `index.css`:

| Class | Use |
|---|---|
| `.btn-primary` | One per view at most (e.g. "Take the guided tour") |
| `.btn-outline` / `.btn-ghost` | Everything else |
| `.icon-btn` | 32px square icon buttons, always with `aria-label` |
| `.chip` | Small labelled facts (language, counts) |
| `.kbd` | Keyboard hints |
| `.input` | Text inputs |

Every interactive element shows the accent focus ring on keyboard focus (`focus-visible`). Beyond the load moments
listed under [Motion](#motion), motion is limited to things the user caused (panel open, tour card, camera move),
and `prefers-reduced-motion` turns it off.

## The map

### Node shapes (by kind)

| Kind | Shape | Size |
|---|---|---|
| System | rounded octagon | 50 + grows with callers |
| Module | rounded rectangle, bold label | 36 + … |
| File | cut rectangle | 24 + … |
| Class | rounded rectangle | 24 + … |
| Function | circle | 24 + … |
| COBOL paragraph | hexagon | 24 + … |
| Table | barrel | 34 + … |
| JCL step | wide rounded rectangle | |
| Dataset | rhomboid | |
| API route | tag | 22 + … |

Node size grows with the square root of incoming edge weight (capped at 76), so heavily-used code is bigger.
Fill is the language colour; the border is the same colour lightened.

### Edges

| Kind | Colour | Line |
|---|---|---|
| calls / runs | `#7F97B4` | solid |
| imports | violet | dotted |
| PERFORM | COBOL blue | solid |
| COPY | `#9AA9FF` | solid |
| reads | green | dashed |
| writes | amber | solid |
| exposes | API pink | solid |

Width grows with the log of the call count.

### States

| State | Look | Set by |
|---|---|---|
| Selected | cyan border + soft cyan underlay | click, search, explorer |
| Neighbours | full opacity, others normal | selection |
| Origin of impact | thick cyan border, white bold label | Impact (I) |
| May break (upstream) | red border and underlay, pulsing | Impact |
| Relied on (downstream) | amber border | Impact |
| Highlighted | violet border, animated dashed edges | Ask, Rules, Data, Plan, Health "Show on map" |
| Faded | 16% opacity, no label | anything not in the current story |

### Labels

Labels must be readable as the map zooms out. Three rules in `GraphCanvas.tsx` handle that:

1. **Zoom compensation**: label size is multiplied by `min(3, max(1, 0.9 / zoom))`, so a zoomed-out map keeps
   readable labels instead of shrinking them to 4px.
2. **Importance**: each node has an `imp` factor (0.86–1.45) from its number of callers; tables and modules get a
   bonus. Important names are drawn larger.
3. **Decluttering**: after every zoom, layout and highlight change, labels are placed in priority order
   (selected, impacted, highlighted, then by importance). A label that would overlap one already placed, or would
   render under 9.5px, is hidden. Hover any node to see its name.

The selected node and the impact origin are always labelled.

### Layout

- Force layout (`fcose`) with compound boxes for modules, files and classes. Hierarchical (`dagre`, left to
  right) and concentric are in the toolbar.
- Group boxes size to their nodes, not to their nodes' labels (`compound-sizing-wrt-labels: exclude`); labels
  grow when you zoom out, and boxes that followed them would swell into each other.
- After the force layout, `separateGroups` pushes any overlapping top-level boxes apart, moving each box with
  everything inside it.
- Layouts place nodes at once; only the camera animates. Animated layouts can leave nodes piled up when highlight
  transitions run at the same moment (see INSPECTION.md, M-07).
- `fitView` never zooms past a cap: 1.3 for a full fit, 0.95 when revealing one node with its neighbours, 0.85
  when focusing a highlight. One node should never fill the screen.

## Do and don't

| Do | Don't |
|---|---|
| Use `Panel` / `Block` / `Figure` for anything in the inspector | Build a new rounded card with its own shadow |
| Put the number first, the label under it, in sentence case | "TOTAL NODES: 175" |
| Name a count: "33 may break", "3 tables" | "33 · 3 · 15" |
| Use mono for code, paths and table names | Use mono for labels, counts or meta |
| Keep the accent (cyan in dark, ink blue in light) for "you are here" | Add a second accent colour |
| Use a token class (`text-slate-400`, `bg-ink-800`) so both themes work | Write a hex colour in a component |
| Add a drawn colour to both palettes in `lib/colors.ts` | Hard-code a colour in a Cytoscape style or a canvas |
| Use red and amber only for impact and errors | Use red for a "delete" icon that isn't dangerous |
| Tell the user what to do in empty states | "No data" |
