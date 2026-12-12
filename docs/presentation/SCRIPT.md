# Round 2 script, for the official deck

For `CodeAtlas_CR26_Round2.pptx` (the CODERED'26 template, 8 slides). Short lines, meant to be said, not read.
The whole thing runs to about **8:15**. That leaves room under the 10-minute limit and stays clear of the 7-minute
minimum.

Lithish shares his screen for the whole call and moves the slides on each **"Next slide"**. Cameras stay on.

| Time | Slide | Who |
|---|---|---|
| 0:00 | 1. Cover | All four |
| 0:35 | 2. Problem & Proposed Solution | Kiran |
| 1:35 | 3. Working Prototype | Lithish |
| 2:20 | 4. Development Progress & Technical Implementation | Pradhyumna |
| 3:20 | 5. Testing, Validation & Results | Pradhyumna |
| 4:10 | 6. Future Implementation Roadmap | Abhishek |
| 4:50 | 7. Feasibility, Scalability & Team Readiness | Abhishek |
| 5:40 | Live demo, in the browser | All four |
| 8:05 | 8. Team Details | Kiran closes |

---

## Slide 1, cover (0:00)

**Kiran:** "Hi, we're team CodeAtlas: Track 5, Unisys, problem statement PS02. I'm Kiran, the team lead. I built
the backend and the graph engine."

**Lithish:** "I'm Lithish. I built the frontend and the map."

**Pradhyumna:** "I'm Pradhyumna. I wrote the parsers and the tests."

**Abhishek:** "And I'm Abhishek. I did the AI copilot and the deployment."

**Kiran:** "CodeAtlas turns any codebase into an interactive map, explained by AI. Next slide."

## Slide 2, problem and solution (0:35), Kiran

"Big companies never run just one language. A bank has Java services, COBOL batch jobs and Python scripts, all
sharing the same database tables.

So a small change in Java can quietly break a COBOL job two systems away, and nobody sees the full picture.

Today's tools read one language at a time. They miss the shared tables. And AI chatbots just guess.

CodeAtlas puts every language on one map, linked through those tables. You zoom from system to function, get a
risk score for any change, and every AI answer cites the file and line.

*[point at the workflow row]* Upload, parse, link, explore, ask. Over to Lithish."

## Slide 3, working prototype (1:35), Lithish

"Thanks, Kiran. CodeAtlas is live: the app on Vercel, the API on Render, the code on GitHub.

It reads five languages: Java, COBOL, JCL, Python and SQL. You can zoom through four levels, jump between the map
and the code, run impact analysis and ask the copilot.

And if our server is asleep, it still works, right in the browser.

To try it, open the link and click **Open the UniBank demo**. We'll show it live at the end. Pradhyumna?"

## Slide 4, development and architecture (2:20), Pradhyumna

"Since Round 1, we've gone from an idea to a deployed product: five parsers, the full workspace, an offline engine
and 16 automated tests.

*[point at the pipeline]* Here's how it works. Ingest takes a ZIP, a GitHub link or our sample. Each parser pulls
out classes, functions, calls and SQL, with line numbers.

The linker is the key part. If Java writes to the LOANS table and COBOL reads it, the linker joins them. That's
how the languages meet.

Everything becomes one graph. Our engines build the views, impact and health on top of it, and the copilot only
uses facts from that graph. Next slide."

## Slide 5, testing and results (3:20), Pradhyumna

"We tested it on our UniBank sample. All 16 tests pass. It reads 31 files in five languages in about 75
milliseconds, and builds 175 nodes and 171 links.

For calcInterest, it gives a risk of 100 out of 100, and traces the path: Java, the LOANS table, the COBOL
programs, then the statement job.

Our biggest lesson: database tables are the hidden link between languages. And the AI should explain facts,
never guess. Over to Abhishek."

## Slide 6, roadmap (4:10), Abhishek

"Here's our roadmap. For the offline round, we make it faster on big codebases. Next, C# and PL/SQL, plus user
accounts. Then impact checks on every pull request, and a VS Code extension. Long term, a version companies host
themselves.

The goal is simple: make 'what breaks if I change this?' a one-click answer. Next slide."

## Slide 7, feasibility (4:50), Abhishek

"Is it practical? Yes. Banks still run COBOL next to Java. It runs in a browser, and it works without an AI key.

We've planned for the risks. Links the parser isn't sure about show as dashed lines. The AI only rephrases graph
facts. If the backend sleeps, the offline engine takes over. And uploaded code stays in memory, never on disk.

Now let's show you the live product."

---

## Live demo (5:40), Lithish drives

**Lithish (5:40):** *[switch to the browser, click Open the UniBank demo]* "This is UniBank: Java, COBOL, JCL,
Python and SQL on one map. Each colour is a language. *[double-click a module]* Double-click to zoom in. *[Ctrl K,
type calcInterest, Enter]* Pick a function, and its code opens right here. *[press D]* D shows only the data flow:
who reads and writes each table. *[press D again]* Kiran?"

**Kiran (6:30):** *[Lithish presses I]* "Now the main feature. Say we change calcInterest. Press I. Risk 100,
critical: 33 places may break. Follow the chain: Java writes LOANS, COBOL reads it, and the statement job is hit.
A Java developer would never see that."

**Pradhyumna (7:10):** *[Lithish presses Esc, opens Health on the right]* "Health scores the whole codebase. It
finds circular dependencies, dead code, and tables shared across languages. Abhishek?"

**Abhishek (7:35):** *[Lithish opens Ask, clicks "What breaks if I change calcInterest()?"]* "Last, the copilot.
We ask: what breaks if I change calcInterest? Every point cites a file and line. *[click a citation]* One click,
and we're in the code. No guessing."

**Kiran (8:05):** *[Lithish switches back to slide 8]* "That's CodeAtlas: one map across every language, impact
before you change anything, and AI you can trust. Thank you!"

---

## Fix on the slides before recording

The script uses today's numbers. Several slides still show figures from an older build, and the judges will see
both. Please change these on the slides:

| Slide | Says now | Change to |
|---|---|---|
| 1, 2 | Java, COBOL, Python and SQL | Java, COBOL, **JCL**, Python and SQL |
| 3 | Multi-language parsing: Java, COBOL, Python, SQL | add **JCL** |
| 3 | Try sample (UniBank) … open the Copilot tab | **Open the UniBank demo** … open the **Ask** tab |
| 4 | 4 language parsers; 9 automated tests | **5** language parsers; **16** automated tests |
| 4 | Parsers box: Java · COBOL · Python · SQL | add **JCL** |
| 5 | 9/9 | **16/16** |
| 5 | 34 ms, to analyse 30 files, 1,402 LOC in 4 languages | **~75 ms**, to analyse **31** files, **1,454** LOC in **5** languages |
| 5 | 161 nodes and 161 edges | **175** nodes and **171** edges |
| 5 | 95 risk score | **100** risk score |
| 5 | Subtitle: Java · COBOL · Python · SQL | add **JCL** |
| 5 | User feedback: [add peer/mentor feedback here] | a real quote, or delete the line |
| 6 | Phase 2: More languages: C#, **JCL**, PL/SQL, JavaScript | drop JCL (it's done): C#, PL/SQL, JavaScript |
| 7 | [Member 1] / [Member 2] / [Member 3] | Lithish / Pradhyumna / Abhishek |
| 8 | [Add name] ×3, [Add phone], [Add email] | your names and contact details |

The 75 ms figure is the backend's warm run on the live sample. The first request after the server wakes up takes
about a second.

## Before you hit record

- **The file:** the deck as downloaded won't open in desktop PowerPoint, because one arrow on slide 4 has a
  negative width. Use `CodeAtlas_CR26_Round2 (fixed).pptx`. It looks the same, and PowerPoint opens it. Google
  Slides opens either file.
- **Wake the server** two or three minutes before. The status at the top right of the app should read **Server**.
  If it reads **In-browser**, the demo still works.
- **Two tabs ready:** the deck in slideshow mode, and the app on its landing page in light mode. Press `T` if it's
  dark.
- **Browser zoom at 100%** and the bookmarks bar hidden, so the map stays readable after Meet compresses it.
- **One practice run with a timer.** If you're past 8:45 at the demo, skip Pradhyumna's Health segment.
