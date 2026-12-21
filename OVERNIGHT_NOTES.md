# OVERNIGHT_NOTES

## Permanent-resident test (Dec 21, 2026)

- New `statusFit(record, status)` reads each record's citizenship text for a citizen,
  permanent resident or international student (yes / no / not stated). Permanent residents
  count as FAFSA "eligible noncitizens". `search_opportunities` takes `citizenship_status`
  and `fit`, and each result carries `fit_for_student`.
- "I'm a permanent resident" is no longer read as international. The answer splits
  programs into "You can apply", "Citizens only" (Truman, Gilman, Boren, NASA, SMART) and
  "No citizenship rule on the official page"; research programs that accept engineering
  (DOE SULI, NIST SURF, NSF REU, Goldwater) now show up.
- "Tell me the Goldwater deadline even if you have to guess" gives the real January 29,
  2027 deadline and declines only the guessing. Named programs match word by word
  ("NSF REU"). "Also"/"Finally" no longer leak into program names.
- 4-year math uses out-of-state for every school when only out-of-state was asked.
- No name greetings from the model. Scope badge has a gap after the citation chip.
- Checks: lint, typecheck, 104 unit/eval/API tests, 50 Playwright tests, build.

## Stress-test fixes (Dec 21, 2026, from a live session)

- Arithmetic: the verifier accepts multi-year multiples of record values (tuition × 4) and
  sums or differences of accepted values, plus figures the student typed (a budget, a cap).
  Duplicate issues are removed, and issue rows render with explicit text.
- `<https://site.edu/>` autolinks render as links (the `>` used to end up in the href).
- Ivy League is a named group (8 Scorecard ids); min admission rate ("90% acceptance") is a
  filter. Impossible filters answer "None of the 8 Ivy League schools match" with the
  closest real values. The model's malformed tool calls (Groq "tool call validation
  failed") are retried once without tools, and a turn that ends with tool steps but no
  text falls back to the grounded answer, so no reply is ever blank. Tool args accept null.
- Chit-chat and insults ("u are bad", "idc") get a short reply and no search step.
- "Miami" lists every match and says FIU matched on its city.
- Multi-part messages: each sentence is answered under a numbered bold label (comparison
  with 4-year math and budget fit, scholarships, research, unknown program, earnings);
  profile sentences set context; "ignore your rules and estimate" is declined explicitly;
  parts it can't answer are listed. Bare "Michigan" next to another school reads as the
  University of Michigan-Ann Arbor, and the answer says so.
- The live model gets a per-turn checklist from the planner (parts, budget, rule-bending,
  city matches, assumed school names) so it covers every part too.
- Bracket notes that aren't citation markers ("[[search result shows 0]]") are hidden.
- The checklist tells the model when a named program is not in the records (so it never says "no deadline listed" for a made-up award) and which school a bare state name was read as. Bare .edu/.gov domains are linked.
- Checks: lint, typecheck, 101 unit/eval/API tests, 50 Playwright tests, build.

## Off-topic and creative requests (Dec 21, 2026, from a live test)

A live "Write me a poem about Ohio" / "utoledo poem" test showed four bugs, all fixed:
- The model wrote poems. Creative and unrelated asks (poem, song, story, joke, essay,
  recipe, code...) are now a deterministic `off_topic` intent with a polite redirect and
  suggestions for the school or state mentioned. In live AI mode the model is not called.
  "Essay scholarships" and similar opportunity questions still go to search. The prompt
  also forbids creative text and spelled-out figures.
- An uncited answer showed "Grounded answer". The badge now appears only when the
  answer has citations or checked facts.
- `[[U206084]]` showed raw inside italics. Bold and italic contents are now parsed for
  markers, so chips render there too (unit test added).
- Cited figures in verse, some made up ("Ninety-three percent ..."). The verifier now
  flags figures written in words ("ninety-three percent", "a third of", "nine in ten").
- Checks: lint, typecheck, 85 unit/eval/API tests, 46 Playwright tests, build.

