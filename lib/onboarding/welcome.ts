// Where a hosted account that has not finished the welcome page may still go:
// the page itself and Settings (export and delete live there).
const ALLOWED = ["/welcome", "/settings"] as const;

export function needsWelcome(input: {
  hosted: boolean;
  onboardedAt: Date | null;
  pathname: string;
}): boolean {
  // A self-hosted copy is never walked through the page; its owner reaches it
  // from a link in Settings.
  if (!input.hosted || input.onboardedAt !== null) return false;
  const clean = input.pathname.length > 1 && input.pathname.endsWith("/") ? input.pathname.slice(0, -1) : input.pathname;
  return !ALLOWED.some((base) => clean === base || clean.startsWith(`${base}/`));
}

export const WELCOME_PATH = "/welcome";
// Where saving or skipping lands: the board, with Add job open after a save.
export const AFTER_SAVE_PATH = "/board?add=1";
export const AFTER_SKIP_PATH = "/board";
