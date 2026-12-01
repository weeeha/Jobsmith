import { env } from "@/lib/env";
import type { EmailConfig } from "./config";
import type { EmailDriver } from "./driver";
import { createFakeEmailDriver } from "./fake";
import { createSmtpEmailDriver } from "./smtp";
import { createResendEmailDriver } from "./resend";

export * from "./driver";
export { appLink } from "./links";
export { renderEmail } from "./templates";

export function driverFromEmailConfig(config: EmailConfig): EmailDriver {
  if (config.provider === "fake") return createFakeEmailDriver({ dir: config.dir });
  if (config.provider === "smtp") return createSmtpEmailDriver({ url: config.url, from: config.from });
  return createResendEmailDriver({ apiKey: config.apiKey, from: config.from });
}

let cached: EmailDriver | null | undefined;

export function getEmailDriver(): EmailDriver | null {
  if (cached === undefined) {
    const config = env().EMAIL;
    cached = config ? driverFromEmailConfig(config) : null;
  }
  return cached;
}
