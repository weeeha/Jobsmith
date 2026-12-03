import { test, expect } from "@playwright/test";
import { latestLink, readOutbox } from "../helpers/outbox";
import {
  CRON_SECRET,
  OUTBOX,
  gotoSettled,
  STRANGER_PASSWORD,
  query,
  signIn,
  signOut,
  signUpStranger,
  strangerEmail,
} from "./hosted-account";

// One stranger walks the whole account life; each step needs the one before.
test.describe.configure({ mode: "serial" });

const NEW_PASSWORD = "a brand new passphrase here";

test("a stranger signs up, verifies from the email, resets the password and deletes the account", async ({ page }, testInfo) => {
  const email = strangerEmail(testInfo);

  // Sign up, then read the link a person would click.
  await signUpStranger(page, email);
  await expect(page.getByText("Check your email.").first()).toBeVisible();
  await page.goto(latestLink(OUTBOX, email, "verify_email"));
  // A new hosted account has not onboarded, so it always ends on /welcome.
  await expect(page).toHaveURL(/\/welcome$/);

  // Reset the password from a signed-out browser.
  await signOut(page);
  await page.goto("/reset-password");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByText(/If an account exists, a link is on its way/)).toBeVisible();
  await page.goto(latestLink(OUTBOX, email, "reset_password"));
  await page.getByLabel("New password").fill(NEW_PASSWORD);
  await page.getByRole("button", { name: "Set new password" }).click();
  await expect(page.getByText("Your password is changed.")).toBeVisible();

  await signIn(page, email, STRANGER_PASSWORD);
  await expect(page.getByText("Wrong email or password.")).toBeVisible();
  await signIn(page, email, NEW_PASSWORD);
  // Sign-in lands on /board and WelcomeRedirect then replaces it with
  // /welcome after hydration. Accepting /board here let that late redirect
  // overtake the /settings visit below on WebKit, so wait for where it ends.
  await expect(page).toHaveURL(/\/welcome$/);

  // Delete the account: password, then the emailed link, then one click.
  await gotoSettled(page, "/settings");
  await expect(page).toHaveURL(/\/settings$/);
  await page.getByRole("button", { name: "Delete account" }).click();
  await page.getByRole("dialog").getByLabel("Current password").fill(NEW_PASSWORD);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText(/We sent a confirmation link/)).toBeVisible();
  await page.goto(latestLink(OUTBOX, email, "delete_confirm"));
  await page.getByRole("dialog").getByRole("button", { name: "Delete account" }).click();
  await expect(page).toHaveURL(/\/login\?deleted=1$/);
  await expect(page.getByText("Your account is deleted.")).toBeVisible();

  // The job reads verified once the work after the response has run.
  await expect
    .poll(async () => (await query<{ status: string }>("select status from deletion_job order by requested_at desc limit 1"))[0]?.status)
    .toBe("verified");
  await signIn(page, email, NEW_PASSWORD);
  await expect(page.getByText("Wrong email or password.")).toBeVisible();
  expect(readOutbox(OUTBOX).some((m) => m.to === email && m.template === "account_deleted")).toBe(true);

  // The tick answers with its own 401 and no cookie, never a redirect.
  const bare = await page.request.post("/api/jobs/tick", { maxRedirects: 0 });
  expect(bare.status()).toBe(401);
  const ticked = await page.request.post("/api/jobs/tick", { headers: { authorization: `Bearer ${CRON_SECRET}` } });
  expect(ticked.status()).toBe(200);
});

test("a second sign-up with the same address answers the same and mails signup_existing", async ({ page }, testInfo) => {
  const email = strangerEmail(testInfo, "-dup");
  await signUpStranger(page, email);
  await expect(page.getByText("Check your email.").first()).toBeVisible();
  const [local, domain] = email.split("@");
  const alias = `${local}+x@${domain}`;
  await signUpStranger(page, alias);
  await expect(page.getByText("Check your email.").first()).toBeVisible();
  expect(readOutbox(OUTBOX).some((m) => m.to === alias && m.template === "signup_existing")).toBe(true);
  expect(readOutbox(OUTBOX).some((m) => m.to === alias && m.template === "verify_email")).toBe(false);
});

test("a disposable domain and a wrong invite code are refused", async ({ page }, testInfo) => {
  await signUpStranger(page, "someone@mailinator.com");
  await expect(page.getByRole("alert").filter({ hasText: "disposable" })).toBeVisible();
  await signUpStranger(page, strangerEmail(testInfo, "-wrong"), { invite: "not-the-code" });
  await expect(page.getByRole("alert").filter({ hasText: "That invite code is not right." })).toBeVisible();
});
