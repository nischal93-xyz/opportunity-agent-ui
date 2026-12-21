export type ErrorCode = "bad_request" | "not_found" | "rate_limited" | "payload_too_large" | "method_not_allowed" | "internal";

const STATUS: Record<ErrorCode, number> = {
  bad_request: 400, not_found: 404, rate_limited: 429, payload_too_large: 413, method_not_allowed: 405, internal: 500,
};

const BASE_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "x-content-type-options": "nosniff",
  "cache-control": "no-store",
};

export function json(data: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(data), { ...init, headers: { ...BASE_HEADERS, ...(init.headers ?? {}) } });
}

/** The one error envelope every route uses: `{ error: { code, message } }`. */
export function error(code: ErrorCode, message: string, headers: Record<string, string> = {}): Response {
  return json({ error: { code, message } }, { status: STATUS[code], headers });
}

export function clientIp(req: Request): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "local"
  );
}

/**
 * Fixed-window rate limiter kept in memory. On Vercel each warm instance has its own
 * window, so this is a best-effort guard against bursts, not a global quota.
 */
export class RateLimiter {
  private hits = new Map<string, { start: number; count: number }>();
  private limit: number;
  private windowMs: number;
  private now: () => number;
  constructor(limit: number, windowMs: number, now: () => number = Date.now) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.now = now;
  }

  check(key: string): { ok: boolean; retryAfter: number; remaining: number } {
    const t = this.now();
    const h = this.hits.get(key);
    if (!h || t - h.start >= this.windowMs) {
      this.hits.set(key, { start: t, count: 1 });
      if (this.hits.size > 5000) this.sweep(t);
      return { ok: true, retryAfter: 0, remaining: this.limit - 1 };
    }
    h.count++;
    const ok = h.count <= this.limit;
    return { ok, retryAfter: ok ? 0 : Math.ceil((h.start + this.windowMs - t) / 1000), remaining: Math.max(0, this.limit - h.count) };
  }

  private sweep(t: number) {
    for (const [k, v] of this.hits) if (t - v.start >= this.windowMs) this.hits.delete(k);
  }
}

export async function readJson(req: Request, maxBytes: number): Promise<{ ok: true; body: unknown } | { ok: false; res: Response }> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > maxBytes) return { ok: false, res: error("payload_too_large", `Body must be under ${Math.round(maxBytes / 1024)} KB`) };
  const text = await req.text();
  if (text.length > maxBytes) return { ok: false, res: error("payload_too_large", `Body must be under ${Math.round(maxBytes / 1024)} KB`) };
  try {
    return { ok: true, body: JSON.parse(text || "{}") };
  } catch {
    return { ok: false, res: error("bad_request", "Body must be valid JSON") };
  }
}

/**
 * Server-sent events from an async iterable. Sends a comment heartbeat every 15s so
 * proxies keep the connection open, stops pulling events when the client disconnects,
 * and turns a thrown error into a final `error` event instead of a broken stream.
 */
export function sseStream(events: AsyncIterable<unknown>, signal?: AbortSignal, headers: Record<string, string> = {}, heartbeatMs = 15_000): Response {
  const enc = new TextEncoder();
  const it = events[Symbol.asyncIterator]();
  let beat: ReturnType<typeof setInterval> | undefined;
  let closed = false;
  const stop = () => {
    closed = true;
    if (beat) clearInterval(beat);
    void it.return?.();
  };
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      beat = setInterval(() => {
        if (!closed) controller.enqueue(enc.encode(": ping\n\n"));
      }, heartbeatMs);
      signal?.addEventListener("abort", stop, { once: true });
      void (async () => {
        try {
          while (!closed) {
            const { value, done } = await it.next();
            if (done || closed) break;
            controller.enqueue(enc.encode(`data: ${JSON.stringify(value)}\n\n`));
          }
        } catch {
          if (!closed) controller.enqueue(enc.encode(`data: ${JSON.stringify({ type: "error", code: "internal", message: "Something went wrong while answering. Try again." })}\n\n`));
        } finally {
          if (beat) clearInterval(beat);
          if (!closed) {
            closed = true;
            controller.close();
          }
        }
      })();
    },
    cancel() {
      stop();
    },
  });
  return new Response(body, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
      ...headers,
    },
  });
}
