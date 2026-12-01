import { createHash, timingSafeEqual } from "node:crypto";

export const WEBHOOK_BODY_MAX = 64 * 1024;

// Both sides are hashed to a fixed length first, so the comparison is constant time for any input
// and a wrong length never throws or leaks the secret's length (the same shape as lib/jobs/auth.ts).
export function verifyWebhookSecret(header: string | null, secret: string): boolean {
  if (header === null || secret === "") return false;
  const expected = createHash("sha256").update(secret).digest();
  const actual = createHash("sha256").update(header).digest();
  return timingSafeEqual(expected, actual) && header.length === secret.length;
}

// Reads at most `max` bytes. Null means the body was larger: the caller ignores it.
export async function readCappedBody(request: Request, max: number = WEBHOOK_BODY_MAX): Promise<string | null> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > max) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}
