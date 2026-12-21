import { streamDemoAgent } from "../../core/agent/demo-agent.ts";
import type { ChatEvent, ChatProfile, ChatTurn } from "../../core/agent/events.ts";
import { isoToday, OpportunityIndex } from "../../core/opportunities.ts";
import type { OpportunityDataset, UniversityDataset } from "../../core/types.ts";
import { UniversityIndex } from "../../core/universities.ts";

export interface LocalData {
  unis: UniversityIndex;
  opps: OpportunityIndex;
}

let local: Promise<LocalData> | null = null;

/** The same snapshot the server uses, loaded as a lazy chunk (about 230 KB gzipped). */
export function loadLocal(): Promise<LocalData> {
  local ??= Promise.all([
    import("../../data/universities.json"),
    import("../../data/opportunities.json"),
  ]).then(([u, o]) => ({
    unis: new UniversityIndex(u.default as UniversityDataset),
    opps: new OpportunityIndex(o.default as OpportunityDataset),
  }));
  return local;
}

export type Backend =
  | { kind: "api"; mode: "llm" | "demo"; model: string | null }
  | { kind: "local" };

const apiUrl = (path: string) => `${import.meta.env.BASE_URL}api/${path}`;

export async function detectBackend(timeoutMs = 2500): Promise<Backend> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    const r = await fetch(apiUrl("health"), { signal: ctrl.signal });
    clearTimeout(t);
    if (!r.ok || !(r.headers.get("content-type") ?? "").includes("json")) return { kind: "local" };
    const b = await r.json();
    return { kind: "api", mode: b.mode === "llm" ? "llm" : "demo", model: b.model ?? null };
  } catch {
    return { kind: "local" };
  }
}

async function* parseSse(res: Response, signal: AbortSignal): AsyncGenerator<ChatEvent> {
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let buf = "";
  while (!signal.aborted) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const block = buf.slice(0, i);
      buf = buf.slice(i + 2);
      if (block.startsWith("data: ")) yield JSON.parse(block.slice(6)) as ChatEvent;
    }
  }
}

async function* localStream(messages: ChatTurn[], profile: ChatProfile | undefined, notice?: string): AsyncGenerator<ChatEvent> {
  const d = await loadLocal();
  yield* streamDemoAgent(
    { ...d, today: isoToday(), profile: { international: profile?.international, state: profile?.state, resume: profile?.resume, school: profile?.school } },
    messages, profile, { tokenDelayMs: 14 }, notice,
  );
}

export async function* chatStream(
  backend: Backend, messages: ChatTurn[], profile: ChatProfile | undefined, signal: AbortSignal,
): AsyncGenerator<ChatEvent> {
  if (backend.kind === "local") {
    yield* localStream(messages, profile, "Running in your browser: answers come from the built-in grounded search over the same verified data.");
    return;
  }
  let res: Response;
  try {
    res = await fetch(apiUrl("chat"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ messages, profile }),
      signal,
    });
  } catch (e) {
    if (signal.aborted) return;
    void e;
    yield* localStream(messages, profile, "The server didn't answer, so this reply was built in your browser from the same verified data.");
    return;
  }
  if (res.status === 429) {
    yield* localStream(messages, profile, "You're sending messages quickly, so this reply was built in your browser from the same verified data.");
    return;
  }
  if (!res.ok || !(res.headers.get("content-type") ?? "").includes("event-stream")) {
    let msg = `Request failed (${res.status}).`;
    try {
      msg = (await res.json()).error?.message ?? msg;
    } catch {
      /* not json */
    }
    if (res.status >= 500 || res.status === 404) {
      yield* localStream(messages, profile, "The server had a problem, so this reply was built in your browser from the same verified data.");
      return;
    }
    yield { type: "error", code: "http", message: msg };
    return;
  }
  yield* parseSse(res, signal);
}

export async function parseResumeFile(file: File, backend: Backend): Promise<import("../../core/resume.ts").ResumeProfile> {
  const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
  if (file.size > 2_000_000) throw new Error("That file is over 2 MB. Try a smaller PDF or a .txt file.");
  if (!isPdf && !/\.(txt|md)$/i.test(file.name) && !file.type.startsWith("text/")) {
    throw new Error("Please upload a PDF or a .txt file. Word files: use Save as PDF first.");
  }
  if (backend.kind === "api") {
    const body = isPdf ? { pdf_base64: await toBase64(file) } : { text: await file.text() };
    const r = await fetch(apiUrl("resume/parse"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const b = await r.json();
    if (!r.ok) throw new Error(b.error?.message ?? "Could not read that resume.");
    return b.profile;
  }
  const { parseResumeText } = await import("../../core/resume.ts");
  let text: string;
  if (isPdf) {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
    const out = await extractText(pdf, { mergePages: true });
    text = Array.isArray(out.text) ? out.text.join("\n") : out.text;
  } else {
    text = await file.text();
  }
  if (text.trim().length < 40) throw new Error("I couldn't read text from that file. Scanned PDFs need OCR first.");
  return parseResumeText(text);
}

function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).replace(/^data:.*?;base64,/, ""));
    r.onerror = () => reject(new Error("Could not read the file"));
    r.readAsDataURL(file);
  });
}
