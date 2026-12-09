import { expect, type Page } from "@playwright/test";
import { TOUR_STEPS } from "@/lib/onboarding/tour";

/** The tour is open on its first step. */
export async function expectTourOpen(page: Page) {
  await expect(page.getByRole("dialog", { name: TOUR_STEPS[0]!.title })).toBeVisible();
}

/** Closes the tour from its first step and checks the parameter is gone. */
export async function skipTour(page: Page) {
  await expectTourOpen(page);
  await page.getByRole("button", { name: "Skip tour" }).click();
  await expect(page.getByRole("dialog", { name: TOUR_STEPS[0]!.title })).toBeHidden();
}

/** Walks every step and ends on "Add a job", which opens Add job on the board. */
export async function finishTour(page: Page) {
  await expectTourOpen(page);
  await page.getByRole("button", { name: "Show me around" }).click();
  for (let i = 1; i < TOUR_STEPS.length - 1; i++) {
    await expect(page.getByRole("dialog", { name: TOUR_STEPS[i]!.title })).toBeVisible();
    await page.getByRole("button", { name: "Next" }).click();
  }
  await page.getByRole("button", { name: "Add a job" }).click();
}
