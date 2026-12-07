import type { Page } from "@playwright/test";

// Every page this test opens, reloads included, gets the lift elevation (the Feed rows, company
// cards and board cards) as a transparent shadow instead of two blurred ones.
const CSS = ":root { --elevation-lift: 0 0 #0000 !important; --elevation-lift-hover: 0 0 #0000 !important; }";

/**
 * Flattens the lift shadows for the rest of the test, on WebKit only.
 *
 * Why: Playwright's WebKit on Linux (the CI runner's webkit and phone projects) paints in
 * software and repaints the whole list on every frame that changes anything. Each blurred layer
 * of `--elevation-lift`, on every card, costs about 270 ms of that frame, so with a Feed list on
 * screen a frame took about 550 ms on an idle 4-CPU container and 1.5 to 2 seconds in CI traces.
 * Playwright's click waits for two frames with the target in the same place, so a click on the
 * Undo toast waited over 4 seconds and the toast (sonner's 4-second default) was gone first: the
 * "element is not stable", then "detached" failure of feed-page :79 on feed-webkit and feed-phone.
 * The same frames slowed every click and screenshot on /companies and /feed.
 *
 * Measured with the Playwright 1.63 Linux image (run-server in Docker) against this app: worst
 * frame in a dismiss and undo 550 ms with the shadows, 60 ms with these two tokens flattened, and
 * at one CPU the Undo click failed exactly as in CI with them and took 0.3 to 0.5 seconds without.
 * macOS WebKit has no long frames either way (worst 31 ms), so this is the runner's renderer, not
 * the product: no assertion here reads a shadow, and axe ignores them. Focus rings, which are box
 * shadows too, are untouched. Chromium keeps the real shadows, so its evidence screenshots show them.
 */
export async function flattenLiftShadows(page: Page, browserName: string): Promise<void> {
  if (browserName !== "webkit") return;
  await page.addInitScript((css) => {
    const add = () => {
      const style = document.createElement("style");
      style.dataset.e2e = "flatten-lift-shadows";
      style.textContent = css;
      (document.head ?? document.documentElement).append(style);
    };
    if (document.documentElement) add();
    else document.addEventListener("readystatechange", add, { once: true });
  }, CSS);
}
