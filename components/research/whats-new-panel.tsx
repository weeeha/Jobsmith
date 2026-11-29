import Link from "next/link";

import type { WhatsNewLine } from "@/lib/compare/whats-new";
import { RESEARCH_COPY } from "./research-copy";

/** The lines as text nodes; the same list sits on the compare page and in the panel. */
export function WhatsNewList({ lines }: { lines: WhatsNewLine[] }): React.ReactElement {
  if (lines.length === 0) {
    return <p className="text-sm text-muted-foreground">{RESEARCH_COPY.nothingNew}</p>;
  }
  return (
    <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-foreground">
      {lines.map((line, index) => (
        <li key={`${line.rule}:${index}`} className="break-words">
          {line.text}
        </li>
      ))}
    </ul>
  );
}

export function WhatsNewPanel(props: {
  version: number;
  lines: WhatsNewLine[];
  open: boolean;
  compareHref: string;
}): React.ReactElement {
  return (
    // `key` on open: a native details keeps the user's toggle, so a changed
    // default (the 7 days passing) must remount it to apply.
    <details key={String(props.open)} open={props.open} className="rounded-lg border border-border p-3">
      <summary className="cursor-pointer text-sm font-medium text-foreground">
        {RESEARCH_COPY.panelSummary(props.version)}
      </summary>
      <div className="mt-2 flex flex-col gap-2">
        <WhatsNewList lines={props.lines} />
        <Link href={props.compareHref} className="text-sm text-foreground underline">
          {RESEARCH_COPY.seeWhatChanged}
        </Link>
      </div>
    </details>
  );
}
