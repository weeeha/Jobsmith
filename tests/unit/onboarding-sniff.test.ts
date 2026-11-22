import zlib from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sniffResume } from "@/lib/onboarding/sniff";
import { MAX_UPLOAD_BYTES } from "@/lib/onboarding/values";
import { buildZip } from "../helpers/zip";
import {
  buildDocm,
  buildDocx,
  buildEncryptedPdf,
  buildResumePdf,
  northwindResume,
} from "../helpers/resume-fixtures";

const enc = new TextEncoder();
const code = (r: ReturnType<typeof sniffResume>) => (r.ok ? r.data.kind : r.code);

afterEach(() => vi.restoreAllMocks());

describe("sniffResume", () => {
  it("accepts a pdf only under a .pdf name", () => {
    const pdf = buildResumePdf();
    expect(code(sniffResume(pdf, "resume.pdf"))).toBe("pdf");
    expect(code(sniffResume(pdf, "RESUME.PDF"))).toBe("pdf");
    expect(code(sniffResume(pdf, "resume.docx"))).toBe("upload_type");
    expect(code(sniffResume(pdf, "resume.txt"))).toBe("upload_type");
  });

  it("refuses a text file renamed .pdf and an encrypted pdf", () => {
    expect(code(sniffResume(enc.encode("# Riley\n\nJust text"), "resume.pdf"))).toBe("upload_type");
    expect(code(sniffResume(buildEncryptedPdf(), "resume.pdf"))).toBe("upload_encrypted");
  });

  it("does not mistake the word Encrypt inside ordinary text for an encrypted pdf", () => {
    const pdf = new TextEncoder().encode("%PDF-1.4\n(We Encrypt nothing) /Encrypted\n%%EOF");
    expect(code(sniffResume(pdf, "a.pdf"))).toBe("pdf");
  });

  it("accepts a docx and refuses a macro-enabled one under either name", () => {
    expect(code(sniffResume(buildDocx(northwindResume()), "resume.docx"))).toBe("docx");
    expect(code(sniffResume(buildDocm(northwindResume()), "resume.docx"))).toBe("upload_type");
    expect(code(sniffResume(buildDocm(northwindResume()), "resume.docm"))).toBe("upload_type");
    expect(code(sniffResume(buildDocx(northwindResume()), "resume.pdf"))).toBe("upload_type");
  });

  it("refuses a vbaProject.bin entry even when the content type looks plain", () => {
    const plain = buildDocx("x");
    // Rebuild with an extra entry through the zip helper's own output shape.
    const zip = buildZip([
      { name: "[Content_Types].xml", data: enc.encode('<Types><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>') },
      { name: "word/document.xml", data: enc.encode("<w:document/>") },
      { name: "word/vbaProject.bin", data: new Uint8Array([1]) },
    ]);
    expect(plain.length).toBeGreaterThan(0);
    expect(code(sniffResume(zip, "resume.docx"))).toBe("upload_type");
  });

  it("refuses a zip bomb from the central directory without inflating anything", () => {
    const inflate = vi.spyOn(zlib, "inflateRawSync");
    const bomb = buildZip(
      [
        { name: "[Content_Types].xml", data: enc.encode("<Types/>") },
        { name: "word/document.xml", data: enc.encode("<w:document/>") },
      ],
      { declaredUncompressed: 25 * 1024 * 1024 },
    );
    expect(code(sniffResume(bomb, "resume.docx"))).toBe("upload_too_large");
    expect(inflate).not.toHaveBeenCalled();
  });

  it("refuses 501 entries and a zip missing its required parts", () => {
    const many = buildZip(Array.from({ length: 501 }, (_, i) => ({ name: `f${i}.txt`, data: enc.encode("x") })));
    expect(code(sniffResume(many, "resume.docx"))).toBe("upload_too_large");
    const noDoc = buildZip([{ name: "[Content_Types].xml", data: enc.encode("<Types/>") }]);
    expect(code(sniffResume(noDoc, "resume.docx"))).toBe("upload_type");
    const noTypes = buildZip([{ name: "word/document.xml", data: enc.encode("<w:document/>") }]);
    expect(code(sniffResume(noTypes, "resume.docx"))).toBe("upload_type");
  });

  it("accepts markdown and text, and refuses NUL, invalid UTF-8 and other extensions", () => {
    const md = enc.encode(northwindResume());
    expect(code(sniffResume(md, "resume.md"))).toBe("text");
    expect(code(sniffResume(md, "resume.txt"))).toBe("text");
    expect(code(sniffResume(enc.encode("a\0b"), "resume.txt"))).toBe("upload_type");
    expect(code(sniffResume(new Uint8Array([0xff, 0xfe, 0x00]), "resume.txt"))).toBe("upload_type");
    expect(code(sniffResume(new Uint8Array([0xc3, 0x28, 0x41]), "resume.txt"))).toBe("upload_type");
    expect(code(sniffResume(md, "resume.rtf"))).toBe("upload_type");
    expect(code(sniffResume(md, "resume"))).toBe("upload_type");
  });

  it("caps the body at 5 MB and refuses an empty file", () => {
    const over = new Uint8Array(MAX_UPLOAD_BYTES + 1).fill(0x61);
    expect(code(sniffResume(over, "resume.txt"))).toBe("upload_too_large");
    const exact = new Uint8Array(MAX_UPLOAD_BYTES).fill(0x61);
    expect(code(sniffResume(exact, "resume.txt"))).toBe("text");
    expect(code(sniffResume(new Uint8Array(0), "resume.txt"))).toBe("upload_type");
  });
});
