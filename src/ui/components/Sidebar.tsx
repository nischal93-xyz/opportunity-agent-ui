import { Building2, FileText, FlaskConical, GraduationCap, Briefcase, PanelLeftClose, Plus, Trash2, UserRound } from "lucide-react";
import type { Conversation } from "../lib/store.ts";

export type ExploreTab = "universities" | "scholarship" | "internship" | "research";

interface Props {
  open: boolean;
  conversations: Conversation[];
  activeId: string | null;
  onNew: () => void;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onExplore: (tab: ExploreTab) => void;
  onResume: () => void;
  onProfile: () => void;
  onClose: () => void;
  resumeLoaded: boolean;
  dataRelease: string | null;
}

const FILTERS: { tab: ExploreTab; label: string; icon: typeof Building2 }[] = [
  { tab: "universities", label: "Universities", icon: Building2 },
  { tab: "scholarship", label: "Scholarships", icon: GraduationCap },
  { tab: "internship", label: "Internships", icon: Briefcase },
  { tab: "research", label: "Research", icon: FlaskConical },
];

export default function Sidebar(p: Props) {
  return (
    <>
      {p.open && <div className="fixed inset-0 z-30 bg-ink-950/25 md:hidden" onClick={p.onClose} aria-hidden />}
      <aside
        aria-label="Sidebar"
        className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-[var(--line)] bg-[var(--bg)] transition-transform duration-300 md:static md:z-auto ${
          p.open ? "translate-x-0" : "-translate-x-full md:hidden"
        }`}
      >
        <div className="flex items-center justify-between px-5 pb-4 pt-5">
          <a href="./" className="font-mono text-sm font-semibold uppercase tracking-[0.22em] text-[var(--fg-strong)]">
            Opportunity<span className="text-[var(--muted)]">.</span>
          </a>
          <button onClick={p.onClose} className="rounded-md p-1.5 text-[var(--muted)] hover:bg-[var(--surface-2)]" aria-label="Collapse sidebar">
            <PanelLeftClose size={16} />
          </button>
        </div>
        <div className="px-3">
          <button
            onClick={p.onNew}
            data-testid="new-chat"
            className="flex w-full items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2.5 text-sm font-medium transition hover:border-[var(--accent)]"
          >
            <Plus size={16} /> New chat
            <kbd className="ml-auto font-mono text-[0.65rem] text-[var(--faint)]">⇧⌘O</kbd>
          </button>
        </div>

        <div className="mt-6 px-5"><div className="label">Explore</div></div>
        <nav className="mt-2 px-3">
          {FILTERS.map(({ tab, label, icon: Icon }) => (
            <button key={tab} onClick={() => p.onExplore(tab)} data-testid={`explore-${tab}`} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-[var(--fg)] hover:bg-[var(--surface-2)]">
              <Icon size={15} className="text-[var(--muted)]" /> {label}
            </button>
          ))}
          <button onClick={p.onResume} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-[var(--fg)] hover:bg-[var(--surface-2)]">
            <FileText size={15} className="text-[var(--muted)]" /> Resume match
            {p.resumeLoaded && <span className="ml-auto rounded-full bg-[var(--chip)] px-2 py-0.5 font-mono text-[0.6rem] uppercase tracking-wider">loaded</span>}
          </button>
        </nav>

        <div className="mt-6 px-5"><div className="label">History</div></div>
        <div className="mt-2 flex-1 overflow-y-auto px-3 pb-3 scroll-thin" data-testid="history">
          {p.conversations.length === 0 && <p className="px-3 py-2 text-xs text-[var(--faint)]">Your chats stay in this browser.</p>}
          {p.conversations.map((c) => (
            <div key={c.id} className={`group flex items-center rounded-lg ${c.id === p.activeId ? "bg-[var(--surface-2)]" : "hover:bg-[var(--surface-2)]"}`}>
              <button onClick={() => p.onSelect(c.id)} className="min-w-0 flex-1 truncate px-3 py-2 text-left text-sm text-[var(--fg)]">
                {c.title}
              </button>
              <button onClick={() => p.onDelete(c.id)} className="mr-1 rounded p-1.5 text-[var(--faint)] opacity-0 transition hover:text-[var(--fg)] group-hover:opacity-100 focus:opacity-100" aria-label={`Delete ${c.title}`}>
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>

        <div className="border-t border-[var(--line)] px-3 py-3">
          <button onClick={p.onProfile} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-[var(--surface-2)]">
            <UserRound size={15} className="text-[var(--muted)]" /> About you
          </button>
          <p className="px-3 pt-2 text-[0.68rem] leading-relaxed text-[var(--faint)]">
            Data: U.S. Dept. of Education College Scorecard{p.dataRelease ? ` (${p.dataRelease})` : ""} + hand-verified programs. Built by{" "}
            <a className="underline decoration-[var(--sky)] underline-offset-2" href="https://nischal-portfolio-beige.vercel.app" target="_blank" rel="noopener noreferrer">Nischal Dahal</a>.
          </p>
        </div>
      </aside>
    </>
  );
}
