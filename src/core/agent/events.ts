import type { Citation } from "../citations.ts";
import type { VerifyResult } from "./verify.ts";

export type ChatMode = "llm" | "demo";

export type ChatEvent =
  | { type: "meta"; mode: ChatMode; model?: string; notice?: string; /** Why the AI model was skipped (status + short message, secrets removed). */ reason?: string }
  | { type: "tool"; name: string; args: unknown }
  | { type: "citations"; citations: Citation[] }
  | { type: "token"; text: string }
  | { type: "verify"; ok: boolean; issues: string[]; checked: VerifyResult["checked"] }
  | { type: "done" }
  | { type: "error"; code: string; message: string };

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export interface ChatProfile {
  name?: string;
  major?: string;
  state?: string;
  international?: boolean;
  first_gen?: boolean;
  school?: string;
  resume?: import("../resume.ts").ResumeProfile;
}

/** Split text into small chunks the way a token stream would arrive. */
export function* chunkText(text: string): Generator<string> {
  const parts = text.match(/\s*\S+|\s+$/g) ?? [text];
  let buf = "";
  for (const p of parts) {
    buf += p;
    if (buf.length >= 6 || p.includes("\n")) {
      yield buf;
      buf = "";
    }
  }
  if (buf) yield buf;
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
