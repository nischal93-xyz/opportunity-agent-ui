import { z } from "zod";

const rate = z.number().min(0).max(1).nullable();
const usd = z.number().int().min(0).max(200_000).nullable();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const universitySchema = z.object({
  id: z.string().regex(/^U\d+$/),
  unitid: z.number().int().positive(),
  name: z.string().min(2),
  alias: z.string().nullable(),
  city: z.string().min(1),
  state: z.string().length(2),
  zip: z.string(),
  website: z.url({ protocol: /^https$/ }).nullable(),
  control: z.enum(["public", "private_nonprofit"]),
  size: z.number().int().min(0),
  admission_rate: rate,
  tuition_in_state: usd,
  tuition_out_state: usd,
  net_price: z.number().int().min(-50_000).max(200_000).nullable(),
  grad_rate: rate,
  median_earnings_10y: usd,
  intl_share: rate,
  first_gen_share: rate,
  pell_share: rate,
  sat_avg: z.number().min(400).max(1600).nullable(),
  top_programs: z.array(z.object({ cip: z.string().length(2), title: z.string(), share: z.number().min(0).max(1) })).max(5),
  cip_shares: z.record(z.string().length(2), z.number().min(0).max(1)),
  source_url: z.url(),
  last_synced: isoDate,
});

export const opportunitySchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(3),
  organization: z.string().min(2),
  type: z.enum(["scholarship", "internship", "research", "aid"]),
  university_ref: z.string().regex(/^U\d+$/).nullable(),
  /** national: open to students at many schools; state: one state's residents; institutional: one school's own award. */
  scope: z.enum(["national", "state", "institutional"]),
  /** Two-letter state for scope "state". */
  state: z.string().length(2).optional(),
  eligibility: z.string().min(10),
  deadline: isoDate.nullable(),
  deadline_note: z.string().nullable(),
  amount: z.string().nullable(),
  url: z.url({ protocol: /^https$/ }),
  source_type: z.enum(["official_page", "official_pdf", "government"]),
  last_verified: isoDate,
  tags: z.array(z.string()),
  citizenship: z.string().nullable(),
})
  .refine((o) => (o.scope === "institutional") === (o.university_ref !== null), {
    message: "scope must be 'institutional' exactly when university_ref is set",
    path: ["scope"],
  })
  .refine((o) => o.scope !== "state" || Boolean(o.state), { message: "state scope needs a state code", path: ["state"] });

export const chatRequestSchema = z.object({
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(4000) }))
    .min(1)
    .max(40),
  profile: z
    .object({
      name: z.string().max(80).optional(),
      major: z.string().max(120).optional(),
      state: z.string().max(40).optional(),
      international: z.boolean().optional(),
      first_gen: z.boolean().optional(),
      school: z.string().max(120).optional(),
      resume: z.any().optional(),
    })
    .optional(),
  /** The browser's local calendar date, so "days left" matches the user's day. */
  today: isoDate.optional(),
});

export const universityQuerySchema = z.object({
  q: z.string().max(120).optional(),
  state: z.string().length(2).toUpperCase().optional(),
  max_tuition: z.coerce.number().int().positive().optional(),
  control: z.enum(["public", "private_nonprofit"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const opportunityQuerySchema = z.object({
  type: z.enum(["scholarship", "internship", "research", "aid"]).optional(),
  upcoming: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  q: z.string().max(120).optional(),
  university: z.string().regex(/^U\d+$/).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  today: isoDate.optional(),
});

export const resumeParseSchema = z
  .object({
    text: z.string().max(60_000).optional(),
    pdf_base64: z.string().max(2_800_000).optional(),
  })
  .refine((v) => Boolean(v.text) !== Boolean(v.pdf_base64), {
    message: "Send exactly one of text or pdf_base64",
  });
