import { test, expect, type Page } from "@playwright/test";
import { scanForViolations } from "./axe";
import { addJobAndOpen, login, uniqueName } from "./session";

// The Reports specs run on the shared account, after the prep specs and one
// engine at a time (playwright.config.ts matches reports.spec.ts in the
// debrief-* chain). They change the account's search start date, which every
// other spec ignores. Every value here is fictional.
test.describe.configure({ mode: "serial" });

const REPORTS = [
  ["stages", "How far jobs got"],
  ["added", "Applications per week"],
  ["response", "Who replied"],
  ["time", "Days in each stage"],
  ["outcomes", "Where jobs closed"],
  ["companies", "By company"],
] as const;

function isoDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The count in a stage's row of the stages report shown as a table. */
async function reachedCount(page: Page, stage: string): Promise<number> {
  const row = page.getByRole("row").filter({ has: page.getByRole("link", { name: stage, exact: true }) });
  const cells = await row.getByRole("cell").allTextContents();
  return Number(cells[0]);
}

test("the dashboard loads with six cards, and its Jobs total agrees with the stages report", async ({ page }, testInfo) => {
  await login(page);
  await addJobAndOpen(page, uniqueName(testInfo, "Reports Works"), "Design Lead");

  await page.goto("/reports?window=all");
  await expect(page.getByRole("heading", { level: 1, name: "Reports" })).toBeVisible();
  for (const [, title] of REPORTS) {
    await expect(page.getByRole("article", { name: title })).toBeVisible();
  }

  const jobsTile = page.locator("dt", { hasText: /^Jobs$/ }).locator("xpath=following-sibling::dd[1]");
  const jobs = Number(await jobsTile.textContent());
  expect(jobs).toBeGreaterThanOrEqual(1);
  await scanForViolations(page, "reports", testInfo);

  // A card's title is the link to its report, and the window travels with it.
  await page.getByRole("article", { name: "How far jobs got" }).getByRole("link", { name: "How far jobs got" }).click();
  await expect(page).toHaveURL(/\/reports\/stages\?window=all$/);
  await expect(page.getByRole("heading", { level: 1, name: "How far jobs got" })).toBeVisible();

  const show = page.getByRole("navigation", { name: "Show as" });
  await show.getByRole("link", { name: "Table" }).click();
  await expect(page).toHaveURL(/view=table/);
  await expect(show.getByRole("link", { name: "Table" })).toHaveAttribute("aria-current", "true");
  expect(await reachedCount(page, "Saved")).toBe(jobs);

  // Picking a stage keeps the table view and names the stage over the job list.
  await page.getByRole("row").getByRole("link", { name: "Saved", exact: true }).click();
  await expect(page).toHaveURL(/stage=saved/);
  await expect(page).toHaveURL(/view=table/);
  await expect(page.getByRole("heading", { level: 2, name: new RegExp(`^${jobs} jobs? reached Saved$`) })).toBeVisible();
  await scanForViolations(page, "reports stages", testInfo);

  // Back goes to the dashboard in the same window.
  // The rail has a Reports link too; the page's own back link is the one that keeps the window.
  await page.getByRole("main").getByRole("link", { name: "Reports", exact: true }).click();
  await expect(page).toHaveURL(/\/reports\?window=all$/);
});

test("every report opens from its card and has one heading and a way back", async ({ page }) => {
  await login(page);
  for (const [id, title] of REPORTS) {
    await page.goto("/reports?window=all");
    await page.getByRole("article", { name: title }).getByRole("link", { name: title }).click();
    await expect(page).toHaveURL(new RegExp(`/reports/${id}\\?window=all$`));
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(page.getByRole("main").getByRole("link", { name: "Reports", exact: true })).toHaveAttribute("href", "/reports?window=all");
  }
});

