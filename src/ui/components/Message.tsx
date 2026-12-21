import { AlertTriangle, Check, Copy, RotateCcw, ShieldCheck } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { Citation } from "../../core/citations.ts";
import { Markdown } from "../lib/markdown.tsx";
import type { UiMessage } from "../lib/store.ts";

interface Props {
  m: UiMessage;
  streaming: boolean;
  isLast: boolean;
  onCite: (c: Citation) => void;
  onRegenerate: () => void;
}

const TOOL_LABEL: Record<string, string> = {
  search_universities: "Searched universities",
  get_university: "Looked up a university",
  compare_universities: "Compared universities",
  search_opportunities: "Searched opportunities",
  match_resume_to_opportunities: "Matched your resume",
};

export default function Message({ m, streaming, isLast, onCite, onRegenerate }: Props) {
  const [copied, setCopied] = useState(false);
  if (m.role === "user") {
    return (
      <div className="fade-up flex justify-end" data-testid="user-message">
        <div className="max-w-[85%] whitespace-pre-wrap rounded-3xl rounded-br-lg bg-[var(--surface-2)] px-5 py-3 text-[0.95rem] leading-relaxed text-[var(--fg-strong)]">
          {m.content}
        </div>
      </div>
    );
  }
  const facts = m.verify ? m.verify.checked.dates + m.verify.checked.money + m.verify.checked.percents : 0;
  const tools = [...new Set((m.tools ?? []).map((t) => TOOL_LABEL[t.name] ?? t.name))];
  const copy = async () => {
    await navigator.clipboard?.writeText(m.content.replace(/\s?\[\[[^\]]+\]\]/g, ""));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div className="fade-up group flex gap-4" data-testid="assistant-message">
      <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] font-display text-lg italic text-[var(--accent-fg)]" aria-hidden>
        o
      </div>
      <div className="min-w-0 flex-1">
        {tools.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {tools.map((t) => (
              <span key={t} className="font-mono text-[0.65rem] uppercase tracking-[0.14em] text-[var(--faint)]">
                {t}
              </span>
            )).reduce<ReactNode[]>((acc, el, i) => (i ? [...acc, <span key={`s${i}`} className="text-[var(--faint)]">·</span>, el] : [el]), [])}
          </div>
        )}
        {m.notice && (
          <div className="mb-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--muted)]" data-testid="mode-notice">
            {m.notice}
          </div>
        )}
        {m.error ? (
          <p className="flex items-center gap-2 text-sm text-[var(--warn)]"><AlertTriangle size={15} /> {m.error}</p>
        ) : streaming && !m.content ? (
          <div className="space-y-2 pt-1" aria-label="Thinking">
            <div className="skeleton h-3.5 w-3/4" />
            <div className="skeleton h-3.5 w-1/2" />
          </div>
        ) : (
          <Markdown text={m.content} citations={m.citations ?? []} onCite={onCite} streaming={streaming} />
        )}
        {!streaming && !m.error && m.content && (
          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[var(--faint)]">
            {m.verify && (
              m.verify.ok ? (
                <span className="inline-flex items-center gap-1.5" data-testid="verify-ok" title="Every date, dollar amount and percentage in this answer was matched to a cited record.">
                  <ShieldCheck size={13} className="text-[var(--ok)]" />
                  {facts ? `${facts} ${facts === 1 ? "fact" : "facts"} checked against sources` : "Grounded answer"}
                </span>
              ) : (
                <details className="text-[var(--warn)]" data-testid="verify-warn">
                  <summary className="inline-flex cursor-pointer items-center gap-1.5">
                    <AlertTriangle size={13} /> {m.verify.issues.length} {m.verify.issues.length === 1 ? "claim" : "claims"} not found in the sources
                  </summary>
                  <ul className="mt-1 list-disc pl-5">{m.verify.issues.map((x) => <li key={x}>{x}</li>)}</ul>
                </details>
              )
            )}
            {m.mode && <span>{m.mode === "llm" ? `AI · ${m.model ?? "Groq"}` : "Grounded search"}</span>}
            <span className="ml-auto flex items-center gap-1 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100">
              <button onClick={copy} className="rounded-md p-1.5 hover:bg-[var(--surface-2)]" aria-label="Copy answer">
                {copied ? <Check size={14} /> : <Copy size={14} />}
              </button>
              {isLast && (
                <button onClick={onRegenerate} className="rounded-md p-1.5 hover:bg-[var(--surface-2)]" aria-label="Regenerate answer">
                  <RotateCcw size={14} />
                </button>
              )}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
