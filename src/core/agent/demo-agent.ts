import { longDate } from "../dates.ts";
import { CIP_FAMILIES } from "../cip.ts";
import type { Citation } from "../citations.ts";
import { requiresUsStatus, withStatus } from "../opportunities.ts";
import { parseResumeText } from "../resume.ts";
import { displayName, fmtInt, fmtPct, fmtUsd, normalise, STATES } from "../text.ts";
import {
  compactOpportunity, matchResume, runTool, type MatchResult, type ToolContext, type ToolName,
} from "../tools.ts";
import type { OpportunityWithStatus, University } from "../types.ts";
import { programShare } from "../universities.ts";
import { chunkText, sleep, type ChatEvent, type ChatProfile, type ChatTurn } from "./events.ts";
import { isCreative, parse, type ParsedQuery } from "./intent.ts";
import { verifyAnswer } from "./verify.ts";

/**
 * The demo agent: a deterministic planner that picks tools from the parsed question, runs
 * them, and writes the answer only from what the tools returned. Used when no LLM key is
 * configured, when Groq is rate limited, and in the browser when the API is unreachable.
 */
export interface AgentRun {
  answer: string;
  citations: Citation[];
  tools: { name: ToolName; args: unknown }[];
  intent: ParsedQuery["intent"];
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export { longDate };

const cite = (u: University) => `[[${u.id}]]`;
const ocite = (o: OpportunityWithStatus) => `[[O:${o.id}]]`;
const nr = "not reported";
const pct = (v: number | null) => (v === null ? nr : fmtPct(v));
const usd = (v: number | null) => (v === null ? nr : fmtUsd(v));

function controlWord(u: University) {
  return u.control === "public" ? "public" : "private nonprofit";
}

const noDot = (s: string) => s.replace(/\.\s*$/, "");

function deadlineLine(o: OpportunityWithStatus): string {
  if (!o.deadline) return `Deadline not published in the record${o.deadline_note ? `. ${noDot(o.deadline_note)}` : ""}`;
  const when = longDate(o.deadline);
  if (o.status === "expired") return `Closed on ${when}${o.deadline_note ? `. ${noDot(o.deadline_note)}` : ""}`;
  const left = o.days_left === 0 ? "closes today" : `${o.days_left} days left`;
  return `Deadline ${when} (${left})${o.deadline_note && !o.deadline_note.startsWith(MONTHS[Number(o.deadline.slice(5, 7)) - 1]) ? `. ${noDot(o.deadline_note)}` : ""}`;
}

function oppBlock(o: OpportunityWithStatus, international: boolean): string {
  const lines = [`**${o.title}** ${ocite(o)}`, `${o.organization}. ${deadlineLine(o)}.`];
  if (o.amount) lines.push(`Award: ${noDot(o.amount)}.`);
  lines.push(`Who: ${o.eligibility}`);
  if (o.citizenship) lines.push(`${international && requiresUsStatus(o) ? "Heads up, " : ""}Citizenship: ${noDot(o.citizenship)}.`);
  return lines.map((l, i) => (i === 0 ? `- ${l}` : `  ${l}`)).join("\n");
}

function introFor(p?: ChatProfile): string {
  const who = p?.name ? `${p.name}, ` : "";
  return who ? who.charAt(0).toUpperCase() + who.slice(1) : "";
}

export function runDemoAgent(ctx: ToolContext, messages: ChatTurn[], profile?: ChatProfile): AgentRun {
  const last = messages[messages.length - 1]?.content ?? "";
  const history = messages.slice(0, -1);
  const q = parse(last, history, ctx.unis, profile);
  const tools: AgentRun["tools"] = [];
  const citations = new Map<string, Citation>();
  const call = (name: ToolName, args: Record<string, unknown>) => {
    const clean = Object.fromEntries(Object.entries(args).filter(([, v]) => v !== undefined && v !== null));
    tools.push({ name, args: clean });
    const out = runTool(ctx, name, clean);
    for (const c of out.citations) citations.set(c.id, c);
    return out.result as Record<string, unknown>;
  };
  let answer: string;

  switch (q.intent) {
    case "off_topic":
      answer = offTopic(q, ctx);
      break;
    case "smalltalk":
      answer = smalltalk(last, ctx, profile);
      break;
    case "help":
      answer = help(ctx);
      break;
    case "resume":
      answer = resumeAnswer(ctx, last, profile, tools, citations);
      break;
    case "opportunities":
      answer = opportunitiesAnswer(ctx, q, profile, call);
      break;
    case "compare":
      call("compare_universities", { names_or_ids: q.schools.map((u) => u.id) });
      answer = compareAnswer(q);
      break;
    case "detail": {
      const u = q.schools[0];
      call("get_university", { name_or_id: u.id });
      const local = ctx.opps.search({ university: u.id, limit: 20 }, ctx.today).results.filter((o) => o.university_ref === u.id);
      answer = detailAnswer(u, q, local.length, profile);
      break;
    }
    case "unknown_school": {
      const r = call("search_universities", { query: q.unknownSchool ?? last, limit: 3 }) as { results: { id: string; name: string }[] };
      answer = unknownSchoolAnswer(q.unknownSchool ?? last, r.results.map((x) => ctx.unis.get(x.id)!).filter(Boolean), ctx);
      break;
    }
    case "count": {
      const r = call("search_universities", { state: q.state ?? undefined, control: q.control ?? undefined, field: q.cip ? CIP_FAMILIES[q.cip] : undefined, max_tuition: q.maxTuition ?? undefined, in_state: q.inState || undefined, limit: 3 }) as { total_matches: number };
      answer = countAnswer(q, r.total_matches, ctx);
      break;
    }
    case "list": {
      const args = {
        state: q.state ?? undefined, control: q.control ?? undefined,
        field: q.cip ? CIP_FAMILIES[q.cip] : undefined, max_tuition: q.maxTuition ?? undefined,
        in_state: q.inState || undefined, max_admission_rate: q.maxAdmission ?? undefined,
        sort: q.sort ?? undefined, limit: q.limit,
      };
      const r = call("search_universities", args) as { total_matches: number };
      const shown = [...citations.values()].filter((c) => c.kind === "university").map((c) => ctx.unis.get(c.id)!);
      answer = listAnswer(q, shown, r.total_matches, ctx);
      break;
    }
    default: {
      const r = call("search_universities", { query: last, limit: 3 }) as { total_matches: number };
      const shown = [...citations.values()].map((c) => ctx.unis.get(c.id)).filter((u): u is University => Boolean(u));
      answer = shown.length && r.total_matches <= 20
        ? `I wasn't sure what you meant, so I searched the university database for "${last.trim()}". Closest matches:\n\n${shown.map((u) => `- **${displayName(u.name)}** ${cite(u)}, ${u.city}, ${u.state}`).join("\n")}\n\nAsk about one of them, or try one of these:\n${examples()}`
        : `I can only answer from my database of ${fmtInt(ctx.unis.size)} universities and ${ctx.opps.all.length} verified opportunities, and I couldn't match that question to either. Try something like:\n${examples()}`;
      if (!(shown.length && r.total_matches <= 20)) citations.clear();
    }
  }
  return { answer, citations: [...citations.values()], tools, intent: q.intent };
}

function examples() {
  return [
    "- Compare UToledo and Ohio State for computer science",
    "- Find CS scholarships due in the next 60 days",
    "- Cheapest public universities in Ohio for in-state students",
    "- Research programs open to international students",
  ].join("\n");
}

function offTopic(q: ParsedQuery, ctx: ToolContext) {
  const creative = isCreative(` ${normalise(q.text)} `);
  const lead = creative
    ? "I don't write poems, stories, songs or other creative pieces. I stick to facts from verified records, so nothing I say is made up."
    : "That's outside what I can help with. I only answer questions about U.S. universities and student opportunities, from verified records.";
  const u = q.schools[0];
  const st = q.state ?? (u ? u.state : null);
  const ideas = u
    ? [
        `- Tell me about ${displayName(u.name)}`,
        `- Scholarships and internships for ${displayName(u.name)} students`,
        `- Compare ${displayName(u.name)} with another school`,
      ].join("\n")
    : st
      ? [
          `- Cheapest public universities in ${STATES[st]} for in-state students`,
          `- Scholarships open to students in ${STATES[st]}`,
          `- Largest universities in ${STATES[st]}`,
        ].join("\n")
      : examples();
  return `${lead}\n\nHere's what I can do instead, using ${fmtInt(ctx.unis.size)} universities from the College Scorecard and ${ctx.opps.all.length} hand-checked opportunities:\n${ideas}`;
}

function smalltalk(text: string, ctx: ToolContext, p?: ChatProfile) {
  if (/thank|thanks|^ty\b/i.test(text)) return "Anytime. If you want, give me your major and year and I'll look for deadlines that fit you.";
  const hi = p?.name ? `Hi ${p.name}!` : "Hi!";
  return `${hi} I'm OpportunityAgent. I help students find universities, scholarships, internships and research programs, and I only answer from verified records: ${fmtInt(ctx.unis.size)} U.S. universities from the Department of Education's College Scorecard and ${ctx.opps.all.length} hand-checked opportunities.\n\nYou could ask me:\n${examples()}`;
}

function help(ctx: ToolContext) {
  return [
    "Here's how I work.",
    "",
    `**My data.** ${fmtInt(ctx.unis.size)} four-year U.S. universities from the U.S. Department of Education College Scorecard (release dated ${longDate(ctx.unis.meta.data_release)}), plus ${ctx.opps.all.length} scholarships, internships, research programs and aid deadlines that were each checked against the official page.`,
    "",
    "**My rule.** Every number or deadline I give you comes from one of those records, and the little chip next to it opens the source. If something isn't in my data, I say so instead of guessing.",
    "",
    "**What I can do.**",
    "- Look up a school: tuition, admission rate, net price, graduation rate, earnings, top majors",
    "- Compare 2 to 4 schools side by side",
    "- Filter and rank schools by state, cost, selectivity or field",
    "- Find upcoming deadlines, and flag ones limited to U.S. citizens if you tell me you're international",
    "- Read your resume and rank the opportunities that fit it",
  ].join("\n");
}

function detailAnswer(u: University, q: ParsedQuery, localOpps: number, p?: ChatProfile): string {
  const name = displayName(u.name);
  const out: string[] = [];
  const focus = q.aspects;
  const inState = q.inState || (p?.state && p.state.toUpperCase() === u.state);
  if (focus.length && focus.length <= 2 && !focus.includes("programs")) {
    out.push(`${p?.name ? `${p.name}, here's` : "Here's"} what the College Scorecard record says for **${name}** ${cite(u)}:`);
  } else {
    out.push(`**${name}** ${cite(u)} is a ${controlWord(u)} university in ${u.city}, ${STATES[u.state] ?? u.state} with about ${fmtInt(u.size)} degree-seeking undergraduates.`);
  }
  out.push("");
  const rows: [string, string][] = [];
  const want = (a: string) => !focus.length || focus.includes(a as never) || focus.length > 2;
  if (want("admission")) rows.push(["Admission rate", pct(u.admission_rate)]);
  if (want("tuition")) {
    rows.push(["In-state tuition & fees", usd(u.tuition_in_state)]);
    rows.push(["Out-of-state tuition & fees", usd(u.tuition_out_state)]);
  }
  if (want("tuition") || want("net_price")) rows.push(["Average net price (after aid)", usd(u.net_price)]);
  if (want("grad")) rows.push(["Graduation rate", pct(u.grad_rate)]);
  if (want("earnings")) rows.push(["Median earnings 10 years after entry", usd(u.median_earnings_10y)]);
  if (want("intl")) rows.push(["International undergrads", pct(u.intl_share)]);
  if (want("first_gen")) rows.push(["First-generation students", pct(u.first_gen_share)]);
  if (want("size") && focus.length) rows.push(["Undergraduates", fmtInt(u.size)]);
  if (rows.length) {
    out.push("| | |", "|---|---|", ...rows.map(([k, v]) => `| ${k} | ${v} |`), "");
  }
  if (want("programs") || q.cip) {
    if (q.cip) {
      const s = programShare(u, q.cip);
      out.push(
        s > 0
          ? `${CIP_FAMILIES[q.cip]} is one of its top programs: ${fmtPct(s)} of bachelor's degrees awarded.`
          : `${CIP_FAMILIES[q.cip]} is not among its five largest programs in the Scorecard data, so I can't tell you how big it is there.`,
      );
    }
    if (u.top_programs.length) {
      out.push(`Largest programs by share of bachelor's degrees: ${u.top_programs.slice(0, 4).map((x) => `${x.title} (${fmtPct(x.share)})`).join(", ")}.`);
    }
    out.push("");
  }
  const missing = rows.filter(([, v]) => v === nr).map(([k]) => k.toLowerCase());
  if (missing.length) out.push(`The Scorecard file doesn't report ${missing.join(" or ")} for this school, so I've left ${missing.length > 1 ? "those" : "that"} blank rather than guess.`, "");
  if (focus.includes("tuition") || !focus.length) {
    out.push(
      inState
        ? "Tip: the average net price is what students actually pay after grants, and it's usually the better number to plan around."
        : "Tip: tuition here is the sticker price for the whole school, not per major. The average net price is what students pay after grants.",
    );
  }
  if (p?.international || q.international) {
    out.push("Since you mentioned being an international student: you'll usually pay the out-of-state rate, and federal aid (the FAFSA) isn't available to F-1 students, so ask the school directly about international merit awards.");
  }
  if (localOpps) out.push(`I also have ${localOpps} verified ${localOpps === 1 ? "opportunity" : "opportunities"} specific to ${name}. Ask "scholarships at ${name}" to see them.`);
  if (u.website) out.push(`Official site: ${u.website}`);
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function compareAnswer(q: ParsedQuery): string {
  const us = q.schools.slice(0, 4);
  const head = `| | ${us.map((u) => `${displayName(u.name)} ${cite(u)}`).join(" | ")} |`;
  const sep = `|---|${us.map(() => "---").join("|")}|`;
  const row = (label: string, f: (u: University) => string) => `| ${label} | ${us.map(f).join(" | ")} |`;
  const rows = [
    row("Type", (u) => `${controlWord(u)}, ${u.state}`),
    row("Undergraduates", (u) => fmtInt(u.size)),
    row("Admission rate", (u) => pct(u.admission_rate)),
    row("In-state tuition", (u) => usd(u.tuition_in_state)),
    row("Out-of-state tuition", (u) => usd(u.tuition_out_state)),
    row("Average net price", (u) => usd(u.net_price)),
    row("Graduation rate", (u) => pct(u.grad_rate)),
    row("Median earnings (10 yr)", (u) => usd(u.median_earnings_10y)),
    row("International undergrads", (u) => pct(u.intl_share)),
  ];
  if (q.cip) rows.push(row(`${CIP_FAMILIES[q.cip]} share of degrees`, (u) => (programShare(u, q.cip!) > 0 ? fmtPct(programShare(u, q.cip!)) : "not in top 5")));
  const notes: string[] = [];
  const best = (label: string, f: (u: University) => number | null, low: boolean, fmt: (n: number) => string) => {
    const vals = us.map((u) => ({ u, v: f(u) })).filter((x): x is { u: University; v: number } => x.v !== null);
    if (vals.length < 2) return;
    vals.sort((a, b) => (low ? a.v - b.v : b.v - a.v));
    if (vals[0].v === vals[1].v) return;
    notes.push(`- ${label}: **${displayName(vals[0].u.name)}** at ${fmt(vals[0].v)}`);
  };
  // Two schools: comparatives ("Lower"); three or more: superlatives ("Lowest").
  const two = us.length === 2;
  const low = two ? "Lower" : "Lowest";
  const high = two ? "Higher" : "Highest";
  const large = two ? "Larger" : "Largest";
  best(`${low} ${q.inState ? "in-state" : "out-of-state"} tuition`, (u) => (q.inState ? u.tuition_in_state : u.tuition_out_state), true, fmtUsd);
  best(`${low} average net price`, (u) => u.net_price, true, fmtUsd);
  best(`${high} graduation rate`, (u) => u.grad_rate, false, fmtPct);
  best(`${high} median earnings`, (u) => u.median_earnings_10y, false, fmtUsd);
  if (q.cip) best(`${large} ${CIP_FAMILIES[q.cip]} share`, (u) => programShare(u, q.cip!) || null, false, fmtPct);
  const out = [
    `Here's a side-by-side from the College Scorecard records${q.cip ? `, with ${CIP_FAMILIES[q.cip]} called out` : ""}:`,
    "",
    head, sep, ...rows, "",
  ];
  if (notes.length) out.push("Quick read:", ...notes, "");
  if (q.cip) out.push("Note that Scorecard tuition is set for the whole school, so CS students pay the same listed tuition as everyone else; some programs add their own fees, which this data doesn't cover.");
  else out.push("Note that tuition is the sticker price; the net price is the average actually paid after grants.");
  return out.join("\n");
}

function unknownSchoolAnswer(name: string, near: University[], ctx: ToolContext): string {
  const n = normalise(name);
  const generic = new Set(["university", "college", "institute", "state", "of", "the", "school", "technology"]);
  const words = n.split(" ").filter((w) => w.length > 3 && !generic.has(w));
  const close = near.filter((u) => normalise(u.name).split(" ").some((w) => words.includes(w))).slice(0, 3);
  const out = [
    `I couldn't find **${name}** in my database, so I can't give you verified numbers for it. My data covers ${fmtInt(ctx.unis.size)} accredited four-year public and nonprofit universities with at least 500 undergraduates; community colleges, for-profit schools, very small colleges and schools outside the U.S. aren't included.`,
  ];
  if (close.length) out.push("", "Did you mean one of these?", ...close.map((u) => `- **${displayName(u.name)}** ${cite(u)}, ${u.city}, ${u.state}`));
  out.push("", "If it's a U.S. school, its official numbers should be on collegescorecard.ed.gov.");
  return out.join("\n");
}

function countAnswer(q: ParsedQuery, total: number, ctx: ToolContext): string {
  const parts = [q.control === "public" ? "public" : q.control === "private_nonprofit" ? "private nonprofit" : "", "universities"];
  const where = q.state ? ` in ${STATES[q.state]}` : "";
  const field = q.cip ? ` where ${CIP_FAMILIES[q.cip]} is a top-5 program` : "";
  const cost = q.maxTuition ? ` with ${q.inState ? "in-state" : "out-of-state"} tuition at or under ${fmtUsd(q.maxTuition)}` : "";
  return `My database has **${fmtInt(total)}** ${parts.filter(Boolean).join(" ")}${where}${field}${cost}, out of ${fmtInt(ctx.unis.size)} total. Want me to list the biggest ones, or sort them by cost?`;
}

function listAnswer(q: ParsedQuery, shown: University[], total: number, ctx: ToolContext): string {
  if (!shown.length) {
    return `No schools in my database match all of that${q.state ? ` in ${STATES[q.state]}` : ""}. Try loosening one filter, like the tuition cap.`;
  }
  const by: Record<string, string> = {
    tuition: q.inState ? "lowest in-state tuition" : "lowest out-of-state tuition", net_price: "lowest average net price",
    selectivity: "lowest admission rate", admission_rate: "highest admission rate", earnings: "highest median earnings",
    value: "earnings per dollar of net price", grad_rate: "highest graduation rate", size: "most undergraduates",
    intl_share: "largest share of international undergrads", first_gen_share: "largest share of first-generation students",
    program_share: q.cip ? `largest share of ${CIP_FAMILIES[q.cip]} degrees` : "size",
  };
  const sortKey = q.sort ?? (q.cip ? "program_share" : "size");
  const filters = [
    q.control === "public" ? "public" : q.control === "private_nonprofit" ? "private nonprofit" : "",
    q.state ? `in ${STATES[q.state]}` : "",
    q.cip ? `strong in ${CIP_FAMILIES[q.cip]}` : "",
    q.maxTuition ? `${q.inState ? "in-state" : "out-of-state"} tuition under ${fmtUsd(q.maxTuition)}` : "",
  ].filter(Boolean).join(", ");
  const cols = ["School", "Location", q.inState ? "In-state tuition" : "Out-of-state tuition", "Net price", "Admission", "Grad rate"];
  const extra = sortKey === "earnings" || sortKey === "value" ? "Median earnings" : sortKey === "intl_share" ? "International" : q.cip ? `${CIP_FAMILIES[q.cip]} share` : null;
  if (extra) cols.push(extra);
  const lines = [
    `I found **${fmtInt(total)}** ${total === 1 ? "school" : "schools"}${filters ? ` (${filters})` : ""}. Here are the top ${shown.length} by ${by[sortKey] ?? "size"}:`,
    "",
    `| ${cols.join(" | ")} |`,
    `|${cols.map(() => "---").join("|")}|`,
    ...shown.map((u) => {
      const cells = [
        `${displayName(u.name)} ${cite(u)}`, `${u.city}, ${u.state}`, usd(q.inState ? u.tuition_in_state : u.tuition_out_state),
        usd(u.net_price), pct(u.admission_rate), pct(u.grad_rate),
      ];
      if (extra === "Median earnings") cells.push(usd(u.median_earnings_10y));
      else if (extra === "International") cells.push(pct(u.intl_share));
      else if (extra && q.cip) cells.push(fmtPct(programShare(u, q.cip)));
      return `| ${cells.join(" | ")} |`;
    }),
    "",
  ];
  if (sortKey === "selectivity") lines.push("A low admission rate means it's harder to get in, not that it's a better fit for you.");
  if (sortKey === "tuition" && !q.inState) lines.push("These use out-of-state tuition. Tell me your home state, or say \"in-state\", and I'll re-rank them.");
  if (total > shown.length) lines.push(`Say "show 10" or add a filter (state, budget, major) to narrow ${fmtInt(total)} results.`);
  void ctx;
  return lines.join("\n").trim();
}

type Caller = (name: ToolName, args: Record<string, unknown>) => Record<string, unknown>;

function fieldQuery(cip: string | null): string | undefined {
  const m: Record<string, string> = { "11": "cs", "14": "engineering", "15": "engineering", "26": "biology", "27": "math", "40": "physics chemistry", "51": "health", "45": "policy" };
  return cip ? m[cip] : undefined;
}

function opportunitiesAnswer(ctx: ToolContext, q: ParsedQuery, p: ChatProfile | undefined, call: Caller): string {
  const school = q.schools[0];
  const international = q.international;
  const topic = fieldQuery(q.cip);
  const n = ` ${normalise(q.text)} `;
  const keyword = [topic, n.includes(" study abroad ") ? "study abroad" : undefined, n.includes(" nasa ") ? "nasa" : undefined, n.includes(" transfer ") ? "transfer" : undefined, n.includes(" first gen") ? "first gen" : undefined]
    .filter(Boolean).join(" ") || undefined;
  const named = q.namedPrograms.filter((x) => !/^(UToledo|OSU|MIT)$/i.test(x));
  const args = {
    query: named.length ? named.join(" ") : keyword,
    type: q.oppType ?? undefined,
    upcoming: q.withinDays ? true : undefined,
    within_days: q.withinDays ?? undefined,
    university: school?.id,
    international: international || undefined,
    include_expired: named.length ? true : undefined,
    limit: school ? 10 : 6,
  };
  const r = call("search_opportunities", args) as { results: ReturnType<typeof compactOpportunity>[]; total_matches: number };
  const st = (id: string) => withStatus(ctx.opps.get(id)!, ctx.today);
  let results = r.results.map((x) => st(x.id));

  // A named program the database doesn't have: say so, never improvise its deadline.
  if (named.length) {
    const hit = results.filter((o) => named.some((nm) => normalise(`${o.title} ${o.organization} ${o.tags.join(" ")}`).includes(normalise(nm))));
    if (!hit.length) {
      const out = [
        `**${named.join(", ")}** isn't in my verified database, so I can't confirm ${named.length > 1 ? "their" : "its"} deadline or eligibility. Please check the official page directly; I'd rather tell you that than guess a date.`,
      ];
      const fallback = call("search_opportunities", { type: q.oppType ?? undefined, upcoming: true, international: international || undefined, query: keyword, limit: 4 }) as { results: { id: string }[] };
      const alts = fallback.results.map((x) => st(x.id));
      if (alts.length) out.push("", `Here are verified ${q.oppType === "research" ? "research programs" : q.oppType ? `${q.oppType}s` : "opportunities"} with published deadlines that you could look at instead:`, "", ...alts.map((o) => oppBlock(o, international)));
      return out.join("\n");
    }
    results = hit;
  }

  if (!results.length) {
    const window = q.withinDays ? ` with a deadline in the next ${q.withinDays} days` : "";
    const what = `${topic ? `${topic.toUpperCase() === "CS" ? "CS" : topic} ` : ""}${q.oppType ? `${q.oppType === "aid" ? "financial aid deadlines" : `${q.oppType}s`}` : "opportunities"}`;
    const out = [`I don't have any verified ${what}${school ? ` for ${displayName(school.name)}` : ""}${window}${international ? " that are open to international students" : ""}.`];
    if (q.withinDays) {
      const later = call("search_opportunities", { ...args, within_days: undefined, upcoming: true }) as { results: { id: string }[] };
      const lo = later.results.map((x) => st(x.id));
      if (lo.length) out.push("", "These are the next ones after that window:", "", ...lo.slice(0, 4).map((o) => oppBlock(o, international)));
    }
    out.push("", "My opportunity list is small on purpose (each one is checked by hand), so it's worth asking your school's financial aid and undergraduate research offices too.");
    return out.join("\n");
  }

  const label = q.oppType === "aid" ? "financial aid deadlines" : q.oppType ? `${q.oppType === "research" ? "research programs" : `${q.oppType}s`}` : "opportunities";
  const window = q.withinDays ? ` due in the next ${q.withinDays} days` : "";
  if (school) return schoolScopedAnswer(school, results, { label, window, topic, international, p });
  const intro = `${introFor(p)}I found ${r.total_matches} verified ${topic === "cs" ? "CS-relevant " : topic ? `${topic} ` : ""}${label}${window}${international ? " that don't require U.S. citizenship or residency" : ""}. Soonest first:`;
  const out = [intro.charAt(0).toUpperCase() + intro.slice(1), "", ...results.map((o) => oppBlock(o, international))];
  const restricted = results.filter(requiresUsStatus).length;
  if (!international && restricted) out.push("", `${restricted === 1 ? "One of these is" : `${restricted} of these are`} limited to U.S. citizens or residents. If you're an international student, tell me and I'll filter ${restricted === 1 ? "it" : "them"} out.`);
  if (international) out.push("", "As an international student, also ask your school's international office about on-campus jobs and CPT for internships; those rules depend on your visa, which I can't check.");
  if (results.some((o) => !o.deadline)) out.push("", "Where a deadline says \"not published\", the official page didn't list a date when it was last checked. Don't assume one.");
  out.push("", "Click a chip to see the source page and when it was last verified.");
  return out.join("\n");
}

/**
 * "Scholarships at UToledo": keep the school's own awards apart from national ones its
 * students can also apply to, and say plainly when the index has none of the former.
 */
function schoolScopedAnswer(
  school: University,
  results: OpportunityWithStatus[],
  o: { label: string; window: string; topic: string | undefined; international: boolean; p: ChatProfile | undefined },
): string {
  const name = displayName(school.name);
  const what = `${o.topic === "cs" ? "CS-relevant " : o.topic ? `${o.topic} ` : ""}${o.label}`;
  const own = results.filter((x) => x.scope === "institutional");
  const state = results.filter((x) => x.scope === "state");
  const national = results.filter((x) => x.scope === "national");
  const intl = o.international ? " that don't require U.S. citizenship or residency" : "";
  const out: string[] = [`${introFor(o.p)}Here's what I have for ${name} students${o.window}${intl}, split by who runs it.`, ""];

  out.push(`**School-specific: run by ${name}**`, "");
  if (own.length) out.push(...own.map((x) => oppBlock(x, o.international)));
  else out.push(`I don't have any ${name}-specific ${what}${o.window} in my verified index yet. That doesn't mean there are none: check ${name}'s financial aid and undergraduate research offices.`);
  if (state.length) {
    out.push("", `**State programs: for ${school.state} residents**`, "", ...state.map((x) => oppBlock(x, o.international)));
  }
  out.push("", `**National: open to students at any eligible school, including ${name}**`, "");
  if (national.length) out.push(...national.map((x) => oppBlock(x, o.international)));
  else out.push(`No national ${what}${o.window}${intl} in my verified index.`);

  const restricted = results.filter(requiresUsStatus).length;
  if (!o.international && restricted) out.push("", `${restricted === 1 ? "One of these is" : `${restricted} of these are`} limited to U.S. citizens or residents. If you're an international student, tell me and I'll filter ${restricted === 1 ? "it" : "them"} out.`);
  if (results.some((x) => !x.deadline)) out.push("", "Where a deadline says \"not published\", the official page didn't list a date when it was last checked. Don't assume one.");
  out.push("", "Click a chip to see the source page and when it was last verified.");
  return out.join("\n");
}

function resumeAnswer(
  ctx: ToolContext, text: string, p: ChatProfile | undefined,
  tools: AgentRun["tools"], citations: Map<string, Citation>,
): string {
  const pasted = text.length > 400 ? text : undefined;
  if (!pasted && !p?.resume) {
    return "Upload your resume with the paperclip button (PDF or TXT) and I'll read it, pull out your major, GPA, year and skills, and rank the opportunities that fit. It stays in your browser session; nothing is stored on a server.";
  }
  const args = pasted ? { resume_text: pasted } : {};
  tools.push({ name: "match_resume_to_opportunities", args: pasted ? { resume_text: `${pasted.slice(0, 40)}...` } : {} });
  const out = matchResume({ ...ctx, profile: { ...ctx.profile, resume: p?.resume ?? (pasted ? parseResumeText(pasted) : undefined) } }, args);
  for (const c of out.citations) citations.set(c.id, c);
  return resumeText(out.raw, p);
}

function resumeText(m: MatchResult, p?: ChatProfile): string {
  const pr = m.profile!;
  const facts = [
    pr.major ? `**${pr.major}** major` : null,
    pr.class_standing ? pr.class_standing.replace("_", " ") : null,
    pr.gpa !== null ? `GPA ${pr.gpa}` : null,
    pr.grad_year ? `graduating ${pr.grad_year}` : null,
  ].filter(Boolean);
  const out = [
    `${p?.name ? `Thanks ${p.name}. ` : ""}Here's what I read from your resume: ${facts.length ? facts.join(", ") : "I couldn't find a major, GPA or graduation year, so the matches below are broad"}.${pr.skills.length ? ` Skills I spotted: ${pr.skills.slice(0, 10).join(", ")}.` : ""}`,
    "",
  ];
  const gaps = [
    !pr.experience.internship && "no internship yet",
    !pr.experience.research && "no research experience yet",
    pr.gpa === null && "no GPA listed (many programs ask for one)",
  ].filter(Boolean);
  if (gaps.length) out.push(`Gaps worth closing: ${gaps.join(", ")}.`, "");
  if (m.matches.length) {
    out.push("**Best matches, ranked:**", "");
    m.matches.forEach((x, i) => {
      out.push(`${i + 1}. ${oppBlock(x.opportunity, Boolean(pr.international)).slice(2)}`);
      if (x.reasons.length) out.push(`   Why: ${x.reasons.join("; ")}.`);
      if (x.blockers.length) out.push(`   Watch out: ${x.blockers.join("; ")}.`);
    });
    out.push("");
  } else {
    out.push("None of my verified opportunities are a clear fit yet. Tell me your major and year and I'll search more broadly.", "");
  }
  if (m.programs.length && pr.major_cip) {
    out.push(`Schools where ${CIP_FAMILIES[pr.major_cip]} is an unusually large share of degrees: ${m.programs.map((u) => `${displayName(u.name)} ${cite(u)}`).join(", ")}.`, "");
  }
  out.push("Your resume text was only used for this answer. It isn't saved anywhere.");
  return out.join("\n");
}

export interface StreamOptions {
  tokenDelayMs?: number;
}

/** Run the demo agent and emit the same event stream the LLM agent does. */
export async function* streamDemoAgent(
  ctx: ToolContext, messages: ChatTurn[], profile?: ChatProfile, opts: StreamOptions = {}, notice?: string,
): AsyncGenerator<ChatEvent> {
  yield { type: "meta", mode: "demo", notice };
  const run = runDemoAgent(ctx, messages, profile);
  for (const t of run.tools) yield { type: "tool", name: t.name, args: t.args };
  yield { type: "citations", citations: run.citations };
  for (const chunk of chunkText(run.answer)) {
    yield { type: "token", text: chunk };
    if (opts.tokenDelayMs) await sleep(opts.tokenDelayMs);
  }
  const v = verifyAnswer(run.answer, run.citations, ctx.today);
  yield { type: "verify", ok: v.ok, issues: v.issues, checked: v.checked };
  yield { type: "done" };
}
