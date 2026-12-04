import { describe, expect, it } from "vitest";
import { createFakeDriver } from "@/lib/ai/fake";
import { describeScene, scaleFromSize, sceneSchema, SCENE_INSTRUCTIONS, SCENE_TEXT_MAX, SCENE_TEXT_RUNAWAY } from "@/lib/illustrate/scene";
import { DEFAULT_STYLE, ILLUSTRATION_STYLES, STYLE_FAMILY, STYLE_LABELS } from "@/lib/illustrate/values";

const bare = { companyName: "Acme", industry: null, size: null, hq: null, roleTitle: "Product Designer", workMode: null, postingMd: null };

describe("values", () => {
  it("keeps the five styles, labels and families", () => {
    expect(ILLUSTRATION_STYLES).toEqual(["card", "comic", "gpt", "collage", "surreal"]);
    expect(DEFAULT_STYLE).toBe("card");
    expect(STYLE_LABELS.surreal).toBe("Surrealist");
    expect(STYLE_FAMILY).toEqual({ card: "card", collage: "card", comic: "comic", surreal: "surreal", gpt: "gpt" });
  });
});

describe("scaleFromSize", () => {
  it.each([
    ["1-10", "solo"],
    ["11-50", "small"],
    ["201-500", "mid"],
    ["1,001-5,000", "large"],
    ["10000+", "huge"],
    [null, "mid"],
    ["startup", "mid"],
  ] as const)("%s gives %s", (size, scale) => {
    expect(scaleFromSize(size)).toBe(scale);
  });
});

describe("describeScene", () => {
  it("returns a robots scene for Robotics", async () => {
    const r = await describeScene(createFakeDriver(), { ...bare, industry: "Robotics", size: "11-50" }, "u1");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data.scene.place.toLowerCase()).toContain("robot");
      expect(r.data.scene.scale).toBe("small");
    }
  });

  it("works with only company and role", async () => {
    const r = await describeScene(createFakeDriver(), bare, "u1");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data.scene.scale).toBe("mid");
  });

  it("replaces the model scale when size parses", async () => {
    const driver = createFakeDriver({
      describe_scene: () => ({ place: "p", metaphor: "m", scale: "huge", palette: ["#000000", "#111111", "#222222"], mood: "x", outfit: "o", props: "q" }),
    });
    const r = await describeScene(driver, { ...bare, size: "1-10" }, "u1");
    expect(r.ok && r.data.scene.scale).toBe("solo");
  });

  it("trims a field a little over the limit at a word, instead of losing the scene", async () => {
    const props = "a laptop, a mug of coffee, ".repeat(7).trim();
    expect(props.length).toBeGreaterThan(SCENE_TEXT_MAX);
    const driver = createFakeDriver({
      describe_scene: () => ({ place: "p", metaphor: "m", scale: "mid", palette: ["#000000", "#111111", "#222222"], mood: "x", outfit: "o", props }),
    });
    const r = await describeScene(driver, bare, "u1");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data.scene.props.length).toBeLessThanOrEqual(SCENE_TEXT_MAX);
      expect(props.startsWith(r.data.scene.props)).toBe(true);
      expect(r.data.scene.props).not.toMatch(/[\s,]$/);
      expect(sceneSchema.safeParse(r.data.scene).success).toBe(true);
    }
  });

  it("trims a 400 character word with no spaces to the limit", async () => {
    const driver = createFakeDriver({
      describe_scene: () => ({ place: "x".repeat(400), metaphor: "m", scale: "mid", palette: ["#000000", "#111111", "#222222"], mood: "x", outfit: "o", props: "q" }),
    });
    const r = await describeScene(driver, bare, "u1");
    expect(r.ok && r.data.scene.place).toBe("x".repeat(SCENE_TEXT_MAX));
  });

  it("still fails with ai_bad_output on runaway text", async () => {
    const driver = createFakeDriver({
      describe_scene: () => ({ place: "x".repeat(SCENE_TEXT_RUNAWAY + 1), metaphor: "m", scale: "mid", palette: ["#000000", "#111111", "#222222"], mood: "x", outfit: "o", props: "q" }),
    });
    const r = await describeScene(driver, bare, "u1");
    expect(!r.ok && r.code).toBe("ai_bad_output");
  });

  it("cuts the posting to 6000 characters inside posting tags", async () => {
    const driver = createFakeDriver();
    await describeScene(driver, { ...bare, postingMd: "a".repeat(7000) }, "u1");
    const prompt = driver.calls[0].prompt;
    expect(prompt).toMatch(/<posting>\na{6000}\n<\/posting>/);
    expect(driver.calls[0].task).toBe("describe_scene");
  });
});

describe("sceneSchema", () => {
  it("rejects a bad palette colour", () => {
    expect(sceneSchema.safeParse({ place: "p", metaphor: "m", scale: "mid", palette: ["red", "#000000", "#000000"], mood: "x", outfit: "o", props: "q" }).success).toBe(false);
  });
  it("instructions forbid naming the company", () => {
    expect(SCENE_INSTRUCTIONS).toMatch(/do not name the company, real people, real places or brands/i);
  });
});
