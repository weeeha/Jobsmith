import { test, expect } from "@playwright/test";
import { latestLink } from "../helpers/outbox";
import { isAllowedCookie } from "@/lib/legal/cookies";
import { OUTBOX, STRANGER_PASSWORD, signIn, signOut, signUpStranger, strangerEmail } from "./hosted-account";

test("every cookie after sign-up, sign-in and sign-out is on the allowlist", async ({ page, context }, testInfo) => {
  const email = strangerEmail(testInfo, "-cookies");
  const names = new Set<string>();
  const collect = async () => {
    for (const cookie of await context.cookies()) names.add(cookie.name);
  };

  await signUpStranger(page, email);
  await expect(page.getByText("Check your email.").first()).toBeVisible();
  await collect();
  await page.goto(latestLink(OUTBOX, email, "verify_email"));
  await collect();
  await signOut(page);
  await signIn(page, email, STRANGER_PASSWORD);
  await expect(page).toHaveURL(/\/(board|welcome)$/);
  await collect();
  await signOut(page);
  await collect();

  expect(names.size).toBeGreaterThan(0);
  for (const name of names) expect(isAllowedCookie(name), `cookie ${name}`).toBe(true);
});
