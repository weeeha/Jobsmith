import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const env = vi.fn();
const getRegistry = vi.fn();
vi.mock("@/lib/env", () => ({ env }));
vi.mock("@/lib/packs/registry", () => ({ getRegistry }));

const original = process.env.NEXT_RUNTIME;
beforeEach(() => {
  env.mockReset();
  getRegistry.mockReset();
});
afterEach(() => {
  if (original === undefined) delete process.env.NEXT_RUNTIME;
  else process.env.NEXT_RUNTIME = original;
});

describe("register", () => {
  it("register() runs env() and the registry once under the node runtime", async () => {
    process.env.NEXT_RUNTIME = "nodejs";
    const { register } = await import("../../instrumentation");
    await register();
    expect(env).toHaveBeenCalledTimes(1);
    expect(getRegistry).toHaveBeenCalledTimes(1);
  });

  it("register() does nothing under the edge runtime", async () => {
    process.env.NEXT_RUNTIME = "edge";
    const { register } = await import("../../instrumentation");
    await register();
    expect(env).not.toHaveBeenCalled();
    expect(getRegistry).not.toHaveBeenCalled();
  });

  it("a bad PACKS_DIR makes register() reject with the PackError message", async () => {
    process.env.NEXT_RUNTIME = "nodejs";
    getRegistry.mockImplementation(() => {
      throw Object.assign(new Error("broken.json: stages.panel_final.column: at most 24 characters"), {
        name: "PackError",
      });
    });
    const { register } = await import("../../instrumentation");
    await expect(register()).rejects.toThrow("broken.json: stages.panel_final.column: at most 24 characters");
  });
});
