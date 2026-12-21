import { createGroq } from "@ai-sdk/groq";
import { streamDemoAgent } from "../core/agent/demo-agent.ts";
import type { ChatEvent, ChatProfile } from "../core/agent/events.ts";
import { streamLlmAgent, type AnyModel } from "../core/agent/llm-agent.ts";
import { opportunityCitation, universityCitation } from "../core/citations.ts";
import { makeContext } from "../core/context.ts";
import { resolveToday } from "../core/dates.ts";
import { parseResumeText } from "../core/resume.ts";
import { chatRequestSchema, opportunityQuerySchema, resumeParseSchema, universityQuerySchema } from "../core/schema.ts";
import { clientIp, error, json, RateLimiter, readJson, sseStream } from "./http.ts";
import { pdfToText } from "./pdf.ts";

export const DEFAULT_MODEL = "llama-3.3-70b-versatile";
export const DEMO_NOTICE =
  "Grounded search: AI writing is off on this server (no model key is set), so this answer was assembled straight from the verified records. The facts and sources are the same.";

/** Chat models with tool calling, best first. Used when GROQ_MODEL isn't available to the key. */
export const MODEL_PREFERENCE = ["llama-3.3-70b-versatile", "openai/gpt-oss-120b", "openai/gpt-oss-20b", "llama-3.1-8b-instant"];

export async function listGroqModels(apiKey: string, f: typeof fetch = fetch): Promise<string[]> {
  const r = await f("https://api.groq.com/openai/v1/models", { headers: { authorization: `Bearer ${apiKey}` } });
  if (!r.ok) throw new Error(`models list failed: ${r.status}`);
  const b = (await r.json()) as { data?: { id: string; active?: boolean }[] };
  return (b.data ?? []).filter((m) => m.active !== false).map((m) => m.id).sort();
}

export function pickModel(wanted: string, available: string[]): string {
  if (available.includes(wanted)) return wanted;
  return MODEL_PREFERENCE.find((m) => available.includes(m)) ?? wanted;
}

export interface HandlerOptions {
  /** Inject fetch in tests (used to list Groq models). */
  fetch?: typeof fetch;
  env?: Record<string, string | undefined>;
  now?: () => Date;
  /** Inject a model in tests; otherwise Groq is used when GROQ_API_KEY is set. */
  model?: AnyModel;
  tokenDelayMs?: number;
}

const zodMessage = (e: { issues: { path: PropertyKey[]; message: string }[] }) =>
  e.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ");

