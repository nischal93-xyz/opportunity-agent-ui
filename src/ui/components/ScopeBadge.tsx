import { Building2, Globe, MapPin } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { OpportunityScope } from "../../core/types.ts";

/**
 * Scope of an opportunity: "National" (open to students at many schools), "State"
 * (one state's residents) or "School-specific" (one school's own award).
 */
export default function ScopeBadge({ scope }: { scope: OpportunityScope }) {
  if (scope === "institutional") {
    return <Badge variant="outline" data-testid="scope-badge" data-scope="institutional"><Building2 /> School-specific</Badge>;
  }
  if (scope === "state") {
    return <Badge variant="outline" data-testid="scope-badge" data-scope="state"><MapPin /> State</Badge>;
  }
  return <Badge variant="secondary" data-testid="scope-badge" data-scope="national"><Globe /> National</Badge>;
}
