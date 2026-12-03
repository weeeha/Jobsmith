import { expect, type Locator } from "@playwright/test";

/**
 * Waits until React has hydrated the element, so an action on it is not lost.
 *
 * A server-rendered page is on screen before its JavaScript runs, and an
 * action that lands in between can be undone by hydration:
 * - a fill: React's `initTextarea` writes the server's text back into
 *   `element.value`, so Save stores the old text and still says "saved";
 * - a click on a link mid-hydration: seen dropped on WebKit, with no
 *   navigation at all.
 *
 * React sets the `__reactFiber$<id>` property on a node in the same call that
 * runs `initTextarea` (`prepareToHydrateHostInstance` in react-dom), so once
 * the property is there, the server value is in and the element is React's.
 */
export async function hydrated(locator: Locator, timeout = 15_000): Promise<void> {
  await locator.waitFor({ timeout });
  await expect
    .poll(() => locator.evaluate((el) => Object.keys(el).some((key) => key.startsWith("__reactFiber$"))), {
      timeout,
      message: "the element was never hydrated by React",
    })
    .toBe(true);
}