export function createHandlers(opts: HandlerOptions = {}) {
  const env = opts.env ?? (typeof process !== "undefined" ? process.env : {});
  // APP_TODAY pins the date (end-to-end tests and recorded demos); otherwise the
  // browser's local date, checked against the server clock.
  const pinned = env.APP_TODAY && /^\d{4}-\d{2}-\d{2}$/.test(env.APP_TODAY) ? env.APP_TODAY : null;
  const today = (client?: string) => pinned ?? resolveToday(client, opts.now?.() ?? new Date(), env.APP_TIME_ZONE || "America/New_York");
  const chatLimiter = new RateLimiter(Number(env.CHAT_RATE_LIMIT ?? 20), 60_000);
  const readLimiter = new RateLimiter(120, 60_000);
  const wanted = env.GROQ_MODEL || DEFAULT_MODEL;
  const llmEnabled = Boolean(opts.model || env.GROQ_API_KEY);
  // Which chat models this key can actually use. A Groq project can restrict model
  // access, so the configured model may 404; then we pick the next preferred one.
  let resolved: Promise<{ id: string; available: string[] | null }> | null = null;
  const resolveModel = () => {
    if (opts.model || !env.GROQ_API_KEY) return Promise.resolve({ id: wanted, available: null });
    resolved ??= listGroqModels(env.GROQ_API_KEY, opts.fetch ?? fetch)
      .then((available) => ({ id: pickModel(wanted, available), available }))
      .catch(() => {
        resolved = null; // retry on the next request
        return { id: wanted, available: null };
      });
    return resolved;
  };

  const limited = (limiter: RateLimiter, req: Request) => {
    const r = limiter.check(clientIp(req));
    return r.ok ? null : error("rate_limited", `Too many requests. Try again in ${r.retryAfter}s.`, { "retry-after": String(r.retryAfter) });
  };

  return {
    async health(): Promise<Response> {
      const ctx = makeContext(today());
      const m = llmEnabled ? await resolveModel() : null;
      return json({
        ok: true,
        mode: llmEnabled ? "llm" : "demo",
        model: m ? m.id : null,
        ...(m?.available ? { models_available: m.available } : {}),
        universities: ctx.unis.size,
        opportunities: ctx.opps.all.length,
        data_release: ctx.unis.meta.data_release,
        opportunities_verified: ctx.opps.meta.generated_at,
        today: today(),
      });
    },

    universities(req: Request): Response {
      const block = limited(readLimiter, req);
      if (block) return block;
      const params = Object.fromEntries(new URL(req.url).searchParams);
      const q = universityQuerySchema.safeParse(params);
      if (!q.success) return error("bad_request", zodMessage(q.error));
      const ctx = makeContext(today());
      const t0 = performance.now();
      const r = ctx.unis.search({ q: q.data.q, state: q.data.state, max_tuition: q.data.max_tuition, control: q.data.control, limit: q.data.limit });
      return json({
        total: r.total,
        took_ms: Math.round((performance.now() - t0) * 100) / 100,
        source: ctx.unis.meta.source,
        data_release: ctx.unis.meta.data_release,
        results: r.results,
        citations: r.results.map(universityCitation),
      });
    },

    opportunities(req: Request): Response {
      const block = limited(readLimiter, req);
      if (block) return block;
      const params = Object.fromEntries(new URL(req.url).searchParams);
      const q = opportunityQuerySchema.safeParse(params);
      if (!q.success) return error("bad_request", zodMessage(q.error));
      const ctx = makeContext(today(q.data.today));
      const r = ctx.opps.search({ type: q.data.type, upcoming: q.data.upcoming, q: q.data.q, university: q.data.university, include_expired: !q.data.upcoming, limit: q.data.limit }, ctx.today);
      return json({ total: r.total, today: ctx.today, results: r.results, citations: r.results.map(opportunityCitation) });
    },

    async resumeParse(req: Request): Promise<Response> {
      if (req.method !== "POST") return error("method_not_allowed", "Use POST");
      const block = limited(chatLimiter, req);
      if (block) return block;
      const body = await readJson(req, 3_000_000);
      if (!body.ok) return body.res;
      const p = resumeParseSchema.safeParse(body.body);
      if (!p.success) return error("bad_request", zodMessage(p.error));
      let text = p.data.text ?? "";
      if (p.data.pdf_base64) {
        const bytes = Uint8Array.from(atob(p.data.pdf_base64.replace(/^data:.*?;base64,/, "")), (c) => c.charCodeAt(0));
        if (bytes.length > 2_000_000) return error("payload_too_large", "PDF must be under 2 MB");
        if (String.fromCharCode(...bytes.slice(0, 5)) !== "%PDF-") return error("bad_request", "pdf_base64 is not a PDF file");
        try {
          text = await pdfToText(bytes);
        } catch {
          return error("bad_request", "Could not read text from that PDF. Try exporting it again, or paste the text.");
        }
      }
      if (text.trim().length < 40) return error("bad_request", "Not enough text to read a resume from. Scanned PDFs need OCR first.");
      // The raw text is used for this response only and is never stored or logged.
      return json({ profile: parseResumeText(text, opts.now?.() ?? new Date()), stored: false });
    },

    async chat(req: Request): Promise<Response> {
      if (req.method !== "POST") return error("method_not_allowed", "Use POST");
      const rl = chatLimiter.check(clientIp(req));
      if (!rl.ok) return error("rate_limited", `Too many requests. Try again in ${rl.retryAfter}s.`, { "retry-after": String(rl.retryAfter) });
      const remaining = rl.remaining;
      const body = await readJson(req, 200_000);
      if (!body.ok) return body.res;
      const p = chatRequestSchema.safeParse(body.body);
      if (!p.success) return error("bad_request", zodMessage(p.error));
      if (p.data.messages.at(-1)?.role !== "user") return error("bad_request", "messages: the last message must come from the user");
      const profile = p.data.profile as ChatProfile | undefined;
      const ctx = makeContext(today(p.data.today), {
        international: profile?.international, state: profile?.state, resume: profile?.resume, school: profile?.school,
      });
      let events: AsyncGenerator<ChatEvent>;
      if (llmEnabled) {
        const { id: modelId } = await resolveModel();
        const model = opts.model ?? createGroq({ apiKey: env.GROQ_API_KEY })(modelId);
        events = streamLlmAgent(ctx, p.data.messages, profile, { model, modelId });
      } else {
        events = streamDemoAgent(ctx, p.data.messages, profile, { tokenDelayMs: opts.tokenDelayMs ?? 12 },
          DEMO_NOTICE);
      }
      return sseStream(events, req.signal, { "x-ratelimit-remaining": String(remaining) });
    },
  };
}

let shared: ReturnType<typeof createHandlers> | null = null;
export function handlers() {
  shared ??= createHandlers();
  return shared;
}
