import zlib from "node:zlib";
import { fail, ok, type Result } from "@/lib/result";
import {
  MAX_DOCX_ENTRIES,
  MAX_DOCX_UNCOMPRESSED,
  MAX_UPLOAD_BYTES,
  type UploadCode,
} from "./values";

export type ResumeKind = "pdf" | "docx" | "text";

const DOCX_MAIN_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml";
const CONTENT_TYPES_MAX = 64 * 1024;
const EOCD_SEARCH = 65_557;

const REFUSED = {
  type: "That file type is not supported. Use a PDF, DOCX, markdown or text file, or paste your resume instead.",
  large: "That file is too large. Paste your resume instead.",
  encrypted: "That PDF is password protected. Paste your resume instead.",
} as const;

function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot < 0 ? "" : fileName.slice(dot).toLowerCase();
}

function startsWith(bytes: Uint8Array, ascii: string): boolean {
  if (bytes.length < ascii.length) return false;
  for (let i = 0; i < ascii.length; i++) if (bytes[i] !== ascii.charCodeAt(i)) return false;
  return true;
}

// `/Encrypt` followed by a space, `<`, `/` or a digit is the trailer entry; the
// bare word inside text does not match.
function hasEncryptEntry(bytes: Uint8Array): boolean {
  const needle = [0x2f, 0x45, 0x6e, 0x63, 0x72, 0x79, 0x70, 0x74];
  outer: for (let i = 0; i + needle.length < bytes.length; i++) {
    for (let j = 0; j < needle.length; j++) if (bytes[i + j] !== needle[j]) continue outer;
    const next = bytes[i + needle.length];
    if (next === 0x20 || next === 0x3c || next === 0x2f || (next >= 0x30 && next <= 0x39)) return true;
  }
  return false;
}

type ZipEntry = {
  name: string;
  method: number;
  compressedSize: number;
  uncompressedSize: number;
  localOffset: number;
};

function readCentralDirectory(bytes: Uint8Array): Result<ZipEntry[], UploadCode> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const floor = Math.max(0, bytes.length - EOCD_SEARCH);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= floor; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return fail("upload_type", REFUSED.type);
  const total = view.getUint16(eocd + 10, true);
  const dirOffset = view.getUint32(eocd + 16, true);
  // 0xffff means the count lives in a zip64 record; nothing legitimate needs that here.
  if (total === 0xffff || total > MAX_DOCX_ENTRIES) return fail("upload_too_large", REFUSED.large);
  const entries: ZipEntry[] = [];
  let pos = dirOffset;
  let uncompressedTotal = 0;
  const decoder = new TextDecoder("utf-8");
  for (let n = 0; n < total; n++) {
    if (pos + 46 > bytes.length || view.getUint32(pos, true) !== 0x02014b50) {
      return fail("upload_type", REFUSED.type);
    }
    const method = view.getUint16(pos + 10, true);
    const compressedSize = view.getUint32(pos + 20, true);
    const uncompressedSize = view.getUint32(pos + 24, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localOffset = view.getUint32(pos + 42, true);
    if (pos + 46 + nameLen > bytes.length) return fail("upload_type", REFUSED.type);
    const name = decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
    uncompressedTotal += uncompressedSize;
    if (uncompressedTotal > MAX_DOCX_UNCOMPRESSED) return fail("upload_too_large", REFUSED.large);
    entries.push({ name, method, compressedSize, uncompressedSize, localOffset });
    pos += 46 + nameLen + extraLen + commentLen;
  }
  return ok(entries);
}

function readEntryText(bytes: Uint8Array, entry: ZipEntry, maxOut: number): string | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const at = entry.localOffset;
  if (at + 30 > bytes.length || view.getUint32(at, true) !== 0x04034b50) return null;
  const start = at + 30 + view.getUint16(at + 26, true) + view.getUint16(at + 28, true);
  const raw = bytes.subarray(start, start + entry.compressedSize);
  try {
    if (entry.method === 0) return new TextDecoder().decode(raw.subarray(0, maxOut));
    if (entry.method === 8) {
      // maxOutputLength makes the inflater throw instead of growing past the cap.
      return new TextDecoder().decode(zlib.inflateRawSync(raw, { maxOutputLength: maxOut }));
    }
  } catch {
    return null;
  }
  return null;
}

function sniffDocx(bytes: Uint8Array): Result<ResumeKind, UploadCode> {
  const dir = readCentralDirectory(bytes);
  if (!dir.ok) return dir;
  const names = new Set(dir.data.map((e) => e.name));
  if (!names.has("word/document.xml") || !names.has("[Content_Types].xml")) {
    return fail("upload_type", REFUSED.type);
  }
  if (dir.data.some((e) => e.name.toLowerCase().endsWith("vbaproject.bin"))) {
    return fail("upload_type", REFUSED.type);
  }
  const types = dir.data.find((e) => e.name === "[Content_Types].xml")!;
  // The cap is on what inflation may produce, whatever the header claims.
  const text = readEntryText(bytes, types, CONTENT_TYPES_MAX);
  if (text === null) return fail("upload_type", REFUSED.type);
  if (text.includes("macroEnabled")) return fail("upload_type", REFUSED.type);
  if (!text.includes(DOCX_MAIN_TYPE)) return fail("upload_type", REFUSED.type);
  return ok("docx");
}

/**
 * Decides what an uploaded resume is from its bytes, never from its name, and
 * then requires the extension to agree. DOCX limits come from the zip central
 * directory, so nothing is inflated before the entry count and total size are
 * known.
 */
export function sniffResume(
  bytes: Uint8Array,
  fileName: string,
): Result<{ kind: ResumeKind }, UploadCode> {
  if (bytes.length > MAX_UPLOAD_BYTES) return fail("upload_too_large", REFUSED.large);
  if (bytes.length === 0) return fail("upload_type", REFUSED.type);
  const ext = extensionOf(fileName);

  if (startsWith(bytes, "%PDF-")) {
    if (ext !== ".pdf") return fail("upload_type", REFUSED.type);
    if (hasEncryptEntry(bytes)) return fail("upload_encrypted", REFUSED.encrypted);
    return ok({ kind: "pdf" });
  }

  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
    if (ext !== ".docx") return fail("upload_type", REFUSED.type);
    const docx = sniffDocx(bytes);
    if (!docx.ok) return docx;
    return ok({ kind: "docx" });
  }

  if (ext !== ".md" && ext !== ".txt") return fail("upload_type", REFUSED.type);
  if (bytes.includes(0)) return fail("upload_type", REFUSED.type);
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return fail("upload_type", REFUSED.type);
  }
  return ok({ kind: "text" });
}
