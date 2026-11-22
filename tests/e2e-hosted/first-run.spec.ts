import { test, expect } from "@playwright/test";
import { OWNER_EMAIL, OWNER_PASSWORD, SETUP_TOKEN } from "./hosted-account";

test("the first account is made through /setup, verified at creation, and signed in", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/setup$/);
  await page.getByLabel("Email").fill(OWNER_EMAIL);
  await page.getByLabel("Password").fill(OWNER_PASSWORD);
  await page.getByLabel("Setup token").fill(SETUP_TOKEN);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/(board|welcome)$/);
  // No terms dialog: the operator's own account accepts the terms at setup.
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
});
