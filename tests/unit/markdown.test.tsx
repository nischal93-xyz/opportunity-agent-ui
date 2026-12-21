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
});
