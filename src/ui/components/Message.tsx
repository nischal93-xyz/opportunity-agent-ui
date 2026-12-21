import { AlertTriangle, Check, Copy, Info, RotateCcw, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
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
      <div className="flex justify-end" data-testid="user-message">
        <div className="max-w-[85%] rounded-2xl bg-muted px-4 py-2.5 text-[0.9375rem] leading-relaxed whitespace-pre-wrap">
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
    <div className="group/msg min-w-0" data-testid="assistant-message">
      {tools.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {tools.map((t) => <Badge key={t} variant="secondary" className="font-normal text-muted-foreground">{t}</Badge>)}
        </div>
      )}
      {m.notice && (
        <Alert className="mb-3" data-testid="mode-notice">
          <Info />
          <AlertDescription className="text-xs">{m.notice}</AlertDescription>
        </Alert>
      )}
      {m.error ? (
        <Alert variant="destructive">
          <AlertTriangle />
          <AlertDescription>{m.error}</AlertDescription>
        </Alert>
      ) : streaming && !m.content ? (
        <div className="space-y-2 pt-1" aria-label="Thinking" role="status">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      ) : (
        <Markdown text={m.content} citations={m.citations ?? []} onCite={onCite} streaming={streaming} />
      )}
      {!streaming && !m.error && m.content && (
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted-foreground">
          {m.verify && (!m.verify.ok || facts > 0 || m.verify.checked.citations > 0) && (
            m.verify.ok ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Badge variant="outline" className="gap-1 font-normal text-muted-foreground" data-testid="verify-ok" tabIndex={0}>
                    <ShieldCheck className="text-success" />
                    {facts ? `${facts} ${facts === 1 ? "fact" : "facts"} checked against sources` : "Grounded answer"}
                  </Badge>
                </TooltipTrigger>
                <TooltipContent className="max-w-64">Every date, dollar amount and percentage in this answer was matched to a cited record.</TooltipContent>
              </Tooltip>
            ) : (
              <details className="text-warning" data-testid="verify-warn">
                <summary className="inline-flex cursor-pointer items-center gap-1.5">
                  <AlertTriangle className="size-3.5" /> {m.verify.issues.length} {m.verify.issues.length === 1 ? "claim" : "claims"} not found in the sources
                </summary>
                <ul className="mt-1 list-disc pl-5">{[...new Set(m.verify.issues)].filter(Boolean).map((x, i) => <li key={i} className="text-muted-foreground">{x}</li>)}</ul>
              </details>
            )
          )}
          {m.mode && <span>{m.mode === "llm" ? `AI · ${m.model ?? "Groq"}` : "Grounded search"}</span>}
          <span className="ml-auto flex items-center gap-0.5 sm:opacity-0 sm:transition-opacity sm:group-hover/msg:opacity-100 sm:focus-within:opacity-100">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon-sm" onClick={copy} aria-label="Copy answer">{copied ? <Check /> : <Copy />}</Button>
              </TooltipTrigger>
              <TooltipContent>{copied ? "Copied" : "Copy"}</TooltipContent>
            </Tooltip>
            {isLast && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="ghost" size="icon-sm" onClick={onRegenerate} aria-label="Regenerate answer"><RotateCcw /></Button>
                </TooltipTrigger>
                <TooltipContent>Regenerate</TooltipContent>
              </Tooltip>
            )}
          </span>
        </div>
      )}
    </div>
  );
}
