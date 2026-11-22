import { beforeEach, describe, expect, it, vi } from "vitest";

const createTransport = vi.fn();
vi.mock("nodemailer", () => ({ default: { createTransport: (...args: unknown[]) => createTransport(...args) } }));

import { createSmtpEmailDriver, SMTP_TIMEOUT_MS, smtpErrorCode } from "@/lib/email/smtp";

const message = {
  to: "riley@example.com",
  template: "reset_password",
  data: { url: "https://jobs.northwind.example/reset-password?token=t" },
} as const;

describe("smtp driver", () => {
  beforeEach(() => createTransport.mockReset());

  it("sends from, to, subject, text and html and returns the message id", async () => {
    const sendMail = vi.fn().mockResolvedValue({ messageId: "<m1@mail.example>" });
    const driver = createSmtpEmailDriver({ url: "smtp://x", from: "owner@northwind.example", transport: { sendMail } });
    const result = await driver.send(message);
    expect(result).toEqual({ ok: true, data: { messageId: "<m1@mail.example>" } });
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: "owner@northwind.example",
        to: "riley@example.com",
        subject: expect.any(String),
        text: expect.stringContaining("reset-password?token=t"),
        html: expect.stringContaining("reset-password?token=t"),
      }),
    );
  });

  it("builds its own transport with a 10 second timeout", () => {
    createTransport.mockReturnValue({ sendMail: vi.fn() });
    createSmtpEmailDriver({ url: "smtp://user@mail.example:25", from: "a@b.example" });
    expect(createTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "smtp://user@mail.example:25",
        connectionTimeout: 10_000,
        socketTimeout: 10_000,
      }),
    );
    expect(SMTP_TIMEOUT_MS).toBe(10_000);
  });

  it.each([
    [550, "email_rejected"],
    [421, "email_rate_limited"],
    [452, "email_rate_limited"],
    [undefined, "email_error"],
  ])("maps response code %s to %s", async (responseCode, code) => {
    const sendMail = vi.fn().mockRejectedValue(Object.assign(new Error("boom"), { responseCode }));
    const driver = createSmtpEmailDriver({ url: "smtp://x", from: "a@b.example", transport: { sendMail } });
    const result = await driver.send(message);
    expect(result).toMatchObject({ ok: false, code });
    expect(smtpErrorCode(new Error("x"))).toBe("email_error");
  });
});