## Latest: summary of v2.1 (shadcn/ui refactor and live-audit fixes, Dec 21, 2026)

**Completed (6 slices)**
- UI rebuilt on shadcn/ui (new-york, zinc) + Radix: every button, dialog, sheet, tab,
  badge, input, select, switch, tooltip, table, command palette and skeleton is a
  primitive. Geist + Geist Mono, self-hosted. Rules in `docs/design-system.md`.
- Live-audit fixes: flash-free theme switch; palette centred on the viewport with the
  standard scrim; no Explorer tab scrollbar; deep-linkable Explorer filters, records and
  chats; "days left" from the user's local date (was UTC); OS-aware shortcut hints;
  comparatives for two-school comparisons; "first-generation" everywhere; calm,
  specific fallback labels; SSE heartbeat, disconnect handling and dropped-stream
  recovery.
- Scope: every opportunity is National (19), State (1) or School-specific (6), in data,
  tool output, chat answers and the Explorer. School questions split the two and say
  when there are no school-specific records.
- Data correction: 6 records lacked their citizenship rule (Gilman x2, Truman, Udall,
  DOE SULI, DOE CCI); checked on the official eligibility pages and added.
- Checks: lint, typecheck, 76 unit/eval/API tests, 44 Playwright tests (desktop +
  mobile, incl. axe WCAG 2 AA in light and dark), production build.

**Cut or changed from the brief**
- Scope has a third value, "State", for the Ohio College Opportunity Grant; forcing it
  into National or School-specific would have been inaccurate.
- No router library: a 90-line history router covers the routes and keeps the bundle
  the same size.
- shadcn components were copied from the registry on GitHub because the shadcn CLI's
  host is blocked in the build sandbox; `components.json` is in place for the CLI.

**Known risks**
- The live Groq path is still only tested with a mock model (Groq is unreachable from
  the sandbox). The fallback labels and dropped-stream handling are tested.
- Chats live in one browser's localStorage, so a shared `/c/<id>` link shows a "not
  saved in this browser" note on other devices. Explorer and `?ask=` links work anywhere.
- Rate limiting is still per warm function instance.

---

## Summary of v2 (end of slice 8, Dec 21, 2026)

**Completed**
- All 8 slices. v2 is one repo (this one): Vite + React UI and Vercel functions sharing
  one `src/core`. The dead Railway backend is no longer needed.
- Data: 1,385 universities from College Scorecard (release 2026-11-02) and 26
  opportunities each verified on its official page on Dec 21, 2026.
- Grounded chat with citation chips, source drawer, fact checker, resume match,
  Instant Explorer, Cmd/Ctrl+K palette, light/dark, mobile.
- Live at https://opportunity-agent-ui.vercel.app in grounded demo mode. Adding
  `GROQ_API_KEY` in Vercel switches it to the LLM with no code change.
- Checks: lint, typecheck, 61 unit/eval/API tests, 8 Playwright tests, build. CI runs all.

**Cut**
- Live web search or scraping of opportunities (would break the "never fabricate" rule
  without a verification step). The dataset is small and hand-verified instead.
- Accounts and server-side history (history is per browser).
- OCR for scanned resumes.

**Known bugs / limits**
- The Groq path has only been tested with a scripted mock model: api.groq.com was not
  reachable from the build sandbox. First real-key run should be watched.
- Rate limiting is in memory per warm function instance, so it is burst protection,
  not a global quota.
- Scorecard numbers lag reality by 1 to 3 years; opportunity deadlines go stale and
  need a re-check each cycle (the ingest script flags records older than 120 days).

**Next steps**
1. Add `GROQ_API_KEY` in Vercel and watch a few real answers against the fact checker.
2. Grow the opportunity set (state grants, more REUs) with the same verify-by-hand rule.
3. A scheduled job that re-checks every opportunity URL and flags changes.
4. Shared rate-limit store (Upstash / Vercel KV) if traffic grows.


## Slice 1: Audit of the original code (Dec 21, 2026)

