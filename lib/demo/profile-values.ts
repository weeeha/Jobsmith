import { DEMO_RESUME_MD } from "./me-resume";
import { type MeDoc, parseMe } from "@/lib/me/doc";
import { readMeFromMarkdown } from "@/lib/me/from-markdown";

// The Me document of a demo account: the person, roles and skills of the demo resume
// (read with the same reader Fill from resume falls back to, so the two agree), plus a
// location and two made-up links the resume has no heading for.
function demoMe(): MeDoc {
  return parseMe({
    ...readMeFromMarkdown(DEMO_RESUME_MD),
    location: "Lisbon, Portugal",
    links: [
      { label: "Portfolio", url: "https://lena-hartmann.example/work" },
      { label: "Writing", url: "https://lena-hartmann.example/notes" },
    ],
  });
}

// The profile a demo account starts with. Demo copies skip onboarding, so the
// row is marked onboarded at creation.
export function demoProfileValues(now: Date): {
  headline: string;
  resumeMd: string;
  me: MeDoc;
  onboardedAt: Date;
} {
  return {
    headline: "Product designer exploring new roles",
    resumeMd: DEMO_RESUME_MD,
    me: demoMe(),
    onboardedAt: now,
  };
}
