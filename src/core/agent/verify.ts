import type { Citation } from "../citations.ts";

/**
 * Grounding verifier. Every date, dollar amount and percentage in an answer must appear in
 * (or be the difference of two values in) a record the agent retrieved for this turn.
 * Citation markers must point at retrieved records.
 */
export interface VerifyResult {
  ok: boolean;
  issues: string[];
  checked: { dates: number; money: number; percents: number; citations: number };
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTH_RE = "(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\.?";
const DATE_LONG = new RegExp(`\\b${MONTH_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?\\b`, "gi");
const DATE_ISO = /\b(\d{4})-(\d{2})-(\d{2})\b/g;
const MONEY = /\$\s?(\d[\d,]*(?:\.\d+)?)(\s?[kK]\b)?/g;
const PERCENT = /(\d+(?:\.\d+)?)\s?%/g;
const MARKER = /\[\[(U\d+|O:[a-z0-9-]+)\]\]/g;

const NUM_WORD = "(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)";
const SPELLED_PCT = new RegExp(`\\b${NUM_WORD}(?:[\\s-]${NUM_WORD})*[\\s-](?:percent|per cent|percentage points?)\\b`, "gi");
const SPELLED_SHARE = new RegExp(`\\b(?:(?:a|one|two|three|about|nearly|almost|roughly|over|under|more than|less than)\\s+(?:half|third|thirds|quarter|quarters|fifth|fifths|tenth|tenths)\\s+of|${NUM_WORD}\\s+(?:in|out of)\\s+${NUM_WORD})\\b`, "gi");

/** Figures written as words can't be matched to a record, so they are always flagged. */
export function extractSpelledFigures(text: string): string[] {
  const t = text.replace(/[\u2010-\u2015]/g, "-");
  return [...t.matchAll(SPELLED_PCT), ...t.matchAll(SPELLED_SHARE)].map((m) => m[0]);
}

const monthIndex = (m: string) => MONTHS.findIndex((x) => x.startsWith(m.toLowerCase().replace(".", "").slice(0, 3)));
const pad = (n: number) => String(n).padStart(2, "0");

export function extractDates(text: string): { md: string; year: number | null; raw: string }[] {
  const out: { md: string; year: number | null; raw: string }[] = [];
  for (const m of text.matchAll(DATE_LONG)) {
    const mi = monthIndex(m[1]);
    const day = Number(m[2]);
    if (mi < 0 || day < 1 || day > 31) continue;
    out.push({ md: `${pad(mi + 1)}-${pad(day)}`, year: m[3] ? Number(m[3]) : null, raw: m[0] });
  }
  for (const m of text.matchAll(DATE_ISO)) out.push({ md: `${m[2]}-${m[3]}`, year: Number(m[1]), raw: m[0] });
  return out;
}

export function extractMoney(text: string): number[] {
  return [...text.matchAll(MONEY)].map((m) => Number(m[1].replace(/,/g, "")) * (m[2] ? 1000 : 1));
}

export function extractPercents(text: string): number[] {
  return [...text.matchAll(PERCENT)].map((m) => Number(m[1]));
}

function evidenceText(c: Citation): string {
  return [c.title, c.subtitle, ...c.facts.map((f) => `${f.label}: ${f.value}`)].join("\n");
}

/**
 * `question` is the student's own message: a budget or cap they typed ("under $10k") may be
 * repeated back without a record behind it.
 */
export function verifyAnswer(answer: string, citations: Citation[], today: string, question = ""): VerifyResult {
  const issues: string[] = [];
  const evidence = citations.map(evidenceText).join("\n");
  const ids = new Set(citations.map((c) => c.id));

  // Dates. Today's date is always allowed.
  const allowedDates = extractDates(evidence);
  for (const f of citations.flatMap((c) => c.facts)) {
    if (f.label === "Deadline" && /^\d{4}-\d{2}-\d{2}$/.test(f.value)) {
      allowedDates.push({ md: f.value.slice(5), year: Number(f.value.slice(0, 4)), raw: f.value });
    }
  }
  allowedDates.push({ md: today.slice(5), year: Number(today.slice(0, 4)), raw: today });
  const dates = extractDates(answer);
  for (const d of dates) {
    const ok = allowedDates.some((a) => a.md === d.md && (d.year === null || a.year === null || a.year === d.year));
    if (!ok) issues.push(`Date "${d.raw}" is not in any retrieved record`);
  }

  // Money: values in evidence (or the question), multi-year multiples of them (tuition x 4),
  // and sums or differences of values already accepted, so shown arithmetic checks out.
  const base = [...new Set([...extractMoney(evidence), ...extractMoney(question)])];
  const accepted = new Set<number>(base);
  for (const v of base) for (let k = 2; k <= 10; k++) accepted.add(v * k);
  const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;
  const moneyOk = (n: number) => {
    if ([...accepted].some((v) => near(v, n, 1))) return true;
    const list = [...accepted];
    return list.some((a) => list.some((b) => a > b && (near(a - b, n, 2) || near(a + b, n, 2))));
  };
  const amounts = extractMoney(answer);
  for (const n of amounts) {
    if (moneyOk(n)) accepted.add(n);
    else issues.push(`Amount "$${n.toLocaleString("en-US")}" is not in any retrieved record`);
  }

  // Percentages: as printed in the evidence, also allowing whole-number rounding.
  const pcts = [...extractPercents(evidence), ...extractPercents(question)];
  const pctOk = (p: number) => pcts.some((q) => Math.abs(q - p) < 0.051 || Math.round(q) === p);
  const percents = extractPercents(answer);
  for (const p of percents) if (!pctOk(p)) issues.push(`Percentage "${p}%" is not in any retrieved record`);

  for (const w of extractSpelledFigures(answer)) issues.push(`Figure "${w}" is written out in words and can't be checked against a record`);

  const markers = [...answer.matchAll(MARKER)].map((m) => m[1]);
  for (const id of markers) if (!ids.has(id)) issues.push(`Citation [[${id}]] does not match a retrieved record`);

  return {
    ok: issues.length === 0,
    issues: [...new Set(issues)],
    checked: { dates: dates.length, money: amounts.length, percents: percents.length, citations: markers.length },
  };
}
