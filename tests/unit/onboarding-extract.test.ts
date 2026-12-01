import { describe, expect, it, vi } from "vitest";
import { extractResumeText, type ResumeParsers } from "@/lib/onboarding/extract";
import { MAX_RESUME_CHARS } from "@/lib/onboarding/values";
import { buildPdf } from "../helpers/pdf";
import {
  buildDocx,
  buildResumePdf,
  buildScannedPdf,
  northwindResume,
} from "../helpers/resume-fixtures";

const enc = new TextEncoder();
const fail = (r: Awaited<ReturnType<typeof extractResumeText>>) => (r.ok ? "ok" : r.code);

describe("extractResumeText", () => {
  it("reads a pdf with the real parser", async () => {
    const result = await extractResumeText({ kind: "pdf", bytes: buildResumePdf() });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.text).toContain("Riley Example");
    expect(result.data.text).toContain("Senior Product Designer");
    expect(result.data.text.length).toBeLessThanOrEqual(MAX_RESUME_CHARS);
    expect(result.data.truncated).toBe(false);
  });

  it("refuses 11 pages before reading text and passes 10", async () => {
    const page = "Northwind Traders ".repeat(20);
    const eleven = await extractResumeText({ kind: "pdf", bytes: buildPdf({ pages: Array(11).fill(page) }) });
    expect(fail(eleven)).toBe("upload_too_many_pages");
    const ten = await extractResumeText({ kind: "pdf", bytes: buildPdf({ pages: Array(10).fill(page) }) });
    expect(fail(ten)).toBe("ok");
  });

  it("does not read text when the page count is over the limit", async () => {
    const pdfText = vi.fn(async () => "x");
    const parsers: ResumeParsers = {
      openPdf: async () => ({ numPages: 11 }),
      pdfText,
      docxMarkdown: async () => "",
    };
    const result = await extractResumeText({ kind: "pdf", bytes: new Uint8Array([1]) }, { parsers });
    expect(fail(result)).toBe("upload_too_many_pages");
    expect(pdfText).not.toHaveBeenCalled();
  });

  it("asks for pasted text when a pdf holds fewer than 200 characters", async () => {
    const result = await extractResumeText({ kind: "pdf", bytes: buildScannedPdf() });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("upload_no_text");
      expect(result.message).toBe("This PDF has no text we can read. Paste your resume instead.");
    }
  });

  it("maps a password exception from the parser to upload_encrypted", async () => {
    const parsers: ResumeParsers = {
      openPdf: async () => {
        const error = new Error("No password given");
        error.name = "PasswordException";
        throw error;
      },
      pdfText: async () => "",
      docxMarkdown: async () => "",
    };
    expect(fail(await extractResumeText({ kind: "pdf", bytes: new Uint8Array([1]) }, { parsers }))).toBe(
      "upload_encrypted",
    );
  });

  it("maps any other parser throw to upload_type", async () => {
    const parsers: ResumeParsers = {
      openPdf: async () => {
        throw new Error("Invalid PDF structure");
      },
      pdfText: async () => "",
      docxMarkdown: async () => "",
    };
    expect(fail(await extractResumeText({ kind: "pdf", bytes: new Uint8Array([1]) }, { parsers }))).toBe(
      "upload_type",
    );
  });

  it("turns a docx into markdown with its heading and bullets", async () => {
    const result = await extractResumeText({ kind: "docx", bytes: buildDocx(northwindResume()) });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.text).toContain("Riley Example");
    expect(result.data.text).toMatch(/^# .*Riley Example/m);
    expect(result.data.text).toMatch(/^- .*shipment tracking/m);
    expect(result.data.text).not.toContain("\\.");
    expect(result.data.text).toContain("check-in flow");
  });

  it("passes markdown through apart from line ending normalization", async () => {
    const result = await extractResumeText({ kind: "text", bytes: enc.encode("# Riley\r\n\r\n- one\r\n") });
    expect(result.ok && result.data.text).toBe("# Riley\n\n- one\n");
  });

  it("cuts text at 60,000 characters and says so", async () => {
    const result = await extractResumeText({ kind: "text", bytes: enc.encode("a".repeat(100_000)) });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.text).toHaveLength(MAX_RESUME_CHARS);
      expect(result.data.truncated).toBe(true);
    }
  });

  it("answers upload_timeout when the parser is slower than the limit", async () => {
    const parsers: ResumeParsers = {
      openPdf: () => new Promise((resolve) => setTimeout(() => resolve({ numPages: 1 }), 50)),
      pdfText: async () => "",
      docxMarkdown: async () => "",
    };
    const result = await extractResumeText({ kind: "pdf", bytes: new Uint8Array([1]) }, { timeoutMs: 1, parsers });
    expect(fail(result)).toBe("upload_timeout");
  });

  it("opens the pdf with isEvalSupported false", async () => {
    const openPdf = vi.fn(async () => ({ numPages: 1 }));
    const parsers: ResumeParsers = { openPdf, pdfText: async () => "x".repeat(300), docxMarkdown: async () => "" };
    await extractResumeText({ kind: "pdf", bytes: new Uint8Array([1]) }, { parsers });
    expect(openPdf).toHaveBeenCalledWith(expect.anything(), { isEvalSupported: false });
  });
});
