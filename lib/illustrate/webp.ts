import sharp from "sharp";

export async function toWebp(png: Uint8Array): Promise<Uint8Array> {
  const out = await sharp(png).webp({ quality: 82 }).toBuffer();
  return new Uint8Array(out);
}
