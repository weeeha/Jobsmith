import { describe, expect, it } from "vitest";
import { responseByCv, responseBySource } from "@/lib/funnel/splits";
import { selectCohort } from "@/lib/funnel/cohort";
import { buildFunnelInput, FUNNEL_NOW } from "../fixtures/funnel/search";

const input = buildFunnelInput("all");
const facts = selectCohort(input);

describe("funnel splits", () => {
  it("response by source matches the fixture and leaves out a source with no applied job", () => {
    const rows = responseBySource(facts, FUNNEL_NOW, input.lastEventAt);
    expect(rows.map((r) => [r.key, r.label, r.applied, r.rate.label])).toEqual([
      ["url", "Link", 3, "3 of 3"],
      ["text", "Pasted text", 3, "1 of 3"],
      ["manual", "Added by hand", 4, "3 of 3"],
    ]);
    expect(rows[1]).toMatchObject({ responded: 1, noResponse: 2 });
    expect(rows[2]).toMatchObject({ responded: 3, noResponse: 0 });
  });

  it("response by CV: J8's cover letter does not count as a CV and the kind comes from the sent rows", () => {
    const rows = responseByCv(facts, FUNNEL_NOW, input.lastEventAt, input.sentKinds);
    expect(rows.map((r) => [r.label, r.applied, r.rate.label])).toEqual([
      ["CV recorded as sent", 3, "3 of 3"],
      ["No CV recorded", 7, "4 of 6"],
    ]);
  });

  it("a job with a CV and a cover letter counts once, and a cover letter alone is not a CV", () => {
    const sent = [
      { opportunityId: "j8", kind: "cover_letter" as const },
      { opportunityId: "j1", kind: "cv" as const },
      { opportunityId: "j1", kind: "cover_letter" as const },
    ];
    const rows = responseByCv(facts, FUNNEL_NOW, input.lastEventAt, sent);
    expect(rows.map((r) => r.applied)).toEqual([1, 9]);
  });

  it("a cohort with nothing applied has no rows", () => {
    expect(responseByCv([], FUNNEL_NOW, new Map(), [])).toEqual([]);
  });
});
