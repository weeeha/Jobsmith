import { describe, expect, it, vi } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { connectClient } from "../helpers/mcp-client";
import { scoped } from "@/lib/db/scoped";
import type { Db } from "@/lib/db/client";
import type { BridgeDeps } from "@/lib/bridge/auth";
import { createApiToken } from "@/lib/auth/api-token";
import { defaultStages } from "@/lib/pipeline/rules";
import { productDesignVocab } from "../helpers/packs";

const NOW = new Date("2026-11-21T12:00:00.000Z");
const BODY = "BODY-MARKER-7731 Thanks for the call. Thursday at 10 works.";

function depsFor(db: Db): BridgeDeps {
  let n = 0;
  return { db, now: () => NOW, revalidate: () => {}, requestId: () => `req-${++n}`, appUrl: "http://localhost:3000" };
}

async function setup() {
  const { db, close } = await makeTestDb();
  const a = await createTestUser(db, "msgs-a@example.com");
  const s = scoped(db, a.id);
  const c = await s.company.insert({ name: "Northwind Labs", nameKey: "northwindlabs" });
  const opp = await s.opportunity.insert({ companyId: c.id, slug: "northwind-lead", roleTitle: "Design Lead" });
  const stages = await s.stage.insertMany(
    defaultStages(productDesignVocab()).map((d, i) => ({ opportunityId: opp.id, kind: d.kind, label: d.label, position: i })),
  );
  await s.opportunity.update(opp.id, { currentStageId: stages[0]!.id });
  const ines = await s.person.insert({ companyId: c.id, name: "Ines Varga", email: "ines@northwind.example" });
  await s.opportunityPerson.link({ opportunityId: opp.id, personId: ines.id, role: "hiring_manager" });
  const other = await s.person.insert({ companyId: c.id, name: "Ines V", email: null });
  await s.opportunityPerson.link({ opportunityId: opp.id, personId: other.id, role: "interviewer" });
  const token = await createApiToken(s, "T");
  if (!token.ok) throw new Error("token");
  const client = await connectClient(depsFor(db), token.data.token);
  return { db, close, s, opp, ines, client };
}

const filed = (over: Record<string, unknown> = {}) => ({
  slug: "northwind-lead",
  direction: "in",
  channel: "email",
  sent_at: "2026-11-20T09:00:00Z",
  subject: "Interview times",
  body_md: BODY,
  ...over,
});

type Listed = { messages: { id: string; body_md: string; counterpart: string }[]; next_cursor: string | null };

