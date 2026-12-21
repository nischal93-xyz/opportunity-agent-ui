import { daysBetween, localIsoDate } from "./dates.ts";
import { normalise, tokens } from "./text.ts";
import type {
  Opportunity, OpportunityDataset, OpportunityStatus, OpportunityType, OpportunityWithStatus,
} from "./types.ts";

export const CLOSING_SOON_DAYS = 14;

/**
 * Today's calendar date. In a browser this is the user's local date. On a server it is
 * the server's local date (UTC on Vercel), so request handlers prefer the client's date
 * (see `resolveToday`).
 */
export function isoToday(now = new Date()): string {
  return localIsoDate(now);
}

export { daysBetween };

export function statusOf(o: Opportunity, today: string): { status: OpportunityStatus; days_left: number | null } {
  if (!o.deadline) return { status: "unannounced", days_left: null };
  const d = daysBetween(today, o.deadline);
  if (d < 0) return { status: "expired", days_left: d };
  if (d <= CLOSING_SOON_DAYS) return { status: "closing_soon", days_left: d };
  return { status: "open", days_left: d };
}

export function withStatus(o: Opportunity, today: string): OpportunityWithStatus {
  return { ...o, ...statusOf(o, today) };
}

export function dedupeKey(o: Pick<Opportunity, "organization" | "title">): string {
  return `${normalise(o.organization)}|${normalise(o.title)}`;
}

/** Merge duplicates: the most recently verified record wins; tags are unioned. */
export function dedupe(list: Opportunity[]): { kept: Opportunity[]; dropped: string[] } {
  const byKey = new Map<string, Opportunity>();
  const byId = new Map<string, string>();
  const dropped: string[] = [];
  for (const o of list) {
    const key = byId.has(o.id) ? byId.get(o.id)! : dedupeKey(o);
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, o);
      byId.set(o.id, key);
      continue;
    }
    const winner = o.last_verified > prev.last_verified ? o : prev;
    const loser = winner === o ? prev : o;
    byKey.set(key, { ...winner, tags: [...new Set([...winner.tags, ...loser.tags])] });
    byId.set(o.id, key);
    dropped.push(loser.id);
  }
  return { kept: [...byKey.values()], dropped };
}

export interface OpportunitySearch {
  q?: string;
  type?: OpportunityType;
  /** Only open or closing-soon records with a published deadline. */
  upcoming?: boolean;
  /** Only records with a deadline within this many days. */
  within_days?: number;
  university?: string;
  /** The school's state, so state programs for other states are left out. */
  university_state?: string;
  /** Hide records the student cannot apply to as a non-U.S. citizen. */
  international?: boolean;
  /** With `fit`: keep only records that are (or aren't) open to this status. */
  status?: UsStatus;
  fit?: StatusFit;
  include_expired?: boolean;
  limit?: number;
}

/** Citizenship notes that start like this restrict the whole program to U.S. citizens / residents. */
const CITIZEN_ONLY = /^(u\.s\. citizens|requires fafsa)/i;

/** True when the record says it is limited to U.S. citizens / residents. */
export function requiresUsStatus(o: Opportunity): boolean {
  return Boolean(o.citizenship && CITIZEN_ONLY.test(o.citizenship));
}

export type UsStatus = "citizen" | "permanent_resident" | "international";
export type StatusFit = "yes" | "no" | "not_stated";

/**
 * Can a student with this status apply, going only by the record's citizenship text?
 * "not_stated" when the source page gave no rule. Permanent residents count as "eligible
 * noncitizens" for the FAFSA, so FAFSA-gated records are a yes for them.
 */
export function statusFit(o: Opportunity, status: UsStatus): StatusFit {
  const c = (o.citizenship ?? "").toLowerCase();
  if (!c) return "not_stated";
  if (/for international/.test(c)) return status === "international" ? "yes" : "no";
  if (status === "citizen") return /citizen|fafsa/.test(c) ? "yes" : "not_stated";
  if (status === "permanent_resident") return /permanent resident|eligible noncitizen|fafsa/.test(c) ? "yes" : /citizen/.test(c) ? "no" : "not_stated";
  return CITIZEN_ONLY.test(o.citizenship ?? "") ? "no" : "not_stated";
}

export class OpportunityIndex {
  readonly all: Opportunity[];
  readonly meta: Omit<OpportunityDataset, "opportunities">;
  private byId = new Map<string, Opportunity>();

  constructor(ds: OpportunityDataset) {
    const { opportunities, ...meta } = ds;
    this.all = opportunities;
    this.meta = meta;
    for (const o of opportunities) this.byId.set(o.id, o);
  }

  get(id: string): Opportunity | undefined {
    return this.byId.get(id.replace(/^O:/, ""));
  }

  search(s: OpportunitySearch, today: string): { total: number; results: OpportunityWithStatus[] } {
    const qt = s.q ? tokens(s.q) : [];
    let rows = this.all.map((o) => {
      const hay = ` ${normalise([o.title, o.organization, o.eligibility, o.tags.join(" "), o.type].join(" "))} `;
      const score = qt.reduce((acc, t) => acc + (hay.includes(` ${t}`) ? 1 : 0), 0);
      return { o: withStatus(o, today), score };
    });
    if (qt.length) rows = rows.filter((r) => r.score > 0);
    rows = rows.filter(({ o }) => {
      if (s.type && o.type !== s.type) return false;
      if (s.university && o.university_ref !== s.university && o.university_ref !== null) return false;
      if (s.university_state && o.scope === "state" && o.state !== s.university_state) return false;
      if (s.international && requiresUsStatus(o)) return false;
      if (s.status && s.fit && statusFit(o, s.status) !== s.fit) return false;
      if (o.status === "expired" && !s.include_expired) return false;
      if (s.upcoming && !(o.status === "open" || o.status === "closing_soon")) return false;
      if (s.within_days !== undefined && (o.days_left === null || o.days_left < 0 || o.days_left > s.within_days)) return false;
      return true;
    });
    rows.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      // School-specific records first when a school was given, then soonest deadline.
      if (s.university) {
        const sa = a.o.university_ref === s.university ? 0 : 1;
        const sb = b.o.university_ref === s.university ? 0 : 1;
        if (sa !== sb) return sa - sb;
      }
      const da = a.o.days_left ?? 10_000;
      const db = b.o.days_left ?? 10_000;
      return da - db;
    });
    return { total: rows.length, results: rows.slice(0, s.limit ?? 10).map((r) => r.o) };
  }
}
