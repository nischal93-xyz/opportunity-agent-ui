import { ArrowUpRight, Info } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { STARTERS } from "../lib/starters.ts";

interface Props {
  onPick: (prompt: string) => void;
  onUpload: () => void;
  stats: { universities: number; opportunities: number } | null;
  name?: string;
  /** A /c/:id link to a chat that isn't saved in this browser. */
  missingChat?: boolean;
}

export default function EmptyState({ onPick, onUpload, stats, name, missingChat }: Props) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-4 py-10 sm:px-6">
      {missingChat && (
        <Alert className="mb-6" data-testid="missing-chat">
          <Info />
          <AlertDescription>That chat isn't saved in this browser. Chats live only on the device where they happened, so start a new one below.</AlertDescription>
        </Alert>
      )}
      <p className="text-sm text-muted-foreground">
        {stats ? `${stats.universities.toLocaleString("en-US")} universities · ${stats.opportunities} verified opportunities` : "Loading the database…"}
      </p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
        {name ? `Hi ${name}. What are you looking for?` : "What are you looking for?"}
      </h1>
      <p className="mt-3 max-w-xl text-[0.9375rem] leading-relaxed text-muted-foreground">
        Ask the way you'd ask a friend who knows the system. Every number and deadline links to the record it came from, and if something isn't in the data, I'll say so.
      </p>
      <div className="mt-8 grid gap-3 sm:grid-cols-2">
        {STARTERS.map((s) => (
          <Card
            key={s.label}
            role="button"
            tabIndex={0}
            data-testid="starter"
            onClick={() => (s.upload ? onUpload() : onPick(s.label))}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (s.upload) onUpload(); else onPick(s.label); } }}
            className="group/starter cursor-pointer gap-0 py-4 shadow-none transition-colors outline-none hover:bg-accent/50 focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <CardHeader className="gap-1 px-4">
              <CardTitle className="flex items-start justify-between gap-3 text-sm font-medium leading-snug">
                {s.label}
                <ArrowUpRight className="size-4 shrink-0 text-muted-foreground transition-colors group-hover/starter:text-foreground" aria-hidden />
              </CardTitle>
              <CardDescription className="text-xs">{s.hint}</CardDescription>
            </CardHeader>
          </Card>
        ))}
      </div>
    </div>
  );
}
