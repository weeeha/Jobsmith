import { describe, expect, it, vi } from "vitest";
import type { Db } from "@/lib/db/client";
import { savePreferencesAction } from "@/app/(app)/preferences/actions";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedFeedSource, seedFeedItem } from "../helpers/feed";
import { scoped } from "@/lib/db/scoped";

const harness = vi.hoisted(() => ({ db: undefined as Db | undefined, userId: "" }));

vi.mock("@/lib/auth/session", () => ({ requireUser: async () => ({ id: harness.userId }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/db/scoped", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/scoped")>();
  return { ...actual, scopedFor: (userId: string) => actual.scoped(harness.db!, userId) };
});

function form(entries: [string, string][]): FormData {
  const data = new FormData();
  for (const [key, value] of entries) data.append(key, value);
  return data;
}

describe("savePreferencesAction", () => {
  it("saving preferences reruns the filters over the user's open items", async () => {
    const { db, close } = await makeTestDb();
    try {
      harness.db = db;
      harness.userId = (await createTestUser(db, "prefs-action@example.com")).id;
      const s = scoped(db, harness.userId);
      const source = await seedFeedSource(s);
      const junior = await seedFeedItem(s, source.id, { roleTitle: "Junior Designer" });
      const saved = await seedFeedItem(s, source.id, { roleTitle: "Junior Researcher", state: "saved" });
      const result = await savePreferencesAction(
        { ok: true },
        form([["titlesExclude", "junior"], ["currency", "USD"], ["scoreThreshold", "70"], ["followUpDays", "7"], ["savedDays", "3"]]),
      );
      expect(result?.ok).toBe(true);
      expect(await s.feedItem.getById(junior.id)).toMatchObject({ filterPass: false, filterFailed: ["title"] });
      expect((await s.feedItem.getById(saved.id))!.filterPass).toBe(true);
    } finally {
      await close();
    }
  });
});
