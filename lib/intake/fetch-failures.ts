// The failure codes of a guarded fetch. Kept apart from fetch-guard.ts (which pulls node:dns and friends)
// so client bundles can import the list without the server code.
export const FETCH_FAILURES = [
  "invalid_url",
  "blocked_scheme",
  "blocked_port",
  "blocked_address",
  "dns_failed",
  "too_many_redirects",
  "timeout",
  "too_large",
  "unsupported_type",
  "not_found",
  "http_error",
  "rate_limited",
  "network_error",
] as const;
export type FetchFailure = (typeof FETCH_FAILURES)[number];
