import { describe, expect, it } from "vitest";
import { runTasks } from "@/lib/demo/run-tasks";

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 1));

describe("runTasks", () => {
  it("runs every task, never more than the limit at once", async () => {
    let running = 0;
    let most = 0;
    const done: number[] = [];
    const tasks = Array.from({ length: 9 }, (_, i) => async () => {
      running += 1;
      most = Math.max(most, running);
      await tick();
      running -= 1;
      done.push(i);
    });
    await runTasks(tasks, 3);
    expect(done.sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(most).toBe(3);
  });

  it("starts nothing new after a failure, and throws only when the running tasks have settled", async () => {
    const log: string[] = [];
    const tasks = [
      async () => {
        throw new Error("first");
      },
      async () => {
        await tick();
        log.push("second settled");
      },
      async () => {
        log.push("third started");
      },
    ];
    await expect(runTasks(tasks, 2)).rejects.toThrow("first");
    expect(log).toEqual(["second settled"]);
  });

  it("does nothing for an empty list", async () => {
    await expect(runTasks([], 4)).resolves.toBeUndefined();
  });
});
