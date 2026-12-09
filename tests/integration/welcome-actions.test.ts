import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { createDraft, getDraft } from "@/lib/onboarding/draft";
import { plainDraft } from "@/lib/onboarding/extract-resume";
import { parsePreferences } from "@/lib/preferences/schema";

let current: { user: { id: string }; scope: Scoped };
vi.mock("@/lib/auth/session", () => ({ requireUser: async () => current.user, getUser: async () => current.user }));
vi.mock("@/lib/db/scoped", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db/scoped")>()),
  scopedFor: () => current.scope,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { saveOnboardingAction, saveJobTargetsAction, skipOnboardingAction, discardDraftAction } = await import("@/app/(app)/welcome/actions");

async function redirectOf(run: () => Promise<unknown>): Promise<string> {
  try {
    await run();
  } catch (error) {
    const digest = (error as { digest?: string }).digest ?? "";
    if (digest.startsWith("NEXT_REDIRECT")) return digest.split(";")[2];
    throw error;
  }
  throw new Error("expected a redirect");
}

function form(values: Record<string, string | string[]>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) {
    for (const v of Array.isArray(value) ? value : [value]) data.append(key, v);
  }
  return data;
}

const meta = { modelId: null, inputTokens: null, outputTokens: null, ms: 1, resumeHash: "h" };
let close: () => Promise<void>;
let s: Scoped;

beforeEach(async () => {
  if (close) await close();
  const t = await makeTestDb();
  close = t.close;
  const user = await createTestUser(t.db, "welcome@example.com");
  s = scoped(t.db, user.id);
  current = { user, scope: s };
});

describe("welcome actions", () => {
  it("save writes the profile, fills empty lists, clears the draft and lands on the board with the tour open", async () => {
    const id = await createDraft(s, plainDraft("text", "ai_off"), meta, new Date());
    const target = await redirectOf(() =>
      saveOnboardingAction(
        undefined,
        form({
          resumeMd: "# Riley Example\n\nDesigner.",
          headline: "Designer in Montreal",
          generationId: id,
          timezone: "America/Toronto",
          titles: ["Product Designer"],
          seniority: ["Senior", "wizard"],
          locations: ["Montreal"],
          workModes: ["hybrid", "moon"],
        }),
      ),
    );
    expect(target).toBe("/board?tour=1");
    const row = await s.profile.get();
    expect(row).toMatchObject({ headline: "Designer in Montreal", timezone: "America/Toronto" });
    expect(row?.onboardedAt).not.toBeNull();
    const prefs = parsePreferences(row?.preferences);
    expect(prefs.titles).toEqual(["Product Designer"]);
    expect(prefs.seniority).toEqual(["senior"]);
    expect(prefs.workModes).toEqual(["hybrid"]);
    expect(await getDraft(s, id, new Date())).toBeNull();
  });

  it("keeps a time zone the user already chose", async () => {
    await s.profile.upsert({ timezone: "Europe/Paris" });
    await redirectOf(() =>
      saveOnboardingAction(undefined, form({ resumeMd: "Resume text", headline: "", generationId: "", timezone: "America/Toronto" })),
    );
    expect((await s.profile.get())?.timezone).toBe("Europe/Paris");
  });

  it("returns field errors for an empty resume or a long headline and saves nothing", async () => {
    const empty = await saveOnboardingAction(undefined, form({ resumeMd: "  ", headline: "", generationId: "", timezone: "" }));
    expect(empty).toMatchObject({ ok: false, code: "invalid", fieldErrors: { resumeMd: "Add your resume text before saving." } });
    const long = await saveOnboardingAction(
      undefined,
      form({ resumeMd: "text", headline: "h".repeat(201), generationId: "", timezone: "" }),
    );
    expect(long).toMatchObject({ ok: false, fieldErrors: { headline: "Keep the headline under 200 characters." } });
    expect(await s.profile.get()).toBeNull();
  });

  it("skip sets onboarded_at and lands on the board with the tour open", async () => {
    expect(await redirectOf(() => skipOnboardingAction())).toBe("/board?tour=1");
    expect((await s.profile.get())?.onboardedAt).not.toBeNull();
  });

  it("the jobs step replaces the four lists, keeps other preferences and sets onboarded_at", async () => {
    await s.profile.upsert({ preferences: { ...parsePreferences({}), titles: ["Old title"], dealbreakers: ["Crypto"] } });
    const target = await redirectOf(() =>
      saveJobTargetsAction(
        undefined,
        form({ titles: ["Product Designer", " product designer "], seniority: ["senior"], locations: ["Toronto"], workModes: ["remote"] }),
      ),
    );
    expect(target).toBe("/board?tour=1");
    const row = await s.profile.get();
    expect(row?.onboardedAt).not.toBeNull();
    const prefs = parsePreferences(row?.preferences);
    expect(prefs.titles).toEqual(["Product Designer"]);
    expect(prefs.seniority).toEqual(["senior"]);
    expect(prefs.locations).toEqual(["Toronto"]);
    expect(prefs.workModes).toEqual(["remote"]);
    expect(prefs.dealbreakers).toEqual(["Crypto"]);
  });

  it("the jobs step returns field errors for a bad level or a long title and saves nothing", async () => {
    const state = await saveJobTargetsAction(undefined, form({ titles: ["x".repeat(81)], seniority: ["wizard"], locations: [], workModes: [] }));
    expect(state).toMatchObject({ ok: false, code: "invalid" });
    expect(state?.ok === false ? Object.keys(state.fieldErrors ?? {}) : []).toEqual(expect.arrayContaining(["titles", "seniority"]));
    expect(await s.profile.get()).toBeNull();
  });

  it("discard clears the draft and returns to step 1", async () => {
    const id = await createDraft(s, plainDraft("text", "ai_off"), meta, new Date());
    expect(await redirectOf(() => discardDraftAction(id))).toBe("/welcome");
    expect(await getDraft(s, id, new Date())).toBeNull();
    expect(await redirectOf(() => discardDraftAction("not-a-uuid"))).toBe("/welcome");
  });
});
