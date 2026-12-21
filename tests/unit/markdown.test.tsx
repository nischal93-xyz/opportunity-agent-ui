import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TooltipProvider } from "../../src/components/ui/tooltip.tsx";
import { Markdown } from "../../src/ui/lib/markdown.tsx";
import type { Citation } from "../../src/core/citations.ts";

const cite = { id: "U206084", kind: "university", title: "University of Toledo", subtitle: "", source_label: "College Scorecard", facts: [] } as unknown as Citation;
const html = (text: string) =>
  renderToStaticMarkup(createElement(TooltipProvider, null, createElement(Markdown, { text, citations: [cite], onCite: () => {} })));

describe("answer markdown", () => {
  it("renders citation markers inside italic and bold text as chips", () => {
    for (const text of ["*In Toledo\u202f[[U206084]] the Rockets rise.*", "**University of Toledo [[U206084]]** is public."]) {
      const out = html(text);
      expect(out).not.toContain("[[U206084]]");
      expect(out).toContain('data-testid="citation-chip"');
    }
  });
  it("renders <url> autolinks without the angle brackets in the href", () => {
    const out = html("Website: <https://miamioh.edu/> and <www.fiu.edu/>");
    expect(out).toContain('href="https://miamioh.edu/"');
    expect(out).toContain('href="https://www.fiu.edu/"');
    expect(out).not.toContain("%3E");
    expect(out).not.toContain("&lt;");
  });
  it("drops bracket notes that are not citation markers", () => {
    const out = html("None found. [[search_opportunities result shows total_matches 0]] Next.");
    expect(out).not.toContain("search_opportunities");
    expect(out).not.toContain("[[");
  });
  it("links bare school domains", () => {
    const out = html("Website: umich.edu and www.osu.edu/admissions.");
    expect(out).toContain('href="https://umich.edu"');
    expect(out).toContain('href="https://www.osu.edu/admissions"');
  });
});

