// How much of each input one run sends to the model, in characters.
export const INPUT_LIMITS = {
  posting: 12_000,
  resume: 16_000,
  companyNotes: 2_000,
  research: 12_000,
  fitBrief: 8_000,
  note: 500,
} as const;

export function clipChars(text: string, max: number): string {
  return text.length <= max ? text : text.slice(0, max);
}
