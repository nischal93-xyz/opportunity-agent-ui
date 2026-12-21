import { ExternalLink, MessageSquarePlus, ShieldCheck } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { useMediaQuery } from "@/hooks/use-media-query";
import type { Citation } from "../../core/citations.ts";
import { longDate } from "../../core/dates.ts";
import ScopeBadge from "./ScopeBadge.tsx";

interface Props {
  citation: Citation | null;
  onClose: () => void;
  onAsk: (c: Citation) => void;
}

/** The record behind a citation chip: every fact, its source and when it was verified. */
export default function SourceDrawer({ citation, onClose, onAsk }: Props) {
  const desktop = useMediaQuery("(min-width: 1024px)");
  const c = citation;
  return (
    <Sheet open={Boolean(c)} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent
        side={desktop ? "right" : "bottom"}
        className={desktop ? "w-full gap-0 p-0 sm:max-w-md" : "h-[85dvh] gap-0 rounded-t-xl p-0"}
        data-testid="source-drawer"
      >
        {c && (
          <>
            <SheetHeader className="border-b p-5 pr-12">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">{c.kind === "university" ? "University record" : "Opportunity record"}</Badge>
                {c.scope && <ScopeBadge scope={c.scope} />}
              </div>
              <SheetTitle className="text-xl font-semibold tracking-tight">{c.title}</SheetTitle>
              <SheetDescription>{c.subtitle}</SheetDescription>
            </SheetHeader>
            <ScrollArea className="min-h-0 flex-1">
              <div className="space-y-4 p-5">
                <Alert>
                  <ShieldCheck className="text-success" />
                  <AlertDescription className="text-xs">
                    <span>
                      {c.source_label} · {c.kind === "university" ? "data release" : "last verified"}{" "}
                      <span className="font-medium text-foreground" data-testid="last-verified">{longDate(c.last_verified)}</span>
                    </span>
                  </AlertDescription>
                </Alert>
                <div className="overflow-hidden rounded-lg border">
                  <Table>
                    <TableBody>
                      {c.facts.map((f) => (
                        <TableRow key={f.label} className="hover:bg-transparent">
                          <TableCell className="w-2/5 align-top whitespace-normal text-muted-foreground">{f.label}</TableCell>
                          <TableCell className={f.value.startsWith("Not") ? "align-top whitespace-normal text-muted-foreground italic" : "align-top whitespace-normal"}>{f.value}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {c.kind === "university"
                    ? "Figures are copied from the U.S. Department of Education College Scorecard. Tuition is the most recent year the school reported, not next year's price."
                    : "Checked by hand against the official page on the date above. Deadlines can move, so confirm on the source before you apply."}
                </p>
              </div>
            </ScrollArea>
            <SheetFooter className="border-t bg-background p-4">
              <Button asChild>
                <a href={c.source_url} target="_blank" rel="noopener noreferrer">Open source <ExternalLink /></a>
              </Button>
              {c.url && c.url !== c.source_url && (
                <Button variant="outline" asChild>
                  <a href={c.url} target="_blank" rel="noopener noreferrer">Official website <ExternalLink /></a>
                </Button>
              )}
              <Button variant="outline" onClick={() => onAsk(c)}>
                <MessageSquarePlus /> Ask about this
              </Button>
            </SheetFooter>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
