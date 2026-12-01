import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const root = path.join(__dirname, "../..");
const doc = readFileSync(path.join(root, "docs/accessibility.md"), "utf8");

function section(heading: string): string {
  const start = doc.indexOf(`## ${heading}`);
  expect(start, `section ${heading}`).toBeGreaterThanOrEqual(0);
  const rest = doc.slice(start + heading.length + 3);
  const next = rest.search(/^## /m);
  return next === -1 ? rest : rest.slice(0, next);
}

const bullets = (text: string) => text.split("\n").filter((l) => l.startsWith("- "));

describe("docs/accessibility.md", () => {
  it("every line under 'Tested on every pull request' names its check (a spec file or job name)", () => {
    const lines = bullets(section("Tested on every pull request"));
    expect(lines.length).toBeGreaterThan(3);
    for (const line of lines) {
      expect(line, line).toMatch(/Check: .*(`e2e` job|`build` job)/);
      const files = [...line.matchAll(/`(tests\/[^`]+)`/g)].map((m) => m[1]);
      for (const f of files) expect(existsSync(path.join(root, f)), `${f} exists`).toBe(true);
    }
  });

  it("the manual checks name the PR that records them", () => {
    const lines = bullets(section("Checked by hand for each release"));
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) expect(line).toMatch(/Check: recorded in the pull request/);
    expect(doc).toContain("VoiceOver");
  });

  it("lists the known limits and the accessibility label", () => {
    const limits = section("Known limits");
    expect(limits).toMatch(/PDF/);
    expect(limits).toMatch(/voices/);
    expect(limits).toMatch(/keyboard and a menu equivalent/);
    expect(doc).toContain("`accessibility` label");
    expect(doc).toContain("WCAG 2.2");
  });
});
