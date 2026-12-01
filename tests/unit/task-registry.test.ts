import { describe, expect, it } from "vitest";
import { taskSpecFor, WRITE_TASKS } from "@/lib/generate/tasks";
import { WRITE_TASK_VALUES } from "@/lib/generate/values";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

describe("task registry", () => {
  it("has one spec per write task, each naming itself", () => {
    expect(Object.keys(WRITE_TASKS).sort()).toEqual([...WRITE_TASK_VALUES].sort());
    for (const task of WRITE_TASK_VALUES) expect(taskSpecFor(task).task).toBe(task);
  });

  it("keeps lib/prep imports in question-count.ts only", () => {
    const dir = path.resolve(__dirname, "../../lib/generate");
    const files = [
      ...readdirSync(dir).filter((f) => f.endsWith(".ts")).map((f) => path.join(dir, f)),
      ...readdirSync(path.join(dir, "tasks")).map((f) => path.join(dir, "tasks", f)),
    ];
    const importing = files.filter((f) => /from "@\/lib\/prep/.test(readFileSync(f, "utf8"))).map((f) => path.basename(f));
    expect(importing).toEqual(["question-count.ts"]);
  });
});