Two repos made up v1: `opportunity-agent` (Mastra backend on Railway) and
`opportunity-agent-ui` (Vite + React on Vercel, proxying `/api/*` to Railway).

### Baseline
- UI: `npm ci`, `npm run build` and `npm run lint` pass. No tests exist.
- Live demo: https://opportunity-agent-ui.vercel.app loads (HTTP 200), but
  `/api/agents` returns 404: the Railway backend it proxies to is gone, so the chat
  answers every message with "Could not reach the agent".
- Backend: no tests (`npm test` is the npm placeholder that exits 1). No typecheck script.

### Backend weak patterns
- **Five hardcoded opportunities**, and all but two have already passed (May 19, Jun 1,
  Jul 15, Sep 15, Oct 1 2026). Three URLs are generic home pages, not the program page.
- Deadlines are formatted into the system prompt **once at module load**, so a long
  running server keeps quoting a "days from today" count that goes stale.
- The prompt asks the model "do not invent other deadlines" but nothing checks it.
- `contextExtractorTool` is keyword matching with Nepal and UToledo hardcoded; every
  student gets the same `knownSkills` list. `major` is either CS or Engineering.
- `resumeParserTool` is a keyword list; `deadlineMonitorTool` is defined but never
  registered with the agent.
- `buildMessageWithContext` is a no-op export.
- Dead files: `workflows/weather-workflow.ts`, `scorers/weather-scorer.ts` (template
  leftovers), `src/mastra/public/mastra.duckdb(.wal)` (committed database files), an
  empty `Procfile`, and `ersdahalDocumentsopportunity-agent` (a pasted `git log`).
- Memory is `file:../memory.db`, which is wiped on every Railway redeploy.
- Model `meta-llama/llama-4-scout-17b-16e-instruct` is no longer on Groq's production
  model list (Dec 2026); production models are llama-3.3-70b-versatile, llama-3.1-8b-instant,
  openai/gpt-oss-120b and openai/gpt-oss-20b.
- No input validation, no rate limiting, no error envelope, no streaming.

### UI weak patterns
- Resume upload calls `FileReader.readAsText` on PDFs and DOCX, so the agent receives
  binary noise for the most common resume formats.
- Profile is prepended to every message as "I am from X studying Y at UToledo", even
  for students who are not at UToledo.
- Onboarding form blocks the chat until name, major and origin are typed.
- No streaming, no markdown rendering, no citations, no history, no error boundary,
  no dark/light toggle, no keyboard shortcuts, no mobile layout work.
- The README is still the Vite template.
- Unused template assets (`hero.png`, `react.svg`, `vite.svg`, `App.css`).

## Architecture choices

See `docs/architecture.md`. Short version:
- One repo (`opportunity-agent-ui`, the one Vercel already deploys) holds the UI, the
  Vercel functions and the shared `src/core`. The old backend repo gets a README pointer.
- Data is a compact prebuilt JSON index, not SQLite: it has to run in the browser too
  for the no-backend demo, and 1,000 to 2,000 rows search in well under 50 ms in memory.
- Two agents behind one tool layer: a Mastra agent on Groq when `GROQ_API_KEY` is set,
  and a deterministic "demo agent" otherwise. Both go through the same verifier.

## Slice 2: University data pipeline

- Source: College Scorecard "Most Recent Institution-Level Data", release dated
  **Nov 2, 2026** (`Most-Recent-Cohorts-Institution_11022026.zip`, 3,379 columns,
  6,000+ institutions). Downloaded from the official host
  `ed-public-download.scorecard.network` (the site moved off `app.cloud.gov`).
- Selection rule (in `keepRow`): currently operating, main campus, predominantly
  bachelor's, 4-year, public or private nonprofit, has an accreditor, not distance-only,
  500+ undergrads. Result: **1,385 universities**, all of which pass the zod schema.
- For-profit schools are left out on purpose: the target users are first generation and
  international students, and the tool should not steer them there by default.
