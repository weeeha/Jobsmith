import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({
  env: () => ({ AI: { provider: "fake", model: "fake-extractor", modelWrite: "fake-writer" }, TRUSTED_ORIGINS: [] }),
}));
vi.mock("@/lib/hosted/features", () => ({ features: () => ({ hosted: false }) }));
vi.mock("@/lib/ai", () => ({ getAiDriver: () => null }));

const { generateDeps, hostedGate } = await import("@/lib/generate/deps");
const { freeMeter } = await import("@/lib/credits/meter");

describe("generateDeps", () => {
  it("wires the driver, the free meter, a clock and the write model", () => {
    const deps = generateDeps();
    expect(deps.ai).toBeNull();
    expect(deps.meter).toBe(freeMeter);
    expect(deps.modelWrite).toBe("fake-writer");
    expect(deps.now()).toBeInstanceOf(Date);
    expect(deps.gate).toBe(hostedGate);
  });

  it("lets everything through when HOSTED is unset", async () => {
    // The scope is never read on a self-hosted copy.
    const never = new Proxy({}, { get() { throw new Error("touched"); } }) as never;
    expect(await hostedGate(never)).toEqual({ ok: true });
  });
});
