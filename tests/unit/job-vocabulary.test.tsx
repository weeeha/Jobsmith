// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { moveAction } from "@/app/(app)/board/actions";
import { LiveAnnouncerProvider } from "@/components/live-announcer";
import { EditStagesDialog } from "@/components/job/edit-stages-dialog";
import { StageDetailSheet } from "@/components/job/stage-detail-sheet";
import { parsePack } from "@/lib/packs/schema";
import { vocabularyOf, type StageVocabulary } from "@/lib/packs/vocabulary";
import validMinimal from "../fixtures/packs/valid-minimal.json";
import hiddenKind from "../fixtures/packs/hidden-kind.json";

vi.mock("@/app/(app)/board/actions", () => ({ moveAction: vi.fn() }));
vi.mock("@/app/(app)/jobs/[slug]/actions", () => ({
  saveStageDetailAction: vi.fn(),
  addStageAction: vi.fn(),
  renameStageAction: vi.fn(),
  removeStageAction: vi.fn(),
  skipStageAction: vi.fn(),
  unskipStageAction: vi.fn(),
  reorderStagesAction: vi.fn(),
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

const off = { allowed: false, reason: "test" } as never;

function renderEdit(vocabulary: StageVocabulary) {
  return render(
    <LiveAnnouncerProvider>
      <EditStagesDialog
        open
        onOpenChange={() => {}}
        opportunity={{ id: "o1" }}
        stages={[{ id: "s1", kind: "saved", label: "Saved", status: "done" }]}
        controls={{ s1: { remove: off, skip: off, moveUp: off, moveDown: off } }}
        vocabulary={vocabulary}
      />
    </LiveAnnouncerProvider>,
  );
}

function openKindOptions(): string[] {
  fireEvent.click(screen.getByRole("combobox"));
  return screen.getAllByRole("option").map((el) => el.textContent ?? "");
}

describe("Edit stages with a vocabulary", () => {
  it("offers only visible middle kinds, titled by the pack", () => {
    renderEdit(hidden);
    expect(openKindOptions()).toEqual(["Recruiter", "Hiring manager", "Panel / final"]);
  });

  it("titles the options with the pack's column names", () => {
    renderEdit(craft);
    expect(openKindOptions()).toEqual(["Recruiter", "Hiring manager", "Craft", "Panel / final"]);
  });

  it("keeps Saved, Applied and Offer out of the list", () => {
    renderEdit(craft);
    const options = openKindOptions();
    for (const title of ["Saved", "Applied", "Offer"]) expect(options).not.toContain(title);
    expect(within(screen.getByRole("dialog")).getByText("Add a stage")).toBeTruthy();
  });
});

describe("stage sheet with a vocabulary", () => {
  it("announces the pack's column title after a move", async () => {
    vi.mocked(moveAction).mockResolvedValue({
      ok: true,
      data: {
        from: { kind: "saved", label: "Saved" },
        to: { stageId: "s2", kind: "portfolio_case", label: "Craft review" },
      },
    } as never);
    render(
      <LiveAnnouncerProvider>
        <StageDetailSheet
          open
          onOpenChange={() => {}}
          opportunity={{ id: "o1", roleTitle: "Product Designer", status: "active" }}
          companyName="Acme Robotics"
          stage={{ id: "s2", label: "Craft review", kind: "portfolio_case", scheduledAt: null, format: null, outcomeMd: null }}
          isCurrent={false}
          vocabulary={craft}
        />
      </LiveAnnouncerProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: /move here/i }));
    await waitFor(() =>
      expect(screen.getAllByRole("status").map((el) => el.textContent)).toContain(
        "Moved Product Designer at Acme Robotics to Craft.",
      ),
    );
  });
});
