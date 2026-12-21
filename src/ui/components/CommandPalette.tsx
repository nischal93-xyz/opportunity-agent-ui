import { Building2, GraduationCap, MessageSquare, Moon, Plus, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { displayName } from "../../core/text.ts";
import type { Opportunity, University } from "../../core/types.ts";
import type { LocalData } from "../lib/engine.ts";
import type { Conversation } from "../lib/store.ts";

export type PaletteItem =
  | { kind: "action"; id: "new" | "theme" | "explore"; label: string }
  | { kind: "chat"; conv: Conversation }
  | { kind: "university"; u: University }
  | { kind: "opportunity"; o: Opportunity };

interface Props {
  data: LocalData | null;
  conversations: Conversation[];
  onPick: (item: PaletteItem) => void;
  onClose: () => void;
}

export default function CommandPalette({ data, conversations, onPick, onClose }: Props) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);

  const items = useMemo<PaletteItem[]>(() => {
    const t = q.trim().toLowerCase();
    const actions: PaletteItem[] = [
      { kind: "action", id: "new", label: "New chat" },
      { kind: "action", id: "explore", label: "Explore all universities" },
      { kind: "action", id: "theme", label: "Toggle light / dark" },
    ];
    const acts = actions.filter((a) => a.kind === "action" && a.label.toLowerCase().includes(t));
    const chats: PaletteItem[] = conversations.filter((c) => !t || c.title.toLowerCase().includes(t)).slice(0, t ? 5 : 3).map((conv) => ({ kind: "chat", conv }));
    const unis: PaletteItem[] = data && t.length >= 2 ? data.unis.search({ q: t, limit: 8 }).results.map((u) => ({ kind: "university", u })) : [];
    const opps: PaletteItem[] = data && t.length >= 2 ? data.opps.all.filter((o) => `${o.title} ${o.organization}`.toLowerCase().includes(t)).slice(0, 4).map((o) => ({ kind: "opportunity", o })) : [];
    return [...unis, ...opps, ...chats, ...acts];
  }, [q, data, conversations]);


  const key = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(items.length - 1, s + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
    else if (e.key === "Enter" && items[sel]) { e.preventDefault(); onPick(items[sel]); }
    else if (e.key === "Escape") onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-ink-950/30 p-4 pt-[12vh]" onClick={onClose}>
      <div role="dialog" aria-label="Command palette" data-testid="palette" className="fade-up w-full max-w-xl overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--bg)] shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-[var(--line)] px-4">
          <Search size={16} className="text-[var(--faint)]" />
          <input
            ref={input}
            value={q}
            onChange={(e) => { setQ(e.target.value); setSel(0); }}
            onKeyDown={key}
            placeholder={data ? `Jump to any of ${data.unis.size.toLocaleString("en-US")} universities, programs or chats…` : "Loading universities…"}
            aria-label="Search"
            data-testid="palette-input"
            className="h-14 flex-1 bg-transparent text-[0.97rem] outline-none placeholder:text-[var(--faint)]"
          />
          <kbd className="font-mono text-[0.65rem] text-[var(--faint)]">ESC</kbd>
        </div>
        <ul className="max-h-[50vh] overflow-y-auto p-2 scroll-thin" role="listbox">
          {items.length === 0 && <li className="px-3 py-6 text-center text-sm text-[var(--faint)]">No matches in the database.</li>}
          {items.map((it, i) => {
            const active = i === sel;
            const base = `flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm ${active ? "bg-[var(--surface-2)]" : ""}`;
            const pick = () => onPick(it);
            if (it.kind === "university") {
              return (
                <li key={it.u.id} role="option" aria-selected={active}>
                  <button className={base} onMouseEnter={() => setSel(i)} onClick={pick} data-testid="palette-university">
                    <Building2 size={15} className="text-[var(--muted)]" />
                    <span className="min-w-0 flex-1 truncate">{displayName(it.u.name)}</span>
                    <span className="font-mono text-[0.65rem] text-[var(--faint)]">{it.u.city}, {it.u.state}</span>
                  </button>
                </li>
              );
            }
            if (it.kind === "opportunity") {
              return (
                <li key={it.o.id} role="option" aria-selected={active}>
                  <button className={base} onMouseEnter={() => setSel(i)} onClick={pick}>
                    <GraduationCap size={15} className="text-[var(--muted)]" />
                    <span className="min-w-0 flex-1 truncate">{it.o.title}</span>
                    <span className="font-mono text-[0.65rem] uppercase text-[var(--faint)]">{it.o.type}</span>
                  </button>
                </li>
              );
            }
            if (it.kind === "chat") {
              return (
                <li key={it.conv.id} role="option" aria-selected={active}>
                  <button className={base} onMouseEnter={() => setSel(i)} onClick={pick}>
                    <MessageSquare size={15} className="text-[var(--muted)]" />
                    <span className="min-w-0 flex-1 truncate">{it.conv.title}</span>
                  </button>
                </li>
              );
            }
            const Icon = it.id === "new" ? Plus : it.id === "theme" ? Moon : Building2;
            return (
              <li key={it.id} role="option" aria-selected={active}>
                <button className={base} onMouseEnter={() => setSel(i)} onClick={pick}>
                  <Icon size={15} className="text-[var(--muted)]" />
                  <span className="flex-1">{it.label}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <div className="flex justify-between border-t border-[var(--line)] px-4 py-2 font-mono text-[0.62rem] uppercase tracking-[0.14em] text-[var(--faint)]">
          <span>↑↓ to move · ↵ to open</span>
          <span>⌘K</span>
        </div>
      </div>
    </div>
  );
}
