import type { IncomingMessage, ServerResponse } from "node:http";
import { error } from "./http.ts";
import type { createHandlers } from "./handlers.ts";

type Handlers = ReturnType<typeof createHandlers>;

/** Route table shared by the Vite dev/preview middleware and tests. Mirrors the api/ folder. */
export function route(h: Handlers, req: Request): Promise<Response> | Response {
  const path = new URL(req.url).pathname.replace(/\/+$/, "");
  const m = req.method;
  if (path === "/api/health" && m === "GET") return h.health();
  if (path === "/api/universities" && m === "GET") return h.universities(req);
  if (path === "/api/opportunities" && m === "GET") return h.opportunities(req);
  if (path === "/api/chat") return m === "POST" ? h.chat(req) : error("method_not_allowed", "Use POST");
  if (path === "/api/resume/parse") return m === "POST" ? h.resumeParse(req) : error("method_not_allowed", "Use POST");
  return error("not_found", `No route for ${m} ${path}`);
}

export async function toRequest(req: IncomingMessage): Promise<Request> {
  const chunks: Buffer[] = [];
  if (req.method !== "GET" && req.method !== "HEAD") for await (const c of req) chunks.push(c as Buffer);
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v);
  const ac = new AbortController();
  req.on("close", () => ac.abort());
  return new Request(`http://${req.headers.host ?? "localhost"}${req.url}`, {
    method: req.method,
    headers,
    body: chunks.length ? Buffer.concat(chunks) : undefined,
    signal: ac.signal,
  });
}

export async function send(res: ServerResponse, r: Response) {
  res.statusCode = r.status;
  r.headers.forEach((v, k) => res.setHeader(k, v));
  if (!r.body) return res.end();
  const reader = r.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    res.write(value);
  }
  res.end();
}

export function apiMiddleware(getHandlers: () => Promise<Handlers> | Handlers) {
  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    if (!req.url?.startsWith("/api/")) return next();
    try {
      const h = await getHandlers();
      await send(res, await route(h, await toRequest(req)));
    } catch (e) {
      console.error(e);
      await send(res, error("internal", "Internal error"));
    }
  };
}
