import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { test, expect, type Page } from "./settled";
import { EMAIL } from "./account";
import { runCli } from "./cli";
import { clearStrengthsData, readOwnerProfile, writeOwnerProfile, type OwnerProfile } from "./db";
import { login, uniqueName } from "./session";
import { createToken } from "./token";
import { DEMO_RESUME_MD } from "@/lib/demo/me-resume";
import { demoProfileValues } from "@/lib/demo/profile-values";
import { clickRowAction } from "./row-actions";

// The Me page on the shared account. Each test starts from a profile it writes itself (behind
// the app's back, tests/e2e/db.ts), and the account's own Me document and resume come back
// afterwards. The specs run after every other group, one engine at a time (playwright.config.ts),
// because they own the account's profile while they run. Every value here is fictional.
test.describe.configure({ mode: "serial" });

const DEMO = demoProfileValues(new Date("2026-12-01T12:00:00Z"));
let original: OwnerProfile | null = null;

test.beforeAll(async () => {
  original = await readOwnerProfile(EMAIL);
});
test.afterAll(async () => {
  if (original) await writeOwnerProfile(EMAIL, original);
});

/** The demo person: the Me document and resume a demo account starts with. */
const asDemoPerson = () => writeOwnerProfile(EMAIL, { me: DEMO.me, resumeMd: DEMO.resumeMd });
/** A new account: nothing written and no resume saved. */
const asNewAccount = () => writeOwnerProfile(EMAIL, { me: {}, resumeMd: null });

