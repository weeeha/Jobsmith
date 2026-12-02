import { describe, expect, it } from "vitest";
import { composeNextAction, NEXT_ACTION_MAX } from "@/lib/debrief/next-action";

const NOW = new Date("2026-11-04T15:00:00Z");
const compose = (over: Partial<Parameters<typeof composeNextAction>[0]> = {}) =>
  composeNextAction({ followUps: [], current: null, timeZone: "UTC", now: NOW, ...over });

describe("composeNextAction", () => {
  it("joins follow-ups in date order with '; ' and puts the current action last when not among them", () => {
    const out = compose({
      followUps: [
        { text: "Send the portfolio", dueOn: "2026-11-09" },
        { text: "Thank the recruiter", dueOn: "2026-11-05" },
      ],
      current: { text: "Wait for the call", at: new Date("2026-11-20T09:00:00Z") },
    });
    expect(out.text).toBe("Thank the recruiter; Send the portfolio; Wait for the call");
    expect(out.at).toEqual(new Date("2026-11-05T09:00:00Z"));
  });

  it("undated counts as tomorrow; 09:00 in the profile zone on the earliest day", () => {
    const out = compose({ followUps: [{ text: "Reply to Dana", dueOn: null }] });
    expect(out.at).toEqual(new Date("2026-11-05T09:00:00Z"));
    const toronto = compose({ followUps: [{ text: "Reply to Dana", dueOn: "2026-11-09" }], timeZone: "America/Toronto" });
    expect(toronto.at).toEqual(new Date("2026-11-09T14:00:00Z"));
  });

  it("tomorrow is read in the profile zone, not UTC", () => {
    const late = new Date("2026-11-05T02:00:00Z");
    const out = compose({ now: late, followUps: [{ text: "Reply", dueOn: null }], timeZone: "America/Toronto" });
    expect(out.at).toEqual(new Date("2026-11-05T14:00:00Z"));
  });

  it("uses the current action's date when that is earlier", () => {
    const current = { text: "Call back", at: new Date("2026-11-04T18:00:00Z") };
    const out = compose({ followUps: [{ text: "Send the portfolio", dueOn: "2026-11-09" }], current });
    expect(out.at).toEqual(current.at);
  });

  it("keeps the follow-up date when the current action is later", () => {
    const out = compose({
      followUps: [{ text: "Send the portfolio", dueOn: "2026-11-09" }],
      current: { text: "Call back", at: new Date("2026-12-01T09:00:00Z") },
    });
    expect(out.at).toEqual(new Date("2026-11-09T09:00:00Z"));
  });

  it("skips the current action when it equals a follow-up ignoring case", () => {
    const out = compose({
      followUps: [{ text: "Send the portfolio", dueOn: "2026-11-09" }],
      current: { text: "  send the PORTFOLIO ", at: null },
    });
    expect(out.text).toBe("Send the portfolio");
  });

  it("cuts at 300 keeping whole items and appends '(+2 more in the debrief)'", () => {
    const followUps = ["a", "b", "c", "d"].map((c, i) => ({
      text: `${c.repeat(120)}`,
      dueOn: `2026-11-0${i + 5}`,
    }));
    const out = compose({ followUps });
    expect(out.text).toBe(`${followUps[0].text}; ${followUps[1].text} (+2 more in the debrief)`);
    expect(out.text.length).toBeLessThanOrEqual(NEXT_ACTION_MAX);
  });

  it("leaves a list that fits untouched, at exactly 300", () => {
    const text = "x".repeat(NEXT_ACTION_MAX);
    expect(compose({ followUps: [{ text, dueOn: null }] }).text).toBe(text);
  });

  it("cuts a single over-long item to fit rather than returning only the suffix", () => {
    const out = compose({ followUps: [{ text: "y".repeat(400), dueOn: null }, { text: "z", dueOn: "2026-12-01" }] });
    expect(out.text.length).toBeLessThanOrEqual(NEXT_ACTION_MAX);
    expect(out.text.endsWith(" (+1 more in the debrief)")).toBe(true);
    expect(out.text.startsWith("yyy")).toBe(true);
  });

  it("cuts a lone over-long item to 300 with no '(+N more' suffix", () => {
    const out = compose({ followUps: [{ text: "y".repeat(400), dueOn: null }] });
    expect(out.text).toBe("y".repeat(NEXT_ACTION_MAX));
    expect(out.text).not.toContain("more in the debrief");
  });

  it("keeps '(+1 more in the debrief)' when two items and the first alone is over 300", () => {
    const out = compose({
      followUps: [{ text: "y".repeat(350), dueOn: "2026-11-05" }, { text: "z", dueOn: "2026-11-06" }],
    });
    expect(out.text.length).toBeLessThanOrEqual(NEXT_ACTION_MAX);
    expect(out.text.endsWith(" (+1 more in the debrief)")).toBe(true);
  });
});
