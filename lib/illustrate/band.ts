import type { Scene } from "./scene";

const HEX = /^#[0-9a-f]{6}$/i;

// FNV-1a over the normalised name: small, stable, and spread well enough that
// two company names rarely share a hue.
function hashName(name: string): number {
  let hash = 0x811c9dc5;
  for (const char of name.trim().toLowerCase()) {
    hash ^= char.codePointAt(0)!;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

function hslToHex(hue: number, saturation: number, lightness: number): string {
  const h = ((hue % 360) + 360) % 360;
  const a = saturation * Math.min(lightness, 1 - lightness);
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    const value = lightness - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

function derivedPalette(companyName: string): [string, string, string] {
  const hue = hashName(companyName) % 360;
  // Soft, mid-light tones in one hue family that drift a little warmer. The
  // band carries no text (the title card is solid), so these only need to
  // stay calm and separate from the page in both colour schemes.
  return [hslToHex(hue, 0.42, 0.78), hslToHex(hue + 28, 0.36, 0.68), hslToHex(hue + 56, 0.32, 0.58)];
}

/**
 * The three colours the fallback band is drawn in: the scene's own palette
 * when it has a valid one, otherwise three colours derived from the company
 * name, so a job keeps the same band until its scene arrives.
 */
export function fallbackPalette(scene: Scene | null, companyName: string): [string, string, string] {
  const palette = scene?.palette;
  if (Array.isArray(palette) && palette.length === 3 && palette.every((c) => typeof c === "string" && HEX.test(c))) {
    return [palette[0], palette[1], palette[2]];
  }
  return derivedPalette(companyName);
}
