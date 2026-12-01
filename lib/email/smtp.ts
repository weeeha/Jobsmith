import nodemailer from "nodemailer";
import { ok, fail } from "@/lib/result";
import type { EmailDriver, EmailErrorCode, EmailMessage } from "./driver";
import { renderEmail } from "./templates";

export const SMTP_TIMEOUT_MS = 10_000;

export type SmtpTransport = {
  sendMail(message: {
    from: string;
    to: string;
    subject: string;
    text: string;
    html: string;
  }): Promise<{ messageId: string }>;
};

export function smtpErrorCode(error: unknown): EmailErrorCode {
  const code = (error as { responseCode?: unknown } | null)?.responseCode;
  if (typeof code === "number") {
    if (code === 421 || code === 452) return "email_rate_limited";
    if (code >= 500 && code < 600) return "email_rejected";
  }
  return "email_error";
}

export function createSmtpEmailDriver(options: {
  url: string;
  from: string;
  transport?: SmtpTransport;
}): EmailDriver {
  const transport: SmtpTransport =
    options.transport ??
    nodemailer.createTransport({
      url: options.url,
      connectionTimeout: SMTP_TIMEOUT_MS,
      greetingTimeout: SMTP_TIMEOUT_MS,
      socketTimeout: SMTP_TIMEOUT_MS,
    });
  return {
    name: "smtp",
    async send(message: EmailMessage) {
      const rendered = renderEmail(message.template, message.data as never);
      try {
        const info = await transport.sendMail({
          from: options.from,
          to: message.to,
          subject: rendered.subject,
          text: rendered.text,
          html: rendered.html,
        });
        return ok({ messageId: info.messageId });
      } catch (error) {
        return fail(smtpErrorCode(error), "The SMTP server did not accept the message.");
      }
    },
  };
}
