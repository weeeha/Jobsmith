import type { CDPSession, Page } from "@playwright/test";

// The conditions of the perf project: a mid-range phone's CPU (4 times
// slower), 10 Mbps down, 40 ms of latency. Upload is not in the spec, so it is
// left unlimited.
export const CPU_RATE = 4;
export const LATENCY_MS = 40;
export const DOWN_BYTES_PER_SECOND = (10 * 1000 * 1000) / 8;

export async function throttle(page: Page): Promise<CDPSession> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU_RATE });
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: LATENCY_MS,
    downloadThroughput: DOWN_BYTES_PER_SECOND,
    uploadThroughput: -1,
  });
  return cdp;
}

/** Sums the compressed bytes of every script the page loads (CDP encodedDataLength). */
export function trackScriptBytes(cdp: CDPSession): () => number {
  const scripts = new Set<string>();
  const sizes = new Map<string, number>();
  cdp.on("Network.responseReceived", (e: { requestId: string; type?: string }) => {
    if (e.type === "Script") scripts.add(e.requestId);
  });
  cdp.on("Network.loadingFinished", (e: { requestId: string; encodedDataLength: number }) => {
    sizes.set(e.requestId, e.encodedDataLength);
  });
  return () => [...scripts].reduce((sum, id) => sum + (sizes.get(id) ?? 0), 0);
}

/** Records the last largest-contentful-paint entry on window.__lcp, before the page's own scripts run. */
export async function observeLcp(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __lcp: number };
    w.__lcp = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) w.__lcp = entry.startTime;
    }).observe({ type: "largest-contentful-paint", buffered: true });
  });
}

export async function readLcp(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as { __lcp: number }).__lcp);
}

/** responseStart minus requestStart of the navigation entry. */
export async function documentResponse(page: Page): Promise<number> {
  return page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
    return nav.responseStart - nav.requestStart;
  });
}

type MoveProbe = { keydownAt: number | null; columnAt: number | null; confirmAt: number | null };

/**
 * Installs, in the page, a keydown listener and a MutationObserver. The first
 * key press stamps t0; the job's card link appearing inside the column of
 * `targetKind` (`[data-column-kind]`) stamps the column time; the live
 * region's text starting with `Moved` stamps the confirmation. Read the
 * result with readMoveProbe.
 */
export async function armMoveProbe(page: Page, slug: string, targetKind: string): Promise<void> {
  await page.evaluate(
    ({ slug, targetKind }) => {
      const w = window as unknown as { __move: MoveProbe };
      const probe: MoveProbe = { keydownAt: null, columnAt: null, confirmAt: null };
      w.__move = probe;
      document.addEventListener(
        "keydown",
        () => {
          probe.keydownAt ??= performance.now();
        },
        { capture: true, once: true },
      );
      const check = () => {
        if (probe.keydownAt === null) return;
        if (document.querySelector(`[data-column-kind="${targetKind}"] a[href="/jobs/${slug}"]`)) probe.columnAt ??= performance.now();
        const status = document.querySelector('[role="status"][aria-live="polite"]');
        if (status?.textContent?.startsWith("Moved")) probe.confirmAt ??= performance.now();
      };
      new MutationObserver(check).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true });
    },
    { slug, targetKind },
  );
}

export async function readMoveProbe(page: Page): Promise<{ column: number; serverConfirm: number }> {
  await page.waitForFunction(() => {
    const m = (window as unknown as { __move: MoveProbe }).__move;
    return m.keydownAt !== null && m.columnAt !== null && m.confirmAt !== null;
  });
  const m = await page.evaluate(() => (window as unknown as { __move: MoveProbe }).__move);
  return { column: (m.columnAt as number) - (m.keydownAt as number), serverConfirm: (m.confirmAt as number) - (m.keydownAt as number) };
}
