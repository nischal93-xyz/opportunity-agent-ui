import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createHandlers } from "../../src/server/handlers.ts";
import type { ChatEvent } from "../../src/core/agent/events.ts";

const now = () => new Date("2026-12-21T15:00:00Z");
const api = () => createHandlers({ env: {}, now, tokenDelayMs: 0 });
const get = (path: string, ip = "1.1.1.1") => new Request(`http://localhost${path}`, { headers: { "x-forwarded-for": ip } });
const post = (path: string, body: unknown, ip = "1.1.1.1") =>
  new Request(`http://localhost${path}`, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", "x-forwarded-for": ip } });

async function readSse(res: Response): Promise<ChatEvent[]> {
  const text = await res.text();
  return text.split("\n\n").filter((b) => b.startsWith("data: ")).map((b) => JSON.parse(b.slice(6)));
}

describe("GET /api/health", () => {
  it("reports demo mode and dataset sizes without a key", async () => {
    const r = await api().health();
    const b = await r.json();
    expect(b).toMatchObject({ ok: true, mode: "demo", model: null, universities: 1385, today: "2026-12-21" });
    expect(b.opportunities).toBeGreaterThanOrEqual(20);
  });
  const models = (ids: string[]) => (async () => new Response(JSON.stringify({ data: ids.map((id) => ({ id, active: true })) }))) as unknown as typeof fetch;
  it("reports llm mode when a key is set", async () => {
    const h = createHandlers({ env: { GROQ_API_KEY: "x" }, now, fetch: models(["llama-3.3-70b-versatile", "openai/gpt-oss-120b"]) });
    const b = await (await h.health()).json();
    expect(b).toMatchObject({ mode: "llm", model: "llama-3.3-70b-versatile" });
  });
  it("switches to an available model when the configured one isn't accessible to the key", async () => {
    const h = createHandlers({ env: { GROQ_API_KEY: "x" }, now, fetch: models(["openai/gpt-oss-20b", "openai/gpt-oss-120b", "whisper-large-v3"]) });
    const b = await (await h.health()).json();
    expect(b).toMatchObject({ mode: "llm", model: "openai/gpt-oss-120b" });
    expect(b.models_available).toContain("openai/gpt-oss-20b");
  });
  it("keeps the configured model if the model list can't be fetched", async () => {
    const down = (async () => new Response("nope", { status: 500 })) as unknown as typeof fetch;
    const b = await (await createHandlers({ env: { GROQ_API_KEY: "x", GROQ_MODEL: "openai/gpt-oss-20b" }, now, fetch: down }).health()).json();
    expect(b).toMatchObject({ mode: "llm", model: "openai/gpt-oss-20b" });
  });
});

describe("GET /api/universities", () => {
  it("filters by state and tuition", async () => {
    const b = await api().universities(get("/api/universities?state=oh&max_tuition=15000&limit=50")).json();
    expect(b.total).toBeGreaterThan(0);
    for (const u of b.results) {
      expect(u.state).toBe("OH");
      expect(u.tuition_out_state).toBeLessThanOrEqual(15000);
    }
    expect(b.citations[0].source_url).toMatch(/collegescorecard\.ed\.gov/);
  });
  it("finds by name quickly", async () => {
    const b = await api().universities(get("/api/universities?q=toledo")).json();
    expect(b.results[0].name).toBe("University of Toledo");
    expect(b.took_ms).toBeLessThan(50);
  });
  it("returns the error envelope on bad input", async () => {
    const r = api().universities(get("/api/universities?limit=1000"));
    expect(r.status).toBe(400);
    expect(await r.json()).toMatchObject({ error: { code: "bad_request" } });
  });
});

describe("GET /api/opportunities", () => {
  it("upcoming=true only returns open records with deadlines", async () => {
    const b = await api().opportunities(get("/api/opportunities?upcoming=true")).json();
    expect(b.total).toBeGreaterThan(5);
    for (const o of b.results) {
      expect(["open", "closing_soon"]).toContain(o.status);
      expect(o.deadline >= "2026-12-21").toBe(true);
    }
  });
  it("filters by type and includes expired records when not upcoming", async () => {
    const b = await api().opportunities(get("/api/opportunities?type=scholarship&limit=100")).json();
    expect(b.results.every((o: { type: string }) => o.type === "scholarship")).toBe(true);
    expect(b.results.some((o: { status: string }) => o.status === "expired")).toBe(true);
  });
  it("rejects an unknown type", async () => {
    expect(api().opportunities(get("/api/opportunities?type=lottery")).status).toBe(400);
  });
});

describe("POST /api/resume/parse", () => {
  it("parses a synthetic PDF resume", async () => {
    const pdf = readFileSync("tests/fixtures/resume.synthetic.pdf").toString("base64");
    const r = await api().resumeParse(post("/api/resume/parse", { pdf_base64: pdf }));
    expect(r.status).toBe(200);
    const b = await r.json();
    expect(b.stored).toBe(false);
    expect(b.profile).toMatchObject({ major_cip: "11", gpa: 3.6, grad_year: 2029, international: true, first_gen: true });
    expect(b.profile.skills).toEqual(expect.arrayContaining(["python", "java", "sql", "react", "git"]));
  });
  it("parses plain text", async () => {
    const b = await (await api().resumeParse(post("/api/resume/parse", { text: "Jordan Lee\nB.S. Mechanical Engineering, Class of 2028\nGPA 3.2\nResearch assistant in a robotics lab. Skills: MATLAB, SolidWorks" }))).json();
    expect(b.profile).toMatchObject({ major_cip: "14", gpa: 3.2, grad_year: 2028 });
    expect(b.profile.experience.research).toBe(true);
  });
  it("rejects a non-PDF and an empty body", async () => {
    expect((await api().resumeParse(post("/api/resume/parse", { pdf_base64: btoa("hello world, not a pdf") }))).status).toBe(400);
    expect((await api().resumeParse(post("/api/resume/parse", {}))).status).toBe(400);
  });
});

describe("POST /api/chat", () => {
  it("uses the browser's local date for days left, within one day of the server", async () => {
    // Server clock: Dec 22, 03:30 UTC = Dec 21, 22:30 in New York.
    const late = () => new Date("2026-12-22T03:30:00Z");
    const h = createHandlers({ env: {}, now: late, tokenDelayMs: 0 });
    const ask = (today?: string) =>
      h.chat(post("/api/chat", { messages: [{ role: "user", content: "Gilman scholarship deadline" }], ...(today ? { today } : {}) }))
        .then(readSse)
        .then((ev) => ev.filter((e) => e.type === "token").map((e) => (e as { text: string }).text).join(""));
    expect(await ask("2026-12-21")).toMatch(/January 5, 2027 \(15 days left\)/);
    expect(await ask("2026-12-22")).toMatch(/January 5, 2027 \(14 days left\)/);
    // A date more than a day off is ignored; the fallback zone (New York) is used.
    expect(await ask("2027-03-01")).toMatch(/January 5, 2027 \(15 days left\)/);
    expect(await ask()).toMatch(/January 5, 2027 \(15 days left\)/);
  });

  it("reports the remaining per-minute quota", async () => {
    const r = await api().chat(post("/api/chat", { messages: [{ role: "user", content: "hi" }] }));
    expect(Number(r.headers.get("x-ratelimit-remaining"))).toBeGreaterThanOrEqual(0);
    await readSse(r);
  });

  it("streams meta, tool, citations, tokens, verify and done", async () => {
    const r = await api().chat(post("/api/chat", { messages: [{ role: "user", content: "Compare UToledo and OSU for CS tuition" }] }));
    expect(r.headers.get("content-type")).toMatch(/text\/event-stream/);
    const ev = await readSse(r);
    expect(ev.map((e) => e.type)).toEqual(expect.arrayContaining(["meta", "tool", "citations", "token", "verify", "done"]));
    expect(ev[0]).toMatchObject({ type: "meta", mode: "demo" });
    expect((ev[0] as { notice: string }).notice).toMatch(/no model key is set/);
    const text = ev.filter((e) => e.type === "token").map((e) => (e as { text: string }).text).join("");
    expect(text).toContain("[[U206084]]");
    expect(ev.find((e) => e.type === "verify")).toMatchObject({ ok: true });
    expect(ev.at(-1)).toEqual({ type: "done" });
  });

  it("validates input with the error envelope", async () => {
    const r = await api().chat(post("/api/chat", { messages: [] }));
    expect(r.status).toBe(400);
    expect((await r.json()).error.code).toBe("bad_request");
    const r2 = await api().chat(new Request("http://localhost/api/chat", { method: "POST", body: "{not json" }));
    expect(r2.status).toBe(400);
    const r3 = await api().chat(post("/api/chat", { messages: [{ role: "assistant", content: "hi" }] }));
    expect(r3.status).toBe(400);
  });

  it("rate limits per IP", async () => {
    const h = createHandlers({ env: { CHAT_RATE_LIMIT: "2" }, now, tokenDelayMs: 0 });
    const body = { messages: [{ role: "user", content: "hi" }] };
    expect((await h.chat(post("/api/chat", body, "9.9.9.9"))).status).toBe(200);
    expect((await h.chat(post("/api/chat", body, "9.9.9.9"))).status).toBe(200);
    const blocked = await h.chat(post("/api/chat", body, "9.9.9.9"));
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBeTruthy();
    expect((await h.chat(post("/api/chat", body, "8.8.8.8"))).status).toBe(200);
  });
});

describe("end-to-end over HTTP", () => {
  it("streams SSE chunks through a real server before the answer is complete", async () => {
    const { createServer } = await import("node:http");
    const { apiMiddleware } = await import("../../src/server/node-adapter.ts");
    const h = createHandlers({ env: {}, now, tokenDelayMs: 5 });
    const mw = apiMiddleware(() => h);
    const server = createServer((req, res) => mw(req, res, () => { res.statusCode = 404; res.end(); }));
    await new Promise<void>((r) => server.listen(0, r));
    const port = (server.address() as { port: number }).port;
    try {
      const health = await (await fetch(`http://127.0.0.1:${port}/api/health`)).json();
      expect(health.ok).toBe(true);
      const res = await fetch(`http://127.0.0.1:${port}/api/chat`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: [{ role: "user", content: "Tell me about the University of Toledo" }] }),
      });
      const reader = res.body!.getReader();
      let reads = 0;
      let all = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        reads++;
        all += new TextDecoder().decode(value);
      }
      expect(reads).toBeGreaterThan(5);
      expect(all).toContain('"type":"done"');
      const missing = await fetch(`http://127.0.0.1:${port}/api/nope`);
      expect(missing.status).toBe(404);
      expect((await missing.json()).error.code).toBe("not_found");
    } finally {
      server.close();
    }
  });
});

describe("SSE transport", () => {
  it("sends heartbeats while waiting and stops pulling when the client goes away", async () => {
    const { sseStream } = await import("../../src/server/http.ts");
    let produced = 0;
    async function* slow() {
      for (;;) {
        await new Promise((r) => setTimeout(r, 30));
        produced++;
        yield { type: "token", text: "x" };
      }
    }
    const ctrl = new AbortController();
    const res = sseStream(slow(), ctrl.signal, {}, 10);
    const reader = res.body!.getReader();
    const dec = new TextDecoder();
    let seen = "";
    while (!seen.includes("data: ")) seen += dec.decode((await reader.read()).value);
    expect(seen).toContain(": ping");
    ctrl.abort();
    await reader.cancel();
    const after = produced;
    await new Promise((r) => setTimeout(r, 100));
    expect(produced - after).toBeLessThanOrEqual(1);
  });
});
