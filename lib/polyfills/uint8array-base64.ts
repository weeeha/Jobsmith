/**
 * Uint8Array.prototype.toBase64 and Uint8Array.fromBase64 for a server runtime
 * that has neither (Node 24: the Docker image, CI and .nvmrc).
 *
 * Why: unpdf's bundled pdf.js defines both when they are missing, and its
 * versions ignore `alphabet` and `omitPadding`. jose prefers these methods, so
 * once a PDF had been read every JWT the process signed was standard base64
 * with padding. Better Auth's email-verification tokens are such JWTs: about
 * half carried a "+", which the link's query string reads as a space, and the
 * link failed with INVALID_TOKEN. pdf.js only fills in a method that is
 * missing, so installing these first keeps its versions out.
 *
 * Covers what jose and pdf.js use: the two alphabets, `omitPadding`, and the
 * default "loose" handling of a last chunk without padding. ASCII whitespace
 * in the input is skipped, as the proposal specifies.
 */

type Alphabet = "base64" | "base64url";
type ToBase64Options = { alphabet?: Alphabet; omitPadding?: boolean };
type FromBase64Options = { alphabet?: Alphabet; lastChunkHandling?: "loose" | "strict" | "stop-before-partial" };

const CHARS: Record<Alphabet, RegExp> = {
  base64: /^[A-Za-z0-9+/]*={0,2}$/,
  base64url: /^[A-Za-z0-9_-]*={0,2}$/,
};

function alphabetOf(options: { alphabet?: unknown } | undefined): Alphabet {
  const alphabet = options?.alphabet ?? "base64";
  if (alphabet !== "base64" && alphabet !== "base64url") {
    throw new TypeError(`Unknown base64 alphabet: ${String(alphabet)}`);
  }
  return alphabet;
}

function toBase64(this: Uint8Array, options?: ToBase64Options): string {
  const alphabet = alphabetOf(options);
  const bytes = Buffer.from(this.buffer, this.byteOffset, this.byteLength);
  const unpadded = bytes.toString("base64").replace(/=+$/, "");
  const encoded = alphabet === "base64url" ? unpadded.replace(/\+/g, "-").replace(/\//g, "_") : unpadded;
  return options?.omitPadding ? encoded : encoded.padEnd(Math.ceil(encoded.length / 4) * 4, "=");
}

function fromBase64(input: string, options?: FromBase64Options): Uint8Array {
  if (typeof input !== "string") throw new TypeError("fromBase64 expects a string");
  const alphabet = alphabetOf(options);
  const text = input.replace(/[\t\n\f\r ]/g, "");
  if (!CHARS[alphabet].test(text) || text.length % 4 === 1) {
    throw new SyntaxError(`Invalid ${alphabet} string`);
  }
  if (options?.lastChunkHandling === "strict" && text.length % 4 !== 0) {
    throw new SyntaxError("Missing base64 padding");
  }
  const decoded = Buffer.from(text, alphabet);
  return new Uint8Array(decoded.buffer, decoded.byteOffset, decoded.byteLength).slice();
}

/** Defines the two methods where the runtime lacks them. Safe to call more than once. */
export function installUint8ArrayBase64(): void {
  const proto = Uint8Array.prototype as unknown as { toBase64?: unknown };
  const ctor = Uint8Array as unknown as { fromBase64?: unknown };
  if (proto.toBase64 === undefined) {
    Object.defineProperty(Uint8Array.prototype, "toBase64", { value: toBase64, writable: true, configurable: true });
  }
  if (ctor.fromBase64 === undefined) {
    Object.defineProperty(Uint8Array, "fromBase64", { value: fromBase64, writable: true, configurable: true });
  }
}
