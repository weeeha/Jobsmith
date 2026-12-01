import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createFakeEmailDriver } from "@/lib/email/fake";
import { latestLink, readOutbox } from "../helpers/outbox";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "outbox-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("fake email driver", () => {
  it("writes one json file per message and returns its stem", async () => {
    const driver = createFakeEmailDriver({ dir });
    const result = await driver.send({
      to: "riley@example.com",
      template: "verify_email",
      data: { name: "Riley", url: "https://jobs.northwind.example/verify-email?token=t1" },
    });
    expect(result.ok).toBe(true);
    const files = readdirSync(dir);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/^\d{4}-\d{2}-\d{2}T[\d-]+Z-verify_email-[0-9a-f]{8}\.json$/);
    if (result.ok) expect(files[0]).toBe(`${result.data.messageId}.json`);
    const [message] = readOutbox(dir);
    expect(message).toMatchObject({ to: "riley@example.com", template: "verify_email" });
    expect(message.links).toEqual(["https://jobs.northwind.example/verify-email?token=t1"]);
  });

  it("keeps send order and lets a test read the newest link", async () => {
    const driver = createFakeEmailDriver({ dir, now: () => new Date("2026-12-01T10:00:00Z") });
    for (const token of ["old", "new"]) {
      await driver.send({
        to: "riley@example.com",
        template: "reset_password",
        data: { url: `https://jobs.northwind.example/reset-password?token=${token}` },
      });
    }
    expect(latestLink(dir, "riley@example.com", "reset_password")).toContain("token=new");
    expect(() => latestLink(dir, "other@example.com", "reset_password")).toThrow();
  });

  it("fails with email_error when the folder cannot be written", async () => {
    const blocker = path.join(dir, "blocker");
    writeFileSync(blocker, "a file where a folder should be");
    const driver = createFakeEmailDriver({ dir: path.join(blocker, "outbox") });
    const result = await driver.send({ to: "a@b.example", template: "account_deleted", data: {} });
    expect(result).toMatchObject({ ok: false, code: "email_error" });
  });
});
