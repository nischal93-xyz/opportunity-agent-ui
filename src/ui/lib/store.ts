import type { Citation } from "../../core/citations.ts";
import type { ChatProfile } from "../../core/agent/events.ts";

export interface UiMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: Citation[];
  tools?: { name: string; args: unknown }[];
  verify?: { ok: boolean; issues: string[]; checked: { dates: number; money: number; percents: number; citations: number } };
  mode?: "llm" | "demo";
  model?: string;
  notice?: string;
  error?: string;
}

export interface Conversation {
  id: string;
  title: string;
  messages: UiMessage[];
  updatedAt: number;
}

const KEY = "oa-conversations-v2";
const PROFILE_KEY = "oa-profile-v2";
const RESUME_KEY = "oa-resume-session";

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export function loadConversations(): Conversation[] {
  try {
    const raw = localStorage.getItem(KEY);
    const list = raw ? (JSON.parse(raw) as Conversation[]) : [];
    return Array.isArray(list) ? list.filter((c) => c && Array.isArray(c.messages)) : [];
  } catch {
    return [];
  }
}

export function saveConversations(list: Conversation[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, 50)));
  } catch {
    /* storage full or blocked */
  }
}

export function titleFrom(text: string): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > 48 ? `${t.slice(0, 46)}…` : t || "New chat";
}

/** Profile (name, state, international) persists; the parsed resume only lives for the session. */
export function loadProfile(): ChatProfile {
  try {
    const p = JSON.parse(localStorage.getItem(PROFILE_KEY) ?? "{}") as ChatProfile;
    const r = sessionStorage.getItem(RESUME_KEY);
    return r ? { ...p, resume: JSON.parse(r) } : p;
  } catch {
    return {};
  }
}

export function saveProfile(p: ChatProfile) {
  const { resume, ...rest } = p;
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(rest));
    if (resume) sessionStorage.setItem(RESUME_KEY, JSON.stringify(resume));
    else sessionStorage.removeItem(RESUME_KEY);
  } catch {
    /* ignore */
  }
}
