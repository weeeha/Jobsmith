import { test, expect, type Page } from "@playwright/test";
import { scanForViolations } from "./axe";
import { scanOpenOverlay } from "./scan-open";
import { expectEmptyAreaOpens } from "./row-actions";
import { login, uniqueName, addJobAndOpen } from "./session";

// A next action two days in the past, as the "When" field's own
// datetime-local text. Any past instant is due in every time zone, so this
// holds whatever zone another spec leaves on the shared account's profile;
// the "Overdue" versus "Due today" wording does depend on that zone, which
// is why nothing below asserts it.
function twoDaysAgo(): string {
  const at = new Date(Date.now() - 2 * 86_400_000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}T${pad(at.getHours())}:${pad(at.getMinutes())}`;
}

async function addOverdueJob(page: Page, company: string, role: string, nextAction: string) {
  await addJobAndOpen(page, company, role);
  await page.getByRole("button", { name: "Add" }).click();
  await page.getByLabel("What is next").fill(nextAction);
  await page.getByLabel("When").fill(twoDaysAgo());
  // exact: see job-page.spec.ts, "Saved, current" also contains "Save".
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(nextAction)).toBeVisible();
}

// Every row's actions sit in a group named after its job, so a test can find
// its own row on an account other projects are adding jobs to at the same time.
// includeHidden: on a touch screen the group is not displayed (a More menu
// holds its actions), but it still marks the row.
const actionsFor = (page: Page, role: string, company: string) =>
  page.getByRole("group", { name: `Actions for ${role} at ${company}`, includeHidden: true });

// A row's actions show on hover and keyboard focus (components/card-actions.ts);
// on a touch screen they sit in the row's More menu. Reaches them the way a
// person does and says which way it went.
async function rowActions(page: Page, role: string, company: string) {
  const actions = actionsFor(page, role, company);
  const row = page.getByRole("listitem").filter({ has: actions });
  const more = row.getByRole("button", { name: `More actions for ${role} at ${company}` });
  await expect(row).toBeVisible();
  if (await more.isVisible()) return { row, touch: true as const, more };
  await row.hover();
  return { row, touch: false as const, more };
}

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, "page is wider than the viewport").toBeLessThanOrEqual(0);
}

test("a due next action shows on Home, and Mark done clears it", async ({ page }, testInfo) => {
  await login(page);
  const company = uniqueName(testInfo, "Halcyon Labs");
  const role = "Senior Product Designer";
  const nextAction = uniqueName(testInfo, "Send the case study");
  await addOverdueJob(page, company, role, nextAction);

  await page.goto("/");
  const actions = actionsFor(page, role, company);
  const row = page.getByRole("listitem").filter({ has: actions });
  await expect(row).toContainText(nextAction);
  await expect(page.getByRole("heading", { level: 2, name: /Due today or overdue/ })).toBeVisible();

  await scanForViolations(page, "home with items", testInfo);
  if (testInfo.project.name === "phone") await expectNoHorizontalScroll(page);

  const reach = await rowActions(page, role, company);
  if (reach.touch) {
    const menu = page.getByRole("menu");
    await expect(async () => {
      if (!(await menu.isVisible())) await reach.more.click();
      await expect(menu).toBeVisible({ timeout: 1_000 });
    }).toPass();
    await menu.getByRole("menuitem", { name: "Mark done" }).click();
  } else {
    await actions.getByRole("button", { name: "Mark done" }).click();
  }
  await expect(actions).toHaveCount(0);

  // The write went through the pipeline, so the job page agrees.
  await page.goto("/board");
  await page.getByRole("link", { name: `${role} at ${company}` }).click();
  await expect(page.getByText("No next action.")).toBeVisible();
});

test("Snooze moves a due item out of today and says where it went", async ({ page }, testInfo) => {
  await login(page);
  const company = uniqueName(testInfo, "Pinecrest Health");
  const role = "Design Lead";
  const nextAction = uniqueName(testInfo, "Chase the recruiter");
  await addOverdueJob(page, company, role, nextAction);

  await page.goto("/");
  const actions = actionsFor(page, role, company);
  const snooze = actions.getByRole("button", { name: "Snooze" });
  const reach = await rowActions(page, role, company);
  // On touch the snooze options are a labelled group inside More (no
  // submenu); on desktop the Snooze button opens a menu of just them.
  const menu = page.getByRole("menu");
  const options = reach.touch ? menu.getByRole("group", { name: "Snooze" }).getByRole("menuitem") : menu.getByRole("menuitem");

  await scanOpenOverlay(
    page,
    "home snooze menu",
    testInfo,
    async () => {
      // A reopen after the scheme switch: hover only while no menu is open,
      // since a hover under an open menu waits on its backdrop.
      if (!(await menu.isVisible())) {
        if (reach.touch) {
          await reach.more.click();
        } else {
          await reach.row.hover();
          await snooze.click();
        }
      }
      await expect(menu.getByRole("menuitem", { name: "Tomorrow" })).toBeVisible();
    },
    '[role="menu"]',
  );
  await expect(options).toHaveText(["Tomorrow", "In 3 days", "Next week"]);

  // In 3 days, not Tomorrow: Tomorrow at 09:00 in one zone can still fall
  // inside "today" in another, and another spec may change the profile's zone
  // while this one runs. Three days out is past today in every zone.
  await menu.getByRole("menuitem", { name: "In 3 days" }).click();
  await expect(page.getByText(/^Snoozed to \w+ \d+ \w+\.$/)).toBeVisible();
  await expect(actions).toHaveCount(0);
});

// Design rule (2026-12-04): a Home row is one click target that opens its job.
test("a click on a due row's empty area opens its job", async ({ page }, testInfo) => {
  await login(page);
  const company = uniqueName(testInfo, "Rowclick Labs");
  const role = "Row Click Designer";
  await addOverdueJob(page, company, role, uniqueName(testInfo, "Send the deck"));
  const slug = new URL(page.url()).pathname.split("/").pop();
  await page.goto("/");
  const row = page.getByRole("listitem").filter({ has: actionsFor(page, role, company) });
  await expectEmptyAreaOpens(page, row, new RegExp(`/jobs/${slug}(\\?|$)`), "Home row");
});
