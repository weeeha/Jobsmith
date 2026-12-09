import { describe, expect, it } from "vitest";
import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { ROUTES, missingRoutes, type Route } from "../e2e/routes";

const root = path.join(__dirname, "../..");

function pagesUnder(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) pagesUnder(full, out);
    else if (name === "page.tsx") out.push(path.relative(root, full).split(path.sep).join("/"));
  }
  return out;
}

/** The pages with no entry in `routes`, by file path. */
export function uncovered(pages: string[], routes: Route[]): string[] {
  const known = new Set(routes.map((r) => r.file));
  return pages.filter((p) => !known.has(p));
}

describe("tests/e2e/routes.ts", () => {
  it("every page.tsx under app/ is in tests/e2e/routes.ts", () => {
    expect(uncovered(pagesUnder(path.join(root, "app")), ROUTES)).toEqual([]);
  });

  it("a planted missing route is reported by path", () => {
    const pages = [...pagesUnder(path.join(root, "app")), "app/(app)/planted/page.tsx"];
    expect(uncovered(pages, ROUTES)).toEqual(["app/(app)/planted/page.tsx"]);
  });

  it("every entry names a page that exists, and no path repeats", () => {
    expect(missingRoutes(root).map((r) => r.path)).toEqual([]);
    const paths = ROUTES.map((r) => r.path);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it("a route with a [slug] needs the job and one with an [id] needs a library item, a company document, a debrief or an account", () => {
    for (const r of ROUTES) {
      if (r.path.includes("[slug]")) expect(r.needsJob, r.path).toBe(true);
      if (r.path.includes("[id]")) expect(Boolean(r.needsLibraryItem || r.needsCompanyDocVersions || r.needsDebrief || r.needsAccount), r.path).toBe(true);
    }
  });
});
