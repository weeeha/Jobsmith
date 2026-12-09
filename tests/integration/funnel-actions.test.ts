import { afterEach, describe, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import type { Db } from "@/lib/db/client";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { saveSearchStartedAction } from "@/app/(app)/reports/actions";
import { getSearchStartedOn } from "@/lib/profile";
import { makeTestDb, createTestUser } from "../helpers/db";

const harness = vi.hoisted(() => ({ db: undefined as Db | undefined, userId: "", requireUser: vi.fn() }));

vi.mock("@/lib/auth/session", () => ({
  requireUser: async () => {
    harness.requireUser();
    return { id: harness.userId };
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/db/scoped", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/scoped")>();
  return { ...actual, scopedFor: (userId: string) => actual.scoped(harness.db!, userId) };
});

afterEach(() => {
  vi.clearAllMocks();
});

async function signIn(db: Db, email: string): Promise<Scoped> {
  harness.db = db;
  const user = await createTestUser(db, email);
  harness.userId = user.id;
  return scoped(db, user.id);
}

function form(value: string): FormData {
  const data = new FormData();
  data.set("searchStartedOn", value);
  return data;
}

describe("saveSearchStartedAction", () => {
  it("calls requireUser, saves a valid date, clears on an empty value, rejects a future date, and revalidates /reports and Home", async () => {
    const { db, close } = await makeTestDb();
    try {
      const s = await signIn(db, "funnel-action@example.com");

      expect(await saveSearchStartedAction(undefined, form("2026-09-01"))).toEqual({ ok: true });
      expect(harness.requireUser).toHaveBeenCalledTimes(1);
      expect(await getSearchStartedOn(s)).toBe("2026-09-01");
      const paths = vi.mocked(revalidatePath).mock.calls.map((c) => c[0]);
      expect(paths).toContain("/reports");
      expect(paths).toContain("/");

      expect(await saveSearchStartedAction(undefined, form(""))).toEqual({ ok: true });
      expect(await getSearchStartedOn(s)).toBeNull();

      await saveSearchStartedAction(undefined, form("2026-09-01"));
      vi.mocked(revalidatePath).mockClear();
      const rejected = await saveSearchStartedAction(undefined, form("2999-01-01"));
      expect(rejected).toMatchObject({ ok: false, message: "Enter a date that is not in the future." });
      expect(await getSearchStartedOn(s)).toBe("2026-09-01");
      expect(revalidatePath).not.toHaveBeenCalled();
    } finally {
      await close();
    }
  });
});
