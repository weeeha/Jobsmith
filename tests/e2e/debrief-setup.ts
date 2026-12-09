import fs from "node:fs";
import path from "node:path";
import { expect, type Page, type TestInfo } from "@playwright/test";
import { runCli } from "./cli";
import { addJobAndOpen, login, uniqueName } from "./session";
import { createToken } from "./token";

export type DebriefJob = { slug: string; configHome: string };

const pad = (n: number) => String(n).padStart(2, "0");

/** A datetime-local value some days from now, read with local getters like the input itself. */
export function localDateTime(daysFromNow: number): string {
  const at = new Date(Date.now() + daysFromNow * 24 * 60 * 60 * 1000);
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}T09:30`;
}

/** A calendar day some days from now, as a date input holds it. */
export function localDay(daysFromNow: number): string {
  return localDateTime(daysFromNow).slice(0, 10);
}

/** Signs the CLI in with a fresh token; returns its config folder. */
export async function cliLogin(page: Page, testInfo: TestInfo): Promise<string> {
  const origin = new URL(page.url()).origin;
  const token = await createToken(page, uniqueName(testInfo, "CLI debrief"), testInfo);
  const configHome = testInfo.outputPath("cli-config-debrief");
  const loggedIn = await runCli(["login", "--url", origin], { configHome, input: `${token}\n` });
  expect(loggedIn.code).toBe(0);
  return configHome;
}

/** Opens a stage's sheet from the stepper. A phone shows only the current stage until All stages opens the list. */
export async function openStage(page: Page, name: RegExp) {
  const allStages = page.getByRole("button", { name: "All stages" });
  if (await allStages.isVisible()) await allStages.click();
  await page.getByRole("button", { name }).locator("visible=true").first().click();
}

/** Schedules the job's Recruiter screen for yesterday through the stage sheet, so it counts as held. */
export async function holdRecruiterScreen(page: Page, slug: string) {
  await page.goto(`/jobs/${slug}`);
  await openStage(page, /^Recruiter screen,? /);
  const sheet = page.getByRole("dialog", { name: "Recruiter screen" });
  await expect(sheet).toBeVisible();
  await sheet.getByLabel("Date and time").fill(localDateTime(-1));
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
}

/** Pushes one debrief file, named for its stage, through the CLI. */
export async function pushDebriefFile(slug: string, configHome: string, testInfo: TestInfo, stage: string, body: string) {
  const dir = testInfo.outputPath(`debrief-${Math.random().toString(36).slice(2, 8)}`);
  fs.mkdirSync(dir, { recursive: true });
  const key = stage.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  fs.writeFileSync(path.join(dir, `nwt-debrief-${key}.md`), `---\nstage: ${stage}\n---\n${body}`);
  const pushed = await runCli(["push", slug, "--dir", dir, "--prefix", "nwt"], { configHome });
  expect(pushed.code, pushed.stderr).toBe(0);
}

/**
 * A fictional job with the prep fixture's answer bank and a Recruiter screen
 * held yesterday: the smallest job a debrief can be written for.
 */
export async function debriefJob(page: Page, testInfo: TestInfo): Promise<DebriefJob> {
  await login(page);
  const slug = await addJobAndOpen(page, uniqueName(testInfo, "Northwind Traders"), "Design Lead");
  const configHome = await cliLogin(page, testInfo);
  const pushed = await runCli(["push", slug, "--dir", "tests/fixtures/prep", "--prefix", "nwt"], { configHome });
  expect(pushed.code, pushed.stderr).toBe(0);
  await holdRecruiterScreen(page, slug);
  return { slug, configHome };
}

/** Opens the quick form from the stage sheet, the way in for an interview that just happened. */
export async function openQuickForm(page: Page, slug: string) {
  await page.goto(`/jobs/${slug}`);
  await openStage(page, /^Recruiter screen,? /);
  const sheet = page.getByRole("dialog", { name: "Recruiter screen" });
  await sheet.getByRole("link", { name: "Debrief this interview" }).click();
  await expect(page).toHaveURL(/\/debrief\/new\?stage=/);
  await expect(page.getByRole("heading", { name: "Debrief: Recruiter screen" })).toBeVisible();
}

/** Picks a bank question by its text and sets how it went. */
export async function pickAsked(page: Page, question: string, outcome: "Held" | "Wobbled" | "Missed") {
  const picker = page.getByLabel("Pick a question from your bank");
  const value = await picker.locator("option", { hasText: question }).first().getAttribute("value");
  await picker.selectOption(value ?? "");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("group", { name: new RegExp(`^How it went: ${question}`) }).getByText(outcome, { exact: true }).click();
}

/** The reference quick form: rating 4, two bank asks, one typed ask, a follow-up and next round. Lands on the review page. */
export async function fillDoneWhenForm(page: Page): Promise<string> {
  await page.getByRole("group", { name: "How it went" }).getByText("Good", { exact: true }).click();
  await pickAsked(page, "Tell me about yourself", "Held");
  await pickAsked(page, "Why Northwind Traders?", "Missed");
  await page.getByRole("button", { name: "Add a question they asked" }).click();
  await page.getByRole("textbox", { name: "What they asked" }).fill("What is your notice period?");
  await page.getByRole("group", { name: "How it went: What is your notice period?" }).getByText("Held", { exact: true }).click();
  await page.getByRole("button", { name: "Add a follow-up" }).click();
  await page.getByLabel("What you promised").fill("Send the case study");
  await page.getByLabel("Due (optional)").fill(localDay(7));
  await page.getByRole("group", { name: "Next steps heard" }).getByText("Next round", { exact: true }).click();
  await page.getByRole("button", { name: "Save debrief" }).click();
  await expect(page).toHaveURL(/\/debrief\/[0-9a-f-]{36}$/);
  return new URL(page.url()).pathname.split("/").pop() ?? "";
}

/** True when the page is wider than the window, so the user has to scroll sideways. */
export async function scrollsSideways(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
}
