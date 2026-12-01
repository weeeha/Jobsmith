import { test, expect, type Page } from "@playwright/test";
import { scanForViolations } from "../e2e/axe";
import { latestLink } from "../helpers/outbox";
import { northwindResume } from "../helpers/resume-fixtures";
import { completeOnboarding, giveResume, OUTBOX, query, seedJobWithPosting, signUpAndVerify, STRANGER_PASSWORD } from "./hosted-account";
import { spendDownTo } from "./db";
import { expireGrace, fakeFailRenewal, fakeProviderState, fakeRenew, fakeUpgrade, replayAll, runTick, snapshot } from "./billing";

// A verified account that has skipped onboarding, drained to `credits` (default 0).
async function account(page: Page, testInfo: Parameters<typeof signUpAndVerify>[1], tag: string, credits = 0): Promise<string> {
  const email = await signUpAndVerify(page, testInfo, `-bill-${tag}`);
  await completeOnboarding(page);
  await spendDownTo(email, credits);
  return email;
}

// Pricing, then the stand-in checkout, then back on the plan page.
async function buyStandard(page: Page): Promise<void> {
  await page.goto("/pricing");
  await page.getByRole("button", { name: "Choose Standard" }).click();
  await expect(page).toHaveURL(/\/dev\/billing\/checkout\?session=cs_fake_/);
  await page.getByRole("button", { name: "Pay", exact: true }).click();
  await expect(page).toHaveURL(/\/settings\/plan\?checkout=done$/);
}

async function openMenu(page: Page) {
  await page.getByRole("button", { name: /Account menu/ }).click();
}