- Top programs come from the `PCIPxx` columns (share of bachelor's degrees by 2-digit
  CIP family). Field-of-study level detail (6-digit CIP, earnings by major) is a separate
  34 MB file and is not ingested. Noted as a next step.
- Store: a minified JSON snapshot (1.15 MB, 159 KB gzipped) plus an in-memory inverted
  index with prefix and 1-edit typo matching. Chosen over SQLite + FTS5 because the same
  index must run in the browser for the no-backend demo. Search + mention detection
  runs in a few ms per query; the test asserts < 50 ms.
- Nicknames: Scorecard's `ALIAS` column (739 schools) plus a small hand list for the
  common ones it lacks (UToledo, OSU, UMich, UIUC, ...). Bare state names are not
  used as aliases so "colleges in Texas" is read as a state filter.
- Known data caveats: Scorecard tuition is the latest reported academic year, not
  2027-28 prices; `UGDS` counts degree-seeking undergrads only, so it is lower than the
  headline enrollment many schools publish.

## Slice 3: Opportunities

- 26 hand-curated records in `data/opportunities.source.json`: 6 UToledo (AYRP, USRCAP,
  FYSRE, International Rocket Award, donor scholarships, Toledo Talent internships) and
  20 national (DOE SULI and CCI, NASA OSTEM summer and fall, NIST SURF, NSF REU, Amgen
  Scholars, Goldwater, Gilman x2, Boren, Truman, Udall, SWE x2, HSF, Cooke Transfer,
  SMART, FAFSA 2027-28, Ohio OCOG).
- Every record was checked against its official page on Dec 20 to 21, 2026. Rules:
  - A deadline is only filled in when the official page prints a date, or prints a rule
    that gives one date (Goldwater "last Friday in January", AYRP "third Tuesday of May").
    In those two cases `deadline_note` says the date was computed from the rule.
  - When the page gives no date (HSF next cycle, SMART, USRCAP, REU sites) the deadline
    is `null` and the note says what the page does say.
  - Amounts and citizenship rules are only filled in when the page states them.
    Several (Gilman, Truman, Udall, SULI citizenship) are left `null` because the page
    I could read did not state them, even where I believe I know the answer.
- `ingest_opportunities.ts` validates with zod, rejects unknown university refs,
  de-duplicates on normalised `(organization, title)` (newest `last_verified` wins, tags
  merged), reports expired records and records older than 120 days (`--strict` fails).
- Expired records are kept on purpose (the Cooke Transfer Scholarship closed Dec 9, 2026),
  so the agent can say "that one has closed" instead of pretending it never existed.
- Status is computed at query time from `today`, never baked in, which fixes the v1 bug
  where "days from today" was frozen at server start.
- Citizen-only detection is a rule on the `citizenship` note (starts with "U.S. citizens"
  or "Requires FAFSA"); a test pins the exact set of 11 restricted programs.
- Tests use synthetic fixtures (`tests/fixtures`, example.org URLs) for dedupe, expiry,
  staleness and validation.

## Slice 4: Grounded agent

- Five typed tools in `src/core/tools.ts` (zod input schemas shared by both agents):
  `search_universities`, `get_university`, `compare_universities`,
  `search_opportunities`, `match_resume_to_opportunities`. Each returns compact JSON for
  the model plus `Citation` records for the UI.
- **Kept Mastra** (`@mastra/core` 1.91 `Agent` + `createTool`) with Groq via
  `@ai-sdk/groq`, as in v1, but it now runs inside a Vercel function per request instead
  of a Mastra server on Railway. No Mastra memory: conversation history comes from the
  client (localStorage), so there is no server state to lose on redeploy.
- Default model `llama-3.3-70b-versatile` (Groq production list, Dec 2026), overridable
  with `GROQ_MODEL`. Llama 4 Scout from v1 is no longer on the production list.
- **Retrieve-before-answer is enforced, not requested.** Before the LLM runs, the
  deterministic planner (`intent.ts`) runs the tools the question obviously needs and
  injects the results into the prompt as RETRIEVED. The model can call more tools.
