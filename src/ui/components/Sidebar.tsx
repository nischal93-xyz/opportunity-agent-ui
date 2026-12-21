import { Briefcase, Building2, FileText, FlaskConical, GraduationCap, MoreHorizontal, PanelLeftClose, SquarePen, Trash2, UserRound } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";
import type { ExploreTab } from "../lib/router.ts";
import type { Conversation } from "../lib/store.ts";
import Shortcut from "./Shortcut.tsx";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conversations: Conversation[];
  activeId: string | null;
  activeTab: ExploreTab | null;
  onNew: () => void;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onExplore: (tab: ExploreTab) => void;
  onResume: () => void;
  onProfile: () => void;
  resumeLoaded: boolean;
  dataRelease: string | null;
}

const EXPLORE: { tab: ExploreTab; label: string; icon: typeof Building2 }[] = [
  { tab: "universities", label: "Universities", icon: Building2 },
  { tab: "scholarships", label: "Scholarships", icon: GraduationCap },
  { tab: "internships", label: "Internships", icon: Briefcase },
  { tab: "research", label: "Research", icon: FlaskConical },
];

function SectionLabel({ children }: { children: ReactNode }) {
  return <div className="px-2 pb-1 text-xs font-medium text-muted-foreground">{children}</div>;
}

function SidebarBody(p: Props & { mobile: boolean }) {
  const item = "w-full justify-start gap-2 font-normal";
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 shrink-0 items-center justify-between px-3">
        <a href={import.meta.env.BASE_URL} className="px-2 text-sm font-semibold tracking-tight">OpportunityAgent</a>
        {!p.mobile && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" className="size-8" onClick={() => p.onOpenChange(false)} aria-label="Collapse sidebar">
                <PanelLeftClose />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="right">Collapse sidebar</TooltipContent>
          </Tooltip>
        )}
      </div>
      <div className="px-3">
        <Button variant="outline" className="w-full justify-start gap-2" onClick={p.onNew} data-testid="new-chat">
          <SquarePen /> New chat
          <Shortcut keys={["shift", "mod", "O"]} className="ml-auto" />
        </Button>
      </div>

      <nav className="mt-5 px-3" aria-label="Explore">
        <SectionLabel>Explore</SectionLabel>
        {EXPLORE.map(({ tab, label, icon: Icon }) => (
          <Button
            key={tab}
            variant="ghost"
            className={cn(item, p.activeTab === tab && "bg-sidebar-accent text-sidebar-accent-foreground")}
            onClick={() => p.onExplore(tab)}
            data-testid={`explore-${tab}`}
            aria-current={p.activeTab === tab ? "page" : undefined}
          >
            <Icon className="text-muted-foreground" /> {label}
          </Button>
        ))}
        <Button variant="ghost" className={item} onClick={p.onResume}>
          <FileText className="text-muted-foreground" /> Resume match
          {p.resumeLoaded && <Badge variant="secondary" className="ml-auto">Loaded</Badge>}
        </Button>
      </nav>

      <div className="mt-5 flex min-h-0 flex-1 flex-col px-3">
        <SectionLabel>History</SectionLabel>
        <ScrollArea className="min-h-0 flex-1 [&_[data-slot=scroll-area-viewport]>div]:!block" data-testid="history">
          {p.conversations.length === 0 && <p className="px-2 py-1.5 text-xs text-muted-foreground">Your chats stay in this browser.</p>}
          <ul className="space-y-0.5 pb-2">
            {p.conversations.map((c) => (
              <li key={c.id} className={cn("group/item flex items-center rounded-md", c.id === p.activeId ? "bg-sidebar-accent" : "hover:bg-sidebar-accent/60")}>
                <a
                  href={`${import.meta.env.BASE_URL.replace(/\/$/, "")}/c/${c.id}`}
                  onClick={(e) => { e.preventDefault(); p.onSelect(c.id); }}
                  className="min-w-0 flex-1 truncate rounded-md px-2 py-1.5 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                  aria-current={c.id === p.activeId ? "page" : undefined}
                >
                  {c.title}
                </a>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="size-7 opacity-100 md:opacity-0 md:group-hover/item:opacity-100 md:focus-visible:opacity-100 data-[state=open]:opacity-100" aria-label={`Options for ${c.title}`}>
                      <MoreHorizontal />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem variant="destructive" onSelect={() => p.onDelete(c.id)}>
                      <Trash2 /> Delete chat
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            ))}
          </ul>
        </ScrollArea>
      </div>

      <Separator />
      <div className="px-3 py-3">
        <Button variant="ghost" className={item} onClick={p.onProfile}>
          <UserRound className="text-muted-foreground" /> About you
        </Button>
        <p className="px-2 pt-2 text-xs leading-relaxed text-muted-foreground">
          Data: U.S. Dept. of Education College Scorecard{p.dataRelease ? ` (${p.dataRelease})` : ""} and hand-verified programs. Built by{" "}
          <a className="font-medium text-foreground underline underline-offset-4" href="https://nischal-portfolio-beige.vercel.app" target="_blank" rel="noopener noreferrer">Nischal Dahal</a>.
        </p>
      </div>
    </div>
  );
}

export default function Sidebar(p: Props) {
  const desktop = useMediaQuery("(min-width: 768px)");
  if (!desktop) {
    return (
      <Sheet open={p.open} onOpenChange={p.onOpenChange}>
        <SheetContent side="left" className="w-72 bg-sidebar p-0 text-sidebar-foreground" showCloseButton={false}>
          <SheetHeader className="sr-only">
            <SheetTitle>Navigation</SheetTitle>
            <SheetDescription>New chat, explore the data and your chat history.</SheetDescription>
          </SheetHeader>
          <SidebarBody {...p} mobile />
        </SheetContent>
      </Sheet>
    );
  }
  if (!p.open) return null;
  return (
    <aside aria-label="Sidebar" className="flex w-64 shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground">
      <SidebarBody {...p} mobile={false} />
    </aside>
  );
}
