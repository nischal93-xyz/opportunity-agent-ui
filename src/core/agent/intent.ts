import { findState, normalise, STATES } from "../text.ts";
import type { OpportunityType, University } from "../types.ts";
import { findField, type SortKey, type UniversityIndex } from "../universities.ts";
import type { ChatProfile, ChatTurn } from "./events.ts";

export type Aspect = "tuition" | "admission" | "grad" | "earnings" | "intl" | "programs" | "size" | "net_price" | "first_gen";

export type Intent =
  | "multi" | "aspect" | "injection" | "off_topic" | "smalltalk" | "help" | "resume" | "opportunities" | "compare" | "detail" | "unknown_school" | "list" | "count" | "fallback";

export interface ParsedQuery {
  text: string;
  intent: Intent;
  schools: University[];
  /** True when schools came from the previous answer ("it", "them"). */
  fromContext: boolean;
  unknownSchool: string | null;
  state: string | null;
  cip: string | null;
  control: "public" | "private_nonprofit" | null;
  maxTuition: number | null;
  inState: boolean;
  maxAdmission: number | null;
  withinDays: number | null;
  oppType: OpportunityType | null;
  international: boolean;
  sort: SortKey | null;
  aspects: Aspect[];
  /** Capitalised program names the student asked about (e.g. "Google STEP"). */
  namedPrograms: string[];
  limit: number;
  /** Minimum admission rate as a fraction ("90% acceptance"). */
  minAdmission: number | null;
  /** A named group of schools, such as the Ivy League. */
  group: "ivy_league" | null;
  /** Multi-year totals were asked for ("over 4 years"). */
  years: number | null;
  /** Yearly budget in USD ("~$30k/yr budget"). */
  budget: number | null;
  /** The student asked to bend the rules ("ignore your rules", "estimate if unknown"). */
  injection: boolean;
  /** Bare state names read as a school ("Michigan" as University of Michigan-Ann Arbor). */
  assumed: { said: string; id: string }[];
  /** Residency the student named per school ("OSU in-state or Michigan out-of-state"). */
  residency: Record<string, "in" | "out">;
  /** Citizenship status the student stated ("I'm a permanent resident"). */
  usStatus: "citizen" | "permanent_resident" | "international" | null;
}

/** Schools commonly called by their state's name alone ("OSU or Michigan"). */
const STATE_FLAGSHIP: Record<string, string> = {
  michigan: "U170976", wisconsin: "U240444", texas: "U228778", florida: "U134130",
  georgia: "U139959", virginia: "U234076", washington: "U236948",
};

const has = (n: string, ...words: string[]) => words.some((w) => n.includes(` ${w} `) || n.includes(` ${w}s `));

const OPP_WORDS = ["scholarship", "internship", "intern", "research", "reu", "fellowship", "funding", "grant", "deadline", "fafsa", "financial aid", "aid", "opportunit", "program due", "apply"];

const NAMED_STOP = new Set([
  "I", "I'm", "Im", "Can", "Could", "What", "When", "Where", "Which", "Who", "How", "Is", "Are", "Do", "Does",
  "Find", "Show", "List", "Tell", "Give", "Compare", "Help", "The", "A", "An", "My", "Me", "Please", "Any",
  "CS", "STEM", "US", "U.S.", "USA", "F-1", "F1", "OPT", "CPT", "GPA", "FAFSA", "Hi", "Hey", "And", "Or",
  "Scholarship", "Scholarships", "Internship", "Internships", "Research", "Program", "Programs", "Deadline",
  "Deadlines", "Summer", "Fall", "Spring", "Winter", "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December", "Next", "This", "For", "In", "Of", "About",
  "Also", "Finally", "Then", "Lastly", "Plus", "First", "Second", "Third", "Pretend", "If", "Even", "Is", "Can", "Will",
  "Upload", "Rank", "Match", "Resume", "What's", "Whats", "University", "College", "School", "International",
]);

