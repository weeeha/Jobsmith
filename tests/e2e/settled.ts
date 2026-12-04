import { test as base, expect, type Request } from "@playwright/test";

export * from "@playwright/test";

/**
 * `test` whose `page.goto` first waits for the page's in-flight router
 * requests to finish: React Server Components fetches (header `RSC: 1`) and
 * server actions (header `Next-Action`).
 *
 * Why: many Prep actions end with `router.refresh()`. When a spec calls
 * `page.goto` while that refresh or action is still loading, the browser
 * aborts the fetch, and Next.js answers a failed router fetch with a full
 * navigation to the URL it was fetching. WebKit can abort before `pagehide`,
 * so that navigation lands and Playwright reports "interrupted by another
 * navigation". A person clicking an in-app link never hits this: those
 * navigations are client-side and do not abort the refresh.
 *
 * Prefetches (header `Next-Router-Prefetch`) are left out. An aborted
 * prefetch only drops its cache entry (next/dist/client/components/
 * segment-cache/cache.js has no full-navigation fallback), and a prefetch can
 * stay open for good: the router may never finish reading its body, so
 * Playwright reports neither `requestfinished` nor `requestfailed`. Waiting on
 * one held every Prep spec that goes to a page after a link appeared, such
 * as "Drill the shaky ones again", for the full 15 seconds.
 */
export const test = base.extend({
  page: async ({ page }, provide) => {
    const pending = new Set<Request>();
    const isRouterFetch = (request: Request) => {
      const headers = request.headers();
      if ("next-router-prefetch" in headers) return false;
      return headers["rsc"] === "1" || "next-action" in headers;
    };
    page.on("request", (request) => {
      // A new document in the main frame (goto, reload, or Next's own full
      // navigation) ends every router request of the old one. Most of them
      // then report requestfailed, but one cut off before its response
      // arrives reports nothing at all: a loadVoicesAction call on /settings,
      // started just before scanForViolations reloaded the page, stayed
      // "pending" for good and held the next goto for 15 seconds. Nothing a
      // later goto does can abort those requests any more, so they are dropped.
      if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
        pending.clear();
        return;
      }
      if (isRouterFetch(request)) pending.add(request);
    });
    page.on("requestfinished", (request) => pending.delete(request));
    page.on("requestfailed", (request) => pending.delete(request));

    const goto = page.goto.bind(page);
    page.goto = async (url, options) => {
      // Polls the list rather than its size, so a timeout names the requests still open.
      const open = () => [...pending].map((r) => `${r.method()} ${r.url()} ${r.headers()["next-action"] ?? ""}`.trim());
      await expect.poll(open, { timeout: 15_000, message: "router requests still loading" }).toEqual([]);
      return goto(url, options);
    };
    await provide(page);
  },
});
