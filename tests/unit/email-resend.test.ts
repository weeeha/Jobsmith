import { describe, expect, it, vi } from "vitest";
import { createResendEmailDriver } from "@/lib/email/resend";

const message = {
  to: "riley@example.com",
  template: "verify_email",
  data: { name: "Riley", url: "https://jobs.northwind.example/verify-email?token=t" },
} as const;

function driverWith(send: ReturnType<typeof vi.fn>) {
  return createResendEmailDriver({ apiKey: "k".repeat(24), from: "owner@northwind.example", client: { emails: { send: send as never } } });
}

describe("resend driver", () => {
  it("sends from, to, subject, text and html and returns the id", async () => {
    const send = vi.fn().mockResolvedValue({ data: { id: "re_1" }, error: null });
    const result = await driverWith(send).send(message);
    expect(result).toEqual({ ok: true, data: { messageId: "re_1" } });
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        from: "owner@northwind.example",
        to: "riley@example.com",
        subject: expect.any(String),
        text: expect.stringContaining("verify-email?token=t"),
        html: expect.stringContaining("verify-email?token=t"),
      }),
    );
  });

  it.each([
    ["rate_limit_exceeded", "email_rate_limited"],
    ["validation_error", "email_rejected"],
    ["application_error", "email_error"],
  ])("maps error %s to %s", async (name, code) => {
    const send = vi.fn().mockResolvedValue({ data: null, error: { name, message: "riley@example.com failed" } });
    const result = await driverWith(send).send(message);
    expect(result).toMatchObject({ ok: false, code });
    // The provider's message holds the address; the driver must not repeat it.
    expect(JSON.stringify(result)).not.toContain("riley@example.com");
  });

  it("maps a thrown exception to email_error", async () => {
    const send = vi.fn().mockRejectedValue(new Error("network down"));
    expect(await driverWith(send).send(message)).toMatchObject({ ok: false, code: "email_error" });
  });
});