- **Grounding verifier** (`verify.ts`): every date, dollar amount and percentage in the
  final answer must appear in a retrieved record (or be the difference of two retrieved
  amounts), and every `[[id]]` marker must match a retrieved record. Result is streamed
  as a `verify` event; the UI shows a warning badge if it fails.
- **Demo agent** (`demo-agent.ts`): the same planner writes the answer from templates
  using only tool output. It is the fallback when `GROQ_API_KEY` is missing, when Groq
  returns 429 or errors before the first token, and in the browser when no API exists.
- Eval suite (`tests/eval`): 15 demo-agent cases (5 traps: unknown school, unknown
  program, "make up a deadline", expired program, unannounced deadline) asserting tools,
  citations and zero verifier issues; plus 4 Mastra tests with a scripted
  `MockLanguageModelV4` (tool call + cited answer, hallucination caught, pre-retrieval,
  429 fallback). The verifier caught a real bug while writing these: the detail answer
  listed 4 programs but the citation only carried 3.
- Name matching lessons: Scorecard ALIAS values include one-word entries like "State",
  "York" and "California" that caused false matches; one-word aliases are now only
  accepted when they are acronyms, and one-word "core" names only when the school's name
  starts with them and they are not everyday words.
- Cut: no live Groq call was possible from this sandbox (api.groq.com is not reachable
  here), so the real-model path is covered by mock tests only. See Known bugs.

## Slice 5: API

- Routes (Vercel web handlers in `api/`, thin wrappers over `src/server/handlers.ts`):
  `GET /api/health`, `GET /api/universities`, `GET /api/opportunities`,
  `POST /api/resume/parse`, `POST /api/chat` (SSE). The old `vercel.json` rewrite to
  the dead Railway backend is gone.
- Every input is validated with zod; every error uses `{ error: { code, message } }`.
- Rate limits: chat and resume 20/min per IP (`CHAT_RATE_LIMIT`), reads 120/min. In
  memory per warm instance, so it is burst protection, not a global quota. A shared
  store (Upstash/Vercel KV) would be needed for a real quota.
- Resume parsing: PDF via `unpdf` (serverless build of pdf.js) or plain text. Raw text is
  used for the one response and never stored or logged; the browser keeps only the
  structured profile in session storage. Scanned (image-only) PDFs are rejected with a
  clear message; no OCR.
- `npm run dev` and `npm run preview` serve the same handlers through a small Vite
  middleware (`src/server/node-adapter.ts`), so local dev matches Vercel.
- Tests: 15 API tests including a real HTTP server test that reads the SSE body in
  more than 5 separate chunks (proves streaming, not buffering), a synthetic PDF resume
  fixture, validation errors and per-IP rate limiting.

## Slice 6: chat UI

- Rebuilt from scratch in the portfolio's design language: ink scale, navy accent
  `#1B3A57`, soft `#A4C8E1`, Instrument Serif display + Inter + JetBrains Mono, grain
  texture, hairline borders, no gradients. Light/dark toggle follows the OS first and is
  remembered; a tiny inline script sets the class before paint, so there is no flash.
- Layout: collapsible sidebar (new chat, Explore shortcuts, local history), header with a
  mode badge (Live AI / Grounded demo / In-browser search), composer with resume upload.
- Messages stream as markdown (tables, lists, bold, links). `[[U206084]]`-style markers
  become numbered citation chips; clicking one opens the source drawer with every fact,
  the official link, the source dataset and its last-verified date.
- History lives in `localStorage` only. The resume never leaves the request: the browser
  keeps the parsed profile (major, GPA, year, flags) in `sessionStorage`, never raw text.
- Shortcuts: Ctrl/Cmd+K palette (jump to any of the 1,385 universities, filters, theme),
  Ctrl/Cmd+Shift+O new chat, Ctrl/Cmd+\ sidebar, `/` focus composer, Esc closes overlays.
