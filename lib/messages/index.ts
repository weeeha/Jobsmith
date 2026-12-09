// Adding, editing and deleting the messages on a job. The Communications
// tab's actions, the bridge's add_message tool, the sent-draft hook and the
// demo seed all write through here.
import { z } from "zod";
import type { MessageRow, Scoped } from "@/lib/db/scoped";
import { MESSAGE_BODY_MAX, MESSAGE_CHANNELS, MESSAGE_DIRECTIONS, type MessageSource } from "@/lib/db/schema/message";
import { fail, ok, type Result } from "@/lib/result";

const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .optional()
    .nullable()
    .transform((v) => (v ? v : undefined));

export const messageInputSchema = z.object({
  direction: z.enum(MESSAGE_DIRECTIONS, "Choose received or sent."),
  channel: z.enum(MESSAGE_CHANNELS, "Choose a channel."),
  personName: optionalText(200, "Keep the name under 200 characters."),
  personEmail: z
    .string()
    .trim()
    .max(320)
    .optional()
    .nullable()
    .transform((v) => (v ? v : undefined))
    .pipe(z.email("Enter a valid email address.").optional()),
  subject: optionalText(300, "Keep the subject under 300 characters."),
  bodyMd: z
    .string()
    .trim()
    .min(1, "Write or paste the message.")
    .max(MESSAGE_BODY_MAX, "A message can hold up to 100,000 characters."),
  sentAt: z.iso.datetime({ offset: true, error: "Pick a date." }).transform((v) => new Date(v)),
  threadKey: optionalText(200, "Keep the thread key under 200 characters."),
  externalId: optionalText(500, "Keep the external id under 500 characters."),
});

export type MessageInput = z.input<typeof messageInputSchema>;
export type ParsedMessageInput = z.output<typeof messageInputSchema>;

export type PersonCandidate = { id: string; name: string; email: string | null };

const norm = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();

/** A person on the job, matched by email address first and then by name, ignoring case and spacing. */
export function matchPerson(people: PersonCandidate[], hint: { name?: string; email?: string }): PersonCandidate | null {
  if (hint.email) {
    const email = norm(hint.email);
    const byEmail = people.find((p) => p.email && norm(p.email) === email);
    if (byEmail) return byEmail;
  }
  if (hint.name) {
    const name = norm(hint.name);
    const byName = people.find((p) => norm(p.name) === name);
    if (byName) return byName;
  }
  return null;
}

async function peopleOnJob(s: Scoped, opportunityId: string): Promise<PersonCandidate[]> {
  const links = await s.opportunityPerson.listForOpportunity(opportunityId);
  return links.map((l) => ({ id: l.person.id, name: l.person.name, email: l.person.email }));
}

async function resolveParty(s: Scoped, opportunityId: string, input: ParsedMessageInput) {
  const person = matchPerson(await peopleOnJob(s, opportunityId), { name: input.personName, email: input.personEmail });
  const counterpart = person?.name ?? input.personName ?? input.personEmail ?? "Unknown";
  return { personId: person?.id ?? null, counterpart };
}

export type AddedMessage = { message: MessageRow; status: "created" | "unchanged" };

/** Files one message on a job. With an externalId already on the job, returns that row unchanged. */
export async function addMessage(
  s: Scoped,
  opportunityId: string,
  raw: ParsedMessageInput,
  source: MessageSource,
): Promise<Result<AddedMessage, "not_found">> {
  const opportunity = await s.opportunity.getById(opportunityId);
  if (!opportunity) return fail("not_found", "This job no longer exists.");
  const party = await resolveParty(s, opportunity.id, raw);
  const row = await s.message.insert({
    opportunityId: opportunity.id,
    personId: party.personId,
    counterpart: party.counterpart,
    direction: raw.direction,
    channel: raw.channel,
    subject: raw.subject ?? null,
    bodyMd: raw.bodyMd,
    sentAt: raw.sentAt,
    source,
    externalId: raw.externalId ?? null,
    threadKey: raw.threadKey ?? null,
  });
  if (row) return ok({ message: row, status: "created" });
  const existing = await s.message.findByExternalId(opportunity.id, raw.externalId!);
  return ok({ message: existing!, status: "unchanged" });
}

/** Edits a message the person added. Messages Claude filed are read-only. */
export async function updateMessage(
  s: Scoped,
  opportunityId: string,
  messageId: string,
  raw: ParsedMessageInput,
): Promise<Result<MessageRow, "message_not_found" | "not_editable">> {
  const existing = await s.message.getById(messageId);
  if (!existing || existing.opportunityId !== opportunityId) {
    return fail("message_not_found", "This message no longer exists.");
  }
  if (existing.source !== "manual") return fail("not_editable", "Messages Claude filed can be deleted, not edited.");
  const party = await resolveParty(s, opportunityId, raw);
  const row = await s.message.update(messageId, {
    personId: party.personId,
    counterpart: party.counterpart,
    direction: raw.direction,
    channel: raw.channel,
    subject: raw.subject ?? null,
    bodyMd: raw.bodyMd,
    sentAt: raw.sentAt,
  });
  if (!row) return fail("message_not_found", "This message no longer exists.");
  return ok(row);
}

export async function deleteMessage(
  s: Scoped,
  opportunityId: string,
  messageId: string,
): Promise<Result<null, "message_not_found">> {
  const existing = await s.message.getById(messageId);
  if (!existing || existing.opportunityId !== opportunityId) {
    return fail("message_not_found", "This message no longer exists.");
  }
  await s.message.deleteById(messageId);
  return ok(null);
}
