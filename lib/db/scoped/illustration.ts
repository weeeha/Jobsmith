import { and, eq, gte, lt, ne, or, sql } from "drizzle-orm";
import * as schema from "../schema";
import type { Db } from "../client";
import type { Scene } from "../../illustrate/scene";
import { STALE_PENDING_MS } from "../../illustrate/values";

export type StoredScene = Scene;

export type IllustrationStyle = (typeof schema.ILLUSTRATION_STYLE_KEYS)[number];
export type CharacterFamily = (typeof schema.CHARACTER_FAMILIES)[number];
export type JobIllustrationRow = typeof schema.jobIllustration.$inferSelect;
export type UserCharacterRow = typeof schema.userCharacter.$inferSelect;

export type SettleValues = {
  status: "done" | "failed";
  image?: Uint8Array;
  modelId?: string;
  error?: string;
};

export function illustrationQueries(db: Db, userId: string) {
  const ji = schema.jobIllustration;
  const uc = schema.userCharacter;
  const up = schema.userCharacterPhoto;
  const ir = schema.illustrationRun;

  // Counted by the daily cap. `now` is the claim's clock, so a fake clock in
  // tests and the real one in production agree with the caller's day.
  const recordRun = async (kind: "job" | "character", now: Date) => {
    await db.insert(ir).values({ userId, kind, createdAt: now });
  };
  // A pending row is somebody's run in flight, unless it began long enough ago
  // that the run must be dead.
  const claimable = (status: typeof ji.status | typeof uc.status, started: typeof ji.startedAt | typeof uc.startedAt, now: Date) =>
    or(ne(status, "pending"), lt(started, new Date(now.getTime() - STALE_PENDING_MS)));

  const jobKey = (opportunityId: string, style: IllustrationStyle) =>
    and(eq(ji.userId, userId), eq(ji.opportunityId, opportunityId), eq(ji.style, style));

  return {
    async get(opportunityId: string, style: IllustrationStyle): Promise<JobIllustrationRow | null> {
      const [row] = await db.select().from(ji).where(jobKey(opportunityId, style));
      return row ?? null;
    },

    async anyScene(opportunityId: string): Promise<StoredScene | null> {
      const rows = await db
        .select({ scene: ji.scene })
        .from(ji)
        .where(and(eq(ji.userId, userId), eq(ji.opportunityId, opportunityId), sql`${ji.scene} is not null`))
        .limit(1);
      return (rows[0]?.scene as StoredScene | undefined) ?? null;
    },

    async claimPending(
      opportunityId: string,
      style: IllustrationStyle,
      scene: StoredScene | null,
      now: Date,
    ): Promise<{ claimed: boolean; startedAt: Date }> {
      const inserted = await db
        .insert(ji)
        .values({ userId, opportunityId, style, scene, status: "pending", startedAt: now })
        .onConflictDoNothing({ target: [ji.opportunityId, ji.style] })
        .returning({ startedAt: ji.startedAt });
      if (inserted.length > 0) {
        await recordRun("job", now);
        return { claimed: true, startedAt: inserted[0].startedAt };
      }
      const [row] = await db.select({ startedAt: ji.startedAt }).from(ji).where(jobKey(opportunityId, style));
      return { claimed: false, startedAt: row?.startedAt ?? now };
    },

    async reclaim(
      opportunityId: string,
      style: IllustrationStyle,
      scene: StoredScene | null | "keep",
      now: Date,
    ): Promise<{ claimed: boolean; startedAt: Date }> {
      const set: Partial<typeof ji.$inferInsert> = {
        status: "pending",
        startedAt: now,
        error: null,
        updatedAt: now,
      };
      // The previous image stays until a new one replaces it, so a failed
      // redraw keeps the picture.
      if (scene !== "keep") set.scene = scene;
      const rows = await db
        .update(ji)
        .set(set)
        .where(and(jobKey(opportunityId, style), claimable(ji.status, ji.startedAt, now)))
        .returning({ startedAt: ji.startedAt });
      if (rows.length > 0) {
        await recordRun("job", now);
        return { claimed: true, startedAt: rows[0].startedAt };
      }
      const [row] = await db.select({ startedAt: ji.startedAt }).from(ji).where(jobKey(opportunityId, style));
      return { claimed: false, startedAt: row?.startedAt ?? now };
    },

    async setScene(id: string, startedAt: Date, scene: StoredScene): Promise<boolean> {
      const rows = await db
        .update(ji)
        .set({ scene, updatedAt: new Date() })
        .where(and(eq(ji.id, id), eq(ji.userId, userId), eq(ji.startedAt, startedAt)))
        .returning({ id: ji.id });
      return rows.length > 0;
    },

    async settle(id: string, startedAt: Date, values: SettleValues): Promise<boolean> {
      // A failed run writes only its status and error: the last good image,
      // if any, stays.
      const set: Partial<typeof ji.$inferInsert> =
        values.status === "failed"
          ? { status: "failed", error: values.error ?? null, updatedAt: new Date() }
          : {
              status: values.status,
              image: values.image ?? null,
              modelId: values.modelId ?? null,
              error: values.error ?? null,
              updatedAt: new Date(),
            };
      const rows = await db
        .update(ji)
        .set(set)
        .where(
          and(eq(ji.id, id), eq(ji.userId, userId), eq(ji.status, "pending"), eq(ji.startedAt, startedAt)),
        )
        .returning({ id: ji.id });
      return rows.length > 0;
    },

    // A finished row written directly, for pre-made demo images. It is not a
    // run, so it writes no illustration_run row and never counts toward the cap.
    async insertDone(
      opportunityId: string,
      style: IllustrationStyle,
      scene: StoredScene,
      image: Uint8Array,
      modelId: string,
      now: Date,
    ): Promise<void> {
      await db
        .insert(ji)
        .values({ userId, opportunityId, style, scene, status: "done", startedAt: now, image, modelId })
        .onConflictDoNothing({ target: [ji.opportunityId, ji.style] });
    },

    async deleteOtherStyles(opportunityId: string, keepStyle: IllustrationStyle): Promise<void> {
      await db
        .delete(ji)
        .where(and(eq(ji.userId, userId), eq(ji.opportunityId, opportunityId), ne(ji.style, keepStyle)));
    },

    // Image runs claimed at or after `since`, jobs and characters together.
    // One row per claim, so redoing the same row again and again counts each time.
    async runsSince(since: Date): Promise<number> {
      const [runs] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(ir)
        .where(and(eq(ir.userId, userId), gte(ir.createdAt, since)));
      return runs?.n ?? 0;
    },

    character: {
      async get(family: CharacterFamily): Promise<UserCharacterRow | null> {
        const [row] = await db.select().from(uc).where(and(eq(uc.userId, userId), eq(uc.family, family)));
        return row ?? null;
      },
      async claim(family: CharacterFamily, now: Date): Promise<{ claimed: boolean; startedAt: Date }> {
        const inserted = await db
          .insert(uc)
          .values({ userId, family, status: "pending", startedAt: now })
          .onConflictDoNothing({ target: [uc.userId, uc.family] })
          .returning({ startedAt: uc.startedAt });
        if (inserted.length > 0) {
          await recordRun("character", now);
          return { claimed: true, startedAt: inserted[0].startedAt };
        }
        const [row] = await db
          .select({ startedAt: uc.startedAt })
          .from(uc)
          .where(and(eq(uc.userId, userId), eq(uc.family, family)));
        return { claimed: false, startedAt: row?.startedAt ?? now };
      },
      // Ruling A: pending plus a new started_at, only when the row is not pending.
      async reclaim(family: CharacterFamily, now: Date): Promise<{ claimed: boolean; startedAt: Date }> {
        const rows = await db
          .update(uc)
          .set({ status: "pending", startedAt: now, image: null, accepted: false, updatedAt: now })
          .where(and(eq(uc.userId, userId), eq(uc.family, family), claimable(uc.status, uc.startedAt, now)))
          .returning({ startedAt: uc.startedAt });
        if (rows.length > 0) {
          await recordRun("character", now);
          return { claimed: true, startedAt: rows[0].startedAt };
        }
        const [row] = await db
          .select({ startedAt: uc.startedAt })
          .from(uc)
          .where(and(eq(uc.userId, userId), eq(uc.family, family)));
        return { claimed: false, startedAt: row?.startedAt ?? now };
      },
      async settle(
        family: CharacterFamily,
        startedAt: Date,
        values: { status: "done" | "failed"; image?: Uint8Array },
      ): Promise<boolean> {
        const rows = await db
          .update(uc)
          .set({ status: values.status, image: values.image ?? null, updatedAt: new Date() })
          .where(
            and(
              eq(uc.userId, userId),
              eq(uc.family, family),
              eq(uc.status, "pending"),
              eq(uc.startedAt, startedAt),
            ),
          )
          .returning({ family: uc.family });
        return rows.length > 0;
      },
      async deleteAll(): Promise<void> {
        await db.delete(uc).where(eq(uc.userId, userId));
      },
      async acceptAll(): Promise<void> {
        await db
          .update(uc)
          .set({ accepted: true, updatedAt: new Date() })
          .where(and(eq(uc.userId, userId), eq(uc.status, "done")));
      },
    },

    photo: {
      async get(): Promise<Uint8Array | null> {
        const [row] = await db.select({ image: up.image }).from(up).where(eq(up.userId, userId));
        return row?.image ?? null;
      },
      async put(bytes: Uint8Array): Promise<void> {
        await db
          .insert(up)
          .values({ userId, image: bytes })
          .onConflictDoUpdate({ target: up.userId, set: { image: bytes, createdAt: new Date() } });
      },
      async delete(): Promise<void> {
        await db.delete(up).where(eq(up.userId, userId));
      },
      async deleteIfOlderThan(date: Date): Promise<void> {
        await db.delete(up).where(and(eq(up.userId, userId), lt(up.createdAt, date)));
      },
    },
  };
}
