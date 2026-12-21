/**
 * Build src/data/universities.json from the U.S. Department of Education College Scorecard
 * "Most Recent Institution-Level Data" CSV.
 *
 *   npm run ingest:universities -- --input path/to/Most-Recent-Cohorts-Institution.csv
 *
 * Without --input the script downloads the official zip into .cache/ (needs `unzip`).
 * The output is deterministic for a given input file: rows are sorted by UNITID.
 */
import { createReadStream, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";
import { parse } from "csv-parse";
import { CIP_FAMILIES } from "../src/core/cip.ts";
import { universitySchema } from "../src/core/schema.ts";
import type { Control, University, UniversityDataset } from "../src/core/types.ts";

export const SCORECARD_RELEASE = "2026-11-02";
export const SCORECARD_ZIP =
  "https://ed-public-download.scorecard.network/downloads/Most-Recent-Cohorts-Institution_11022026.zip";
export const MIN_UNDERGRADS = 500;

type Row = Record<string, string>;

const num = (v: string | undefined): number | null => {
  if (v === undefined) return null;
  const s = v.trim();
  if (s === "" || s === "NULL" || s === "PrivacySuppressed" || s === "NA") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

const round = (n: number | null, digits = 4) =>
  n === null ? null : Math.round(n * 10 ** digits) / 10 ** digits;

export function normaliseUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  let s = raw.trim();
  if (!s || s === "NULL") return null;
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    if (!u.hostname.includes(".")) return null;
    u.protocol = "https:";
    return u.toString();
  } catch {
    return null;
  }
}

/** Selection rule documented in docs/architecture.md. */
export function keepRow(r: Row): boolean {
  const control = num(r.CONTROL);
  return (
    num(r.CURROPER) === 1 &&
    num(r.MAIN) === 1 &&
    num(r.PREDDEG) === 3 &&
    num(r.ICLEVEL) === 1 &&
    (control === 1 || control === 2) &&
    num(r.DISTANCEONLY) !== 1 &&
    (r.ACCREDAGENCY ?? "").trim() !== "" &&
    (r.ACCREDAGENCY ?? "").trim() !== "NULL" &&
    (num(r.UGDS) ?? 0) >= MIN_UNDERGRADS
  );
}

export function rowToUniversity(r: Row, release = SCORECARD_RELEASE): University {
  const unitid = Number(r.UNITID);
  const control: Control = num(r.CONTROL) === 1 ? "public" : "private_nonprofit";
  const programs = Object.keys(CIP_FAMILIES)
    .map((cip) => ({ cip, title: CIP_FAMILIES[cip], share: num(r[`PCIP${cip}`]) ?? 0 }))
    .filter((p) => p.share > 0)
    .sort((a, b) => b.share - a.share)
    .slice(0, 5)
    .map((p) => ({ ...p, share: round(p.share, 4) as number }));
  const cip_shares: Record<string, number> = {};
  for (const cip of Object.keys(CIP_FAMILIES)) {
    const v = num(r[`PCIP${cip}`]) ?? 0;
    if (v >= 0.005) cip_shares[cip] = round(v, 3) as number;
  }
  const alias = (r.ALIAS ?? "").trim();
  const hasAlias = alias !== "" && alias !== "NULL" && alias !== "NA";
  return {
    id: `U${unitid}`,
    unitid,
    name: r.INSTNM.trim(),
    alias: hasAlias ? alias : null,
    city: r.CITY.trim(),
    state: r.STABBR.trim(),
    zip: (r.ZIP ?? "").trim().slice(0, 5),
    website: normaliseUrl(r.INSTURL),
    control,
    size: num(r.UGDS) ?? 0,
    admission_rate: round(num(r.ADM_RATE)),
    tuition_in_state: num(r.TUITIONFEE_IN),
    tuition_out_state: num(r.TUITIONFEE_OUT),
    net_price: control === "public" ? num(r.NPT4_PUB) : num(r.NPT4_PRIV),
    grad_rate: round(num(r.C150_4)),
    median_earnings_10y: num(r.MD_EARN_WNE_P10),
    intl_share: round(num(r.UGDS_NRA)),
    first_gen_share: round(num(r.FIRST_GEN)),
    pell_share: round(num(r.PCTPELL)),
    sat_avg: num(r.SAT_AVG),
    top_programs: programs,
    cip_shares,
    source_url: `https://collegescorecard.ed.gov/school/?${unitid}`,
    last_synced: release,
  };
}

export async function ingest(csvPath: string): Promise<UniversityDataset> {
  const out: University[] = [];
  const parser = createReadStream(csvPath).pipe(
    parse({ columns: true, bom: true, relax_column_count: true }),
  );
  for await (const row of parser as AsyncIterable<Row>) {
    if (!keepRow(row)) continue;
    const u = rowToUniversity(row);
    const check = universitySchema.safeParse(u);
    if (!check.success) {
      console.warn(`skip ${u.id} ${u.name}: ${check.error.issues[0]?.message}`);
      continue;
    }
    out.push(check.data);
  }
  out.sort((a, b) => a.unitid - b.unitid);
  return {
    source: "U.S. Department of Education, College Scorecard, Most Recent Institution-Level Data",
    source_url: "https://collegescorecard.ed.gov/data/",
    data_release: SCORECARD_RELEASE,
    generated_at: SCORECARD_RELEASE,
    count: out.length,
    universities: out,
  };
}

function download(): string {
  const dir = resolve(".cache");
  const csv = join(dir, "Most-Recent-Cohorts-Institution.csv");
  if (existsSync(csv)) return csv;
  mkdirSync(dir, { recursive: true });
  const zip = join(dir, "scorecard.zip");
  console.log(`downloading ${SCORECARD_ZIP}`);
  execFileSync("curl", ["-fsSL", "-o", zip, SCORECARD_ZIP], { stdio: "inherit" });
  execFileSync("unzip", ["-o", "-q", zip, "Most-Recent-Cohorts-Institution.csv", "-d", dir], {
    stdio: "inherit",
  });
  return csv;
}

async function main() {
  const i = process.argv.indexOf("--input");
  const input = i > -1 ? process.argv[i + 1] : download();
  const t0 = Date.now();
  const ds = await ingest(input);
  if (ds.count < 1000) throw new Error(`only ${ds.count} universities passed validation`);
  writeFileSync("src/data/universities.json", JSON.stringify(ds));
  console.log(`wrote ${ds.count} universities in ${Date.now() - t0} ms`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
