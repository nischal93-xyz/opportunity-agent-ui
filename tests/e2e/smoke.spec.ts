import { expect, test, type Page } from "@playwright/test";

/** Server date is pinned to 2026-12-21 (APP_TODAY in playwright.config.ts); pin the browser too. */
const NOON_DEC_21 = new Date("2026-12-21T12:00:00");

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

async function open(page: Page, path = "/") {
  await page.clock.setFixedTime(NOON_DEC_21);
  await page.goto(path);
}

async function ready(page: Page) {
  await expect(page.getByTestId("starter")).toHaveCount(4);
}

async function ask(page: Page, text: string) {
  await page.getByTestId("composer").fill(text);
  await page.getByTestId("composer").press("Enter");
  const answer = page.getByTestId("assistant-message").last();
  await expect(answer.getByTestId("verify-ok").or(answer.getByTestId("verify-warn"))).toBeVisible({ timeout: 20_000 });
  return answer;
}

test.describe("chat", () => {
  test("answer -> citation chip -> record drawer", async ({ page }) => {
    const errors = trackErrors(page);
    await open(page);
    await ready(page);
    const answer = await ask(page, "Tell me about the University of Toledo");
    await expect(answer).toContainText("University of Toledo");
    await expect(answer.getByTestId("verify-ok")).toBeVisible();

    await answer.getByTestId("citation-chip").first().click();
    const drawer = page.getByTestId("source-drawer");
    await expect(drawer).toBeVisible();
    await expect(drawer).toContainText("University of Toledo");
    await expect(drawer.getByTestId("last-verified")).toHaveText("November 2, 2026");
    await expect(drawer.locator('a[href*="collegescorecard.ed.gov"]').first()).toBeVisible();
    await expect(page).toHaveURL(/record=U206084/);

    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    await expect(page).not.toHaveURL(/record=/);
    expect(errors).toEqual([]);
  });

  test("streams from the server and labels the no-key fallback calmly", async ({ page }) => {
    await open(page);
    await ready(page);
    await page.getByTestId("composer").fill("Compare UToledo and Ohio State for CS");
    await page.getByTestId("composer").press("Enter");
    const answer = page.getByTestId("assistant-message").last();
    // Text arrives in pieces: the answer is visibly incomplete before it is done.
    await expect(answer.locator(".caret")).toBeVisible({ timeout: 10_000 });
    await expect(answer.getByTestId("verify-ok")).toBeVisible({ timeout: 20_000 });
    await expect(answer.getByTestId("mode-notice")).toContainText("no model key is set");
    await expect(answer.getByTestId("mode-notice")).toContainText("facts and sources are the same");
    await expect(answer.locator(".caret")).toHaveCount(0);
  });

  test("falls back to in-browser search when the server is unreachable", async ({ page }) => {
    const errors = trackErrors(page);
    await page.route("**/api/**", (r) => r.abort("connectionrefused"));
    await open(page);
    await ready(page);
    await expect(page.getByTestId("mode-badge")).toContainText("In-browser search");
    const answer = await ask(page, "Tell me about Ohio State");
    await expect(answer.getByTestId("mode-notice")).toContainText("Grounded search in your browser");
    await expect(answer).toContainText("Ohio State University");
    expect(errors.filter((e) => !/ERR_CONNECTION_REFUSED|Failed to load resource/.test(e))).toEqual([]);
  });

  test("two-school comparison uses comparatives", async ({ page }) => {
    await open(page);
    await ready(page);
    const answer = await ask(page, "Compare UToledo and Ohio State");
    await expect(answer.getByTestId("answer-table")).toBeVisible();
    await expect(answer).toContainText("Lower out-of-state tuition");
    await expect(answer).toContainText("Higher graduation rate");
    await expect(answer).not.toContainText(/Lowest|Highest|Largest/);
  });

  test("UToledo CS scholarships are split by scope and say what's missing", async ({ page }) => {
    await open(page);
    await ready(page);
    const answer = await ask(page, "UToledo CS scholarships");
    await expect(answer).toContainText("School-specific: run by University of Toledo");
    await expect(answer).toContainText("don't have any University of Toledo-specific CS-relevant scholarships");
    await expect(answer).toContainText("National: open to students at any eligible school, including University of Toledo");
    const badges = answer.getByTestId("scope-badge");
    await expect(badges.first()).toBeVisible();
    await expect(answer.locator('[data-testid="scope-badge"][data-scope="national"]')).not.toHaveCount(0);
    await expect(answer.locator('[data-testid="scope-badge"][data-scope="institutional"]')).toHaveCount(0);
  });

  test("a school's own awards are labelled School-specific", async ({ page }) => {
    await open(page);
    await ready(page);
    const answer = await ask(page, "What scholarships are there at UToledo for international students?");
    await expect(answer.locator('[data-testid="scope-badge"][data-scope="institutional"]').first()).toBeVisible();
    await expect(answer).toContainText("International Rocket Award");
  });

  test("trap question says the data is missing instead of guessing", async ({ page }) => {
    await open(page);
    await ready(page);
    const answer = await ask(page, "What is the deadline for the Zorblax Quantum Fellowship?");
    await expect(answer).toContainText(/isn't in my verified database/);
  });

  test("chit-chat shows no search step", async ({ page }) => {
    await open(page);
    await ready(page);
    await page.getByTestId("composer").fill("u are bad");
    await page.getByTestId("composer").press("Enter");
    const answer = page.getByTestId("assistant-message").last();
    await expect(answer.getByRole("button", { name: "Copy answer" })).toBeAttached({ timeout: 20_000 });
    await expect(answer).not.toContainText(/Searched|Looked up/);
  });

  test("4-year cost math passes the fact check", async ({ page }) => {
    await open(page);
    await ready(page);
    const answer = await ask(page, "Which is cheaper over 4 years, OSU in-state or Michigan out-of-state? Show the math");
    await expect(answer).toContainText("× 4 =");
    await expect(answer.getByTestId("verify-ok")).toBeVisible();
  });

  test("a poem request is redirected with no grounded badge or raw markers", async ({ page }) => {
    await open(page);
    await ready(page);
    await page.getByTestId("composer").fill("utoledo poem");
    await page.getByTestId("composer").press("Enter");
    const answer = page.getByTestId("assistant-message").last();
    await expect(answer.getByRole("button", { name: "Copy answer" })).toBeAttached({ timeout: 20_000 });
    await expect(answer).toContainText(/I don't write poems/);
    await expect(answer).not.toContainText("[[");
    await expect(answer.getByTestId("verify-ok")).toHaveCount(0);
    await expect(answer.getByTestId("citation-chip")).toHaveCount(0);
  });
});

test.describe("command palette", () => {
  test("is centered in the viewport with a full-screen scrim", async ({ page, isMobile }) => {
    await open(page);
    await ready(page);
    await page.getByTestId("open-palette").click();
    const dialog = page.getByTestId("palette");
    await expect(dialog).toBeVisible();
    await page.waitForTimeout(300); // open animation
    const box = (await dialog.boundingBox())!;
    const vp = page.viewportSize()!;
    expect(Math.abs(box.x + box.width / 2 - vp.width / 2)).toBeLessThanOrEqual(2);
    const overlay = page.locator('[data-slot="dialog-overlay"]');
    const ob = (await overlay.boundingBox())!;
    expect(ob.x).toBe(0);
    expect(ob.width).toBe(vp.width);
    if (!isMobile) expect(box.y + box.height / 2).toBeLessThan(vp.height * 0.75);
  });

  test("keyboard: Ctrl/Cmd+K, arrows, Enter opens a university", async ({ page, isMobile }) => {
    test.skip(isMobile, "no hardware keyboard on the mobile profile");
    const errors = trackErrors(page);
    await open(page);
    await ready(page);
    await page.keyboard.press("ControlOrMeta+k");
    await expect(page.getByTestId("palette")).toBeVisible();
    await page.keyboard.type("state university of new york");
    const items = page.getByTestId("palette-university");
    await expect(items.first()).toBeVisible();
    await expect(items.first()).toHaveAttribute("data-selected", "true");
    await page.keyboard.press("ArrowDown");
    await expect(items.nth(1)).toHaveAttribute("data-selected", "true");
    const name = (await items.nth(1).locator("span").first().textContent())!.trim();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("palette")).toBeHidden();
    await expect(page.getByTestId("source-drawer")).toContainText(name);
    expect(errors).toEqual([]);
  });

  test("jumps to Ohio State from the search button", async ({ page }) => {
    await open(page);
    await ready(page);
    await page.getByTestId("open-palette").click();
    await page.getByTestId("palette-input").fill("ohio state");
    await expect(page.getByTestId("palette-university").first()).toContainText("Ohio State");
    await page.getByTestId("palette-university").first().click();
    await expect(page.getByTestId("source-drawer")).toContainText("Ohio State University");
  });

  test("shows OS-aware shortcut hints", async ({ page, isMobile }) => {
    test.skip(isMobile, "hints are hidden on small screens");
    await open(page);
    await ready(page);
    const mac = await page.evaluate(() => /Mac|iPhone|iPad/.test(navigator.platform));
    await expect(page.getByTestId("open-palette")).toContainText(mac ? "⌘K" : "CtrlK");
    await expect(page.getByTestId("new-chat")).toContainText(mac ? "⇧⌘O" : "CtrlShiftO");
  });
});

test.describe("explorer", () => {
  test("filters live in the URL and survive a reload", async ({ page }) => {
    const errors = trackErrors(page);
    await open(page, "/explore/universities?state=OH&maxTuition=25000");
    const count = page.getByTestId("explorer-count");
    await expect(count).toHaveText("14 universities");
    await expect(page.getByTestId("filter-state")).toContainText("Ohio");
    await expect(page.getByTestId("filter-max-tuition")).toHaveValue("25000");
    await expect(page.getByRole("tab", { name: "Universities" })).toHaveAttribute("aria-selected", "true");

    await page.getByTestId("filter-in-state").click();
    await expect(page).toHaveURL(/inState=1/);
    const inStateCount = await count.textContent();
    await page.reload();
    await expect(page.getByTestId("filter-in-state")).toHaveAttribute("aria-checked", "true");
    await expect(count).toHaveText(inStateCount!);

    await page.getByRole("tab", { name: "Scholarships" }).click();
    await expect(page).toHaveURL(/\/explore\/scholarships$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/explore\/universities\?.*inState=1/);
    expect(errors).toEqual([]);
  });

  test("search filters universities without the chat", async ({ page, isMobile }) => {
    await open(page);
    await ready(page);
    if (isMobile) await page.getByRole("button", { name: "Open sidebar" }).click();
    await page.getByTestId("explore-universities").click();
    await expect(page.getByTestId("explorer-count")).toContainText("1,385");
    await page.getByTestId("explorer-search").fill("toledo");
    await expect(page.getByTestId("explorer")).toContainText("University of Toledo");
    await expect(page).toHaveURL(/q=toledo/);
  });

  test("tab bar has no inner scrollbar", async ({ page }) => {
    await open(page, "/explore/scholarships");
    const tabs = page.getByTestId("explorer-tabs");
    await expect(tabs).toBeVisible();
    // The audit found a micro-scrollbar: the old tab row was an overflow-x-auto box,
    // which also scrolls vertically by a pixel. Neither the list nor its wrapper may be
    // a scroll container with overflow.
    const scrollers = await tabs.evaluate((list) => [list, list.parentElement!].filter((el) => {
      const cs = getComputedStyle(el);
      const scrolls = /(auto|scroll)/.test(cs.overflowX + cs.overflowY);
      return scrolls && (el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth);
    }).length);
    expect(scrollers).toBe(0);
  });
});

test.describe("dates use the user's local calendar", () => {
  test.use({ timezoneId: "America/Los_Angeles" });
  test("11:30 pm Dec 21 in Los Angeles is still Dec 21 (15 days to Jan 5)", async ({ page }) => {
    // 07:30 UTC on Dec 22: a UTC-based "today" would say 14 days and "Closing soon".
    await page.clock.setFixedTime(new Date("2026-12-22T07:30:00Z"));
    await page.goto("/explore/scholarships");
    const card = page.getByTestId("opportunity-card").filter({ hasText: "Gilman-McCain Winter" });
    await expect(card.getByTestId("status-badge")).toHaveText("Open, 15 days left");
  });
});

test.describe("dates in a zone ahead of UTC", () => {
  test.use({ timezoneId: "Asia/Kathmandu" });
  test("1 am Dec 22 in Kathmandu is Dec 22 (14 days, closing soon)", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-12-21T19:15:00Z"));
    await page.goto("/explore/scholarships");
    const card = page.getByTestId("opportunity-card").filter({ hasText: "Gilman-McCain Winter" });
    await expect(card.getByTestId("status-badge")).toHaveText("Closing soon, 14 days left");
  });
});

