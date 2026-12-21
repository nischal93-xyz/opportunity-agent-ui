import { z } from "zod";
import { opportunityCitation, scopeLabel, universityCitation, type Citation } from "./citations.ts";
import { matchProfile, programsFor, type OpportunityMatch } from "./match.ts";
import { statusFit, type OpportunityIndex } from "./opportunities.ts";
import { parseResumeText, type ResumeProfile } from "./resume.ts";
import { displayName, fmtPct, fmtUsd, normalise } from "./text.ts";
import type { OpportunityWithStatus, University } from "./types.ts";
import { findField, IVY_LEAGUE, type SortKey, type UniversityIndex } from "./universities.ts";

export interface ToolContext {
  unis: UniversityIndex;
  opps: OpportunityIndex;
  today: string;
  profile?: { international?: boolean; state?: string; resume?: ResumeProfile; school?: string };
}

export interface ToolOutput<T = unknown> {
  /** Compact JSON for the model (numbers pre-formatted so citations match the text). */
  result: T;
  citations: Citation[];
}

const SORTS = ["relevance", "tuition", "net_price", "selectivity", "grad_rate", "earnings", "size", "intl_share", "first_gen_share", "value", "program_share"] as const;

export const toolSchemas = {
  search_universities: z.object({
    query: z.string().max(120).nullish().describe("Name or keywords, e.g. 'toledo' or 'state university'"),
    state: z.string().length(2).nullish().describe("Two-letter state code"),
    control: z.enum(["public", "private_nonprofit"]).nullish(),
    max_tuition: z.number().int().positive().nullish().describe("Maximum tuition and fees in USD"),
    in_state: z.boolean().nullish().describe("Use in-state tuition for max_tuition and sorting"),
    max_admission_rate: z.number().min(0).max(1).nullish(),
    min_admission_rate: z.number().min(0).max(1).nullish().describe("e.g. 0.9 for '90% acceptance or higher'"),
    group: z.enum(["ivy_league"]).nullish().describe("Limit to a named group of schools"),
    field: z.string().max(60).nullish().describe("Field of study, e.g. 'computer science'"),
    sort: z.enum(SORTS).nullish(),
    limit: z.number().int().min(1).max(10).nullish(),
  }),
  get_university: z.object({
    name_or_id: z.string().min(2).max(120).describe("School name, nickname (UToledo, MIT) or id like U206084"),
  }),
  compare_universities: z.object({
    names_or_ids: z.array(z.string().min(2).max(120)).min(2).max(4),
  }),
  search_opportunities: z.object({
    query: z.string().max(120).nullish().describe("Keywords such as 'computer science', 'NASA', 'study abroad'"),
    type: z.enum(["scholarship", "internship", "research", "aid"]).nullish(),
    upcoming: z.boolean().nullish().describe("Only records with a published deadline that has not passed"),
    within_days: z.number().int().min(1).max(400).nullish(),
    university: z.string().max(120).nullish().describe("Include programs specific to this school"),
    international: z.boolean().nullish().describe("Hide programs limited to U.S. citizens or residents"),
    citizenship_status: z.enum(["citizen", "permanent_resident", "international"]).nullish().describe("The student's status; each result then says if they can apply (fit_for_student)"),
    fit: z.enum(["yes", "no", "not_stated"]).nullish().describe("With citizenship_status: only records the student can (yes) or can't (no) apply to"),
    include_expired: z.boolean().nullish(),
    limit: z.number().int().min(1).max(10).nullish(),
  }),
  match_resume_to_opportunities: z.object({
    resume_text: z.string().max(60_000).nullish().describe("Raw resume text; omit to use the uploaded resume"),
    state: z.string().length(2).nullish(),
  }),
} as const;

export type ToolName = keyof typeof toolSchemas;
/** runTool drops nulls before parsing, so handlers never see them. */
type NoNull<T> = { [K in keyof T]: Exclude<T[K], null> };
export type ToolArgs<N extends ToolName> = NoNull<z.infer<(typeof toolSchemas)[N]>>;

