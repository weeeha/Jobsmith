/**
 * Runs tasks with at most `limit` in flight, starting them in order. After a
 * failure no new task starts, and the first error is thrown only once the
 * running ones have settled, so a caller can clean up without racing them.
 */
export async function runTasks(tasks: readonly (() => Promise<void>)[], limit: number): Promise<void> {
  const errors: unknown[] = [];
  let next = 0;
  async function worker() {
    while (next < tasks.length && errors.length === 0) {
      const task = tasks[next++]!;
      try {
        await task();
      } catch (error) {
        errors.push(error);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
  if (errors.length > 0) throw errors[0];
}
