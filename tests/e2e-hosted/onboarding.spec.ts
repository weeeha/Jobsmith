import { test, expect, type Page } from "@playwright/test";
import { scanForViolations } from "../e2e/axe";
import {
  buildDocx,
  buildResumePdf,
  buildScannedPdf,
  northwindResume,
} from "../helpers/resume-fixtures";
import { hydrated } from "../helpers/hydrated";
import { query, signUpAndVerify } from "./hosted-account";
import { finishTour, skipTour } from "../helpers/tour";

const PASTE = "Paste your resume";
const SCANNED_MESSAGE = "This PDF has no text we can read. Paste your resume instead.";

type Fixture = { name: string; file: string; mimeType: string; bytes: () => Buffer };
const FIXTURES: Fixture[] = [
  { name: "pdf", file: "resume.pdf", mimeType: "application/pdf", bytes: () => Buffer.from(buildResumePdf()) },
  {
    name: "docx",
    file: "resume.docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    bytes: () => Buffer.from(buildDocx(northwindResume())),
  },
  { name: "markdown", file: "resume.md", mimeType: "text/markdown", bytes: () => Buffer.from(northwindResume()) },
];

async function saveAndLand(page: Page) {
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page).toHaveURL(/\/board\?tour=1$/);
  await finishTour(page);
  await expect(page.getByRole("dialog", { name: "Add a job" })).toBeVisible();
}

for (const fixture of FIXTURES) {
  test(`a ${fixture.name} resume becomes a saved profile`, async ({ page }, testInfo) => {
    const email = await signUpAndVerify(page, testInfo, `-${fixture.name}`);
    await page.getByTestId("resume-file").setInputFiles({
      name: fixture.file,
      mimeType: fixture.mimeType,
      buffer: fixture.bytes(),
    });
    await expect(page).toHaveURL(/\/welcome\?draft=/);
    await expect(page.getByLabel("Headline")).not.toHaveValue("");
    await expect(page.getByRole("button", { name: /^Remove / }).first()).toBeVisible();
    await saveAndLand(page);

    await page.goto("/settings");
    await expect(page.getByLabel("Resume", { exact: true })).toHaveValue(/Riley Example/);
    // Saving cleared this account's draft text.
    const rows = await query<{ n: string }>(
      `select count(*) as n from generation g join "user" u on u.id = g.user_id
       where u.email = $1 and g.task = 'extract_resume' and g.output is not null`,
      [email],
    );
    expect(Number(rows[0].n)).toBe(0);
  });
}

test("a scanned PDF asks for pasted text, and pasting then saving works", async ({ page }, testInfo) => {
  await signUpAndVerify(page, testInfo, "-scan");
  await page.getByTestId("resume-file").setInputFiles({
    name: "scan.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(buildScannedPdf()),
  });
  await expect(page.getByText(SCANNED_MESSAGE)).toBeVisible();
  await expect(page.getByLabel(PASTE)).toBeFocused();
  await page.getByLabel(PASTE).fill(northwindResume());
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/welcome\?draft=/);
  await saveAndLand(page);
});

test("when the model fails the page says so and the parsed text still saves", async ({ page }, testInfo) => {
  await signUpAndVerify(page, testInfo, "-fail");
  await page.getByLabel(PASTE).fill(`${northwindResume()}\nResume fail\n`);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/welcome\?draft=/);
  await expect(page.getByText(/could not clean the text up/)).toBeVisible();
  await expect(page.getByLabel("Resume", { exact: true })).toHaveValue(/Riley Example/);
  await saveAndLand(page);
});

test("skipping both steps lands on the board with the tour, and the welcome page is not forced again", async ({ page }, testInfo) => {
  await signUpAndVerify(page, testInfo, "-skip");
  await page.getByRole("link", { name: "Skip for now" }).click();
  await expect(page).toHaveURL(/\/welcome\?step=jobs$/);
  await page.getByRole("button", { name: "Skip for now" }).click();
  await expect(page).toHaveURL(/\/board\?tour=1$/);
  await skipTour(page);
  await expect(page).toHaveURL(/\/board$/);
  await page.reload();
  await expect(page).toHaveURL(/\/board$/);
});

test("axe finds nothing on the first and the review step, and the keyboard reaches Save profile", async ({ page }, testInfo) => {
  await signUpAndVerify(page, testInfo, "-a11y");
  await scanForViolations(page, "welcome step 1", testInfo);

  // Keyboard only: Choose a file opens the chooser, then Tab to Save profile.
  // Enter on the server-rendered button before React attaches its click
  // handler does nothing, so wait for hydration first.
  const choose = page.getByRole("button", { name: "Choose a file" });
  await hydrated(choose);
  await choose.focus();
  const chooser = page.waitForEvent("filechooser");
  await page.keyboard.press("Enter");
  (await chooser).setFiles({ name: "resume.md", mimeType: "text/markdown", buffer: Buffer.from(northwindResume()) });
  await expect(page).toHaveURL(/\/welcome\?draft=/);
  await scanForViolations(page, "welcome step 3", testInfo);

  await page.getByLabel("Headline").focus();
  for (let i = 0; i < 40; i += 1) {
    if (await page.getByRole("button", { name: "Save profile" }).evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press("Tab");
  }
  await expect(page.getByRole("button", { name: "Save profile" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/board\?tour=1$/);
});

test("with no resume, the jobs step saves titles, levels, locations and work modes", async ({ page }, testInfo) => {
  await signUpAndVerify(page, testInfo, "-jobs");
  await page.getByRole("link", { name: "Skip for now" }).click();
  await expect(page.getByRole("heading", { name: "What jobs are you after?" })).toBeVisible();
  await scanForViolations(page, "welcome jobs step", testInfo);
  await page.getByLabel("Job titles").fill("Product Designer");
  await page.getByLabel("Job titles").press("Enter");
  await page.getByRole("group", { name: "Seniority" }).getByRole("button").first().click();
  await page.getByLabel("Locations").fill("Toronto");
  await page.getByLabel("Locations").press("Enter");
  await page.getByRole("button", { name: "Remote" }).click();
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page).toHaveURL(/\/board\?tour=1$/);
  await skipTour(page);

  await page.goto("/preferences");
  await expect(page.getByRole("button", { name: /Remove Product Designer/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Remove Toronto/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Remote", pressed: true })).toBeVisible();
});
