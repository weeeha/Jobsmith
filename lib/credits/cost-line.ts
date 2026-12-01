/** "6 credits, 412 left": what a run costs and what the account holds. */
export function costLineText(input: { credits: number; remaining: number }): string {
  const word = input.credits === 1 ? "credit" : "credits";
  return `${input.credits} ${word}, ${input.remaining} left`;
}
