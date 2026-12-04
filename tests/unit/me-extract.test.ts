import { describe, expect, it } from "vitest";
import { createFakeDriver } from "@/lib/ai/fake";
import { DEMO_RESUME_MD } from "@/lib/demo/me-resume";
import { extractMe } from "@/lib/me/extract";

const ctx = { userId: "u1" };

describe("extractMe", () => {
  it("is ai_off without a driver", async () => {
    expect(await extractMe(null, DEMO_RESUME_MD, ctx)).toEqual({ status: "ai_off" });
  });

  it("asks for the extract_me task with the resume as data", async () => {
    const ai = createFakeDriver();
    const out = await extractMe(ai, DEMO_RESUME_MD, ctx);
    expect(ai.calls[0].task).toBe("extract_me");
    expect(ai.calls[0].prompt).toContain("<resume>");
    expect(ai.calls[0].instructions).toMatch(/never invent/i);
    expect(out.status).toBe("extracted");
    if (out.status === "extracted") {
      expect(out.sections.name).toBe("Lena Hartmann");
      expect(out.sections.experience).toHaveLength(3);
    }
  });

  it("cuts a reply with 9 links and a 400 character name", async () => {
    const ai = createFakeDriver({
      extract_me: () => ({
        name: "N".repeat(400),
        about: "",
        location: "",
        links: Array.from({ length: 9 }, (_, i) => ({ label: `L${i}`, url: `https://example.test/${i}` })),
        experience: [],
        skills: [],
        education: [],
      }),
    });
    const out = await extractMe(ai, "x", ctx);
    expect(out.status).toBe("extracted");
    if (out.status !== "extracted") return;
    expect(out.sections.links).toHaveLength(6);
    expect(out.sections.name).toBeUndefined();
  });

  it("reports a failed call", async () => {
    const ai = createFakeDriver({ extract_me: () => ({ error: "ai_error" }) });
    expect(await extractMe(ai, "x", ctx)).toEqual({ status: "ai_failed", error: "ai_error" });
  });

  it("reports a reply with nothing in it as ai_bad_output", async () => {
    const ai = createFakeDriver({
      extract_me: () => ({ name: "", about: "", location: "", links: [], experience: [], skills: [], education: [] }),
    });
    expect(await extractMe(ai, "x", ctx)).toEqual({ status: "ai_failed", error: "ai_bad_output" });
  });
});
