import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { findViolations } from "../../scripts/check-tokens.mjs";

describe("report components", () => {
  it.each(["funnel", "reports"])("no raw color or palette class appears in components/%s", (folder) => {
    const dir = path.join(process.cwd(), "components", folder);
    const names = readdirSync(dir);
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) {
      const violations = findViolations(path.join("components", folder, name), readFileSync(path.join(dir, name), "utf8"));
      expect(violations, name).toEqual([]);
    }
  });

  it("the check catches a planted raw color", () => {
    expect(findViolations("components/reports/planted.tsx", 'export const x = <p className="text-[#ff0000] bg-red-500" />;').length).toBeGreaterThan(0);
  });
});
