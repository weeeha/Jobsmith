import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  user: null as { id: string; email: string; emailVerified: boolean } | null,
  admin: true,
  emails: ["owner@northwind.example"] as string[],
}));

class NotFound extends Error {}
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new NotFound("404");
  },
  redirect: () => {
    throw new Error("redirect");
  },
}));
vi.mock("@/lib/auth/session", () => ({
  requireUser: async () => {
    if (!state.user) throw new Error("redirect");
    return state.user;
  },
}));
vi.mock("@/lib/env", () => ({ env: () => ({ HOSTED: { adminEmails: state.emails } }) }));
vi.mock("@/lib/hosted/features", () => ({ features: () => ({ admin: state.admin }) }));

import { requireAdmin } from "@/lib/admin/require-admin";

beforeEach(() => {
  state.user = { id: "u1", email: "Owner@Northwind.example", emailVerified: true };
  state.admin = true;
  state.emails = ["owner@northwind.example"];
});

describe("requireAdmin", () => {
  it("passes a verified address on the list, in a different case", async () => {
    await expect(requireAdmin()).resolves.toMatchObject({ id: "u1" });
  });

  it("answers the 404 page for a non-admin, an unverified admin address and a copy with admin off", async () => {
    state.user = { id: "u2", email: "stranger@example.com", emailVerified: true };
    await expect(requireAdmin()).rejects.toBeInstanceOf(NotFound);
    state.user = { id: "u1", email: "owner@northwind.example", emailVerified: false };
    await expect(requireAdmin()).rejects.toBeInstanceOf(NotFound);
    state.user = { id: "u1", email: "owner@northwind.example", emailVerified: true };
    state.admin = false;
    await expect(requireAdmin()).rejects.toBeInstanceOf(NotFound);
  });

  it("a signed-out visitor never gets in", async () => {
    state.user = null;
    await expect(requireAdmin()).rejects.toThrow();
  });
});
