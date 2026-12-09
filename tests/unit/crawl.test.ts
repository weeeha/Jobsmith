import { describe, expect, it } from "vitest";
import { addressShape, brokenReason, Frontier, linkKey, PER_ROUTE_CAP, routePattern, shouldSkip, UNLINKED_ON_PURPOSE } from "../e2e/crawl";
import { ROUTES } from "../e2e/routes";

const ORIGIN = "http://localhost:3000";
const url = (href: string) => new URL(href, ORIGIN);

describe("routePattern", () => {
  it("maps an address to its page", () => {
    expect(routePattern("/", ROUTES)).toBe("/");
    expect(routePattern("/board/", ROUTES)).toBe("/board");
    expect(routePattern("/jobs/acme-lead", ROUTES)).toBe("/jobs/[slug]");
    expect(routePattern("/jobs/acme-lead/compare", ROUTES)).toBe("/jobs/[slug]/compare");
    expect(routePattern("/reports/stages", ROUTES)).toBe("/reports/stages");
  });

  it("prefers a fixed page over a filled-in one", () => {
    expect(routePattern("/library/drill", ROUTES)).toBe("/library/drill");
    expect(routePattern("/library/5b0c7e9a-1111-4222-8333-444455556666", ROUTES)).toBe("/library/[id]");
  });

  it("answers null for an address no page serves", () => {
    expect(routePattern("/reports/nope", ROUTES)).toBeNull();
    expect(routePattern("/funnel", ROUTES)).toBeNull();
    expect(routePattern("/jobs", ROUTES)).toBeNull();
    expect(routePattern("/jobs/acme-lead/nothing/here", ROUTES)).toBeNull();
  });

  it("every page left unlinked on purpose is a real page", () => {
    for (const path of UNLINKED_ON_PURPOSE) expect(ROUTES.map((route) => route.path), path).toContain(path);
  });
});

describe("shouldSkip", () => {
  it("leaves other sites, mail links, route handlers, files and actions alone", () => {
    for (const href of [
      "https://example.com/jobs",
      "mailto:someone@example.com",
      "tel:+15550100",
      "/api/health",
      "/_next/static/chunk.js",
      "/manifest.webmanifest",
      "/jobs/acme-lead/documents/cv/download",
      "/settings/export?format=json",
      "/sign-out",
      "/logout",
    ]) {
      expect(shouldSkip(url(href), ORIGIN), href).toBe(true);
    }
  });

  it("opens the app's own pages", () => {
    for (const href of ["/", "/board?view=list", "/jobs/acme-lead?tab=prep", "/reports/stages?window=all#top"]) {
      expect(shouldSkip(url(href), ORIGIN), href).toBe(false);
    }
  });
});

describe("the frontier", () => {
  it("counts an address once, without its fragment", () => {
    expect(linkKey(url("/reports/stages?window=all#top"))).toBe("/reports/stages?window=all");
    const frontier = new Frontier(ROUTES);
    expect(frontier.add("/board", "/")).toBe(true);
    expect(frontier.add("/board", "/reports")).toBe(false);
    expect(frontier.next()).toEqual({ address: "/board", from: "/" });
    expect(frontier.next()).toBeUndefined();
  });

  it("groups addresses by page and by the names of their query values", () => {
    expect(addressShape("/jobs/acme-lead", ROUTES)).toBe("/jobs/[slug]");
    expect(addressShape("/jobs/acme-lead?tab=prep", ROUTES)).toBe("/jobs/[slug]?tab");
    expect(addressShape("/reports/stages?window=all&stage=saved", ROUTES)).toBe("/reports/stages?stage&window");
    expect(addressShape("/nowhere?x=1", ROUTES)).toBe("/nowhere?x");
  });

  it("stops at the cap per shape, so twenty jobs do not crowd out one job's tabs", () => {
    const frontier = new Frontier(ROUTES);
    const jobs = Array.from({ length: 20 }, (_, i) => frontier.add(`/jobs/job-${i}`, "/board"));
    expect(jobs.filter(Boolean)).toHaveLength(PER_ROUTE_CAP);
    const tabs = ["overview", "documents", "prep", "fit"].map((tab) => frontier.add(`/jobs/job-0?tab=${tab}`, "/jobs/job-0"));
    expect(tabs).toEqual([true, true, true, true]);
    expect(frontier.size).toBe(PER_ROUTE_CAP + 4);
  });
});

describe("brokenReason", () => {
  const fine = { status: 200, finalPath: "/reports", text: "Reports" };

  it("passes a page that loaded", () => {
    expect(brokenReason(fine)).toBeNull();
    // A page may talk about logins without being the sign-in page.
    expect(brokenReason({ ...fine, finalPath: "/settings", text: "Login history" })).toBeNull();
  });

  it("names what is wrong with a planted bad page", () => {
    expect(brokenReason({ ...fine, status: 404 })).toBe("status 404");
    expect(brokenReason({ ...fine, status: 500 })).toBe("status 500");
    expect(brokenReason({ ...fine, finalPath: "/login" })).toBe("bounced to sign-in");
    expect(brokenReason({ ...fine, text: "404 This page could not be found." })).toBe("shows the missing-page text");
    expect(brokenReason({ ...fine, text: "Something went wrong. Try again." })).toBe("shows the error page");
  });
});
