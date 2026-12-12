# Round 2 presentation

> **Presenting from the official template?** Use [`SCRIPT.md`](SCRIPT.md): the short script for the CODERED'26 template deck (`CodeAtlas_CR26_Round2`), with the list of slide figures to update. The deck and script below are the earlier light-style version.

The deck for the CODERED'26 Round 2 video: a single Google Meet recording, 7 to 10 minutes, slides first and the
live prototype last.

| File | What it is |
|---|---|
| [`CodeAtlas-Round2.pptx`](CodeAtlas-Round2.pptx) | The deck, 9 slides, in the website's light style. Every speaker's lines are in the speaker notes |
| [`CodeAtlas-Round2.pdf`](CodeAtlas-Round2.pdf) | The same slides as a PDF, as a backup if PowerPoint misbehaves during the call |

> **Check first:** the guidelines say *"present the official Round 2 PPT template"*. If the organisers sent a
> template file, the content has to go into that template. Send it over and the slides can be moved into it
> (same content, their frame). If no template file was given, use this deck.

## Slides and who presents them

| Slide | Time | Who | What it shows |
|---|---|---|---|
| Cover | 0:00–0:40 | All four | Logo, tagline, track and problem statement, the four of you with your roles |
| 1. One map of the whole codebase | 0:40 | Kiran | What CodeAtlas is, who it is for, the UniBank map |
| 2. One small change can break code two systems away | | Kiran | The Java → LOANS → COBOL problem, why tools fall short, the five-step flow |
| 3. Live, deployed and working today | 2:20 | Lithish | The three links, how to try it, the twelve working features |
| 4. From an idea to a working product | 3:00 | Pradhyumna | Progress since Round 1, the architecture pipeline, the stack |
| 5. Tested on a realistic banking system | | Pradhyumna | 16 tests, 31 files, 75 ms, 175 nodes; the calcInterest result; what we learned |
| 6. Roadmap | 5:10 | Abhishek | Four phases and the goal |
| 7. Practical, with the risks planned for | | Abhishek | Why it is practical; four risks and what we do about each |
| 8. Live demo | 6:30–9:30 | All four | The demo running order; then switch to the browser |

## Changes made to the draft script

The draft in `prompt.txt` was written against an older build. These are the lines that no longer matched the
product, and what the deck and notes now say. Numbers were re-measured on 12 December 2026.

| Where | Draft said | Now | Why |
|---|---|---|---|
| Slide 2, intros | Java, COBOL, Python and SQL | Java, COBOL, **JCL**, Python and SQL | The JCL parser was added (batch jobs and the programs each step runs) |
| Slide 3 | Click "Try sample" | Click **"Open the UniBank demo"** | The button was renamed |
| Slide 3 | Parsing, zoom, map/code, impact, insights, copilot | Adds the **CRUD matrix, business rules, migration plan**, batch job lineage | Built since the draft; judges score development progress |
| Slide 4 | Four language parsers | **Five** | JCL |
| Slide 5 | All 9 automated tests pass | All **16** pass | Tests were added for the new engines |
| Slide 5 | 30 files in 4 languages in 34 ms, 161 nodes | **31 files in 5 languages in about 75 ms, 175 nodes and 171 links** | The sample grew (JCL job); timing is the backend's warm run |
| Slide 5, demo | Risk score 95 | **100 out of 100, 33 places may break** | What the app shows today |
| Demo (8:10) | The Insights tab | The **Health** tab | Renamed |
| Demo (8:35) | Copilot, type the question | The **Ask** tab; click the suggested question *"What breaks if I change calcInterest()?"* | Renamed, and clicking avoids typos on camera |

### Timing

The draft runs to 9:30, close to the 10:00 limit, and the recording can't be cut. Aim for about 9:00: keep each
introduction to one sentence, and if the demo runs long, drop the Health segment (Pradhyumna can say the line
over the Overview panel instead).

## The full script, updated

The same text is in each slide's speaker notes, so whoever is sharing can read along in Presenter View.

### Introductions (0:00, cover slide)

**Kiran:** "Hi everyone, we're the team behind CodeAtlas, for Track 5, the Unisys track, problem statement PS02:
Interactive Code Visualization Platform. I'm Kiran M, the team lead. I worked on the backend and the graph engine
that powers the product."

**Lithish:** "Hi, I'm Lithish. I built the frontend: the interactive graph map, the code viewer and the overall
user experience."

**Pradhyumna:** "Hi, I'm Pradhyumna. I worked on the parsers that read Java, COBOL, JCL, Python and SQL, and I
handled testing."

**Abhishek:** "Hi, I'm Abhishek. I worked on the AI copilot, deployment and documentation."

### Slide 1 (0:40), Kiran

"CodeAtlas turns any codebase into an interactive, AI-explained map. It's built for engineers who maintain large
enterprise systems like banks and insurance companies, and for new joiners who need to understand those systems
fast. Next slide."

### Slide 2, Kiran

"Big enterprise systems are almost never written in one language. A bank has Java services, COBOL batch jobs that
run every night, JCL that schedules them, and Python scripts for reports. And they all use the same database
tables.

So a small change in one place can break something far away. If someone changes an interest calculation in Java,
a COBOL job two systems away can quietly start giving wrong results. Nobody on the team sees the full picture.

Today's tools don't solve this. Most handle only one language, they miss the database tables that connect
everything, and general AI chatbots often guess and make things up.

CodeAtlas builds one map across Java, COBOL, JCL, Python and SQL, linked through the tables they share. You can
zoom from the whole system down to a single function, ask 'what breaks if I change this?' and get a risk score,
and every AI answer points to the exact file and line.

The flow is simple: upload, parse, link, explore, and ask. Over to Lithish."

