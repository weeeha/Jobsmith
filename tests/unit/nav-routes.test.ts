import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { NAV_ITEMS } from "@/components/app-shell";
import { REPORT_IDS, reportHref, reportsHref } from "@/lib/reports/ids";
import { SPEAK_PAGES, speakHref, speakSearchPages } from "@/lib/speak/pages";
import { routePattern } from "../e2e/crawl";
import { ROUTES } from "../e2e/routes";

// The shell's popups reach server code that validates env values; this test only reads the nav list.
vi.mock("@/components/shell/search-dialog", () => ({ SearchDialog: () => null }));
vi.mock("@/components/notify/bell", () => ({ Bell: () => null }));
vi.mock("@/components/super-ai/account-menu", () => ({ AccountMenu: () => null }));
vi.mock("@/lib/offline/clear", () => ({ clearOfflineData: vi.fn() }));

const root = path.join(__dirname, "../..");

/** The page file behind an address, or a line saying why there is none. */
function pageFor(href: string): string {
  const pattern = routePattern(new URL(href, "http://localhost").pathname, ROUTES);
  if (pattern === null) return `${href}: no page`;
  const file = ROUTES.find((route) => route.path === pattern)!.file;
  return existsSync(path.join(root, file)) ? "ok" : `${href}: ${file} is missing`;
}

describe("navigation leads to pages that exist", () => {
  it("every rail item opens a page", () => {
    expect(NAV_ITEMS.length).toBeGreaterThan(0);
    expect(NAV_ITEMS.map((item) => pageFor(item.href))).toEqual(NAV_ITEMS.map(() => "ok"));
  });

  it("the Reports dashboard and each of its six reports open a page", () => {
    const hrefs = [reportsHref("all"), ...REPORT_IDS.map((id) => reportHref(id, "90d", { view: "table" }))];
    expect(hrefs).toHaveLength(7);
    expect(hrefs.map(pageFor)).toEqual(hrefs.map(() => "ok"));
  });

  it("Say it out loud's Start and each of its six pages open a page, from every entry point", () => {
    const hrefs = [
      speakHref(null, "/library"),
      ...SPEAK_PAGES.map((p) => speakHref(p.id, "/jobs/quartzline-staff?tab=prep", { view: "one", i: "1" })),
      ...speakSearchPages().map((p) => p.href),
    ];
    expect(hrefs).toHaveLength(14);
    expect(hrefs.map(pageFor)).toEqual(hrefs.map(() => "ok"));
    expect(pageFor("/speak/nope")).toBe("/speak/nope: no page");
  });

  it("every redirect lands on a page, and the old Funnel address is one of them", () => {
    // Read as text: importing next.config.ts would validate the server's env values.
    const config = readFileSync(path.join(root, "next.config.ts"), "utf8");
    const redirects = [...config.matchAll(/source:\s*"([^"]+)",\s*destination:\s*"([^"]+)"/g)].map(([, source, destination]) => ({ source, destination }));
    expect(redirects).toContainEqual({ source: "/funnel", destination: "/reports" });
    expect(redirects.map((rule) => pageFor(rule.destination))).toEqual(redirects.map(() => "ok"));
  });

  it("a planted address with no page is reported", () => {
    expect(pageFor("/reports/nope")).toBe("/reports/nope: no page");
    expect(pageFor("/funnel")).toBe("/funnel: no page");
  });
});
