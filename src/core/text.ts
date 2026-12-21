export const STATES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado",
  CT: "Connecticut", DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia",
  HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas",
  KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts",
  MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana",
  NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico",
  NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma",
  OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota",
  TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington",
  WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming", PR: "Puerto Rico", GU: "Guam",
  VI: "U.S. Virgin Islands", AS: "American Samoa", MP: "Northern Mariana Islands",
};

const STOP = new Set(["the", "of", "at", "in", "and", "for", "a", "an", "&"]);

export function normalise(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[''`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function tokens(s: string): string[] {
  return normalise(s)
    .split(" ")
    .filter((t) => t && !STOP.has(t));
}

/** Damerau-Levenshtein distance, capped: returns cap+1 as soon as it is exceeded. */
export function editDistance(a: string, b: string, cap = 2): number {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  const m = a.length;
  const n = b.length;
  let prev2: number[] = [];
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, prev2[j - 2] + 1);
      }
      cur.push(v);
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > cap) return cap + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[n];
}

/** Find a US state mentioned in free text. Returns its 2-letter code. */
export function findState(text: string): string | null {
  const n = ` ${normalise(text)} `;
  // Longest names first so "west virginia" wins over "virginia".
  const names = Object.entries(STATES).sort((a, b) => b[1].length - a[1].length);
  for (const [code, name] of names) {
    if (n.includes(` ${normalise(name)} `)) return code;
  }
  // Upper-case postal codes only, so "in", "me" and "or" are not read as states.
  const m = text.match(/\b(?:in|from|near|of)\s+([A-Z]{2})\b/) ?? text.match(/\b([A-Z]{2})\b/);
  if (m && STATES[m[1]] && !["IT", "AI", "US", "OK", "ID", "IN", "ME", "OR", "HI"].includes(m[1])) return m[1];
  return null;
}

export const fmtUsd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
export const fmtPct = (r: number) => `${Math.round(r * 1000) / 10}%`;
export const fmtInt = (n: number) => Math.round(n).toLocaleString("en-US");

export function displayName(name: string): string {
  return name.replace(/-Main Campus$/i, "").replace(/ Campus Immersion$/i, "");
}
