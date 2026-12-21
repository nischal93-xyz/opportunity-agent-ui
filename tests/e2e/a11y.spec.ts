import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} mode`, () => {
    test.use({ colorScheme: scheme });
    for (const path of ["/", "/explore/universities?state=OH", "/explore/scholarships"]) {
      test(`no WCAG 2 A/AA violations on ${path}`, async ({ page }) => {
        await page.clock.setFixedTime(new Date("2026-12-21T12:00:00"));
        await page.goto(path);
        await expect(page.locator("main")).toBeVisible();
        await page.waitForTimeout(800); // data chunk + fonts
        const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
        expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
      });
    }
  });
}
