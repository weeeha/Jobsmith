import { test, expect } from "@playwright/test";
import { northwindResume } from "../helpers/resume-fixtures";
import { completeOnboarding, giveResume, seedJobWithPosting, signUpAndVerify } from "./hosted-account";
import { spendDownTo } from "./db";

test("on a phone the account menu balance, Plan and credits and the paywall fit without sideways scrolling", async ({ page }, testInfo) => {
  const email = await signUpAndVerify(page, testInfo, "-cred-phone");
  await completeOnboarding(page);
  await giveResume(page, northwindResume());
  const job = await seedJobWithPosting(page);
  await spendDownTo(email, 3);
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

  await page.goto("/settings");
  await expect(page.getByText("3 of 100 left")).toBeVisible();
  expect(await overflow()).toBe(false);
  await page.goto(`${job}?tab=documents`);
  await page.getByRole("button", { name: "Write CV" }).click();
  await expect(page.getByText("Out of credits").first()).toBeVisible();
  expect(await overflow()).toBe(false);
});
