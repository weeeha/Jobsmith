// A pack's addendum goes after the built-in instructions, after exactly one blank line.
// An empty or blank addendum changes nothing, so product design reproduces today's prompts.
export function withAddendum(instructions: string, addendum: string): string {
  const extra = addendum.trim();
  return extra === "" ? instructions : `${instructions}\n\n${extra}`;
}
