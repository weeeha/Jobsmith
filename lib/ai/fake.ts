import type { AiDriver, AiErrorCode, AiRequest, AiTask } from "./driver";
import type { PostingFields } from "@/lib/intake/values";
import type { ScoreOutput } from "./score-fit";
import type { Scene } from "@/lib/illustrate/scene";
import { scaleFromSize } from "@/lib/illustrate/scene";

export const FAKE_MODEL_ID = "fake-extractor";
export type FakeHandler = (request: AiRequest<unknown>) => unknown | { error: AiErrorCode };

export function fakeExtractFields(prompt: string): PostingFields {
  const body = /<posting>\n([\s\S]*)\n<\/posting>/.exec(prompt)?.[1] ?? prompt;
  const line = (label: string) => new RegExp(`^${label}:\\s*(.+)$`, "im").exec(body)?.[1]?.trim() ?? null;
  const mode = line("Work mode")?.toLowerCase();
  return {
    companyName: line("Company"),
    roleTitle: line("Role"),
    location: line("Location"),
    workMode: mode === "remote" || mode === "hybrid" || mode === "onsite" ? mode : null,
    compMin: null,
    compMax: null,
    compCurrency: null,
  };
}

export const FAKE_SCORE_DEFAULT = 64;

/**
 * A deterministic score for tests and the end to end server. Only the
 * <posting> text is read, so a line in the resume cannot steer it:
 * `Fit score: 81` gives 81, `Fit score: fail` gives an error, anything else 64.
 */
export function fakeScoreFit(prompt: string): ScoreOutput | { error: AiErrorCode } {
  const posting = /<posting>\n([\s\S]*?)\n<\/posting>/.exec(prompt)?.[1] ?? "";
  const value = /^Fit score:\s*(\S+)\s*$/im.exec(posting)?.[1]?.toLowerCase();
  if (value === "fail") return { error: "ai_error" };
  const score = value !== undefined && /^\d{1,3}$/.test(value) ? Math.min(100, Number(value)) : FAKE_SCORE_DEFAULT;
  return {
    score,
    summary: "A test score from the fake driver.",
    pros: ["The role matches your titles."],
    cons: ["The posting does not state pay."],
  };
}

export const FAKE_SCORE_WAIT_MAX_MS = 30_000;

/**
 * How long the fake driver holds a score before answering, so an end to end
 * test can see the "scoring" state: a `Fit wait: 3000` line in the <posting>
 * text, capped at thirty seconds. No line means no wait.
 */
export function fakeScoreWaitMs(prompt: string): number {
  const posting = /<posting>\n([\s\S]*?)\n<\/posting>/.exec(prompt)?.[1] ?? "";
  const value = /^Fit wait:\s*(\d{1,6})\s*$/im.exec(posting)?.[1];
  return value === undefined ? 0 : Math.min(FAKE_SCORE_WAIT_MAX_MS, Number(value));
}

/**
 * A fixed scene chosen by keyword in the prompt (robot, film, bank, else a
 * generic studio). Scale comes from a `Size:` line when present.
 */
export function fakeDescribeScene(prompt: string): Scene {
  const lower = prompt.toLowerCase();
  const size = /^Size:\s*(.+)$/im.exec(prompt)?.[1]?.trim() ?? null;
  const scale = size === null || size === "Not stated" ? "mid" : scaleFromSize(size);
  const base = { scale } as const;
  if (lower.includes("robot")) {
    return { ...base, place: "grassy hill at dawn beside a small garage lab full of friendly robots", metaphor: "sits in the open palm of a friendly giant robot, sketching", palette: ["#9fd3a8", "#f2c56b", "#5c7fa3"], mood: "scrappy, hands-on", outfit: "work apron over a hoodie", props: "notebook with a robot sketch" };
  }
  if (lower.includes("film")) {
    return { ...base, place: "quiet back lot of a film studio at golden hour", metaphor: "pins storyboard frames along a long clothesline between two lamp posts", palette: ["#e8a87c", "#41486b", "#f4e3c1"], mood: "warm, cinematic", outfit: "linen jacket with rolled sleeves", props: "stack of storyboard cards" };
  }
  if (lower.includes("bank")) {
    return { ...base, place: "marble hall of an old bank turned into a bright open studio", metaphor: "arranges glowing coins into a calm map of a river", palette: ["#2f4858", "#86bbd8", "#f6ae2d"], mood: "calm, trustworthy", outfit: "crisp shirt and a knitted vest", props: "tablet with a coin map" };
  }
  return { ...base, place: "sunlit design studio with long desks and tall windows", metaphor: "sketches a path of stepping stones across a quiet pond", palette: ["#a8c5d1", "#f0d9b5", "#6b8f71"], mood: "focused, friendly", outfit: "plain sweater and jeans", props: "sketchbook and a pencil" };
}

// One default per task. Typed as a full record so that adding a task to
// AI_TASKS without a fake default fails the type check.
export const FAKE_DEFAULTS: Record<AiTask, FakeHandler> = {
  extract_posting: (request) => fakeExtractFields(request.prompt),
  score_fit: (request) => fakeScoreFit(request.prompt),
  describe_scene: (request) => fakeDescribeScene(request.prompt),
};

function isErrorResult(value: unknown): value is { error: AiErrorCode } {
  return typeof value === "object" && value !== null && "error" in value;
}

export function createFakeDriver(handlers?: Partial<Record<AiTask, FakeHandler>>): AiDriver & { calls: AiRequest<unknown>[] } {
  const calls: AiRequest<unknown>[] = [];
  return {
    name: "fake",
    modelId: FAKE_MODEL_ID,
    calls,
    async generate<T>(request: AiRequest<T>) {
      calls.push(request as AiRequest<unknown>);
      const wait = request.task === "score_fit" ? fakeScoreWaitMs(request.prompt) : 0;
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      const handler = handlers?.[request.task] ?? FAKE_DEFAULTS[request.task];
      const raw = handler(request as AiRequest<unknown>);
      if (isErrorResult(raw)) {
        return { ok: false as const, code: raw.error, message: raw.error };
      }
      const parsed = request.schema.safeParse(raw);
      if (!parsed.success) {
        return { ok: false as const, code: "ai_bad_output" as const, message: "ai_bad_output" };
      }
      return {
        ok: true as const,
        data: { object: parsed.data, modelId: FAKE_MODEL_ID, usage: { inputTokens: null, outputTokens: null } },
      };
    },
  };
}
