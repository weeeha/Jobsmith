import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({ env: () => ({ APP_URL: "https://jobs.northwind.example" }) }));

import { appLink } from "@/lib/email/links";

describe("appLink", () => {
  it("starts with APP_URL and carries the query", () => {
    expect(appLink("/verify-email", { token: "t1" })).toBe("https://jobs.northwind.example/verify-email?token=t1");
    expect(appLink("login")).toBe("https://jobs.northwind.example/login");
  });

  it("takes no request or Host header as input", () => {
    expect(appLink.length).toBe(2); // path and query only
  });

  it("encodes query values", () => {
    expect(appLink("/x", { a: "b c&d" })).toBe("https://jobs.northwind.example/x?a=b+c%26d");
  });
});
