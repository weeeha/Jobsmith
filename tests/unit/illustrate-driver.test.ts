import { afterEach, describe, expect, it } from "vitest";
import { readFileSync, readdirSync, rmSync, mkdtempSync, readFileSync as read } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createFakeImageDriver, fakeImageCalls } from "@/lib/illustrate/drivers/fake";
import { createLocalImageDriver } from "@/lib/illustrate/drivers/local";
import { toWebp } from "@/lib/illustrate/webp";

const fixture = path.join(process.cwd(), "tests/fixtures/illustrate/fake-image.png");
const stub = path.join(process.cwd(), "tests/fixtures/illustrate/stub-image.sh");
const fixtureBytes = new Uint8Array(readFileSync(fixture));

afterEach(() => {
  fakeImageCalls.length = 0;
});

describe("fake image driver", () => {
  it("returns the fixture bytes and records the request", async () => {
    const driver = createFakeImageDriver();
    const result = await driver.generate({ prompt: "a desk", refs: [new Uint8Array([1])], timeoutMs: 1000 });
    expect(driver.name).toBe("fake");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.modelId).toBe("fake-image");
      expect(Buffer.from(result.data.png).equals(Buffer.from(fixtureBytes))).toBe(true);
    }
    expect(fakeImageCalls).toHaveLength(1);
    expect(fakeImageCalls[0].prompt).toBe("a desk");
    expect(fakeImageCalls[0].refs).toHaveLength(1);
  });

  it("refuses a prompt containing REFUSE", async () => {
    const result = await createFakeImageDriver().generate({ prompt: "x REFUSE", refs: [], timeoutMs: 1000 });
    expect(result).toMatchObject({ ok: false, code: "image_refused" });
  });
});

describe("local image driver", () => {
  const driver = createLocalImageDriver(stub);

  it("returns the png the command wrote", async () => {
    const result = await driver.generate({ prompt: "a desk", refs: [], timeoutMs: 20_000 });
    expect(driver.name).toBe("local");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.modelId).toBe("codex-image");
      expect(Buffer.from(result.data.png).equals(Buffer.from(fixtureBytes))).toBe(true);
    }
  });

  it("passes one -r per ref and the landscape size", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "stub-log-"));
    const log = path.join(dir, "log");
    process.env.STUB_LOG = log;
    try {
      const refs = [new Uint8Array(fixtureBytes), new Uint8Array(fixtureBytes)];
      const result = await driver.generate({ prompt: "a desk", refs, timeoutMs: 20_000 });
      expect(result.ok).toBe(true);
      expect(read(log, "utf8").trim()).toBe("size=landscape refs=2");
    } finally {
      delete process.env.STUB_LOG;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("maps exit 3 to image_refused", async () => {
    const result = await driver.generate({ prompt: "REFUSE", refs: [], timeoutMs: 20_000 });
    expect(result).toMatchObject({ ok: false, code: "image_refused" });
  });

  it("maps a timeout to image_timeout", async () => {
    const result = await driver.generate({ prompt: "SLOW", refs: [], timeoutMs: 500 });
    expect(result).toMatchObject({ ok: false, code: "image_timeout" });
  });

  it("maps a missing command file to image_error", async () => {
    const result = await createLocalImageDriver("/nonexistent/codex-image.sh").generate({
      prompt: "a desk",
      refs: [],
      timeoutMs: 20_000,
    });
    expect(result).toMatchObject({ ok: false, code: "image_error" });
  });

  it("removes its temp folder afterwards", async () => {
    const count = () => readdirSync(tmpdir()).filter((n) => n.startsWith("jobsmith-illustrate-")).length;
    const before = count();
    await driver.generate({ prompt: "a desk", refs: [new Uint8Array(fixtureBytes)], timeoutMs: 20_000 });
    await driver.generate({ prompt: "REFUSE", refs: [], timeoutMs: 20_000 });
    expect(count()).toBe(before);
  });
});

describe("toWebp", () => {
  it("returns a smaller RIFF webp", async () => {
    const webp = await toWebp(fixtureBytes);
    expect(Buffer.from(webp.subarray(0, 4)).toString("ascii")).toBe("RIFF");
    expect(Buffer.from(webp.subarray(8, 12)).toString("ascii")).toBe("WEBP");
    expect(webp.length).toBeLessThan(fixtureBytes.length);
  });
});
