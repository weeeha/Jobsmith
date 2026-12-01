import type { EmailErrorCode, EmailTemplateName } from "./driver";

// Ids, template names and outcomes only. No address and no message text.
export function logEmail(line: {
  userId: string | null;
  template: EmailTemplateName;
  messageId: string | null;
  outcome: "sent" | EmailErrorCode;
}): void {
  console.info("[email]", JSON.stringify(line));
}
