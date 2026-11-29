import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Bridge part two moves open refresh requests into work_request and drops the
// two artifact columns. Until then exactly one module writes them and one
// reads them; every other file gets requests through lib/research/refresh.ts.
const ROOT = path.resolve(__dirname, "../..");
const NAMES = ["refreshRequestedAt", "refreshNote", "refresh_requested_at", "refresh_note"];
const ALLOWED = [
  "lib/db/schema/artifact.ts",
  "lib/db/migrations/",
  "lib/artifacts/refresh-columns.ts",
  "lib/research/refresh.ts",
  "tests/unit/refresh-columns-boundary.test.ts",
  "tests/integration/refresh-columns.test.ts",
  "tests/integration/research-refresh.test.ts",
  "tests/integration/migrations.test.ts",
  "tests/unit/bridge-documents.test.ts",
];
const SKIP_DIRS = new Set(["node_modules", ".next", "__snapshots__"]);
const EXTENSIONS = new Set([".ts", ".tsx", ".js", ".mjs", ".sql", ".json"]);

function walk(dir: string, out: string[]): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (EXTENSIONS.has(path.extname(entry.name))) out.push(full);
  }
  return out;
}

export function findOutsiders(files: { rel: string; text: string }[]): string[] {
  return files
    .filter((f) => !ALLOWED.some((a) => f.rel === a || (a.endsWith("/") && f.rel.startsWith(a))))
    .filter((f) => NAMES.some((n) => f.text.includes(n)))
    .map((f) => f.rel);
}

describe("the refresh columns have one writer and one reader", () => {
  it("finds a planted mention (the check can fail)", () => {
    expect(findOutsiders([{ rel: "lib/other.ts", text: "row.refreshNote" }])).toEqual(["lib/other.ts"]);
    expect(findOutsiders([{ rel: "lib/research/refresh.ts", text: "row.refreshNote" }])).toEqual([]);
  });

  it("only the schema, the migrations, lib/artifacts/refresh-columns.ts and lib/research/refresh.ts mention them", () => {
    const files = ["lib", "app", "components", "cli", "tests"]
      .flatMap((d) => walk(path.join(ROOT, d), []))
      .map((f) => ({ rel: path.relative(ROOT, f), text: fs.readFileSync(f, "utf8") }));
    expect(files.length).toBeGreaterThan(100);
    expect(findOutsiders(files)).toEqual([]);
  });
});
