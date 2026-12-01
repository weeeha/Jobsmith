import { test, expect, type Locator, type Page } from "@playwright/test";
import { scanForViolations } from "./axe";
import { runCli } from "./cli";
import { addJobAndOpen, login, uniqueName } from "./session";
import { stubSpeech } from "./stub-speech";
import { createToken } from "./token";

// Every dialog: opened from the keyboard, focus kept inside while Tab and
// Shift+Tab cycle, Escape closes it, and focus goes back to what opened it.

async function insideDialog(page: Page, dialog: Locator): Promise<boolean> {
  // Base UI's focus guards sit at both ends of the dialog and hand focus on
  // to the far end in their own focus handler, so the guard itself can be
  // the active element for a moment. Poll until focus has settled.
  try {
    await expect.poll(() => dialog.evaluate((el) => el.contains(document.activeElement)), { timeout: 2_000 }).toBe(true);
    return true;
  } catch {
    return false;
  }
}

/** Opens `dialogName` with `open`, runs the trap, closes with Escape, and returns to `returnTo`. */
async function exerciseDialog(page: Page, dialogName: string, open: () => Promise<void>, returnTo: Locator) {
  await open();
  const dialog = page.getByRole("dialog", { name: dialogName });
  await expect(dialog, `${dialogName} opens from the keyboard`).toBeVisible();
  expect(await insideDialog(page, dialog), `${dialogName}: focus starts inside`).toBe(true);
  for (let i = 0; i < 14; i += 1) {
    await page.keyboard.press("Tab");
    expect(await insideDialog(page, dialog), `${dialogName}: Tab ${i + 1} left the dialog`).toBe(true);
  }
  for (let i = 0; i < 14; i += 1) {
    await page.keyboard.press("Shift+Tab");
    expect(await insideDialog(page, dialog), `${dialogName}: Shift+Tab ${i + 1} left the dialog`).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(dialog, `${dialogName} closes on Escape`).toBeHidden();
  await expect(returnTo, `${dialogName} returns focus to its trigger`).toBeFocused();
}

async function pressOn(locator: Locator, key = "Enter") {
  await locator.focus();
  await locator.press(key);
}

test("every dialog opens from the keyboard, traps focus, closes on Escape and returns focus to its trigger", async ({ page }, testInfo) => {
  test.slow();
  test.skip(testInfo.project.name === "phone", "the board and its c key are the desktop layout");
  await login(page);

  // Add job
  const addJob = page.getByRole("button", { name: "Add job" });
  await exerciseDialog(page, "Add a job", () => pressOn(addJob), addJob);

  const company = uniqueName(testInfo, "Meridian Works");
  const role = "Design Lead";
  const slug = await addJobAndOpen(page, company, role);

  // Edit details, from the Job actions menu
  const jobActions = page.getByRole("button", { name: "Job actions" });
  await exerciseDialog(
    page,
    "Edit details",
    async () => {
      await pressOn(jobActions);
      await expect(page.getByRole("menu")).toBeVisible();
      await page.getByRole("menuitem", { name: "Edit details" }).focus();
      await page.keyboard.press("Enter");
    },
    jobActions,
  );

  // Edit stages and Edit company, on the overview
  const editStages = page.getByRole("button", { name: "Edit stages" });
  await exerciseDialog(page, "Edit stages", () => pressOn(editStages), editStages);
  const editCompany = page.getByRole("button", { name: "Edit company" });
  await exerciseDialog(page, "Edit company", () => pressOn(editCompany), editCompany);

  // Person, on the People tab
  await page.goto(`/jobs/${slug}?tab=people`);
  const addPerson = page.getByRole("button", { name: "Add person" });
  await exerciseDialog(page, "Add a person", () => pressOn(addPerson), addPerson);

  // Paste, then Mark sent, on the Documents tab
  await page.goto(`/jobs/${slug}?tab=documents`);
  const paste = page.getByRole("button", { name: "Paste markdown" });
  await exerciseDialog(page, "Paste markdown", () => pressOn(paste), paste);

  const title = uniqueName(testInfo, "CV");
  await paste.click();
  const pasteDialog = page.getByRole("dialog", { name: "Paste markdown" });
  await pasteDialog.getByLabel("Title").fill(title);
  await pasteDialog.getByLabel("Markdown").fill(`# ${title}\n\nLed a design system used by four product teams.`);
  await pasteDialog.getByRole("button", { name: "Save" }).click();
  await expect(pasteDialog).toBeHidden();
  const markSent = page.getByRole("button", { name: `Mark version 1 of ${title} as sent` });
  await expect(markSent).toBeVisible();
  // By design (mark-sent-dialog.tsx finalFocus) focus returns to the
  // document's Edit button, because marking as sent removes the trigger.
  await exerciseDialog(page, "Mark as sent", () => pressOn(markSent), page.getByRole("button", { name: `Edit ${title}` }));

  // Close job, from the board with the c key
  await page.goto("/board");
  const card = page.getByRole("link", { name: `${role} at ${company}` });
  await exerciseDialog(
    page,
    "Close this job",
    async () => {
      await card.focus();
      await page.keyboard.press("c");
    },
    card,
  );

  // New library item
  await page.goto("/library");
  const newItem = page.getByRole("button", { name: "New item" });
  await exerciseDialog(page, "New library item", () => pressOn(newItem), newItem);

  // Create a token
  await page.goto("/settings");
  const createToken_ = page.getByRole("button", { name: "Create token" });
  await exerciseDialog(page, "Create a token", () => pressOn(createToken_), createToken_);
});

test("Drill and Quick-fire are keyboard-operable", async ({ page }, testInfo) => {
  test.slow();
  await login(page);
  await stubSpeech(page);
  const slug = await addJobAndOpen(page, uniqueName(testInfo, "Northwind Traders"), "Design Lead");
  const origin = new URL(page.url()).origin;
  const token = await createToken(page, uniqueName(testInfo, "CLI"), testInfo);
  const configHome = testInfo.outputPath("cli-config");
  expect((await runCli(["login", "--url", origin], { configHome, input: `${token}\n` })).code).toBe(0);
  const pushed = await runCli(["push", slug, "--dir", "tests/fixtures/prep", "--prefix", "nwt"], { configHome });
  expect(pushed.code, pushed.stderr).toBe(0);

  await test.step("Drill: Enter starts, Space ends the gap, a digit marks", async () => {
    await page.goto(`/jobs/${slug}/drill?doc=job%3Aanswers-full&n=2`);
    await page.getByRole("button", { name: "Start drill" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("timer")).toBeVisible();
    await page.keyboard.press("Space");
    await expect(page.getByRole("group", { name: "Mark this answer" })).toBeVisible();
    await page.keyboard.press("3");
    await expect(page.getByText("Question 2 of 2")).toBeVisible();
    await expect(page.getByRole("timer")).toBeVisible();
    await page.keyboard.press("Space");
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("list", { name: "Marks given" })).toBeVisible();
  });

  await test.step("Quick-fire: the Next question button is reached and pressed with the keyboard", async () => {
    await page.goto(`/jobs/${slug}/quick-fire?doc=job%3Aanswers-full`);
    const progress = page.getByText(/^Question 1 of \d+$/);
    await expect(progress).toBeVisible();
    const total = Number((await progress.innerText()).match(/of (\d+)/)![1]);
    for (let position = 1; position <= total; position += 1) {
      await expect(page.getByText("Spine", { exact: true })).toBeVisible({ timeout: 15_000 });
      const next = page.getByRole("button", { name: "Next question" });
      await next.focus();
      await page.keyboard.press("Enter");
    }
    await expect(page.getByRole("heading", { name: "This round" })).toBeVisible();
  });
});

test.skip("compare and the pack switch are keyboard-operable", () => {
  // No /compare route and no role pack switch in this build (apply-research and milestone 34 not merged).
});

test("phone layout at 390 px has no axe violations on the board and a job page", async ({ page, browserName }, testInfo) => {
  test.slow();
  await login(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const slug = await addJobAndOpen(page, uniqueName(testInfo, "Quayside Labs"), "Design Lead");
  await page.goto("/board");
  await scanForViolations(page, `${browserName} 390 board`, testInfo);
  await page.goto(`/jobs/${slug}`);
  await scanForViolations(page, `${browserName} 390 job page`, testInfo);
});
