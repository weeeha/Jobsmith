import { describe, expect, it } from "vitest";
import { createHash, randomBytes } from "node:crypto";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { createLinkCode, hashCode, normalizeCode } from "@/lib/notify/telegram/link";

const NOW = new Date("2026-12-01T10:00:00Z");

describe("link codes", () => {
  it("generates 8 Crockford base32 characters shown as XXXX-XXXX", async () => {
    const { db, close } = await makeTestDb();
    try {
      const s = scoped(db, (await createTestUser(db, "code@example.com")).id);
      for (let n = 0; n < 20; n++) {
        const { code, display } = await createLinkCode(s, NOW, (len) => new Uint8Array(randomBytes(len)));
        expect(display).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
        expect(code).toBe(display.replace("-", ""));
      }
    } finally {
      await close();
    }
  });

  it("stores only the sha256 hash and a 15-minute expiry, and a newer code replaces the old one", async () => {
    const { db, close } = await makeTestDb();
    try {
      const s = scoped(db, (await createTestUser(db, "code2@example.com")).id);
      const first = await createLinkCode(s, NOW, () => new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]));
      const row = (await s.telegramLink.get())!;
      expect(row.codeHash).toBe(createHash("sha256").update(first.code).digest("hex"));
      expect(row.codeExpiresAt?.toISOString()).toBe(new Date(NOW.getTime() + 15 * 60_000).toISOString());
      expect(row.status).toBe("pending");
      expect(JSON.stringify(row)).not.toContain(first.code);
      const second = await createLinkCode(s, NOW, () => new Uint8Array([9, 9, 9, 9, 9, 9, 9, 9]));
      expect((await s.telegramLink.get())!.codeHash).toBe(hashCode(second.code));
      expect(hashCode(second.code)).not.toBe(hashCode(first.code));
    } finally {
      await close();
    }
  });

  it("normalizeCode reads lowercase, no dash, I and L as 1, O as 0", () => {
    expect(normalizeCode("ab12-cd34")).toBe("AB12CD34");
    expect(normalizeCode("  O0IL-oilx ")).toBe("00110 11X".replace(" ", ""));
    expect(normalizeCode("abcd efgh")).toBe("ABCDEFGH");
  });
});
