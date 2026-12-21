# OVERNIGHT_NOTES

<!-- SUMMARY: written at the end of slice 8 -->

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
