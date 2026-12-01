import { sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";

// A fixed-window counter on the rate_limit table Better Auth already uses.
// One INSERT ... ON CONFLICT statement counts the call and resets an expired
// window, so parallel callers cannot both slip under the limit. Returns true
// when this call is within `max` for the window.
export async function takeToken(
  db: Db,
  input: { key: string; max: number; windowMs: number; now: Date },
): Promise<boolean> {
  const nowMs = input.now.getTime();
  const expired = sql`${schema.rateLimit.lastRequest} < ${nowMs - input.windowMs}`;
  const [row] = await db
    .insert(schema.rateLimit)
    .values({ id: crypto.randomUUID(), key: input.key, count: 1, lastRequest: nowMs })
    .onConflictDoUpdate({
      target: schema.rateLimit.key,
      set: {
        count: sql`case when ${expired} then 1 else ${schema.rateLimit.count} + 1 end`,
        lastRequest: sql`case when ${expired} then ${nowMs} else ${schema.rateLimit.lastRequest} end`,
      },
    })
    .returning({ count: schema.rateLimit.count });
  return row.count <= input.max;
}
