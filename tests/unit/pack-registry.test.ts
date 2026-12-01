import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PackError, getRegistry, loadRegistry, setRegistry } from "@/lib/packs/registry";
import { builtinPacks } from "@/lib/packs/builtin";
import validMinimal from "../fixtures/packs/valid-minimal.json";

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const made: string[] = [];
function dirWith(files: Record<string, unknown | string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "packs-"));
  made.push(dir);
  for (const [name, value] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, name), typeof value === "string" ? value : JSON.stringify(value));
  }
  return dir;
}
const pack = (id: string, extra: Json = {}): Json => ({ ...(validMinimal as Json), id, ...extra });

function message(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(PackError);
    expect((error as Error).name).toBe("PackError");
    return (error as Error).message;
  }
  throw new Error("expected a PackError");
}

beforeEach(() => setRegistry(null));
afterEach(() => {
  vi.restoreAllMocks();
  delete process.env.PACKS_DIR;
  setRegistry(null);
  while (made.length) fs.rmSync(made.pop()!, { recursive: true, force: true });
});

describe("pack registry", () => {
  it("loads the built-ins with source 'builtin' when no dir is given", () => {
    const registry = loadRegistry({});
    expect(registry.list().map((e) => e.source)).toEqual(builtinPacks().map(() => "builtin"));
    expect(registry.get("product-design")?.pack.version).toBe(1);
  });

  it("loads every *.json directly inside the dir with source { file }", () => {
    const dir = dirWith({ "b.json": pack("beta-pack"), "a.json": pack("alpha-pack") });
    const registry = loadRegistry({ dir });
    expect(registry.get("alpha-pack")?.source).toEqual({ file: "a.json" });
    expect(registry.get("beta-pack")?.source).toEqual({ file: "b.json" });
    expect(registry.list().map((e) => e.pack.id)).toEqual(["product-design", "alpha-pack", "beta-pack"]);
  });

  it("ignores subfolders and non-json files", () => {
    const dir = dirWith({ "notes.txt": "hello", "ok.json": pack("ok-pack") });
    fs.mkdirSync(path.join(dir, "nested.json"));
    fs.writeFileSync(path.join(dir, "nested.json", "x.json"), "not json");
    expect(loadRegistry({ dir }).list().map((e) => e.pack.id)).toEqual(["product-design", "ok-pack"]);
  });

  it("accepts a PACKS_DIR file that has no seed", () => {
    const { seed: _seed, ...seedless } = pack("seedless-pack");
    void _seed;
    expect(loadRegistry({ dir: dirWith({ "s.json": seedless }) }).get("seedless-pack")).toBeDefined();
  });

  it("fails with 'PACKS_DIR: cannot read the directory' for a missing or unreadable dir", () => {
    expect(message(() => loadRegistry({ dir: path.join(os.tmpdir(), "packs-does-not-exist-xyz") }))).toBe(
      "PACKS_DIR: cannot read the directory",
    );
  });

  it("fails with 'PACKS_DIR: at most 20 pack files' for 21 files", () => {
    const files: Record<string, unknown> = {};
    for (let i = 0; i < 21; i++) files[`p${String(i).padStart(2, "0")}.json`] = pack(`pack-${i}x`);
    expect(message(() => loadRegistry({ dir: dirWith(files) }))).toBe("PACKS_DIR: at most 20 pack files");
  });

  it("fails with 'big.json: file: at most 65536 bytes' for a file over 64 KB", () => {
    const dir = dirWith({ "big.json": " ".repeat(65537) });
    expect(message(() => loadRegistry({ dir }))).toBe("big.json: file: at most 65536 bytes");
  });

  it("fails with 'bad.json: file: not valid JSON'", () => {
    expect(message(() => loadRegistry({ dir: dirWith({ "bad.json": "{ nope" }) }))).toBe("bad.json: file: not valid JSON");
  });

  it("names the file and its first issue: 'sales.json: stages.panel_final.column: at most 24 characters'", () => {
    const bad = pack("sales-pack");
    bad.stages = { ...bad.stages, panel_final: { ...bad.stages.panel_final, column: "x".repeat(25) } };
    expect(message(() => loadRegistry({ dir: dirWith({ "sales.json": bad }) }))).toBe(
      "sales.json: stages.panel_final.column: at most 24 characters",
    );
  });

  it("lists at most five issues, joined by '; ', after one file name", () => {
    const bad = pack("many-issues", {
      version: 0,
      name: "x".repeat(41),
      description: "y".repeat(161),
      schema: "jobsmith-pack/v2",
      a: 1,
      b: 2,
    });
    const text = message(() => loadRegistry({ dir: dirWith({ "many.json": bad }) }));
    expect(text.startsWith("many.json: ")).toBe(true);
    expect(text.slice("many.json: ".length).split("; ")).toHaveLength(5);
  });

  it("rejects an id used by a built-in: 'sales.json: id: already used by product-design'", () => {
    expect(message(() => loadRegistry({ dir: dirWith({ "sales.json": pack("product-design") }) }))).toBe(
      "sales.json: id: already used by product-design",
    );
  });

  it("rejects an id used by another file, naming the second file in sorted order", () => {
    const dir = dirWith({ "b.json": pack("same-id"), "a.json": pack("same-id") });
    expect(message(() => loadRegistry({ dir }))).toBe("b.json: id: already used by a.json");
  });

  it("emits one [packs] line with ids, versions and sources and no prompt text", () => {
    const planted = "SECRET ADDENDUM TEXT";
    const withPrompt = pack("prompted-pack");
    withPrompt.prompts = { ...withPrompt.prompts, scoreFit: planted };
    process.env.PACKS_DIR = dirWith({ "prompted.json": withPrompt });
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    getRegistry();
    expect(info).toHaveBeenCalledTimes(1);
    const [tag, payload] = info.mock.calls[0] as [string, string];
    expect(tag).toBe("[packs]");
    expect(JSON.parse(payload)).toEqual({
      packs: [
        { id: "product-design", version: 1, source: "builtin" },
        { id: "prompted-pack", version: 1, source: "prompted.json" },
      ],
    });
    expect(payload).not.toContain(planted);
  });

  it("getRegistry memoizes and reads PACKS_DIR once", () => {
    process.env.PACKS_DIR = dirWith({ "a.json": pack("alpha-pack") });
    vi.spyOn(console, "info").mockImplementation(() => {});
    const readdir = vi.spyOn(fs, "readdirSync");
    expect(getRegistry()).toBe(getRegistry());
    expect(readdir).toHaveBeenCalledTimes(1);
  });
});
