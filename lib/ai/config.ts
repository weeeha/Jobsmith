// Operator variables this module reads (see tests/unit/env-inventory.test.ts).
// VERCEL is a platform variable and stays out.
export const ENV_NAMES = [
  "AI_PROVIDER",
  "AI_GATEWAY_API_KEY",
  "ANTHROPIC_API_KEY",
  "AI_MODEL",
  "AI_MODEL_WRITE",
] as const;

export const AI_PROVIDERS = ["gateway", "anthropic", "fake"] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

export const DEFAULT_MODELS: Record<AiProvider, string> = {
  gateway: "anthropic/claude-haiku-4.5",
  anthropic: "claude-haiku-4-5-20251001",
  fake: "fake-extractor",
};

// The model that writes the four generated documents; AI_MODEL stays the small
// one that reads postings and scores fit.
export const DEFAULT_WRITE_MODELS: Record<AiProvider, string> = {
  gateway: "anthropic/claude-sonnet-5",
  anthropic: "claude-sonnet-5",
  fake: "fake-writer",
};

export type AiConfig =
  | { provider: "gateway"; model: string; modelWrite: string; apiKey: string | undefined }
  | { provider: "anthropic"; model: string; modelWrite: string; apiKey: string }
  | { provider: "fake"; model: string; modelWrite: string };

const MODEL_PATTERN = /^[A-Za-z0-9._:/-]{1,100}$/;

export function parseAiConfig(
  source: Record<string, string | undefined>,
): { ok: true; config: AiConfig | null } | { ok: false; invalid: string[] } {
  const providerRaw = source.AI_PROVIDER;
  // Unset or blank means AI is off, on purpose: a developer's shell
  // ANTHROPIC_API_KEY must never send postings anywhere by accident, so
  // every other AI variable is ignored once this guard fires.
  if (!providerRaw) return { ok: true, config: null };

  if (!(AI_PROVIDERS as readonly string[]).includes(providerRaw)) {
    return { ok: false, invalid: ["AI_PROVIDER"] };
  }
  const provider = providerRaw as AiProvider;

  const invalid: string[] = [];
  let model = DEFAULT_MODELS[provider];
  // Blank means unset, the same as AI_PROVIDER above: uncommenting
  // "# AI_MODEL=" in .env.example must fall back to the provider's own
  // default rather than reading as an invalid override.
  if (source.AI_MODEL) {
    if (!MODEL_PATTERN.test(source.AI_MODEL)) invalid.push("AI_MODEL");
    else model = source.AI_MODEL;
  }

  let modelWrite = DEFAULT_WRITE_MODELS[provider];
  if (source.AI_MODEL_WRITE) {
    if (!MODEL_PATTERN.test(source.AI_MODEL_WRITE)) invalid.push("AI_MODEL_WRITE");
    else modelWrite = source.AI_MODEL_WRITE;
  }

  if (provider === "gateway") {
    const apiKey = source.AI_GATEWAY_API_KEY;
    if (!apiKey && source.VERCEL !== "1") invalid.push("AI_GATEWAY_API_KEY");
    if (invalid.length > 0) return { ok: false, invalid };
    return { ok: true, config: { provider: "gateway", model, modelWrite, apiKey } };
  }
  if (provider === "anthropic") {
    const apiKey = source.ANTHROPIC_API_KEY;
    // Returns as soon as the key is missing, rather than falling through to
    // the shared invalid.length check below: unlike gateway's apiKey (which
    // stays optional in AiConfig), anthropic's must narrow to `string`
    // before it can be used in the config object.
    if (!apiKey) {
      invalid.push("ANTHROPIC_API_KEY");
      return { ok: false, invalid };
    }
    if (invalid.length > 0) return { ok: false, invalid };
    return { ok: true, config: { provider: "anthropic", model, modelWrite, apiKey } };
  }
  if (invalid.length > 0) return { ok: false, invalid };
  return { ok: true, config: { provider: "fake", model, modelWrite } };
}
