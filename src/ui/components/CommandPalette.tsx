import { Building2, GraduationCap, MessageSquare, Moon, SquarePen, Table2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandShortcut } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/kbd";
import { shortcutLabel } from "@/hooks/use-platform";
import { displayName } from "../../core/text.ts";
import type { Opportunity, University } from "../../core/types.ts";
import type { LocalData } from "../lib/engine.ts";
import type { Conversation } from "../lib/store.ts";

export type PaletteItem =
  | { kind: "action"; id: "new" | "theme" | "explore" }
  | { kind: "chat"; conv: Conversation }
  | { kind: "university"; u: University }
  | { kind: "opportunity"; o: Opportunity };

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  data: LocalData | null;
  conversations: Conversation[];
  onPick: (item: PaletteItem) => void;
}

const ACTIONS = [
  { id: "new" as const, label: "New chat", icon: SquarePen, keys: ["shift", "mod", "O"] },
  { id: "explore" as const, label: "Explore all universities", icon: Table2, keys: null },
  { id: "theme" as const, label: "Toggle light / dark", icon: Moon, keys: null },
];

/**
 * Cmd/Ctrl+K palette: a Radix Dialog (viewport-centered, standard overlay, focus trap)
 * holding a cmdk Command list. Filtering is done by our own search index, so cmdk's
 * built-in fuzzy filter is off.
 */
export default function CommandPalette({ open, onOpenChange, data, conversations, onPick }: Props) {
  const [q, setQ] = useState("");
  const t = q.trim().toLowerCase();

  const { unis, opps, chats, actions } = useMemo(() => ({
    unis: data && t.length >= 2 ? data.unis.search({ q: t, limit: 8 }).results : [],
    opps: data && t.length >= 2 ? data.opps.all.filter((o) => `${o.title} ${o.organization}`.toLowerCase().includes(t)).slice(0, 4) : [],
    chats: conversations.filter((c) => !t || c.title.toLowerCase().includes(t)).slice(0, t ? 5 : 3),
    actions: ACTIONS.filter((a) => a.label.toLowerCase().includes(t)),
  }), [t, data, conversations]);

  const pick = (it: PaletteItem) => { setQ(""); onPick(it); };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) setQ(""); onOpenChange(o); }}>
      <DialogContent className="overflow-hidden p-0 sm:max-w-xl" showCloseButton={false} data-testid="palette">
        <DialogHeader className="sr-only">
          <DialogTitle>Search</DialogTitle>
          <DialogDescription>Jump to a university, program, chat or action.</DialogDescription>
        </DialogHeader>
        <Command shouldFilter={false} loop className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-muted-foreground">
          <CommandInput
            value={q}
            onValueChange={setQ}
            placeholder={data ? `Search ${data.unis.size.toLocaleString("en-US")} universities, programs or chats…` : "Loading universities…"}
            data-testid="palette-input"
          />
          <CommandList className="max-h-[min(60vh,420px)]">
            <CommandEmpty>No matches in the database.</CommandEmpty>
            {unis.length > 0 && (
              <CommandGroup heading="Universities">
                {unis.map((u) => (
                  <CommandItem key={u.id} value={u.id} onSelect={() => pick({ kind: "university", u })} data-testid="palette-university">
                    <Building2 />
                    <span className="min-w-0 flex-1 truncate">{displayName(u.name)}</span>
                    <span className="text-xs text-muted-foreground">{u.city}, {u.state}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {opps.length > 0 && (
              <CommandGroup heading="Opportunities">
                {opps.map((o) => (
                  <CommandItem key={o.id} value={`O:${o.id}`} onSelect={() => pick({ kind: "opportunity", o })}>
                    <GraduationCap />
                    <span className="min-w-0 flex-1 truncate">{o.title}</span>
                    <span className="text-xs capitalize text-muted-foreground">{o.type}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {chats.length > 0 && (
              <CommandGroup heading="Recent chats">
                {chats.map((conv) => (
                  <CommandItem key={conv.id} value={`chat:${conv.id}`} onSelect={() => pick({ kind: "chat", conv })}>
                    <MessageSquare />
                    <span className="min-w-0 flex-1 truncate">{conv.title}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {actions.length > 0 && (
              <CommandGroup heading="Actions">
                {actions.map((a) => (
                  <CommandItem key={a.id} value={`action:${a.id}`} onSelect={() => pick({ kind: "action", id: a.id })}>
                    <a.icon />
                    <span className="flex-1">{a.label}</span>
                    {a.keys && <CommandShortcut>{shortcutLabel(...a.keys)}</CommandShortcut>}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
          <div className="flex items-center justify-between gap-4 border-t px-3 py-2 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5"><Kbd>↑</Kbd><Kbd>↓</Kbd> to move <Kbd>↵</Kbd> to open</span>
            <span className="flex items-center gap-1.5"><Kbd>Esc</Kbd> to close</span>
          </div>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
