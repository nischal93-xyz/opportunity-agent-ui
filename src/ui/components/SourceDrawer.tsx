import { ExternalLink, MessageSquarePlus, ShieldCheck, X } from "lucide-react";
import { useEffect, useRef } from "react";
import type { Citation } from "../../core/citations.ts";

interface Props {
  citation: Citation | null;
  onClose: () => void;
  onAsk: (c: Citation) => void;
}

const longDate = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });

export default function SourceDrawer({ citation, onClose, onAsk }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (citation) closeRef.current?.focus();
  }, [citation]);
  if (!citation) return null;
  const c = citation;
  return (
    <>
      <div className="fixed inset-0 z-40 bg-ink-950/20 backdrop-blur-[1px] lg:hidden" onClick={onClose} aria-hidden />
      <aside
        role="dialog"
        aria-label={`Source: ${c.title}`}
        data-testid="source-drawer"
        className="fade-up fixed inset-x-0 bottom-0 z-50 max-h-[82vh] overflow-y-auto rounded-t-3xl border-t border-[var(--line)] bg-[var(--bg)] p-6 shadow-2xl scroll-thin lg:inset-y-0 lg:left-auto lg:right-0 lg:max-h-none lg:w-[400px] lg:rounded-none lg:border-l lg:border-t-0 lg:shadow-none"
      >
        <div className="mb-5 flex items-start justify-between gap-4">
          <div className="label">{c.kind === "university" ? "University record" : "Opportunity record"}</div>
          <button ref={closeRef} onClick={onClose} className="rounded-full p-1.5 text-[var(--muted)] hover:bg-[var(--surface-2)]" aria-label="Close source">
            <X size={16} />
          </button>
        </div>
        <h2 className="font-display text-3xl leading-tight tracking-tight text-[var(--fg-strong)]">{c.title}</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">{c.subtitle}</p>

        <div className="mt-5 flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2.5 text-xs text-[var(--muted)]">
          <ShieldCheck size={15} className="shrink-0 text-[var(--ok)]" />
          <span>
            {c.source_label} · {c.kind === "university" ? "data release" : "last verified"}{" "}
            <span className="font-medium text-[var(--fg)]" data-testid="last-verified">{longDate(c.last_verified)}</span>
          </span>
        </div>

        <dl className="mt-5 divide-y divide-[var(--line-soft)] overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
          {c.facts.map((f) => (
            <div key={f.label} className="grid grid-cols-[minmax(0,10rem)_1fr] gap-3 px-4 py-2.5 text-sm">
              <dt className="text-[var(--muted)]">{f.label}</dt>
              <dd className={f.value.startsWith("Not") ? "italic text-[var(--faint)]" : "text-[var(--fg)]"}>{f.value}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-5 flex flex-col gap-2">
          <a
            href={c.source_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 rounded-full bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-[var(--accent-fg)] transition hover:opacity-90"
          >
            Open source <ExternalLink size={14} />
          </a>
          {c.url && c.url !== c.source_url && (
            <a href={c.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center justify-center gap-2 rounded-full border border-[var(--line)] px-4 py-2.5 text-sm hover:bg-[var(--surface-2)]">
              Official website <ExternalLink size={14} />
            </a>
          )}
          <button onClick={() => onAsk(c)} className="inline-flex items-center justify-center gap-2 rounded-full border border-[var(--line)] px-4 py-2.5 text-sm hover:bg-[var(--surface-2)]">
            <MessageSquarePlus size={14} /> Ask about this
          </button>
        </div>
        <p className="mt-5 text-xs leading-relaxed text-[var(--faint)]">
          {c.kind === "university"
            ? "Figures are copied from the U.S. Department of Education College Scorecard. Tuition is the most recent year the school reported, not next year's price."
            : "Checked by hand against the official page on the date above. Deadlines can move, so confirm on the source before you apply."}
        </p>
      </aside>
    </>
  );
}
