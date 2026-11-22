import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const doc = readFileSync(path.join(__dirname, "../../docs/releasing.md"), "utf8");

describe("docs/releasing.md", () => {
  it("lists the steps: bump the three files, move Unreleased, merge, push a signed vX.Y.Z tag on that main commit", () => {
    expect(doc).toContain("node scripts/bump-version.mjs <version>");
    for (const file of ["package.json", "cli/package.json", "cli/src/version.ts"]) expect(doc).toContain(file);
    expect(doc).toContain("## [Unreleased]");
    expect(doc).toMatch(/merge/i);
    expect(doc).toContain("git tag -s vX.Y.Z");
    expect(doc).toMatch(/on that `main` commit/i);
  });

  it("explains what release.yml does and the -rc.N behavior", () => {
    expect(doc).toContain("release.yml");
    expect(doc).toMatch(/GHCR/);
    expect(doc).toMatch(/GitHub Release/);
    expect(doc).toContain("-rc.1");
    expect(doc).toMatch(/pre-release/);
    expect(doc).toMatch(/never moves `X\.Y`, `X` or `latest`/);
  });

  it("says a release that needs a step says so under Changed", () => {
    expect(doc).toContain("Back up first: this release rewrites stage labels");
    expect(doc).toMatch(/under Changed/);
  });

  it("states the supported versions", () => {
    for (const s of ["Node.js 24 LTS", "Node 22 or newer", "Postgres 17", "Postgres 16 is untested", "Safari 17", "Firefox", "Docker Engine 24", "Compose v2"]) {
      expect(doc, s).toContain(s);
    }
  });

  it("states the tags are 0.x until v1.0.0", () => {
    expect(doc).toMatch(/0\.x/);
    expect(doc).toContain("v1.0.0");
  });
});