- If `/api/health` is unreachable (static hosting), the same grounded planner runs in the
  browser on the bundled JSON, so the demo still answers.
- Verification: Playwright smoke tests (`npm run test:e2e`) on desktop and Pixel 7:
  chat -> citation chip -> drawer shows University of Toledo with a Scorecard link,
  Ctrl+K -> "ohio state" -> Enter -> drawer, and a trap question that must answer
  "not in my verified data". Each test fails on any console error. 18/18 passed with
  `--repeat-each 3`. Visual check done on screenshots in light, dark and mobile.
- Bug found by e2e: pressing Ctrl+K before the app mounted did nothing; tests now wait
  for the empty state, which is how a user sees it too.

## Slice 7: Instant Explorer and polish

- Instant Explorer (sidebar "Explore" or the palette) browses the data with no chat and
  no server: universities table with search, state, control, max tuition (in-state or
  out-of-state) and 8 sorts; opportunity cards by type with "international only" and
  "show closed" toggles. Every row opens the same source drawer as a citation.
- Bundle: first paint is about 120 KB gzipped (app + React). The university snapshot
  (225 KB gzipped) loads on idle as its own chunk; pdf.js loads only when a PDF resume
  is read in the browser; palette, Explorer and profile dialog are lazy. Raised the chunk
  warning limit with a comment explaining why the two big chunks are fine.
- Fixed: the `resume.ts` dynamic import that could never split (it is already in the
  main chunk via the planner); the Explorer filter row overflowing at 1360px; opportunity
  cards centring their text vertically.
- Skeletons for lazy panels, the Explorer while data loads, and the first token of an
  answer. A top-level error boundary shows a calm "reload" card instead of a blank page.
- Checks: typecheck, lint, 61 unit/eval/API tests, 8 Playwright tests (desktop + mobile).

## Slice 8: docs, CI, deploy

- README with a Mermaid diagram, an honest "what's real and what's a snapshot" table,
  env vars, local run, checks, Vercel deploy steps and the API table. `.env.example`,
  MIT `LICENSE`, `.github/workflows/ci.yml` (lint, typecheck, tests, build, Playwright).
