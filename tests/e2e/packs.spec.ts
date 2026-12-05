import { test, expect, type Page, type TestInfo } from "@playwright/test";
import { scanForViolations } from "./axe";
import { scanOpenOverlay } from "./scan-open";
import { login, uniqueName } from "./session";

// One shared account, one pack switch at a time: the tests below depend on what
// the previous one left behind, and the last one puts product design back.
test.describe.configure({ mode: "serial" });

const ROLE = "Product Designer";
let companyA = "";
let companyB = "";

function isPhone(testInfo: TestInfo): boolean {
  return testInfo.project.name.includes("phone");
}

async function addJob(page: Page, company: string, role: string) {
  await page.getByRole("button", { name: "Add job" }).filter({ visible: true }).click();
  const dialog = page.getByRole("dialog", { name: "Add a job" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Company").fill(company);
  await dialog.getByLabel("Role").fill(role);
  await dialog.getByRole("button", { name: "Add job" }).click();
  await expect(dialog).toBeHidden();
}

// The column a card sits in: the desktop board names each column as a region, the
// phone list groups cards under a heading.
function column(page: Page, testInfo: TestInfo, title: string) {
  if (isPhone(testInfo)) {
    return page.locator("section:visible").filter({ has: page.getByRole("heading", { name: title, exact: true }) });
  }
  return page.getByRole("region", { name: new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")},`) });
}

async function moveCard(page: Page, testInfo: TestInfo, company: string, target: string) {
  // On the desktop board the Move menu shows on hover (components/card-actions.ts); on a phone it stays.
  if (!isPhone(testInfo)) await cardLink(page, company).hover();
  await page.getByRole("button", { name: `Move ${ROLE} at ${company}` }).click();
  if (isPhone(testInfo)) {
    const sheet = page.getByRole("dialog", { name: "Move to" });
    await sheet.getByRole("button", { name: target, exact: true }).click();
    await expect(sheet).toBeHidden();
  } else {
    await page.getByRole("menuitem", { name: target, exact: true }).click();
  }
}

function cardLink(scope: Page | ReturnType<typeof column>, company: string) {
  return scope.getByRole("link", { name: `${ROLE} at ${company}` });
}

async function switchViaMouse(page: Page, packName: string) {
  await page.getByRole("radio", { name: new RegExp(packName) }).click();
  const dialog = page.getByRole("dialog", { name: `Switch to ${packName}` });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Switch" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("radio", { name: new RegExp(packName) })).toHaveAttribute("aria-checked", "true");
}

test.afterAll(async ({ browser }) => {
  // Best effort: a failed run must not leave the shared account on the fixture pack.
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await login(page);
    await page.goto("/settings");
    const product = page.getByRole("radio", { name: /Product design/ });
    if ((await product.getAttribute("aria-checked")) !== "true") await switchViaMouse(page, "Product design");
  } catch {
    // Nothing more to do here; the failing test already reported.
  } finally {
    await context.close();
  }
});

test("Settings lists Product design and the fixture pack, Product design active", async ({ page }) => {
  await login(page);
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Role pack" })).toBeVisible();
  const product = page.getByRole("radio", { name: /Product design/ });
  const fixture = page.getByRole("radio", { name: /Fixture pack/ });
  await expect(product).toHaveAttribute("aria-checked", "true");
  await expect(fixture).toHaveAttribute("aria-checked", "false");
});

test("switching shows the dialog copy, then renames board columns, while existing jobs keep their stages and gain chips", async ({ page }, testInfo) => {
  companyA = uniqueName(testInfo, "Northwind Craft");
  await login(page);
  await addJob(page, companyA, ROLE);
  await moveCard(page, testInfo, companyA, "Portfolio / case");
  await expect(cardLink(column(page, testInfo, "Portfolio / case"), companyA)).toBeVisible();

  await page.goto("/settings");
  await page.getByRole("radio", { name: /Fixture pack/ }).click();
  const dialog = page.getByRole("dialog", { name: "Switch to Fixture pack" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Board columns are renamed now")).toBeVisible();
  await expect(dialog.getByText("Jobs you already have keep their stages, scores and documents")).toBeVisible();
  await expect(dialog.getByRole("listitem")).toContainText(["Saved", "Applied", "Recruiter screen", "Hiring manager", "Craft review", "Final loop", "Offer"]);
  await dialog.getByRole("button", { name: "Switch" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("radio", { name: /Fixture pack/ })).toHaveAttribute("aria-checked", "true");

  await page.goto("/board");
  const craft = column(page, testInfo, "Craft");
  await expect(cardLink(craft, companyA)).toBeVisible();
  // The job keeps its stage; its old label shows as a chip because the new pack calls the stage something else.
  await expect(craft.getByText("Portfolio review").first()).toBeVisible();
  await expect(page.getByRole("region", { name: /^Portfolio \/ case,/ })).toHaveCount(0);
});

test("a new job after the switch starts in Saved and moving it to the portfolio column shows 'Craft review'", async ({ page }, testInfo) => {
  companyB = uniqueName(testInfo, "Northwind Studio");
  await login(page);
  await addJob(page, companyB, ROLE);
  await expect(cardLink(column(page, testInfo, "Saved"), companyB)).toBeVisible();
  await moveCard(page, testInfo, companyB, "Craft");
  await expect(cardLink(column(page, testInfo, "Craft"), companyB)).toBeVisible();
  await cardLink(page, companyB).click();
  await expect(page).toHaveURL(/\/jobs\//);
  await expect(page.getByText("Craft review").first()).toBeVisible();
});

test("Preferences shows the pack's seniority list", async ({ page }) => {
  await login(page);
  await page.goto("/preferences");
  for (const label of ["Mid-level", "Senior IC", "Staff IC", "Principal IC", "People manager"]) {
    await expect(page.getByRole("button", { name: label, exact: true })).toBeVisible();
  }
});

test("axe: Settings pack section and the switch dialog, light and dark", async ({ page }, testInfo) => {
  await login(page);
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Role pack" })).toBeVisible();
  await scanForViolations(page, "/settings role pack", testInfo);

  const dialog = page.getByRole("dialog", { name: "Switch to Product design" });
  await page.getByRole("radio", { name: /Product design/ }).click();
  await expect(dialog).toBeVisible();
  await scanOpenOverlay(page, "pack switch dialog", testInfo, async () => {
    if (!(await dialog.isVisible())) await page.getByRole("radio", { name: /Product design/ }).click();
    await expect(dialog).toBeVisible();
  });
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("radio", { name: /Fixture pack/ })).toHaveAttribute("aria-checked", "true");
});

test("a keyboard-only switch: open, choose, Tab to Switch, Enter; focus returns to the section", async ({ page }, testInfo) => {
  test.skip(isPhone(testInfo), "keyboard path; the phone project has no keyboard");
  await login(page);
  await page.goto("/settings");
  const fixture = page.getByRole("radio", { name: /Fixture pack/ });
  await fixture.focus();
  await page.keyboard.press("ArrowUp");
  const dialog = page.getByRole("dialog", { name: "Switch to Product design" });
  await expect(dialog).toBeVisible();

  let reached = false;
  for (let i = 0; i < 8 && !reached; i += 1) {
    reached = (await page.evaluate(() => document.activeElement?.textContent?.trim())) === "Switch";
    if (!reached) await page.keyboard.press("Tab");
  }
  expect(reached, "Tab never reached Switch").toBe(true);
  await page.keyboard.press("Enter");

  await expect(dialog).toBeHidden();
  const product = page.getByRole("radio", { name: /Product design/ });
  await expect(product).toHaveAttribute("aria-checked", "true");
  await expect(product).toBeFocused();
});

test("switching back restores the product design columns and keeps every job", async ({ page }, testInfo) => {
  await login(page);
  await page.goto("/settings");
  const product = page.getByRole("radio", { name: /Product design/ });
  if ((await product.getAttribute("aria-checked")) !== "true") await switchViaMouse(page, "Product design");

  await page.goto("/board");
  const portfolio = column(page, testInfo, "Portfolio / case");
  await expect(cardLink(portfolio, companyA)).toBeVisible();
  await expect(cardLink(portfolio, companyB)).toBeVisible();
  // The job made under the fixture pack keeps its own label as a chip.
  await expect(portfolio.getByText("Craft review").first()).toBeVisible();
});
