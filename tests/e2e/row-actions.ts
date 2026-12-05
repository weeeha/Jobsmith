import { expect, type Locator, type Page } from "@playwright/test";

// Row actions show on row hover or focus, not at rest (components/row-actions.tsx),
// so a spec reaches one the way a person does.

/** The row (`group/card`) that owns an action button. */
export function rowOf(button: Locator): Locator {
  return button.locator("xpath=ancestor::*[contains(concat(' ', @class, ' '), ' group/card ')][1]");
}

/**
 * Clicks a row action. With `more` (the row's More button, shown only on
 * touch) and that button showing, it opens the menu and picks `item`;
 * otherwise it hovers the row, which shows the actions, and clicks.
 */
export async function clickRowAction(page: Page, button: Locator, touch?: { more: Locator; item: string }): Promise<void> {
  if (touch && (await touch.more.isVisible())) {
    await touch.more.click();
    await page.getByRole("menuitem", { name: touch.item, exact: true }).click();
    return;
  }
  await rowOf(button).hover();
  await button.click();
}

/**
 * The design rule as a check, for a desktop pointer: every row's actions
 * group is invisible and takes no pointer at rest, and hovering the first
 * row shows its actions. A row that renders its actions always on, or that
 * lost the hover hook, fails here. On touch it checks nothing, since a
 * single action stays visible there by design.
 */
export async function expectRowActionsAtRest(page: Page, where: string): Promise<number> {
  if (await page.evaluate(() => matchMedia("(pointer: coarse)").matches)) return 0;
  await page.mouse.move(0, 0);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const groups = page.locator('[role="group"][aria-label^="Actions for "]');
  // Wait out the fade (duration-fast) before reading.
  await expect
    .poll(
      () =>
        groups.evaluateAll((els) =>
          els
            .map((el) => ({ label: el.getAttribute("aria-label"), style: getComputedStyle(el) }))
            .filter(({ style }) => style.display !== "none" && (style.opacity !== "0" || style.pointerEvents !== "none"))
            .map(({ label }) => label),
        ),
      { message: `${where}: row actions shown at rest` },
    )
    .toEqual([]);
  const count = await groups.count();
  if (count > 0) {
    const first = groups.first();
    await rowOf(first).hover();
    await expect.poll(() => first.evaluate((el) => getComputedStyle(el).opacity), { message: `${where}: row actions shown on hover` }).toBe("1");
    await page.mouse.move(0, 0);
  }
  return count;
}
