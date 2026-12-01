import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { signUnsubscribeToken, unsubscribeUrl, verifyUnsubscribeToken } from "@/lib/notify/unsubscribe";

const SECRET = "k".repeat(32);

describe("unsubscribe tokens", () => {
  it("verifyUnsubscribeToken round-trips and the url carries the token", () => {
    const token = signUnsubscribeToken("user-1", "email", SECRET);
    expect(verifyUnsubscribeToken(token, SECRET)).toEqual({ userId: "user-1", channel: "email" });
    expect(unsubscribeUrl("https://app.test/", token)).toBe(`https://app.test/api/notify/unsubscribe?t=${token}`);
  });

  it("rejects a flipped character in either part, another secret, and malformed tokens", () => {
    const token = signUnsubscribeToken("user-1", "email", SECRET);
    const [payload, signature] = token.split(".");
    const flip = (value: string) => `${value.slice(0, 3)}${value[3] === "A" ? "B" : "A"}${value.slice(4)}`;
    expect(verifyUnsubscribeToken(`${flip(payload!)}.${signature}`, SECRET)).toBeNull();
    expect(verifyUnsubscribeToken(`${payload}.${flip(signature!)}`, SECRET)).toBeNull();
    expect(verifyUnsubscribeToken(token, "z".repeat(32))).toBeNull();
    for (const bad of ["", "x", "a.b", "a.b.c", `${payload}.`, `.${signature}`]) expect(verifyUnsubscribeToken(bad, SECRET)).toBeNull();
  });

  it("a token for another channel or without a user id is rejected even when correctly signed", () => {
    const sign = (obj: unknown) => {
      const payload = Buffer.from(JSON.stringify(obj)).toString("base64url");
      return `${payload}.${createHmac("sha256", SECRET).update(payload).digest().toString("base64url")}`;
    };
    expect(verifyUnsubscribeToken(sign({ u: "x", c: "telegram" }), SECRET)).toBeNull();
    expect(verifyUnsubscribeToken(sign({ c: "email" }), SECRET)).toBeNull();
    expect(verifyUnsubscribeToken(sign({ u: "", c: "email" }), SECRET)).toBeNull();
    expect(verifyUnsubscribeToken(sign({ u: "x", c: "email" }), SECRET)).toEqual({ userId: "x", channel: "email" });
  });
});