test("a trial user buys Standard and gets 600 credits", async ({ page }, testInfo) => {
  await account(page, testInfo, "buy");
  await buyStandard(page);
  // The fake provider answers the webhook before the redirect, so the status
  // line may already say the plan; either way it ends on the new plan.
  await expect(page.getByRole("status").filter({ hasText: /Confirming with Stripe|Your plan is Standard/ })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Your plan is Standard." })).toBeVisible({ timeout: 70_000 });
  await page.goto("/settings");
  await expect(page.getByText("600 of 600 left")).toBeVisible();
  await openMenu(page);
  await expect(page.getByText("600 credits", { exact: true })).toBeVisible();
});

test("an upgrade grants 1,200 at once and a renewal restores the plan's credits", async ({ page }, testInfo) => {
  const email = await account(page, testInfo, "up");
  await buyStandard(page);
  expect(await fakeUpgrade(email, "plus")).toBe(200);
  await page.goto("/settings");
  await expect(page.getByText(/1,?800 of 1,?800 left/)).toBeVisible();
  await expect(page.getByText("Plus", { exact: true }).first()).toBeVisible();
  // Spend 100, then a month passes: the old remainder goes and the plan's credits return.
  await spendDownTo(email, 1700);
  expect(await fakeRenew(email)).toBe(200);
  await page.goto("/settings");
  await expect(page.getByText(/1,?800 of 1,?800 left/)).toBeVisible();
});

test("a failed renewal shows grace, metered work continues, then the plan drops to Free", async ({ page }, testInfo) => {
  const email = await account(page, testInfo, "fail", 100);
  await giveResume(page, northwindResume());
  const job = await seedJobWithPosting(page);
  await buyStandard(page);
  expect(await fakeFailRenewal(email)).toBe(200);
  await page.goto("/board");
  const banner = page.getByRole("status").filter({ hasText: "Your last payment did not go through." });
  await expect(banner).toContainText("to keep your plan.");
  await expect(banner.getByRole("button", { name: "Update card" })).toBeVisible();

  // Inside grace the allowance still works.
  await page.goto(`${job}?tab=documents`);
  await page.getByRole("button", { name: "Write CV" }).click();
  await page.getByRole("button", { name: "Start writing" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Version 1" })).toContainText("Generated", { timeout: 30_000 });

  await expireGrace(email);
  const steps = await runTick();
  expect(steps.endLapsedPlans).toBeGreaterThanOrEqual(1);
  await page.goto("/settings");
  await expect(page.getByText("Free", { exact: true }).first()).toBeVisible();
  await expect(banner).toHaveCount(0);
  // Bonus credits stay on Free by design, so spend them to meet the paywall.
  await spendDownTo(email, 0);
  await page.goto(`${job}?tab=documents`);
  await page.getByRole("button", { name: "Write CV" }).click();
  await expect(page.getByText("Out of credits").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Upgrade" })).toBeVisible();
});

test("replaying every webhook changes nothing", async ({ page }, testInfo) => {
  const email = await account(page, testInfo, "replay");
  await buyStandard(page);
  await fakeUpgrade(email, "plus");
  await fakeRenew(email);
  const before = await snapshot(email);
  const statuses = await replayAll();
  expect(statuses.length).toBeGreaterThanOrEqual(4);
  expect(statuses.every((s) => s === 200)).toBe(true);
  expect(await snapshot(email)).toEqual(before);
});

test("a webhook with no signature or a stale one gets 401 and no redirect", async ({ request }) => {
  const bare = await request.post("/api/billing/webhook", { data: "{}", maxRedirects: 0 });
  expect(bare.status()).toBe(401);
  expect(bare.headers().location).toBeUndefined();
  const stale = await request.post("/api/billing/webhook", {
    data: "{}",
    headers: { "x-fake-signature": `t=${Math.floor(Date.now() / 1000) - 600},v1=${"0".repeat(64)}` },
    maxRedirects: 0,
  });
  expect(stale.status()).toBe(401);
});

test("a trial user's unused credits carry into bonus when they pay", async ({ page }, testInfo) => {
  const email = await account(page, testInfo, "carry", 37);
  await buyStandard(page);
  await expect(page.getByRole("status").filter({ hasText: "Your plan is Standard." })).toBeVisible({ timeout: 70_000 });
  await openMenu(page);
  await expect(page.getByText("637 credits")).toBeVisible();
  const carries = await query<{ bucket: string; delta: number }>(
    `SELECT bucket, delta FROM credit_ledger WHERE kind = 'carry' AND user_id = (SELECT id FROM "user" WHERE email = $1) ORDER BY created_at`,
    [email],
  );
  expect(carries).toEqual([{ bucket: "allowance", delta: -37 }, { bucket: "bonus", delta: 37 }]);
});

test("deleting a paid account cancels the subscription and removes the customer", async ({ page }, testInfo) => {
  const email = await account(page, testInfo, "delete");
  await buyStandard(page);
  const [ids] = await query<{ customer_id: string; subscription_id: string }>(
    `SELECT customer_id, subscription_id FROM subscription WHERE user_id = (SELECT id FROM "user" WHERE email = $1)`,
    [email],
  );
  await page.goto("/settings");
  await page.getByRole("button", { name: "Delete account" }).click();
  await expect(page.getByText("Your subscription ends now, with no refund for the rest of the period.")).toBeVisible();
  await page.getByRole("dialog").getByLabel("Current password").fill(STRANGER_PASSWORD);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText(/We sent a confirmation link/)).toBeVisible();
  await page.goto(latestLink(OUTBOX, email, "delete_confirm"));
  await page.getByRole("dialog").getByRole("button", { name: "Delete account" }).click();
  await expect(page).toHaveURL(/\/login\?deleted=1$/);
  await expect
    .poll(async () => (await query<{ status: string }>("select status from deletion_job order by requested_at desc limit 1"))[0]?.status)
    .toBe("verified");
  const provider = fakeProviderState();
  expect(provider.subscriptions[ids.subscription_id].status).toBe("canceled");
  expect(provider.customers[ids.customer_id].deleted).toBe(true);
  const steps = await runTick();
  expect(steps).toHaveProperty("purgeVerifiedDeletions");
});

test("axe finds nothing on the billing pages, light and dark, and the keyboard reaches Pay", async ({ page, browser }, testInfo) => {
  // Signed out.
  const bare = await (await browser.newContext({ baseURL: testInfo.project.use.baseURL })).newPage();
  await bare.goto("/pricing");
  await scanForViolations(bare, "pricing signed out", testInfo);
  await bare.context().close();

  await account(page, testInfo, "axe");
  await page.goto("/pricing");
  await scanForViolations(page, "pricing signed in", testInfo);

  // Keyboard only, from the pricing page to Pay.
  await page.goto("/pricing");
  const choose = page.getByRole("button", { name: "Choose Standard" });
  for (let i = 0; i < 40 && !(await choose.evaluate((el) => el === document.activeElement)); i += 1) await page.keyboard.press("Tab");
  await expect(choose).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/dev\/billing\/checkout\?session=/);
  await scanForViolations(page, "fake checkout", testInfo);
  const pay = page.getByRole("button", { name: "Pay", exact: true });
  for (let i = 0; i < 10 && !(await pay.evaluate((el) => el === document.activeElement)); i += 1) await page.keyboard.press("Tab");
  await expect(pay).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/settings\/plan\?checkout=done$/);
  await scanForViolations(page, "plan return page", testInfo);
  await page.goto("/settings/plan");
  await scanForViolations(page, "plan page", testInfo);
});

test("axe finds nothing with the payment banner showing", async ({ page }, testInfo) => {
  const email = await account(page, testInfo, "banner");
  await buyStandard(page);
  await fakeFailRenewal(email);
  await page.goto("/board");
  await expect(page.getByRole("button", { name: "Update card" })).toBeVisible();
  await scanForViolations(page, "payment banner", testInfo);
});
