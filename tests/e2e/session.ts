import { expect, type Page, type TestInfo } from "@playwright/test";
import { EMAIL, PASSWORD } from "./account";

export function uniqueName(testInfo: TestInfo, base: string): string {
  const suffix = Math.random().toString(36).slice(2, 8);
  return `${base} ${testInfo.project.name} ${suffix}`;
}

export async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/board$/);
}

export async function addJobAndOpen(page: Page, company: string, role: string): Promise<string> {
  await page.getByRole("button", { name: "Add job" }).click();
  const dialog = page.getByRole("dialog", { name: "Add a job" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Company").fill(company);
  await dialog.getByLabel("Role").fill(role);
  await dialog.getByRole("button", { name: "Add job" }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("link", { name: `${role} at ${company}` }).click();
  await expect(page).toHaveURL(/\/jobs\//);

  const slug = new URL(page.url()).pathname.split("/").filter(Boolean).pop();
  if (!slug) {
    throw new Error(`addJobAndOpen: could not read a slug from ${page.url()}`);
  }
  return slug;
}

/** Creates one library item through the page and returns its id. */
export async function createLibraryItem(page: Page, title: string): Promise<string> {
  await page.goto("/library");
  await page.getByRole("button", { name: "New item" }).click();
  const dialog = page.getByRole("dialog", { name: "New library item" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByLabel("Body").fill("Led a design system used by four product teams.");
  await dialog.getByRole("button", { name: "Create item" }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("link", { name: title }).click();
  await expect(page).toHaveURL(/\/library\/[0-9a-f-]{36}$/);
  return new URL(page.url()).pathname.split("/").pop() as string;
}

/**
 * Sets Say it out loud on or off from its Settings switch. The switch lives
 * on the shared account, so a spec that needs either state sets it first.
 */
export async function setSpeak(page: Page, on: boolean) {
  await page.goto("/settings#speak");
  const toggle = page.getByRole("switch", { name: "Speaking practice" });
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute("aria-checked")) !== String(on)) {
    await toggle.click();
  }
  await expect(toggle).toHaveAttribute("aria-checked", String(on));
  await expect(toggle).toBeEnabled();
}
