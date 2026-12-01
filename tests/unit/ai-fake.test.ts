import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  createFakeDriver,
  fakeExtractFields,
  fakeScoreFit,
  fakeScoreWaitMs,
  FAKE_DEFAULTS,
  FAKE_MODEL_ID,
  FAKE_SCORE_DEFAULT,
  FAKE_SCORE_WAIT_MAX_MS,
} from "@/lib/ai/fake";
import { AI_TASKS, type AiRequest } from "@/lib/ai/driver";
import { fakeWriteMarkdown } from "@/lib/ai/fake";
import { parseQuestionBank } from "@/lib/prep/parse";
import { resumeSchema } from "@/lib/onboarding/extract-resume";
import { scoreSchema, scorePrompt, type ScoreFitInput } from "@/lib/ai/score-fit";
import { DEFAULT_PREFERENCES } from "@/lib/preferences/schema";

const postingSchema = z.object({
  companyName: z.string().nullable(),
  roleTitle: z.string().nullable(),
  location: z.string().nullable(),
  workMode: z.string().nullable(),
  compMin: z.number().nullable(),
  compMax: z.number().nullable(),
  compCurrency: z.string().nullable(),
});

function baseRequest(overrides: Partial<AiRequest<unknown>> = {}): AiRequest<unknown> {
  return {
    task: "extract_posting",
    schema: postingSchema,
    instructions: "i",
    prompt: "<posting>\nAbout the job\n</posting>",
    maxOutputTokens: 400,
    timeoutMs: 15_000,
    userId: "u1",
    ...overrides,
  } as AiRequest<unknown>;
}

describe("fakeExtractFields", () => {
  it("reads Company, Role, Location and Work mode lines, case-insensitively, first match each", () => {
    expect(
      fakeExtractFields(
        "<posting>\nCompany: Northwind Traders\nRole: Product Designer\nLocation: Rotterdam\nWork mode: Hybrid\n\nAbout the job\n</posting>",
      ),
    ).toEqual({
      companyName: "Northwind Traders",
      roleTitle: "Product Designer",
      location: "Rotterdam",
      workMode: "hybrid",
      compMin: null,
      compMax: null,
      compCurrency: null,
    });
  });

  it("returns every field null when no labeled lines are present", () => {
    expect(fakeExtractFields("<posting>\nAbout the job\n</posting>")).toEqual({
      companyName: null,
      roleTitle: null,
      location: null,
      workMode: null,
      compMin: null,
      compMax: null,
      compCurrency: null,
    });
  });
});

describe("createFakeDriver", () => {
  it("runs fakeExtractFields as the default handler, with modelId fake-extractor and null usage", async () => {
    const driver = createFakeDriver();
    const result = await driver.generate(
      baseRequest({ prompt: "<posting>\nCompany: Northwind Traders\nRole: Product Designer\n</posting>" }),
    );
    expect(result).toEqual({
      ok: true,
      data: {
        object: {
          companyName: "Northwind Traders",
          roleTitle: "Product Designer",
          location: null,
          workMode: null,
          compMin: null,
          compMax: null,
          compCurrency: null,
        },
        modelId: FAKE_MODEL_ID,
        usage: { inputTokens: null, outputTokens: null },
      },
    });
  });

  it("records every request it receives", async () => {
    const driver = createFakeDriver();
    await driver.generate(baseRequest());
    await driver.generate(baseRequest());
    expect(driver.calls).toHaveLength(2);
  });

  it("a custom handler can return an error result, which fails with that code", async () => {
    const driver = createFakeDriver({ extract_posting: () => ({ error: "ai_timeout" }) });
    const result = await driver.generate(baseRequest());
    expect(result).toEqual({ ok: false, code: "ai_timeout", message: "ai_timeout" });
  });

  it("a handler's output that fails the request's own schema gives ai_bad_output", async () => {
    const driver = createFakeDriver({ extract_posting: () => ({ workMode: "not-a-real-mode" }) });
    const strictSchema = z.object({ workMode: z.enum(["remote", "hybrid", "onsite"]) });
    const result = await driver.generate(baseRequest({ schema: strictSchema }));
    expect(result).toEqual({ ok: false, code: "ai_bad_output", message: "ai_bad_output" });
  });
});

const SCORE_INPUT: ScoreFitInput = {
  posting: {
    roleTitle: "Product Designer",
    companyName: "Northwind Traders",
    location: null,
    workMode: null,
    compMin: null,
    compMax: null,
    compCurrency: null,
    bodyMd: "About the job",
  },
  headline: null,
  resumeMd: "Product designer.",
  preferences: DEFAULT_PREFERENCES,
};

function scoreRequest(prompt: string): AiRequest<unknown> {
  return {
    task: "score_fit",
    schema: scoreSchema,
    instructions: "i",
    prompt,
    maxOutputTokens: 600,
    timeoutMs: 20_000,
    userId: "u1",
  } as AiRequest<unknown>;
}