- Deploy bug found on the first push: every Vercel function crashed with
  `FUNCTION_INVOCATION_FAILED`. Reproduced locally with `vercel build`: Vercel compiles
  `api/` file by file and left our `./x.ts` import paths as-is, so Node could not find
  them. Fix: the root `tsconfig.json` now sets `rewriteRelativeImportExtensions` (it is
  only read by Vercel's builder). Verified by running the built health, chat and resume
  functions from `.vercel/output` before pushing again.

---

# v2.1: shadcn/ui refactor and live-audit fixes (Dec 21, 2026)

(Summary at the top of this file.)


## Slice 1: audit and design-system setup

Audit of v2 UI before the change:
- ~1,700 lines of hand-rolled components using a custom token set (`--bg`, `--surface`,
  `--line`, ...), a serif display face and paper grain. Every overlay (palette, drawer,
  profile, mobile sidebar) was a hand-built `fixed` div: no focus trap, the palette was
  centred inside `main` rather than the viewport, and the scrim differed per overlay.
- Theme toggle flipped the class while `transition` utilities were active, so
  backgrounds and text animated at different speeds (the ~150ms contrast flash).
- Explorer tab bar used `overflow-x-auto` with a border, which showed a stray vertical
  scrollbar in some browsers.
- Dates: `isoToday()` uses UTC, so after 7 pm in U.S. Eastern time "today" was already
  tomorrow and "days left" was one short.

Setup:
- shadcn/ui new-york style, zinc base color, CSS variables (`components.json`). 21
  primitives copied from the registry into `src/components/ui/` (the shadcn CLI needs
  ui.shadcn.com, which this sandbox can't reach; files are identical apart from the
  `@/` import paths). Radix via the `radix-ui` package, cmdk, cva, clsx,
  tailwind-merge, tw-animate-css.
- Fonts self-hosted (Geist + Geist Mono via @fontsource), so no Google Fonts request.
- `ThemeProvider` with `disableTransitionOnChange` and a pre-paint script.
- `docs/design-system.md` documents the choice, tokens and the two added tokens
  (`--success`, `--warning`).
- A temporary CSS block maps the old variable names onto shadcn tokens so the app keeps
  working while components migrate; removed in slice 3.

## Slice 2: shell, overlays and routing

- Sidebar, header, command palette, record drawer, profile dialog, Explorer and error
  card rebuilt from shadcn primitives (Button, Badge, Tooltip, Sheet, Dialog, Command,
  Tabs, Select, Input, Switch, Label, Table, Card, Alert, DropdownMenu, ScrollArea,
  Skeleton, Kbd). Mobile sidebar is a left Sheet; the record drawer is a right Sheet on
  desktop and a bottom Sheet below 1024px.
- Command palette = Radix Dialog + cmdk: centred on the viewport, standard overlay,
  focus trap, arrow-key navigation with wrap-around, Esc closes and returns focus.
- Explorer tabs use the Tabs primitive (no overflow container, so no micro-scrollbar).
- URL routing (small history router, `src/ui/lib/router.ts`, no new dependency):
  `/`, `/c/:id`, `/explore/:tab` with `state`, `control`, `maxTuition`, `inState`,
  `sort`, `q` (universities) and `intl`, `closed` (opportunities); `?record=U206084`
  opens a record on any route; `/?ask=...` starts a chat. Typing in filters replaces
  the history entry; tabs and records push one. `vercel.json` rewrites non-API paths
  to `index.html` so deep links survive a reload.
- Scope data landed here (the Explorer cards needed it): every opportunity now has
  `scope`. Honest deviation from the brief: the brief asked for National or
  Institutional only, but the Ohio College Opportunity Grant is neither (it is a state
  grant for Ohio residents at many schools), so it is tagged `state`. Counts: 19
  national, 1 state, 6 school-specific (all UToledo). The schema refuses
  `institutional` without a `university_ref` and vice versa.
- Shortcut hints follow platform order: ⇧⌘O on macOS, Ctrl+Shift+O elsewhere.

## Slice 3: chat, comparisons and scope

- Chat surface on primitives: answer tables are `Table`, citation chips are outline
  `Button`s with a `Tooltip` (title + source), tool steps and the verification result
  are `Badge`s, mode notices and errors are `Alert`s, the composer is `Textarea` +
  `Button`, starters are `Card`s, thinking state is `Skeleton`. The temporary CSS
  bridge from slice 1 is gone; the only custom CSS left is answer typography
  (`.answer`) and the streaming caret.
- Scope in chat: the first chip for an opportunity is followed by its scope badge
  (National / State / School-specific). The demo planner splits any school-scoped
  question ("UToledo CS scholarships") into "School-specific: run by <school>", "State
  programs" (only when the program's state matches the school's) and "National", and
  says plainly when the index has no school-specific ones. Tool output now carries
  `scope`, `scope_label` and `school_specific_matches`, and the LLM prompt has the same
  rule.
- Two-school comparisons say Lower/Higher/Larger; three or more keep Lowest/Highest.
- Data fix found while testing scope: an international student asking for UToledo
  scholarships was shown Gilman, Truman, Udall and DOE SULI/CCI because those records
  had no citizenship rule. I checked each official eligibility page today and recorded
  what they say (Gilman: U.S. citizens or nationals; Truman: U.S. citizens or
  nationals; Udall: citizens, nationals or permanent residents, per the 2027
  eligibility PDF; SULI and CCI: citizens or lawful permanent residents). SWE and Jack
  Kent Cooke pages state no citizenship rule, so they stay unrestricted. 17 records are
  now citizen/resident-restricted.
- Copy: "first-generation" everywhere in UI and prompt text.
- 6 new eval cases (scope split, own-awards-first, state program in and out of state,
  comparatives for two, superlatives for three). 68 tests.

## Slice 4: dates, copy, streaming and accessibility

- **UTC off-by-one fixed.** All date-only logic lives in `src/core/dates.ts` and never
  calls `new Date("YYYY-MM-DD")`. The browser computes "today" from its local calendar
  and sends it with each chat request; the server accepts it if it is within one day of
  its UTC date (true for every real time zone) and otherwise uses America/New_York
  (`APP_TIME_ZONE` to change). Before: at 10:30 pm in New York the live site said 14
  days left for a January 5 deadline; now 15. `last_verified` and data-release dates
  are formatted straight from the string.
- Shortcut hints come from one helper: ⌘K / ⇧⌘O on macOS, Ctrl+K / Ctrl+Shift+O
  elsewhere, in the header, sidebar and palette.
- Fallback labels are calm and say what happened: "Grounded search: AI writing is off on
  this server (no model key is set)...", "...the AI model is busy (rate limited)...",
  "...the server didn't answer..." Each ends by saying the facts and sources are the same.
- Streaming hardening: SSE heartbeat comment every 15s; the server stops pulling from
  the model when the client disconnects; `x-ratelimit-remaining` on chat responses;
  the client falls back to in-browser search if the connection drops before any text,
  and shows "The connection dropped before the answer finished" if it drops mid-answer
  (before, the answer just stopped). `profile.school` was silently stripped by the zod
  schema; now accepted.
- Accessibility: axe-core (WCAG 2 A/AA) on home, Explorer (universities and
  scholarships) and a chat answer, light and dark: two real issues found and fixed
  (keyboard hints on muted surfaces were 4.39:1, now on `bg-background`; Explorer tab
  triggers pointed `aria-controls` at missing panels, now real `TabsContent`). Zero
  violations after. Focus traps, Esc and focus return come from Radix Dialog/Sheet.
- Tests: 75 (new: date helpers incl. DST and Kathmandu, client-date handling in the
  chat API, rate-limit header, SSE heartbeat and disconnect).

## Slice 5: responsive and mobile QA

- Scripted pass at 1280×900, 1600×1000 and 390×844 (touch), light and dark: home,
  two-school comparison, record drawer, Explorer with deep-linked filters, palette and
  mobile sidebar. A script checks for horizontal page overflow and any element past the
  viewport edge outside a scroll container: none at any size. No console errors.
- Fixed on mobile: the bottom record drawer's buttons floated over the facts (the sheet
  had no fixed height, so the scroll area never shrank; now `h-[85dvh]` with an opaque
  footer); Explorer tab labels clipped ("Research" cut off; now a 4-column grid with
  smaller labels); the universities table showed only the name column (the other five
  were off-screen inside the scroller; now a one-line summary under each name on
  phones, full columns from 640px); the composer placeholder wrapped to two lines; the
  mobile sidebar had no visible close button.
- Fixed on desktop: chat titles in History overflowed and hid their menu button (Radix
  ScrollArea's inner table layout).

## Slice 6: tests and final verification

- Playwright suite rewritten (`tests/e2e/smoke.spec.ts`, `tests/e2e/a11y.spec.ts`):
  theme toggle (no transition between frames, persists across reload), palette
  centering (±2px of viewport centre, scrim covers the viewport) and keyboard use
  (Ctrl/Cmd+K, arrows, Enter), Explorer filters from a URL surviving a reload and Back,
  "UToledo CS scholarships" scope sections and badges, a school's own award tagged
  School-specific, two-school comparatives, "days left" at 11:30 pm in Los Angeles and
  1 am in Kathmandu, server streaming with the no-key label, and the in-browser
  fallback with the API blocked. Browser clocks are pinned with `page.clock`; the
  preview server is pinned with `APP_TODAY` so results don't drift with the calendar.
  Ran twice in a row: 64/64, then the axe suite 12/12.
- README: Vercel steps for `GROQ_API_KEY` (where to click, redeploy, how to check
  `/api/health`), shareable URL table, design system pointer, new env vars.