/** Adds a job that carries posting text, from the Board's Add job dialog. */
async function addJobWithPosting(page: Page, company: string, posting: string) {
  await page.goto("/board");
  await page.getByRole("button", { name: "Add job" }).click();
  const dialog = page.getByRole("dialog", { name: "Add a job" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Company").fill(company);
  await dialog.getByLabel("Role").fill("Me Spec Designer");
  await dialog.getByLabel("Posting text").fill(posting);
  await dialog.getByRole("button", { name: "Add job" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("link", { name: `Me Spec Designer at ${company}` })).toBeVisible();
}

const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

test("the demo person's profile renders on all three tabs", async ({ page }, testInfo) => {
  await login(page);
  await asDemoPerson();
  await addJobWithPosting(page, uniqueName(testInfo, "Postwell"), "We design in Figma and prototype every flow. Prototyping is daily work here.");

  await page.goto("/me");
  await expect(page.getByRole("heading", { level: 1, name: "Lena Hartmann" })).toBeVisible();
  await expect(page.getByText("Lisbon, Portugal")).toBeVisible();
  await expect(page.getByRole("link", { name: "Portfolio", exact: true })).toHaveAttribute("href", "https://lena-hartmann.example/work");
  await expect(region(page, "About").getByText("I design booking and scheduling flows for health apps")).toBeVisible();
  const experience = region(page, "Experience");
  await expect(experience.getByRole("heading", { level: 3 })).toHaveCount(3);
  await expect(experience.getByText("Fernhill Health")).toBeVisible();
  await expect(experience.getByText("Quayside Bank")).toBeVisible();
  await expect(experience.getByText("Atelier Norte")).toBeVisible();
  await expect(region(page, "Education").getByText("Coastline Institute of Design")).toBeVisible();
  await expect(page.getByRole("tab", { name: /^Profile/ })).toHaveAttribute("aria-selected", "true");

  await page.getByRole("tab", { name: /^Skills/ }).click();
  await expect(page).toHaveURL(/\/me\?tab=skills$/);
  const groups = region(page, "Skills in groups");
  await expect(groups.getByRole("heading", { level: 3, name: /^Craft/ })).toBeVisible();
  await expect(groups.getByRole("heading", { level: 3, name: /^Tools/ })).toBeVisible();
  await expect(groups.getByText("Figma", { exact: true })).toBeVisible();
  await expect(groups.getByText("Usability testing", { exact: true })).toBeVisible();

  await page.getByRole("tab", { name: /^Strengths and gaps/ }).click();
  await expect(page).toHaveURL(/\/me\?tab=gaps$/);
  await expect(region(page, "Which prep sections are shakiest")).toBeVisible();
  const postings = region(page, "How often saved postings ask for your skills");
  await expect(postings.getByRole("rowheader", { name: "Figma", exact: true })).toBeVisible();
  await expect(region(page, "Gaps fit scoring found in your last 5 scored jobs")).toBeVisible();
});

test("an About edit survives a reload", async ({ page }, testInfo) => {
  await login(page);
  await asDemoPerson();
  const about = `I look after the shared component library. Edit ${uniqueName(testInfo, "run")}.`;

  await page.goto("/me");
  await region(page, "About").getByRole("button", { name: "Edit About" }).click();
  const field = page.getByRole("textbox", { name: "About" });
  await field.fill(about);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(region(page, "About").getByText(about)).toBeVisible();
  await expect(page.getByRole("textbox", { name: "About" })).toHaveCount(0);

  await page.reload();
  await expect(region(page, "About").getByText(about)).toBeVisible();
});

test("adding a role and removing it survives a reload", async ({ page }, testInfo) => {
  await login(page);
  await asDemoPerson();
  const title = uniqueName(testInfo, "Design Ops Lead");
  const company = "Harbourlight Studio";

  await page.goto("/me");
  const experience = region(page, "Experience");
  await expect(experience.getByRole("heading", { level: 3 })).toHaveCount(3);
  await experience.getByRole("button", { name: "Add role" }).click();
  await page.getByLabel("Role", { exact: true }).fill(title);
  await page.getByLabel("Company", { exact: true }).fill(company);
  await page.getByLabel("Start", { exact: true }).fill("2025-01");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(experience.getByRole("heading", { level: 3, name: title })).toBeVisible();
  await expect(experience.getByRole("heading", { level: 3 })).toHaveCount(4);

  await page.reload();
  await expect(region(page, "Experience").getByRole("heading", { level: 3, name: title })).toBeVisible();

  await clickRowAction(page, region(page, "Experience").getByRole("button", { name: `Remove ${title} at ${company}` }), {
    more: region(page, "Experience").getByRole("button", { name: `More actions for ${title} at ${company}` }),
    item: "Remove",
  });
  await expect(region(page, "Experience").getByRole("heading", { level: 3, name: title })).toHaveCount(0);
  await expect(region(page, "Experience").getByRole("heading", { level: 3 })).toHaveCount(3);

  await page.reload();
  await expect(region(page, "Experience").getByRole("heading", { level: 3 })).toHaveCount(3);
  await expect(page.getByText(title)).toHaveCount(0);
});

test("adding a skill shows it in the postings block", async ({ page }, testInfo) => {
  await login(page);
  await asDemoPerson();
  // A made-up word, so no other job's posting names it.
  const skill = `Glazeology${Math.random().toString(36).slice(2, 8)}`;
  await addJobWithPosting(page, uniqueName(testInfo, "Kilnworks"), `Looking for someone strong in ${skill} and clear writing.`);

  await page.goto("/me?tab=gaps");
  await expect(region(page, "How often saved postings ask for your skills")).toBeVisible();
  await expect(page.getByText(skill)).toHaveCount(0);

  await page.goto("/me?tab=skills");
  await page.getByRole("textbox", { name: "Add a skill to Craft" }).fill(skill);
  await page.getByRole("button", { name: "Add skill to Craft" }).click();
  await expect(region(page, "Skills in groups").getByText(skill, { exact: true })).toBeVisible();

  await page.goto("/me?tab=gaps");
  const postings = region(page, "How often saved postings ask for your skills");
  const row = postings.getByRole("row").filter({ has: page.getByRole("rowheader", { name: skill, exact: true }) });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(/[1-9]\d* of \d+/);
});

test("Fill from resume proposes sections and Accept keeps one", async ({ page }) => {
  await login(page);
  // A new account's Me page with the demo resume saved; the fake driver reads it with the headings reader.
  await writeOwnerProfile(EMAIL, { me: {}, resumeMd: DEMO_RESUME_MD });

  await page.goto("/me");
  await expect(page.getByRole("heading", { name: "Fill your profile from your resume" })).toBeVisible();
  await page.getByRole("button", { name: "Fill from resume" }).click();
  await expect(page.getByRole("heading", { name: "Proposed from your resume" })).toBeVisible();
  const banner = page.locator('[data-slot="me-fill-banner"]');
  await expect(banner.getByText("4 sections left to check.")).toBeVisible();

  const experience = region(page, "Experience");
  await expect(experience.getByText("Fernhill Health")).toBeVisible();
  await expect(experience.getByText("Not checked yet")).toBeVisible();

  const about = region(page, "About");
  await about.getByRole("button", { name: "Accept", exact: true }).click();
  await expect(about.getByText("Accepted", { exact: true })).toBeVisible();
  await expect(banner.getByText("3 sections left to check.")).toBeVisible();
  // Nothing else was kept.
  await experience.getByRole("button", { name: "Skip" }).click();
  await expect(experience.getByText("Skipped", { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: "Proposed from your resume" })).toHaveCount(0);
  await expect(region(page, "About").getByText("I design booking and scheduling flows for health apps")).toBeVisible();
  await expect(region(page, "Experience").getByText("Each role with its company, dates and a few lines on what you did.")).toBeVisible();
  await expect(region(page, "Education").getByRole("button", { name: "Add education" })).toBeVisible();
});

test("Drill this section opens a drill of that section", async ({ page, isMobile }, testInfo) => {
  test.slow();
  await login(page);
  await asDemoPerson();
  // Only this test's marks may exist while the table is read: earlier specs' marks are cleared first, and
  // cleared again at the end, so the section is in the top two whatever ran before and leaves nothing behind.
  await clearStrengthsData(EMAIL);
  const section = `Zone${Math.random().toString(36).slice(2, 8)}`;
  const origin = new URL(page.url()).origin;
  const token = await createToken(page, uniqueName(testInfo, "CLI"), testInfo);
  const configHome = testInfo.outputPath("cli-config");
  const loggedIn = await runCli(["login", "--url", origin], { configHome, input: `${token}\n` });
  expect(loggedIn.code).toBe(0);

  const dir = testInfo.outputPath("me-bank");
  await mkdir(dir, { recursive: true });
  const questions = [`Describe the ${section} handoff`, `Explain the ${section} trade-off`];
  const body = questions.map((q, i) => `### ${i + 1}. "${q}"\n\n**Say:** A short answer about ${section} ${i + 1}.\n\n**Spine:** Context, then choice.\n`).join("\n");
  await writeFile(path.join(dir, "me-answers-full.md"), `# Me bank\n\n## ${section}\n\n${body}`);

  const company = uniqueName(testInfo, "Drillworks");
  await addJobWithPosting(page, company, "A posting for the drill spec.");
  await page.getByRole("link", { name: `Me Spec Designer at ${company}` }).click();
  await expect(page).toHaveURL(/\/jobs\//);
  const slug = new URL(page.url()).pathname.split("/").filter(Boolean).pop() ?? "";
  const pushed = await runCli(["push", slug, "--dir", dir, "--prefix", "me"], { configHome });
  expect(pushed.code, pushed.stderr).toBe(0);

  try {
    await markShaky(page, slug, questions);

    // No hard goto after the marks: the Prep hub keeps router requests open, so reach Me by clicking.
    if (isMobile) {
      await page.getByRole("navigation", { name: "Primary" }).getByRole("button", { name: "More" }).click();
      await page.getByRole("dialog", { name: "More" }).getByRole("link", { name: "Me", exact: true }).click();
    } else {
      await page.getByRole("link", { name: "Me", exact: true }).click();
    }
    await expect(page).toHaveURL(/\/me(\?|$)/);
    await page.getByRole("tab", { name: "Strengths and gaps" }).click();
    await expect(page).toHaveURL(/\/me\?tab=gaps/);
    const drill = page.getByRole("link", { name: `Drill this section, ${section}` });
    await expect(drill).toBeVisible();
    await drill.click();
    await expect(page).toHaveURL(new RegExp(`/jobs/${slug}/drill\\?.*section=${section}`));
    await expect(page.getByRole("heading", { level: 1, name: "Drill" })).toBeVisible();
    await expect(page.getByText("2 questions.")).toBeVisible();
  } finally {
    await clearStrengthsData(EMAIL);
  }
});

/** Marks each question Shaky on one visit to the job's Prep hub (both rows are on it). */
async function markShaky(page: Page, slug: string, questions: string[]) {
  await page.goto(`/jobs/${slug}?tab=prep`);
  for (const question of questions) {
    const row = page.getByRole("listitem").filter({ hasText: question });
    await row.getByText("Mark", { exact: true }).click();
    await row.getByRole("button", { name: "Shaky", exact: true }).click();
    await expect(row.getByRole("button", { name: "Shaky", exact: true })).toHaveAttribute("aria-pressed", "true");
  }
}

test("at 375 every button and link on the Skills tab has a hit area of at least 24 by 24", async ({ page }) => {
  await login(page);
  await asDemoPerson();
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/me?tab=skills");
  await expect(region(page, "Skills in groups").getByRole("button", { name: /^Remove .* from / }).first()).toBeVisible();
  // The remove buttons are 20px with an ::after that reaches further, which boundingBox cannot see, so
  // probe with elementFromPoint at the corners of a 24px square centred on each control.
  const small = await page.evaluate(() => {
    const failures: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("main button, main a[href]")) {
      let r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === "hidden") continue;
      if (r.width >= 24 && r.height >= 24) continue;
      // elementFromPoint is null below the fold, so bring the control on screen first. A null still fails.
      el.scrollIntoView({ block: "center" });
      r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const hits = [[-11, -11], [11, -11], [-11, 11], [11, 11]].every(([dx, dy]) => {
        const hit = document.elementFromPoint(cx + dx, cy + dy);
        return hit !== null && (hit === el || el.contains(hit));
      });
      if (!hits) failures.push(`${el.getAttribute("aria-label") ?? el.textContent} (${Math.round(r.width)}x${Math.round(r.height)})`);
    }
    return failures;
  });
  expect(small, "controls under 24x24 without a 24x24 hit area").toEqual([]);
});

test("a new account shows the empty states and each action opens its form", async ({ page }) => {
  await login(page);
  await asNewAccount();
  // Nothing marked and nothing scored, so all three blocks of Strengths and gaps are empty.
  await clearStrengthsData(EMAIL);

  await page.goto("/me");
  await expect(page.getByRole("heading", { name: "Fill your profile from your resume" })).toBeVisible();
  // With no resume saved, Fill from resume says so and sends nothing.
  await page.getByRole("button", { name: "Fill from resume" }).click();
  await expect(page.getByText("Save a resume in Settings first.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Open Settings" })).toHaveAttribute("href", "/settings");

  await expect(page.getByText("No location or links yet.")).toBeVisible();
  await page.getByRole("button", { name: "Add location and links" }).click();
  await expect(page.getByLabel("Location", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByLabel("Location", { exact: true })).toHaveCount(0);

  await region(page, "About").getByRole("button", { name: "Write About" }).click();
  await expect(page.getByRole("textbox", { name: "About" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();

  await region(page, "Experience").getByRole("button", { name: "Add role" }).click();
  await expect(page.getByLabel("Company", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();

  await region(page, "Education").getByRole("button", { name: "Add education" }).click();
  await expect(page.getByLabel("School", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();

  // Skills open the Skills tab, where a group is added, and the postings block says it has no skills to count.
  await region(page, "Skills").getByRole("link", { name: "Add skills" }).click();
  await expect(page).toHaveURL(/\/me\?tab=skills$/);
  await page.getByRole("button", { name: "Add group" }).click();
  await expect(page.getByLabel("Group name", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();

  await page.goto("/me?tab=gaps");
  const prep = region(page, "Which prep sections are shakiest");
  await expect(prep.getByText("No prep marks yet.")).toBeVisible();
  await expect(prep.getByRole("link", { name: "Open Library" })).toHaveAttribute("href", "/library");
  const postings = region(page, "How often saved postings ask for your skills");
  await expect(postings.getByText("No skills listed yet.")).toBeVisible();
  await expect(postings.getByRole("link", { name: "Add skills" })).toHaveAttribute("href", "/me?tab=skills");
  const fit = region(page, "Gaps fit scoring found in your last 5 scored jobs");
  await expect(fit.getByText("No scored jobs yet.")).toBeVisible();
  await expect(fit.getByRole("link", { name: "Open Board" })).toHaveAttribute("href", "/board");
});

test("at 375 a 60-character link and company name do not scroll the page sideways", async ({ page }) => {
  await login(page);
  const long = "L".repeat(60);
  await writeOwnerProfile(EMAIL, {
    me: {
      ...DEMO.me,
      links: [{ id: "l1", label: long, url: `https://lena-hartmann.example/${"case-study-".repeat(8)}end` }],
      experience: [
        { id: "r1", role: "Senior Product Designer", company: long, start: "2022-03", end: null, points: [`Worked on ${"x".repeat(60)}`] },
      ],
    },
    resumeMd: DEMO.resumeMd,
  });

  await page.setViewportSize({ width: 375, height: 812 });
  for (const tab of ["profile", "skills", "gaps"]) {
    await page.goto(`/me?tab=${tab}`);
    await expect(page.getByRole("heading", { level: 1, name: "Lena Hartmann" })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `/me?tab=${tab} is wider than the viewport`).toBeLessThanOrEqual(0);
  }
  await page.goto("/me");
  await expect(page.getByRole("link", { name: long })).toBeVisible();
  await expect(region(page, "Experience").getByText(long)).toBeVisible();
});
