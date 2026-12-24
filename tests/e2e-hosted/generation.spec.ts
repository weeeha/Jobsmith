import { test, expect, type Page } from "@playwright/test";
import { scanForViolations } from "../e2e/axe";
import { northwindResume } from "../helpers/resume-fixtures";
import { completeOnboarding, giveResume, seedJobWithPosting, signUpAndVerify } from "./hosted-account";

// A verified user with a resume and a job with a posting, for each test.
// The fake writer answers at once, so a run can finish before the page shows its
// pending row. Tests that check for "Writing your ..." hold the reply with this line.
const HOLD = "Fake wait: 3000";

async function ready(page: Page, testInfo: Parameters<typeof signUpAndVerify>[1], tag: string, extra: string[] = []) {
  await signUpAndVerify(page, testInfo, `-gen-${tag}`);
  await completeOnboarding(page);
  await giveResume(page, northwindResume());
  return seedJobWithPosting(page, extra);
}

test("a fit brief is written from the Research tab", async ({ page }, testInfo) => {
  const job = await ready(page, testInfo, "brief", [HOLD]);
  await page.goto(`${job}?tab=research`);
  await page.getByRole("button", { name: "Write fit brief" }).click();
  await page.getByRole("button", { name: "Start writing" }).click();
  await expect(page.getByText(/Writing your fit brief/).first()).toBeVisible();
  for (const heading of ["What they need", "Where you match", "Gaps and how to address them", "Angle for the application", "Questions to ask them"]) {
    await expect(page.getByRole("heading", { name: heading })).toBeVisible({ timeout: 30_000 });
  }
});

test("a CV is written, edited, regenerated, and the edit stays in the list", async ({ page }, testInfo) => {
  const job = await ready(page, testInfo, "cv");
  await page.goto(`${job}?tab=documents`);
  await page.getByRole("button", { name: "Write CV" }).click();
  await page.getByLabel("Note (optional)").fill("Lead with the tracking work.");
  await page.getByRole("button", { name: "Start writing" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Version 1" })).toContainText("Generated", { timeout: 30_000 });

  // Edit it in the app, then write again.
  await page.locator("[data-document-edit]").click();
  await page.getByLabel("Markdown", { exact: true }).fill("# My own edit\n\nHand-written.");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  // A different resume line, so the new CV is not identical to the first.
  await giveResume(page, northwindResume().replace("Senior Product Designer, Northwind Traders", "Lead Designer, Lumen Freight"));
  await page.goto(`${job}?tab=documents`);
  await page.getByRole("button", { name: "Write CV" }).click();
  await expect(page.getByText("This adds version 2. Your edits to version 1 stay in the list.")).toBeVisible();
  await page.getByRole("button", { name: "Start writing" }).click();
  await expect(page.getByText("Generated after you edited version 1.").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("link", { name: "Version 1", exact: true })).toBeVisible();
});

test("a long cover letter shows its warning, and a double click makes one run", async ({ page }, testInfo) => {
  const job = await ready(page, testInfo, "letter", ["Fake letter: long"]);
  await page.goto(`${job}?tab=documents`);
  await page.getByRole("button", { name: "Write cover letter" }).click();
  const start = page.getByRole("button", { name: "Start writing" });
  await start.dblclick();
  await expect(page.getByText(/Check: this letter is \d+ words/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("link", { name: /^Version / })).toHaveCount(1);
});

test("a failed run shows its reason and Try again starts a new run", async ({ page }, testInfo) => {
  const job = await ready(page, testInfo, "fail", ["Fake fail: ai_timeout", HOLD]);
  await page.goto(`${job}?tab=documents`);
  await page.getByRole("button", { name: "Write CV" }).click();
  await page.getByRole("button", { name: "Start writing" }).click();
  await expect(page.getByText(/The model took too long to answer/)).toBeVisible({ timeout: 30_000 });
  // The posting still holds the failing line, so a second run fails the same way:
  // what this proves is that Try again starts a run and the row comes back.
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText(/Writing your CV/).first()).toBeVisible();
  await expect(page.getByText(/The model took too long to answer/)).toBeVisible({ timeout: 30_000 });
});

test("the Prep tab writes a question bank for an interview stage", async ({ page }, testInfo) => {
  const job = await ready(page, testInfo, "bank", ["Questions: 12", HOLD]);
  await page.goto(`${job}?tab=prep`);
  const write = page.getByRole("button", { name: /^Write question bank for / }).first();
  await write.click();
  await page.getByRole("button", { name: "Start writing" }).click();
  await expect(page.getByText(/Writing your question bank/).first()).toBeVisible();
  await expect(page.getByText(/Tell me about a project/).first()).toBeVisible({ timeout: 60_000 });
});

test("axe finds nothing on the Research, Documents and Prep tabs, and the keyboard can start a run", async ({ page }, testInfo) => {
  const job = await ready(page, testInfo, "a11y");
  for (const tab of ["research", "documents", "prep"]) {
    await page.goto(`${job}?tab=${tab}`);
    await scanForViolations(page, `generation ${tab}`, testInfo);
  }
  await page.goto(`${job}?tab=documents`);
  await page.getByRole("button", { name: "Write CV" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.goto(`${job}?tab=documents`);
  await page.getByRole("button", { name: "Write CV" }).focus();
  await page.keyboard.press("Enter");
  await page.getByLabel("Note (optional)").focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "Your CV is ready" })).toBeAttached({ timeout: 30_000 });
});
