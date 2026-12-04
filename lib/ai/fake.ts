import type { AiDriver, AiErrorCode, AiRequest, AiTask, WriteRequest } from "./driver";
import type { PostingFields } from "@/lib/intake/values";
import type { ScoreOutput } from "./score-fit";
import type { Scene } from "@/lib/illustrate/scene";
import { scaleFromSize } from "@/lib/illustrate/scene";
import { readMeFromMarkdown } from "@/lib/me/from-markdown";

export const FAKE_MODEL_ID = "fake-extractor";
export const FAKE_WRITE_MODEL_ID = "fake-writer";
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

function resumeBody(prompt: string): string {
  return /<resume>\n([\s\S]*?)\n<\/resume>/.exec(prompt)?.[1] ?? prompt;
}

const csv = (value: string | undefined): string[] =>
  value === undefined ? [] : value.split(",").map((v) => v.trim()).filter((v) => v.length > 0);

/**
 * A deterministic resume cleanup for tests and the end to end server. Only the
 * <resume> text is read. The cleaned text echoes it; `Cleaned: drop` drops every
 * third word (a failed coverage check) and `Resume fail` gives an error.
 * `Headline:`, `Titles:`, `Locations:`, `Seniority:` and `Work modes:` lines
 * steer the suggestions; without them the headline is the first plain line.
 */