describe("list_messages and add_message", () => {
  it("add_message then list_messages returns it with its body", async () => {
    const { close, client } = await setup();
    try {
      const added = await client.callTool({ name: "add_message", arguments: filed({ person_name: "Ines Varga" }) });
      expect(added.isError).toBeFalsy();
      expect(added.structuredContent).toMatchObject({ status: "created", counterpart: "Ines Varga" });
      const listed = await client.callTool({ name: "list_messages", arguments: { slug: "northwind-lead" } });
      const out = listed.structuredContent as Listed;
      expect(out.messages.map((m) => m.body_md)).toEqual([BODY]);
      expect(out.next_cursor).toBeNull();
    } finally {
      await close();
    }
  });

  it("add_message twice with one external_id stores one row and answers unchanged", async () => {
    const { close, s, opp, client } = await setup();
    try {
      const args = filed({ external_id: "<CA+abc@mail.example>" });
      const first = await client.callTool({ name: "add_message", arguments: args });
      const second = await client.callTool({ name: "add_message", arguments: { ...args, body_md: "edited copy" } });
      expect(first.structuredContent).toMatchObject({ status: "created" });
      expect(second.structuredContent).toMatchObject({ status: "unchanged", id: (first.structuredContent as { id: string }).id });
      expect(await s.message.countForOpportunity(opp.id)).toBe(1);
      expect((await s.message.listAll())[0]!.source).toBe("claude");
    } finally {
      await close();
    }
  });

  it("add_message matches a person on the job by email before name", async () => {
    const { close, ines, client } = await setup();
    try {
      const res = await client.callTool({
        name: "add_message",
        arguments: filed({ person_name: "Ines V", person_email: "Ines@Northwind.example" }),
      });
      expect(res.structuredContent).toMatchObject({ person_id: ines.id, counterpart: "Ines Varga" });
    } finally {
      await close();
    }
  });

  it("list_messages pages with next_cursor and returns null at the end", async () => {
    const { close, client } = await setup();
    try {
      for (let day = 1; day <= 5; day += 1) {
        await client.callTool({ name: "add_message", arguments: filed({ sent_at: `2026-11-0${day}T09:00:00Z`, body_md: `day ${day}` }) });
      }
      const first = (await client.callTool({ name: "list_messages", arguments: { slug: "northwind-lead", limit: 2 } })).structuredContent as Listed;
      expect(first.messages.map((m) => m.body_md)).toEqual(["day 5", "day 4"]);
      const second = (await client.callTool({ name: "list_messages", arguments: { slug: "northwind-lead", limit: 2, cursor: first.next_cursor } }))
        .structuredContent as Listed;
      expect(second.messages.map((m) => m.body_md)).toEqual(["day 3", "day 2"]);
      const third = (await client.callTool({ name: "list_messages", arguments: { slug: "northwind-lead", limit: 2, cursor: second.next_cursor } }))
        .structuredContent as Listed;
      expect(third.messages.map((m) => m.body_md)).toEqual(["day 1"]);
      expect(third.next_cursor).toBeNull();
      const bad = await client.callTool({ name: "list_messages", arguments: { slug: "northwind-lead", cursor: "not-a-cursor" } });
      expect(bad.isError).toBe(true);
    } finally {
      await close();
    }
  });

  it("an unknown slug is not_found for both tools", async () => {
    const { close, client } = await setup();
    try {
      for (const [name, args] of [["list_messages", { slug: "nope" }], ["add_message", filed({ slug: "nope" })]] as const) {
        const res = await client.callTool({ name, arguments: args });
        expect(res.isError).toBe(true);
        expect(JSON.stringify(res.content)).toContain("No job with the slug nope.");
      }
    } finally {
      await close();
    }
  });

  it("a body over 100,000 characters is invalid and stores nothing", async () => {
    const { close, s, client } = await setup();
    try {
      const res = await client.callTool({ name: "add_message", arguments: filed({ body_md: "x".repeat(100_001) }) });
      expect(res.isError).toBe(true);
      expect(JSON.stringify(res.content)).toContain("bodyMd: A message can hold up to 100,000 characters.");
      expect(await s.message.listAll()).toEqual([]);
    } finally {
      await close();
    }
  });

  it("no console line carries the body, on success or on a database error", async () => {
    const { db, close, client } = await setup();
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      await client.callTool({ name: "add_message", arguments: filed() });
      await client.callTool({ name: "list_messages", arguments: { slug: "northwind-lead" } });
      const real = db.insert.bind(db);
      (db as unknown as { insert: unknown }).insert = () => {
        throw new Error(`insert failed with params ${BODY}`);
      };
      const failed = await client.callTool({ name: "add_message", arguments: filed({ external_id: "x-2" }) });
      (db as unknown as { insert: unknown }).insert = real;
      expect(failed.isError).toBe(true);
      expect(JSON.stringify(failed.content)).not.toContain("BODY-MARKER");
      expect(info.mock.calls.length + error.mock.calls.length).toBeGreaterThan(0);
      for (const spy of [info, error, warn, log]) {
        for (const call of spy.mock.calls) expect(JSON.stringify(call.map(String))).not.toContain("BODY-MARKER");
      }
    } finally {
      info.mockRestore();
      error.mockRestore();
      warn.mockRestore();
      log.mockRestore();
      await close();
    }
  });
});
