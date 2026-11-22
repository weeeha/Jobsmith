import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { createFakeDriver } from "@/lib/ai/fake";
import { scoped } from "@/lib/db/scoped";
import { getDraft } from "@/lib/onboarding/draft";
import { handleResumeUpload, type UploadDeps } from "@/lib/onboarding/upload";
import {
  buildDocm,
  buildEncryptedPdf,
  buildResumePdf,
  buildScannedPdf,
  northwindResume,
} from "../helpers/resume-fixtures";

vi.mock("@/lib/auth/session", () => ({ getUser: async () => null, requireUser: async () => null }));

const ORIGIN = "http://localhost:3000";
const enc = new TextEncoder();
const now = new Date("2026-11-22T10:00:00Z");

afterEach(() => vi.restoreAllMocks());

async function setup(options: { ai?: UploadDeps["ai"] } = {}) {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, "upload@example.com");
  const deps: UploadDeps = {
    user: { id: user.id },
    scope: (id) => scoped(db, id),
    ai: options.ai === undefined ? createFakeDriver() : options.ai,
    trustedOrigins: [ORIGIN],
    now: () => now,
  };
  return { db, close, user, deps };
}

function filePost(bytes: Uint8Array, name: string, headers: Record<string, string> = { origin: ORIGIN }) {
  const form = new FormData();
  form.set("file", new File([bytes as BlobPart], name));
  return new Request(`${ORIGIN}/api/upload/resume`, { method: "POST", body: form, headers });
}

function jsonPost(text: string, headers: Record<string, string> = { origin: ORIGIN }) {
  return new Request(`${ORIGIN}/api/upload/resume`, {
    method: "POST",
    body: JSON.stringify({ text }),
    headers: { "content-type": "application/json", ...headers },
  });
}

