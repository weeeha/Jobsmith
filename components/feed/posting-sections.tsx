import * as React from "react";
import { Banknote, Building2, ClipboardCheck, FileText, Gift, UserRoundSearch, CirclePlus, type LucideIcon } from "lucide-react";

import { Markdown } from "@/components/markdown";
import { SectionHead } from "@/components/section-head";
import { splitPostingSections, type PostingSectionKind } from "@/lib/feed/posting-sections";
import type { Tone } from "@/lib/tone";

const LOOK: Record<PostingSectionKind, { icon: LucideIcon; tone: Tone }> = {
  about: { icon: Building2, tone: "orange" },
  work: { icon: ClipboardCheck, tone: "blue" },
  requirements: { icon: UserRoundSearch, tone: "ink" },
  niceToHave: { icon: CirclePlus, tone: "green" },
  benefits: { icon: Gift, tone: "green" },
  pay: { icon: Banknote, tone: "amber" },
  other: { icon: FileText, tone: "blue" },
};

/**
 * A posting shown as the sections it names itself (what you will do, what they look for,
 * benefits), each under its own heading with an icon tile. Text before the first heading, or a
 * posting with no headings at all, sits under "Posting". Headings are h3; the posting's own
 * sub-headings start at h4.
 */
export function PostingSections({ source, idPrefix }: { source: string; idPrefix: string }) {
  const sections = splitPostingSections(source);
  return (
    <>
      {sections.map((section, index) => {
        const look = LOOK[section.kind];
        const headingId = `${idPrefix}-section-${index}`;
        return (
          <section key={headingId} aria-labelledby={headingId} data-slot="posting-section" data-kind={section.kind} className="flex flex-col gap-3">
            <SectionHead icon={look.icon} tone={look.tone} id={headingId} as="h3">
              {section.title ?? "Posting"}
            </SectionHead>
            <div className="min-w-0 max-w-prose">
              <Markdown source={section.bodyMd} headingBase={4} />
            </div>
          </section>
        );
      })}
    </>
  );
}
