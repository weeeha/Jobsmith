import { Resend } from "resend";
import { ok, fail } from "@/lib/result";
import type { EmailDriver, EmailErrorCode, EmailMessage } from "./driver";
import { renderEmail } from "./templates";

export type ResendClient = {
  emails: {
    send(payload: {
      from: string;
      to: string;
      subject: string;
      text: string;
      html: string;
    }): Promise<{ data: { id: string } | null; error: { name: string; message: string } | null }>;
  };
};

export function resendErrorCode(name: string): EmailErrorCode {
  if (name === "rate_limit_exceeded" || name === "daily_quota_exceeded" || name === "monthly_quota_exceeded") {
    return "email_rate_limited";
  }
  if (name === "validation_error" || name === "invalid_to_address") return "email_rejected";
  return "email_error";
}

// Resend has no per-message tracking switch: open and click tracking are
// settings of the sending domain. The templates carry plain links only, and
// the launch checklist tells the operator to turn tracking off on the domain.
export function createResendEmailDriver(options: {
  apiKey: string;
  from: string;
  client?: ResendClient;
}): EmailDriver {
  const client: ResendClient =
    options.client ?? (new Resend(options.apiKey) as unknown as ResendClient);
  return {
    name: "resend",
    async send(message: EmailMessage) {
      const rendered = renderEmail(message.template, message.data as never);
      try {
        const { data, error } = await client.emails.send({
          from: options.from,
          to: message.to,
          subject: rendered.subject,
          text: rendered.text,
          html: rendered.html,
        });
        if (error || !data) {
          return fail(resendErrorCode(error?.name ?? ""), "Resend did not accept the message.");
        }
        return ok({ messageId: data.id });
      } catch {
        return fail("email_error", "Resend could not be reached.");
      }
    },
  };
}
