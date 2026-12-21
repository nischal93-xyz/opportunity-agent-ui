import oppData from "../data/opportunities.json" with { type: "json" };
import uniData from "../data/universities.json" with { type: "json" };
import { isoToday, OpportunityIndex } from "./opportunities.ts";
import type { ToolContext } from "./tools.ts";
import type { OpportunityDataset, UniversityDataset } from "./types.ts";
import { UniversityIndex } from "./universities.ts";

let cached: { unis: UniversityIndex; opps: OpportunityIndex } | null = null;

/** Server-side: indexes built once per warm function instance. */
export function getIndexes() {
  cached ??= {
    unis: new UniversityIndex(uniData as UniversityDataset),
    opps: new OpportunityIndex(oppData as OpportunityDataset),
  };
  return cached;
}

export function makeContext(today = isoToday(), profile?: ToolContext["profile"]): ToolContext {
  return { ...getIndexes(), today, profile };
}
