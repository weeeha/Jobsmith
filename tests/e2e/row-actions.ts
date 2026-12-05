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

/**
 * The other design rule as a check: a card or list row is one click target.
 * Clicks a point of `row` that holds no control and no text of a link (the
 * stretched title link's ::after, or a plain cell of a table row) and
 * expects the page to land on `url`. Fails when the row has no such point,
 * or when a click there does not open the item.
 */
export async function expectEmptyAreaOpens(page: Page, row: Locator, url: RegExp, where: string): Promise<void> {
  await expect(row, `${where}: row`).toBeVisible();
  // Hover first, so actions that show on hover take the pointer before the
  // point is picked and a click never lands on one of them. A plain mouse
  // move: a Board card lifts on hover, which Playwright's hover waits out.
  await row.scrollIntoViewIfNeeded();
  const box = await row.boundingBox();
  expect(box, `${where}: row box`).not.toBeNull();
  await page.mouse.move(box!.x + 2, box!.y + 2);
  await page.waitForTimeout(250); // The actions' fade (duration-fast).
  const point = await row.evaluate((el) => {
    const CONTROL = "a,button,input,select,textarea,label,summary,[role=menuitem],[role=button]";
    const box = el.getBoundingClientRect();
    const inside = (r: DOMRect, x: number, y: number) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    for (let j = 1; j <= 5; j += 1) {
      for (let i = 1; i <= 15; i += 1) {
        const x = box.left + (box.width * i) / 16;
        const y = box.top + (box.height * j) / 6;
        const hit = document.elementFromPoint(x, y);
        if (!hit || !el.contains(hit)) continue;
        const control = hit.closest(CONTROL);
        // Plain content: a table cell, a meta line, a chip.
        if (control === null) return { x, y };
        // The title link itself: only its ::after, outside the link's own text.
        if (control && el.contains(control) && control.matches("a") && getComputedStyle(control, "::after").position === "absolute") {
          if ([...control.getClientRects()].some((r) => inside(r, x, y))) continue;
          return { x, y };
        }
      }
    }
    return null;
  });
  expect(point, `${where}: a blank point on the row`).not.toBeNull();
  await page.mouse.click(point!.x, point!.y);
  await expect(page, `${where}: a click on the row's empty area opens it`).toHaveURL(url);
}
