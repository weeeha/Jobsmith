import { describe, expect, it } from "vitest";
import { driverFromEmailConfig } from "@/lib/email";
import { parseEmailConfig } from "@/lib/email/config";

// Needs a real mailbox: set JOBSMITH_LIVE_EMAIL=1, the provider's variables and
// EMAIL_LIVE_TO. Skipped everywhere else, including CI.
const live = process.env.JOBSMITH_LIVE_EMAIL === "1" && Boolean(process.env.EMAIL_LIVE_TO);

describe.skipIf(!live)("live email", () => {
  it("sends verify_email through the configured provider", async () => {
    const parsed = parseEmailConfig(process.env);
    if (!parsed.ok || !parsed.config) throw new Error("set EMAIL_PROVIDER and its variables");
    const result = await driverFromEmailConfig(parsed.config).send({
      to: process.env.EMAIL_LIVE_TO!,
      template: "verify_email",
      data: { name: "Live check", url: "https://example.com/verify-email?token=live" },
    });
    expect(result.ok).toBe(true);
  });
});
