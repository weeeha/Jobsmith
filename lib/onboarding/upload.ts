import { fail, ok, type Result } from "@/lib/result";
import type { AiDriver } from "@/lib/ai/driver";
import type { Scoped } from "@/lib/db/scoped";
import { createDraft } from "./draft";
import { extractResumeText } from "./extract";
import { extractResume, plainDraft } from "./extract-resume";
import { UPLOAD_MESSAGES } from "./messages";
import { sniffResume } from "./sniff";
import { MAX_RESUME_CHARS, MAX_UPLOAD_BYTES, type UploadCode } from "./values";
import type { ResumeDraft } from "./draft-types";
import type { Meter } from "@/lib/credits/meter";
import { refundFor, reserveFor } from "@/lib/credits/metered";
import { assertNotSuspended } from "@/lib/credits/suspension";

/**
 * Reads the request body under a hard byte cap, like the bridge's reader but for
 * raw bytes. A truthful Content-Length over the cap is refused before any read;
 * a missing or lying one is caught while streaming, and the stream is cancelled
 * the moment the cap is passed.
 */
export async function readBodyCapped(
  request: Request,
  maxBytes: number,
): Promise<Result<Uint8Array, "upload_too_large">> {
  const declared = Number(request.headers.get("content-length") ?? "NaN");
  if (Number.isFinite(declared) && declared > maxBytes) {
    return fail("upload_too_large", UPLOAD_MESSAGES.upload_too_large);
  }
  if (!request.body) return ok(new Uint8Array(0));
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return fail("upload_too_large", UPLOAD_MESSAGES.upload_too_large);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return ok(bytes);
}

// A multipart body adds boundary and header bytes around the file, so its cap
// is a little above the file cap; sniffResume then enforces 5 MB on the file.
export const MULTIPART_SLACK_BYTES = 16 * 1024;

export type UploadDeps = {
  user: { id: string } | null;
  scope: (userId: string) => Scoped;
  ai: AiDriver | null;
  trustedOrigins: string[];
  now: () => Date;
  // Reads the resume for credits when set; a missing meter is free.
  meter?: Meter;
};

export type UploadOutcome =
  | { status: 200; body: { ok: true; generationId: string } }
  | { status: 400 | 401 | 403 | 413 | 422; body: { ok: false; code: UploadCode | "bad_request" | "unauthorized" | "forbidden" | "suspended"; message: string } };

function refused(
  status: 400 | 401 | 403 | 413 | 422,
  code: UploadCode | "bad_request" | "unauthorized" | "forbidden" | "suspended",
  message: string,
): UploadOutcome {
  return { status, body: { ok: false, code, message } };
}

function refusedUpload(code: UploadCode): UploadOutcome {
  return refused(code === "upload_too_large" ? 413 : 422, code, UPLOAD_MESSAGES[code]);
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * The upload handler without the framework around it: session, Origin, capped
 * read, sniff, extract, model cleanup, then a draft row. The file bytes live
 * in memory for the length of this call and are never written anywhere.
 */
export async function handleResumeUpload(request: Request, deps: UploadDeps): Promise<UploadOutcome> {
  const started = Date.now();
  const finish = (outcome: UploadOutcome): UploadOutcome => {
    // Outcome code and time only: no text, no file name.
    console.info(
      `[onboarding] upload outcome=${outcome.body.ok ? "ok" : outcome.body.code} ms=${Date.now() - started}`,
    );
    return outcome;
  };

  if (!deps.user) return finish(refused(401, "unauthorized", "Sign in to continue."));
  const origin = request.headers.get("origin");
  if (!origin || !deps.trustedOrigins.includes(origin)) {
    return finish(refused(403, "forbidden", "This request did not come from the app."));
  }

  const contentType = request.headers.get("content-type") ?? "";
  const isJson = contentType.includes("application/json");
  const isMultipart = contentType.includes("multipart/form-data");
  if (!isJson && !isMultipart) return finish(refused(400, "bad_request", "Send a file or pasted text."));

  const cap = isMultipart ? MAX_UPLOAD_BYTES + MULTIPART_SLACK_BYTES : MAX_RESUME_CHARS * 4 + 1024;
  const body = await readBodyCapped(request, cap);
  if (!body.ok) return finish(refusedUpload(body.code));

  let extracted: string;
  if (isJson) {
    let text: unknown;
    try {
      text = (JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body.data)) as { text?: unknown }).text;
    } catch {
      return finish(refused(400, "bad_request", "Send a file or pasted text."));
    }
    if (typeof text !== "string" || text.trim() === "") {
      return finish(refused(400, "bad_request", "Paste your resume text first."));
    }
    // Pasted text is a valid request with too much in it, so 422, not the 413
    // that the body cap gives a file stream.
    if (text.length > MAX_RESUME_CHARS) {
      return finish(refused(422, "upload_too_large", UPLOAD_MESSAGES.upload_too_large));
    }
    extracted = text.replace(/\r\n?/g, "\n");
  } else {
    let file: File | null = null;
    try {
      const form = await new Response(body.data as BodyInit, { headers: { "content-type": contentType } }).formData();
      const value = form.get("file");
      file = value instanceof File ? value : null;
    } catch {
      return finish(refused(400, "bad_request", "Send a file or pasted text."));
    }
    if (!file) return finish(refused(400, "bad_request", "Choose a file first."));
    const bytes = new Uint8Array(await file.arrayBuffer());
    const sniffed = sniffResume(bytes, file.name);
    if (!sniffed.ok) return finish(refusedUpload(sniffed.code));
    const text = await extractResumeText({ kind: sniffed.data.kind, bytes });
    if (!text.ok) return finish(refusedUpload(text.code));
    extracted = text.data.text;
  }

  const s = deps.scope(deps.user.id);
  const now = deps.now();
  // A suspended account's upload is refused; nothing was written yet.
  if (!(await assertNotSuspended(s)).ok) return finish(refused(403, "suspended", "This account is suspended. Writes are paused."));
  const hash = await sha256Hex(extracted);
  const metering = { meter: deps.meter, db: s.db };
  // The model call is paid for before it runs. A refusal (no credits, a limit)
  // gives the same draft as AI off, built from the text the parser already read.
  const reserved = deps.ai ? await reserveFor(metering, { userId: deps.user.id, task: "extract_resume", now }) : null;
  let draft: ResumeDraft;
  let meta = { modelId: null as string | null, inputTokens: null as number | null, outputTokens: null as number | null, credits: 0 };
  if (reserved?.kind === "refused") {
    draft = plainDraft(extracted, "no_credits");
  } else {
    let outcome: Awaited<ReturnType<typeof extractResume>>;
    try {
      outcome = await extractResume(deps.ai, extracted, { userId: deps.user.id });
    } catch (error) {
      await refundFor(metering, reserved?.reservation ?? null, { userId: deps.user.id, now });
      throw error;
    }
    if (outcome.status === "extracted") {
      draft = outcome.draft;
      meta = {
        modelId: outcome.modelId,
        inputTokens: outcome.usage.inputTokens,
        outputTokens: outcome.usage.outputTokens,
        credits: reserved?.reservation?.credits ?? 0,
      };
    } else {
      // A failed call is paid back; the text the parser read is shown instead.
      if (outcome.status === "ai_failed") await refundFor(metering, reserved?.reservation ?? null, { userId: deps.user.id, now });
      draft = plainDraft(extracted, outcome.status === "ai_off" ? "ai_off" : "ai_failed");
    }
  }
  const generationId = await createDraft(s, draft, { ...meta, ms: Date.now() - started, resumeHash: hash }, now);
  return finish({ status: 200, body: { ok: true, generationId } });
}
