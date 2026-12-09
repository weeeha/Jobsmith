import { test, expect, type Page } from "@playwright/test";
import { scanForViolations } from "./axe";
import { EMAIL } from "./account";
import { backdateScans, makeSourceDue, runFeedScan, setSourceHealth } from "./feed";
import { login, uniqueName } from "./session";
import { hydrated } from "../helpers/hydrated";

// The fixture manifest (tests/fixtures/feed/manifest.json) answers the board "northwind" with five
// roles, the board "ghost" with a 404 and nothing else; the server runs with FEED_FETCH=fixtures.
const BOARD = "https://boards.greenhouse.io/northwind";
const GHOST = "https://boards.greenhouse.io/ghost";
const SCRIPTED = "https://northwind.myworkdayjobs.com/en-US/careers";

async function track(page: Page, name: string, link: string) {
  await page.goto("/companies");
  await page.getByRole("button", { name: "Track a company" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Company").fill(name);
  await dialog.getByLabel("Link").fill(link);
  await dialog.getByRole("button", { name: "Track", exact: true }).click();
  return dialog;
}
const card = (page: Page, name: string) => page.getByRole("listitem").filter({ has: page.getByRole("heading", { level: 2, name }) });

// A card's actions take no pointer until the card is hovered (components/card-actions.ts), and on a
// touch screen the row is hidden and the same actions sit in the card's More menu. Open them the way
// a person would and return a finder for one action, wherever it is.
async function openActions(page: Page, name: string) {
  const company = card(page, name);
  const more = company.getByRole("button", { name: `More actions for ${name}` });
  await expect(company.getByRole("heading", { level: 2, name })).toBeVisible();
  if (await more.isVisible()) {
    await hydrated(more);
    await more.click();
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    return { touch: true, action: (label: string) => menu.getByRole("menuitem", { name: label }) };
  }
  await company.hover();
  const row = company.getByRole("group", { name: `Actions for ${name}` });
  return { touch: false, action: (label: string, role: "button" | "link" = "button") => row.getByRole(role, { name: label }) };
}

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, "page is wider than the viewport").toBeLessThanOrEqual(0);
}

test("track a company by board link and see the dialog's count", async ({ page }, testInfo) => {
  // By the feed projects the shared account holds every spec's companies on one unpaged /companies
  // list, so each scan looks at this company's card only, and its two reloads still need the time.
  test.slow();
  await login(page);
  const name = uniqueName(testInfo, "Northwind Traders");
  const dialog = await track(page, name, BOARD);
  await expect(dialog.getByText(/Found 5 open roles\. \d+ match/)).toBeVisible();
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(card(page, name).getByText("Greenhouse board")).toBeVisible();
  await scanForViolations(page, "companies with an ok tracking line", testInfo, { scope: card(page, name) });
  if (testInfo.project.name.endsWith("phone")) await expectNoHorizontalScroll(page);
});

test("a missing board is tracked with a warning line", async ({ page }, testInfo) => {
  // By the feed projects the shared account holds every spec's companies on one unpaged /companies
  // list, so each scan looks at this company's card only, and its two reloads still need the time.
  test.slow();
  await login(page);
  const name = uniqueName(testInfo, "Ghost Works");
  const dialog = await track(page, name, GHOST);
  await expect(dialog.getByText(/The first check failed: not found\./)).toBeVisible();
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(card(page, name).getByText(/Last check failed\. Trying again at/)).toBeVisible();
  await scanForViolations(page, "companies with a warning line", testInfo, { scope: card(page, name) });

  await setSourceHealth(name, "failing", "not_found");
  await page.reload();
  await expect(card(page, name).getByText(/Checks keep failing: not found\. Trying again at/)).toBeVisible();
  await scanForViolations(page, "companies with a failing line", testInfo, { scope: card(page, name) });
});

test("a script-rendered careers page shows the unsupported message and no Check now", async ({ page }, testInfo) => {
  // By the feed projects the shared account holds every spec's companies on one unpaged /companies
  // list, so each scan looks at this company's card only, and its two reloads still need the time.
  test.slow();
  await login(page);
  const name = uniqueName(testInfo, "Scripted Co");
  const dialog = await track(page, name, SCRIPTED);
  await expect(dialog.getByText(/builds its job list in the browser/)).toBeVisible();
  await dialog.getByRole("button", { name: "Done" }).click();
  const company = card(page, name);
  await expect(company.getByText("This page builds its job list in the browser, which Jobsmith cannot read.")).toBeVisible();
  const actions = await openActions(page, name);
  await expect(actions.action("Open careers page", "link")).toBeVisible();
  await expect(actions.action("Edit link")).toBeVisible();
  await expect(actions.action("Check now")).toHaveCount(0);
  if (actions.touch) await page.keyboard.press("Escape");
  await scanForViolations(page, "companies with an unsupported line", testInfo, { scope: card(page, name) });
});

test("Check now is spaced by 10 minutes: allowed after the first scan has aged, then disabled", async ({ page }, testInfo) => {
  await login(page);
  const name = uniqueName(testInfo, "Spacing Co");
  const dialog = await track(page, name, BOARD);
  await dialog.getByRole("button", { name: "Done" }).click();
  // The first scan counts for the spacing, so Check now starts out disabled.
  let actions = await openActions(page, name);
  await expect(actions.action("Check now")).toBeDisabled();
  // The note sits in the action row, which a touch screen hides.
  if (!actions.touch) await expect(card(page, name).getByText("Checked a moment ago")).toBeVisible();

  await backdateScans(name);
  await page.reload();
  actions = await openActions(page, name);
  await expect(actions.action("Check now")).toBeEnabled();
  await actions.action("Check now").click();
  actions = await openActions(page, name);
  await expect(actions.action("Check now")).toBeDisabled();
});

test("pnpm feed:scan runs for the account", async ({ page }, testInfo) => {
  await login(page);
  const name = uniqueName(testInfo, "Command Co");
  const dialog = await track(page, name, BOARD);
  await dialog.getByRole("button", { name: "Done" }).click();
  // feed-page's specs run `pnpm feed:scan --user` on the same account in another worker and can scan
  // this due source first, so make it due again until this run is the one that scans it.
  let stdout = "";
  await expect(async () => {
    await makeSourceDue(name);
    ({ stdout } = await runFeedScan(["--user", EMAIL]));
    expect(stdout).toContain("[feed] source=");
  }).toPass({ timeout: 60_000 });
  expect(stdout).toContain("trigger=command");
  expect(stdout).toMatch(/\[feed\] done started=\d+/);
});

test("stop tracking removes the line and keeps the company", async ({ page }, testInfo) => {
  await login(page);
  const name = uniqueName(testInfo, "Stopping Co");
  const dialog = await track(page, name, BOARD);
  await dialog.getByRole("button", { name: "Done" }).click();
  const company = card(page, name);
  const actions = await openActions(page, name);
  await actions.action("Stop tracking").click();
  await expect(company.getByRole("button", { name: "Stop tracking" })).toHaveCount(0);
  await expect(company.getByRole("heading", { level: 2, name })).toBeVisible();
  await expect(company.getByRole("button", { name: "Track", exact: true })).toBeVisible();
});

test("the Track dialog works from the keyboard alone", async ({ page }) => {
  await login(page);
  await page.goto("/companies");
  const open = page.getByRole("button", { name: "Track a company" });
  await open.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(open).toBeFocused();
});
