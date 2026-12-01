import type { Page } from "@playwright/test";

// Chromium refuses a screenshot taller than 32,767 px. A board that has
// collected every earlier test's jobs (the phone list in particular) can pass
// that, and these shots are evidence for the scans, not assertions, so a page
// over the limit is captured at viewport height instead of failing the test.
const MAX_FULL_PAGE_PX = 30_000;

export async function evidenceShot(page: Page, path: string): Promise<void> {
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.screenshot({ path, fullPage: height <= MAX_FULL_PAGE_PX });
}
