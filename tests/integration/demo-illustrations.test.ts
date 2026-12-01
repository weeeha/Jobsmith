import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import * as schema from "@/lib/db/schema";
import { seedJobs } from "@/lib/demo/seed-jobs";
import { seedDemoIllustrations, seedDemoIllustrationsSafely, ROBOTICS_DEMO_SCENES } from "@/lib/demo/illustrations";
import { sceneSchema } from "@/lib/illustrate/scene";

const DIR = path.join(process.cwd(), "public/demo/illustrations");

async function setup() {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, `demo-${Math.random().toString(36).slice(2)}@example.com`);
  const s = scoped(db, user.id);
  await seedJobs(s);
  await seedDemoIllustrations(s);
  return { db, close, s, user };
}

describe("demo illustrations", () => {
  it("gives the Acme Robotics jobs done card and comic rows with bytes and a scene", async () => {
    const { close, s } = await setup();
    try {
      const board = await s.opportunity.listBoard();
      const acme = board.filter((c) => c.companyName === "Acme Robotics");
      expect(acme).toHaveLength(2);
      for (const job of acme) {
        for (const style of ["card", "comic"] as const) {
          const row = await s.illustration.get(job.id, style);
          expect(row?.status).toBe("done");
          expect(row?.image?.length).toBeGreaterThan(1000);
          expect(Buffer.from(row!.image!.slice(0, 4)).toString("ascii")).toBe("RIFF");
          expect(sceneSchema.safeParse(row?.scene).success).toBe(true);
        }
        expect(await s.illustration.get(job.id, "gpt")).toBeNull();
      }
    } finally {
      await close();
    }
  });

  it("leaves other companies without rows, writes no pending rows and no run rows", async () => {
    const { db, close, s, user } = await setup();
    try {
      const board = await s.opportunity.listBoard();
      for (const job of board.filter((c) => c.companyName !== "Acme Robotics")) {
        expect(await s.illustration.get(job.id, "card")).toBeNull();
        expect(await s.illustration.get(job.id, "comic")).toBeNull();
      }
      const rows = await db.select().from(schema.jobIllustration).where(eq(schema.jobIllustration.userId, user.id));
      expect(rows).toHaveLength(4);
      expect(rows.some((r) => r.status === "pending")).toBe(false);
      expect(await s.illustration.runsSince(new Date(0))).toBe(0);
    } finally {
      await close();
    }
  });

  it("uses a valid fixed scene per style, and the two differ", async () => {
    expect(sceneSchema.safeParse(ROBOTICS_DEMO_SCENES.card).success).toBe(true);
    expect(sceneSchema.safeParse(ROBOTICS_DEMO_SCENES.comic).success).toBe(true);
    const { close, s } = await setup();
    try {
      const [job] = (await s.opportunity.listBoard()).filter((c) => c.companyName === "Acme Robotics");
      const card = await s.illustration.get(job.id, "card");
      const comic = await s.illustration.get(job.id, "comic");
      expect(card?.scene).toEqual(ROBOTICS_DEMO_SCENES.card);
      expect(comic?.scene).toEqual(ROBOTICS_DEMO_SCENES.comic);
      expect((card?.scene as { metaphor: string }).metaphor).not.toBe((comic?.scene as { metaphor: string }).metaphor);
    } finally {
      await close();
    }
  });

  it("a missing image folder never fails seeding: jobs stay, no illustration rows", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, `demo-${Math.random().toString(36).slice(2)}@example.com`);
      const s = scoped(db, user.id);
      await seedJobs(s);
      await seedDemoIllustrationsSafely(s, { imageDir: path.join(DIR, "does-not-exist") });
      expect((await s.opportunity.listBoard()).length).toBeGreaterThan(0);
      const rows = await db.select().from(schema.jobIllustration).where(eq(schema.jobIllustration.userId, user.id));
      expect(rows).toHaveLength(0);
    } finally {
      await close();
    }
  });

  it("ships only the two generic images and nothing named after the owner", () => {
    const files = readdirSync(DIR);
    expect(files.sort()).toEqual(["robotics-card.webp", "robotics-comic.webp"]);
    expect(files.some((f) => /nick/i.test(f))).toBe(false);
  });
});
