import { describe, expect, it } from "vitest";
import { renderEmail } from "@/lib/email/templates";
import type { EmailData, EmailTemplateName } from "@/lib/email/driver";

const base = "https://jobs.northwind.example";
const cases: { [T in EmailTemplateName]: { data: EmailData[T]; urls: string[] } } = {
  verify_email: { data: { name: "Riley Example", url: `${base}/verify-email?token=t1` }, urls: [`${base}/verify-email?token=t1`] },
  reset_password: { data: { url: `${base}/reset-password?token=t2` }, urls: [`${base}/reset-password?token=t2`] },
  signup_existing: {
    data: { signInUrl: `${base}/login`, resetUrl: `${base}/reset-password` },
    urls: [`${base}/login`, `${base}/reset-password`],
  },
  delete_confirm: { data: { url: `${base}/settings?delete=t3` }, urls: [`${base}/settings?delete=t3`] },
  account_deleted: { data: {}, urls: [] },
  trial_ending: { data: { endsOn: "14 Dec", pricingUrl: `${base}/pricing` }, urls: [`${base}/pricing`] },
  payment_failed: { data: { portalUrl: `${base}/settings/plan`, graceEndsOn: "21 Dec" }, urls: [`${base}/settings/plan`] },
  global_cap_alert: { data: { used: 16000, cap: 20000 }, urls: [] },
};

describe("renderEmail", () => {
  for (const name of Object.keys(cases) as EmailTemplateName[]) {
    it(`${name} renders a subject, text and html with its links`, () => {
      const { data, urls } = cases[name];
      const out = renderEmail(name, data as never);
      expect(out.subject.length).toBeGreaterThan(0);
      expect(out.text.length).toBeGreaterThan(0);
      for (const url of urls) {
        expect(out.text).toContain(url);
        expect(out.html).toContain(url);
      }
    });

    it(`${name} has no tracking markup, foreign link or exclamation mark`, () => {
      const { data } = cases[name];
      const out = renderEmail(name, data as never);
      for (const part of [out.subject, out.text, out.html.replace("<!doctype html>", "")]) {
        expect(part).not.toContain("<img");
        expect(part.toLowerCase()).not.toContain("pixel");
        expect(part).not.toContain("!");
      }
      const hosts = [...(out.text + out.html).matchAll(/https?:\/\/([^/\s"<]+)/g)].map((m) => m[1]);
      for (const host of hosts) expect(host).toBe("jobs.northwind.example");
    });
  }

  it("global_cap_alert names the used and cap figures", () => {
    const out = renderEmail("global_cap_alert", { used: 16000, cap: 20000 });
    expect(out.text).toContain("16000");
    expect(out.text).toContain("20000");
  });

  it("escapes values in the html", () => {
    const out = renderEmail("verify_email", { name: "<b>Riley</b>", url: `${base}/x` });
    expect(out.html).not.toContain("<b>Riley");
    expect(out.html).toContain("&lt;b&gt;");
  });
});
