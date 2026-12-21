import { CIP_FAMILIES } from "./cip.ts";
import { longDate } from "./dates.ts";
import { displayName, fmtInt, fmtPct, fmtUsd } from "./text.ts";
import type { Opportunity, OpportunityWithStatus, University } from "./types.ts";

export interface Citation {
  /** `U206084` or `O:goldwater-2027`. */
  id: string;
  kind: "university" | "opportunity";
  title: string;
  subtitle: string;
  url: string | null;
  source_url: string;
  source_label: string;
  last_verified: string;
  facts: { label: string; value: string }[];
  /** Opportunities only: national award or one run by a single school. */
  scope?: "national" | "state" | "institutional";
}

const or = (v: string | null, fallback = "Not reported") => v ?? fallback;

export function universityCitation(u: University): Citation {
  return {
    id: u.id,
    kind: "university",
    title: displayName(u.name),
    subtitle: `${u.city}, ${u.state} · ${u.control === "public" ? "Public" : "Private nonprofit"}`,
    url: u.website,
    source_url: u.source_url,
    source_label: "U.S. Dept. of Education College Scorecard",
    last_verified: u.last_synced,
    facts: [
      { label: "Undergraduates", value: fmtInt(u.size) },
      { label: "Admission rate", value: or(u.admission_rate === null ? null : fmtPct(u.admission_rate)) },
      { label: "In-state tuition & fees", value: or(u.tuition_in_state === null ? null : fmtUsd(u.tuition_in_state)) },
      { label: "Out-of-state tuition & fees", value: or(u.tuition_out_state === null ? null : fmtUsd(u.tuition_out_state)) },
      { label: "Average net price", value: or(u.net_price === null ? null : fmtUsd(u.net_price)) },
      { label: "Graduation rate (6 yr)", value: or(u.grad_rate === null ? null : fmtPct(u.grad_rate)) },
      { label: "Median earnings 10 yrs after entry", value: or(u.median_earnings_10y === null ? null : fmtUsd(u.median_earnings_10y)) },
      { label: "International undergrads", value: or(u.intl_share === null ? null : fmtPct(u.intl_share)) },
      { label: "First-generation students", value: or(u.first_gen_share === null ? null : fmtPct(u.first_gen_share)) },
      { label: "Computer science share of degrees", value: u.cip_shares["11"] ? fmtPct(u.cip_shares["11"]) : "Under 0.5%" },
      { label: "Engineering share of degrees", value: u.cip_shares["14"] ? fmtPct(u.cip_shares["14"]) : "Under 0.5%" },
      { label: "Top programs", value: u.top_programs.map((p) => `${p.title} (${fmtPct(p.share)})`).join(", ") || "Not reported" },
      {
        label: "Share of degrees by field",
        value: Object.entries(u.cip_shares).filter(([, v]) => v >= 0.005).sort((a, b) => b[1] - a[1])
          .map(([k, v]) => `${CIP_FAMILIES[k] ?? k} (${fmtPct(v)})`).join(", ") || "Not reported",
      },
    ],
  };
}

export function opportunityCitation(o: OpportunityWithStatus): Citation {
  return {
    id: `O:${o.id}`,
    kind: "opportunity",
    title: o.title,
    subtitle: o.organization,
    url: o.url,
    source_url: o.url,
    source_label: o.source_type === "government" ? "Official government page" : o.source_type === "official_pdf" ? "Official PDF" : "Official program page",
    last_verified: o.last_verified,
    scope: o.scope,
    facts: [
      { label: "Type", value: o.type },
      { label: "Scope", value: scopeLabel(o) },
      { label: "Deadline", value: o.deadline ? longDate(o.deadline) : "Not published" },
      { label: "Status", value: statusLabel(o) },
      { label: "Amount", value: o.amount ?? "Not stated on source" },
      { label: "Citizenship", value: o.citizenship ?? "Not stated on source" },
      { label: "Eligibility", value: o.eligibility },
      ...(o.deadline_note ? [{ label: "Timing note", value: o.deadline_note }] : []),
    ],
  };
}

export function scopeLabel(o: Pick<Opportunity, "scope" | "state" | "organization">): string {
  if (o.scope === "institutional") return `School-specific (${o.organization.replace(/ Office of .*$/, "")})`;
  if (o.scope === "state") return `State program${o.state ? ` (${o.state} residents)` : ""}`;
  return "National (students at any eligible school)";
}

export function statusLabel(o: OpportunityWithStatus): string {
  switch (o.status) {
    case "open": return `Open, ${o.days_left} days left`;
    case "closing_soon": return o.days_left === 0 ? "Closes today" : `Closing soon, ${o.days_left} days left`;
    case "expired": return `Closed ${Math.abs(o.days_left ?? 0)} days ago`;
    default: return "Deadline not published";
  }
}
