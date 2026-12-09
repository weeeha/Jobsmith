"use client";

import { useRouter } from "next/navigation";

import { ModeTabs } from "@/components/super-ai/mode-tabs";
import { viewHref, type JobSet, type JobView } from "@/lib/jobs/views";

/**
 * The Board's Active and Closed switch, for every view. It stays on the view
 * it is on: Closed on the Table opens the Table of closed jobs. Moved here
 * from the Board module unchanged in behaviour; the "Closed" item keeps its
 * text, which lib/dom/board-focus.ts's focusClosedViewToggle looks for.
 */
export function JobSetSwitch({ set, path }: { set: JobSet; path: JobView["path"] }) {
  const router = useRouter();

  return (
    <ModeTabs
      label="Which jobs"
      modes={[
        { value: "active", label: "Active" },
        { value: "closed", label: "Closed" },
      ]}
      value={set}
      onValueChange={(value) => router.push(viewHref(path, value === "closed" ? "closed" : "active"))}
    />
  );
}