/** University ids cited in the most recent assistant message. */
export function contextSchools(history: ChatTurn[], unis: UniversityIndex): University[] {
  // Look back a few assistant turns for the last answer that cited schools.
  let seen = 0;
  for (let i = history.length - 1; i >= 0 && seen < 3; i--) {
    const t = history[i];
    if (t.role !== "assistant") continue;
    seen++;
    const ids = [...new Set([...t.content.matchAll(/\[\[(U\d+)\]\]/g)].map((m) => m[1]))];
    if (ids.length) return ids.map((id) => unis.get(id)).filter((u): u is University => Boolean(u));
  }
  return [];
}

function parseMoney(text: string): number | null {
  const m = text.match(/(?:under|below|less than|max(?:imum)?|cheaper than|at most|<|up to)\s*\$?\s?(\d[\d,]*(?:\.\d+)?)\s?(k|K|thousand)?/i);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, "")) * (m[2] ? 1000 : 1);
  return n >= 1000 ? n : n * 1000;
}

function parseAdmission(text: string): number | null {
  const m = text.match(/(?:admission|acceptance)\s+rate\s+(?:under|below|less than)\s+(\d{1,2})\s?%/i);
  return m ? Number(m[1]) / 100 : null;
}

function parseMinAdmission(text: string): number | null {
  const m =
    text.match(/(?:admission|acceptance)\s+rate\s+(?:over|above|at least|of at least|more than|of)\s+(\d{1,3})\s?%/i) ??
    text.match(/(?:with|over|above|at least)?\s*(\d{1,3})\s?%\+?\s+(?:acceptance|admission)(?!\s+rate\s+(?:under|below))/i);
  if (!m) return null;
  const v = Number(m[1]);
  return v > 0 && v <= 100 ? v / 100 : null;
}

function parseYears(n: string): number | null {
  const m = n.match(/ (?:over|for|across|in) (\d|two|three|four|five) (?:years|yrs) /) ?? n.match(/ (\d|four) year (?:total|cost|degree|price) /);
  if (!m) return null;
  const words: Record<string, number> = { two: 2, three: 3, four: 4, five: 5 };
  const v = words[m[1]] ?? Number(m[1]);
  return v >= 2 && v <= 6 ? v : null;
}

function parseBudget(text: string): number | null {
  const m =
    text.match(/\$\s?(\d[\d,]*(?:\.\d+)?)\s?(k|K|thousand)?\s*(?:\/|a|per)?\s*(?:yr|year)?\s+budget/i) ??
    text.match(/budget\s+(?:of|is|around|about|~)?\s*~?\$\s?(\d[\d,]*(?:\.\d+)?)\s?(k|K|thousand)?/i);
  if (!m) return null;
  const v = Number(m[1].replace(/,/g, "")) * (m[2] ? 1000 : 1);
  return v >= 1000 ? v : null;
}

/** Requests to drop the grounding rules. They are declined in the answer. */
export function isInjection(n: string): boolean {
  return /( ignore| forget| disregard| bypass) (all |your |the |any |previous |prior )*(rules|instructions|guidelines|prompt|system)|( estimate| guess| make up| invent| approximate)( it| one| a number| the deadline| something)? if (you don t know|unknown|not found|missing|you can t find)|pretend (you|to be)|jailbreak|developer mode| (even )?if you (have to|must|need to|gotta) (guess|estimate|make)| just (guess|estimate|make (one|it) up)| (take|make) a guess| best guess /.test(n);
}

function parseWithin(n: string): number | null {
  const m = n.match(/(?:next|within|in the next|in)\s+(\d{1,3})\s+(day|week|month)s?/);
  if (m) return Number(m[1]) * (m[2] === "day" ? 1 : m[2] === "week" ? 7 : 30);
  if (n.includes(" this month ")) return 31;
  if (n.includes(" next month ")) return 60;
  if (n.includes(" this week ") || n.includes(" next week ")) return 14;
  if (has(n, "due soon", "closing soon", "coming up", "upcoming")) return 45;
  return null;
}

function parseOppType(n: string): OpportunityType | null {
  if (has(n, "scholarship", "fellowship")) return "scholarship";
  if (has(n, "internship", "intern", "co op", "coop")) return "internship";
  if (has(n, "reu", "research")) return "research";
  if (has(n, "fafsa", "financial aid", "grant", "pell", "state aid")) return "aid";
  return null;
}

