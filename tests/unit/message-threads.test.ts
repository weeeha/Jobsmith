import { describe, expect, it } from "vitest";
import { groupThreads, type ThreadableMessage } from "@/lib/messages/threads";
import { matchPerson, messageInputSchema } from "@/lib/messages";

let n = 0;
function m(over: Partial<ThreadableMessage>): ThreadableMessage {
  n += 1;
  return {
    id: `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`,
    personId: null,
    counterpart: "Ines Varga",
    channel: "email",
    subject: "Interview",
    sentAt: new Date("2026-11-20T09:00:00Z"),
    threadKey: null,
    ...over,
  };
}

describe("groupThreads", () => {
  it("puts messages with one threadKey together whatever their subject", () => {
    const a = m({ threadKey: "t1", subject: "One" });
    const b = m({ threadKey: "t1", subject: "Two", sentAt: new Date("2026-11-21T09:00:00Z") });
    const threads = groupThreads([a, b]);
    expect(threads).toHaveLength(1);
    expect(threads[0]!.messages.map((x) => x.id)).toEqual([b.id, a.id]);
    expect(threads[0]!.title).toBe("Two");
  });

  it("without a key, same person and subject with Re: and Fwd: stripped share a thread", () => {
    const a = m({ subject: "Design Lead interview" });
    const b = m({ subject: "RE: Design Lead interview", sentAt: new Date("2026-11-21T09:00:00Z") });
    const c = m({ subject: "Fwd: re: design lead interview", sentAt: new Date("2026-11-22T09:00:00Z") });
    const other = m({ counterpart: "Tomas Okafor", subject: "Design Lead interview" });
    const threads = groupThreads([a, b, c, other]);
    expect(threads).toHaveLength(2);
    expect(threads[0]!.messages).toHaveLength(3);
    expect(threads[0]!.title).toBe("design lead interview");
  });

  it("threads are ordered by their newest message", () => {
    const old = m({ subject: "Old", sentAt: new Date("2026-11-01T09:00:00Z") });
    const fresh = m({ subject: "Fresh", sentAt: new Date("2026-11-25T09:00:00Z") });
    const oldReply = m({ subject: "Re: Old", sentAt: new Date("2026-11-26T09:00:00Z") });
    expect(groupThreads([old, fresh, oldReply]).map((t) => t.title)).toEqual(["Old", "Fresh"]);
  });

  it('a thread with no subject is titled "Call with <name>" for a phone message', () => {
    expect(groupThreads([m({ subject: null, channel: "phone" })])[0]!.title).toBe("Call with Ines Varga");
    expect(groupThreads([m({ subject: "", channel: "linkedin", counterpart: "Tomas Okafor" })])[0]!.title).toBe("LinkedIn with Tomas Okafor");
  });
});

describe("matchPerson", () => {
  const people = [
    { id: "p1", name: "Ines Varga", email: null },
    { id: "p2", name: "Someone Else", email: "ines@northwind.example" },
  ];

  it("prefers an email match over a name match", () => {
    expect(matchPerson(people, { name: "Ines Varga", email: "INES@northwind.example" })?.id).toBe("p2");
  });

  it("ignores case and spaces", () => {
    expect(matchPerson(people, { name: "  ines   VARGA " })?.id).toBe("p1");
    expect(matchPerson(people, { name: "Nobody" })).toBeNull();
  });
});

describe("messageInputSchema", () => {
  const base = { direction: "in", channel: "email", bodyMd: "Hello", sentAt: "2026-11-20T09:00:00.000Z" };

  it("turns blank optional text into undefined and parses the date", () => {
    const parsed = messageInputSchema.parse({ ...base, subject: "  ", personName: "" });
    expect(parsed.subject).toBeUndefined();
    expect(parsed.personName).toBeUndefined();
    expect(parsed.sentAt).toEqual(new Date("2026-11-20T09:00:00.000Z"));
  });

  it("refuses an empty body, a body over 100,000 characters and a bad address", () => {
    expect(messageInputSchema.safeParse({ ...base, bodyMd: "   " }).success).toBe(false);
    expect(messageInputSchema.safeParse({ ...base, bodyMd: "x".repeat(100_001) }).success).toBe(false);
    expect(messageInputSchema.safeParse({ ...base, personEmail: "not an address" }).success).toBe(false);
  });
});
