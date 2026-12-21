/**
 * Validate, de-duplicate and stale-check data/opportunities.source.json, then write
 * src/data/opportunities.json.
 *
 *   npm run ingest:opportunities [-- --today 2026-12-21] [-- --strict]
 *
 * Expired records are kept (the agent says "this deadline has passed" instead of going
 * quiet), but they are reported, and --strict fails the run if any record was last
 * verified more than 120 days ago.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { opportunitySchema } from "../src/core/schema.ts";
import { daysBetween, dedupe, isoToday, statusOf } from "../src/core/opportunities.ts";
import type { Opportunity, OpportunityDataset, UniversityDataset } from "../src/core/types.ts";

export const STALE_AFTER_DAYS = 120;

export interface IngestReport {
  total: number;
  kept: number;
  invalid: { id: string; error: string }[];
  duplicates: string[];
  expired: string[];
  stale: string[];
  unknown_university: string[];
}

export function ingestOpportunities(
  raw: unknown[],
  universityIds: Set<string>,
  today: string,
): { dataset: OpportunityDataset; report: IngestReport } {
  const valid: Opportunity[] = [];
  const report: IngestReport = {
    total: raw.length, kept: 0, invalid: [], duplicates: [], expired: [], stale: [], unknown_university: [],
  };
  for (const r of raw) {
    const p = opportunitySchema.safeParse(r);
    const id = (r as { id?: string })?.id ?? "?";
    if (!p.success) {
      report.invalid.push({ id, error: p.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") });
      continue;
    }
    if (p.data.university_ref && !universityIds.has(p.data.university_ref)) {
      report.unknown_university.push(p.data.id);
      continue;
    }
    valid.push(p.data);
  }
  const { kept, dropped } = dedupe(valid);
  report.duplicates = dropped;
  for (const o of kept) {
    if (statusOf(o, today).status === "expired") report.expired.push(o.id);
    if (daysBetween(o.last_verified, today) > STALE_AFTER_DAYS) report.stale.push(o.id);
  }
  kept.sort((a, b) => a.id.localeCompare(b.id));
  report.kept = kept.length;
  const latest = kept.reduce((m, o) => (o.last_verified > m ? o.last_verified : m), "0000-00-00");
  return { dataset: { generated_at: latest, count: kept.length, opportunities: kept }, report };
}

function main() {
  const t = process.argv.indexOf("--today");
  const today = t > -1 ? process.argv[t + 1] : isoToday();
  const raw = JSON.parse(readFileSync("data/opportunities.source.json", "utf8")) as unknown[];
  const unis = JSON.parse(readFileSync("src/data/universities.json", "utf8")) as UniversityDataset;
  const { dataset, report } = ingestOpportunities(raw, new Set(unis.universities.map((u) => u.id)), today);
  console.log(JSON.stringify({ today, ...report }, null, 2));
  if (report.invalid.length || report.unknown_university.length) process.exit(1);
  if (process.argv.includes("--strict") && report.stale.length) process.exit(2);
  writeFileSync("src/data/opportunities.json", `${JSON.stringify(dataset, null, 2)}\n`);
  console.log(`wrote ${dataset.count} opportunities`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
