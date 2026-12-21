# OpportunityAgent

A chat that helps students, especially first-generation and international students,
find universities, scholarships, internships and research programs, and answers only
from data it can cite.

**Live demo:** https://opportunity-agent-ui.vercel.app

Ask it things like:

- "Compare UToledo and Ohio State for computer science tuition"
- "CS scholarships due in the next 60 days"
- "Research programs open to international students"
- Upload a resume (PDF or text) and ask which programs fit

Every number, date and link in an answer carries a citation chip. Click it to see the
record it came from, the official page and the date it was last verified. When
something isn't in the data, the assistant says so instead of guessing.

Every opportunity is tagged **National**, **State** or **School-specific**. Ask about one
school ("UToledo CS scholarships") and the answer keeps that school's own awards apart
from national ones, and says plainly when it has none of the former.

Built by [Nischal Dahal](https://github.com/nischal93-xyz). It started as a college
research project; this is the v2 rebuild.

## How it works

```mermaid
flowchart LR
  U[Browser: chat UI] -->|POST /api/chat, SSE| API[Vercel functions]
  U -.->|no server reachable| L[In-browser planner]
  API --> P[Intent planner]
  P --> T[Tools: search_universities, get_university,<br/>compare_universities, search_opportunities,<br/>match_resume_to_opportunities]
  T --> D[(Snapshot data:<br/>1,385 universities<br/>26 verified opportunities)]
  L --> T
  API -->|GROQ_API_KEY set| M[Mastra agent + Groq LLM]
  M --> T
  M --> V[Fact checker]
  P --> V
  V -->|tokens, citations, verify| U
```

1. A deterministic planner reads the question (schools, states, fields, deadlines,
   "open to international students", follow-ups like "which one is cheaper?").
2. Tools query an in-memory index of the data. Search over 1,385 schools takes well
   under a millisecond.
3. **With `GROQ_API_KEY`**: a Mastra agent on Groq (`llama-3.3-70b-versatile` by
   default) writes the answer. The planner's tool results are pre-loaded into its
   context and it can call the tools itself.
   **Without a key**: the same tool results are written up by templates. This is the
   "grounded demo" mode, and the live demo runs in it until a key is added.
4. A fact checker compares every date, dollar amount and percentage in the answer
   with the cited records. Any mismatch is flagged under the answer.
5. If no server is reachable (for example static hosting), the browser runs steps 1, 2
   and 4 itself on the same bundled data.

More detail: [docs/architecture.md](docs/architecture.md).

## What's real and what's a snapshot

Being honest about the data matters more than anything else in this project.

| Data | Source | How fresh |
| --- | --- | --- |
| 1,385 universities: tuition, net price, admission, graduation, earnings, international share, degree mix | [U.S. Dept. of Education College Scorecard](https://collegescorecard.ed.gov/data/), Most-Recent-Cohorts-Institution, release 2026-11-02 | A snapshot. Scorecard figures lag by one to three years by design. Re-run `npm run ingest:universities` to refresh. |
| 26 scholarships, internships and research programs | Each one read off its official page by hand | Verified Dec 21, 2026 (`last_verified` on every record). Deadlines change; always confirm on the official page. |
| Opportunity status (open, closing soon, closed) | Computed from the deadline and today's date | Live |

What it is **not**:

- It does not scrape the web or search live. If a scholarship isn't in the 26 records,
  it says it isn't in the verified data and suggests the closest ones that are.
- Universities included: currently operating, main campus, mainly bachelor's-granting,
  public or private nonprofit, accredited, not online-only, 500+ undergraduates.
  For-profit and small schools are left out on purpose.
- Program-level tuition isn't in Scorecard. "CS tuition" is the school's tuition.
- Resumes are parsed for that one request and never stored or logged. The browser keeps
  only the extracted profile (major, GPA, year) in session storage.
- Test fixtures under `tests/fixtures/` are synthetic and use `example.org`; they never
  reach the app.

## Run it locally

Requires Node 22.

```bash
npm ci
npm run dev          # http://localhost:5173, with the API served by Vite
```

The API runs inside the Vite dev server, so there's nothing else to start.

Optional environment variables (copy `.env.example` to `.env.local`):

| Variable | Default | What it does |
| --- | --- | --- |
| `GROQ_API_KEY` | none | Turns on the LLM. Without it, grounded demo mode. Get one at [console.groq.com](https://console.groq.com/keys). |
| `GROQ_MODEL` | `llama-3.3-70b-versatile` | Any Groq chat model with tool calling. |
| `CHAT_RATE_LIMIT` | `20` | Chat and resume requests per minute per IP. |
| `APP_TIME_ZONE` | `America/New_York` | Used for "days left" only when a request has no browser date (the browser normally sends its own local date). |
| `APP_TODAY` | none | Pins "today" (`YYYY-MM-DD`). For tests and recorded demos only. |

## Checks

```bash
npm run lint
npm run typecheck
npm test             # 104 unit, eval and API tests
npm run build
npm run test:e2e     # 50 Playwright tests (desktop + mobile), incl. axe accessibility scans
npm run eval         # just the agent eval suite (15 prompts, 5 of them traps)
```

The eval suite asks questions with known answers and questions designed to tempt a
model into making things up (a fellowship that doesn't exist, a school that isn't in
the data, "guaranteed" admission). A run passes only if every answer is fully cited and
the fact checker finds nothing.

The browser tests cover the chat → citation → record flow, streaming and both
fallbacks, scope labels, two-school wording, the palette's centering and keyboard
use, deep-linked Explorer filters across a reload, "days left" in Los Angeles and
Kathmandu late at night, the theme switch, and WCAG 2 AA in light and dark.

GitHub Actions runs all of the above on every push and pull request.

## Design system

The UI is [shadcn/ui](https://ui.shadcn.com) (new-york, zinc) on Radix primitives with
Tailwind CSS v4 and Geist. Rules, tokens and the two project additions are in
[docs/design-system.md](docs/design-system.md). Use a primitive from
`src/components/ui/` before writing custom markup.

## Deploy to Vercel

The repo is already set up for Vercel: `vercel.json` builds the Vite app into `dist`,
every file in `api/` becomes a serverless function, and every other path falls back to
`index.html` so deep links such as `/explore/universities?state=OH` load directly.

1. Import the repo at [vercel.com/new](https://vercel.com/new). Framework: Vite (auto).
   Pushes to `master` deploy to production.
2. Without a key the app is fully usable in **grounded search** mode: answers are
   assembled straight from the records, with the same citations and fact check.

### Turn on the live AI (Groq)

1. Create a key at [console.groq.com/keys](https://console.groq.com/keys).
2. In Vercel open the project, then **Settings → Environment Variables**.
3. Add `GROQ_API_KEY` with the key as its value. Tick **Production** (and **Preview** if
   you want it on preview deployments). Save.
4. Optional: add `GROQ_MODEL` (default `llama-3.3-70b-versatile`; any Groq chat model
   with tool calling works) and `CHAT_RATE_LIMIT`.
5. Environment variables only apply to new deployments: open **Deployments**, pick the
   latest one, and choose **Redeploy**.
6. Check it: `https://<your-domain>/api/health` should report `"mode": "llm"`, and the
   badge in the app header changes from "Grounded search" to "Live AI".

If Groq is rate limited or unreachable, the answer still arrives: the app falls back to
grounded search for that message and labels it ("the AI model is busy..."). If the
connection drops before any text, the browser answers from its bundled copy of the data.

Never paste the key into code, issues or chat. Vercel's environment variables are the
only place it should live.

## URLs you can share

| URL | Opens |
| --- | --- |
| `/` | A new chat |
| `/?ask=Compare+UToledo+and+Ohio+State` | A new chat that asks that question |
| `/c/<id>` | A saved chat (chats are stored in the browser where they happened) |
| `/explore/universities?state=OH&maxTuition=25000&inState=1&sort=net_price` | Explorer with those filters (`q`, `state`, `control`, `maxTuition`, `inState`, `sort`) |
| `/explore/scholarships?intl=1` | Scholarships open to international students (`internships`, `research` too; `closed=1` shows past deadlines) |
| any of the above `&record=U206084` | Also opens that record (a university `U<UNITID>` or an opportunity `O:<id>`) |

## API

| Route | What it returns |
| --- | --- |
| `GET /api/health` | Mode (llm or demo), model, record counts, data dates |
| `GET /api/universities?q=&state=&control=&max_tuition=&limit=` | Matching universities |
| `GET /api/opportunities?q=&type=&upcoming=&university=&limit=` | Opportunities with status |
| `POST /api/resume/parse` `{text}` or `{pdf_base64}` | Extracted profile, raw text discarded |
| `POST /api/chat` `{messages, profile?}` | Server-sent events: meta, tool, citations, token, verify, done |

Errors always look like `{ "error": { "code": "...", "message": "..." } }`. Inputs are
validated with zod and rate-limited per IP.

## Refresh the data

```bash
npm run ingest:universities     # downloads the latest Scorecard file into .cache/
npm run ingest:opportunities    # validates, dedupes and flags stale or expired records
```

To add an opportunity, add it to `data/opportunities.source.json` with the official
URL, today's date as `last_verified` and a `scope` (`national`; `state` with a
`state` code; or `institutional` with a `university_ref`), then run the second command. It refuses
records with missing fields and reports anything older than 120 days.

## Project layout

```
api/            Vercel functions (thin wrappers)
src/core/       Data indexes, tools, planner, agent, fact checker (shared by server and browser)
src/server/     HTTP helpers, handlers, PDF parsing
src/ui/         React components and client logic
src/data/       Generated JSON snapshots
data/           Hand-verified opportunity source
scripts/        Ingestion
tests/          unit, eval, api, e2e
```

## License

MIT © Nischal Dahal
