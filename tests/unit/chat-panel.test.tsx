// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { UIMessage } from "ai";
import { ChatPanel, errorText, isJobPage, type JobsmithChat } from "@/components/chat/chat-panel";
import { AppShell } from "@/components/app-shell";

vi.mock("next/navigation", () => ({ usePathname: () => "/board", useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next-themes", () => ({ useTheme: () => ({ theme: "light", setTheme: vi.fn() }) }));
vi.mock("@/lib/offline/clear", () => ({ clearOfflineData: vi.fn() }));
vi.mock("@/components/notify/bell", () => ({ Bell: () => null }));
vi.mock("@/components/shell/search-dialog", () => ({ SearchDialog: () => null }));
vi.mock("@/components/super-ai/account-menu", () => ({ AccountMenu: () => null }));

let wide = true;
beforeAll(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: wide, media: query, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

function fakeChat(overrides: Partial<JobsmithChat> = {}): JobsmithChat {
  return {
    id: "c",
    messages: [],
    status: "ready",
    error: undefined,
    sendMessage: vi.fn(async () => undefined),
    stop: vi.fn(async () => undefined),
    setMessages: vi.fn(),
    clearError: vi.fn(),
    regenerate: vi.fn(),
    resumeStream: vi.fn(),
    addToolResult: vi.fn(),
    addToolOutput: vi.fn(),
    addToolApprovalResponse: vi.fn(),
    ...overrides,
  } as unknown as JobsmithChat;
}

describe("ChatPanel", () => {
  it("offers job questions on a job page and sends one with the page path", () => {
    const chat = fakeChat();
    render(<ChatPanel chat={chat} pathname="/jobs/acme-designer" onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Summarize this job" }));
    expect(chat.sendMessage).toHaveBeenCalledWith({ text: "Summarize this job" }, { body: { page: "/jobs/acme-designer" } });
  });

  it("sends on Enter, keeps Shift+Enter for a new line, and never sends blank text", () => {
    const chat = fakeChat();
    render(<ChatPanel chat={chat} pathname="/board" onClose={vi.fn()} />);
    const box = screen.getByRole("textbox", { name: "Message the assistant" });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(chat.sendMessage).not.toHaveBeenCalled();
    fireEvent.change(box, { target: { value: "  which jobs?  " } });
    fireEvent.keyDown(box, { key: "Enter", shiftKey: true });
    expect(chat.sendMessage).not.toHaveBeenCalled();
    fireEvent.keyDown(box, { key: "Enter" });
    expect(chat.sendMessage).toHaveBeenCalledWith({ text: "which jobs?" }, { body: { page: "/board" } });
  });

  it("shows turns, a running tool line and a Stop button while it streams", () => {
    const messages = [
      { id: "u", role: "user", parts: [{ type: "text", text: "how many jobs" }] },
      { id: "a", role: "assistant", parts: [{ type: "tool-list_jobs", toolCallId: "t", state: "input-available", input: {} }] },
    ] as unknown as UIMessage[];
    const chat = fakeChat({ messages, status: "streaming" });
    render(<ChatPanel chat={chat} pathname="/" onClose={vi.fn()} />);
    expect(screen.getByText("how many jobs")).toBeTruthy();
    expect(screen.getByText("Reading your jobs")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(chat.stop).toHaveBeenCalled();
  });

  it("asks before a write, sends the answer with the page, and holds the message box until then", () => {
    const input = { slug: "acme-designer", direction: "out", channel: "email", sent_at: "2026-12-10T12:00:00+00:00", subject: "Thanks", body_md: "See you Tuesday." };
    const messages = [
      { id: "u", role: "user", parts: [{ type: "text", text: "file my reply" }] },
      { id: "a", role: "assistant", parts: [{ type: "tool-add_message", toolCallId: "t", state: "approval-requested", input, approval: { id: "ap-1" } }] },
    ] as unknown as UIMessage[];
    const chat = fakeChat({ messages });
    render(<ChatPanel chat={chat} pathname="/jobs/acme-designer" onClose={vi.fn()} />);
    const card = screen.getByRole("group", { name: "File a sent email message to the job acme-designer?" });
    expect(card.textContent).toContain("Thanks");
    expect(card.textContent).toContain("See you Tuesday.");

    const box = screen.getByRole("textbox", { name: "Message the assistant" });
    fireEvent.change(box, { target: { value: "skip that" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(chat.sendMessage).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Don't allow" }));
    expect(chat.addToolApprovalResponse).toHaveBeenCalledWith({ id: "ap-1", approved: false, options: { body: { page: "/jobs/acme-designer" } } });
    fireEvent.click(screen.getByRole("button", { name: "Allow" }));
    expect(chat.addToolApprovalResponse).toHaveBeenCalledWith({ id: "ap-1", approved: true, options: { body: { page: "/jobs/acme-designer" } } });
  });

  it("says a write was not added once the user has said no", () => {
    const messages = [
      { id: "u", role: "user", parts: [{ type: "text", text: "file it" }] },
      { id: "a", role: "assistant", parts: [{ type: "tool-write_document", toolCallId: "t", state: "output-denied", input: {}, approval: { id: "ap-1", approved: false } }] },
    ] as unknown as UIMessage[];
    render(<ChatPanel chat={fakeChat({ messages })} pathname="/" onClose={vi.fn()} />);
    expect(screen.getByText("Not added. You did not allow it.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Allow" })).toBeNull();
  });

  it("shows the server's refusal sentence", () => {
    const error = new Error(JSON.stringify({ error: "no_credits", message: "You are out of credits." }));
    render(<ChatPanel chat={fakeChat({ error })} pathname="/" onClose={vi.fn()} />);
    expect(screen.getByRole("alert").textContent).toBe("You are out of credits.");
  });
});

describe("helpers", () => {
  it("reads refusals and falls back to a plain sentence", () => {
    expect(errorText(undefined)).toBeNull();
    expect(errorText(new Error('{"message":"AI is off."}'))).toBe("AI is off.");
    expect(errorText(new Error("fetch failed"))).toContain("could not answer");
    expect(isJobPage("/jobs/x")).toBe(true);
    expect(isJobPage("/jobs")).toBe(false);
  });
});

describe("AppShell assistant", () => {
  it("docks the panel from the rail on a wide screen and remembers it is open", async () => {
    wide = true;
    render(
      <AppShell email="a@example.test" userHash="aaaa" onSignOut={vi.fn()}>
        <p>page</p>
      </AppShell>,
    );
    expect(screen.queryByRole("complementary", { name: "Assistant" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Assistant" }));
    // The panel's code loads on first open, so it shows up a moment later.
    expect(await screen.findByRole("complementary", { name: "Assistant" })).toBeTruthy();
    expect(window.localStorage.getItem("jobsmith:assistant-open")).toBe("1");
    fireEvent.click(screen.getByRole("button", { name: "Close assistant" }));
    expect(screen.queryByRole("complementary", { name: "Assistant" })).toBeNull();
    expect(window.localStorage.getItem("jobsmith:assistant-open")).toBe("0");
  });
});
