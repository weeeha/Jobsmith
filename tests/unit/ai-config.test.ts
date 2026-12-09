import { describe, expect, it } from "vitest";
import { parseAiConfig } from "@/lib/ai/config";

describe("parseAiConfig", () => {
  it("gives config: null when AI_PROVIDER is unset", () => {
    expect(parseAiConfig({})).toEqual({ ok: true, config: null });
  });

  it("gives config: null when AI_PROVIDER is blank, ignoring every other AI variable", () => {
    expect(parseAiConfig({ AI_PROVIDER: "", ANTHROPIC_API_KEY: "k".repeat(24) })).toEqual({ ok: true, config: null });
  });

  it("rejects an unknown AI_PROVIDER value", () => {
    expect(parseAiConfig({ AI_PROVIDER: "openai" })).toEqual({ ok: false, invalid: ["AI_PROVIDER"] });
  });

  it("requires AI_GATEWAY_API_KEY for gateway, unless VERCEL=1", () => {
    expect(parseAiConfig({ AI_PROVIDER: "gateway" })).toEqual({ ok: false, invalid: ["AI_GATEWAY_API_KEY"] });
    expect(parseAiConfig({ AI_PROVIDER: "gateway", VERCEL: "1" })).toEqual({
      ok: true,
      config: { provider: "gateway", model: "anthropic/claude-haiku-4.5", modelWrite: "anthropic/claude-sonnet-5", apiKey: undefined },
    });
  });

  it("accepts gateway with a key, using the default model", () => {
    const key = "k".repeat(24);
    expect(parseAiConfig({ AI_PROVIDER: "gateway", AI_GATEWAY_API_KEY: key })).toEqual({
      ok: true,
      config: { provider: "gateway", model: "anthropic/claude-haiku-4.5", modelWrite: "anthropic/claude-sonnet-5", apiKey: key },
    });
  });

  it("requires ANTHROPIC_API_KEY for anthropic", () => {
    expect(parseAiConfig({ AI_PROVIDER: "anthropic" })).toEqual({ ok: false, invalid: ["ANTHROPIC_API_KEY"] });
  });

  it("accepts anthropic with a key, using the default model", () => {
    const key = "k".repeat(24);
    expect(parseAiConfig({ AI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: key })).toEqual({
      ok: true,
      config: { provider: "anthropic", model: "claude-haiku-4-5-20251001", modelWrite: "claude-sonnet-5", apiKey: key },
    });
  });

  it("accepts fake with no key needed", () => {
    expect(parseAiConfig({ AI_PROVIDER: "fake" })).toEqual({ ok: true, config: { provider: "fake", model: "fake-extractor", modelWrite: "fake-writer" } });
  });

  it("treats a blank AI_MODEL as unset, using the provider's default", () => {
    expect(parseAiConfig({ AI_PROVIDER: "fake", AI_MODEL: "" })).toEqual({
      ok: true,
      config: { provider: "fake", model: "fake-extractor", modelWrite: "fake-writer" },
    });
  });

  it("rejects an AI_MODEL that does not match the allowed pattern", () => {
    expect(parseAiConfig({ AI_PROVIDER: "fake", AI_MODEL: "bad model!" })).toEqual({ ok: false, invalid: ["AI_MODEL"] });
  });

  it("uses a valid AI_MODEL override in place of the provider's default", () => {
    expect(parseAiConfig({ AI_PROVIDER: "fake", AI_MODEL: "custom-model" })).toEqual({
      ok: true,
      config: { provider: "fake", model: "custom-model", modelWrite: "fake-writer" },
    });
  });

  // Mutation target: without the AI_PROVIDER-unset guard running first, this
  // would fall through into the provider-name check, which rejects
  // `undefined` as an unknown AI_PROVIDER value instead of returning null.
  it("gives config: null for ANTHROPIC_API_KEY alone, with no AI_PROVIDER set", () => {
    expect(parseAiConfig({ ANTHROPIC_API_KEY: "k".repeat(24) })).toEqual({ ok: true, config: null });
  });

  describe("AI_MODEL_WRITE", () => {
    it("defaults per provider when unset or blank", () => {
      const gateway = parseAiConfig({ AI_PROVIDER: "gateway", AI_GATEWAY_API_KEY: "k".repeat(24) });
      expect(gateway).toMatchObject({ ok: true, config: { modelWrite: "anthropic/claude-sonnet-5" } });
      const anthropic = parseAiConfig({ AI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "k".repeat(24), AI_MODEL_WRITE: "" });
      expect(anthropic).toMatchObject({ ok: true, config: { modelWrite: "claude-sonnet-5" } });
      expect(parseAiConfig({ AI_PROVIDER: "fake" })).toMatchObject({ ok: true, config: { modelWrite: "fake-writer" } });
    });

    it("accepts a valid override and leaves AI_MODEL alone", () => {
      expect(parseAiConfig({ AI_PROVIDER: "fake", AI_MODEL_WRITE: "anthropic/claude-opus-5" })).toEqual({
        ok: true,
        config: { provider: "fake", model: "fake-extractor", modelWrite: "anthropic/claude-opus-5" },
      });
    });

    it("rejects a value outside the pattern and names it", () => {
      expect(parseAiConfig({ AI_PROVIDER: "fake", AI_MODEL_WRITE: "bad model!" })).toEqual({
        ok: false,
        invalid: ["AI_MODEL_WRITE"],
      });
    });
  });
  describe("openai-compatible", () => {
    const base = { AI_PROVIDER: "openai-compatible", AI_BASE_URL: "http://192.168.100.2:8080/v1", AI_MODEL: "qwen4-35b-a3b" };

    it("accepts a base URL and a model, with no key, and uses the model for writing too", () => {
      expect(parseAiConfig(base)).toEqual({
        ok: true,
        config: {
          provider: "openai-compatible",
          model: "qwen4-35b-a3b",
          modelWrite: "qwen4-35b-a3b",
          baseUrl: "http://192.168.100.2:8080/v1",
          apiKey: undefined,
        },
      });
    });

    it("names AI_BASE_URL when it is missing, blank or not an http(s) URL", () => {
      for (const AI_BASE_URL of [undefined, "", "   ", "192.168.100.2:8080/v1", "ftp://host/v1"]) {
        expect(parseAiConfig({ ...base, AI_BASE_URL }), String(AI_BASE_URL)).toEqual({ ok: false, invalid: ["AI_BASE_URL"] });
      }
    });

    it("requires AI_MODEL, since a local server has no default", () => {
      expect(parseAiConfig({ ...base, AI_MODEL: undefined })).toEqual({ ok: false, invalid: ["AI_MODEL"] });
      expect(parseAiConfig({ ...base, AI_MODEL: "" })).toEqual({ ok: false, invalid: ["AI_MODEL"] });
      expect(parseAiConfig({ ...base, AI_MODEL: "D:\\models\\qwen.gguf" })).toEqual({ ok: false, invalid: ["AI_MODEL"] });
    });

    it("names every bad variable at once", () => {
      expect(parseAiConfig({ AI_PROVIDER: "openai-compatible", AI_MODEL_WRITE: "bad model!" })).toEqual({
        ok: false,
        invalid: ["AI_BASE_URL", "AI_MODEL", "AI_MODEL_WRITE"],
      });
    });

    it("keeps AI_API_KEY and AI_MODEL_WRITE when set, and drops trailing slashes from the URL", () => {
      expect(
        parseAiConfig({ ...base, AI_BASE_URL: " http://localhost:8080/v1// ", AI_API_KEY: "sk-local", AI_MODEL_WRITE: "qwen-big" }),
      ).toMatchObject({
        ok: true,
        config: { baseUrl: "http://localhost:8080/v1", apiKey: "sk-local", modelWrite: "qwen-big" },
      });
    });

    it("ignores the other providers' keys", () => {
      expect(parseAiConfig({ ...base, ANTHROPIC_API_KEY: "k".repeat(24), AI_GATEWAY_API_KEY: "k".repeat(24) })).toMatchObject({
        ok: true,
        config: { provider: "openai-compatible", apiKey: undefined },
      });
    });
  });
});