### Slide 3 (2:20), Lithish

"Thanks, Kiran. CodeAtlas is live and deployed. The app runs on Vercel, the backend on Render, and the code is on
GitHub. The links are here.

Everything on this list is already working: parsing for five languages including JCL, four zoom levels,
switching between the map and the code, impact analysis, the AI copilot, health insights, and the modernization
tools: a CRUD matrix, business rules and a migration plan.

To use it, you open the link and click 'Open the UniBank demo', or paste a GitHub URL. We'll show it all live at
the end. Over to Pradhyumna for how it works inside. Next slide."

### Slide 4 (3:00), Pradhyumna

"Since Round 1, we've gone from an idea to a complete, working product: five language parsers, the full frontend,
an offline backup mode, and everything deployed with automated tests.

Here's how it works. First, Ingest takes code from a ZIP file, a GitHub link or our sample project.

Then the Parsers. Each language has its own parser that reads every file and pulls out classes, functions, calls
and SQL queries, along with their exact line numbers. For JCL it reads the batch jobs and the programs each step
runs.

Next is the Linker, the most important part. When a Java method writes to the LOANS table and a COBOL program
reads that same table, the linker connects them. That's how we link different languages.

Everything goes into one code graph, and our engines calculate impact, health, zoom views, business rules, the
CRUD matrix and the migration plan on top of it. The frontend uses React, Cytoscape and Monaco. The backend uses
Python, FastAPI and NetworkX. Next slide."

### Slide 5, Pradhyumna

"We tested this on our sample banking project. All 16 automated tests pass. It analyses 31 files in 5 languages
in about 75 milliseconds and builds a graph of 175 nodes and 171 links.

For the calcInterest function, it gave a risk score of 100 out of 100, with 33 places that may break, and
correctly traced the path from Java, through the LOANS table, into the COBOL programs and the nightly statement
job.

Our biggest learning is that database tables are the hidden link between languages, and that the AI should only
explain facts from the graph, never guess. Over to Abhishek. Next slide."

### Slide 6 (5:10), Abhishek

"Here's our roadmap. In Phase 1, for the offline round, we'll make it faster on bigger codebases. In Phase 2,
we'll add more languages like C# and PL/SQL, plus user accounts. In Phase 3, we'll add impact checks on pull
requests and a VS Code extension. Long term, we want a version companies can host themselves. Our goal is to make
'what breaks if I change this?' a one-click answer. Next slide."

### Slide 7, Abhishek

"Is it practical? Yes. Banks and insurers still run COBOL alongside Java, so the need is real. It runs in the
browser with no installation, and it works even without an AI key.

We've planned for the risks. If the parser isn't sure about a link, we show it as a dashed line instead of hiding
it. To stop AI hallucination, the AI only rephrases facts from the graph. If our backend goes down, a built-in
offline mode keeps it working. And uploaded code is held only in memory, never saved.

Now let's show you the live prototype."

### Live demo (6:30 to 9:30), Lithish drives

**Lithish (6:30):** *[switch to the browser tab, click Open the UniBank demo]* "This is our sample bank project,
UniBank, with Java, COBOL, JCL, Python and SQL together. This is the module map, and each colour is a different
language. *[double-click a module]* I can double-click to zoom in, from system, to module, to class, to function.
*[press Ctrl K, type calcInterest, press Enter]* When I pick a function, its exact code opens on the side, and
clicking a line highlights it on the map. *[press D]* Pressing D shows only the data flow, meaning which code
reads and writes which tables. *[press D again to leave it]* Over to Kiran."

**Kiran (7:30):** *[Lithish presses I with calcInterest still selected]* "Now the most important feature. Say a
developer wants to change this calcInterest function in Java. We press I for impact analysis. The risk score is
100 out of 100, critical: 33 places may break. Look at the chain: Java writes to the LOANS table, a COBOL program
reads it, and that affects the TRANSACTIONS table and the statement job. A Java developer would never have seen
this without CodeAtlas."

**Pradhyumna (8:10):** *[Lithish presses Esc, then opens Health on the right-hand rail]* "In Health, we get a score
for the whole codebase. It also finds circular dependencies, dead code that's never used, and tables shared
across languages, which are the riskiest spots. Over to Abhishek."

**Abhishek (8:35):** *[Lithish opens Ask and clicks "What breaks if I change calcInterest()?"]* "Finally, the AI
copilot. We'll ask: 'What breaks if I change calcInterest?' *[answer appears]* Every point has a citation with the
exact file and line number. *[click a citation]* Clicking one takes us straight to that code. So the AI isn't
guessing: every answer is backed by the graph. Back to Kiran."

**Kiran (9:15):** "So that's CodeAtlas: one map across every language, clear impact before you change anything,
and an AI you can trust. Thank you!"

## Before you record

- **Wake the server.** Open https://code-atlas-theta-ten.vercel.app two or three minutes before recording. The
  free Render backend sleeps when idle; the status at the top right should say **Server**. If it says
  **In-browser**, every step above still works.
- **Two tabs, both ready.** The slides in Presenter View, and the app open on its landing page in light mode. Press
  `T` if it opens dark.
- **Zoom the browser to 100%** and hide the bookmarks bar, so the map is readable after Meet compresses it.
- **Selecting calcInterest:** it isn't visible at module level, so use `Ctrl K` to find it rather than hunting on
  the map.
- **Fonts:** the deck uses Arial so it looks the same on every machine. The website uses IBM Plex Sans; to match
  it exactly, install IBM Plex Sans (free, Google Fonts) and pick it under Design, Variants, Fonts. It changes in
  one place for the whole deck.
- **Keep a backup.** The guidelines allow a backup recording of the demo in case of technical trouble, but the
  submission must show the live prototype.