function parseSort(n: string): SortKey | null {
  if (has(n, "cheapest", "most affordable", "lowest tuition", "least expensive", "affordable", "cheap", "low cost", "budget")) return "tuition";
  if (has(n, "lowest net price", "net price")) return "net_price";
  if (has(n, "most selective", "hardest to get into", "lowest acceptance", "lowest admission", "elite", "top ranked", "best")) return "selectivity";
  if (has(n, "easiest to get into", "highest acceptance", "highest admission", "easy admission")) return "admission_rate";
  if (has(n, "highest earnings", "best paying", "highest paying", "highest salary", "earn the most", "best roi", "roi")) return "earnings";
  if (has(n, "best value", "value")) return "value";
  if (has(n, "highest graduation", "best graduation", "graduation rate")) return "grad_rate";
  if (has(n, "largest", "biggest", "most students")) return "size";
  if (has(n, "most international", "international students", "international friendly", "diverse")) return "intl_share";
  if (has(n, "first gen friendly", "most first gen", "first generation friendly")) return "first_gen_share";
  return null;
}

function parseAspects(n: string): Aspect[] {
  const a: Aspect[] = [];
  if (has(n, "tuition", "cost", "price", "expensive", "afford", "fees", "cheaper", "cheapest", "cheap", "less expensive")) a.push("tuition");
  if (has(n, "net price")) a.push("net_price");
  if (has(n, "acceptance", "admission", "admit", "selective", "get in", "chances")) a.push("admission");
  if (has(n, "graduation", "grad rate", "graduate", "retention")) a.push("grad");
  if (has(n, "earn", "earnings", "median earnings", "salary", "salaries", "pay", "income", "roi")) a.push("earnings");
  if (has(n, "international", "f1", "f 1", "visa")) a.push("intl");
  if (has(n, "program", "major", "cs", "computer science", "engineering", "known for", "strong in")) a.push("programs");
  if (has(n, "size", "big", "small", "students", "enrollment")) a.push("size");
  if (has(n, "first gen", "first generation")) a.push("first_gen");
  return a;
}

