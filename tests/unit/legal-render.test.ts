import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { renderLegal } from "@/lib/legal/render";

const values = { operator: "Northwind Traders Ltd", contact: "privacy@northwind.example", effective: "2026-12-01", processors: "TABLE" };
const read = (name: string) => readFileSync(path.join(process.cwd(), "content/legal", name), "utf8");

describe("renderLegal", () => {
  it("fills all four placeholders", () => {
    const out = renderLegal("{{operator}} {{contact}} {{effective}} {{processors}} {{ operator }}", values);
    expect(out).toBe("Northwind Traders Ltd privacy@northwind.example 2026-12-01 TABLE Northwind Traders Ltd");
  });

  it("throws on an unknown placeholder", () => {
    expect(() => renderLegal("Hello {{nope}}", values)).toThrow(/Unknown legal placeholder/);
  });

  it("throws when a brace pair is left over", () => {
    expect(() => renderLegal("{{operator}} and {{ 1 }}", values)).toThrow(/unfilled/);
  });

  it.each(["privacy.md", "terms.md"])("the %s template renders with every placeholder known and carries no operator name", (file) => {
    const template = read(file);
    expect(template).not.toContain("Northwind Traders Ltd");
    expect(() => renderLegal(template, values)).not.toThrow();
    expect(renderLegal(template, values)).toContain("Northwind Traders Ltd");
    expect(template).not.toContain("!");
    expect(template).not.toContain("—");
  });
});
