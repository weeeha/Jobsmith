import { createHash, timingSafeEqual } from "node:crypto";

// Both sides are hashed to a fixed length first, because timingSafeEqual throws
// on unequal lengths and that would leak the secret's length.
export function bearerMatches(header: string | null, secret: string): boolean {
  const match = /^Bearer (.+)$/.exec(header ?? "");
  if (!match) return false;
  const expected = createHash("sha256").update(secret).digest();
  const actual = createHash("sha256").update(match[1]).digest();
  return timingSafeEqual(expected, actual);
}
