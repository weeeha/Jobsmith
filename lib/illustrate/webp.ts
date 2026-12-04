import sharp from "sharp";

// Refuses to decode an image whose declared size is over 50 million pixels,
// so a small file that claims a huge canvas cannot exhaust memory.
export const MAX_INPUT_PIXELS = 50_000_000;

export async function toWebp(png: Uint8Array): Promise<Uint8Array> {
  const out = await sharp(png, { limitInputPixels: MAX_INPUT_PIXELS }).webp({ quality: 82 }).toBuffer();
  return new Uint8Array(out);
}
