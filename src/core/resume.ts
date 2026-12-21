import { findField } from "./universities.ts";
import { CIP_FAMILIES } from "./cip.ts";

export interface ResumeProfile {
  name: string | null;
  email_present: boolean;
  major: string | null;
  /** Two-digit CIP family for the major, when recognised. */
  major_cip: string | null;
  gpa: number | null;
  grad_year: number | null;
  class_standing: "first_year" | "sophomore" | "junior" | "senior" | null;
  skills: string[];
  interests: string[];
  experience: { internship: boolean; research: boolean; leadership: boolean; projects: boolean };
  international: boolean | null;
  first_gen: boolean | null;
  word_count: number;
}

const SKILLS = [
  "python", "java", "javascript", "typescript", "c++", "c#", "c", "go", "rust", "sql", "r", "matlab",
  "react", "node", "next.js", "django", "flask", "fastapi", "aws", "azure", "gcp", "docker",
  "kubernetes", "git", "linux", "tensorflow", "pytorch", "pandas", "numpy", "machine learning",
  "deep learning", "data analysis", "excel", "tableau", "figma", "html", "css", "solidworks",
  "autocad", "plc", "labview", "arduino", "cad", "spss", "swift", "kotlin", "mongodb", "postgresql",
];

const INTERESTS: Record<string, string[]> = {
  research: ["research", "lab", "publication", "poster", "thesis"],
  "machine learning": ["machine learning", "deep learning", "neural", "ai ", "artificial intelligence"],
  "software engineering": ["software", "full stack", "web development", "backend", "frontend"],
  "data science": ["data science", "analytics", "data analysis", "statistics"],
  cybersecurity: ["security", "cyber", "ctf", "penetration"],
  robotics: ["robot", "controls", "automation", "plc"],
  space: ["nasa", "aerospace", "satellite", "rocket"],
  energy: ["energy", "solar", "battery", "nuclear"],
  health: ["health", "clinical", "medical", "biomedical"],
  "public service": ["volunteer", "nonprofit", "community service", "policy"],
  "study abroad": ["study abroad", "exchange program"],
};

function escape(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function parseResumeText(raw: string, now = new Date()): ResumeProfile {
  const text = raw.split(String.fromCharCode(0)).join(" ").replace(/[ \t]+/g, " ");
  const lower = ` ${text.toLowerCase()} `;
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  const gpaMatch =
    text.match(/\bGPA\b[^0-9]{0,15}([0-4]\.\d{1,2})(?:\s*\/\s*4(?:\.0+)?)?/i) ??
    text.match(/([0-4]\.\d{1,2})\s*\/\s*4\.0+\s*GPA/i);
  const gpa = gpaMatch ? Number(gpaMatch[1]) : null;

  const thisYear = now.getUTCFullYear();
  const years = [...text.matchAll(/(?:expected|graduat\w*|class of|anticipated)[^0-9\n]{0,25}((?:19|20)\d{2})/gi)].map((m) => Number(m[1]));
  const grad_year = years.length ? Math.max(...years) : null;

  let class_standing: ResumeProfile["class_standing"] = null;
  if (/\bfreshman|first[- ]year\b/i.test(text)) class_standing = "first_year";
  else if (/\bsophomore\b/i.test(text)) class_standing = "sophomore";
  else if (/\bjunior\b/i.test(text)) class_standing = "junior";
  else if (/\bsenior\b/i.test(text)) class_standing = "senior";
  else if (grad_year) {
    const left = grad_year - thisYear + (now.getUTCMonth() >= 6 ? 0 : 1);
    class_standing = left >= 4 ? "first_year" : left === 3 ? "sophomore" : left === 2 ? "junior" : left >= 0 ? "senior" : null;
  }

  const majorLine =
    lines.find((l) => /\b(B\.?S\.?|B\.?A\.?|Bachelor|Major|BSc|BEng)\b/i.test(l)) ?? "";
  const major_cip = findField(majorLine) ?? findField(text.slice(0, 1500));
  const majorMatch = majorLine.match(/(?:in|of|major:?)\s+([A-Z][A-Za-z &]+?)(?:,|\||\(|-|\d|$)/);
  const major = majorMatch ? majorMatch[1].trim() : major_cip ? CIP_FAMILIES[major_cip] : null;

  const skills = SKILLS.filter((s) => {
    if (s.length <= 2) return new RegExp(`(^|[\\s,(/])${escape(s)}([\\s,)/]|$)`, "i").test(text.replace(/\n/g, " ")) && /skills|languages/i.test(text);
    return lower.includes(s.endsWith("+") || s.endsWith("#") ? s : ` ${s}`);
  });

  const interests = Object.entries(INTERESTS)
    .filter(([, words]) => words.some((w) => lower.includes(w)))
    .map(([k]) => k);

  const first = lines[0] ?? "";
  const name = /^[A-Z][a-z]+(?: [A-Z][a-z'.-]+){1,3}$/.test(first) ? first : null;

  return {
    name,
    email_present: /[\w.+-]+@[\w-]+\.[\w.]+/.test(text),
    major,
    major_cip,
    gpa: gpa !== null && gpa <= 4.0 ? gpa : null,
    grad_year,
    class_standing,
    skills,
    interests,
    experience: {
      internship: /\bintern(ship)?\b/i.test(text),
      research: /\bresearch\b/i.test(text),
      leadership: /\b(president|captain|lead|leader|founder|officer|chair)\b/i.test(text),
      projects: /\bprojects?\b/i.test(text),
    },
    international: /\b(f-?1|international student|opt|cpt)\b/i.test(text) ? true : null,
    first_gen: /first[- ]generation/i.test(text) ? true : null,
    word_count: text.split(/\s+/).filter(Boolean).length,
  };
}
