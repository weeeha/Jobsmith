"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { scopedFor, type Scoped } from "@/lib/db/scoped";
import { addMessage, deleteMessage, messageInputSchema, updateMessage } from "@/lib/messages";
import { opportunityIdSchema } from "@/lib/pipeline/action-schemas";
import { messageFor } from "@/lib/pipeline/messages";
import { fieldErrorsFromZod, type FormState } from "@/lib/forms/state";
import { fail, ok, type Result } from "@/lib/result";

// The Communications tab's add, edit and delete. Messages are written only
// through lib/messages, which the bridge's add_message also uses.

const messageIdSchema = z.uuid();

async function revalidateJob(s: Scoped, opportunityId: string) {
  const opportunity = await s.opportunity.getById(opportunityId);
  if (opportunity) revalidatePath(`/jobs/${opportunity.slug}`);
}

function text(formData: FormData, name: string): string | undefined {
  const value = formData.get(name);
  return typeof value === "string" ? value : undefined;
}

// The dialog's Person field takes a name or an address; one with an @ is
// matched as an address.
function inputFromFormData(formData: FormData) {
  const person = text(formData, "person")?.trim() ?? "";
  return {
    direction: text(formData, "direction"),
    channel: text(formData, "channel"),
    personName: person.includes("@") ? undefined : person,
    personEmail: person.includes("@") ? person : undefined,
    subject: text(formData, "subject"),
    bodyMd: text(formData, "bodyMd"),
    sentAt: text(formData, "sentAt"),
  };
}

function invalid(error: z.ZodError): FormState {
  const fieldErrors = fieldErrorsFromZod(error);
  // The form names the field Person; the schema has two.
  const person = fieldErrors.personEmail ?? fieldErrors.personName;
  if (person) fieldErrors.person = person;
  return { ok: false, code: "invalid", message: messageFor("invalid"), fieldErrors };
}

export async function addMessageAction(opportunityId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!opportunityIdSchema.safeParse(opportunityId).success) return { ok: false, code: "not_found", message: messageFor("not_found") };
  const parsed = messageInputSchema.safeParse(inputFromFormData(formData));
  if (!parsed.success) return invalid(parsed.error);
  const s = scopedFor(user.id);
  const result = await addMessage(s, opportunityId, parsed.data, "manual");
  if (!result.ok) return { ok: false, code: result.code, message: messageFor(result.code) };
  await revalidateJob(s, opportunityId);
  return { ok: true };
}

export async function updateMessageAction(
  opportunityId: string,
  messageId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser();
  if (!opportunityIdSchema.safeParse(opportunityId).success || !messageIdSchema.safeParse(messageId).success) {
    return { ok: false, code: "message_not_found", message: messageFor("message_not_found") };
  }
  const parsed = messageInputSchema.safeParse(inputFromFormData(formData));
  if (!parsed.success) return invalid(parsed.error);
  const s = scopedFor(user.id);
  const result = await updateMessage(s, opportunityId, messageId, parsed.data);
  if (!result.ok) return { ok: false, code: result.code, message: messageFor(result.code) };
  await revalidateJob(s, opportunityId);
  return { ok: true };
}

export async function deleteMessageAction(opportunityId: string, messageId: string): Promise<Result<null, string>> {
  const user = await requireUser();
  if (!opportunityIdSchema.safeParse(opportunityId).success || !messageIdSchema.safeParse(messageId).success) {
    return fail("message_not_found", messageFor("message_not_found"));
  }
  const s = scopedFor(user.id);
  const result = await deleteMessage(s, opportunityId, messageId);
  if (!result.ok) return fail(result.code, messageFor(result.code));
  await revalidateJob(s, opportunityId);
  return ok(null);
}
