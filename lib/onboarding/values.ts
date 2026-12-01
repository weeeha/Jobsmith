export const UPLOAD_CODES = [
  "upload_too_large",
  "upload_type",
  "upload_encrypted",
  "upload_too_many_pages",
  "upload_no_text",
  "upload_timeout",
] as const;
export type UploadCode = (typeof UPLOAD_CODES)[number];

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const MAX_RESUME_CHARS = 60_000;
export const MAX_PDF_PAGES = 10;
export const MAX_DOCX_ENTRIES = 500;
export const MAX_DOCX_UNCOMPRESSED = 20 * 1024 * 1024;
export const PARSER_TIMEOUT_MS = 10_000;
// A PDF that yields fewer characters than this is treated as a scan.
export const MIN_PDF_TEXT_CHARS = 200;
