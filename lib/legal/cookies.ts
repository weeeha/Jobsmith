// The cookies Jobsmith may set, read from the installed better-auth
// (dist/cookies/index.mjs: createCookie("session_token" | "session_data" |
// "account_data" | "dont_remember") under the prefix "better-auth", and a
// "__Secure-" prefix when the connection is secure). No analytics, advertising
// or third-party cookie exists, so a name outside this list fails the hosted
// end-to-end test until this list and the privacy page change together.
const BASE = ["session_token", "session_data", "account_data", "dont_remember"] as const;

export const ALLOWED_COOKIES: readonly string[] = BASE.flatMap((name) => [
  `better-auth.${name}`,
  `__Secure-better-auth.${name}`,
]);

export function isAllowedCookie(name: string): boolean {
  return ALLOWED_COOKIES.includes(name);
}
