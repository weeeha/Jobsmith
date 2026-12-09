/**
 * Runs started from this tab and not yet seen finished. A run can finish before the page that
 * shows it is rendered again (the fake writer and short real runs take well under a second),
 * so a Write panel can mount with a run it never saw running. The polling hook treats a run
 * listed here as running until it sees it finish, so the finish still refreshes the page.
 */
const started = new Set<string>();

export function noteRunStarted(id: string): void {
  started.add(id);
}

export function wasRunStarted(id: string): boolean {
  return started.has(id);
}

export function forgetRun(id: string): void {
  started.delete(id);
}
