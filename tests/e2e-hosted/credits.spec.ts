import { test, expect, type Page } from "@playwright/test";
import { scanForViolations } from "../e2e/axe";
import { northwindResume } from "../helpers/resume-fixtures";
import { completeOnboarding, giveResume, query, seedJobWithPosting, signUpAndVerify } from "./hosted-account";
import { spendDownTo } from "./db";

async function ready(page: Page, testInfo: Parameters<typeof signUpAndVerify>[1], tag: string, extra: string[] = []) {
  const email = await signUpAndVerify(page, testInfo, `-cred-${tag}`);
  await completeOnboarding(page);
  await giveResume(page, northwindResume());
  const job = await seedJobWithPosting(page, extra);
  // Adding a job scores its fit in the background and that costs a credit, so let it
  // land before a test sets the balance.
  await expect.poll(async () => (await query(`SELECT 1 FROM credit_ledger l JOIN "user" u ON u.id = l.user_id WHERE u.email = $1 AND l.kind = 'debit'`, [email])).length, { timeout: 20_000 }).toBeGreaterThan(0);
  return { email, job };
}

// The Done-when path: 10 credits write a CV, a second one meets the paywall, a fit
// brief still fits, and a job can still be added by hand at zero.
test("10 credits write a CV, the paywall refuses the second, and adding a job still works at zero", async ({ page }, testInfo) => {
  const { email, job } = await ready(page, testInfo, "path");
  await spendDownTo(email, 10);
  await page.goto("/settings");
  await expect(page.getByText("10 of 100 left")).toBeVisible();
  await page.getByRole("button", { name: /Account menu/ }).click();
  await expect(page.getByText("10 credits")).toBeVisible();
  await page.keyboard.press("Escape");

  await page.goto(`${job}?tab=documents`);
  await page.getByRole("button", { name: "Write CV" }).click();
  await expect(page.getByText("6 credits, 10 left")).toBeVisible();
  await page.getByRole("button", { name: "Start writing" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Version 1" })).toContainText("Generated", { timeout: 30_000 });

  await page.goto(`${job}?tab=documents`);
  await page.getByRole("button", { name: "Write CV" }).click();
  await expect(page.getByText("Out of credits").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Upgrade" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Start writing" })).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: /out of credits/i })).toBeAttached();
  await page.keyboard.press("Escape");

  // Four credits are left: a fit brief (4) still fits.
  await page.goto(`${job}?tab=research`);
  await page.getByRole("button", { name: "Write fit brief" }).click();
  await page.getByRole("button", { name: "Start writing" }).click();
  await expect(page.getByRole("heading", { name: "What they need" })).toBeVisible({ timeout: 30_000 });

  // At zero the board still adds a job by hand.
  await page.goto("/board");
  await page.getByRole("button", { name: "Add job" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Add a job" });
  await dialog.getByLabel("Company").fill("Lumen Freight");
  await dialog.getByLabel("Role").fill("Design Lead");
  await dialog.getByRole("button", { name: "Add job" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("link", { name: "Design Lead at Lumen Freight" }).first()).toBeVisible();
});

test("a failed run gives its credits back and the usage list says so in words", async ({ page }, testInfo) => {
  const { job } = await ready(page, testInfo, "refund", ["Fake fail: ai_timeout"]);
  await page.goto("/settings");
  await expect(page.getByText(/\d+ of 100 left/)).toBeVisible();
  const before = await page.getByText(/\d+ of 100 left/).first().textContent();
  await page.goto(`${job}?tab=documents`);
  await page.getByRole("button", { name: "Write CV" }).click();
  await page.getByRole("button", { name: "Start writing" }).click();
  await expect(page.getByText(/The model took too long to answer/)).toBeVisible({ timeout: 30_000 });
  await page.goto("/settings");
  await expect(page.getByText(/\d+ of 100 left/).first()).toHaveText(before ?? "");
  await expect(page.getByText(/^Refund: Tailored CV, Product Designer at Northwind Traders, 6 credits$/)).toBeVisible();
  await expect(page.getByText(/^Tailored CV, Product Designer at Northwind Traders, 6 credits$/)).toBeVisible();
});

test("axe finds nothing on Settings and the paywall state, and the keyboard reaches Upgrade", async ({ page }, testInfo) => {
  const { email, job } = await ready(page, testInfo, "a11y");
  await spendDownTo(email, 2);
  await page.goto("/settings");
  await scanForViolations(page, "settings plan and usage", testInfo);
  await page.goto(`${job}?tab=documents`);
  await page.getByRole("button", { name: "Write CV" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("link", { name: "Upgrade" })).toBeVisible();
  await page.getByRole("link", { name: "Upgrade" }).focus();
  await expect(page.getByRole("link", { name: "Upgrade" })).toBeFocused();
});
