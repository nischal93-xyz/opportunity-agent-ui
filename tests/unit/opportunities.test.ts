import { describe, expect, it } from "vitest";
import real from "../../src/data/opportunities.json" with { type: "json" };
import unis from "../../src/data/universities.json" with { type: "json" };
import { opportunitySchema } from "../../src/core/schema.ts";
import { OpportunityIndex, dedupe, requiresUsStatus, statusOf } from "../../src/core/opportunities.ts";
import { ingestOpportunities } from "../../scripts/ingest_opportunities.ts";
import type { OpportunityDataset, UniversityDataset } from "../../src/core/types.ts";
import { base, fixtures } from "../fixtures/opportunities.synthetic.ts";

const TODAY = "2026-12-21";
const uniIds = new Set((unis as UniversityDataset).universities.map((u) => u.id));

describe("opportunity ingestion (synthetic fixtures)", () => {
  const { dataset, report } = ingestOpportunities(fixtures, uniIds, TODAY);

  it("deduplicates on organization + title, keeping the newest verification", () => {
    expect(report.duplicates).toEqual(["test-alpha"]);
    const alpha = dataset.opportunities.find((o) => o.title.startsWith("Test  Alpha"))!;
    expect(alpha.id).toBe("test-alpha-dup");
    expect(alpha.tags.sort()).toEqual(["dup", "test"]);
  });

  it("flags expired and stale records", () => {
    expect(report.expired).toEqual(["test-expired"]);
    expect(report.stale).toEqual(["test-old"]);
  });

  it("rejects invalid records and unknown university refs", () => {
    const bad = [
      { ...base, id: "Bad ID" },
      { ...base, id: "bad-url", url: "http://example.org" },
      { ...base, id: "bad-date", deadline: "Feb 1" },
      { ...base, id: "bad-uni", university_ref: "U999999999", scope: "institutional" },
      { ...base, id: "school-without-ref", scope: "institutional" },
      { ...base, id: "national-with-ref", university_ref: "U206084" },
      { ...base, id: "state-without-code", scope: "state" },
    ];
    const r = ingestOpportunities(bad, uniIds, TODAY).report;
    expect(r.invalid.map((i) => i.id)).toEqual(["Bad ID", "bad-url", "bad-date", "school-without-ref", "national-with-ref", "state-without-code"]);
    expect(r.unknown_university).toEqual(["bad-uni"]);
  });

  it("tags every real record with a scope that matches its school link", () => {
    const counts = { national: 0, state: 0, institutional: 0 };
    for (const o of (real as OpportunityDataset).opportunities) {
      counts[o.scope]++;
      expect(o.scope === "institutional", o.id).toBe(o.university_ref !== null);
    }
    expect(counts).toEqual({ national: 19, state: 1, institutional: 6 });
  });

  it("computes status from the deadline", () => {
    expect(statusOf({ ...base, deadline: null }, TODAY)).toEqual({ status: "unannounced", days_left: null });
    expect(statusOf({ ...base, deadline: "2026-12-20" }, TODAY).status).toBe("expired");
    expect(statusOf({ ...base, deadline: "2026-12-21" }, TODAY)).toEqual({ status: "closing_soon", days_left: 0 });
    expect(statusOf({ ...base, deadline: "2027-03-01" }, TODAY)).toEqual({ status: "open", days_left: 70 });
  });

  it("dedupe is idempotent", () => {
    const once = dedupe(fixtures).kept;
    expect(dedupe(once).kept).toEqual(once);
  });
});

describe("opportunity search", () => {
  const idx = new OpportunityIndex(ingestOpportunities(fixtures, uniIds, TODAY).dataset);

  it("hides expired unless asked", () => {
    expect(idx.search({}, TODAY).results.map((o) => o.id)).not.toContain("test-expired");
    expect(idx.search({ include_expired: true }, TODAY).results.map((o) => o.id)).toContain("test-expired");
  });

  it("upcoming excludes unannounced deadlines and sorts soonest first", () => {
    const r = idx.search({ upcoming: true }, TODAY).results;
    expect(r.map((o) => o.id)).not.toContain("test-unannounced");
    expect(r[0].id).toBe("test-soon");
  });

  it("filters by window, type and citizenship", () => {
    expect(idx.search({ within_days: 10 }, TODAY).results.map((o) => o.id)).toEqual(["test-soon"]);
    expect(idx.search({ type: "research" }, TODAY).results.map((o) => o.id)).toEqual(["test-unannounced"]);
    expect(idx.search({ international: true }, TODAY).results.map((o) => o.id)).not.toContain("test-citizen");
  });
});

describe("real opportunity dataset", () => {
  const ds = real as OpportunityDataset;
  it("every record passes the schema and has an https source URL", () => {
    expect(ds.count).toBe(ds.opportunities.length);
    for (const o of ds.opportunities) {
      expect(opportunitySchema.safeParse(o).success, o.id).toBe(true);
      expect(o.url.startsWith("https://")).toBe(true);
    }
  });

  it("covers UToledo and national programs of every type", () => {
    expect(ds.opportunities.some((o) => o.university_ref === "U206084")).toBe(true);
    for (const t of ["scholarship", "internship", "research", "aid"]) {
      expect(ds.opportunities.some((o) => o.type === t), t).toBe(true);
    }
  });

  it("marks citizen-only programs", () => {
    const nasa = ds.opportunities.find((o) => o.id === "nasa-ostem-summer-2027")!;
    const rocket = ds.opportunities.find((o) => o.id === "utoledo-international-rocket-award")!;
    expect(requiresUsStatus(nasa)).toBe(true);
    expect(requiresUsStatus(rocket)).toBe(false);
  });

  it("source file and generated file agree", () => {
    const again = ingestOpportunities(ds.opportunities, uniIds, TODAY).dataset;
    expect(again.opportunities).toEqual(ds.opportunities);
  });
});

describe("citizenship rule on the real data", () => {
  const ds = real as OpportunityDataset;
  const restricted = ds.opportunities.filter(requiresUsStatus).map((o) => o.id).sort();
  it("matches the expected set", () => {
    expect(restricted).toEqual([
      "amgen-scholars-us-2027", "boren-scholarship-2027", "doe-cci", "doe-suli", "fafsa-2027-28",
      "gilman-spring-2027", "gilman-winter-2027", "goldwater-2027", "hsf-scholar-program",
      "nasa-ostem-fall-2027", "nasa-ostem-summer-2027", "nist-surf-2027", "nsf-reu-sites",
      "ohio-ocog", "smart-scholarship", "truman-scholarship-2027", "udall-scholarship-2027",
    ]);
  });
});

describe("citizenship fit by status", () => {
  const o = (citizenship: string | null) => ({ citizenship } as never);
  it("reads each record's rule for permanent residents", async () => {
    const { statusFit } = await import("../../src/core/opportunities.ts");
    expect(statusFit(o("U.S. citizens or lawful permanent residents"), "permanent_resident")).toBe("yes");
    expect(statusFit(o("U.S. citizens or nationals"), "permanent_resident")).toBe("no");
    expect(statusFit(o("U.S. citizens only"), "permanent_resident")).toBe("no");
    expect(statusFit(o("U.S. citizens and eligible noncitizens"), "permanent_resident")).toBe("yes");
    expect(statusFit(o("For international (non-U.S.) students"), "permanent_resident")).toBe("no");
    expect(statusFit(o(null), "permanent_resident")).toBe("not_stated");
    expect(statusFit(o("For international (non-U.S.) students"), "international")).toBe("yes");
    expect(statusFit(o("U.S. citizens only"), "international")).toBe("no");
  });
});

