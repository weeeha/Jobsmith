import { deflateSync, crc32 } from "node:zlib";
import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { toWebp } from "@/lib/illustrate/webp";

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

// A few hundred bytes that declare a canvas of width x height, 8-bit grey.
function pngDeclaring(width: number, height: number): Uint8Array {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 0; // grey
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk("IHDR", ihdr),
      chunk("IDAT", deflateSync(Buffer.alloc(0))),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  );
}

describe("toWebp", () => {
  it("converts an ordinary image", async () => {
    const png = await sharp({ create: { width: 32, height: 16, channels: 3, background: "#336699" } }).png().toBuffer();
    const out = Buffer.from(await toWebp(new Uint8Array(png)));
    expect(out.subarray(0, 4).toString("ascii")).toBe("RIFF");
    expect(out.subarray(8, 12).toString("ascii")).toBe("WEBP");
  });

  it("refuses a small file that declares more than 50 million pixels", async () => {
    const huge = pngDeclaring(10_000, 10_000);
    expect(huge.byteLength).toBeLessThan(200);
    await expect(toWebp(huge)).rejects.toThrow(/pixel limit/i);
  });
});
