import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { ok, fail } from "@/lib/result";
import type { EmailDriver, EmailMessage } from "./driver";
import { renderEmail } from "./templates";

export function extractLinks(text: string): string[] {
  return [...text.matchAll(/https?:\/\/[^\s<>"]+/g)].map((match) => match[0]);
}

let lastMs = 0;

// Writes one JSON file per message so a test can read the link a person would
// have clicked. It never opens a connection.
export function createFakeEmailDriver(options: { dir: string; now?: () => Date }): EmailDriver {
  return {
    name: "fake",
    async send(message: EmailMessage) {
      try {
        const rendered = renderEmail(message.template, message.data as never);
        // A strictly increasing time keeps the file order equal to the send order.
        const ms = Math.max((options.now?.() ?? new Date()).getTime(), lastMs + 1);
        lastMs = ms;
        const stem = `${new Date(ms).toISOString().replace(/[:.]/g, "-")}-${message.template}-${randomBytes(4).toString("hex")}`;
        await mkdir(options.dir, { recursive: true });
        await writeFile(
          path.join(options.dir, `${stem}.json`),
          JSON.stringify(
            {
              to: message.to,
              template: message.template,
              subject: rendered.subject,
              text: rendered.text,
              links: extractLinks(rendered.text),
            },
            null,
            2,
          ),
        );
        return ok({ messageId: stem });
      } catch {
        return fail("email_error", "The fake outbox could not be written.");
      }
    },
  };
}
