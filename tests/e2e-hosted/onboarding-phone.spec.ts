import { test, expect } from "@playwright/test";
import { northwindResume } from "../helpers/resume-fixtures";
import { signUpAndVerify } from "./hosted-account";
import { finishTour } from "../helpers/tour";

test("on a phone the paste path walks from step 1 to a saved profile", async ({ page }, testInfo) => {
  await signUpAndVerify(page, testInfo, "-phone");
  await page.getByLabel("Paste your resume").fill(northwindResume());
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/welcome\?draft=/);
  await expect(page.getByLabel("Headline")).not.toHaveValue("");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page).toHaveURL(/\/board\?tour=1$/);
  await finishTour(page);
  await expect(page.getByRole("dialog", { name: "Add a job" })).toBeVisible();
});
