import { OpportunityIndex, requiresUsStatus } from "./opportunities.ts";
import type { ResumeProfile } from "./resume.ts";
import { programShare, type UniversityIndex } from "./universities.ts";
import type { OpportunityWithStatus, University } from "./types.ts";

export interface OpportunityMatch {
  opportunity: OpportunityWithStatus;
  score: number;
  reasons: string[];
  blockers: string[];
}

const STEM = new Set(["11", "14", "15", "26", "27", "40", "41", "01", "03"]);

function gpaFloor(o: OpportunityWithStatus): number | null {
  const m = o.eligibility.match(/GPA (?:of )?([0-4]\.\d)/i) ?? o.eligibility.match(/([0-4]\.\d)\+?\s*(?:or higher|\(college\))/i);
  return m ? Number(m[1]) : null;
}

export function matchProfile(
  p: ResumeProfile,
  opps: OpportunityIndex,
  today: string,
  opts: { university?: string; limit?: number } = {},
): OpportunityMatch[] {
  const all = opps.search({ include_expired: false, limit: 1000, university: opts.university }, today).results;
  const out: OpportunityMatch[] = [];
  for (const o of all) {
    const reasons: string[] = [];
    const blockers: string[] = [];
    let score = 0;
    const tags = o.tags.join(" ");
    if (p.major_cip && STEM.has(p.major_cip) && /stem|cs|engineering|physics|math|biology|chemistry/.test(tags)) {
      score += 3;
      reasons.push(`fits a ${p.major ?? "STEM"} major`);
    }
    if (p.major_cip === "11" && /\bcs\b/.test(tags)) score += 1;
    if (p.interests.includes("research") && o.type === "research") {
      score += 3;
      reasons.push("you list research experience or interest");
    } else if (o.type === "research" && !p.experience.research) {
      score += 1;
      reasons.push("fills a research gap on your resume");
    }
    if (o.type === "internship" && !p.experience.internship) {
      score += 2;
      reasons.push("you have no internship listed yet");
    }
    if (p.interests.includes("space") && /nasa|space/.test(tags)) { score += 2; reasons.push("matches your space interest"); }
    if (p.interests.includes("energy") && /national lab/.test(tags)) { score += 1; reasons.push("matches your energy interest"); }
    if (p.interests.includes("study abroad") && /study abroad/.test(tags)) { score += 2; reasons.push("matches study abroad interest"); }
    if (p.first_gen && /first gen|need based|fafsa/.test(tags)) { score += 1; reasons.push("supports first-generation students"); }
    if (p.class_standing === "first_year" && /first year|freshman/.test(tags)) { score += 2; reasons.push("open to first-year students"); }
    if ((p.class_standing === "sophomore" || p.class_standing === "junior") && /sophomore|junior/.test(tags)) { score += 2; reasons.push(`open to ${p.class_standing}s`); }
    if (o.university_ref && opts.university && o.university_ref === opts.university) { score += 2; reasons.push("offered at your school"); }
    const floor = gpaFloor(o);
    if (floor !== null && p.gpa !== null) {
      if (p.gpa >= floor) { score += 1; reasons.push(`your GPA ${p.gpa} meets the ${floor} minimum`); }
      else blockers.push(`needs GPA ${floor}, resume shows ${p.gpa}`);
    }
    if (p.international && requiresUsStatus(o)) blockers.push(`limited to: ${o.citizenship}`);
    if (/women/.test(tags)) reasons.push("open to SWE applicants (check eligibility)");
    if (o.status === "closing_soon") reasons.push("deadline is close");
    if (score > 0) out.push({ opportunity: o, score: blockers.length ? score - 3 : score, reasons, blockers });
  }
  return out.sort((a, b) => b.score - a.score || (a.opportunity.days_left ?? 1e4) - (b.opportunity.days_left ?? 1e4)).slice(0, opts.limit ?? 6);
}

/** Schools where the student's field is a large share of degrees awarded. */
export function programsFor(cip: string, unis: UniversityIndex, state?: string, limit = 5): University[] {
  return unis
    .search({ cip, state, sort: "program_share", limit: 50 })
    .results.filter((u) => u.size >= 2000)
    .sort((a, b) => programShare(b, cip) - programShare(a, cip))
    .slice(0, limit);
}
