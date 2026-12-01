import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Admin shows counts and metadata, never what a person wrote. Reading every file
// under lib/admin for these names is the guard: a query that selects a text column
// or a generation's stored result would need one of them.
export const FORBIDDEN = [
  "body_md",
  "resume_md",
  "posting_md",
  "notes_md",
  "outcome_md",
  "bodyMd",
  "resumeMd",
  "postingMd",
  "notesMd",
  "outcomeMd",
];
const FORBIDDEN_PATTERNS = [/generation\.output\b/, /generation\.inputs\b/, /\.generation\.output\b/];

export function findForbidden(source: string): string[] {
  const hits = FORBIDDEN.filter((name) => source.includes(name));
  for (const pattern of FORBIDDEN_PATTERNS) if (pattern.test(source)) hits.push(pattern.source);
  return hits;
}

describe("lib/admin holds no content columns", () => {
  const dir = path.resolve(__dirname, "../../lib/admin");
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".ts"));

  it("has files to check", () => {
    expect(files.length).toBeGreaterThanOrEqual(4);
  });

  for (const file of files) {
    it(`${file} names none of them`, () => {
      expect(findForbidden(fs.readFileSync(path.join(dir, file), "utf8"))).toEqual([]);
    });
  }

  it("mutation check: a query that selects a document body is caught", () => {
    const source = fs.readFileSync(path.join(dir, "queries.ts"), "utf8");
    expect(findForbidden(`${source}\nconst x = { bodyMd: schema.artifact.bodyMd };`)).toContain("bodyMd");
    expect(findForbidden(`${source}\nconst y = schema.generation.output;`).length).toBeGreaterThan(0);
  });
});
