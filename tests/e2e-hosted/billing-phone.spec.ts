import { test, expect } from "@playwright/test";
import { completeOnboarding, signUpAndVerify } from "./hosted-account";

test("on a phone the pricing cards and the plan section fit without sideways scrolling", async ({ page }, testInfo) => {
  await signUpAndVerify(page, testInfo, "-bill-phone");
  await completeOnboarding(page);
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

  await page.goto("/pricing");
  await expect(page.getByRole("button", { name: "Choose Standard" })).toBeVisible();
  expect(await overflow()).toBe(false);
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Plan and credits" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Upgrade" })).toBeVisible();
  expect(await overflow()).toBe(false);
  await page.goto("/settings/plan?checkout=done");
  await expect(page.getByRole("status").filter({ hasText: /\S/ })).toBeVisible();
  expect(await overflow()).toBe(false);
});
