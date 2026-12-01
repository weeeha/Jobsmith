import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { checkCopy, shouldScan } from "../../scripts/check-copy.mjs";

const EM = "—";
const EN = "–";
const rules = (path: string, text: string, words: string[] = []) =>
  checkCopy([{ path, text }], words).map((p) => p.rule);

const SCRIPT = path.join(__dirname, "../../scripts/check-copy.mjs");
const FIXTURES = path.join(__dirname, "../fixtures/check-copy");
const run = (dir: string, ...args: string[]) =>
  spawnSync("node", [SCRIPT, ...args], { cwd: path.join(FIXTURES, dir), encoding: "utf8" });

describe("checkCopy rules", () => {
  it("flags an em dash and an en dash in prose and in a copy module string", () => {
    expect(rules("docs/a.md", `One ${EM} two`)).toEqual(["dash"]);
    expect(rules("docs/a.md", `Pages 1${EN}2`)).toEqual(["dash"]);
    expect(rules("lib/x/copy.ts", `export const A = "Saved ${EM} done";`)).toEqual(["dash"]);
    expect(rules("docs/a.md", "A hyphen - is fine.")).toEqual([]);
  });

  it("flags an exclamation mark inside a string literal but not the logical-not operator in code", () => {
    expect(rules("lib/x/copy.ts", 'export const A = "Done!";')).toEqual(["exclamation"]);
    expect(rules("lib/x/copy.ts", "export const A = `Done ${n}!`;")).toEqual(["exclamation"]);
    expect(rules("lib/x/copy.ts", 'export const A = !flag ? "ok" : "fine";')).toEqual([]);
    expect(rules("lib/x/copy.ts", 'export const A = x !== 1 ? "ok" : "fine";')).toEqual([]);
    expect(rules("lib/x/copy.ts", '// Done!\nexport const A = "ok";')).toEqual([]);
  });

  it("skips fenced code blocks and inline code in Markdown", () => {
    expect(rules("docs/a.md", "Use `a!` here.\n\n```ts\nlet x = !y;\n```\n")).toEqual([]);
    expect(rules("docs/a.md", "Hello there!")).toEqual(["exclamation"]);
  });

  it("flags a banned word as a whole word only", () => {
    expect(rules("docs/a.md", "A seamless flow.", ["seamless"])).toEqual(["word"]);
    expect(rules("docs/a.md", "It works Seamless.", ["seamless"])).toEqual(["word"]);
    expect(rules("docs/a.md", "It runs seamlessly.", ["seamless"])).toEqual([]);
  });

  it("flags 'not just a tool but a partner' and \"it isn't a plan, it's a promise\"", () => {
    expect(rules("docs/a.md", "Not just a tool but a partner.")).toEqual(["not-but"]);
    expect(rules("docs/a.md", "It isn't a plan, it's a promise.")).toEqual(["not-but"]);
  });

  it("accepts 'Do not delete this job.'", () => {
    expect(rules("docs/a.md", "Do not delete this job.")).toEqual([]);
  });

  it("an ignore comment with a reason skips the next line; one without a reason does not", () => {
    const md = (c: string) => `${c}\nHello there!`;
    expect(rules("docs/a.md", md("<!-- check-copy-ignore-next-line: quoted from a bad example -->"))).toEqual([]);
    expect(rules("docs/a.md", md("<!-- check-copy-ignore-next-line: -->"))).toEqual(["exclamation"]);
    const ts = (c: string) => `${c}\nexport const A = "Done!";`;
    expect(rules("lib/x/copy.ts", ts("// check-copy-ignore-next-line: a product name"))).toEqual([]);
    expect(rules("lib/x/copy.ts", ts("// check-copy-ignore-next-line:"))).toEqual(["exclamation"]);
  });

  it("reports the line number of each hit", () => {
    const hits = checkCopy([{ path: "docs/a.md", text: "ok\nok\nBad!\n" }], []);
    expect(hits).toEqual([{ path: "docs/a.md", line: 3, rule: "exclamation", text: "Bad!" }]);
  });
});

describe("shouldScan", () => {
  it("scans only copy modules, content/ and docs/", () => {
    expect(shouldScan(path.join("lib", "prep", "copy.ts"))).toBe(true);
    expect(shouldScan(path.join("app", "x", "messages.ts"))).toBe(true);
    expect(shouldScan(path.join("lib", "prep", "other.ts"))).toBe(false);
    expect(shouldScan(path.join("content", "faq.mdx"))).toBe(true);
    expect(shouldScan(path.join("docs", "design-system.md"))).toBe(true);
    expect(shouldScan(path.join("docs", "screenshots", "board.webp"))).toBe(false);
    expect(shouldScan(path.join("docs", "superpowers", "plans", "p.md"))).toBe(false);
  });
});

describe("check-copy CLI", () => {
  it("exits 1 with path:line: rule: text lines on planted files and scans only copy modules", () => {
    const r = run("bad");
    expect(r.status).toBe(1);
    const lines = r.stdout.split("\n");
    expect(lines).toContain(`app/x/copy.ts:2: dash: export const A = "Saved ${EM} done";`);
    expect(lines.some((l) => l.startsWith("app/x/copy.ts:3: exclamation:"))).toBe(true);
    expect(lines.some((l) => l.startsWith("app/x/copy.ts:4: word:"))).toBe(true);
    expect(lines.some((l) => l.startsWith("app/x/copy.ts:5: not-but:"))).toBe(true);
    expect(lines.some((l) => l.startsWith("app/x/copy.ts:6:"))).toBe(false);
    expect(lines.some((l) => l.startsWith("docs/bad.md:1: dash:"))).toBe(true);
    expect(lines.some((l) => l.startsWith("docs/bad.md:9: exclamation:"))).toBe(true);
    expect(lines.some((l) => l.includes("other.ts"))).toBe(false);
  });

  it("an empty word list prints the notice and exits 0, and fails with --require-words", () => {
    const ok = run("empty");
    expect(ok.status).toBe(0);
    expect(ok.stderr).toContain("check:copy: the banned word list is empty");
    const strict = run("empty", "--require-words");
    expect(strict.status).toBe(1);
    expect(strict.stderr).toContain("check:copy: the banned word list is empty");
  });
});
