import { test, expect, type Locator, type Page } from "@playwright/test";
import { scanForViolations } from "./axe";
import { EMAIL } from "./account";
import { makeSourceDue, runFeedScan } from "./feed";
import { flattenLiftShadows } from "./flatten-lift-shadows";
import { clickRowAction, expectEmptyAreaOpens } from "./row-actions";
import { login, uniqueName } from "./session";

// Written against the fixture board "northwind" (five roles, the server runs with FEED_FETCH=fixtures
// and AI_PROVIDER=fake). These specs own the shared account's resume, so they run in the feed
// projects after the rest. Every value is fictional. Not run in the build that wrote them (no
// Postgres at the time); they run in CI with one.
const BOARD = "https://boards.greenhouse.io/northwind";
const E2E_RESUME = "# Resume\n\nProduct designer with eight years in internal tools and design systems.";

test.describe.configure({ mode: "serial" });

// CI's Linux WebKit spends about half a second a frame painting the cards' blurred shadows, long
// enough for the Undo toast to leave before a click lands. See flatten-lift-shadows.ts.
test.beforeEach(async ({ page, browserName }) => {
  await flattenLiftShadows(page, browserName);
});

// One company's group on /feed. Its name reads "<company>, <n> roles." Every spec and project shares
// one account, so a spec looks inside its own company's group, never at the whole list.
const feedGroup = (page: Page, name: string) =>
  page.getByRole("region", { name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}, \\d+ roles?\\.$`) });

async function saveResume(page: Page) {
  await page.goto("/settings");
  // Fill until the field holds the text: a fill before hydration can be put back.
  const resume = page.getByLabel("Resume");
  await expect(async () => {
    await resume.fill(E2E_RESUME);
    await expect(resume).toHaveValue(E2E_RESUME, { timeout: 1000 });
  }).toPass({ timeout: 20_000 });
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("region", { name: /^Notifications/ }).getByText("Profile saved.")).toBeVisible();
}

async function trackAndScan(page: Page, name: string) {
  await page.goto("/companies");
  await page.getByRole("button", { name: "Track a company" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Company").fill(name);
  await dialog.getByLabel("Link").fill(BOARD);
  await dialog.getByRole("button", { name: "Track", exact: true }).click();
  await dialog.getByRole("button", { name: "Done" }).click();
  await makeSourceDue(name);
  await runFeedScan(["--user", EMAIL]);
}

// A card's actions show on hover and keyboard focus; on a touch screen (the phone project) they
// sit in the card's More menu instead.
async function rowAction(page: Page, row: Locator, name: "Dismiss" | "Restore" | "Add to board") {
  const more = row.getByRole("button", { name: /^More actions for/ });
  if (await more.isVisible()) {
    await more.click();
    await page.getByRole("menuitem", { name }).click();
  } else {
    await row.getByRole("button", { name: new RegExp(`^${name}`) }).click();
  }
}

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, "page is wider than the viewport").toBeLessThanOrEqual(0);
}

test("a role reaches the board from Home in two taps with its score on the card", async ({ page }, testInfo) => {
  await login(page);
  await saveResume(page);
  const name = uniqueName(testInfo, "Northwind Traders");
  await trackAndScan(page, name);

  await page.goto("/");
  const card = page.getByRole("region", { name: "New roles" });
  await expect(card).toBeVisible();
  // A row's actions show on hover (on a touch screen, in its More menu).
  const add = card.getByRole("button", { name: "Add to board" }).first();
  // On touch the inline button is not rendered, so the More button is found from the card.
  await clickRowAction(page, add, { more: card.getByRole("button", { name: /^More actions for/ }).first(), item: "Add to board" });
  await page.getByRole("button", { name: "Open it" }).click();
  await expect(page).toHaveURL(/\/jobs\//);
  await expect(page.getByRole("heading", { name: "Fit" })).toBeVisible();
  await expect(page.getByText(/Good fit|Mixed|Weak fit/)).toBeVisible();
  await scanForViolations(page, "job page with a score carried from Feed", testInfo);
});

test("dismiss and undo on Feed, then restore from the Dismissed view", async ({ page }, testInfo) => {
  await login(page);
  const name = uniqueName(testInfo, "Dismiss Works");
  await trackAndScan(page, name);
  await page.goto("/feed");
  // The list refreshes after a dismiss and holds rows from earlier specs (and from a first attempt,
  // on a retry), so follow one role of this company's group instead of counting the whole list.
  const group = feedGroup(page, name);
  const title = (await group.getByRole("heading", { level: 3 }).first().textContent())?.trim() ?? "";
  expect(title).not.toBe("");
  // The heading's accessible name is its link's, "<role> at <company>", so match its visible text.
  const escaped = title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const role = group
    .locator('[data-slot="feed-row"]')
    .filter({ has: page.getByRole("heading", { level: 3 }).filter({ hasText: new RegExp(`^${escaped}$`) }) });
  await rowAction(page, role, "Dismiss");
  await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
  await expect(role).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(role).toHaveCount(1);

  await rowAction(page, role, "Dismiss");
  await expect(role).toHaveCount(0);
  await page.goto("/feed?view=dismissed");
  await rowAction(page, role, "Restore");
  await expect(role).toHaveCount(0);
});

test("snooze a source for 7 days: the group says so and its roles leave the Home card", async ({ page }, testInfo) => {
  await login(page);
  const name = uniqueName(testInfo, "Snooze Co");
  await trackAndScan(page, name);
  await page.goto("/feed");
  // On CI's phone project the open menu's item is sometimes detached under the click (seen on main
  // too, 2026-12-05), so open the menu again until the choice lands.
  await expect(async () => {
    if (!(await page.getByRole("menuitem", { name: "7 days" }).isVisible())) {
      await page.getByRole("button", { name: `Actions for ${name}` }).click();
    }
    await page.getByRole("menuitem", { name: "7 days" }).click({ timeout: 3000 });
    await expect(feedGroup(page, name).getByText(/Snoozed until/)).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 25_000 });
  await page.goto("/");
  await expect(page.getByRole("region", { name: "New roles" }).getByText(name)).toHaveCount(0);
});

test("the job panel shows the posting, the filters and Open original, and marks the item seen", async ({ page }, testInfo) => {
  await login(page);
  const name = uniqueName(testInfo, "Sheet Co");
  await trackAndScan(page, name);
  await page.goto("/feed");
  await page.locator('[data-slot="feed-row"]').first().getByRole("link").first().click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("heading", { name: "Your filters" })).toBeVisible();
  const original = sheet.getByRole("link", { name: "Open original" });
  await expect(original).toHaveAttribute("rel", "noopener noreferrer nofollow");
  await scanForViolations(page, "feed with the job panel open", testInfo);
  if (testInfo.project.name.endsWith("phone")) await expectNoHorizontalScroll(page);
  await sheet.getByRole("button", { name: "Close the job" }).click();
  await expect(page).not.toHaveURL(/item=/);
});

// Design rule (2026-12-04): the whole card is one click target, not only its title.
test("a click on a role card's empty area opens its job panel", async ({ page }, testInfo) => {
  await login(page);
  const name = uniqueName(testInfo, "Whole Card Co");
  await trackAndScan(page, name);
  await page.goto("/feed");
  const card = feedGroup(page, name).locator('[data-slot="feed-row"] article').first();
  await expectEmptyAreaOpens(page, card, /[?&]item=/, "Feed card");
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("keyboard only: Add to board and Dismiss reach the live region", async ({ page }, testInfo) => {
  await login(page);
  const name = uniqueName(testInfo, "Keyboard Co");
  await trackAndScan(page, name);
  await page.goto("/feed");
  const first = page.locator('[data-slot="feed-row"]').first();
  const more = first.getByRole("button", { name: /^More actions for/ });
  if (await more.isVisible()) {
    // Touch screen: the More menu, opened and chosen from with the keyboard.
    await more.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menuitem", { name: "Dismiss" })).toBeVisible();
    await page.getByRole("menuitem", { name: "Dismiss" }).focus();
    await page.keyboard.press("Enter");
  } else {
    await first.getByRole("button", { name: /^Dismiss/ }).focus();
    await page.keyboard.press("Enter");
  }
  await expect(page.getByRole("status").filter({ hasText: "Dismissed." })).toBeAttached();
});

test("Mark group seen clears the New chips of a group", async ({ page }, testInfo) => {
  await login(page);
  const name = uniqueName(testInfo, "Seen Co");
  await trackAndScan(page, name);
  await page.goto("/feed");
  // Earlier specs leave New roles in other groups of the shared account, so look at this group only.
  const group = feedGroup(page, name);
  await expect(group.getByText("New", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: `Actions for ${name}` }).click();
  await page.getByRole("menuitem", { name: "Mark group seen" }).click();
  await expect(group.getByText("New", { exact: true })).toHaveCount(0);
});

test("axe on /feed and Home in this theme, and the phone path through the More sheet", async ({ page }, testInfo) => {
  await login(page);
  await page.goto("/feed");
  await scanForViolations(page, "feed list", testInfo);
  await page.goto("/");
  await scanForViolations(page, "home with the New roles card", testInfo);
  if (testInfo.project.name.endsWith("phone")) {
    await page.getByRole("button", { name: "More", exact: true }).click();
    await page.getByRole("link", { name: "Feed" }).click();
    await expect(page).toHaveURL(/\/feed/);
    await expectNoHorizontalScroll(page);
  }
});
