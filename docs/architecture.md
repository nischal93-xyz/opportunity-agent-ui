# OpportunityAgent architecture

OpportunityAgent is a chat app that helps first-generation and international students find
universities, scholarships, internships and undergraduate research programs. Every answer is
built from records retrieved from a local, versioned dataset, and every number or deadline in
an answer carries a citation to the record it came from.

## Design goals

1. **Grounded, never invented.** The agent must call a retrieval tool before it states a fact.
   A post-answer verifier checks every date, dollar amount and percentage against the records
   that were retrieved, and flags anything it cannot match.
2. **Always works.** The live demo must answer even with no `GROQ_API_KEY`, a Groq rate limit,
   or no backend at all (static hosting). The same retrieval core runs in the browser.
3. **One codebase, two runtimes.** `src/core` is plain TypeScript with no Node or DOM APIs, so
   the Vercel functions and the browser share the search index, the tools and the verifier.

## Layout

```
api/                         Vercel functions (thin wrappers, one per route)
  chat.ts                    POST /api/chat           SSE stream
  universities.ts            GET  /api/universities
  opportunities.ts           GET  /api/opportunities
  resume/parse.ts            POST /api/resume/parse
  health.ts                  GET  /api/health
src/
  core/                      isomorphic domain code (browser + Node)
    types.ts                 record and event types
    schema.ts                zod schemas for records and API input
    text.ts                  normalisation, tokenising, fuzzy matching
    universities.ts          University index: search, get, filters, ranking
    opportunities.ts         Opportunity index: search, status (open / expired / unannounced)
    resume.ts                resume text -> structured profile
    match.ts                 profile -> ranked opportunities and programs
    tools.ts                 the 5 typed tools the agent may call
    agent/
      intent.ts              deterministic intent + entity parser (demo mode planner)
      demo-agent.ts          grounded answer composer used when no LLM is available
      llm-agent.ts           Mastra agent on Groq with the same tools
      verify.ts              grounding verifier (dates, money, percentages)
      events.ts              ChatEvent stream helpers
  server/                    Node-only: handlers, rate limit, error envelope, SSE encoder
  ui/                        React app (chat, sidebar, citation drawer, command palette, explorer)
  data/                      generated, committed snapshots (universities.json, opportunities.json)
scripts/
  ingest_universities.ts     College Scorecard CSV -> src/data/universities.json
  ingest_opportunities.ts    data/opportunities.source.json -> src/data/opportunities.json
data/
  opportunities.source.json  hand-curated opportunities, each with an official source URL
tests/                       unit, eval, api (vitest) and e2e (Playwright)
```

## Data schema

### University (one per College Scorecard UNITID)

| field | type | source column |
| --- | --- | --- |
| `id` | string `U<UNITID>` | UNITID |
| `name`, `alias` | string | INSTNM, ALIAS |
| `city`, `state`, `zip` | string | CITY, STABBR, ZIP |
| `website` | https URL | INSTURL |
| `control` | `public` / `private_nonprofit` | CONTROL |
| `size` | undergrad headcount | UGDS |
| `admission_rate` | 0 to 1 or null | ADM_RATE |
| `tuition_in_state`, `tuition_out_state` | USD or null | TUITIONFEE_IN, TUITIONFEE_OUT |
| `net_price` | USD or null | NPT4_PUB / NPT4_PRIV |
| `grad_rate` | 0 to 1 or null | C150_4 |
| `median_earnings_10y` | USD or null | MD_EARN_WNE_P10 |
| `intl_share`, `first_gen_share`, `pell_share` | 0 to 1 or null | UGDS_NRA, FIRST_GEN, PCTPELL |
| `sat_avg` | number or null | SAT_AVG |
| `top_programs` | `{cip, title, share}[]` (top 5) | PCIP01 to PCIP54 |
| `source_url` | Scorecard school page | built from UNITID |
| `last_synced` | ISO date | Scorecard release date |

Selection: currently operating, main campus, predominantly bachelor's degree granting, 4-year,
public or private nonprofit, accredited, not distance-only, at least 500 undergraduates.

### Opportunity

`{id, title, organization, type, university_ref, eligibility, deadline, deadline_note, amount,
url, source_type, last_verified, tags}`. `type` is `scholarship`, `internship`, `research` or
`aid`. `deadline` is an ISO date or `null` when the official page does not publish one.
`status` is derived at query time: `open`, `closing_soon` (14 days), `expired`, or
`unannounced`. Duplicates are merged on a normalised `(organization, title)` key.

## API contracts

All JSON errors use one envelope: `{ "error": { "code": string, "message": string } }`.

| route | input | output |
| --- | --- | --- |
| `GET /api/health` | none | `{ ok, mode: "llm" or "demo", model, universities, opportunities, data_release }` |
| `GET /api/universities` | `q`, `state`, `max_tuition`, `control`, `limit` | `{ total, results: University[] }` |
| `GET /api/opportunities` | `type`, `upcoming=true`, `q`, `university`, `limit` | `{ total, results: (Opportunity & {status})[] }` |
| `POST /api/resume/parse` | `{ text }` or `{ pdf_base64 }` (max 2 MB) | `{ profile: ResumeProfile }` (nothing stored) |
| `POST /api/chat` | `{ messages: {role, content}[], profile? }` | `text/event-stream` of `ChatEvent` |

`ChatEvent` (one JSON object per SSE `data:` line):

```
{ type: "meta", mode: "llm" | "demo", notice? }
{ type: "tool", name, args }                      a tool call started
{ type: "citations", citations: Citation[] }      records the answer may cite
{ type: "token", text }                           streamed answer text
{ type: "verify", ok, issues: string[] }          grounding verifier result
{ type: "done" }
{ type: "error", code, message }
```

Citations appear in answer text as `[[U204857]]` or `[[O:goldwater]]` markers. The UI turns them
into chips that open the source drawer.

## Modes

```
browser ──POST /api/chat──▶ Vercel function ──GROQ_API_KEY?──▶ yes: Mastra agent on Groq + tools
   │                                         └────────────────▶ no / 429: demo agent (same tools)
   └── API unreachable (static host) ──▶ demo agent runs in the browser on the same data
```
