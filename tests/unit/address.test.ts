import { describe, expect, it } from "vitest";
import { isDisposableDomain, loadDisposableDomains, normalizeAddress, parseDisposableList } from "@/lib/auth/address";

describe("normalizeAddress", () => {
  it.each([
    ["A.B+tag@Gmail.com", "ab@gmail.com"],
    ["a.b@googlemail.com", "ab@googlemail.com"],
    ["first.last+x@northwind.example", "first.last@northwind.example"],
    ["no-at-sign", "no-at-sign"],
    ["x+@gmail.com", "x@gmail.com"],
    ["  Spaced@Northwind.Example ", "spaced@northwind.example"],
  ])("%s becomes %s", (input, expected) => {
    expect(normalizeAddress(input)).toBe(expected);
  });
});

describe("isDisposableDomain", () => {
  const list = new Set(["mailinator.com"]);
  it("matches the domain, its subdomains and any case", () => {
    expect(isDisposableDomain("x@mailinator.com", list)).toBe(true);
    expect(isDisposableDomain("x@sub.mailinator.com", list)).toBe(true);
    expect(isDisposableDomain("x@MAILINATOR.COM", list)).toBe(true);
  });
  it("does not match a longer name or an unlisted domain", () => {
    expect(isDisposableDomain("x@notmailinator.com", list)).toBe(false);
    expect(isDisposableDomain("x@northwind.example", list)).toBe(false);
    expect(isDisposableDomain("no-at-sign", list)).toBe(false);
  });
});

describe("the vendored list", () => {
  it("skips blank and comment lines", () => {
    expect([...parseDisposableList("# note\n\nFoo.com\n  bar.org  \n")]).toEqual(["foo.com", "bar.org"]);
  });
  it("loads the file in the repo and finds a placeholder entry", () => {
    expect(isDisposableDomain("x@mailinator.com", loadDisposableDomains())).toBe(true);
  });
});
