import { CIP_FAMILIES, FIELD_SYNONYMS } from "./cip.ts";
import { displayName, editDistance, normalise, STATES, tokens } from "./text.ts";
import type { Control, University, UniversityDataset } from "./types.ts";

/** Common nicknames that the Scorecard ALIAS column does not carry. */
const EXTRA_ALIASES: Record<number, string[]> = {
  206084: ["utoledo", "ut toledo", "toledo", "u of toledo", "university of toledo"],
  204796: ["osu", "ohio state", "the ohio state university", "tosu"],
  170976: ["umich", "u of m", "university of michigan", "u mich"],
  145637: ["uiuc", "u of i", "university of illinois"],
  228778: ["ut austin", "university of texas"],
  110662: ["ucla"],
  123961: ["usc"],
  193900: ["nyu"],
  211440: ["cmu", "carnegie mellon"],
  139755: ["georgia tech", "gatech"],
  214777: ["penn state", "psu"],
  236948: ["uw", "udub", "university of washington"],
  240444: ["uw madison", "uw-madison"],
  110635: ["berkeley", "uc berkeley"],
  243780: ["purdue"],
  166027: ["harvard"],
  243744: ["stanford"],
  186131: ["princeton"],
  130794: ["yale"],
  190150: ["columbia"],
  215062: ["upenn", "penn"],
  198419: ["duke"],
  199120: ["unc", "unc chapel hill"],
  234076: ["uva"],
  163286: ["umd", "university of maryland"],
  204024: ["miami university", "miami of ohio", "miami oh"],
  201885: ["uc", "cincinnati", "university of cincinnati"],
  201441: ["bgsu", "bowling green"],
  203517: ["kent state", "ksu"],
  202480: ["dayton", "university of dayton"],
  201645: ["case western", "cwru"],
  204857: ["ohio university", "ou athens"],
  200800: ["akron", "university of akron"],
  134130: ["uf", "university of florida"],
  151351: ["iu", "indiana university", "iu bloomington"],
  171100: ["msu", "michigan state"],
  174066: ["umn", "university of minnesota"],
  104151: ["asu", "arizona state"],
};

const GENERIC = new Set([
  "university", "college", "institute", "technology", "state", "main", "campus", "school",
  "community", "christian", "of", "the", "and", "saint", "st", "polytechnic", "science", "sciences",
  "arts", "art", "new", "north", "south", "east", "west", "central", "northern", "southern",
  "eastern", "western", "baptist", "methodist", "lutheran", "catholic", "medical", "health",
  "global", "national", "american", "international", "online", "tech",
]);

/** Everyday words that also happen to be distinctive parts of school names. */
const STOP_WORDS = new Set([
  "hope", "union", "mercy", "faith", "grace", "unity", "life", "new", "york", "liberal", "general",
  "regent", "concord", "harmony", "victory", "champion", "freedom", "trinity", "providence",
]);

/** The eight Ivy League members, by College Scorecard id. */
export const IVY_LEAGUE = ["U217156", "U190150", "U190415", "U182670", "U166027", "U215062", "U186131", "U130794"];

export interface UniversityFilters {
  state?: string;
  control?: Control;
  max_tuition?: number;
  /** Use in-state tuition for max_tuition and sorting (default out-of-state). */
  in_state?: boolean;
  max_admission_rate?: number;
  min_admission_rate?: number;
  min_size?: number;
  max_size?: number;
  /** Two-digit CIP family that must be at least 3% of degrees. */
  cip?: string;
  min_intl_share?: number;
  /** Only these university ids (a named group such as the Ivy League). */
  ids?: string[];
}

export type SortKey =
  | "relevance" | "tuition" | "net_price" | "admission_rate" | "selectivity" | "grad_rate"
  | "earnings" | "size" | "intl_share" | "first_gen_share" | "value" | "program_share";

export interface SearchOptions extends UniversityFilters {
  q?: string;
  sort?: SortKey;
  limit?: number;
}

export interface SearchResult {
  total: number;
  results: University[];
}

interface Entry {
  u: University;
  tokens: Set<string>;
  phrases: string[];
  core: string | null;
}

export class UniversityIndex {
  readonly all: University[];
  readonly meta: Omit<UniversityDataset, "universities">;
  private byId = new Map<string, University>();
  private entries: Entry[] = [];
  private postings = new Map<string, number[]>();
  private vocab: string[] = [];
  private phraseIndex: { phrase: string; i: number; weight: number }[] = [];

