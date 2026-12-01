import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { readFileSync } from "node:fs";
import { bumpVersion, checkVersion } from "../../scripts/bump-version.mjs";

const files = {
  packageJson: '{\n  "name": "jobsmith",\n  "version": "0.1.0",\n  "private": true\n}\n',
  cliPackageJson: '{\n  "name": "jobsmith-cli",\n  "version": "0.1.0"\n}\n',
  cliVersionTs: 'export const CLI_VERSION = "0.1.0";\n',
  changelog:
    "# Changelog\n\nIntro.\n\n## [Unreleased]\n\n### Added\n\n- A thing.\n\n### Changed\n\n- Another.\n\n## [0.1.0] - 2026-01-01\n\n### Added\n\n- First.\n",
};

describe("bumpVersion", () => {
  it("bumps the three version fields to the same value", () => {
    const next = bumpVersion(files, "0.2.0", "2026-11-22");
    expect(JSON.parse(next.packageJson).version).toBe("0.2.0");
    expect(JSON.parse(next.cliPackageJson).version).toBe("0.2.0");
    expect(next.cliVersionTs).toBe('export const CLI_VERSION = "0.2.0";\n');
    expect(checkVersion(next, "0.2.0")).toEqual([]);
    // the rest of each file is untouched
    expect(next.packageJson).toContain('"private": true');
  });

  it("moves the Unreleased body under the new heading with a UTC date and leaves an empty Unreleased", () => {
    const { changelog } = bumpVersion(files, "0.2.0", "2026-11-22");
    expect(changelog).toContain("## [Unreleased]\n\n## [0.2.0] - 2026-11-22\n\n### Added\n\n- A thing.");
    expect(changelog).toContain("- Another.\n\n## [0.1.0] - 2026-01-01");
    expect(changelog.match(/## \[Unreleased\]/g)).toHaveLength(1);
  });

  it("rejects a version that is not semver, and one lower than the current", () => {
    expect(() => bumpVersion(files, "1.0", "2026-11-22")).toThrow(/not a semantic version/);
    expect(() => bumpVersion(files, "v1.0.0", "2026-11-22")).toThrow(/not a semantic version/);
    expect(() => bumpVersion(files, "0.0.9", "2026-11-22")).toThrow(/lower than/);
    expect(() => bumpVersion({ ...files, packageJson: files.packageJson.replace("0.1.0", "1.0.0") }, "1.0.0-rc.1", "2026-11-22")).toThrow(/lower than/);
    expect(() => bumpVersion(files, "0.1.0", "2026-11-22")).not.toThrow();
    expect(() => bumpVersion(files, "1.0.0-rc.1", "2026-11-22")).not.toThrow();
  });

  it("--check names every file that differs from the version", () => {
    const skewed = { ...files, cliPackageJson: files.cliPackageJson.replace("0.1.0", "0.0.5"), cliVersionTs: 'export const CLI_VERSION = "0.3.0";\n' };
    const bad = checkVersion(skewed, "0.1.0");
    expect(bad.map((b: { file: string }) => b.file)).toEqual(["cli/package.json", "cli/src/version.ts"]);
    expect(checkVersion(files, "0.1.0")).toEqual([]);
  });

  it("the CLI --check exits 1 with the file names for a version the repo is not at", () => {
    const script = path.join(__dirname, "../../scripts/bump-version.mjs");
    const run = spawnSync("node", [script, "--check", "9.9.9"], { encoding: "utf8", cwd: path.join(__dirname, "../..") });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain("package.json");
    expect(run.stderr).toContain("cli/src/version.ts");
  });

  it("the repo's three files agree today", () => {
    const root = path.join(__dirname, "../..");
    const read = (p: string) => readFileSync(path.join(root, p), "utf8");
    const version = JSON.parse(read("package.json")).version;
    expect(checkVersion({ packageJson: read("package.json"), cliPackageJson: read("cli/package.json"), cliVersionTs: read("cli/src/version.ts") }, version)).toEqual([]);
  });
});

describe("engines", () => {
  const root = path.join(__dirname, "../..");
  it("package.json engines is >=24 and cli/package.json engines is >=22", () => {
    expect(JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).engines.node).toBe(">=24");
    expect(JSON.parse(readFileSync(path.join(root, "cli/package.json"), "utf8")).engines.node).toBe(">=22");
  });
});
