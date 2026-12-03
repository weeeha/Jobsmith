import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { realpathSync } from "node:fs";
import path from "node:path";
import { defaultParsers } from "@/lib/onboarding/extract";
import { installUint8ArrayBase64 } from "@/lib/polyfills/uint8array-base64";
import { buildResumePdf } from "../helpers/resume-fixtures";

type ToBase64 = (this: Uint8Array, options?: { alphabet?: "base64" | "base64url"; omitPadding?: boolean }) => string;
type FromBase64 = (input: string, options?: { alphabet?: "base64" | "base64url" }) => Uint8Array;
const proto = Uint8Array.prototype as unknown as { toBase64?: ToBase64 };
const ctor = Uint8Array as unknown as { fromBase64?: FromBase64 };
const toBase64 = (bytes: Uint8Array, options?: Parameters<ToBase64>[0]) => (proto.toBase64 as ToBase64).call(bytes, options);
const fromBase64 = (input: string, options?: Parameters<FromBase64>[1]) => (ctor.fromBase64 as FromBase64)(input, options);

// The jose that Better Auth signs its email-verification tokens with. It is
// not a direct dependency, so only the two calls used here are typed.
type Jose = {
  SignJWT: new (payload: Record<string, unknown>) => {
    setProtectedHeader(header: { alg: string }): { setExpirationTime(exp: string): { sign(key: Uint8Array): Promise<string> } };
  };
  jwtVerify(token: string, key: Uint8Array): Promise<unknown>;
};
const betterAuth = realpathSync(path.resolve(__dirname, "../../node_modules/better-auth"));
const jose = createRequire(path.join(betterAuth, "package.json"))("jose") as Jose;

const saved = {
  toBase64: Object.getOwnPropertyDescriptor(Uint8Array.prototype, "toBase64"),
  fromBase64: Object.getOwnPropertyDescriptor(Uint8Array, "fromBase64"),
};

/**
 * Node 24 (the Docker image, CI and .nvmrc) has no Uint8Array base64 methods.
 * unpdf's bundled pdf.js then defines its own, which ignore `alphabet` and
 * `omitPadding`, and jose, which prefers those methods, starts signing JWTs in
 * standard base64. About half of those carry a "+", which a query string reads
 * as a space, so the emailed verify link failed with INVALID_TOKEN after any
 * PDF resume had been read in the same server process.
 */
describe("Uint8Array base64 methods on a runtime without them", () => {
  beforeAll(async () => {
    delete proto.toBase64;
    delete ctor.fromBase64;
    // The real upload path: extract.ts loads unpdf, and pdf.js with it.
    const doc = await defaultParsers.openPdf(buildResumePdf(), { isEvalSupported: false });
    expect(await defaultParsers.pdfText(doc)).toContain("Riley Example");
  });

  afterAll(() => {
    delete proto.toBase64;
    delete ctor.fromBase64;
    if (saved.toBase64) Object.defineProperty(Uint8Array.prototype, "toBase64", saved.toBase64);
    if (saved.fromBase64) Object.defineProperty(Uint8Array, "fromBase64", saved.fromBase64);
  });

  it("still honour alphabet and omitPadding after pdf.js has loaded", () => {
    for (let length = 0; length <= 40; length += 1) {
      const bytes = Uint8Array.from({ length }, (_, i) => (i * 97 + length * 31) % 256);
      const reference = Buffer.from(bytes);
      expect(toBase64(bytes)).toBe(reference.toString("base64"));
      expect(toBase64(bytes, { omitPadding: true })).toBe(reference.toString("base64").replace(/=+$/, ""));
      expect(toBase64(bytes, { alphabet: "base64url", omitPadding: true })).toBe(reference.toString("base64url"));
      const urlPadded = toBase64(bytes, { alphabet: "base64url" });
      expect(urlPadded.replace(/=+$/, "")).toBe(reference.toString("base64url"));
      expect(urlPadded.length % 4).toBe(0);
      expect(Array.from(fromBase64(reference.toString("base64")))).toEqual(Array.from(bytes));
      expect(Array.from(fromBase64(reference.toString("base64url"), { alphabet: "base64url" }))).toEqual(Array.from(bytes));
    }
  });

  it("refuse characters from the other alphabet", () => {
    expect(() => fromBase64("ab+/", { alphabet: "base64url" })).toThrow(SyntaxError);
    expect(() => fromBase64("ab-_")).toThrow(SyntaxError);
    expect(() => toBase64(new Uint8Array(1), { alphabet: "hex" as "base64" })).toThrow(TypeError);
  });

  it("keep a verify-email token readable through its link", async () => {
    const secret = new TextEncoder().encode("a-test-only-secret-of-at-least-32-chars");
    for (let i = 0; i < 100; i += 1) {
      const token = await new jose.SignJWT({ email: `riley-${i}@example.com` })
        .setProtectedHeader({ alg: "HS256" })
        .setExpirationTime("1h")
        .sign(secret);
      expect(token).toMatch(/^[\w-]+\.[\w-]+\.[\w-]+$/);
      const fromLink = new URL(`http://localhost/api/auth/verify-email?token=${token}&callbackURL=%2Fboard`).searchParams.get("token");
      await expect(jose.jwtVerify(fromLink!, secret)).resolves.toBeTruthy();
    }
  });

  it("installing twice keeps the first install", () => {
    const first = proto.toBase64;
    installUint8ArrayBase64();
    expect(proto.toBase64).toBe(first);
  });
});
