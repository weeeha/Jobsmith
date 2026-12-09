// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PracticeView } from "@/components/speak/practice-view";
import type { PracticeItem } from "@/lib/speak/load";

vi.mock("@/app/(speak)/speak/actions", () => ({ setSpeakCheckAction: vi.fn(async () => ({ ok: true })) }));

function word(text: string): PracticeItem {
  return { key: `word:${text.padEnd(16, "0").slice(0, 16)}`, text, detail: null, note: null, group: null, checked: false };
}

const WORDS = [word("analytics"), word("hierarchy"), word("suite")];

function view(items: PracticeItem[], mode: "list" | "one", index = 1) {
  return <PracticeView page="words" label="Words" items={items} view={mode} index={index} from="/library" voice={null} source={null} />;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("PracticeView", () => {
  it("after a shuffle a row still opens its own word", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    render(view(WORDS, "list"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Shuffle" }));
    });
    // Math.random() = 0 turns [0, 1, 2] into [1, 2, 0]: hierarchy is the first row.
    const first = screen.getAllByRole("link").find((a) => a.textContent === "hierarchy");
    expect(first?.getAttribute("href")).toBe("/speak/words?from=%2Flibrary&view=one&i=2");
  });

  it("a list that shrinks under one at a time shows what is left", () => {
    const shown = render(view(WORDS, "one", 3));
    expect(screen.getByText("3 of 3")).toBeTruthy();
    shown.rerender(view([WORDS[0]], "one", 3));
    expect(screen.getByText("1 of 1")).toBeTruthy();
    expect(screen.getAllByText("analytics").length).toBeGreaterThan(0);
  });
});
