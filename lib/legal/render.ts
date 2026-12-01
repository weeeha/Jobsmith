export type LegalValues = {
  operator: string;
  contact: string;
  effective: string;
  processors: string;
};

const PLACEHOLDER = /\{\{\s*([a-z]+)\s*\}\}/g;

// Fills the four placeholders. A placeholder that is not one of them, or a
// brace pair left over after filling, throws, so a typo in a template shows up
// in the test and never on the public page.
export function renderLegal(template: string, values: LegalValues): string {
  const filled = template.replace(PLACEHOLDER, (whole, name: string) => {
    if (!(name in values)) throw new Error(`Unknown legal placeholder ${whole}`);
    return values[name as keyof LegalValues];
  });
  if (filled.includes("{{")) throw new Error("A legal placeholder was left unfilled");
  return filled;
}
