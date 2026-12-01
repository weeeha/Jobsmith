import { test, expect, type Page } from "@playwright/test";
import { scanForViolations } from "./axe";
import { EMAIL } from "./account";
import { backdateScans, makeSourceDue, runFeedScan, setSourceHealth } from "./feed";
import { login, uniqueName } from "./session";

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

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, "page is wider than the viewport").toBeLessThanOrEqual(0);
}

test("track a company by board link and see the dialog's count", async ({ page }, testInfo) => {
  await login(page);
  const name = uniqueName(testInfo, "Northwind Traders");
  const dialog = await track(page, name, BOARD);
  await expect(dialog.getByText(/Found 5 open roles\. \d+ match/)).toBeVisible();
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(card(page, name).getByText("Greenhouse board")).toBeVisible();
  await scanForViolations(page, "companies with an ok tracking line", testInfo);
  if (testInfo.project.name.endsWith("phone")) await expectNoHorizontalScroll(page);
});

test("a missing board is tracked with a warning line", async ({ page }, testInfo) => {
  await login(page);
  const name = uniqueName(testInfo, "Ghost Works");
  const dialog = await track(page, name, GHOST);
  await expect(dialog.getByText(/The first check failed: not found\./)).toBeVisible();
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(card(page, name).getByText(/Last check failed\. Trying again at/)).toBeVisible();
  await scanForViolations(page, "companies with a warning line", testInfo);

  await setSourceHealth(name, "failing", "not_found");
  await page.reload();
  await expect(card(page, name).getByText(/Checks keep failing: not found\. Trying again at/)).toBeVisible();
  await scanForViolations(page, "companies with a failing line", testInfo);
});

test("a script-rendered careers page shows the unsupported message and no Check now", async ({ page }, testInfo) => {
  await login(page);
  const name = uniqueName(testInfo, "Scripted Co");
  const dialog = await track(page, name, SCRIPTED);
  await expect(dialog.getByText(/builds its job list in the browser/)).toBeVisible();
  await dialog.getByRole("button", { name: "Done" }).click();
  const company = card(page, name);
  await expect(company.getByText("This page builds its job list in the browser, which Jobsmith cannot read.")).toBeVisible();
  await expect(company.getByRole("link", { name: "Open careers page" })).toBeVisible();
  await expect(company.getByRole("button", { name: "Edit link" })).toBeVisible();
  await expect(company.getByRole("button", { name: "Check now" })).toHaveCount(0);
  await scanForViolations(page, "companies with an unsupported line", testInfo);
});

test("Check now is spaced by 10 minutes: allowed after the first scan has aged, then disabled", async ({ page }, testInfo) => {
  await login(page);
  const name = uniqueName(testInfo, "Spacing Co");
  const dialog = await track(page, name, BOARD);
  await dialog.getByRole("button", { name: "Done" }).click();
  const company = card(page, name);
  // The first scan counts for the spacing, so Check now starts out disabled.
  await expect(company.getByRole("button", { name: "Check now" })).toBeDisabled();
  await expect(company.getByText("Checked a moment ago")).toBeVisible();

  await backdateScans(name);
  await page.reload();
  const checkNow = card(page, name).getByRole("button", { name: "Check now" });
  await expect(checkNow).toBeEnabled();
  await checkNow.click();
  await expect(card(page, name).getByRole("button", { name: "Check now" })).toBeDisabled();
});

test("pnpm feed:scan runs for the account", async ({ page }, testInfo) => {
  await login(page);
  const name = uniqueName(testInfo, "Command Co");
  const dialog = await track(page, name, BOARD);
  await dialog.getByRole("button", { name: "Done" }).click();
  await makeSourceDue(name);
  const { stdout } = await runFeedScan(["--user", EMAIL]);
  expect(stdout).toContain("[feed] source=");
  expect(stdout).toContain("trigger=command");
  expect(stdout).toMatch(/\[feed\] done started=\d+/);
});

test("stop tracking removes the line and keeps the company", async ({ page }, testInfo) => {
  await login(page);
  const name = uniqueName(testInfo, "Stopping Co");
  const dialog = await track(page, name, BOARD);
  await dialog.getByRole("button", { name: "Done" }).click();
  const company = card(page, name);
  await company.getByRole("button", { name: "Stop tracking" }).click();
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
