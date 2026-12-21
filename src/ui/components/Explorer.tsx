import { ArrowLeft, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { opportunityCitation, statusLabel, universityCitation, type Citation } from "../../core/citations.ts";
import { isoToday, requiresUsStatus } from "../../core/opportunities.ts";
import { displayName, fmtPct, fmtUsd, STATES } from "../../core/text.ts";
import type { OpportunityType } from "../../core/types.ts";
import type { SortKey } from "../../core/universities.ts";
import type { LocalData } from "../lib/engine.ts";
import type { ExploreTab } from "./Sidebar.tsx";

interface Props {
  data: LocalData | null;
  tab: ExploreTab;
  onTab: (t: ExploreTab) => void;
  onOpen: (c: Citation) => void;
  onBack: () => void;
  international: boolean;
}

const TABS: { id: ExploreTab; label: string }[] = [
  { id: "universities", label: "Universities" },
  { id: "scholarship", label: "Scholarships" },
  { id: "internship", label: "Internships" },
  { id: "research", label: "Research" },
];

/**
 * Instant Explorer: read-only search over the whole snapshot, entirely in the browser.
 * It works with no API, no key and no rate limit.
 */
export default function Explorer({ data, tab, onTab, onOpen, onBack, international }: Props) {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6" data-testid="explorer">
      <button onClick={onBack} className="mb-4 inline-flex items-center gap-2 text-sm text-[var(--muted)] hover:text-[var(--fg)]">
        <ArrowLeft size={14} /> Back to chat
      </button>
      <div className="label">Instant Explorer · works offline</div>
      <h1 className="mt-2 font-display text-4xl tracking-tight sm:text-5xl">
        Browse the <span className="italic text-[var(--muted)]">data</span> directly.
      </h1>
      <div className="mt-6 flex gap-1 overflow-x-auto border-b border-[var(--line)]" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => onTab(t.id)}
            className={`-mb-px whitespace-nowrap border-b-2 px-4 py-2.5 text-sm ${tab === t.id ? "border-[var(--accent)] font-medium text-[var(--fg-strong)]" : "border-transparent text-[var(--muted)] hover:text-[var(--fg)]"}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {!data ? (
        <div className="mt-6 space-y-3">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="skeleton h-12 w-full" />)}</div>
      ) : tab === "universities" ? (
        <UniversityTable data={data} onOpen={onOpen} />
      ) : (
        <OpportunityList data={data} type={tab} onOpen={onOpen} international={international} />
      )}
    </div>
  );
}

function UniversityTable({ data, onOpen }: { data: LocalData; onOpen: (c: Citation) => void }) {
  const [q, setQ] = useState("");
  const [state, setState] = useState("");
  const [control, setControl] = useState("");
  const [max, setMax] = useState("");
  const [inState, setInState] = useState(false);
  const [sort, setSort] = useState<SortKey>("size");
  const [limit, setLimit] = useState(50);
  const r = useMemo(
    () => data.unis.search({
      q: q || undefined, state: state || undefined, control: (control || undefined) as never,
      max_tuition: max ? Number(max) : undefined, in_state: inState, sort: q && sort === "size" ? "relevance" : sort, limit,
    }),
    [data, q, state, control, max, inState, sort, limit],
  );
  const input = "rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]";
  return (
    <div className="mt-5">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))]">
        <label className={`${input} flex min-w-0 items-center gap-2 sm:col-span-2 lg:col-span-1`}>
          <Search size={14} className="text-[var(--faint)]" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, nickname or city" className="min-w-0 flex-1 bg-transparent outline-none" aria-label="Search universities" data-testid="explorer-search" />
        </label>
        <select className={`${input} min-w-0`} value={state} onChange={(e) => setState(e.target.value)} aria-label="State">
          <option value="">All states</option>
          {Object.entries(STATES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select className={`${input} min-w-0`} value={control} onChange={(e) => setControl(e.target.value)} aria-label="Type">
          <option value="">Public + private</option>
          <option value="public">Public</option>
          <option value="private_nonprofit">Private nonprofit</option>
        </select>
        <input className={`${input} w-full min-w-0`} value={max} onChange={(e) => setMax(e.target.value.replace(/\D/g, ""))} placeholder="Max tuition $" inputMode="numeric" aria-label="Maximum tuition" />
        <select className={`${input} min-w-0`} value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label="Sort">
          <option value="size">Largest</option>
          <option value="tuition">Lowest tuition</option>
          <option value="net_price">Lowest net price</option>
          <option value="selectivity">Most selective</option>
          <option value="grad_rate">Graduation rate</option>
          <option value="earnings">Earnings</option>
          <option value="value">Earnings per $ of net price</option>
          <option value="intl_share">Most international</option>
        </select>
      </div>
      <label className="mt-3 inline-flex items-center gap-2 text-xs text-[var(--muted)]">
        <input type="checkbox" checked={inState} onChange={(e) => setInState(e.target.checked)} className="accent-[var(--accent)]" /> Use in-state tuition
      </label>
      <div className="mt-3 text-xs text-[var(--faint)]" data-testid="explorer-count">{r.total.toLocaleString("en-US")} universities</div>
      <div className="mt-2 overflow-x-auto rounded-2xl border border-[var(--line)] bg-[var(--surface)] scroll-thin">
        <table className="w-full text-sm">
          <thead className="bg-[var(--surface-2)] text-left font-mono text-[0.65rem] uppercase tracking-[0.12em] text-[var(--faint)]">
            <tr>
              <th className="px-4 py-2.5 font-medium">University</th>
              <th className="px-3 py-2.5 font-medium">{inState ? "In-state" : "Out-of-state"}</th>
              <th className="px-3 py-2.5 font-medium">Net price</th>
              <th className="px-3 py-2.5 font-medium">Admit</th>
              <th className="px-3 py-2.5 font-medium">Grad</th>
              <th className="px-3 py-2.5 font-medium">Earnings</th>
            </tr>
          </thead>
          <tbody>
            {r.results.map((u) => {
              const t = inState ? u.tuition_in_state : u.tuition_out_state;
              return (
                <tr key={u.id} className="cursor-pointer border-t border-[var(--line-soft)] hover:bg-[var(--surface-2)]" onClick={() => onOpen(universityCitation(u))} data-testid="explorer-row">
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-[var(--fg-strong)]">{displayName(u.name)}</div>
                    <div className="text-xs text-[var(--faint)]">{u.city}, {u.state} · {u.control === "public" ? "Public" : "Private"}</div>
                  </td>
                  <td className="px-3 py-2.5 tabular-nums">{t === null ? "–" : fmtUsd(t)}</td>
                  <td className="px-3 py-2.5 tabular-nums">{u.net_price === null ? "–" : fmtUsd(u.net_price)}</td>
                  <td className="px-3 py-2.5 tabular-nums">{u.admission_rate === null ? "–" : fmtPct(u.admission_rate)}</td>
                  <td className="px-3 py-2.5 tabular-nums">{u.grad_rate === null ? "–" : fmtPct(u.grad_rate)}</td>
                  <td className="px-3 py-2.5 tabular-nums">{u.median_earnings_10y === null ? "–" : fmtUsd(u.median_earnings_10y)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {r.total > r.results.length && (
        <button onClick={() => setLimit((l) => l + 100)} className="mt-4 w-full rounded-full border border-[var(--line)] py-2.5 text-sm hover:bg-[var(--surface-2)]">
          Show more ({(r.total - r.results.length).toLocaleString("en-US")} left)
        </button>
      )}
      <p className="mt-4 text-xs text-[var(--faint)]">Source: U.S. Department of Education College Scorecard, release {data.unis.meta.data_release}. A dash means the school didn't report it.</p>
    </div>
  );
}

function OpportunityList({ data, type, onOpen, international }: { data: LocalData; type: OpportunityType; onOpen: (c: Citation) => void; international: boolean }) {
  const [showExpired, setShowExpired] = useState(false);
  const [intl, setIntl] = useState(international);
  const today = isoToday();
  const list = data.opps.search({ type, include_expired: showExpired, international: intl, limit: 100 }, today).results;
  const tone: Record<string, string> = { open: "text-[var(--ok)]", closing_soon: "text-[var(--warn)]", expired: "text-[var(--faint)] line-through", unannounced: "text-[var(--faint)]" };
  return (
    <div className="mt-5">
      <div className="flex flex-wrap gap-4 text-xs text-[var(--muted)]">
        <label className="inline-flex items-center gap-2"><input type="checkbox" checked={intl} onChange={(e) => setIntl(e.target.checked)} className="accent-[var(--accent)]" /> Open to international students</label>
        <label className="inline-flex items-center gap-2"><input type="checkbox" checked={showExpired} onChange={(e) => setShowExpired(e.target.checked)} className="accent-[var(--accent)]" /> Show closed</label>
      </div>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {list.length === 0 && <p className="text-sm text-[var(--faint)]">Nothing verified matches these filters yet.</p>}
        {list.map((o) => (
          <button key={o.id} onClick={() => onOpen(opportunityCitation(o))} className="flex flex-col items-stretch justify-start rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 text-left transition hover:-translate-y-0.5 hover:border-[var(--accent)]">
            <div className={`font-mono text-[0.65rem] uppercase tracking-[0.14em] ${tone[o.status]}`}>{statusLabel(o)}</div>
            <div className="mt-1.5 font-medium text-[var(--fg-strong)]">{o.title}</div>
            <div className="mt-0.5 text-xs text-[var(--muted)]">{o.organization}</div>
            {o.amount && <div className="mt-2 text-sm">{o.amount}</div>}
            {requiresUsStatus(o) && <div className="mt-2 text-xs text-[var(--faint)]">{o.citizenship}</div>}
          </button>
        ))}
      </div>
      <p className="mt-4 text-xs text-[var(--faint)]">Each record was checked against its official page; click one to see the source and the date it was verified.</p>
    </div>
  );
}
