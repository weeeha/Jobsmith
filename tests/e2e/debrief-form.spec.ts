import { test, expect } from "@playwright/test";
import { scanForViolations } from "./axe";
import { scanOpenOverlay } from "./scan-open";
import { debriefJob, fillDoneWhenForm, openQuickForm, scrollsSideways } from "./debrief-setup";

// The quick form, the review page and Apply, with fictional data only.

test("done when: quick-form debrief of a recruiter screen, then Apply", async ({ page }, testInfo) => {
  test.slow();
  const { slug } = await debriefJob(page, testInfo);
  await openQuickForm(page, slug);
  await scanForViolations(page, "debrief quick form", testInfo);
  await fillDoneWhenForm(page);

  // Three asks, the follow-up, the stage notes and the move, all accepted from the form.
  const asked = page.getByRole("region", { name: /^Asked \d/ });
  await expect(asked.getByRole("listitem")).toHaveCount(3);
  await expect(asked.getByText("Not in your bank")).toBeVisible();
  await expect(page.getByText("Send the case study")).toBeVisible();
  await expect(page.getByText("4 of 5, Good").first()).toBeVisible();
  await expect(page.getByText("Move to Hiring manager")).toBeVisible();
  await scanForViolations(page, "debrief review", testInfo);

  await page.getByRole("button", { name: "Apply 6 changes" }).click();
  await expect(page.getByRole("heading", { name: "Applied 6 changes" })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Applied 6 changes" })).toHaveCount(1);
  await expect(page.getByText("Applied", { exact: true }).first()).toBeVisible();

  // The job moved, and the next action is the follow-up.
  await page.goto(`/jobs/${slug}`);
  await expect(page.getByRole("button", { name: "Hiring manager, current" })).toBeVisible();
  await expect(page.getByText("Send the case study")).toBeVisible();

  // Prep tab: the Debriefs row is applied, and the bank has the new question, unfilled.
  await page.goto(`/jobs/${slug}?tab=prep`);
  const block = page.getByRole("region", { name: "Debriefs" });
  await expect(block.getByText(/^Applied/)).toBeVisible();
  await expect(block.getByRole("link", { name: "Open: Recruiter screen" })).toBeVisible();
  await page.getByRole("navigation", { name: "Prep documents" }).getByRole("link", { name: /full answers/ }).first().click();
  await expect(page.getByText(/Asked on/).first()).toBeVisible();
  await expect(page.getByText("What is your notice period?").first()).toBeVisible();
});

test("keyboard only: a accepts, r rejects, e opens Edit, and Apply is in reach", async ({ page }, testInfo) => {
  const { slug } = await debriefJob(page, testInfo);
  await openQuickForm(page, slug);
  await fillDoneWhenForm(page);

  const rows = page.getByRole("region", { name: /^Asked \d/ }).getByRole("listitem");
  await rows.nth(0).focus();
  await page.keyboard.press("r");
  await expect(rows.nth(0).getByRole("button", { name: "Reject" })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("a");
  await expect(rows.nth(0).getByRole("button", { name: "Accept" })).toHaveAttribute("aria-pressed", "true");

  await page.keyboard.press("e");
  const dialog = page.getByRole("dialog", { name: "Edit suggestion" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(rows.nth(0)).toBeFocused();

  // Tab moves on through the row's buttons and reaches Apply without a mouse.
  let reached = false;
  for (let i = 0; i < 60 && !reached; i++) {
    await page.keyboard.press("Tab");
    reached = await page.getByRole("button", { name: /^Apply \d+ change/ }).evaluate((el) => el === document.activeElement);
  }
  expect(reached).toBe(true);
});

test("the quick form, the review page and the apply bar do not scroll sideways", async ({ page }, testInfo) => {
  const { slug } = await debriefJob(page, testInfo);
  await openQuickForm(page, slug);
  expect(await scrollsSideways(page)).toBe(false);
  await fillDoneWhenForm(page);
  expect(await scrollsSideways(page)).toBe(false);
  await expect(page.getByRole("button", { name: "Apply 6 changes" })).toBeInViewport();
});

test("axe: the edit and delete dialogs are clean in light and dark", async ({ page }, testInfo) => {
  const { slug } = await debriefJob(page, testInfo);
  await openQuickForm(page, slug);
  await fillDoneWhenForm(page);

  const openEdit = async () => {
    await page.getByRole("region", { name: /^Asked \d/ }).getByRole("button", { name: "Edit" }).first().click();
    await expect(page.getByRole("dialog", { name: "Edit suggestion" })).toBeVisible();
  };
  await openEdit();
  await scanOpenOverlay(page, "edit suggestion dialog", testInfo, async () => {
    if (!(await page.getByRole("dialog", { name: "Edit suggestion" }).isVisible())) await openEdit();
  });
  await page.keyboard.press("Escape");

  const openDelete = async () => {
    await page.getByRole("button", { name: "Delete this debrief" }).click();
    await expect(page.getByRole("dialog", { name: "Delete this debrief" })).toBeVisible();
  };
  await openDelete();
  await scanOpenOverlay(page, "delete debrief dialog", testInfo, async () => {
    if (!(await page.getByRole("dialog", { name: "Delete this debrief" }).isVisible())) await openDelete();
  });
});
