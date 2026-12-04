import { expect, type Locator, type Page, type TestInfo } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { evidenceShot } from "./evidence-shot";

// Lower-cases the label and collapses every run of non-alphanumeric
// characters into a single hyphen, trimming any leading/trailing hyphen, so
// labels like "/setup" and "/ (Home)" become safe, readable filename parts
// ("setup", "home").
function slugify(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Scans the current URL once per color scheme and asserts zero violations.
 * Reloads for each scheme rather than flipping it on the live page, so
 * next-themes resolves "system" from the color scheme the page is actually
 * born with instead of racing its own change listener.
 *
 * Right after the reload for each scheme (before the axe scan itself), saves
 * a full-page screenshot under test-results/screens/ so a human reviewer can
 * see exactly what was scanned, in every project and both color schemes.
 *
 * With `scope`, only that element is scanned and shot. For a list that grows with every spec on
 * the shared account (/companies by the feed projects), where a whole-page scan outran the test
 * timeout; the whole page is scanned elsewhere while it is still short.
 */
export async function scanForViolations(page: Page, label: string, testInfo: TestInfo, { scope }: { scope?: Locator } = {}) {
  const slug = slugify(label);

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await page.reload();
    // A dialog that opens on load fades in; scanning mid-fade reads its text
    // at partial opacity and fails contrast. Wait out the finite animations
    // only, so a spinner's infinite one never blocks the scan. A finite one that
    // never settles (seen on WebKit in CI with the Feed job panel open) held the
    // test until its timeout, so stop waiting after 3 seconds and let the scan
    // say what it sees.
    await page.evaluate(() =>
      Promise.race([
        Promise.all(
          document
            .getAnimations()
            .filter((a) => a.effect?.getComputedTiming().endTime !== Infinity)
            .map((a) => a.finished.catch(() => undefined)),
        ),
        new Promise((resolve) => setTimeout(resolve, 3000)),
      ]),
    );

    const shot = `test-results/screens/${testInfo.project.name}-${slug}-${colorScheme}.png`;
    // Base UI's focus guards around an open dialog take role="button" on WebKit on purpose, so
    // VoiceOver's virtual cursor triggers the focus trap; they are the library's, not app markup.
    const axe = new AxeBuilder({ page }).exclude("[data-base-ui-focus-guard]");
    if (scope) {
      // The reload made a new element, so mark it again for axe's CSS include.
      await scope.evaluate((el) => el.setAttribute("data-axe-scope", ""));
      await scope.screenshot({ path: shot });
      axe.include("[data-axe-scope]");
    } else {
      await evidenceShot(page, shot);
    }
    const results = await axe.analyze();
    for (const violation of results.violations) {
      console.log(`[${label} / ${colorScheme}] ${violation.id} (${violation.impact}): ${violation.help}`);
      for (const node of violation.nodes) {
        console.log(`  target: ${node.target.join(", ")}`);
        console.log(`  summary: ${node.failureSummary}`);
      }
    }

    expect(results.violations, `${label} (${colorScheme}) axe violations`).toEqual([]);
  }
}
