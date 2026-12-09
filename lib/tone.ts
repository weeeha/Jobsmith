/**
 * The hues a company cover or a section icon tile can take. Each name is a
 * data-tone value that app/globals.css maps onto one of the status ramps.
 * Tones are decoration: they make cards easier to tell apart at a glance,
 * and never carry meaning on their own.
 */
export const TONES = ["blue", "green", "amber", "orange", "ink"] as const;

export type Tone = (typeof TONES)[number];

/**
 * A stable tone for a seed (a company id): the same company gets the same
 * cover on every visit and every device, and neighbouring cards usually
 * differ. A small string hash, not a random pick.
 */
export function toneFor(seed: string): Tone {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return TONES[Math.abs(hash) % TONES.length];
}
