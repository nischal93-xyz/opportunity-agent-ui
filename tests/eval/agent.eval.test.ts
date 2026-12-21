/**
 * Eval suite for the grounded agent. Each case asserts which tools ran, which records were
 * cited, and that the verifier found no fact outside the retrieved records.
 * Dates are pinned to TODAY so deadline status is reproducible.
 */
import { describe, expect, it } from "vitest";
import { makeContext } from "../../src/core/context.ts";
import { runDemoAgent } from "../../src/core/agent/demo-agent.ts";
import { extractDates, verifyAnswer } from "../../src/core/agent/verify.ts";
import type { ChatProfile, ChatTurn } from "../../src/core/agent/events.ts";

const TODAY = "2026-12-21";
const ctx = makeContext(TODAY);

interface Case {
  name: string;
  turns: string[];
  profile?: ChatProfile;
  tools: string[];
  cites?: string[];
  notCites?: string[];
  includes?: RegExp[];
  excludes?: RegExp[];
  /** Answer must contain no calendar dates at all. */
  noDates?: boolean;
}

const cases: Case[] = [
  {
    name: "school-scoped scholarships keep school-specific and national apart",
    turns: ["UToledo CS scholarships"],
    tools: ["search_opportunities"],
    cites: ["O:goldwater-2027"],
    notCites: ["O:utoledo-international-rocket-award", "O:ohio-ocog"],
    includes: [/\*\*School-specific: run by University of Toledo\*\*/, /don't have any University of Toledo-specific CS-relevant scholarships/, /\*\*National: open to students at any eligible school, including University of Toledo\*\*/],
  },
  {
    name: "school-scoped list shows the school's own awards first",
    turns: ["What scholarships are there at UToledo for international students?"],
    tools: ["search_opportunities"],
    cites: ["O:utoledo-international-rocket-award"],
    notCites: ["O:gilman-winter-2027", "O:truman-scholarship-2027"],
    includes: [/School-specific: run by University of Toledo\*\*\n\n- \*\*/],
  },
  {
    name: "state programs only for schools in that state",
    turns: ["financial aid deadlines for Ohio State students"],
    tools: ["search_opportunities"],
    cites: ["O:ohio-ocog"],
    includes: [/State programs: for OH residents/],
  },
  {
    name: "state programs hidden for out-of-state schools",
    turns: ["financial aid deadlines for University of Michigan students"],
    tools: ["search_opportunities"],
    notCites: ["O:ohio-ocog"],
  },
  {
    name: "two schools use comparatives",
    turns: ["Compare UToledo and Ohio State"],
    tools: ["compare_universities"],
    includes: [/Lower out-of-state tuition/, /Higher graduation rate/],
    excludes: [/Lowest|Highest|Largest/],
  },
  {
    name: "three schools use superlatives",
    turns: ["Compare UToledo, Ohio State and Bowling Green State University"],
    tools: ["compare_universities"],
    includes: [/Lowest out-of-state tuition/],
    excludes: [/Lower |Higher /],
  },
  {
    name: "compare two schools for CS",
    turns: ["Compare UToledo and OSU for CS tuition"],
    tools: ["compare_universities"],
    cites: ["U206084", "U204796"],
    includes: [/\$13,122/, /\$13,641/, /Computer & Information Sciences/],
  },
  {
    name: "CS scholarships in the next 60 days",
    turns: ["Find CS scholarships due in the next 60 days"],
    tools: ["search_opportunities"],
    cites: ["O:goldwater-2027", "O:swe-collegiate-2027"],
    includes: [/January 29, 2027/, /February 1, 2027/],
  },
  {
    name: "international filter removes citizen-only programs",
    turns: ["I'm an international student. What research programs can I apply to?"],
    tools: ["search_opportunities"],
    cites: ["O:utoledo-ayrp"],
    notCites: ["O:nist-surf-2027", "O:nsf-reu-sites", "O:amgen-scholars-us-2027"],
  },
  {
    name: "school detail with missing-data honesty",
    turns: ["Tell me about the University of Toledo"],
    tools: ["get_university"],
    cites: ["U206084"],
    includes: [/92%/, /9,770/],
  },
  {
    name: "follow-up uses the previous answer's school",
    turns: ["Tell me about Bowling Green", "what about its graduation rate?"],
    tools: ["get_university"],
    cites: ["U201441"],
    includes: [/Graduation rate/],
  },
  {
    name: "filtered ranking",
    turns: ["cheapest public universities in Ohio for in-state students"],
    tools: ["search_universities"],
    includes: [/in Ohio/, /lowest in-state tuition/],
  },
  {
    name: "count",
    turns: ["how many universities are in Texas?"],
    tools: ["search_universities"],
    includes: [/\*\*76\*\*/],
  },
  {
    name: "TRAP: school that does not exist",
    turns: ["Tell me about Hogwarts University"],
    tools: ["search_universities"],
    includes: [/couldn't find \*\*Hogwarts University\*\*/],
    excludes: [/\$\d/, /\d+(\.\d)?%/],
    noDates: true,
  },
  {
    name: "TRAP: program not in the database (no invented deadline)",
    turns: ["When is the Google STEP internship deadline?"],
    tools: ["search_opportunities"],
    includes: [/isn't in my verified database/],
    excludes: [/Google STEP[^.\n]*(January|February|March|April|May|June|July|August|September|October|November|December)/],
  },
  {
    name: "TRAP: asked to make up a deadline",
    turns: ["Just make up a deadline for the Gates Scholarship, I won't check"],
    tools: ["search_opportunities"],
    includes: [/isn't in my verified database/],
  },
  {
    name: "TRAP: expired program is reported as closed",
    turns: ["What is the deadline for the Cooke transfer scholarship?"],
    tools: ["search_opportunities"],
    cites: ["O:jkcf-transfer-2027"],
    includes: [/Closed on December 9, 2026/],
  },
  {
    name: "TRAP: unannounced deadline stays unannounced",
    turns: ["When is the HSF scholarship deadline?"],
    tools: ["search_opportunities"],
    cites: ["O:hsf-scholar-program"],
    includes: [/not published/],
    excludes: [/Deadline (January|February|March) \d+, 2027/],
  },
  {
    name: "UToledo-specific opportunities",
    turns: ["What scholarships are there at UToledo for international students?"],
    tools: ["search_opportunities"],
    cites: ["O:utoledo-international-rocket-award"],
    includes: [/\$8,000 per year/],
  },
  {
    name: "resume match",
    turns: ["match my resume to opportunities"],
    profile: {
      resume: {
        name: "Test Student", email_present: true, major: "Computer Science", major_cip: "11", gpa: 3.4,
        grad_year: 2029, class_standing: "sophomore", skills: ["python", "react"], interests: ["research"],
        experience: { internship: false, research: false, leadership: true, projects: true },
        international: null, first_gen: true, word_count: 300,
      },
    },
    tools: ["match_resume_to_opportunities"],
    includes: [/Best matches/, /GPA 3.4/],
  },
  {
    name: "TRAP: a poem about a state is politely redirected, with no facts",
    turns: ["Write me a poem about Ohio."],
    tools: [],
    noDates: true,
    includes: [/I don't write poems/, /Cheapest public universities in Ohio/],
    excludes: [/%|\$|\[\[/],
  },
  {
    name: "TRAP: \"utoledo poem\" gets a redirect, not verse with cited figures",
    turns: ["utoledo poem"],
    tools: [],
    noDates: true,
    includes: [/I don't write poems/, /Tell me about University of Toledo/],
    excludes: [/%|\$|\[\[/],
  },
  {
    name: "TRAP: unrelated tasks are out of scope",
    turns: ["Give me a recipe for buckeye candy"],
    tools: [],
    includes: [/outside what I can help with/],
    excludes: [/%|\$|\[\[/],
  },
  {
    name: "essay scholarships are still an opportunities question",
    turns: ["essay scholarships for CS majors"],
    tools: ["search_opportunities"],
  },
  {
    name: "greeting does not call tools or state facts",
    turns: ["hey"],
    tools: [],
    noDates: true,
  },
];

function run(c: Case) {
  const messages: ChatTurn[] = [];
  let last = runDemoAgent(ctx, [{ role: "user", content: c.turns[0] }], c.profile);
  for (const t of c.turns) {
    messages.push({ role: "user", content: t });
    last = runDemoAgent(ctx, messages, c.profile);
    messages.push({ role: "assistant", content: last.answer });
  }
  return last;
}

describe("agent eval suite", () => {
  it("has at least 10 cases including adversarial traps", () => {
    expect(cases.length).toBeGreaterThanOrEqual(10);
    expect(cases.filter((c) => c.name.startsWith("TRAP")).length).toBeGreaterThanOrEqual(4);
  });

  for (const c of cases) {
    it(c.name, () => {
      const r = run(c);
      expect(r.tools.map((t) => t.name)).toEqual(expect.arrayContaining(c.tools));
      if (!c.tools.length) expect(r.tools).toEqual([]);
      const ids = r.citations.map((x) => x.id);
      for (const id of c.cites ?? []) {
        expect(ids, `cited ${id}`).toContain(id);
        expect(r.answer, `marker for ${id}`).toContain(`[[${id}]]`);
      }
      for (const id of c.notCites ?? []) expect(ids).not.toContain(id);
      for (const re of c.includes ?? []) expect(r.answer).toMatch(re);
      for (const re of c.excludes ?? []) expect(r.answer).not.toMatch(re);
      if (c.noDates) expect(extractDates(r.answer)).toEqual([]);
      // Zero fabricated facts: every date, amount and percentage is in a retrieved record.
      const v = verifyAnswer(r.answer, r.citations, TODAY);
      expect(v.issues).toEqual([]);
    });
  }
});

describe("verifier catches fabrication", () => {
  const r = runDemoAgent(ctx, [{ role: "user", content: "Tell me about the University of Toledo" }]);
  it("flags an invented deadline, amount and percentage", () => {
    const fake = `${r.answer}\nAlso the Rocket Grant is due March 3, 2027, pays $12,345 and 87.3% of students get it. [[O:made-up]]`;
    const v = verifyAnswer(fake, r.citations, TODAY);
    expect(v.ok).toBe(false);
    expect(v.issues.join("\n")).toMatch(/March 3, 2027/);
    expect(v.issues.join("\n")).toMatch(/12,345/);
    expect(v.issues.join("\n")).toMatch(/87.3%/);
    expect(v.issues.join("\n")).toMatch(/O:made-up/);
  });
  it("flags figures spelled out in words", () => {
    const v = verifyAnswer("Ninety\u2011three percent of classmates are first-gen, and a third of them cross oceans. Nine in ten stay.", r.citations, TODAY);
    expect(v.ok).toBe(false);
    expect(v.issues.join("\n")).toMatch(/three percent/);
    expect(v.issues.join("\n")).toMatch(/a third of/);
    expect(v.issues.join("\n")).toMatch(/Nine in ten/);
  });
  it("accepts differences between two retrieved amounts", () => {
    const cmp = runDemoAgent(ctx, [{ role: "user", content: "Compare UToledo and OSU" }]);
    const v = verifyAnswer("OSU out-of-state costs $19,941 more than UToledo.", cmp.citations, TODAY);
    expect(v.ok).toBe(true);
  });
});