export function fakeExtractResume(prompt: string) {
  const body = resumeBody(prompt);
  if (/^Resume fail\s*$/im.test(body)) return { error: "ai_error" as const };
  const line = (label: string) => new RegExp(`^${label}:\\s*(.+)$`, "im").exec(body)?.[1]?.trim();
  let n = 0;
  const resumeMd = /^Cleaned:\s*drop\s*$/im.test(body)
    ? body.replace(/\S+/g, (word) => (++n % 3 === 0 ? "" : word))
    : body;
  const plain = body.split("\n").find((l) => l.trim() !== "" && !/^[#\-]/.test(l) && !/^[A-Za-z ]+:\s/.test(l));
  return {
    resumeMd,
    headline: line("Headline") ?? plain?.trim() ?? "Product designer",
    titles: line("Titles") === undefined ? ["Product Designer"] : csv(line("Titles")),
    seniority: csv(line("Seniority")),
    locations: csv(line("Locations")),
    workModes: csv(line("Work modes")),
  };
}

/**
 * A deterministic Me reading for tests and the end to end server: the headings
 * reader run on the <resume> text. A `Resume fail` line gives an error, as for
 * the resume cleanup.
 */
export function fakeExtractMe(prompt: string) {
  const body = resumeBody(prompt);
  if (/^Resume fail\s*$/im.test(body)) return { error: "ai_error" as const };
  const s = readMeFromMarkdown(body);
  return {
    name: s.name ?? "",
    location: s.location ?? "",
    about: s.about ?? "",
    links: s.links ?? [],
    experience: s.experience ?? [],
    skills: s.skills ?? [],
    education: s.education ?? [],
  };
}

export const FAKE_WRITE_WAIT_MAX_MS = 30_000;
const ERROR_CODES: readonly AiErrorCode[] = ["ai_timeout", "ai_bad_output", "ai_error", "ai_truncated"];

function directive(text: string, label: string): string | undefined {
  return new RegExp(`^${label}:\\s*(.+?)\\s*$`, "im").exec(text)?.[1];
}

/** How long the fake writer holds a reply: a `Fake wait: 3000` line anywhere in the text, capped at 30 seconds. */
export function fakeWriteWaitMs(text: string): number {
  const value = /^Fake wait:\s*(\d{1,6})\s*$/im.exec(text)?.[1];
  return value === undefined ? 0 : Math.min(FAKE_WRITE_WAIT_MAX_MS, Number(value));
}

function fakeBank(text: string): string {
  if (/^Fake bank:\s*none\s*$/im.test(text)) return "## Questions\n\nNothing could be written.\n";
  const asked = Number(directive(text, "Questions") ?? "10");
  const count = Number.isInteger(asked) && asked > 0 ? Math.min(asked, 40) : 10;
  const out = ["## Questions", ""];
  for (let n = 1; n <= count; n += 1) {
    out.push(
      `### ${n}. "Tell me about a project that shaped how you work (${n})."`,
      "",
      `**Say:** I led the shipment tracking redesign at Northwind Traders and tested it with dispatchers every week (${n}).`,
      "",
      "**Spine:** problem, what I did, what changed",
      "",
      '**Follow-up: "What would you do differently?"**',
      "",
      "**Say:** I would involve the warehouse team sooner.",
      "",
      "**Last line:** That work taught me to test early.",
      "",
    );
  }
  return `${out.join("\n")}\n`;
}

function fakeCv(text: string): string {
  const invented = /^Fake cv:\s*invented\s*$/im.test(text);
  // Echo the first role heading of the resume in the prompt, so a normal fake CV
  // never trips the company check against whatever resume the test used.
  const resume = /<resume>\n([\s\S]*?)\n<\/resume>/.exec(text)?.[1] ?? "";
  const role = /^### (.+, .+)$/m.exec(resume)?.[1] ?? "Product Designer, Northwind Traders";
  return [
    "# Riley Example",
    "",
    "Product designer based in Montreal",
    "",
    "## Summary",
    "",
    "Designer of tools for logistics teams. Led a tracking redesign and a shared component library.",
    "",
    "## Experience",
    "",
    `### ${role}`,
    "",
    "2022 to now",
    "",
    "- Led the shipment tracking redesign.",
    "- Ran weekly usability sessions with dispatchers.",
    ...(invented ? ["", "### Lead Designer, Contoso Imaginary", "", "2019 to 2022", "", "- Shipped a booking flow."] : []),
    "",
    "## Skills",
    "",
    "Interaction design, prototyping, user research",
    "",
  ].join("\n");
}

function fakeLetter(text: string): string {
  const long = /^Fake letter:\s*long\s*$/im.test(text);
  const paragraph =
    "I design tools for logistics teams, and your posting describes the kind of work I enjoy most. At Northwind Traders I led the redesign of a shipment tracking dashboard and tested it with dispatchers every week.";
  const body = long ? Array(12).fill(paragraph) : [paragraph, paragraph, paragraph];
  return ["Dear hiring team,", "", ...body.flatMap((p) => [p, ""]), "Kind regards,", "Riley Example", ""].join("\n");
}

function fakeBrief(): string {
  return [
    "## What they need",
    "",
    "- Someone to own a tracking dashboard end to end.",
    "",
    "## Where you match",
    "",
    "- You led a similar redesign and ran weekly sessions with users.",
    "",
    "## Gaps and how to address them",
    "",
    "- The posting does not state team size. Ask in the first call.",
    "",
    "## Angle for the application",
    "",
    "Lead with the tracking redesign.",
    "",
    "## Questions to ask them",
    "",
    "- How are design and engineering split on this team?",
    "",
  ].join("\n");
}

/**
 * A fixed valid document per write task for tests and the end to end server.
 * Lines anywhere in the text steer it: `Fake wait: <ms>`, `Fake fail: <code>`,
 * `Fake bank: none`, `Fake cv: invented`, `Fake letter: long`, and
 * `Questions: N` for the bank.
 */
export function fakeWriteMarkdown(task: AiTask, text: string): string | { error: AiErrorCode } {
  const failure = directive(text, "Fake fail");
  if (failure !== undefined) {
    const code = failure.toLowerCase() as AiErrorCode;
    return { error: ERROR_CODES.includes(code) ? code : "ai_error" };
  }
  if (task === "fit_brief") return fakeBrief();
  if (task === "tailored_cv") return fakeCv(text);
  if (task === "cover_letter") return fakeLetter(text);
  if (task === "question_bank") return fakeBank(text);
  return { error: "ai_error" };
}

// Written tasks go through writeMarkdown, never generate; these entries exist
// so the record stays complete and a misrouted call fails loudly.
const NOT_A_SCHEMA_TASK: FakeHandler = () => ({ error: "ai_error" });

// One default per task. Typed as a full record so that adding a task to
// AI_TASKS without a fake default fails the type check.
export const FAKE_DEFAULTS: Record<AiTask, FakeHandler> = {
  extract_posting: (request) => fakeExtractFields(request.prompt),
  score_fit: (request) => fakeScoreFit(request.prompt),
  extract_resume: (request) => fakeExtractResume(request.prompt),
  extract_me: (request) => fakeExtractMe(request.prompt),
  fit_brief: NOT_A_SCHEMA_TASK,
  tailored_cv: NOT_A_SCHEMA_TASK,
  cover_letter: NOT_A_SCHEMA_TASK,
  question_bank: NOT_A_SCHEMA_TASK,
  describe_scene: (request) => fakeDescribeScene(request.prompt),
};

function isErrorResult(value: unknown): value is { error: AiErrorCode } {
  return typeof value === "object" && value !== null && "error" in value;
}

export type FakeWriteHandler = (request: WriteRequest) => string | { error: AiErrorCode };

export function createFakeDriver(
  handlers?: Partial<Record<AiTask, FakeHandler>>,
  writeHandlers?: Partial<Record<AiTask, FakeWriteHandler>>,
): AiDriver & { calls: AiRequest<unknown>[]; writeCalls: WriteRequest[] } {
  const calls: AiRequest<unknown>[] = [];
  const writeCalls: WriteRequest[] = [];
  return {
    name: "fake",
    modelId: FAKE_MODEL_ID,
    calls,
    writeCalls,
    async writeMarkdown(request: WriteRequest) {
      writeCalls.push(request);
      const wait = fakeWriteWaitMs(request.prompt);
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      const handler = writeHandlers?.[request.task];
      const raw = handler ? handler(request) : fakeWriteMarkdown(request.task, request.prompt);
      if (typeof raw !== "string") return { ok: false as const, code: raw.error, message: raw.error };
      return {
        ok: true as const,
        data: { text: raw, modelId: request.model ?? FAKE_WRITE_MODEL_ID, usage: { inputTokens: null, outputTokens: null } },
      };
    },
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
