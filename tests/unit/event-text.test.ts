import { describe, expect, it } from "vitest";
import { eventText } from "@/lib/pipeline/event-text";
import type { EventRow } from "@/lib/db/scoped";

const NOW = new Date("2026-09-19T12:00:00.000Z");

function makeEvent(overrides: Partial<EventRow> & Pick<EventRow, "kind">): EventRow {
  return {
    id: "e1",
    userId: "u1",
    opportunityId: "o1",
    stageId: null,
    body: null,
    meta: {},
    occurredAt: NOW,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  } as EventRow;
}

describe("eventText", () => {
  it("created: Added to the board.", () => {
    expect(eventText(makeEvent({ kind: "created" }))).toBe("Added to the board.");
  });

  it("stage_moved: Moved from <from label> to <to label>.", () => {
    const event = makeEvent({
      kind: "stage_moved",
      meta: {
        from: { stageId: "s1", kind: "saved", label: "Saved" },
        to: { stageId: "s2", kind: "applied", label: "Applied" },
      },
    });
    expect(eventText(event)).toBe("Moved from Saved to Applied.");
  });

  it("closed: Closed: <reason label>.", () => {
    expect(eventText(makeEvent({ kind: "closed", meta: { reason: "rejected" } }))).toBe("Closed: Rejected.");
  });

  it("reopened: Reopened.", () => {
    expect(eventText(makeEvent({ kind: "reopened" }))).toBe("Reopened.");
  });

  it("note: the body", () => {
    expect(eventText(makeEvent({ kind: "note", body: "Recruiter called, moving to onsite next week." }))).toBe(
      "Recruiter called, moving to onsite next week.",
    );
  });

  it("interview_scheduled: <stage label> scheduled.", () => {
    const event = makeEvent({
      kind: "interview_scheduled",
      meta: { stageLabel: "Panel", scheduledAt: NOW.toISOString(), format: "video" },
    });
    expect(eventText(event)).toBe("Panel scheduled.");
  });

  it("interview_scheduled falls back when meta.stageLabel is missing", () => {
    expect(eventText(makeEvent({ kind: "interview_scheduled", meta: {} }))).toBe("Scheduled.");
  });

  it("document_sent: Document sent.", () => {
    expect(eventText(makeEvent({ kind: "document_sent" }))).toBe("Document sent.");
  });

  it("artifact_pushed: Documents updated.", () => {
    expect(eventText(makeEvent({ kind: "artifact_pushed" }))).toBe("Documents updated.");
  });

  it("next_action_done: Done: <text>.", () => {
    expect(eventText(makeEvent({ kind: "next_action_done", body: "Follow up with recruiter" }))).toBe(
      "Done: Follow up with recruiter.",
    );
  });

  it("prep_drilled: shows the stored body", () => {
    expect(
      eventText(makeEvent({ kind: "prep_drilled", body: "Drilled 10 questions, 4 marked solid" })),
    ).toBe("Drilled 10 questions, 4 marked solid");
  });

  it("artifact_generated: shows the stored body", () => {
    expect(eventText(makeEvent({ kind: "artifact_generated", body: "Generated CV, version 3." }))).toBe("Generated CV, version 3.");
  });

  it("research_acknowledged: Marked as researched.", () => {
    expect(eventText(makeEvent({ kind: "research_acknowledged" }))).toBe("Marked as researched.");
  });

  describe("company_merged", () => {
    const meta = (over: Record<string, unknown> = {}) => ({
      fromCompanyId: "c1",
      fromName: "Northwind Labs",
      toCompanyId: "c2",
      toName: "Northwind",
      counts: { jobs: 3, people: 4, documents: 2 },
      renamedKeys: [{ from: "research", to: "research-2" }],
      ...over,
    });

    it("reads the counts and the renamed keys", () => {
      expect(eventText(makeEvent({ kind: "company_merged", meta: meta() }))).toBe(
        "Merged Northwind Labs into Northwind: 3 jobs, 4 people and 2 documents moved. research became research-2.",
      );
    });

    it("1 job, 1 person and 1 document read singular", () => {
      expect(
        eventText(makeEvent({ kind: "company_merged", meta: meta({ counts: { jobs: 1, people: 1, documents: 1 }, renamedKeys: [] }) })),
      ).toBe("Merged Northwind Labs into Northwind: 1 job, 1 person and 1 document moved.");
    });

    it("no renames drops the last sentence; two renames join with 'and'", () => {
      expect(eventText(makeEvent({ kind: "company_merged", meta: meta({ renamedKeys: [] }) }))).toBe(
        "Merged Northwind Labs into Northwind: 3 jobs, 4 people and 2 documents moved.",
      );
      expect(
        eventText(
          makeEvent({
            kind: "company_merged",
            meta: meta({ renamedKeys: [{ from: "research", to: "research-2" }, { from: "people-notes", to: "people-notes-2" }] }),
          }),
        ),
      ).toBe(
        "Merged Northwind Labs into Northwind: 3 jobs, 4 people and 2 documents moved. research became research-2 and people-notes became people-notes-2.",
      );
    });
  });
});

describe("eventText debrief_applied", () => {
  const counts = { marks: 3, asked: 0, newQuestions: 2, library: 0, followUps: 0, notes: 0, moves: 0, closes: 0 };

  it("reads 'Debrief of Recruiter screen: 3 marks, 2 new questions, next action set.'", () => {
    const event = makeEvent({
      kind: "debrief_applied",
      meta: { stageLabel: "Recruiter screen", counts, nextActionSet: true, notesAdded: false },
    });
    expect(eventText(event)).toBe("Debrief of Recruiter screen: 3 marks, 2 new questions, next action set.");
  });

  it("omits zero parts, says 1 mark and 1 new question, and names the move and the close", () => {
    const event = makeEvent({
      kind: "debrief_applied",
      meta: {
        stageLabel: "Panel",
        counts: { ...counts, marks: 1, newQuestions: 1, library: 1 },
        nextActionSet: false,
        notesAdded: true,
        movedTo: "Offer",
        closedAs: "Rejected",
      },
    });
    expect(eventText(event)).toBe(
      "Debrief of Panel: 1 mark, 1 new question, 1 library item, stage notes added, moved to Offer, closed as Rejected.",
    );
  });

  it("with nothing to report still ends in a full stop", () => {
    const event = makeEvent({
      kind: "debrief_applied",
      meta: { stageLabel: "Panel", counts: { ...counts, marks: 0, newQuestions: 0 } },
    });
    expect(eventText(event)).toBe("Debrief of Panel.");
  });
});
