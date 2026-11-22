import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetRegistry, withRegistry } from "../helpers/packs";
import { parsePack, type Pack } from "@/lib/packs/schema";
import validMinimal from "../fixtures/packs/valid-minimal.json";

const mocks = vi.hoisted(() => ({
  signUp: vi.fn(),
  upsert: vi.fn(),
  setPack: vi.fn(),
  order: [] as string[],
}));

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
vi.mock("@/lib/auth/first-run", () => ({ isFirstRun: async () => true }));
vi.mock("@/lib/auth", () => ({ auth: { api: { signUpEmail: mocks.signUp } } }));
vi.mock("@/lib/env", () => ({ env: () => ({ SETUP_TOKEN: undefined }) }));
vi.mock("@/lib/db/scoped", () => ({
  scopedFor: () => ({ profile: { upsert: mocks.upsert, setPack: mocks.setPack } }),
}));

import { setupAction } from "@/app/(auth)/setup/actions";

function fixturePack(): Pack {
  const parsed = parsePack(validMinimal);
  if (!parsed.ok) throw new Error("fixture invalid");
  return parsed.pack;
}

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  data.set("email", "me@example.com");
  data.set("password", "a-long-enough-password");
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

beforeEach(() => {
  mocks.order.length = 0;
  mocks.signUp.mockReset().mockImplementation(async () => {
    mocks.order.push("signUp");
    return { user: { id: "u1" } };
  });
  mocks.upsert.mockReset().mockImplementation(async () => {
    mocks.order.push("upsert");
  });
  mocks.setPack.mockReset().mockImplementation(async () => {
    mocks.order.push("setPack");
  });
  withRegistry([fixturePack()]);
});
afterEach(() => resetRegistry());

describe("setupAction pack choice", () => {
  it("with an unknown packId returns the error and creates no account", async () => {
    const state = await setupAction(undefined, form({ packId: "nope" }));
    expect(state).toEqual({ error: "Pick one of the listed role packs." });
    expect(mocks.signUp).not.toHaveBeenCalled();
  });

  it("with a valid packId creates the account then calls choosePack", async () => {
    await expect(setupAction(undefined, form({ packId: "valid-minimal" }))).rejects.toThrow("redirect:/board");
    expect(mocks.order).toEqual(["signUp", "upsert", "setPack"]);
    expect(mocks.setPack).toHaveBeenCalledWith("valid-minimal", 1);
  });

  it("with no packId keeps product design", async () => {
    await expect(setupAction(undefined, form({}))).rejects.toThrow("redirect:/board");
    expect(mocks.setPack).toHaveBeenCalledWith("product-design", 1);
  });
});