export const toolDescriptions: Record<ToolName, string> = {
  search_universities: "Search 1,385 U.S. four-year universities (College Scorecard). Filter by state, cost, selectivity and field of study, and sort.",
  get_university: "Get one university's verified record: tuition, admission rate, net price, graduation rate, earnings, international share, top programs.",
  compare_universities: "Compare 2 to 4 universities side by side from their verified records.",
  search_opportunities: "Search verified scholarships, internships, research programs and aid. Returns deadline, status (open, closing_soon, expired, unannounced), amount and citizenship rules.",
  match_resume_to_opportunities: "Parse a resume and rank matching opportunities and strong programs for the student's field.",
};

export function compactUniversity(u: University) {
  const pct = (v: number | null) => (v === null ? "not reported" : fmtPct(v));
  const usd = (v: number | null) => (v === null ? "not reported" : fmtUsd(v));
  return {
    id: u.id,
    cite_as: `[[${u.id}]]`,
    name: displayName(u.name),
    location: `${u.city}, ${u.state}`,
    control: u.control,
    undergrads: u.size,
    admission_rate: pct(u.admission_rate),
    tuition_in_state: usd(u.tuition_in_state),
    tuition_out_of_state: usd(u.tuition_out_state),
    avg_net_price: usd(u.net_price),
    graduation_rate: pct(u.grad_rate),
    median_earnings_10y: usd(u.median_earnings_10y),
    international_share: pct(u.intl_share),
    first_gen_share: pct(u.first_gen_share),
    top_programs: u.top_programs.map((p) => `${p.title} ${fmtPct(p.share)}`),
    cs_share_of_degrees: u.cip_shares["11"] ? fmtPct(u.cip_shares["11"]) : "under 0.5%",
    engineering_share_of_degrees: u.cip_shares["14"] ? fmtPct(u.cip_shares["14"]) : "under 0.5%",
    website: u.website,
  };
}

export function compactOpportunity(o: OpportunityWithStatus) {
  return {
    id: o.id,
    cite_as: `[[O:${o.id}]]`,
    title: o.title,
    organization: o.organization,
    type: o.type,
    scope: o.scope,
    scope_label: scopeLabel(o),
    status: o.status,
    deadline: o.deadline ?? "not published",
    days_left: o.days_left,
    deadline_note: o.deadline_note,
    amount: o.amount ?? "not stated on source",
    citizenship: o.citizenship ?? "not stated on source",
    eligibility: o.eligibility,
    url: o.url,
  };
}

function resolveSchool(ctx: ToolContext, name?: string): University | undefined {
  if (!name) return undefined;
  return ctx.unis.lookup(name);
}

export function searchUniversities(ctx: ToolContext, a: ToolArgs<"search_universities">): ToolOutput {
  const cip = a.field ? findField(a.field) ?? undefined : undefined;
  const sort: SortKey | undefined = a.sort ?? (cip ? "program_share" : undefined);
  const r = ctx.unis.search({
    q: a.query, state: a.state?.toUpperCase(), control: a.control, max_tuition: a.max_tuition,
    in_state: a.in_state, max_admission_rate: a.max_admission_rate,
    min_admission_rate: a.min_admission_rate, ids: a.group === "ivy_league" ? IVY_LEAGUE : undefined,
    cip, sort, limit: a.limit ?? 5,
  });
  // Say why each school matched a name search: its name, or only its city ("Miami" -> FIU).
  const qn = a.query ? normalise(a.query) : "";
  const matched = (u: University) => {
    if (!qn) return undefined;
    if (normalise(u.name).includes(qn)) return "name";
    if (normalise(u.city).includes(qn)) return "city";
    return "keywords";
  };
  return {
    result: {
      total_matches: r.total, field_cip: cip ?? null,
      ...(a.group === "ivy_league" ? { group: "Ivy League (8 schools)" } : {}),
      results: r.results.map((u) => ({ ...compactUniversity(u), ...(qn ? { matched_on: matched(u) } : {}) })),
    },
    citations: r.results.map(universityCitation),
  };
}

export function getUniversity(ctx: ToolContext, a: ToolArgs<"get_university">): ToolOutput {
  const u = resolveSchool(ctx, a.name_or_id);
  if (!u) return { result: { found: false, query: a.name_or_id, note: "Not in the database. Do not state any figures for it." }, citations: [] };
  return { result: { found: true, university: compactUniversity(u) }, citations: [universityCitation(u)] };
}

