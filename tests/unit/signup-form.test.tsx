// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const actions = vi.hoisted(() => ({ signUpAction: vi.fn() }));
vi.mock("@/app/(auth)/signup/actions", () => actions);

import { SignUpForm } from "@/app/(auth)/signup/signup-form";

describe("SignUpForm", () => {
  it("has Name, Email and Password fields and a required terms checkbox that names both pages", () => {
    const { container } = render(<SignUpForm inviteRequired={false} />);
    expect(screen.getByLabelText("Name")).toBeTruthy();
    expect(screen.getByLabelText("Email")).toBeTruthy();
    expect(screen.getByLabelText("Password")).toBeTruthy();
    expect(screen.queryByLabelText("Invite code")).toBeNull();
    const box = container.querySelector<HTMLInputElement>('input[name="acceptTerms"]');
    expect(box?.required).toBe(true);
    expect(screen.getByRole("link", { name: "terms" }).getAttribute("href")).toBe("/terms");
    expect(screen.getByRole("link", { name: "privacy page" }).getAttribute("href")).toBe("/privacy");
  });

  it("shows an Invite code field only when the prop says so", () => {
    render(<SignUpForm inviteRequired />);
    expect(screen.getByLabelText("Invite code")).toBeTruthy();
  });
});
