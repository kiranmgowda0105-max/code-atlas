# CodeAtlas: submission video script

> **The official Round 2 submission is different:** a single uncut Google Meet recording, 7 to 10 minutes, slides first and then the live demo. Its deck and team script are in [`presentation/`](presentation/README.md). The script below is for a separate edited product video (social posts, the README, a backup demo).

Target length: **3 minutes 30 seconds** (hard stop at 4:00). A [60-second cut](#60-second-cut) follows the full shot list. Every shot below is a state the app reaches with one click, mostly through the in-app **Tour**, so the recording never depends on hunting around the map.

All numbers quoted are what the bundled UniBank Core sample shows today. Re-check them on screen before recording; if the sample changes, the numbers change.

## Before you record

- **Screen:** 1920×1080, browser at 100% zoom, bookmarks bar hidden, one tab. The app is laid out for 1600×900 and up.
- **Run it:** backend `uvicorn app.main:app --port 8000`, frontend `npm run dev`, open `http://localhost:5173`. The status at the top right should read **Server**. If it reads **In-browser**, everything still works from the bundled engine.
- **Theme:** record in the light theme (the default); it reads better on a projector and after video compression. If the app opens dark, press `T` once. Dark is a good cutaway for a longer edit.
- **Catch the opening motion:** start the recorder *before* you load the landing page. The logo draws itself, the headline rises word by word and the product screen unrolls, which takes about 1.6 seconds and is the opening shot.
- **Reset between takes:** reload the page (this also replays the landing animation). Press `Esc` to clear any highlight.
- **Pace:** let each shot sit for about 2 seconds after it settles before you speak over the next action. Layout animations take about half a second.
- **Voice:** read the lines below as written. They are timed at about 150 words a minute.

## Shot list

| # | Time | Screen and action | Voice-over |
|---|---|---|---|
| 1 | 0:00–0:15 | Recording already running, load the landing page. Let the opening play (logo draws, headline rises, the impact screen unrolls), then hold. Do not move the mouse. | "A bank's core system is never one language. Java services, COBOL batch, JCL jobs and Python scripts all touch the same DB2 tables, and nobody holds the whole picture. Changing anything is a guess." |
| 2 | 0:15–0:25 | Scroll slowly to **Where it sits next to the tools you know**. | "Enterprise suites solve this behind a server install and a licence. Developer tools stop at one language. CodeAtlas runs in a browser, with nothing to install." |
| 3 | 0:25–0:40 | Scroll back up, click **Open the UniBank demo**. The loading steps play, the panels slide in and the map fades up on **Overview**. | "Here is a sample bank: 31 files in five languages, mapped in about a second. The overview says what needs attention: four business rules implemented differently in two languages, and three tables written by both COBOL and Java." |
| 4 | 0:40–0:55 | Click **Tour** in the top bar. Step 1: the module map. Hover over the **Database** group. | "One map. Java on the left, COBOL and the JCL batch on the right, and the DB2 tables in the middle. Those tables are the bridges. That is where changes leak between languages." |
| 5 | 0:55–1:25 | Click **Next**. Step 2: impact of `LoanService.calcInterest`. Hold on the red nodes (note the JCL steps STEP030 and STEP040 lit at the top right), then on the panel's **How the change crosses languages** list. | "Say a Java developer changes the interest formula. Before they touch it: 33 places may break, across ten modules, and the risk is at the top of the scale. Follow the chain: Java writes LOANS, the COBOL program INTCALC reads it overnight, posts TRANSACTIONS, and the statement run picks that up, all inside the nightly JCL job. A Java change breaks the mainframe batch. The panel also lists the tests to run." |
| 6 | 1:25–1:50 | Click **Next**. Step 3: the nightly job `UBNITE01`, code panel showing the JCL. | "That batch is the JCL job UBNITE01. CodeAtlas reads the JCL itself: five steps, each linked to the Python or COBOL program it runs and the datasets it hands to the next step. Step three only runs if every earlier step ended with return code 4 or less, and it says so in plain English." |
| 7 | 1:50–2:10 | Click **Next**. Step 4: **Data** panel. Click the `RU` cell for INTCALC × LOANS; the statements appear below. | "Who writes the LOANS table? This is the CRUD matrix: every program against every table, create, read, update, delete. Click a cell and you get the exact SQL statement and line. Three tables are written from two languages, which is exactly what bites during a migration." |
| 8 | 2:10–2:40 | Click **Next**. Step 5: **Rules** panel, top finding expanded. Click the `INTCALC.cbl:105` chip so the code opens. | "Business rules are pulled out of the code and written in plain English. Here is the catch: the daily interest formula exists in COBOL and in Java, and they round differently, half-up against half-even. A cent per loan per night. A rewrite that ports only one of them silently changes the bank's numbers." |
| 9 | 2:40–3:05 | Click **Next**. Step 6: **Plan** panel, Payment service expanded. | "So what do we migrate first? CodeAtlas groups the code into six service candidates by the data they share, scores each one for readiness, and orders them into strangler-fig waves. Wave one is the payment API: nothing depends on it, so it moves with no knock-on changes. The mainframe batch comes later, with its readiness held down by the legacy runtime." |
| 10 | 3:05–3:25 | Click **Next**. Step 7: **Ask** panel with the question answered. Click one citation chip. | "And anyone can ask in plain English. The answer comes from the graph, not from a model's memory, and every line cites a file. It works with no AI key at all. Add one, and it only rephrases." |
| 11 | 3:25–3:30 | Click **Finish**, then **Export** to open the menu. Hold. | "Export the map and a written report for the proposal. CodeAtlas: survey the system before you change it." |

## 60-second cut

For social posts, a teaser, or a submission form with a one-minute limit. It tells the same story with one
change (the interest formula) and three payoffs: impact, rules, plan. Voice-over is 107 words, about 45 seconds
at 150 words a minute, which leaves room for the screens to breathe.

**How to record it:** do one take through the **Tour** as in the full script, and cut steps 3 and 4 (JCL job,
CRUD matrix) in the edit. Or record live and open **Rules** and **Plan** from the right-hand rail instead of
pressing **Next**; for the last shot, open **Ask** and click the suggested question
*Who creates, reads and updates the LOANS table?*

| # | Time | Screen and action | Voice-over |
|---|---|---|---|
| 1 | 0:00–0:06 | Recording running, load the landing page. The logo draws, the headline rises, the impact screen unrolls. | "Bank systems are never one language. Change one line, and something two systems away breaks." |
| 2 | 0:06–0:14 | Click **Open the UniBank demo**. The workspace settles in; click **Tour**, step 1, the module map. | "CodeAtlas maps COBOL, JCL, Java, Python and SQL into one graph, right in your browser." |
| 3 | 0:14–0:30 | **Next**: impact of `LoanService.calcInterest`. Hold on the red chain, then the risk gauge. | "Change the interest formula in Java, and it shows what breaks first: 33 places, risk 100 out of 100, through the LOANS table into the nightly COBOL batch." |
| 4 | 0:30–0:42 | **Rules**, the top finding: COBOL rounds half-up, Java half-even. | "It pulls the business rules out of the code, and catches that COBOL and Java round interest differently." |
| 5 | 0:42–0:52 | **Plan**, service candidates and waves. Expand Payment service. | "Then it plans the migration: service candidates, scored for readiness, in waves you can defend." |
| 6 | 0:52–1:00 | **Ask**, answer with citations; click one citation chip so the code opens. End on the logo or the landing hero. | "Every answer cites the file and the line. CodeAtlas: survey the system before you change it." |

Edit notes: cut on the click, not after it, so each new screen lands with the next line. Let the music dip under
shot 3; it carries the argument. Burn in captions (most teasers are watched muted), and use
`docs/screenshots/light/06-impact.png` as the thumbnail.

## User stories behind the shots

| # | As a… | I want to… | So that… | Shot |
|---|---|---|---|---|
| 1 | New engineer on a bank's core team | see the whole system on one map in under a minute | I stop reading 30 files to find where things live | 3, 4 |
| 2 | Java developer changing the interest formula | know what breaks before I touch `LoanService.calcInterest` | I don't break the nightly COBOL statement run | 5 |
| 3 | Mainframe operations lead | trace the nightly batch job step by step | I know which programs and datasets each step touches and when it is skipped | 6 |
| 4 | Data architect | see which programs create, read, update or delete each table | I can find unsafe shared writers before splitting the database | 7 |
| 5 | Business analyst | read the interest and rate rules in plain English, with the source line | I can confirm them with the business, and catch copies that disagree | 8 |
| 6 | Modernization lead | get a ranked plan of what to move to services first | I can defend a migration roadmap to leadership | 9 |
| 7 | Anyone on the team | ask "who writes the LOANS table?" in plain English | I get an answer I can trust, cited to file and line | 10 |
| 8 | Architect writing a proposal | export the map and a written report | I can drop them into the modernization deck | 11 |

## Extra scenarios for a longer cut or live Q&A

Each is reachable in one or two clicks if a judge asks.

- **"Is the map just a picture?"** Click any node: the code opens at that line. Click a line in the code: the node lights up. Double-click a group to zoom in a level.
- **"How do you know a link is real?"** Open **Filters**, turn on **Hide guessed links**. Name-only matches are drawn dashed and can be hidden; exact matches stay.
- **"What about bad code?"** Open **Health**: two circular dependencies, one function never called, the most depended-on tables.
- **"Does it work on our code?"** On the landing page, paste a public GitHub URL or drop a ZIP. Up to 2,000 files.
- **"What if your server is down?"** Stop the backend and reload: after a short wait the status changes to **In-browser**, and every screen above still works from the bundled engine.
- **Data flow:** press `D` to keep only reads and writes between code and tables.
- **Search:** press `Ctrl K` and type `STMTGEN` or `LOANS`.
- **"Can I use it in a dark room?"** Press `T`: the whole app, map and code editor included, switches to the dark blueprint theme and remembers it.

## Screens to use as stills (thumbnails, slides)

All in [`docs/screenshots/light/`](screenshots/light/) (light theme); the same names in
[`docs/screenshots/after/`](screenshots/after/) are the dark versions:

- `06-impact.png`: the strongest single image (cross-language impact into the JCL job, risk 100).
- `09-business-rules.png`: the rounding-mismatch finding.
- `08-crud-matrix.png`: the CRUD matrix.
- `10-migration-plan.png`: migration waves.
- `01-landing.png`: title card.
