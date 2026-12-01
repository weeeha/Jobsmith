import { describe, expect, it } from "vitest";
import { REFRESH_KINDS, REFRESH_TASKS } from "@/lib/research/refresh";

describe("REFRESH_TASKS", () => {
  it("maps fit_brief to 'fit_brief' and has no entry for research or people_notes", () => {
    expect(REFRESH_TASKS).toEqual({ fit_brief: "fit_brief" });
    expect(REFRESH_TASKS).not.toHaveProperty("research");
    expect(REFRESH_TASKS).not.toHaveProperty("people_notes");
    expect(REFRESH_KINDS).toEqual(["research", "fit_brief", "people_notes"]);
  });
});
