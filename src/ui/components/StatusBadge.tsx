import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { statusLabel } from "../../core/citations.ts";
import type { OpportunityWithStatus } from "../../core/types.ts";

const TONE: Record<OpportunityWithStatus["status"], string> = {
  open: "text-success",
  closing_soon: "text-warning",
  expired: "text-muted-foreground line-through",
  unannounced: "text-muted-foreground",
};

export default function StatusBadge({ o }: { o: OpportunityWithStatus }) {
  return <Badge variant="outline" className={cn(TONE[o.status])} data-testid="status-badge">{statusLabel(o)}</Badge>;
}
