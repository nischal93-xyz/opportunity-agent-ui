import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { shortcut } from "@/hooks/use-platform";
import { cn } from "@/lib/utils";

/**
 * OS-aware shortcut hint: ⌘ K on macOS, Ctrl K on Windows/Linux. Keys sit on
 * `bg-background` with a border so the label keeps 4.5:1 contrast on muted surfaces.
 */
export default function Shortcut({ keys, className }: { keys: string[]; className?: string }) {
  return (
    <KbdGroup className={cn("hidden sm:inline-flex", className)} aria-hidden>
      {shortcut(...keys).map((k) => <Kbd key={k} className="border bg-background">{k}</Kbd>)}
    </KbdGroup>
  );
}
