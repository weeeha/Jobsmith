import fs from "node:fs";
import path from "node:path";
import { test, expect, type Page, type TestInfo } from "@playwright/test";
import { login, uniqueName } from "./session";
import { runCli } from "./cli";
import { createToken } from "./token";

// With AI_PROVIDER=fake (playwright.config.ts) the app writes a fit brief
// itself, so no key and no network are involved. Every value is fictional.
const E2E_RESUME = "# Resume\n\nProduct designer with eight years in internal tools and design systems.";

async function ensureResume(page: Page) {
  await page.goto("/settings");
  // Fill until the field holds the text: a fill before hydration can be put back.
  const resume = page.getByLabel("Resume");
  await expect(async () => {
    await resume.fill(E2E_RESUME);
    await expect(resume).toHaveValue(E2E_RESUME, { timeout: 1000 });
  }).toPass({ timeout: 20_000 });
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("region", { name: /^Notifications/ }).getByText("Profile saved.")).toBeVisible();
}

async function addPostedJob(page: Page, company: string, role: string): Promise<string> {
  await page.goto("/board");
  await page.getByRole("button", { name: "Add job" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Add a job" });
  await expect(dialog).toBeVisible();
  await dialog
    .getByLabel("Posting text")
    .fill([`Company: ${company}`, `Role: ${role}`, "Location: Remote", "", "About the job", "We want a designer for internal tools."].join("\n"));
  await dialog.getByRole("button", { name: "Add job" }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("link", { name: `${role} at ${company}` }).filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/jobs\//);
  return new URL(page.url()).pathname.split("/").filter(Boolean).pop()!;
}

async function pushBrief(page: Page, slug: string, testInfo: TestInfo) {
  const origin = new URL(page.url()).origin;
  const token = await createToken(page, uniqueName(testInfo, "CLI"), testInfo);
  const configHome = testInfo.outputPath("cli-config");
  expect((await runCli(["login", "--url", origin], { configHome, input: `${token}\n` })).code).toBe(0);
  const dir = testInfo.outputPath("push");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "nwl-fit-brief.md"), "# Fit brief\n\nFirst version, written by hand.\n");
  expect((await runCli(["push", slug, "--dir", dir, "--prefix", "nwl"], { configHome })).code).toBe(0);
}

test("write a new fit brief in the app with the fake driver and see what changed", async ({ page }, testInfo) => {
  test.slow();
  await login(page);
  await ensureResume(page);
  const company = uniqueName(testInfo, "Northwind Traders");
  const slug = await addPostedJob(page, company, "Design Lead");
  await pushBrief(page, slug, testInfo);

  await page.goto(`/jobs/${slug}?tab=research&doc=job:fit-brief`);
  await page.getByRole("button", { name: /^Refresh / }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Copy refresh prompt" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Paste a new version" })).toBeVisible();
  await dialog.getByRole("button", { name: "Write a new version" }).click();
  await expect(dialog).toBeHidden();

  // The run finishes on the server; the page refreshes itself when it does.
  await expect(page.getByText("What changed in version 2")).toBeAttached({ timeout: 60_000 });
});
