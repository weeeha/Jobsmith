export const DEFAULT_FROM = "/library";

/**
 * Where Close goes: a same-origin path outside the module, else Library. A
 * protocol, a `//` or `/\` start, or a path inside /speak falls back.
 */
export function safeFrom(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/")) return DEFAULT_FROM;
  if (value.startsWith("//") || value.startsWith("/\\")) return DEFAULT_FROM;
  if (value === "/speak" || value.startsWith("/speak/") || value.startsWith("/speak?")) return DEFAULT_FROM;
  return value;
}
