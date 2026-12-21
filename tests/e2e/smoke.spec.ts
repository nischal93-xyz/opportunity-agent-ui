import { expect, test, type Page } from "@playwright/test";

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

test("chat answer -> citation chip -> source drawer", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/");
  await expect(page.getByTestId("starter")).toHaveCount(4);

  await page.getByTestId("composer").fill("Tell me about the University of Toledo");
  await page.getByTestId("composer").press("Enter");

  const answer = page.getByTestId("assistant-message").last();
  await expect(answer).toContainText("University of Toledo", { timeout: 20_000 });
  await expect(answer.getByTestId("verify-ok")).toBeVisible({ timeout: 20_000 });

  await answer.getByTestId("citation-chip").first().click();
  const drawer = page.getByTestId("source-drawer");
  await expect(drawer).toBeVisible();
  await expect(drawer).toContainText("University of Toledo");
  await expect(drawer.getByTestId("last-verified")).not.toBeEmpty();
  await expect(drawer.locator("a[href*=\"collegescorecard.ed.gov\"]").first()).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  expect(errors).toEqual([]);
});

test("command palette jumps to any university", async ({ page, isMobile }) => {
  const errors = trackErrors(page);
  await page.goto("/");
  await expect(page.getByTestId("starter")).toHaveCount(4);
  if (isMobile) {
    await page.getByTestId("open-palette").click();
  } else {
    await page.keyboard.press("ControlOrMeta+k");
  }
  await expect(page.getByTestId("palette")).toBeVisible();
  await page.getByTestId("palette-input").fill("ohio state");
  await expect(page.getByTestId("palette-university").first()).toContainText("Ohio State");
  await page.keyboard.press("Enter");

  const drawer = page.getByTestId("source-drawer");
  await expect(drawer).toBeVisible();
  await expect(drawer).toContainText("Ohio State University");
  expect(errors).toEqual([]);
});

test("trap question says the data is missing instead of guessing", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("composer").fill("What is the deadline for the Zorblax Quantum Fellowship?");
  await page.getByTestId("composer").press("Enter");
  const answer = page.getByTestId("assistant-message").last();
  await expect(answer).toContainText(/isn't in my verified|not in my|don't have/i, { timeout: 20_000 });
});

test("instant explorer filters universities without the chat", async ({ page, isMobile }) => {
  const errors = trackErrors(page);
  await page.goto("/");
  await expect(page.getByTestId("starter")).toHaveCount(4);
  if (isMobile) await page.getByRole("button", { name: "Open sidebar" }).click();
  await page.getByTestId("explore-universities").click();
  await expect(page.getByTestId("explorer-count")).toContainText("1,385");
  await page.getByTestId("explorer-search").fill("toledo");
  await expect(page.getByTestId("explorer")).toContainText("University of Toledo");
  await expect(page.getByTestId("explorer-count")).not.toContainText("1,385");
  expect(errors).toEqual([]);
});