  constructor(ds: UniversityDataset) {
    const { universities, ...meta } = ds;
    this.all = universities;
    this.meta = meta;
    const coreCount = new Map<string, number>();
    const stateWords = new Set(Object.values(STATES).map(normalise));
    universities.forEach((u, i) => {
      this.byId.set(u.id, u);
      const name = displayName(u.name);
      const nameNorm = normalise(u.name);
      const scorecardAliases = (u.alias ?? "")
        .split(/\s*[|,]\s*|\s{2,}/)
        .filter((raw) => {
          const a = normalise(raw);
          if (a.length < 2 || GENERIC.has(a) || stateWords.has(a)) return false;
          // A one-word alias must be an acronym; "York" alone is too ambiguous.
          if (!a.includes(" ")) return /^[A-Z&.-]{2,8}$/.test(raw.trim());
          return a.split(" ").some((w) => !GENERIC.has(w) && !STOP_WORDS.has(w)) && nameNorm.length > 0;
        });
      const aliases = [...scorecardAliases, ...(EXTRA_ALIASES[u.unitid] ?? [])]
        .map(normalise)
        .filter((a) => a.length >= 2);
      const phrases = [...new Set([normalise(name), normalise(u.name), ...aliases])];
      const toks = new Set(tokens(`${name} ${aliases.join(" ")} ${u.city}`));
      const coreToks = tokens(name).filter((t) => !GENERIC.has(t) && !/^\d+$/.test(t));
      const core = coreToks.length ? coreToks.join(" ") : null;
      if (core) coreCount.set(core, (coreCount.get(core) ?? 0) + 1);
      this.entries.push({ u, tokens: toks, phrases, core });
      for (const t of toks) {
        const list = this.postings.get(t) ?? [];
        list.push(i);
        this.postings.set(t, list);
      }
    });
    this.vocab = [...this.postings.keys()];
    this.entries.forEach((e, i) => {
      for (const p of e.phrases) {
        // Very short aliases ("ou", "ua") are only trusted as whole-message lookups.
        this.phraseIndex.push({ phrase: p, i, weight: p.split(" ").length + (p.length > 3 ? 1 : 0) });
      }
      // A school's distinctive words ("purdue", "bowling green") also find it, but a single
      // word only when the name starts with it and it isn't an everyday word.
      const first = normalise(displayName(e.u.name)).split(" ")[0];
      const single = e.core && !e.core.includes(" ");
      if (
        e.core && coreCount.get(e.core) === 1 && e.core.length >= 5 && !stateWords.has(e.core) &&
        (!single || (first === e.core && !STOP_WORDS.has(e.core)))
      ) {
        this.phraseIndex.push({ phrase: e.core, i, weight: 0.5 });
      }
    });
    this.phraseIndex.sort((a, b) => b.phrase.length - a.phrase.length);
  }

  get size() {
    return this.all.length;
  }

  get(id: string): University | undefined {
    const norm = id.trim().toUpperCase();
    return this.byId.get(norm.startsWith("U") ? norm : `U${norm}`);
  }

  /** Best single match for a name, nickname or id. */
  lookup(name: string): University | undefined {
    if (/^u?\d{6}$/i.test(name.trim())) return this.get(name);
    const n = normalise(name);
    const exact = this.phraseIndex.filter((p) => p.phrase === n).map((p) => this.entries[p.i].u);
    if (exact.length) return exact.sort((a, b) => b.size - a.size)[0];
    return this.search({ q: name, limit: 1 }).results[0];
  }

  /** Universities named inside free text, in the order they appear. */
  findMentions(text: string, max = 6): University[] {
    const n = ` ${normalise(text)} `;
    const taken: [number, number][] = [];
    const hits: { pos: number; u: University; size: number }[] = [];
    for (const p of this.phraseIndex) {
      if (p.phrase.length < 3 && n.trim() !== p.phrase) continue;
      let from = 0;
      for (;;) {
        const pos = n.indexOf(` ${p.phrase} `, from);
        if (pos < 0) break;
        from = pos + 1;
        const start = pos + 1;
        const end = start + p.phrase.length;
        if (taken.some(([a, b]) => start < b && end > a)) continue;
        // Several schools can share an alias: keep the largest one.
        const same = this.phraseIndex.filter((q) => q.phrase === p.phrase).map((q) => this.entries[q.i].u);
        const u = same.sort((a, b) => b.size - a.size)[0];
        if (hits.some((h) => h.u.id === u.id)) continue;
        taken.push([start, end]);
        hits.push({ pos: start, u, size: u.size });
        break;
      }
      if (hits.length >= max) break;
    }
    return hits.sort((a, b) => a.pos - b.pos).map((h) => h.u);
  }

  private expandToken(t: string): string[] {
    if (this.postings.has(t)) return [t];
    const out: string[] = [];
    if (t.length >= 3) for (const v of this.vocab) if (v.startsWith(t)) out.push(v);
    if (!out.length && t.length >= 5) {
      for (const v of this.vocab) if (editDistance(t, v, 1) <= 1) out.push(v);
    }
    return out.slice(0, 40);
  }