describe("POST /api/upload/resume handler", () => {
  it("answers 401 with no session and writes no row", async () => {
    const { db, close, deps } = await setup();
    try {
      const out = await handleResumeUpload(filePost(enc.encode("x"), "a.md"), { ...deps, user: null });
      expect(out.status).toBe(401);
      const { generation } = await import("@/lib/db/schema");
      expect(await db.select().from(generation)).toEqual([]);
    } finally {
      await close();
    }
  });

  it("answers 403 when Origin is absent or not trusted", async () => {
    const { close, deps } = await setup();
    try {
      expect((await handleResumeUpload(filePost(enc.encode("x"), "a.md", {}), deps)).status).toBe(403);
      expect(
        (await handleResumeUpload(filePost(enc.encode("x"), "a.md", { origin: "https://evil.example" }), deps)).status,
      ).toBe(403);
    } finally {
      await close();
    }
  });

  it("refuses a body over the cap with 413 and cancels the stream", async () => {
    const { close, deps } = await setup();
    try {
      let cancelled = false;
      let pulled = 0;
      const stream = new ReadableStream<Uint8Array>({
        pull(controller) {
          pulled += 1;
          controller.enqueue(new Uint8Array(1024 * 1024));
        },
        cancel() {
          cancelled = true;
        },
      });
      const request = new Request(`${ORIGIN}/api/upload/resume`, {
        method: "POST",
        body: stream,
        headers: { origin: ORIGIN, "content-type": "multipart/form-data; boundary=x" },
        // @ts-expect-error duplex is required by undici for a streamed body
        duplex: "half",
      });
      const out = await handleResumeUpload(request, deps);
      expect(out.status).toBe(413);
      expect(out.body).toMatchObject({ ok: false, code: "upload_too_large" });
      expect(cancelled).toBe(true);
      expect(pulled).toBeLessThan(20);
    } finally {
      await close();
    }
  });

  it("refuses a file one byte over 5 MB with 413", async () => {
    const { close, deps } = await setup();
    try {
      const out = await handleResumeUpload(filePost(new Uint8Array(5 * 1024 * 1024 + 1).fill(0x61), "big.txt"), deps);
      expect(out.status).toBe(413);
      expect(out.body).toMatchObject({ code: "upload_too_large" });
    } finally {
      await close();
    }
  });

  it("turns a markdown file into a cleaned draft, writes no file and stores nothing else", async () => {
    const { db, close, user, deps } = await setup();
    try {
      const writes = vi.spyOn(fs, "writeFileSync");
      const writeAsync = vi.spyOn(fs.promises, "writeFile");
      const out = await handleResumeUpload(filePost(enc.encode(northwindResume()), "resume.md"), deps);
      expect(out.status).toBe(200);
      expect(writes).not.toHaveBeenCalled();
      expect(writeAsync).not.toHaveBeenCalled();
      if (!out.body.ok) throw new Error("expected ok");
      const draft = await getDraft(scoped(db, user.id), out.body.generationId, now);
      expect(draft?.shown).toBe("cleaned");
      expect(draft?.extractedText).toContain("Riley Example");
      expect(draft?.headline).toBeTruthy();
    } finally {
      await close();
    }
  });

  it("reads a PDF upload", async () => {
    const { db, close, user, deps } = await setup();
    try {
      const out = await handleResumeUpload(filePost(buildResumePdf(), "resume.pdf"), deps);
      expect(out.status).toBe(200);
      if (!out.body.ok) throw new Error("expected ok");
      const draft = await getDraft(scoped(db, user.id), out.body.generationId, now);
      expect(draft?.extractedText).toContain("Riley Example");
    } finally {
      await close();
    }
  });

  it("accepts pasted text up to 60,000 characters and refuses 60,001", async () => {
    const { close, deps } = await setup({ ai: null });
    try {
      const ok = await handleResumeUpload(jsonPost("a".repeat(60_000)), deps);
      expect(ok.status).toBe(200);
      const over = await handleResumeUpload(jsonPost("a".repeat(60_001)), deps);
      expect(over.status).toBe(422);
      expect(over.body).toMatchObject({ ok: false, code: "upload_too_large" });
    } finally {
      await close();
    }
  });

  it("maps a scanned PDF, an encrypted PDF and a DOCM to their codes", async () => {
    const { close, deps } = await setup();
    try {
      const scanned = await handleResumeUpload(filePost(buildScannedPdf(), "scan.pdf"), deps);
      expect(scanned.status).toBe(422);
      expect(scanned.body).toEqual({
        ok: false,
        code: "upload_no_text",
        message: "This PDF has no text we can read. Paste your resume instead.",
      });
      const locked = await handleResumeUpload(filePost(buildEncryptedPdf(), "locked.pdf"), deps);
      expect(locked.body).toMatchObject({ code: "upload_encrypted" });
      const docm = await handleResumeUpload(filePost(buildDocm("x"), "macro.docx"), deps);
      expect(docm.body).toMatchObject({ code: "upload_type" });
    } finally {
      await close();
    }
  });

  it("with AI off still saves a draft holding the parsed text and the reason", async () => {
    const { db, close, user, deps } = await setup({ ai: null });
    try {
      const out = await handleResumeUpload(filePost(enc.encode(northwindResume()), "resume.md"), deps);
      expect(out.status).toBe(200);
      if (!out.body.ok) throw new Error("expected ok");
      const draft = await getDraft(scoped(db, user.id), out.body.generationId, now);
      expect(draft).toMatchObject({ shown: "extracted", reason: "ai_off", cleanedMd: null });
      expect(draft?.extractedText).toContain("Riley Example");
    } finally {
      await close();
    }
  });

  it("with a failing model keeps the parsed text and says ai_failed", async () => {
    const { db, close, user, deps } = await setup();
    try {
      const out = await handleResumeUpload(filePost(enc.encode(`${northwindResume()}\nResume fail\n`), "resume.md"), deps);
      expect(out.status).toBe(200);
      if (!out.body.ok) throw new Error("expected ok");
      const draft = await getDraft(scoped(db, user.id), out.body.generationId, now);
      expect(draft).toMatchObject({ shown: "extracted", reason: "ai_failed" });
    } finally {
      await close();
    }
  });

  it("logs only an outcome code and milliseconds", async () => {
    const { close, deps } = await setup();
    try {
      const info = vi.spyOn(console, "info").mockImplementation(() => {});
      await handleResumeUpload(filePost(enc.encode(northwindResume()), "my-secret-resume.md"), deps);
      const line = info.mock.calls.map((c) => String(c[0])).find((l) => l.startsWith("[onboarding]"));
      expect(line).toMatch(/^\[onboarding\] upload outcome=ok ms=\d+$/);
      expect(line).not.toContain("secret");
    } finally {
      await close();
    }
  });
});

describe("the route module", () => {
  it("exports maxDuration 60 and POST", async () => {
    const route = await import("@/app/api/upload/resume/route");
    expect(route.maxDuration).toBe(60);
    expect(typeof route.POST).toBe("function");
  });

  it("never imports lib/storage or writes to the file system", () => {
    const root = path.resolve(__dirname, "../..");
    const files = [
      "app/api/upload/resume/route.ts",
      "lib/onboarding/upload.ts",
      "lib/onboarding/extract.ts",
      "lib/onboarding/draft.ts",
    ];
    for (const file of files) {
      const source = fs.readFileSync(path.join(root, file), "utf8");
      expect(source, file).not.toMatch(/lib\/storage/);
      expect(source, file).not.toMatch(/from "node:fs/);
    }
  });
});