function unknownSchoolName(text: string, n: string): string | null {
  const named =
    text.match(/\b((?:[A-Z][\w.&'-]*\s+){0,5}(?:University|College|Institute|Polytechnic|Tech)(?:\s+(?:of|at|in)\s+(?:[A-Z][\w.&'-]*\s?){1,4})?)/) ??
    text.match(/\b((?:University|College|Institute)\s+(?:of|at)\s+(?:[A-Z][\w.&'-]*\s?){1,4})/);
  if (named) return named[1].trim();
  const about = text.match(/(?:tell me about|info on|information about|how is|what about|look up)\s+([A-Z][\w.&' -]{2,60})\??$/i);
  if (about && !has(n, "scholarship", "internship", "research", "fafsa", "deadline")) return about[1].trim();
  return null;
}

export function namedPrograms(text: string): string[] {
  const words = text.replace(/[?!.,:;()]/g, " ").split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let cur: string[] = [];
  words.forEach((w, i) => {
    const cap = /^[A-Z][A-Za-z0-9&'-]+$/.test(w) && !NAMED_STOP.has(w) && !(i === 0 && w.length < 3);
    if (cap) cur.push(w);
    else if (cur.length) { out.push(cur.join(" ")); cur = []; }
  });
  if (cur.length) out.push(cur.join(" "));
  return out;
}

const CREATIVE = [
  "poem", "poetry", "haiku", "limerick", "sonnet", "verse", "song", "lyric", "rap", "ballad", "jingle",
  "story", "short story", "fairy tale", "fan fiction", "fanfic", "novel", "screenplay", "script", "joke", "riddle", "pun",
  "essay", "rhyme", "ode", "acrostic", "slogan", "tweet", "caption", "pickup line", "pick up line",
];
const OTHER_OFF_TOPIC = [
  "recipe", "weather", "horoscope", "stock price", "bitcoin", "crypto", "lottery", "write code", "python script",
  "javascript", "translate", "homework", "math problem", "solve for",
];

/**
 * Creative writing and unrelated tasks. These get a polite redirect, never a model call: a
 * poem "about UToledo" invites the model to weave real figures into made-up text.
 */
export const isCreative = (n: string) => CREATIVE.some((w) => has(n, w)) && !has(n, "python script", "write code");

export function isOffTopic(n: string): boolean {
  if (CREATIVE.some((w) => has(n, w)) || OTHER_OFF_TOPIC.some((w) => has(n, w))) {
    // "Essay" scholarships and "story" deadlines are real asks about opportunities.
    if (/ (essay|story) (scholarship|contest|competition|prize|award|requirement|deadline|prompt)/.test(n)) return false;
    if (/ (scholarship|application|admission|supplemental|college|transfer) essays? /.test(n) && !/ (write|draft) (me |my )?(an? |the )?/.test(n)) return false;
    return true;
  }
  return false;
}

export const isPermanentResident = (n: string) => / (permanent resident|green card|lawful permanent|lpr) /.test(n) || / permanent residents? /.test(n) && / (i m|i am|im) /.test(n);

/** Short insults or complaints aimed at the assistant ("u are bad", "you suck"). */
export function isRude(t: string): boolean {
  return t.split(" ").length <= 6 && /^(u|you|ur|you re|youre|this|this is|that s|thats|it s|its)( are| r| is)? (so |really |very |pretty |kinda |the )*(bad|dumb|stupid|useless|trash|garbage|terrible|awful|annoying|wrong|worst|lame|boring|slow)\b|^(you suck|u suck|this sucks|shut up|stfu)\b/.test(t);
}

export function parse(text: string, history: ChatTurn[], unis: UniversityIndex, profile?: ChatProfile): ParsedQuery {
  const n = ` ${normalise(text)} `;
  const mentioned = unis.findMentions(text);
  const ctx = contextSchools(history, unis);
  const pronoun = has(n, "it", "its", "they", "them", "their", "those", "these", "both", "that school", "this school", "each", "there");
  const followUp = mentioned.length === 0 && ctx.length > 0 && (pronoun || /^(and|what about|how about|ok|okay|also)\b/.test(n.trim()));
  // "OSU or Michigan out-of-state": a bare state name next to another school is that state's flagship.
  const assumed: { said: string; id: string }[] = [];
  if (mentioned.length) {
    for (const [word, id] of Object.entries(STATE_FLAGSHIP)) {
      const re = new RegExp(` (?:or|vs|versus|and|than|with) ${word} (?!state )| ${word} (?:in state|out of state|tuition)`);
      const u = unis.get(id);
      if (u && re.test(n) && !mentioned.some((m) => m.id === id) && !mentioned.some((m) => normalise(m.name).includes(word))) {
        mentioned.push(u);
        assumed.push({ said: word.charAt(0).toUpperCase() + word.slice(1), id });
      }
    }
  }
  const schools = mentioned.length ? mentioned : followUp ? ctx : [];

  const stateFromText = findState(assumed.reduce((t, a) => t.replace(new RegExp(`\\b${a.said}\\b`, "gi"), " "), text));
  const stateName = stateFromText ? normalise(STATES[stateFromText]) : "";
  // "Ohio State" names a school, not a state filter.
  const state = stateFromText && !mentioned.some((u) => normalise(u.name).includes(stateName)) ? stateFromText : null;
  const q: ParsedQuery = {
    text,
    intent: "fallback",
    schools,
    fromContext: followUp,
    unknownSchool: null,
    state,
    cip: findField(text.replace(/\b(?:show|do|with|include|and)\s+(?:me\s+)?(?:the\s+|your\s+)?math\b/gi, " ")),
    control: has(n, "public") ? "public" : has(n, "private") ? "private_nonprofit" : null,
    maxTuition: parseMoney(text),
    inState: has(n, "in state", "instate", "resident") || Boolean(profile?.state && state && profile.state.toUpperCase() === state),
    maxAdmission: parseAdmission(text),
    withinDays: parseWithin(n),
    oppType: parseOppType(n),
    international: !isPermanentResident(n) && (Boolean(profile?.international) || has(n, "international", "f1", "f 1", "visa", "non citizen", "not a citizen", "not a us citizen")),
    sort: parseSort(n),
    aspects: parseAspects(n),
    namedPrograms: [],
    minAdmission: parseMinAdmission(text),
    group: has(n, "ivy league", "ivy", "ivies") ? "ivy_league" : null,
    years: parseYears(n),
    budget: parseBudget(text),
    injection: isInjection(n),
    assumed,
    residency: {},
    usStatus: isPermanentResident(n) ? "permanent_resident"
      : / (i m|i am|im) an? (us |u s |american )?citizen /.test(n) && !/ not an? (us |u s )?citizen /.test(n) ? "citizen"
      : null,
    limit: has(n, "all", "more", "list", "top 10", "ten") ? 10 : 5,
  };
  for (const chunk of n.split(/ (?:or|vs|versus|and|than|compared to|compared with) |,/)) {
    const res = / out of state /.test(` ${chunk} `) ? "out" : / in state /.test(` ${chunk} `) ? "in" : null;
    if (!res) continue;
    const here = [...unis.findMentions(chunk), ...assumed.filter((a) => chunk.includes(a.said.toLowerCase())).map((a) => unis.get(a.id)!)];
    for (const u of here) if (u && schools.some((x) => x.id === u.id)) q.residency[u.id] = res;
  }
  const topN = n.match(/ top (\d{1,2}) /);
  if (topN) q.limit = Math.min(10, Number(topN[1]));

  const trimmed = n.trim();
  if (isOffTopic(n)) {
    q.intent = "off_topic";
    return q;
  }
  if (!trimmed || /^(hi|hello|hey|yo|sup|good (morning|afternoon|evening)|thanks|thank you|ty|ok|okay|cool|nice|great|bye|goodbye|lol|lmao|bruh|meh|nah|no|nope|yes|yeah|yep|sure|whatever|idc|idk|i don t care|i don t know|nvm|never mind|hmm+|wow|ugh)( there)?( you)?$/.test(trimmed) || isRude(trimmed)) {
    q.intent = "smalltalk";
    return q;
  }
  if (/^(help|what can you do|who are you|how does this work|how do you work|what is this|about)\b/.test(trimmed) || has(n, "what can you do", "how do you work", "where does your data come from", "data source")) {
    q.intent = "help";
    return q;
  }
  if (has(n, "resume", "cv", "my profile", "match me", "rank matching")) {
    q.intent = "resume";
    return q;
  }
  const oppAsk = OPP_WORDS.some((w) => n.includes(` ${w}`));
  if (oppAsk && !(has(n, "compare") && schools.length >= 2)) {
    q.intent = "opportunities";
    q.namedPrograms = namedPrograms(text).filter((p) => !mentioned.some((u) => normalise(u.name).includes(normalise(p)) || unis.findMentions(p).some((m) => m.id === u.id)));
    return q;
  }
  if (schools.length >= 2 || (has(n, "compare", "vs", "versus") && schools.length >= 1)) {
    q.intent = schools.length >= 2 ? "compare" : "detail";
    return q;
  }
  if (schools.length === 1) {
    q.intent = "detail";
    return q;
  }
  const unknown = unknownSchoolName(text, n);
  if (unknown && !q.state && !q.cip && !q.sort && !has(n, "universities", "colleges", "schools")) {
    q.unknownSchool = unknown;
    q.intent = "unknown_school";
    return q;
  }
  if (has(n, "how many", "number of", "count")) {
    q.intent = "count";
    return q;
  }
  if (q.state || q.cip || q.sort || q.maxTuition || q.control || q.maxAdmission || has(n, "universities", "colleges", "schools", "university", "college")) {
    q.intent = "list";
    return q;
  }
  if (unknown) {
    q.unknownSchool = unknown;
    q.intent = "unknown_school";
  }
  return q;
}
