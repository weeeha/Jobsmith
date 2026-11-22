import type { UploadCode } from "./values";

// One plain sentence per code, each ending with the way out: paste instead.
export const UPLOAD_MESSAGES: Record<UploadCode, string> = {
  upload_too_large: "That is too large to read here. Keep it under 5 MB, or paste your resume instead.",
  upload_type: "We can read PDF, DOCX, markdown and text files, and nothing else. Choose one of those, or paste your resume instead.",
  upload_encrypted: "This PDF is password protected, so we cannot open it. Paste your resume instead.",
  upload_too_many_pages: "This PDF has more than 10 pages, which is more than a resume needs. Paste your resume instead.",
  upload_no_text: "This PDF has no text we can read. Paste your resume instead.",
  upload_timeout: "Reading this file took too long. Paste your resume instead.",
};
