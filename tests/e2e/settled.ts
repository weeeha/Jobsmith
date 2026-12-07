import { test as base, expect } from "@playwright/test";
import { trackRouterRequests } from "./router-requests";

export * from "@playwright/test";

/**
 * `test` whose `page.goto` first waits for the page's in-flight router
 * requests to finish (see router-requests.ts for which ones count).
 *
 * Why: many Prep actions end with `router.refresh()`. When a spec calls
 * `page.goto` while that refresh or action is still loading, the browser
 * aborts the fetch, and Next.js answers a failed router fetch with a full
 * navigation to the URL it was fetching. WebKit can abort before `pagehide`,
 * so that navigation lands and Playwright reports "interrupted by another
 * navigation". A person clicking an in-app link never hits this: those
 * navigations are client-side and do not abort the refresh.
 */
export const test = base.extend({
  page: async ({ page }, provide) => {
    const open = trackRouterRequests(page);
    const goto = page.goto.bind(page);
    page.goto = async (url, options) => {
      // Polls the list rather than its size, so a timeout names the requests still open.
      await expect.poll(open, { timeout: 15_000, intervals: [100], message: "router requests still loading" }).toEqual([]);
      return goto(url, options);
    };
    await provide(page);
  },
});
