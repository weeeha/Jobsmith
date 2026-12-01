import type { DeletionStatus } from "@/lib/db/schema/hosted";

// Job id, status and counts only. No address, no key, no document text.
export function logDelete(line: {
  jobId: string;
  status: DeletionStatus;
  attempts?: number;
  tables?: number;
  objects?: number;
  code?: string;
}): void {
  console.info("[delete]", JSON.stringify(line));
}
