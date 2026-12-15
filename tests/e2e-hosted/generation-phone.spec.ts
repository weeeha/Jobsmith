import { test, expect } from "@playwright/test";
import { northwindResume } from "../helpers/resume-fixtures";
import { completeOnboarding, giveResume, seedJobWithPosting, signUpAndVerify } from "./hosted-account";

test("on a phone the Write dialog and the pending row fit without sideways scrolling", async ({ page }, testInfo) => {
  await signUpAndVerify(page, testInfo, "-gen-phone");
  await completeOnboarding(page);
  await giveResume(page, northwindResume());
  // The fake writer answers at once; hold it so the pending row is on screen to measure.
  const job = await seedJobWithPosting(page, ["Fake wait: 3000"]);
  await page.goto(`${job}?tab=documents`);
  await page.getByRole("button", { name: "Write CV" }).click();
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(await overflow()).toBe(false);
  await page.getByRole("button", { name: "Start writing" }).click();
  await expect(page.getByText(/Writing your CV/).first()).toBeVisible();
  expect(await overflow()).toBe(false);
});
