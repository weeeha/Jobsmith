import path from "node:path";
import { expect, type Page, type TestInfo } from "@playwright/test";
import { Pool } from "pg";
import { hydrated } from "../helpers/hydrated";
import { latestLink } from "../helpers/outbox";

export const OWNER_EMAIL = "e2e-owner@example.com";
export const OWNER_PASSWORD = "correct horse battery staple";
export const SETUP_TOKEN = "e2e-setup-token-0123456789";
export const INVITE = "e2e-invite-code-0123456789";
export const CRON_SECRET = "c".repeat(40);
export const STRANGER_PASSWORD = "an equally long passphrase";
export const OUTBOX = path.resolve(".jobsmith/e2e-outbox");

// One stranger per project, so the three browsers never share an account,
// and a fresh one per retry: the first attempt already signed this address
// up, so a second sign-up would get the "you already have an account" mail
// and no new verify link, and latestLink would hand back the spent one.
export function strangerEmail(testInfo: TestInfo, tag = ""): string {
  const attempt = testInfo.retry ? `-retry${testInfo.retry}` : "";
  return `riley-${testInfo.project.name}${tag}${attempt}@example.com`;
}

export function pool(): Pool {
  const connectionString = process.env.HOSTED_E2E_DATABASE_URL;
  if (!connectionString) throw new Error("HOSTED_E2E_DATABASE_URL is not set.");
  return new Pool({ connectionString });
}

export async function query<T extends Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  const p = pool();
  try {
    return (await p.query(sql, params)).rows as T[];
  } finally {
    await p.end();
  }
}

export async function signUpStranger(
  page: Page,
  email: string,
  options: { password?: string; invite?: string; accept?: boolean } = {},
): Promise<void> {
  // The sign-up limit is 3 an hour per client address and the suite signs up
  // dozens of strangers, so each one arrives from its own made-up address.
  const octet = () => 1 + Math.floor(Math.random() * 253);
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": `10.${octet()}.${octet()}.${octet()}` });
  await page.goto("/signup");
  await page.getByLabel("Name").fill("Riley Example");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(options.password ?? STRANGER_PASSWORD);
  await page.getByLabel("Invite code").fill(options.invite ?? INVITE);
  if (options.accept !== false) await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
}

// A not-yet-onboarded account is redirected to /welcome, which WebKit reports as an
// interrupted goto; the page it lands on is the one to wait for.
export async function gotoSettled(page: Page, path: string): Promise<void> {
  await page.goto(path).catch((error: Error) => {
    if (!/interrupted by another navigation/.test(error.message)) throw error;
  });
  await page.waitForLoadState("load");
}

export async function signOut(page: Page): Promise<void> {
  await gotoSettled(page, "/board");
  // A wide screen signs out from the rail's Account menu; a phone has no rail, so from the More sheet.
  // Either click does nothing before React attaches its handler, so wait for hydration first.
  const accountMenu = page.getByRole("button", { name: /Account menu/i });
  const more = page.getByRole("navigation", { name: "Primary" }).getByRole("button", { name: "More" });
  await expect(accountMenu.or(more)).toBeVisible();
  if (await accountMenu.isVisible()) {
    await hydrated(accountMenu);
    await accountMenu.click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
  } else {
    await hydrated(more);
    await more.click();
    await page.getByRole("dialog", { name: "More" }).getByRole("button", { name: "Sign out" }).click();
  }
  await expect(page).toHaveURL(/\/login$/);
}

export async function signIn(page: Page, email: string, password: string): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
}

// Signs a stranger up and follows the emailed link, which lands on the welcome
// page because a new hosted account has not onboarded yet.
export async function signUpAndVerify(page: Page, testInfo: TestInfo, tag = ""): Promise<string> {
  const email = strangerEmail(testInfo, tag);
  await signUpStranger(page, email);
  await expect(page.getByText("Check your email.").first()).toBeVisible();
  await page.goto(latestLink(OUTBOX, email, "verify_email"));
  await expect(page).toHaveURL(/\/welcome$/);
  return email;
}

// The shortcut for specs that are not about onboarding: skip the welcome page.
export async function completeOnboarding(page: Page): Promise<void> {
  await page.goto("/welcome");
  await page.getByRole("button", { name: "Skip for now" }).click();
  await expect(page).toHaveURL(/\/board$/);
}

// Puts a resume on the profile through Settings, the way a person would.
export async function giveResume(page: Page, resume: string): Promise<void> {
  await page.goto("/settings");
  const field = page.getByLabel("Resume", { exact: true });
  // A fill before hydration is written over with the saved resume, and Save
  // then keeps the old text and still says "Profile saved." On WebKit in CI
  // that made a second CV identical to the first, so no version 2 appeared.
  await hydrated(field);
  await field.fill(resume);
  await expect(field).toHaveValue(resume);
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Profile saved.").first()).toBeVisible();
}

// Adds a job with a posting through the Add job dialog and returns its page path.
// `extraLines` are lines the fake writer reads, such as "Fake fail: ai_timeout".
export async function seedJobWithPosting(page: Page, extraLines: string[] = []): Promise<string> {
  await page.goto("/board");
  await page.getByRole("button", { name: "Add job" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Add a job" });
  await dialog.getByLabel("Posting text").fill(
    ["Company: Northwind Traders", "Role: Product Designer", "Location: Montreal", "Work mode: hybrid", ...extraLines, "", "About the job", "Own the shipment tracking dashboard end to end."].join("\n"),
  );
  await dialog.getByRole("button", { name: "Add job" }).click();
  await expect(dialog).toBeHidden();
  const link = page.getByRole("link", { name: "Product Designer at Northwind Traders" }).filter({ visible: true }).first();
  const href = await link.getAttribute("href");
  if (!href) throw new Error("the new job has no link on the board");
  return href;
}

