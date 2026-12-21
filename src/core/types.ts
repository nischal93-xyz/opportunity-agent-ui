export type Control = "public" | "private_nonprofit";

export interface Program {
  cip: string;
  title: string;
  /** Share of bachelor's degrees awarded in this CIP family (0 to 1). */
  share: number;
}

export interface University {
  id: string;
  unitid: number;
  name: string;
  alias: string | null;
  city: string;
  state: string;
  zip: string;
  website: string | null;
  control: Control;
  size: number;
  admission_rate: number | null;
  tuition_in_state: number | null;
  tuition_out_state: number | null;
  net_price: number | null;
  grad_rate: number | null;
  median_earnings_10y: number | null;
  intl_share: number | null;
  first_gen_share: number | null;
  pell_share: number | null;
  sat_avg: number | null;
  top_programs: Program[];
  /** Share of bachelor's degrees by CIP family, for families at 0.5% or more. */
  cip_shares: Record<string, number>;
  source_url: string;
  last_synced: string;
}

export interface UniversityDataset {
  source: string;
  source_url: string;
  data_release: string;
  generated_at: string;
  count: number;
  universities: University[];
}

export type OpportunityType = "scholarship" | "internship" | "research" | "aid";
export type SourceType = "official_page" | "official_pdf" | "government";

export type OpportunityScope = "national" | "state" | "institutional";

export interface Opportunity {
  id: string;
  title: string;
  organization: string;
  type: OpportunityType;
  /** University id (`U<UNITID>`) when the opportunity belongs to one school. */
  university_ref: string | null;
  /** national: open to students at many schools; state: one state's residents; institutional: one school's own award. */
  scope: OpportunityScope;
  /** Two-letter state code when scope is "state". */
  state?: string;
  eligibility: string;
  /** ISO date, or null when the official page does not publish one. */
  deadline: string | null;
  /** What the official page says about timing, quoted or closely paraphrased. */
  deadline_note: string | null;
  amount: string | null;
  url: string;
  source_type: SourceType;
  last_verified: string;
  tags: string[];
  /** Citizenship / visa restrictions in plain words, when the source states them. */
  citizenship: string | null;
}

export type OpportunityStatus = "open" | "closing_soon" | "expired" | "unannounced";

export interface OpportunityWithStatus extends Opportunity {
  status: OpportunityStatus;
  days_left: number | null;
}

export interface OpportunityDataset {
  generated_at: string;
  count: number;
  opportunities: Opportunity[];
}
