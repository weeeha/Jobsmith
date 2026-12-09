import type { Page, Request } from "@playwright/test";

/** The page events the tracker listens to: a narrow slice of `Page`, so a unit test can drive it. */
export type RequestEvents = Pick<Page, "on" | "mainFrame">;

const isMainDocument = (page: RequestEvents, request: Request) => request.isNavigationRequest() && request.frame() === page.mainFrame();

/**
 * How long the page must go without an open router request before it counts as settled. One
 * request often starts another a moment after it ends (a server action, then the router.refresh()
 * queued behind it), and a goto that checks in between aborts the second one: Next answers an
 * aborted router fetch with a full navigation, so the goto fails with "interrupted by another
 * navigation" (prep-library on CI, after Create item). The same idea as Playwright's own
 * network-idle wait.
 */
export const QUIET_MS = 500;

const isRouterFetch = (request: Request) => {
  const headers = request.headers();
  if ("next-router-prefetch" in headers) return false;
  return headers["rsc"] === "1" || "next-action" in headers;
};

/**
 * Tracks the page's in-flight router requests: React Server Components fetches (header `RSC: 1`)
 * and server actions (header `Next-Action`). Returns a function that lists the ones still open,
 * or says how recently the last one ended while that is under QUIET_MS; an empty list means
 * settled.
 *
 * Prefetches (header `Next-Router-Prefetch`) are left out. An aborted prefetch only drops its
 * cache entry (next/dist/client/components/segment-cache/cache.js has no full-navigation
 * fallback), and a prefetch can stay open for good: the router may never finish reading its
 * body, so Playwright reports neither `requestfinished` nor `requestfailed`. Waiting on one held
 * every Prep spec that goes to a page after a link appeared, such as "Drill the shaky ones
 * again", for the full 15 seconds.
 */
export function trackRouterRequests(page: RequestEvents, now: () => number = Date.now): () => string[] {
  const pending = new Set<Request>();
  let lastEnded = -Infinity;
  // The main frame's document request, from when it is sent until its response arrives. Until
  // then the old document is still running, and a router request it starts is cut off by the
  // new one without any event: on CI the bell's refresh on a Library page started while the next
  // goto was loading, never reported back and held the goto after it for 15 seconds. Only the
  // old document can start requests in that window, so none of them are tracked.
  let loading: Request | null = null;
  page.on("request", (request) => {
    // A new document in the main frame (goto, reload, or Next's own full navigation) ends every
    // router request of the old one. Most of them then report requestfailed, but one cut off
    // before its response arrives reports nothing at all: a loadVoicesAction call on /settings,
    // started just before scanForViolations reloaded the page, stayed "pending" for good and
    // held the next goto for 15 seconds. Nothing a later goto does can abort those requests any
    // more, so they are dropped.
    if (isMainDocument(page, request)) {
      pending.clear();
      loading = request;
      return;
    }
    if (loading === null && isRouterFetch(request)) pending.add(request);
  });
  page.on("response", (response) => {
    if (response.request() === loading) loading = null;
  });
  const settle = (request: Request) => {
    if (pending.delete(request)) lastEnded = now();
    if (request === loading) loading = null;
  };
  page.on("requestfinished", settle);
  page.on("requestfailed", settle);
  return () => {
    if (pending.size > 0) return [...pending].map((r) => `${r.method()} ${r.url()} ${r.headers()["next-action"] ?? ""}`.trim());
    const quiet = now() - lastEnded;
    return quiet < QUIET_MS ? [`last router request ended ${quiet} ms ago`] : [];
  };
}
