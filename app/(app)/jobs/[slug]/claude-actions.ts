"use server";

import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { briefTab, loadClaudeBrief } from "@/lib/bridge/claude-brief";
import { fail, ok, type Result } from "@/lib/result";

// Builds the "Copy context for Claude" text on the server, where the context
// builder lives, and returns it. Nothing is stored and nothing is sent: the
// browser puts it on the clipboard.
export async function claudeBriefAction(slug: string, tab: string): Promise<Result<{ text: string }, "not_found" | "invalid">> {
  const user = await requireUser();
  const parsed = z.string().min(1).max(200).safeParse(slug);
  if (!parsed.success) return fail("invalid", "That job link is not valid.");

  const text = await loadClaudeBrief(scopedFor(user.id), parsed.data, briefTab(tab), new Date());
  if (text === null) return fail("not_found", "This job no longer exists.");
  return ok({ text });
}