test("the window toggle changes the URL and the active state; Edit sets the search start and the default becomes This search", async ({ page }) => {
  await login(page);
  await page.goto("/reports");

  const nav = page.getByRole("navigation", { name: "Window" });
  await nav.getByRole("link", { name: "All time" }).click();
  await expect(page).toHaveURL(/\/reports\?window=all$/);
  await expect(nav.getByRole("link", { name: "All time" })).toHaveAttribute("aria-current", "page");
  await nav.getByRole("link", { name: "Last 90 days" }).click();
  await expect(page).toHaveURL(/window=90d$/);
  await expect(nav.getByRole("link", { name: "Last 90 days" })).toHaveAttribute("aria-current", "page");

  // A report keeps its own controls when the window changes.
  await page.goto("/reports/companies?window=all&sort=recent");
  await nav.getByRole("link", { name: "Last 90 days" }).click();
  await expect(page).toHaveURL(/\/reports\/companies\?window=90d&sort=recent$/);

  // Yesterday rather than today: the profile's time zone may still be a day
  // behind the machine's, and a date in the future is refused.
  await page.goto("/reports");
  await page.getByRole("button", { name: /^(Edit|Set date)$/ }).click();
  const dialog = page.getByRole("dialog", { name: "When did this search start?" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Start date").fill(isoDaysAgo(1));
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(/^This search started on /)).toBeVisible();

  await page.goto("/reports");
  await expect(nav.getByRole("link", { name: "This search" })).toHaveAttribute("aria-current", "page");
});

test("the old Funnel address lands on Reports with its window, an unknown report is a 404, and unknown values fall back", async ({ page }) => {
  await login(page);

  await page.goto("/funnel?window=all");
  await expect(page).toHaveURL(/\/reports\?window=all$/);
  await expect(page.getByRole("heading", { level: 1, name: "Reports" })).toBeVisible();

  const missing = await page.goto("/reports/nope");
  expect(missing?.status()).toBe(404);

  const window = await page.goto("/reports?window=nonsense");
  expect(window?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: "Reports" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Window" }).locator('[aria-current="page"]')).toHaveCount(1);

  const values = await page.goto("/reports/stages?stage=nope&view=x&stage=again");
  expect(values?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: "How far jobs got" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Stages" }).locator('[aria-current="true"]')).toHaveText(/Applied/);
});

test("phone: nothing scrolls sideways at 390px on the dashboard or a report with a long company name", async ({ page }, testInfo) => {
  await login(page);

  // One job applied (digit 2) and one closed (c), so the weekly chart, the
  // closes and the company rows all have something in them.
  const longCompany = uniqueName(testInfo, "Northwind Harbour Logistics and Maritime Services International");
  await page.goto("/board");
  await addJobAndOpen(page, longCompany, "Senior Product Designer");
  const closedCompany = uniqueName(testInfo, "Closed Reports Shipping, Warehousing and Customs Brokerage Company");
  await page.goto("/board");
  await addJobAndOpen(page, closedCompany, "Design Lead");

  // The digit and close shortcuts belong to the board's desktop columns, and
  // the phone project opens at 390px, so the data is made at a desktop width.
  await page.setViewportSize({ width: 1280, height: 800 });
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

  // The phone width is set here, so the check also runs in the desktop engines.
  await page.setViewportSize({ width: 390, height: 844 });
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  for (const win of ["search", "90d", "all"]) {
    await page.goto(`/reports?window=${win}`);
    await expect(page.getByRole("heading", { level: 1, name: "Reports" })).toBeVisible();
    await expect(page.getByRole("article", { name: "Where jobs closed" })).toBeVisible();
    expect(await overflow(), `dashboard, ${win} window overflows sideways`).toBeLessThanOrEqual(0);
  }
  // Each page with a long name it lists; the closed-jobs report lists only the closed job.
  const pages: [string, string][] = [
    ["/reports/companies?window=all", longCompany],
    ["/reports/stages?window=all&stage=saved", longCompany],
    ["/reports/outcomes?window=all", closedCompany],
  ];
  for (const [path, name] of pages) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    // The long name is on the page, so the check measures a page with rows.
    await expect(page.getByText(name).first()).toBeAttached();
    expect(await overflow(), `${path} overflows sideways`).toBeLessThanOrEqual(0);
  }
  await scanForViolations(page, "reports phone", testInfo);
});

test("Reports sits after Board in the sidebar on desktop and under More on a phone", async ({ page }, testInfo) => {
  await login(page);
  if (testInfo.project.name.endsWith("phone")) {
    const bottomBar = page.getByRole("navigation", { name: "Primary" });
    await expect(bottomBar.getByRole("link", { name: "Reports" })).toHaveCount(0);
    await bottomBar.getByRole("button", { name: "More" }).click();
    const sheet = page.getByRole("dialog", { name: "More" });
    await expect(sheet.getByRole("link", { name: "Reports" })).toBeVisible();
    await sheet.getByRole("link", { name: "Reports" }).click();
    await expect(page).toHaveURL(/\/reports/);
  } else {
    const rail = page.getByRole("navigation", { name: "Main" });
    await expect
      .poll(() => rail.getByRole("link").evaluateAll((links) => links.map((link) => link.getAttribute("aria-label"))))
      .toEqual(["Jobsmith, go to Home", "Home", "Board", "Reports", "Companies", "Feed", "Library", "Me", "Preferences", "Settings"]);
  }
});
