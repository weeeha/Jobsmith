import { test, expect } from "@playwright/test";
import { scanForViolations } from "../e2e/axe";
import { completeOnboarding, query, signUpAndVerify } from "./hosted-account";

test("the privacy and terms pages carry the operator values and the processors table", async ({ page }) => {
  await page.goto("/privacy");
  await expect(page.getByRole("heading", { level: 1, name: "Privacy" })).toBeVisible();
  await expect(page.getByText("Northwind Traders Ltd").first()).toBeVisible();
  await expect(page.getByText("privacy@northwind.example").first()).toBeVisible();
  await expect(page.getByRole("table")).toContainText("Vercel and Neon");
  await expect(page.getByRole("table")).toContainText("no one (test model)");
  await page.goto("/terms");
  await expect(page.getByRole("heading", { level: 1, name: "Terms" })).toBeVisible();
  await expect(page.getByText("Northwind Traders Ltd").first()).toBeVisible();
});

test("axe finds nothing on the signed-out hosted pages in light and dark", async ({ page }, testInfo) => {
  for (const route of ["/signup", "/verify-email", "/reset-password", "/privacy", "/terms"]) {
    await page.goto(route);
    await scanForViolations(page, `hosted ${route}`, testInfo);
  }
});

// A stranger, not the owner: the owner is shared with the admin spec, which runs in parallel
// and would meet the dialog.
test("a changed terms version asks for acceptance, and Accept lets the account through", async ({ page }, testInfo) => {
  const email = await signUpAndVerify(page, testInfo, "-terms");
  await completeOnboarding(page);
  await query("update profile set terms_version = 'older' where user_id = (select id from \"user\" where email = $1)", [email]);
  await page.goto("/board");
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("link", { name: "terms" })).toBeVisible();
  await scanForViolations(page, "hosted terms dialog", testInfo);
  await page.getByRole("button", { name: "Accept" }).click();
  await expect(dialog).toHaveCount(0);
});
