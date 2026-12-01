import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { checkCopy } from "../../scripts/check-copy.mjs";

const root = path.join(__dirname, "../..");
const cla = readFileSync(path.join(root, "CLA.md"), "utf8");
const wf = readFileSync(path.join(root, ".github/workflows/cla.yml"), "utf8");
const [, individual, corporate] = cla.split(/^## (?:Individual|Corporate) form$/m);

describe("CLA.md", () => {
  it("has an individual and a corporate form", () => {
    expect(cla).toMatch(/^## Individual form$/m);
    expect(cla).toMatch(/^## Corporate form$/m);
    expect(individual).toContain("Contributor");
    expect(corporate).toContain("Schedule A");
  });

  it("states that the contributor keeps copyright and grants a perpetual, worldwide, royalty-free license with the right to sublicense on any terms", () => {
    expect(cla).toContain("You keep the copyright");
    for (const form of [individual, corporate]) {
      expect(form).toContain("You reserve all right, title, and interest");
      expect(form).toContain("a perpetual, worldwide, non-exclusive, no-charge, royalty-free, irrevocable copyright license");
      expect(form).toContain("on any terms");
    }
  });

  it("states that every contribution also ships under AGPL-3.0", () => {
    for (const form of [individual, corporate]) {
      expect(form).toMatch(/Every Contribution also ships in the Work under the GNU Affero General Public License, version 3 only/);
    }
  });

  it("covers patent license in both forms", () => {
    for (const form of [individual, corporate]) expect(form).toContain("Grant of Patent License");
  });

  it("keeps the Apache attribution the reuse terms need and shows the licensee only as a marker", () => {
    expect(cla).toContain("Adapted from the Apache Software Foundation's Individual Contributor License Agreement V2.2");
    expect(cla).toContain("https://www.apache.org/licenses/icla.pdf");
    expect(cla).toContain("https://www.apache.org/licenses/cla-corporate.pdf");
    expect(cla).toContain("CLA_LICENSEE_NOT_SET");
    expect(cla.replace(/the Foundation name/, "")).not.toMatch(/the Foundation/);
  });

  it("passes check:copy", () => {
    expect(checkCopy([{ path: "docs/CLA.md", text: cla }], [])).toEqual([]);
  });
});

describe("cla.yml", () => {
  it("is pinned by commit SHA, allowlists exactly weeeha and dependabot[bot], and reads the token from a secret", () => {
    expect(wf).toMatch(/uses: contributor-assistant\/github-action@[0-9a-f]{40}\b/);
    expect(wf).toMatch(/^\s+allowlist: weeeha,dependabot\[bot\]$/m);
    expect(wf).toContain("${{ secrets.CLA_SIGNATURES_TOKEN }}");
    expect(wf).toContain("${{ secrets.GITHUB_TOKEN }}");
    expect(wf).toMatch(/path-to-document: https:\/\/github\.com\/weeeha\/jobsmith\/blob\/main\/CLA\.md/);
    expect(wf).toMatch(/^\s+branch: main$/m);
    expect(wf).toContain("remote-organization-name:");
    expect(wf).toContain("remote-repository-name:");
    expect(wf).toContain("path-to-signatures:");
  });

  it("never checks out the pull request's head", () => {
    expect(wf).not.toMatch(/actions\/checkout/);
    expect(wf).not.toMatch(/head\.sha|head\.ref|github\.event\.pull_request\.head/);
  });

  it("trigger set matches the action's README: pull_request_target and issue_comment", () => {
    expect(wf).toMatch(/^on:\n  issue_comment:\n    types: \[created\]\n  pull_request_target:\n    types: \[opened, closed, synchronize\]/m);
  });
});