describe("fakeScoreFit", () => {
  const withPosting = (posting: string) => scorePrompt({ ...SCORE_INPUT, posting: { ...SCORE_INPUT.posting, bodyMd: posting } });

  it("scores 64 when the posting has no Fit score line", () => {
    expect(fakeScoreFit(withPosting("About the job"))).toEqual({
      score: 64,
      summary: "A test score from the fake driver.",
      pros: ["The role matches your titles."],
      cons: ["The posting does not state pay."],
    });
    expect(FAKE_SCORE_DEFAULT).toBe(64);
  });

  it("reads a Fit score line in the posting, capped at 100", () => {
    expect(fakeScoreFit(withPosting("Fit score: 81\nAbout the job"))).toMatchObject({ score: 81 });
    expect(fakeScoreFit(withPosting("About\nfit SCORE:   7  \nmore"))).toMatchObject({ score: 7 });
    expect(fakeScoreFit(withPosting("Fit score: 250"))).toMatchObject({ score: 100 });
  });

  it("fails with ai_error on Fit score: fail", () => {
    expect(fakeScoreFit(withPosting("Fit score: fail\nAbout"))).toEqual({ error: "ai_error" });
    expect(fakeScoreFit(withPosting("Fit score: FAIL"))).toEqual({ error: "ai_error" });
  });

  it("falls back to 64 for a value that is not a number or fail", () => {
    expect(fakeScoreFit(withPosting("Fit score: high"))).toMatchObject({ score: 64 });
  });

  it("ignores a Fit score line anywhere but the posting", () => {
    const prompt = scorePrompt({ ...SCORE_INPUT, resumeMd: "Fit score: 5", headline: "Fit score: 6" });
    expect(fakeScoreFit(prompt)).toMatchObject({ score: 64 });
  });
});

describe("the fake driver and score_fit", () => {
  it("has a default handler for every task", () => {
    expect(Object.keys(FAKE_DEFAULTS).sort()).toEqual([...AI_TASKS].sort());
    expect(AI_TASKS).toContain("extract_resume");
    for (const task of AI_TASKS) expect(typeof FAKE_DEFAULTS[task]).toBe("function");
  });

  it("answers extract_resume through the schema with no handler given", async () => {
    const result = await createFakeDriver().generate({
      task: "extract_resume",
      schema: resumeSchema,
      instructions: "i",
      prompt: "<resume>\n# Riley Example\n\nProduct designer in Montreal.\n</resume>",
      maxOutputTokens: 4000,
      timeoutMs: 30_000,
      userId: "u1",
    });
    expect(result).toMatchObject({ ok: true, data: { object: { headline: "Product designer in Montreal." } } });
  });

  it("scores with no handler given, instead of failing with ai_bad_output", async () => {
    const result = await createFakeDriver().generate(scoreRequest(scorePrompt(SCORE_INPUT)));
    expect(result).toMatchObject({ ok: true, data: { object: { score: 64 }, modelId: FAKE_MODEL_ID } });
  });

  it("follows a Fit score line through the driver", async () => {
    const driver = createFakeDriver();
    const prompt = scorePrompt({ ...SCORE_INPUT, posting: { ...SCORE_INPUT.posting, bodyMd: "Fit score: 81\nAbout the job" } });
    expect(await driver.generate(scoreRequest(prompt))).toMatchObject({ ok: true, data: { object: { score: 81 } } });
    const failing = scorePrompt({ ...SCORE_INPUT, posting: { ...SCORE_INPUT.posting, bodyMd: "Fit score: fail" } });
    expect(await driver.generate(scoreRequest(failing))).toEqual({ ok: false, code: "ai_error", message: "ai_error" });
  });

  it("still extracts by default for extract_posting", async () => {
    const result = await createFakeDriver().generate(baseRequest({ prompt: "<posting>\nRole: Product Designer\n</posting>" }));
    expect(result).toMatchObject({ ok: true, data: { object: { roleTitle: "Product Designer" } } });
  });

  it("lets a custom score_fit handler replace the default", async () => {
    const driver = createFakeDriver({ score_fit: () => ({ score: 10, summary: "x", pros: [], cons: [] }) });
    expect(await driver.generate(scoreRequest("<posting>\nFit score: 99\n</posting>"))).toMatchObject({ ok: true, data: { object: { score: 10 } } });
  });
});

