import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { shortcut } from "@/hooks/use-platform";
import { cn } from "@/lib/utils";

/** OS-aware shortcut hint: ⌘ K on macOS, Ctrl K on Windows/Linux. */
export default function Shortcut({ keys, className }: { keys: string[]; className?: string }) {
  return (
    <KbdGroup className={cn("hidden sm:inline-flex", className)} aria-hidden>
      {shortcut(...keys).map((k) => <Kbd key={k}>{k}</Kbd>)}
    </KbdGroup>
  );
}
