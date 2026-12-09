// Operator variables this module reads (see tests/unit/env-inventory.test.ts).
// VERCEL is a platform variable and stays out.
export const ENV_NAMES = [
  "AI_PROVIDER",
  "AI_GATEWAY_API_KEY",
  "ANTHROPIC_API_KEY",
  "AI_MODEL",
  "AI_MODEL_WRITE",
  "AI_BASE_URL",
  "AI_API_KEY",
] as const;

export const AI_PROVIDERS = ["gateway", "anthropic", "openai-compatible", "fake"] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

// openai-compatible has no defaults: AI_MODEL names whatever model the
// operator's own server runs, so it is required for that provider.
type ProviderWithDefaults = Exclude<AiProvider, "openai-compatible">;

export const DEFAULT_MODELS: Record<ProviderWithDefaults, string> = {
  gateway: "anthropic/claude-haiku-4.5",
  anthropic: "claude-haiku-4-5-20251001",
  fake: "fake-extractor",
};

// The model that writes the four generated documents; AI_MODEL stays the small
// one that reads postings and scores fit.
export const DEFAULT_WRITE_MODELS: Record<ProviderWithDefaults, string> = {
  gateway: "anthropic/claude-sonnet-5",
  anthropic: "claude-sonnet-5",
  fake: "fake-writer",
};

export type AiConfig =
  | { provider: "gateway"; model: string; modelWrite: string; apiKey: string | undefined }
  | { provider: "anthropic"; model: string; modelWrite: string; apiKey: string }
  | { provider: "openai-compatible"; model: string; modelWrite: string; baseUrl: string; apiKey: string | undefined }
  | { provider: "fake"; model: string; modelWrite: string };

const MODEL_PATTERN = /^[A-Za-z0-9._:/-]{1,100}$/;

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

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

  if (provider === "openai-compatible") return parseOpenAiCompatible(source);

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

// The operator's own server, such as llama-server on a machine on the same
// network. AI_MODEL is required rather than read from the server's /v1/models:
// parsing stays offline, a server stopped at boot cannot break startup, and
// llama-server answers there with a file path, not a name worth storing next
// to each result. AI_MODEL_WRITE falls back to AI_MODEL, since one local
// server usually runs one model.
function parseOpenAiCompatible(
  source: Record<string, string | undefined>,
): { ok: true; config: AiConfig } | { ok: false; invalid: string[] } {
  const invalid: string[] = [];
  const baseUrl = source.AI_BASE_URL?.trim();
  if (!baseUrl || !isHttpUrl(baseUrl)) invalid.push("AI_BASE_URL");
  const model = source.AI_MODEL;
  if (!model || !MODEL_PATTERN.test(model)) invalid.push("AI_MODEL");
  const modelWrite = source.AI_MODEL_WRITE || model;
  if (source.AI_MODEL_WRITE && !MODEL_PATTERN.test(source.AI_MODEL_WRITE)) invalid.push("AI_MODEL_WRITE");
  if (invalid.length > 0 || !baseUrl || !model || !modelWrite) return { ok: false, invalid };
  return {
    ok: true,
    config: {
      provider: "openai-compatible",
      model,
      modelWrite,
      baseUrl: baseUrl.replace(/\/+$/, ""),
      apiKey: source.AI_API_KEY || undefined,
    },
  };
}
