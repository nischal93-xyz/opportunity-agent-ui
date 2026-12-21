// Synthetic fixtures for tests only. Names and URLs are deliberately fake (example.org).
import type { Opportunity } from "../../src/core/types.ts";

export const base: Opportunity = {
  id: "test-alpha",
  title: "Test Alpha Fellowship",
  organization: "Example Foundation",
  type: "scholarship",
  university_ref: null,
  eligibility: "Synthetic record used only in unit tests.",
  deadline: "2027-02-01",
  deadline_note: null,
  amount: "$1,000",
  url: "https://example.org/alpha",
  source_type: "official_page",
  last_verified: "2026-12-01",
  tags: ["test"],
  citizenship: null,
};

export const fixtures: Opportunity[] = [
  base,
  // Same org + title, different id and newer verification: should replace `base`.
  { ...base, id: "test-alpha-dup", title: "Test  Alpha  Fellowship!", last_verified: "2026-12-15", tags: ["dup"] },
  { ...base, id: "test-expired", title: "Test Past Award", deadline: "2026-11-01" },
  { ...base, id: "test-soon", title: "Test Soon Award", deadline: "2026-12-28", type: "internship" },
  { ...base, id: "test-unannounced", title: "Test Rolling Award", deadline: null, type: "research" },
  { ...base, id: "test-citizen", title: "Test Citizens Award", citizenship: "U.S. citizens only" },
  { ...base, id: "test-old", title: "Test Old Record", last_verified: "2026-01-01" },
];
