import { expect, test } from "@playwright/test";
import { skipTour } from "../helpers/tour";

// The visit DONE.md describes, read only and at phone width: the Demo button on the
// sign-in page, the board with its seven stages, one job's Overview, then Home.

test("a visitor opens the demo and reads the board, a job's Overview and Home", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Try the demo" }).click();
  await expect(page).toHaveURL(/\/board/, { timeout: 15_000 });
  await skipTour(page);

  const board = page.getByRole("main");
  for (const stage of ["Saved", "Applied", "Recruiter", "Hiring manager", "Portfolio / case", "Panel / final", "Offer"]) {
    await expect(board.getByRole("heading", { name: stage }).first()).toBeAttached();
  }

  // A saved job, the first card on the board, and the emptiest one before its Overview was filled.
  await page.goto("/jobs/quartzline-energy-staff-designer-grid-tools");
  const overview = page.getByRole("region", { name: "Overview" });
  await expect(overview.getByRole("heading", { name: "Posting" })).toBeVisible();
  await expect(overview.getByText("Lead design for alarms, forecasts and the live grid view")).toBeVisible();
  await expect(overview.getByText(/155,000.180,000 USD/)).toBeVisible();
  await expect(overview.getByText("Good match: design system work and shadowing people on shift both carry over.")).toBeVisible();
  await expect(overview.getByText("No posting text saved.")).toHaveCount(0);
  // Nothing runs past the side of a phone screen.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  await page.goto("/");
  await expect(page.getByText(/things? needs? you today/)).toBeVisible();
});

test("a card scrolled under the phone tab bar never takes a tap meant for the bar", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Try the demo" }).click();
  await skipTour(page);

  const bar = page.getByRole("navigation").filter({ has: page.getByRole("link", { name: "Home", exact: true }) }).filter({ visible: true });
  // Put the middle of a company link behind the bar, then ask what a tap there would hit.
  const hit = await bar.evaluate((nav) => {
    const middle = nav.getBoundingClientRect().top + nav.getBoundingClientRect().height / 2;
    const link = [...document.querySelectorAll<HTMLElement>('main a[href^="/companies"]')].find((a) => a.getBoundingClientRect().top > middle)!;
    const box = link.getBoundingClientRect();
    window.scrollBy({ top: box.top + box.height / 2 - middle, behavior: "instant" });
    const now = link.getBoundingClientRect();
    const y = now.top + now.height / 2;
    const top = document.elementFromPoint(now.left + now.width / 2, y);
    return { overlaps: Math.abs(y - middle) < 2, inBar: nav.contains(top) };
  });
  expect(hit).toEqual({ overlaps: true, inBar: true });
});
