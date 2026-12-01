import { z } from "zod";

import { KEY_PATTERN } from "@/lib/bridge/wire";

// Where a refresh is asked for: a job page (the job's own document or its
// company's) or the company page. Server actions parse their input with this.
export type RefreshTarget = { slug: string; scope: "opportunity" | "company" } | { companyId: string };

export const refreshTargetSchema = z.union([
  z.object({ slug: z.string().min(1).max(200), scope: z.enum(["opportunity", "company"]) }).strict(),
  z.object({ companyId: z.uuid() }).strict(),
]);

export const docKeySchema = z.string().regex(KEY_PATTERN);