export function compareUniversities(ctx: ToolContext, a: ToolArgs<"compare_universities">): ToolOutput {
  const found: University[] = [];
  const missing: string[] = [];
  for (const n of a.names_or_ids) {
    const u = resolveSchool(ctx, n);
    if (u && !found.some((f) => f.id === u.id)) found.push(u);
    else if (!u) missing.push(n);
  }
  return {
    result: { universities: found.map(compactUniversity), not_found: missing },
    citations: found.map(universityCitation),
  };
}

export function searchOpportunities(ctx: ToolContext, a: ToolArgs<"search_opportunities">): ToolOutput {
  const school = resolveSchool(ctx, a.university);
  const r = ctx.opps.search(
    {
      q: a.query, type: a.type, upcoming: a.upcoming, within_days: a.within_days,
      university: school?.id, university_state: school?.state, international: a.international ?? ctx.profile?.international,
      status: a.citizenship_status, fit: a.fit,
      include_expired: a.include_expired, limit: a.limit ?? 6,
    },
    ctx.today,
  );
  const fitLabel = { yes: "yes, the record names this status", no: "no, the record excludes this status", not_stated: "the official page lists no citizenship requirement" };
  return {
    result: {
      today: ctx.today,
      ...(school ? { school: { id: school.id, name: displayName(school.name) }, school_specific_matches: r.results.filter((o) => o.scope === "institutional").length } : {}),
      total_matches: r.total,
      results: r.results.map((o) => ({ ...compactOpportunity(o), ...(a.citizenship_status ? { fit_for_student: fitLabel[statusFit(o, a.citizenship_status)] } : {}) })),
    },
    citations: r.results.map(opportunityCitation),
  };
}

export interface MatchResult {
  profile: ResumeProfile | null;
  matches: OpportunityMatch[];
  programs: University[];
}

export function matchResume(ctx: ToolContext, a: ToolArgs<"match_resume_to_opportunities">): ToolOutput<{
  profile: ResumeProfile | null; matches: unknown[]; strong_programs: unknown[]; note?: string;
}> & { raw: MatchResult } {
  const profile = a.resume_text ? parseResumeText(a.resume_text) : ctx.profile?.resume ?? null;
  if (!profile) {
    return {
      result: { profile: null, matches: [], strong_programs: [], note: "No resume provided. Ask the student to upload one." },
      citations: [],
      raw: { profile: null, matches: [], programs: [] },
    };
  }
  if (ctx.profile?.international && profile.international === null) profile.international = true;
  const school = resolveSchool(ctx, ctx.profile?.school);
  const matches = matchProfile(profile, ctx.opps, ctx.today, { university: school?.id });
  const programs = profile.major_cip ? programsFor(profile.major_cip, ctx.unis, a.state ?? ctx.profile?.state) : [];
  return {
    result: {
      profile,
      matches: matches.map((m) => ({ ...compactOpportunity(m.opportunity), why: m.reasons, blockers: m.blockers })),
      strong_programs: programs.map(compactUniversity),
    },
    citations: [...matches.map((m) => opportunityCitation(m.opportunity)), ...programs.map(universityCitation)],
    raw: { profile, matches, programs },
  };
}

/** Models often send null for "not set"; treat it as missing. */
function dropNulls(args: unknown): unknown {
  if (!args || typeof args !== "object" || Array.isArray(args)) return args ?? {};
  return Object.fromEntries(Object.entries(args).filter(([, v]) => v !== null && v !== undefined));
}

export function runTool(ctx: ToolContext, name: ToolName, args: unknown): ToolOutput {
  const parsed = toolSchemas[name].parse(dropNulls(args));
  switch (name) {
    case "search_universities": return searchUniversities(ctx, parsed as ToolArgs<"search_universities">);
    case "get_university": return getUniversity(ctx, parsed as ToolArgs<"get_university">);
    case "compare_universities": return compareUniversities(ctx, parsed as ToolArgs<"compare_universities">);
    case "search_opportunities": return searchOpportunities(ctx, parsed as ToolArgs<"search_opportunities">);
    case "match_resume_to_opportunities": return matchResume(ctx, parsed as ToolArgs<"match_resume_to_opportunities">);
  }
}
