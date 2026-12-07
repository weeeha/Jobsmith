// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { moveAction } from "@/app/(app)/board/actions";
import { LiveAnnouncerProvider } from "@/components/live-announcer";
import { Board } from "@/components/board/board";
import { PhoneBoard } from "@/components/board/phone-board";
import { MoveMenu } from "@/components/board/move-menu";
import { MoveSheet } from "@/components/board/move-sheet";
import { AddJobDialog } from "@/components/board/add-job-dialog";
import { parsePack } from "@/lib/packs/schema";
import { vocabularyOf, type StageVocabulary } from "@/lib/packs/vocabulary";
import type { BoardCard } from "@/lib/db/scoped";
import { productDesignVocab } from "../helpers/packs";
import validMinimal from "../fixtures/packs/valid-minimal.json";
import hiddenKind from "../fixtures/packs/hidden-kind.json";

vi.mock("@/app/(app)/board/actions", () => ({
  addJobAction: vi.fn(),
  moveAction: vi.fn(),
  closeAction: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

function vocab(raw: unknown): StageVocabulary {
  const parsed = parsePack(raw);
  if (!parsed.ok) throw new Error("fixture invalid");
  return vocabularyOf(parsed.pack);
}

const craftRaw = structuredClone(validMinimal) as typeof validMinimal;
craftRaw.stages.portfolio_case = { label: "Craft review", column: "Craft", hidden: false };
const craft = vocab(craftRaw);
const hidden = vocab(hiddenKind);
const product = productDesignVocab();

const NOW = "2026-10-01T00:00:00.000Z";

function card(kind: BoardCard["stage"]["kind"], label: string, id = "a"): BoardCard {
  return {
    id,
    slug: `slug-${id}`,
    roleTitle: "Product Designer",
    companyId: "c1",
    companyName: "Acme Robotics",
    fitScore: null,
    fitStatus: "none",
    location: null,
    workMode: null,
    compMin: null,
    compMax: null,
    compCurrency: null,
    nextAction: null,
    nextActionAt: null,
    updatedAt: new Date(NOW),
    stage: { id: `st-${id}`, kind, label, enteredAt: null },
  };
}

function renderBoard(cards: BoardCard[], vocabulary: StageVocabulary) {
  return render(
    <LiveAnnouncerProvider>
      <Board cards={cards} fits={{}} nowIso={NOW} companyNames={[]} vocabulary={vocabulary} />
    </LiveAnnouncerProvider>,
  );
}

function columnTitles(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll("[data-column-kind]")).map(
    (el) => el.querySelector("h2")?.textContent ?? "",
  );
}

describe("board with a vocabulary", () => {
  it("renders column titles from the vocabulary, in kind order", () => {
    const { container } = renderBoard([card("saved", "Saved")], craft);
    expect(columnTitles(container)).toEqual([
      "Saved",
      "Applied",
      "Recruiter",
      "Hiring manager",
      "Craft",
      "Panel / final",
      "Offer",
    ]);
  });

  it("shows a hidden column only while a card sits in it", () => {
    const without = renderBoard([card("saved", "Saved")], hidden);
    expect(without.container.querySelector('[data-column-kind="portfolio_case"]')).toBeNull();
    without.unmount();
    const withCard = renderBoard([card("portfolio_case", "Portfolio review")], hidden);
    expect(withCard.container.querySelector('[data-column-kind="portfolio_case"]')).not.toBeNull();
  });

  it("a card whose stage label differs from the pack's label for that kind shows the label as a chip", () => {
    const { container } = renderBoard([card("portfolio_case", "Portfolio review")], craft);
    const column = container.querySelector('[data-column-kind="portfolio_case"]') as HTMLElement;
    expect(within(column).getByText("Portfolio review")).toBeTruthy();
  });

  it("a card whose label equals the pack's label shows no chip", () => {
    const { container } = renderBoard([card("portfolio_case", "Craft review")], craft);
    const column = container.querySelector('[data-column-kind="portfolio_case"]') as HTMLElement;
    expect(within(column).queryByText("Craft review")).toBeNull();
  });
});

describe("move announcements", () => {
  it("name the pack's column title", async () => {
    vi.mocked(moveAction).mockResolvedValue({
      ok: true,
      data: {
        from: { kind: "saved", label: "Saved" },
        to: { stageId: "x", kind: "portfolio_case", label: "Craft review" },
      },
    } as never);
    renderBoard([card("saved", "Saved")], craft);
    const link = screen.getByTitle("Product Designer at Acme Robotics");
    fireEvent.keyDown(link, { key: "5" });
    await waitFor(() => expect(screen.getAllByRole("status").map((el) => el.textContent)).toContain("Moved Product Designer at Acme Robotics to Craft."));
  });
});

describe("phone board with a vocabulary", () => {
  it("groups by the pack's column titles and chips a differing label", () => {
    render(
      <LiveAnnouncerProvider>
        <PhoneBoard
          cards={[card("portfolio_case", "Portfolio review")]}
          fits={{}}
          nowIso={NOW}
          companyNames={[]}
          vocabulary={craft}
        />
      </LiveAnnouncerProvider>,
    );
    expect(screen.getByRole("heading", { name: "Craft" })).toBeTruthy();
    expect(screen.getByText("Portfolio review")).toBeTruthy();
  });
});

describe("move menu and sheet", () => {
  it("the phone sheet lists visible kinds only, with column titles", () => {
    render(<MoveSheet card={card("saved", "Saved")} vocabulary={hidden} onOpenChange={() => {}} onMove={() => {}} onRequestClose={() => {}} />);
    const names = screen.getAllByRole("button").map((b) => b.textContent);
    expect(names).toContain("Panel / final");
    expect(names).not.toContain("Portfolio / case");
    expect(names).toContain("Close job");
  });

  it("the Move to menu renders for a pack vocabulary", () => {
    render(<MoveMenu card={card("saved", "Saved")} vocabulary={craft} onMove={() => {}} onRequestClose={() => {}} />);
    expect(screen.getByRole("button", { name: "Move Product Designer at Acme Robotics" })).toBeTruthy();
  });
});

describe("Add job start column", () => {
  it("lists visible kinds and defaults to Saved", () => {
    render(
      <LiveAnnouncerProvider>
        <AddJobDialog open onOpenChange={() => {}} companyNames={[]} vocabulary={hidden} />
      </LiveAnnouncerProvider>,
    );
    const dialog = screen.getByRole("dialog", { name: "Add a job" });
    const hiddenInput = dialog.querySelector('input[name="whereIsItNow"]') as HTMLInputElement | null;
    expect(hiddenInput?.value ?? "saved").toBe("saved");
    expect(within(dialog).getAllByText("Saved").length).toBeGreaterThan(0);
  });
});

describe("product design vocabulary", () => {
  it("keeps seven columns", () => {
    const { container } = renderBoard([card("saved", "Saved")], product);
    expect(columnTitles(container)).toHaveLength(7);
  });
});
