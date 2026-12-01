import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { profileInputSchema, saveProfile } from "@/lib/profile";
import { loadClaudeBrief, BRIEF_ASKS } from "@/lib/bridge/claude-brief";
import { seedOpportunity, FIXTURE_NOW } from "../helpers/opportunity-fixture";
import { expectOk } from "../helpers/result";

describe("loadClaudeBrief", () => {
  it("joins the tab's ask, the job's context and the owner's resume", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "brief-owner@example.com");
      const s = scoped(db, user.id);
      const { slug } = await seedOpportunity(s, { companyName: "Northwind Labs", roleTitle: "Design Lead" });
      expectOk(await saveProfile(s, profileInputSchema.parse({ headline: "", timezone: "UTC", resumeMd: "# Ana\n\nTen years of product design." })));

      const text = await loadClaudeBrief(s, slug, "documents", FIXTURE_NOW);
      expect(text).not.toBeNull();
      expect(text!.startsWith(BRIEF_ASKS.documents)).toBe(true);
      expect(text).toContain('company: "Northwind Labs"');
      expect(text).toContain('role: "Design Lead"');
      expect(text).toContain("Ten years of product design.");
    } finally {
      await close();
    }
  });

  it("answers null for another user's job, and never shows their resume", async () => {
    const { db, close } = await makeTestDb();
    try {
      const owner = await createTestUser(db, "brief-a@example.com");
      const other = await createTestUser(db, "brief-b@example.com");
      const { slug } = await seedOpportunity(scoped(db, owner.id));
      expectOk(await saveProfile(scoped(db, owner.id), profileInputSchema.parse({ headline: "", timezone: "UTC", resumeMd: "Owner's resume" })));

      expect(await loadClaudeBrief(scoped(db, other.id), slug, "overview", FIXTURE_NOW)).toBeNull();
    } finally {
      await close();
    }
  });
});
