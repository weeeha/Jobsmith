import { installUint8ArrayBase64 } from "@/lib/polyfills/uint8array-base64";
import { fail, ok, type Result } from "@/lib/result";
import {
  MAX_PDF_PAGES,
  MAX_RESUME_CHARS,
  MIN_PDF_TEXT_CHARS,
  PARSER_TIMEOUT_MS,
  type UploadCode,
} from "./values";
import type { ResumeKind } from "./sniff";

export type ExtractedText = { text: string; truncated: boolean };

type PdfDocument = { numPages: number; destroy?: () => Promise<void> | void };

// The parser seam. Production loads unpdf and mammoth lazily so a copy that
// never receives an upload does not pay for them; tests pass stubs.
export type ResumeParsers = {
  openPdf(bytes: Uint8Array, options: { isEvalSupported: false }): Promise<PdfDocument>;
  pdfText(doc: PdfDocument): Promise<string>;
  docxMarkdown(bytes: Uint8Array): Promise<string>;
};

export const defaultParsers: ResumeParsers = {
  async openPdf(bytes, options) {
    // Before pdf.js loads: otherwise it installs base64 methods that break
    // every JWT signed afterwards (lib/polyfills/uint8array-base64.ts).
    installUint8ArrayBase64();
    const { getDocumentProxy } = await import("unpdf");
    // pdf.js takes ownership of the buffer it is given, so hand it a copy. The
    // bundled pdf.js has no eval path and its typings omit isEvalSupported, but
    // the flag stays as a guard should the build be swapped for one that has.
    return getDocumentProxy(bytes.slice(), options as Parameters<typeof getDocumentProxy>[1]);
  },
  async pdfText(doc) {
    installUint8ArrayBase64();
    const { extractText } = await import("unpdf");
    const result = await extractText(doc as Parameters<typeof extractText>[0], { mergePages: true });
    return result.text;
  },
  async docxMarkdown(bytes) {
    // convertToMarkdown exists at runtime but is missing from mammoth's typings.
    const mammoth = (await import("mammoth")) as unknown as {
      convertToMarkdown(input: { buffer: Buffer }): Promise<{ value: string }>;
    };
    const result = await mammoth.convertToMarkdown({ buffer: Buffer.from(bytes) });
    // Mammoth escapes markdown punctuation ("Montreal\\."); a resume is prose,
    // so the backslashes only get in the way of reading and editing.
    return result.value.replace(/\\([\\`*_{}[\]()#+\-.!])/g, "$1");
  },
};

const MESSAGES = {
  timeout: "Reading that file took too long. Paste your resume instead.",
  pages: "That PDF has more than 10 pages. Paste your resume instead.",
  noText: "This PDF has no text we can read. Paste your resume instead.",
  encrypted: "That PDF is password protected. Paste your resume instead.",
  type: "We could not read that file. Paste your resume instead.",
} as const;

class TimeoutError extends Error {}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new TimeoutError("parser timeout")), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

function isPasswordError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return error.name === "PasswordException" || /password/i.test(error.message);
}

function clip(raw: string): ExtractedText {
  const text = raw.replace(/\r\n?/g, "\n");
  if (text.length <= MAX_RESUME_CHARS) return { text, truncated: false };
  return { text: text.slice(0, MAX_RESUME_CHARS), truncated: true };
}

async function extractPdf(
  bytes: Uint8Array,
  parsers: ResumeParsers,
  timeoutMs: number,
): Promise<Result<ExtractedText, UploadCode>> {
  let doc: PdfDocument | null = null;
  try {
    const run = async (): Promise<Result<string, UploadCode>> => {
      doc = await parsers.openPdf(bytes, { isEvalSupported: false });
      // The page count is known before any text is read.
      if (doc.numPages > MAX_PDF_PAGES) return fail("upload_too_many_pages", MESSAGES.pages);
      return ok(await parsers.pdfText(doc));
    };
    const result = await withTimeout(run(), timeoutMs);
    if (!result.ok) return result;
    const trimmed = result.data.trim();
    if (trimmed.length < MIN_PDF_TEXT_CHARS) return fail("upload_no_text", MESSAGES.noText);
    return ok(clip(trimmed));
  } catch (error) {
    if (error instanceof TimeoutError) return fail("upload_timeout", MESSAGES.timeout);
    if (isPasswordError(error)) return fail("upload_encrypted", MESSAGES.encrypted);
    return fail("upload_type", MESSAGES.type);
  } finally {
    const open = doc as PdfDocument | null;
    if (open?.destroy) {
      try {
        await open.destroy();
      } catch {
        // A document that will not close has nothing left to protect.
      }
    }
  }
}

/**
 * Turns an already sniffed upload into text. PDF goes through unpdf with eval
 * off, DOCX through mammoth to markdown, text is a UTF-8 read. Nothing here
 * logs the text or the file name.
 */
export async function extractResumeText(
  file: { kind: ResumeKind; bytes: Uint8Array },
  options: { timeoutMs?: number; parsers?: ResumeParsers } = {},
): Promise<Result<ExtractedText, UploadCode>> {
  const timeoutMs = options.timeoutMs ?? PARSER_TIMEOUT_MS;
  const parsers = options.parsers ?? defaultParsers;

  if (file.kind === "pdf") return extractPdf(file.bytes, parsers, timeoutMs);

  if (file.kind === "docx") {
    try {
      const markdown = await withTimeout(parsers.docxMarkdown(file.bytes), timeoutMs);
      if (markdown.trim().length === 0) return fail("upload_no_text", MESSAGES.noText);
      return ok(clip(markdown.trim()));
    } catch (error) {
      if (error instanceof TimeoutError) return fail("upload_timeout", MESSAGES.timeout);
      return fail("upload_type", MESSAGES.type);
    }
  }

  const text = new TextDecoder("utf-8").decode(file.bytes);
  if (text.trim().length === 0) return fail("upload_no_text", MESSAGES.noText);
  return ok(clip(text));
}
