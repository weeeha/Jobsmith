import { TERMS_VERSION } from "./version";

// Hosted copies only: a self-hosted copy has no terms of its own to accept.
export function needsTerms(
  profileTermsVersion: string | null,
  hosted: boolean,
  current: string = TERMS_VERSION,
): boolean {
  return hosted && profileTermsVersion !== current;
}

// Only sign-out, export and delete (which lives in Settings) stay reachable
// while the terms are pending.
export const REACHABLE_WHEN_TERMS_PENDING = ["/settings", "/settings/export", "/api/auth/sign-out"] as const;

export function pathAllowedWhilePending(pathname: string): boolean {
  const clean = pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  return (REACHABLE_WHEN_TERMS_PENDING as readonly string[]).includes(clean);
}

// The day a visit counts for, in UTC, as `profile.last_seen_on` stores it.
export function utcDay(now: Date): string {
  return now.toISOString().slice(0, 10);
}
