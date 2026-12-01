import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { checkCopy } from "../../scripts/check-copy.mjs";

const root = path.join(__dirname, "../..");
const read = (f: string) => readFileSync(path.join(root, f), "utf8");

describe("SECURITY.md", () => {
  const sec = read("SECURITY.md");

  it("carries every timing: 3 business days, 7 days, 14 days, 30 days, 90 days", () => {
    expect(sec).toContain("within 3 business days");
    expect(sec).toContain("Triage within 7 days");
    expect(sec).toContain("within 14 days for critical");
    expect(sec).toContain("within 30 days for high");
    expect(sec).toContain("after 90 days");
  });

  it("names private vulnerability reporting first and the project address second", () => {
    const github = sec.indexOf("https://github.com/weeeha/jobsmith/security/advisories/new");
    const address = sec.indexOf("PROJECT_EMAIL_NOT_SET");
    expect(github).toBeGreaterThan(0);
    expect(address).toBeGreaterThan(github);
  });

  it("supports the latest minor of the current major and the hosted service", () => {
    expect(sec).toContain("The latest minor release of the current major version, and the hosted service.");
  });

  it("states the scope rules", () => {
    for (const rule of ["Use your own accounts only.", "No denial of service.", "No social engineering.", "No access to other users' data."]) {
      expect(sec).toContain(rule);
    }
  });
});

describe("CODE_OF_CONDUCT.md", () => {
  const coc = read("CODE_OF_CONDUCT.md");

  it("is Contributor Covenant 2.1 with its CC BY 4.0 attribution and a 7-day reply line", () => {
    expect(coc).toContain("# Contributor Covenant Code of Conduct");
    expect(coc).toContain("version 2.1");
    expect(coc).toContain("CC BY 4.0");
    for (const h of ["Our Pledge", "Our Standards", "Enforcement Responsibilities", "Scope", "Enforcement", "Enforcement Guidelines", "Attribution"]) {
      expect(coc).toMatch(new RegExp(`^## ${h}$`, "m"));
    }
    for (const h of ["Correction", "Warning", "Temporary Ban", "Permanent Ban"]) expect(coc).toContain(h);
    expect(coc).toContain("at PROJECT_EMAIL_NOT_SET.");
    expect(coc).toContain("Reports get an answer within 7 days.");
    expect(coc).not.toContain("[INSERT CONTACT METHOD]");
  });
});

describe("CHANGELOG.md", () => {
  it("has an Unreleased section and follows Keep a Changelog 1.1", () => {
    const c = read("CHANGELOG.md");
    expect(c).toMatch(/^# Changelog$/m);
    expect(c).toContain("https://keepachangelog.com/en/1.1.0/");
    expect(c).toMatch(/^## \[Unreleased\]$/m);
    expect(c).toMatch(/^### Added$/m);
    expect(c).toMatch(/^### Changed$/m);
  });
});

describe("workflows and dependabot", () => {
  it("dependabot.yml covers npm, docker, docker-compose and github-actions weekly", () => {
    const d = read(".github/dependabot.yml");
    for (const eco of ["npm", "docker", "docker-compose", "github-actions"]) {
      expect(d).toMatch(new RegExp(`package-ecosystem: ${eco}\\n\\s+directory: [^\\n]+\\n\\s+schedule:\\n\\s+interval: weekly`));
    }
    expect(d).toMatch(/package-ecosystem: docker-compose\n\s+directory: \/deploy/);
  });

  it("codeql.yml runs on pull requests and on a weekly schedule and is pinned by SHA", () => {
    const w = read(".github/workflows/codeql.yml");
    expect(w).toMatch(/^on:\n  pull_request:\n  schedule:\n    - cron: "[^"]+"/m);
    expect(w).toContain("languages: javascript-typescript");
    const uses = [...w.matchAll(/uses: (\S+)/g)].map((m) => m[1]);
    expect(uses.length).toBeGreaterThanOrEqual(3);
    for (const u of uses) expect(u).toMatch(/@[0-9a-f]{40}$/);
    expect(uses.some((u) => u.startsWith("github/codeql-action/analyze@"))).toBe(true);
  });

  it("changelog.yml runs the check on pull requests with their labels, pinned by SHA", () => {
    const w = read(".github/workflows/changelog.yml");
    expect(w).toMatch(/^on:\n  pull_request:/m);
    expect(w).toContain("scripts/changelog-check.mjs");
    expect(w).toContain("github.event.pull_request.labels.*.name");
    for (const m of w.matchAll(/uses: (\S+)/g)) expect(m[1]).toMatch(/@[0-9a-f]{40}$/);
  });
});

describe("copy", () => {
  it("every file passes check:copy where check:copy covers it", () => {
    const files = ["SECURITY.md", "CHANGELOG.md", "CODE_OF_CONDUCT.md"].map((f) => ({ path: `docs/${f}`, text: read(f) }));
    expect(checkCopy(files, [])).toEqual([]);
  });
});
