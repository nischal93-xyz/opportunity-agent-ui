import { Agent } from "@mastra/core/agent";
import { createTool } from "@mastra/core/tools";
import type { Citation } from "../citations.ts";
import { runTool, toolDescriptions, toolSchemas, type ToolContext, type ToolName } from "../tools.ts";
import { runDemoAgent, streamDemoAgent } from "./demo-agent.ts";
import type { ChatEvent, ChatProfile, ChatTurn } from "./events.ts";
import { systemPrompt } from "./prompt.ts";
import { verifyAnswer } from "./verify.ts";

/** Any AI SDK language model (Groq in production, a mock in tests). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyModel = any;

export interface LlmAgentOptions {
  model: AnyModel;
  modelId: string;
  maxSteps?: number;
}

function buildTools(ctx: ToolContext, sink: Map<string, Citation>) {
  const make = (name: ToolName) =>
    createTool({
      id: name,
      description: toolDescriptions[name],
      inputSchema: toolSchemas[name],
      execute: async (input: unknown) => {
        const out = runTool(ctx, name, input);
        for (const c of out.citations) sink.set(c.id, c);
        return out.result;
      },
    });
  return {
    search_universities: make("search_universities"),
    get_university: make("get_university"),
    compare_universities: make("compare_universities"),
    search_opportunities: make("search_opportunities"),
    match_resume_to_opportunities: make("match_resume_to_opportunities"),
  };
}

/** Short, secret-free description of a model error for logs and the meta event. */
export function describeError(err: unknown): string {
  const e = err as { statusCode?: number; status?: number; name?: string; message?: string; responseBody?: string; cause?: unknown };
  const status = e?.statusCode ?? e?.status;
  let msg = e?.message ?? String(err);
  if (e?.responseBody) msg += ` | ${e.responseBody}`;
  else if (e?.cause && (e.cause as { message?: string }).message) msg += ` | cause: ${(e.cause as { message?: string }).message}`;
  msg = msg.replace(/gsk_[A-Za-z0-9]+/g, "gsk_***").replace(/\s+/g, " ").slice(0, 300);
  return `${status ? `${status} ` : ""}${e?.name ?? "Error"}: ${msg}`;
}

/**
 * Mastra agent on Groq. Before the model runs, the deterministic planner retrieves the
 * records the question obviously needs and puts them in the prompt, so the model always has
 * grounded data even if it skips a tool call. Every answer goes through the verifier.
 */
export async function* streamLlmAgent(
  ctx: ToolContext, messages: ChatTurn[], profile: ChatProfile | undefined, opts: LlmAgentOptions,
): AsyncGenerator<ChatEvent> {
  const citations = new Map<string, Citation>();
  const last = messages[messages.length - 1]?.content ?? "";
  const pre = runDemoAgent(ctx, messages, profile);
  if (pre.intent === "off_topic") {
    // Creative or unrelated asks get the fixed, polite redirect; the model is never asked.
    yield* streamDemoAgent(ctx, messages, profile);
    return;
  }
  for (const c of pre.citations) citations.set(c.id, c);
  const retrieved = pre.tools.map((t) => ({ tool: t.name, args: t.args, result: runTool(ctx, t.name, t.args).result }));

  const todo = pre.checklist.length ? `\nTHIS TURN'S CHECKLIST (cover every line, in order):\n${pre.checklist.map((c) => `- ${c}`).join("\n")}\n` : "";
  const instructions = `${systemPrompt(ctx, profile)}${todo}\nRETRIEVED (already fetched for this turn):\n${JSON.stringify(retrieved).slice(0, 24_000)}`;
  const makeAgent = (withTools: boolean) =>
    new Agent({
      id: "opportunity-agent",
      name: "OpportunityAgent",
      instructions: withTools ? instructions : `${instructions}\nTools are unavailable for this reply: answer only from RETRIEVED.`,
      model: opts.model,
      tools: withTools ? buildTools(ctx, citations) : {},
    });

  let text = "";
  let started = false;
  // A malformed tool call (Groq rejects it with "tool call validation failed") gets one retry
  // without tools: the planner already retrieved what the question needs.
  for (const withTools of [true, false]) {
    try {
      const stream = await makeAgent(withTools).stream(
        messages.map((m) => ({ role: m.role, content: m.content })),
        { maxSteps: opts.maxSteps ?? 4 },
      );
      for await (const chunk of stream.fullStream as AsyncIterable<{ type: string; payload?: Record<string, unknown> }>) {
        if (chunk.type === "error") throw chunk.payload?.error ?? new Error("model stream error");
        const meaningful = chunk.type === "tool-call" || chunk.type === "tool-result" || chunk.type === "text-delta";
        if (!started && meaningful) {
          started = true;
          yield { type: "meta", mode: "llm", model: opts.modelId };
          for (const t of pre.tools) yield { type: "tool", name: t.name, args: t.args };
          yield { type: "citations", citations: [...citations.values()] };
        }
        if (chunk.type === "tool-call") {
          yield { type: "tool", name: String(chunk.payload?.toolName), args: chunk.payload?.args ?? chunk.payload?.input };
        } else if (chunk.type === "tool-result") {
          yield { type: "citations", citations: [...citations.values()] };
        } else if (chunk.type === "text-delta") {
          const t = String(chunk.payload?.text ?? "");
          text += t;
          if (t) yield { type: "token", text: t };
        }
      }
      if (!text) throw new Error("model returned no text");
      break;
    } catch (err) {
      if (!text && withTools && /tool call validation|tool_use_failed|failed to call a function|returned no text/i.test(describeError(err))) {
        console.error(`[llm-agent] retrying without tools: ${describeError(err)}`);
        continue;
      }
      if (!text) {
        // Nothing streamed yet: answer from the demo agent instead of failing.
        const status = (err as { statusCode?: number })?.statusCode;
        const notice = status === 429
          ? "Grounded search: the AI model is busy (rate limited) right now, so this answer was assembled straight from the verified records. The facts and sources are the same."
          : "Grounded search: the AI model didn't respond, so this answer was assembled straight from the verified records. The facts and sources are the same.";
        const reason = describeError(err);
        console.error(`[llm-agent] falling back to grounded search: ${reason}`);
        if (started) {
          // The meta event already went out as "llm": stream the grounded answer under it.
          const run = runDemoAgent(ctx, messages, profile);
          yield { type: "citations", citations: run.citations };
          yield { type: "token", text: run.answer };
          const v = verifyAnswer(run.answer, run.citations, ctx.today, last);
          yield { type: "verify", ok: v.ok, issues: v.issues, checked: v.checked };
          yield { type: "done" };
          return;
        }
        for await (const e of streamDemoAgent(ctx, messages, profile, {}, notice)) {
          yield e.type === "meta" ? { ...e, reason } : e;
        }
        return;
      }
      yield { type: "error", code: "model_error", message: "The answer was cut off. Try again." };
      break;
    }
  }
  const v = verifyAnswer(text, [...citations.values()], ctx.today, last);
  yield { type: "verify", ok: v.ok, issues: v.issues, checked: v.checked };
  yield { type: "done" };
}