describe("the fake driver's Fit wait line", () => {
  const promptWith = (posting: string) => scorePrompt({ ...SCORE_INPUT, posting: { ...SCORE_INPUT.posting, bodyMd: posting } });

  it("reads the wait from the posting and caps it at thirty seconds", () => {
    expect(fakeScoreWaitMs(promptWith("Fit wait: 2500\nAbout"))).toBe(2500);
    expect(fakeScoreWaitMs(promptWith("Fit wait: 90000"))).toBe(FAKE_SCORE_WAIT_MAX_MS);
    expect(FAKE_SCORE_WAIT_MAX_MS).toBe(30_000);
    expect(fakeScoreWaitMs(promptWith("About the job"))).toBe(0);
    expect(fakeScoreWaitMs(scorePrompt({ ...SCORE_INPUT, resumeMd: "Fit wait: 5000" }))).toBe(0);
  });

  it("holds a score_fit answer for that long before answering", async () => {
    vi.useFakeTimers();
    try {
      const driver = createFakeDriver();
      let settled = false;
      const pending = driver.generate(scoreRequest(promptWith("Fit wait: 3000\nFit score: 81"))).then((result) => {
        settled = true;
        return result;
      });
      await vi.advanceTimersByTimeAsync(2_999);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(await pending).toMatchObject({ ok: true, data: { object: { score: 81 } } });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("the fake writer", () => {
  it("writes a fit brief with all five headings in order", () => {
    const text = fakeWriteMarkdown("fit_brief", "") as string;
    const headings = text.split("\n").filter((l) => l.startsWith("## "));
    expect(headings).toEqual([
      "## What they need",
      "## Where you match",
      "## Gaps and how to address them",
      "## Angle for the application",
      "## Questions to ask them",
    ]);
  });

  it("starts a CV with # and a letter with Dear", () => {
    expect(fakeWriteMarkdown("tailored_cv", "") as string).toMatch(/^# /);
    expect(fakeWriteMarkdown("cover_letter", "") as string).toMatch(/^Dear /);
  });

  it("echoes the first role of the resume so a normal CV invents no company", () => {
    const prompt = "<resume>\n### Senior Designer, Lumen Freight\n</resume>";
    expect(fakeWriteMarkdown("tailored_cv", prompt) as string).toContain("### Senior Designer, Lumen Freight");
    expect(fakeWriteMarkdown("tailored_cv", `${prompt}\nFake cv: invented`) as string).toContain("Contoso Imaginary");
  });

  it("writes a 400-word letter on request", () => {
    const long = (fakeWriteMarkdown("cover_letter", "Fake letter: long") as string).split(/\s+/).length;
    const short = (fakeWriteMarkdown("cover_letter", "") as string).split(/\s+/).length;
    expect(long).toBeGreaterThan(350);
    expect(short).toBeLessThanOrEqual(350);
  });

  it("writes the requested number of questions in Prep's own grammar", () => {
    const text = fakeWriteMarkdown("question_bank", "Questions: 12") as string;
    expect(text.split("\n").filter((l) => /^### \d+\. "/.test(l))).toHaveLength(12);
    const parsed = parseQuestionBank(text);
    expect(parsed.questions).toHaveLength(12);
    expect(parsed.questions[0].spine).toBeTruthy();
    expect(parsed.questions[0].lastLine).toBeTruthy();
    expect(parsed.questions[0].hasAnswer).toBe(true);
  });

  it("writes a bank with no question heading when told", () => {
    const text = fakeWriteMarkdown("question_bank", "Questions: 12\nFake bank: none") as string;
    expect(parseQuestionBank(text).questions).toHaveLength(0);
  });

  it("fails with the named code, and with ai_error for an unknown one", () => {
    expect(fakeWriteMarkdown("fit_brief", "Fake fail: ai_timeout")).toEqual({ error: "ai_timeout" });
    expect(fakeWriteMarkdown("fit_brief", "Fake fail: ai_truncated")).toEqual({ error: "ai_truncated" });
    expect(fakeWriteMarkdown("fit_brief", "Fake fail: nonsense")).toEqual({ error: "ai_error" });
  });

  it("answers through writeMarkdown with the fake writer id, records the request and honors Fake wait", async () => {
    const driver = createFakeDriver();
    const started = Date.now();
    const result = await driver.writeMarkdown({
      task: "fit_brief",
      instructions: "i",
      prompt: "Fake wait: 50",
      maxOutputTokens: 100,
      timeoutMs: 1000,
      userId: "u1",
    });
    expect(Date.now() - started).toBeGreaterThanOrEqual(45);
    expect(result).toMatchObject({ ok: true, data: { modelId: "fake-writer" } });
    expect(driver.writeCalls).toHaveLength(1);
  });

  it("uses the model named in the request as the reported model id", async () => {
    const result = await createFakeDriver().writeMarkdown({
      task: "tailored_cv",
      instructions: "i",
      prompt: "",
      maxOutputTokens: 100,
      timeoutMs: 1000,
      userId: "u1",
      model: "anthropic/claude-sonnet-5",
    });
    expect(result).toMatchObject({ ok: true, data: { modelId: "anthropic/claude-sonnet-5" } });
  });
});

