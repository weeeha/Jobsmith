import { test, expect, type Page } from "@playwright/test";
import { scanForViolations } from "./axe";
import { addJobAndOpen, login, uniqueName } from "./session";

// The Funnel specs run on the shared account, after the prep specs and one
// engine at a time (playwright.config.ts matches funnel.spec.ts in the
// debrief-* chain). They change the account's search start date, which every
// other spec ignores. Every value here is fictional.
test.describe.configure({ mode: "serial" });

function isoDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The count in a row of the reached table twin, read from the DOM (the twin is visually hidden until Table is pressed). */
async function reachedCount(page: Page, stage: string): Promise<number> {
  const twin = page.getByRole("region", { name: "How far jobs got, as a table" });
  const row = twin.getByRole("row").filter({ has: page.getByRole("gridcell", { name: stage, exact: true }) });
  const cells = await row.getByRole("gridcell").allTextContents();
  return Number(cells[1]);
}

test("the funnel page loads, tiles agree with the reached table and the Table toggle shows the twin", async ({ page }, testInfo) => {
  await login(page);
  await addJobAndOpen(page, uniqueName(testInfo, "Funnel Works"), "Design Lead");

  await page.goto("/funnel");
  await expect(page.getByRole("heading", { level: 1, name: "Funnel" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "How far jobs got" })).toBeVisible();

  const jobsTile = page.locator("dt", { hasText: /^Jobs$/ }).locator("xpath=following-sibling::dd[1]");
  const jobs = Number(await jobsTile.textContent());
  expect(jobs).toBeGreaterThanOrEqual(1);
  expect(await reachedCount(page, "Saved")).toBe(jobs);

  const chart = page.locator('[data-slot="chart"]').first();
  const twin = page.getByRole("region", { name: "How far jobs got, as a table" });
  const toggle = page.getByRole("button", { name: "Table for How far jobs got" });
  await expect(chart).toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(twin).toBeVisible();
  await expect(chart).toBeHidden();
  await toggle.click();
  await expect(chart).toBeVisible();

  await scanForViolations(page, "funnel", testInfo);
});

test("the window toggle changes the URL and the active state; Edit sets the search start and the default becomes This search", async ({ page }) => {
  await login(page);
  await page.goto("/funnel");

  const nav = page.getByRole("navigation", { name: "Window" });
  await nav.getByRole("link", { name: "All time" }).click();
  await expect(page).toHaveURL(/\/funnel\?window=all$/);
  await expect(nav.getByRole("link", { name: "All time" })).toHaveAttribute("aria-current", "page");
  await nav.getByRole("link", { name: "Last 90 days" }).click();
  await expect(page).toHaveURL(/window=90d$/);
  await expect(nav.getByRole("link", { name: "Last 90 days" })).toHaveAttribute("aria-current", "page");

  // Yesterday rather than today: the profile's time zone may still be a day
  // behind the machine's, and a date in the future is refused.
  await page.goto("/funnel");
  await page.getByRole("button", { name: /^(Edit|Set date)$/ }).click();
  const dialog = page.getByRole("dialog", { name: "When did this search start?" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Start date").fill(isoDaysAgo(1));
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(/^This search started on /)).toBeVisible();

  await page.goto("/funnel");
  await expect(nav.getByRole("link", { name: "This search" })).toHaveAttribute("aria-current", "page");
});

test("an unknown window value falls back without an error", async ({ page }) => {
  await login(page);
  const response = await page.goto("/funnel?window=nonsense");
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: "Funnel" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Window" }).locator('[aria-current="page"]')).toHaveCount(1);
});

test("phone: nothing scrolls sideways at 390px with the weekly list, the closes table and the company table", async ({ page }, testInfo) => {
  // Two jobs made on the board, a move and a close, then three Funnel windows and an axe scan:
  // on debrief-phone (WebKit) this ran past the default 30 seconds with every page rendered.
  test.slow();
  await login(page);

  // The board's digit and close shortcuts exist only on the desktop columns;
  // the phone rows move a job through the Move sheet. The data is made at a
  // desktop width and the phone width is set after, so the sideways-scroll
  // check below still runs at 390px.
  await page.setViewportSize({ width: 1280, height: 800 });

  // One job applied (digit 2) and one closed (c), so the weekly list, the
  // closes table and the company table all have a row.
  const longCompany = uniqueName(testInfo, "Northwind Harbour Logistics and Maritime Services International");
  await page.goto("/board");
  await addJobAndOpen(page, longCompany, "Senior Product Designer");
  const closedCompany = uniqueName(testInfo, "Closed Funnel Co");
  await page.goto("/board");
  await addJobAndOpen(page, closedCompany, "Design Lead");

  await page.goto("/board");
  const applied = page.getByRole("link", { name: `Senior Product Designer at ${longCompany}` });
  await applied.focus();
  await page.keyboard.press("2");
  await expect(page.getByText(`Moved Senior Product Designer at ${longCompany} to Applied.`)).toBeAttached();

  const toClose = page.getByRole("link", { name: `Design Lead at ${closedCompany}` });
  await toClose.focus();
  await page.keyboard.press("c");
  const closeDialog = page.getByRole("dialog", { name: "Close this job" });
  await expect(closeDialog).toBeVisible();
  await closeDialog.getByRole("radio", { name: "Rejected" }).check();
  await closeDialog.getByRole("button", { name: "Close job" }).click();
  await expect(page.getByText(`Closed Design Lead at ${closedCompany}.`)).toBeAttached();

  // Phone width, set here so the check also runs in the desktop engines.
  await page.setViewportSize({ width: 390, height: 844 });
  for (const win of ["search", "90d", "all"]) {
    await page.goto(`/funnel?window=${win}`);
    await expect(page.getByRole("heading", { level: 1, name: "Funnel" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "Where jobs closed" })).toBeVisible();
    // The long name is on the page, so the check measures a page with rows.
    await expect(page.getByText(longCompany).first()).toBeAttached();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `${win} window overflows sideways`).toBeLessThanOrEqual(0);
  }
  await scanForViolations(page, "funnel phone", testInfo);
});

test("Funnel sits after Board in the sidebar on desktop and under More on a phone", async ({ page }, testInfo) => {
  await login(page);
  if (testInfo.project.name.endsWith("phone")) {
    const bottomBar = page.getByRole("navigation", { name: "Primary" });
    await expect(bottomBar.getByRole("link", { name: "Funnel" })).toHaveCount(0);
    await bottomBar.getByRole("button", { name: "More" }).click();
    const sheet = page.getByRole("dialog", { name: "More" });
    await expect(sheet.getByRole("link", { name: "Funnel" })).toBeVisible();
    await sheet.getByRole("link", { name: "Funnel" }).click();
    await expect(page).toHaveURL(/\/funnel/);
  } else {
    const rail = page.getByRole("navigation", { name: "Main" });
    await expect
      .poll(() => rail.getByRole("link").evaluateAll((links) => links.map((link) => link.getAttribute("aria-label"))))
      .toEqual(["Jobsmith, go to Home", "Home", "Board", "Funnel", "Companies", "Feed", "Library", "Preferences", "Settings"]);
  }
});