  search(opts: SearchOptions = {}): SearchResult {
    const limit = opts.limit ?? 10;
    let scored: { u: University; score: number }[];
    if (opts.q && opts.q.trim()) {
      const qn = normalise(opts.q);
      const qt = tokens(opts.q);
      const scores = new Map<number, number>();
      const N = this.entries.length;
      for (const t of qt) {
        const ex = this.expandToken(t);
        for (const v of ex) {
          const list = this.postings.get(v)!;
          const idf = Math.log(1 + N / list.length) * (v === t ? 1 : 0.7);
          for (const i of list) scores.set(i, (scores.get(i) ?? 0) + idf);
        }
      }
      scored = [...scores.entries()].map(([i, s]) => {
        const e = this.entries[i];
        let score = s;
        if (e.phrases.includes(qn)) score += 20;
        else if (e.phrases.some((p) => p.startsWith(qn))) score += 6;
        score += Math.log10(1 + e.u.size) * 0.3;
        return { u: e.u, score };
      });
      const best = Math.max(0, ...scored.map((s) => s.score));
      scored = scored.filter((s) => s.score >= best * 0.35);
    } else {
      scored = this.all.map((u) => ({ u, score: 0 }));
    }
    const filtered = scored.filter(({ u }) => matchesFilters(u, opts));
    const sort = opts.sort ?? (opts.q ? "relevance" : "size");
    filtered.sort((a, b) => {
      if (sort === "relevance") return b.score - a.score;
      return compareBy(sort, a.u, b.u, opts);
    });
    return { total: filtered.length, results: filtered.slice(0, limit).map((s) => s.u) };
  }
}

export function tuitionFor(u: University, inState?: boolean): number | null {
  return inState ? u.tuition_in_state : u.tuition_out_state;
}

export function programShare(u: University, cip: string): number {
  return u.cip_shares[cip] ?? u.top_programs.find((p) => p.cip === cip)?.share ?? 0;
}

function matchesFilters(u: University, f: UniversityFilters): boolean {
  if (f.ids && !f.ids.includes(u.id)) return false;
  if (f.state && u.state !== f.state.toUpperCase()) return false;
  if (f.control && u.control !== f.control) return false;
  if (f.max_tuition !== undefined) {
    const t = tuitionFor(u, f.in_state);
    if (t === null || t > f.max_tuition) return false;
  }
  if (f.max_admission_rate !== undefined && (u.admission_rate === null || u.admission_rate > f.max_admission_rate)) return false;
  if (f.min_admission_rate !== undefined && (u.admission_rate === null || u.admission_rate < f.min_admission_rate)) return false;
  if (f.min_size !== undefined && u.size < f.min_size) return false;
  if (f.max_size !== undefined && u.size > f.max_size) return false;
  if (f.cip && programShare(u, f.cip) < 0.03) return false;
  if (f.min_intl_share !== undefined && (u.intl_share ?? 0) < f.min_intl_share) return false;
  return true;
}

/** Nulls always sort last. */
function compareBy(sort: SortKey, a: University, b: University, o: SearchOptions): number {
  const val = (u: University): number | null => {
    switch (sort) {
      case "tuition": return tuitionFor(u, o.in_state);
      case "net_price": return u.net_price;
      case "admission_rate": return u.admission_rate;
      case "selectivity": return u.admission_rate;
      case "grad_rate": return u.grad_rate === null ? null : -u.grad_rate;
      case "earnings": return u.median_earnings_10y === null ? null : -u.median_earnings_10y;
      case "size": return -u.size;
      case "intl_share": return u.intl_share === null ? null : -u.intl_share;
      case "first_gen_share": return u.first_gen_share === null ? null : -u.first_gen_share;
      case "program_share": return o.cip ? -programShare(u, o.cip) : -u.size;
      case "value":
        return u.median_earnings_10y && u.net_price && u.net_price > 0
          ? -(u.median_earnings_10y / u.net_price)
          : null;
      default: return 0;
    }
  };
  const va = val(a);
  const vb = val(b);
  if (va === null && vb === null) return b.size - a.size;
  if (va === null) return 1;
  if (vb === null) return -1;
  return va - vb || b.size - a.size;
}

/** Map free text such as "computer science" to a CIP family code. */
export function findField(text: string): string | null {
  const n = ` ${normalise(text)} `;
  let best: { cip: string; len: number } | null = null;
  for (const [cip, words] of Object.entries(FIELD_SYNONYMS)) {
    for (const w of words) {
      if (n.includes(` ${w} `) && (!best || w.length > best.len)) best = { cip, len: w.length };
    }
  }
  if (best) return best.cip;
  for (const [cip, title] of Object.entries(CIP_FAMILIES)) {
    if (n.includes(` ${normalise(title)} `)) return cip;
  }
  return null;
}
