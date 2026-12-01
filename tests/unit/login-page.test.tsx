// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const state = vi.hoisted(() => ({
  env: {} as Record<string, unknown>,
}));

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
vi.mock("@/lib/auth/first-run", () => ({ isFirstRun: async () => false }));
vi.mock("@/lib/auth/session", () => ({ getUser: async () => null }));
vi.mock("@/lib/env", () => ({ env: () => state.env }));
vi.mock("@/components/source-link", () => ({ SourceLink: () => null }));
vi.mock("@/app/(auth)/login/login-form", () => ({ LoginForm: () => <form data-testid="login-form" /> }));
vi.mock("@/app/(auth)/login/demo-button", () => ({ DemoButton: () => <button>Try the demo</button> }));

import LoginPage from "@/app/(auth)/login/page";

async function html(env: Record<string, unknown>): Promise<string> {
  state.env = { DEMO_MODE: false, HOSTED: null, EMAIL: null, BILLING: null, ...env };
  const element = await LoginPage({ searchParams: Promise.resolve({}), params: Promise.resolve({}) } as never);
  return renderToStaticMarkup(element);
}

describe("login page links", () => {
  it("has no reset link when neither HOSTED nor an email driver is set", async () => {
    const out = await html({});
    expect(out).not.toContain("Forgot your password");
    expect(out).not.toContain("Create an account");
  });

  it("shows the reset link for a self-hosted copy with an email driver", async () => {
    const out = await html({ EMAIL: { provider: "fake" } });
    expect(out).toContain("Forgot your password");
    expect(out).not.toContain("Create an account");
  });

  it("shows both links when hosted, and no demo button", async () => {
    const out = await html({ HOSTED: {}, EMAIL: { provider: "resend" }, DEMO_MODE: true });
    expect(out).toContain("Forgot your password");
    expect(out).toContain("Create an account");
    expect(out).not.toContain("Try the demo");
  });

  it("keeps the demo button when DEMO_MODE is on, never next to a sign-up link", async () => {
    const out = await html({ DEMO_MODE: true });
    expect(out).toContain("Try the demo");
    expect(out).not.toContain("Create an account");
  });
});
