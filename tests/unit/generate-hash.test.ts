import { describe, expect, it } from "vitest";
import { inputHash } from "@/lib/generate/hash";

const base = {
  task: "tailored_cv" as const,
  opportunityId: "op-1",
  stageId: null,
  inputs: { fitBrief: { id: "a1", version: 2 }, resumeHash: "r", noteHash: null },
};

describe("inputHash", () => {
  it("is 64 hex characters", () => {
    expect(inputHash(base)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("ignores key order at every depth", () => {
    const reordered = {
      inputs: { noteHash: null, resumeHash: "r", fitBrief: { version: 2, id: "a1" } },
      stageId: null,
      opportunityId: "op-1",
      task: "tailored_cv" as const,
    };
    expect(inputHash(reordered)).toBe(inputHash(base));
  });

  it("changes with the task, the artifact version id or the stage id", () => {
    const h = inputHash(base);
    expect(inputHash({ ...base, task: "cover_letter" })).not.toBe(h);
    expect(inputHash({ ...base, inputs: { ...base.inputs, fitBrief: { id: "a2", version: 3 } } })).not.toBe(h);
    expect(inputHash({ ...base, stageId: "s-1" })).not.toBe(h);
    expect(inputHash({ ...base, opportunityId: "op-2" })).not.toBe(h);
  });
});
