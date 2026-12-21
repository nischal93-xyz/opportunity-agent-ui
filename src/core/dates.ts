/**
 * Date-only helpers. Every date in the data is a calendar date (`YYYY-MM-DD`) with no
 * time zone. Never pass one to `new Date("YYYY-MM-DD")`: JavaScript reads that as UTC
 * midnight, which is the previous evening in the Americas.
 */
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseIsoDate(iso: string): { y: number; m: number; d: number } {
  const match = ISO.exec(iso);
  if (!match) throw new Error(`Not a YYYY-MM-DD date: ${iso}`);
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

/** "December 21, 2026" straight from the string, no Date object, no time zone. */
export function longDate(iso: string): string {
  const { y, m, d } = parseIsoDate(iso);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Today's calendar date where the code runs (the user's local date in a browser). */
export function localIsoDate(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Today's calendar date in a given IANA time zone, e.g. "America/New_York". */
export function isoDateInZone(timeZone: string, now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Whole calendar days from `fromIso` to `toIso` (both date-only), DST-proof. */
export function daysBetween(fromIso: string, toIso: string): number {
  const a = parseIsoDate(fromIso);
  const b = parseIsoDate(toIso);
  return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86_400_000);
}

/**
 * The date to compute "days left" from on a server. A browser sends its local date;
 * we accept it if it is within one day of the server's UTC date (every real time zone
 * is), otherwise fall back to the date in `fallbackZone`.
 */
export function resolveToday(clientDate: string | undefined, now: Date = new Date(), fallbackZone = "America/New_York"): string {
  const utc = isoDateInZone("UTC", now);
  if (clientDate && ISO.test(clientDate) && Math.abs(daysBetween(utc, clientDate)) <= 1) return clientDate;
  return isoDateInZone(fallbackZone, now);
}
