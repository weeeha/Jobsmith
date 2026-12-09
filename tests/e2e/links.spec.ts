import { existsSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import { brokenReason, Frontier, linkKey, routePattern, shouldSkip, UNLINKED_ON_PURPOSE, type Landing } from "./crawl";
import { ROUTES } from "./routes";
import { JOB_TAB_IDS } from "@/lib/job/tabs";
import { addJobAndOpen, createLibraryItem, login, setSpeak, uniqueName } from "./session";
import { cliLogin, holdRecruiterScreen, pushDebriefFile } from "./debrief-setup";

// No dead links: starting from Home, the search popup and the phone's More
// sheet, open every address the app links to (a capped sample of each kind,
// see crawl.ts) and fail on a missing page, an error page or a bounce to
// sign-in. At the end every page that needs no pushed documents must have
// been reached by a link. Runs once, in Chromium: a dead link is the same in
// every engine.

type Broken = { address: string; from: string; reason: string };

/** The app's own links inside `scope`, as path plus query. */
async function linksIn(page: Page, scope: string): Promise<string[]> {
  const origin = new URL(page.url()).origin;
  const hrefs = await page.locator(`${scope} a[href]`).evaluateAll((anchors) => anchors.map((a) => (a as HTMLAnchorElement).href));
  const out: string[] = [];
  for (const href of hrefs) {
    let url: URL;
    try {
      url = new URL(href);
    } catch {
      continue;
    }
    if (!shouldSkip(url, origin)) out.push(linkKey(url));
  }
  return out;
}

async function land(page: Page, address: string): Promise<Landing> {
  const response = await page.goto(address, { waitUntil: "load" });
  // Parts of a page stream in after load; give their links a moment to arrive.
  await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {});
  const text = await page.locator("body").innerText();
  return { status: response?.status() ?? 0, finalPath: new URL(page.url()).pathname, text: text.slice(0, 8000) };
}

test("the check reports a planted dead link and passes a real page", async ({ page }) => {
  await login(page);
  expect(brokenReason(await land(page, "/reports/nope"))).toBe("status 404");
  expect(brokenReason(await land(page, "/definitely-not-a-page"))).toBe("status 404");
  expect(brokenReason(await land(page, "/reports"))).toBeNull();
  // The old Funnel address is a redirect, not a dead end.
  const moved = await land(page, "/funnel?window=all");
  expect(brokenReason(moved)).toBeNull();
  expect(moved.finalPath).toBe("/reports");
});

test("no link in the app leads to a missing or broken page", async ({ page }, testInfo) => {
  test.setTimeout(15 * 60_000);
  await login(page);

  // Something for the pages to link to: one job with its company and a debrief, and one library item.
  const company = uniqueName(testInfo, "Linkwell");
  const slug = await addJobAndOpen(page, company, "Crawl Designer");
  await createLibraryItem(page, uniqueName(testInfo, "Crawl story"));
  // A held interview with no debrief yet, and a debrief for another stage: the
  // Prep tab's Debriefs rows then link both the quick form and a review page.
  await holdRecruiterScreen(page, slug);
  await pushDebriefFile(slug, await cliLogin(page, testInfo), testInfo, "Hiring manager", '# Debrief: Hiring manager\n\n## Asked\n\n- "Tell me about yourself"\n  - **Went:** held\n');
  // Say it out loud is off by default; on, its seven pages are linked from Library, Prep and search.
  await setSpeak(page, true);

  const frontier = new Frontier(ROUTES);
  frontier.add("/", "start");
  // Job tabs are buttons, not links, so every tab of the seeded job is queued by hand.
  for (const tab of JOB_TAB_IDS) frontier.add(`/jobs/${slug}?tab=${tab}`, "job tabs");

  // The search popup: its results are links too.
  await page.goto("/");
  await page.getByRole("button", { name: "Search", exact: true }).first().click();
  const search = page.getByRole("combobox", { name: "Search jobs, companies and pages" });
  await search.fill(company);
  await expect(page.getByRole("option").first()).toBeVisible();
  const found = await linksIn(page, '[role="listbox"]');
  expect(found.length, "the search popup lists the seeded job or company").toBeGreaterThan(0);
  for (const address of found) frontier.add(address, "search popup");
  await page.keyboard.press("Escape");

  // The phone's More sheet holds the nav items the bottom bar has no room for.
  const desktop = page.viewportSize() ?? { width: 1280, height: 720 };
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("navigation", { name: "Primary" }).getByRole("button", { name: "More" }).click();
  await expect(page.getByRole("dialog", { name: "More" })).toBeVisible();
  const more = await linksIn(page, '[role="dialog"]');
  expect(more.length, "the More sheet lists pages").toBeGreaterThan(0);
  for (const address of more) frontier.add(address, "More sheet");
  await page.setViewportSize(desktop);

  const broken: Broken[] = [];
  const reached = new Set<string>();
  const visited = new Set<string>();
  let opened = 0;
  for (let next = frontier.next(); next; next = frontier.next()) {
    const { address, from } = next;
    opened += 1;
    visited.add(address);
    let landing: Landing;
    try {
      landing = await land(page, address);
    } catch (error) {
      broken.push({ address, from, reason: `did not load: ${String(error).slice(0, 120)}` });
      continue;
    }
    const reason = brokenReason(landing);
    if (reason) {
      broken.push({ address, from, reason });
      continue;
    }
    const pattern = routePattern(landing.finalPath, ROUTES);
    if (pattern) reached.add(pattern);
    for (const link of await linksIn(page, "body")) frontier.add(link, address);
  }

  // Pages that only exist with pushed documents, a feed item (the crawl account tracks no source, and the Feed job's
  // full screen page is opened by the view-mode switch, a button), a flag or no session are checked when a link
  // reaches them, but not required.
  const required = ROUTES.filter(
    (route) =>
      !route.public && !route.requiresFlag && !route.needsBank && !route.needsJobDocVersions && !route.needsCompanyDocVersions && !route.needsAccount && !route.needsFeedItem &&
      !UNLINKED_ON_PURPOSE.includes(route.path) && existsSync(route.file),
  ).map((route) => route.path);

  await testInfo.attach("crawl.json", {
    body: JSON.stringify({ opened, reached: [...reached].sort(), broken }, null, 2),
    contentType: "application/json",
  });
  expect(broken, "links that lead to a missing or broken page").toEqual([]);
  expect(required.filter((path) => !reached.has(path)), "pages no link leads to").toEqual([]);
  expect(opened).toBeGreaterThan(required.length);
  // Nothing queues the Me page's other tabs by hand: its summary cards and empty states link to them.
  expect([...visited].filter((address) => address.startsWith("/me?tab=")).sort(), "the Me tabs a link leads to").toEqual(
    expect.arrayContaining(["/me?tab=skills", "/me?tab=gaps"]),
  );
});
