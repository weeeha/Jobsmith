import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { changelogProblem } from "../../scripts/changelog-check.mjs";

describe("changelogProblem", () => {
  it("flags a change under lib/ with no CHANGELOG change and no label", () => {
    expect(changelogProblem(["lib/pipeline/move.ts"], [], false)).toMatch(/lib\/pipeline\/move\.ts changed but CHANGELOG\.md did not/);
  });

  it("accepts the no-changelog label, a CHANGELOG change, and a docs-only change", () => {
    expect(changelogProblem(["lib/a.ts"], ["no-changelog"], false)).toBeNull();
    expect(changelogProblem(["lib/a.ts", "CHANGELOG.md"], [], true)).toBeNull();
    expect(changelogProblem(["docs/design-system.md", "README.md", "tests/unit/a.test.ts"], [], false)).toBeNull();
  });

  it("covers app/, components/, lib/, cli/, packs/ and deploy/", () => {
    for (const f of ["app/page.tsx", "components/x.tsx", "lib/x.ts", "cli/src/a.ts", "packs/sales.json", "deploy/compose.yml"]) {
      expect(changelogProblem([f], [], false), f).not.toBeNull();
    }
    expect(changelogProblem(["library/x.ts", "scripts/a.mjs"], [], false)).toBeNull();
  });

  it("the CLI exits 1 with a message, and 0 with the label", () => {
    const script = path.join(__dirname, "../../scripts/changelog-check.mjs");
    const run = (env: Record<string, string>) => spawnSync("node", [script], { env: { ...process.env, ...env }, encoding: "utf8" });
    const bad = run({ CHANGED_FILES: "lib/a.ts\nREADME.md", PR_LABELS: "[]" });
    expect(bad.status).toBe(1);
    expect(bad.stderr).toContain("CHANGELOG.md");
    expect(run({ CHANGED_FILES: "lib/a.ts", PR_LABELS: '["no-changelog"]' }).status).toBe(0);
    expect(run({ CHANGED_FILES: "lib/a.ts\nCHANGELOG.md", PR_LABELS: "[]" }).status).toBe(0);
  });
});
