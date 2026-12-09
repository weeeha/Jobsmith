import { z } from "zod";
import type { ToolDefinition } from "../registry";
import { SLUG_PATTERN } from "@/lib/bridge/wire";
import { addMessage, messageInputSchema } from "@/lib/messages";

const input = z.object({
  slug: z.string().regex(SLUG_PATTERN, "slug must be letters, digits and hyphens."),
  direction: z.enum(["in", "out"]).describe("in: the user received it. out: the user sent it."),
  channel: z.enum(["email", "linkedin", "phone", "other"]),
  sent_at: z.string().describe("When it was sent or received, as an ISO 8601 date and time with an offset."),
  body_md: z.string().describe("The message text, up to 100,000 characters."),
  subject: z.string().optional(),
  person_name: z.string().optional().describe("The other party's name; matched to a person on the job."),
  person_email: z.string().optional().describe("The other party's address; matched before the name."),
  thread_key: z.string().optional().describe("The mail thread's id, so replies group together."),
  external_id: z.string().optional().describe("The mail's own id (Message-ID). Filing it again changes nothing."),
});

const output = z.object({
  id: z.string(),
  status: z.enum(["created", "unchanged"]),
  counterpart: z.string(),
  person_id: z.string().nullable(),
});

export const addMessageTool: ToolDefinition<typeof input, typeof output> = {
  name: "add_message",
  title: "Add a message",
  description:
    "File one email, LinkedIn message or call note under a job. Pass the mail's own id as external_id so filing it again changes nothing. It never sends anything.",
  input,
  output,
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  async handler(ctx, args) {
    const opportunity = await ctx.s.opportunity.getBySlug(args.slug);
    if (!opportunity) return { ok: false, code: "not_found", message: `No job with the slug ${args.slug}.` };
    const parsed = messageInputSchema.safeParse({
      direction: args.direction,
      channel: args.channel,
      sentAt: args.sent_at,
      bodyMd: args.body_md,
      subject: args.subject,
      personName: args.person_name,
      personEmail: args.person_email,
      threadKey: args.thread_key,
      externalId: args.external_id,
    });
    if (!parsed.success) {
      // Field names and the rule only: an issue never quotes the value.
      const issue = parsed.error.issues[0]!;
      return { ok: false, code: "invalid", message: `${String(issue.path[0] ?? "input")}: ${issue.message}` };
    }
    const result = await addMessage(ctx.s, opportunity.id, parsed.data, "claude");
    if (!result.ok) return { ok: false, code: result.code, message: result.message };
    const m = result.data.message;
    return {
      ok: true,
      structured: { id: m.id, status: result.data.status, counterpart: m.counterpart, person_id: m.personId },
    };
  },
};
