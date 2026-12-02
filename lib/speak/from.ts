export const DEFAULT_FROM = "/library";

const ORIGIN = "http://jobsmith.invalid";

/**
 * Where Close goes: a same-origin path outside the module, else Library.
 * Whitespace or control characters, a `//` or `/\` start, anything that
 * parses to another origin, or a path that resolves inside /speak falls back.
 */
export function safeFrom(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/")) return DEFAULT_FROM;
  // Browsers drop tabs and newlines while parsing, so "/\t/x" would become "//x".
  if (/[\s\u0000-\u001f\u007f\\]/.test(value) || value.startsWith("//")) return DEFAULT_FROM;
  let url: URL;
  try {
    url = new URL(value, ORIGIN);
  } catch {
    return DEFAULT_FROM;
  }
  if (url.origin !== ORIGIN) return DEFAULT_FROM;
  if (url.pathname === "/speak" || url.pathname.startsWith("/speak/")) return DEFAULT_FROM;
  return `${url.pathname}${url.search}${url.hash}`;
}
