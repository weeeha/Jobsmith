import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { checkPackHashes, packFileHash } from "@/lib/packs/hash";

const packsDir = path.resolve(process.cwd(), "packs");
const productDesignText = readFileSync(path.join(packsDir, "product-design.json"), "utf8");
const recorded = JSON.parse(readFileSync(path.join(packsDir, "pack-hashes.json"), "utf8")) as Record<string, string>;

describe("pack hash guard", () => {
  it("records every built-in as id@version with its sha256", () => {
    expect(recorded["product-design@1"]).toBe(packFileHash(productDesignText.replace(/\r\n/g, "\n")));
    expect(checkPackHashes({ "product-design@1": productDesignText }, recorded)).toEqual([]);
  });

  it("fails with 'bump the version, then run pnpm packs:hash' when content changes at the same version", () => {
    const mutated = productDesignText.replace("Product design", "Product designing");
    const problems = checkPackHashes({ "product-design@1": mutated }, recorded);
    expect(problems).toHaveLength(1);
    expect(problems[0].message).toContain("bump the version, then run pnpm packs:hash");
  });

  it("fails for a built-in with no recorded hash", () => {
    const problems = checkPackHashes({ "new-pack@1": "{}" }, recorded);
    expect(problems[0].message).toContain("run pnpm packs:hash");
  });

  it("treats CRLF and LF checkouts as the same content", () => {
    expect(packFileHash("a\r\nb\r\n")).toBe(packFileHash("a\nb\n"));
  });
});