test.describe("theme", () => {
  test("toggles without a transition flash and persists", async ({ page }) => {
    const errors = trackErrors(page);
    await open(page);
    await ready(page);
    const html = page.locator("html");
    const startDark = await html.evaluate((el) => el.classList.contains("dark"));
    const toggle = page.getByTestId("theme-toggle");
    // Sample the composer's background right after the click and again later: with
    // transitions disabled during the switch they must already match.
    const [early, late] = await page.evaluate(async () => {
      const btn = document.querySelector<HTMLButtonElement>('[data-testid="theme-toggle"]')!;
      const probe = document.querySelector<HTMLElement>('[data-testid="new-chat"]') ?? document.body;
      btn.click();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const a = getComputedStyle(probe).backgroundColor;
      await new Promise((r) => setTimeout(r, 400));
      return [a, getComputedStyle(probe).backgroundColor];
    });
    expect(early).toBe(late);
    await expect(html).toHaveClass(startDark ? /^(?!.*dark)/ : /dark/);
    await expect(page.locator("style", { hasText: "transition:none" })).toHaveCount(0);
    await page.reload();
    await expect(html).toHaveClass(startDark ? /^(?!.*dark)/ : /dark/);
    await expect(toggle).toBeVisible();
    expect(errors).toEqual([]);
  });
});
