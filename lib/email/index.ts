import { env, EnvError } from "@/lib/env";
import type { EmailConfig } from "./config";
import type { EmailDriver } from "./driver";
import { createFakeEmailDriver } from "./fake";

export * from "./driver";
export { appLink } from "./links";
export { renderEmail } from "./templates";

export function driverFromEmailConfig(config: EmailConfig): EmailDriver {
  if (config.provider === "fake") return createFakeEmailDriver({ dir: config.dir });
  // smtp and resend arrive with the next task.
  throw new EnvError("Invalid environment variables: EMAIL_PROVIDER");
}

let cached: EmailDriver | null | undefined;

export function getEmailDriver(): EmailDriver | null {
  if (cached === undefined) {
    const config = env().EMAIL;
    cached = config ? driverFromEmailConfig(config) : null;
  }
  return cached;
}
