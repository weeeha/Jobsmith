// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ env: {} as Record<string, unknown> }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("@/lib/env", () => ({ env: () => state.env }));

import PrivacyPage from "@/app/(public)/privacy/page";
import TermsPage from "@/app/(public)/terms/page";

describe("legal pages", () => {
  it("answer 404 when HOSTED is unset", () => {
    state.env = { HOSTED: null, EMAIL: null, AI: null, TTS: null, BILLING: null };
    expect(() => PrivacyPage()).toThrow("NEXT_NOT_FOUND");
    expect(() => TermsPage()).toThrow("NEXT_NOT_FOUND");
  });

  it("render with the operator values when hosted", () => {
    state.env = {
      HOSTED: { operator: "Northwind Traders Ltd", contactEmail: "privacy@northwind.example", hosting: "Vercel and Neon" },
      EMAIL: null,
      AI: null,
      TTS: null,
      BILLING: null,
    };
    expect(() => PrivacyPage()).not.toThrow();
    expect(() => TermsPage()).not.toThrow();
  });
});
