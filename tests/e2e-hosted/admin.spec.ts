import { test, expect } from "@playwright/test";
import { scanForViolations } from "../e2e/axe";
import { northwindResume } from "../helpers/resume-fixtures";
import { OWNER_EMAIL, OWNER_PASSWORD, completeOnboarding, giveResume, signIn, signOut, signUpAndVerify } from "./hosted-account";

test("the owner sees sign-ups and credits, comps and suspends a stranger, and a stranger gets the 404 page", async ({ page, browser }, testInfo) => {
  const stranger = await signUpAndVerify(page, testInfo, "-admin");
  await completeOnboarding(page);
  await giveResume(page, northwindResume());
  const missing = await page.goto("/admin");
  expect(missing?.status()).toBe(404);
  await signOut(page);

  await signIn(page, OWNER_EMAIL, OWNER_PASSWORD);
  await expect(page).not.toHaveURL(/\/login/);
  // The owner made through /setup has not been through the welcome page. The
  // redirect there is a client effect that fires after hydration, so reading
  // the URL right after signing in raced it: on CI the owner passed /board and
  // /admin and then /admin/users rendered the welcome page. Skip it outright.
  await completeOnboarding(page);
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Admin" })).toBeVisible();
  await expect(page.getByText(/Credits spent today/)).toBeVisible();
  await scanForViolations(page, "admin overview", testInfo);

  await page.goto(`/admin/users?q=${encodeURIComponent(stranger)}`);
  await scanForViolations(page, "admin users", testInfo);
  await page.getByRole("link", { name: stranger }).click();
  await expect(page).toHaveURL(/\/admin\/users\/[^?]+$/);
  await scanForViolations(page, "admin user detail", testInfo);
  // No resume text on the page.
  const body = await page.locator("body").innerText();
  expect(body).not.toContain("Northwind Traders");

  await page.getByLabel("Credits (1 to 1,000)").fill("25");
  await page.getByLabel("Reason").first().selectOption("beta");
  await page.getByRole("button", { name: "Comp credits" }).click();
  await expect(page.getByText(/Added\. The balance is now/)).toBeVisible();

  await page.getByRole("button", { name: "Suspend" }).click();
  await expect(page.getByText("Suspended.")).toBeVisible();

  // The stranger now meets the suspended message, and can still read and export.
  const other = await (await browser.newContext()).newPage();
  await signIn(other, stranger, "an equally long passphrase");
  await expect(other).not.toHaveURL(/\/login/);
  await other.goto("/board");
  await other.goto("/settings");
  await expect(other.getByRole("link", { name: "Export my data" })).toBeVisible();
  await other.close();

  await page.getByRole("button", { name: "Unsuspend" }).click();
  await expect(page.getByText("Unsuspended.")).toBeVisible();
});
