import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const root = path.join(__dirname, "../..");
const readme = readFileSync(path.join(root, "README.md"), "utf8");

describe("README", () => {
  it("no longer says outside pull requests are not merged", () => {
    expect(readme).not.toMatch(/Outside pull requests are not merged/);
  });

  it("has the Trademarks line as the spec words it", () => {
    expect(readme).toContain(
      "Trademarks: the code is AGPL-3.0, and the Jobsmith name and logo are not licensed for another party's hosted service.",
    );
  });

  it("points at the contribution, security, accessibility, performance and self-hosting documents", () => {
    for (const f of ["CONTRIBUTING.md", "CLA.md", "CODE_OF_CONDUCT.md", "SECURITY.md", "docs/accessibility.md", "docs/performance.md", "docs/self-hosting.md"]) {
      expect(readme, f).toContain(`\`${f}\``);
    }
  });

  it("every document it names exists, except self-hosting until its milestone lands", () => {
    const named = [...readme.matchAll(/`((?:docs\/)?[A-Za-z_-]+\.md)`/g)].map((m) => m[1]);
    expect(named.length).toBeGreaterThan(6);
    for (const f of new Set(named)) {
      if (f === "docs/self-hosting.md") continue;
      expect(existsSync(path.join(root, f)), `${f} exists`).toBe(true);
    }
  });

  it("says where self-hosting is until the file exists, and names it as a document once it does", () => {
    const exists = existsSync(path.join(root, "docs/self-hosting.md"));
    if (!exists) expect(readme).toMatch(/docs\/self-hosting\.md` \(arrives with the self-hosting milestone\)/);
    else expect(readme).not.toMatch(/arrives with the self-hosting milestone/);
  });

  it("every relative markdown link points at a file that exists", () => {
    const links = [...readme.matchAll(/\]\(((?!https?:|mailto:|#)[^)\s#]+)(?:#[^)]*)?\)/g)].map((m) => m[1]);
    for (const l of links) expect(existsSync(path.join(root, l)), `${l} exists`).toBe(true);
  });

  it("the Tests section names check:copy, check:licenses, test:perf and the Firefox project", () => {
    const tests = readme.slice(readme.indexOf("## Tests"), readme.indexOf("## Importing applications once"));
    for (const s of ["pnpm check:copy", "pnpm check:licenses", "pnpm test:perf", "firefox-smoke"]) expect(tests, s).toContain(s);
  });

  it("the firefox-smoke project runs the shell and pipeline specs and depends on first-run", () => {
    const config = readFileSync(path.join(root, "playwright.config.ts"), "utf8");
    expect(config).toMatch(/name: "firefox-smoke",\s*testMatch: \/\(shell\|pipeline\)\\\.spec\\\.ts\$\/,\s*dependencies: \["first-run"\],\s*use: \{ \.\.\.devices\["Desktop Firefox"\] \}/);
    expect(readFileSync(path.join(root, ".github/workflows/ci.yml"), "utf8")).toContain("chromium webkit firefox");
  });
});
