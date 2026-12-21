import { ArrowUpRight } from "lucide-react";
import { STARTERS } from "../lib/starters.ts";

interface Props {
  onPick: (prompt: string) => void;
  onUpload: () => void;
  stats: { universities: number; opportunities: number } | null;
  name?: string;
  missingChat?: boolean;
}



export default function EmptyState({ onPick, onUpload, stats, name }: Props) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-4 py-10 sm:px-6">
      <div className="label mb-5">{stats ? `${stats.universities.toLocaleString("en-US")} universities · ${stats.opportunities} verified opportunities` : "Loading the database"}</div>
      <h1 className="font-display text-5xl leading-[1.02] tracking-tight text-[var(--fg-strong)] sm:text-6xl">
        {name ? <>Hi {name}. What are you</> : <>What are you</>} <span className="italic text-[var(--muted)]">looking</span> for?
      </h1>
      <p className="mt-4 max-w-xl text-[0.97rem] leading-relaxed text-[var(--muted)]">
        Ask the way you'd ask a friend who knows the system. Every number and deadline links to the record it came from, and if something isn't in the data, I'll say so.
      </p>
      <div className="mt-10 grid gap-3 sm:grid-cols-2">
        {STARTERS.map((s) => (
          <button
            key={s.label}
            data-testid="starter"
            onClick={() => (s.upload ? onUpload() : onPick(s.label))}
            className="group flex items-start justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 text-left transition hover:-translate-y-0.5 hover:border-[var(--accent)]"
          >
            <span>
              <span className="block text-[0.93rem] font-medium text-[var(--fg-strong)]">{s.label}</span>
              <span className="mt-1 block font-mono text-[0.65rem] uppercase tracking-[0.16em] text-[var(--faint)]">{s.hint}</span>
            </span>
            <ArrowUpRight size={16} className="mt-0.5 shrink-0 text-[var(--faint)] transition group-hover:rotate-45 group-hover:text-[var(--fg)]" />
          </button>
        ))}
      </div>
    </div>
  );
}
