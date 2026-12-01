import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { checkCopy } from "../../scripts/check-copy.mjs";
import { FILES, MARKER, setProjectEmail } from "../../scripts/set-project-email.mjs";

const root = path.join(__dirname, "../..");
const read = (f: string) => readFileSync(path.join(root, f), "utf8");
const allowlist = JSON.parse(read("scripts/licenses-allowlist.json")) as { allowed: string[]; refused: string[] };

const SINGLE_WRITERS = [
  "lib/pipeline", "lib/artifacts", "lib/prep/marks.ts", "lib/prep/asked.ts", "lib/audio/segments.ts",
  "lib/library", "lib/credits/ledger.ts", "lib/billing/state.ts", "lib/generate/run.ts",
  "lib/account/delete.ts", "lib/feed/items.ts", "lib/feed/sources.ts", "lib/notify/write.ts",
  "lib/doc-export/store.ts", "lib/companies", "lib/debrief", "lib/requests", "lib/packs/choose.ts",
];
const GOOD_PR = [
  "One concern", "About 400 changed lines", "A linked issue", "Tests", "Light, dark and phone screenshots",
  "A CHANGELOG line under Unreleased", "A Conventional Commits title", "The CLA signed", "For a role pack",
];

const contributing = read("CONTRIBUTING.md");

describe("CONTRIBUTING.md", () => {
  it("names every check command: pnpm typecheck, lint, check:tokens, check:copy, check:licenses, test, test:e2e", () => {
    for (const c of ["typecheck", "lint", "check:tokens", "check:copy", "check:licenses", "test", "test:e2e"]) {
      expect(contributing).toContain(`\`pnpm ${c}\``);
    }
  });

  it("lists the allowed licenses exactly and the refused ones", () => {
    const line = contributing.split("\n").find((l) => l.startsWith("Allowed:"))!;
    const listed = line.replace(/^Allowed:\s*/, "").replace(/\.$/, "").replace(/, and OFL-1\.1 for fonts$/, "").split(", ");
    expect(listed).toEqual(allowlist.allowed);
    expect(line).toContain("OFL-1.1 for fonts");
    const refused = contributing.split("\n").find((l) => l.startsWith("Refused:"))!;
    for (const name of ["GPL-2.0-only", "SSPL", "BUSL", "Commons Clause", "non-commercial licenses", "no license"]) {
      expect(refused).toContain(name);
    }
    for (const id of ["GPL-2.0-only", "SSPL-1.0", "BUSL-1.1"]) expect(allowlist.refused).toContain(id);
  });

  it("lists all 18 single-writer modules", () => {
    expect(SINGLE_WRITERS).toHaveLength(18);
    for (const m of SINGLE_WRITERS) expect(contributing).toContain(`| \`${m}\` |`);
    expect(contributing.match(/^\| `lib\//gm)).toHaveLength(18);
  });

  it("says about 400 changed lines and names the CLA and CHANGELOG", () => {
    expect(contributing).toContain("About 400 changed lines");
    expect(contributing).toContain("`CLA.md`");
    expect(contributing).toContain("CHANGELOG");
  });
});

describe("issue and pull request templates", () => {
  it("bug.yml has the required checkbox 'I removed company names, people and document text'", () => {
    const bug = read(".github/ISSUE_TEMPLATE/bug.yml");
    expect(bug).toMatch(/- label: I removed company names, people and document text\n\s+required: true/);
    for (const f of ["Version", "Where it runs", "Browser and OS", "Steps", "Expected", "Actual", "Logs"]) {
      expect(bug).toContain(`label: ${f}`);
    }
  });

  it("feature.yml starts with the problem", () => {
    const body = read(".github/ISSUE_TEMPLATE/feature.yml");
    expect(body.indexOf("label: The problem")).toBeGreaterThan(0);
    expect(body.indexOf("label: The problem")).toBeLessThan(body.indexOf("label: Your idea"));
  });

  it("config.yml sets blank_issues_enabled false and links SECURITY.md", () => {
    const c = read(".github/ISSUE_TEMPLATE/config.yml");
    expect(c).toMatch(/^blank_issues_enabled: false$/m);
    expect(c).toContain("SECURITY.md");
  });

  it("role-pack.yml asks for stage flow, levels, typical titles and a reviewer", () => {
    const r = read(".github/ISSUE_TEMPLATE/role-pack.yml");
    for (const f of ["Stage flow", "Levels", "Typical titles", "A reviewer who works in this role"]) expect(r).toContain(`label: ${f}`);
  });

  it("the PR template has one checkbox per item of the good-PR list", () => {
    const t = read(".github/pull_request_template.md");
    const boxes = t.split("\n").filter((l) => l.startsWith("- [ ] "));
    expect(boxes).toHaveLength(GOOD_PR.length);
    GOOD_PR.forEach((item, i) => expect(boxes[i]).toContain(item));
  });
});

describe("owner files", () => {
  it("CODEOWNERS is exactly '* @weeeha'", () => {
    expect(read("CODEOWNERS").trim()).toBe("* @weeeha");
  });

  it("MAINTAINERS.md names weeeha and a 7-day review", () => {
    const m = read("MAINTAINERS.md");
    expect(m).toContain("`weeeha`");
    expect(m).toContain("within 7 days");
  });
});

describe("copy and the project address", () => {
  it("every file passes check:copy", () => {
    const files = ["CONTRIBUTING.md", "MAINTAINERS.md", ".github/pull_request_template.md"].map((f) => ({ path: `docs/${f}.md`, text: read(f) }));
    for (const f of [".github/ISSUE_TEMPLATE/bug.yml", ".github/ISSUE_TEMPLATE/feature.yml", ".github/ISSUE_TEMPLATE/role-pack.yml", ".github/ISSUE_TEMPLATE/config.yml"]) {
      files.push({ path: `docs/${f}.md`, text: read(f) });
    }
    expect(checkCopy(files, [])).toEqual([]);
  });

  it("setProjectEmail replaces the marker in every listed file and rejects a malformed address", () => {
    const input = Object.fromEntries(FILES.map((f: string) => [f, `write to ${MARKER} or ${MARKER}`]));
    const out = setProjectEmail(input, "hello@example.org");
    for (const f of FILES) expect(out[f]).toBe("write to hello@example.org or hello@example.org");
    for (const bad of ["nobody", "a@b", "a b@c.org", "@x.org", ""]) expect(() => setProjectEmail(input, bad)).toThrow();
  });

  it("the committed files still hold the marker, never a personal address", () => {
    expect(read("CONTRIBUTING.md")).toContain(MARKER);
    expect(read(".github/ISSUE_TEMPLATE/config.yml")).toContain(MARKER);
  });
});
