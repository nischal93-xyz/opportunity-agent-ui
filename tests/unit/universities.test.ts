import { describe, expect, it } from "vitest";
import data from "../../src/data/universities.json" with { type: "json" };
import { universitySchema } from "../../src/core/schema.ts";
import { UniversityIndex, findField } from "../../src/core/universities.ts";
import type { UniversityDataset } from "../../src/core/types.ts";

const ds = data as UniversityDataset;
const idx = new UniversityIndex(ds);

describe("university dataset", () => {
  it("has at least 1,000 records", () => {
    expect(ds.count).toBe(ds.universities.length);
    expect(ds.count).toBeGreaterThanOrEqual(1000);
  });

  it("every record passes the schema", () => {
    for (const u of ds.universities) expect(universitySchema.safeParse(u).success, u.id).toBe(true);
  });

  it("every record has a website and a Scorecard source URL", () => {
    for (const u of ds.universities) {
      expect(u.website, u.name).toMatch(/^https:\/\/[^ ]+\.[^ ]+/);
      expect(u.source_url).toBe(`https://collegescorecard.ed.gov/school/?${u.unitid}`);
      expect(u.last_synced).toBe(ds.data_release);
    }
  });

  it("ids are unique", () => {
    expect(new Set(ds.universities.map((u) => u.id)).size).toBe(ds.count);
  });

  it("keeps a known record intact (University of Toledo)", () => {
    const ut = idx.get("U206084")!;
    expect(ut.name).toBe("University of Toledo");
    expect(ut.state).toBe("OH");
    expect(ut.control).toBe("public");
    expect(ut.tuition_in_state).toBeGreaterThan(5000);
    expect(ut.top_programs.length).toBeGreaterThan(0);
  });
});

describe("university search", () => {
  it("finds schools by nickname", () => {
    expect(idx.lookup("UToledo")?.unitid).toBe(206084);
    expect(idx.lookup("MIT")?.unitid).toBe(166683);
    expect(idx.lookup("ohio state")?.unitid).toBe(204796);
    expect(idx.lookup("ucla")?.name).toMatch(/Los Angeles/);
  });

  it("tolerates typos", () => {
    expect(idx.search({ q: "univeristy of toledo", limit: 3 }).results.map((u) => u.unitid)).toContain(206084);
  });

  it("finds mentions in a sentence", () => {
    const m = idx.findMentions("Compare UToledo and OSU for CS tuition");
    expect(m.map((u) => u.unitid)).toEqual([206084, 204796]);
  });

  it("applies filters", () => {
    const r = idx.search({ state: "OH", control: "public", max_tuition: 15000, in_state: true, sort: "tuition", limit: 50 });
    expect(r.total).toBeGreaterThan(3);
    for (const u of r.results) {
      expect(u.state).toBe("OH");
      expect(u.tuition_in_state!).toBeLessThanOrEqual(15000);
    }
    const t = r.results.map((u) => u.tuition_in_state!);
    expect([...t].sort((a, b) => a - b)).toEqual(t);
  });

  it("filters by field of study", () => {
    expect(findField("i want to study computer science")).toBe("11");
    const r = idx.search({ cip: "11", sort: "program_share", limit: 5 });
    expect(r.results[0].top_programs.some((p) => p.cip === "11")).toBe(true);
  });

  it("searches in under 50 ms", () => {
    const queries = ["toledo", "state university", "techn", "california", "univ of michigan", "pensylvania"];
    for (const q of queries) {
      const t0 = performance.now();
      idx.search({ q, limit: 10 });
      idx.findMentions(`tell me about ${q}`);
      expect(performance.now() - t0, q).toBeLessThan(50);
    }
  });
});
