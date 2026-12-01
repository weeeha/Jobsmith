import type { Page } from "@playwright/test";

// Chromium refuses a screenshot taller than 32,767 device pixels, and the phone
// project renders at a device pixel ratio of 3, so about 11,000 CSS px is
// already too tall. A board that has collected every earlier test's jobs (the
// phone list in particular) can pass that, and these shots are evidence for
// the scans, not assertions, so a page over the limit is captured at viewport
// height instead of failing the test.
const MAX_FULL_PAGE_DEVICE_PX = 30_000;

export async function evidenceShot(page: Page, path: string): Promise<void> {
  const devicePx = await page.evaluate(() => document.documentElement.scrollHeight * window.devicePixelRatio);
  await page.screenshot({ path, fullPage: devicePx <= MAX_FULL_PAGE_DEVICE_PX });
}
