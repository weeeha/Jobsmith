import { createMemoryStorage } from "@/lib/storage/memory";
import * as schema from "@/lib/db/schema";
import type { Db } from "@/lib/db/client";
import { scoped } from "@/lib/db/scoped";
import { userPrefix } from "@/lib/storage/keys";
import { seedOneOfEach, createTestUser } from "./db";

// An account with a row in every owned table, two sessions, a reset token, a
// profile, and two audio objects under its storage prefix.
export async function seedAccount(db: Db, email: string) {
  const user = await createTestUser(db, email);
  const s = scoped(db, user.id);
  await s.profile.upsert({ headline: "Designer" });
  const ids = await seedOneOfEach(s);
  for (const n of [1, 2]) {
    await db.insert(schema.session).values({
      id: crypto.randomUUID(),
      token: `token-${user.id}-${n}`,
      expiresAt: new Date("2030-01-01T00:00:00Z"),
      userId: user.id,
    });
  }
  await db.insert(schema.verification).values({
    id: crypto.randomUUID(),
    identifier: `reset-password:${crypto.randomUUID()}`,
    value: user.id,
    expiresAt: new Date("2030-01-01T00:00:00Z"),
  });
  const objects = new Map<string, Uint8Array>();
  const storage = createMemoryStorage(objects);
  const prefix = userPrefix(user.id);
  await storage.put(`${prefix}tts/${"1".repeat(32)}.mp3`, new Uint8Array([1]), "audio/mpeg");
  await storage.put(`${prefix}rec/${"2".repeat(32)}.webm`, new Uint8Array([2]), "audio/webm");
  return { user, ids, storage, objects, prefix };
}
