"use client";

import { useRouter } from "next/navigation";

import { DetailTabs, type DetailTabItem } from "@/components/super-ai/detail-tabs";
import { JOB_TAB_IDS, JOB_TAB_LABELS, type JobTabId } from "@/lib/job/tabs";

export type { JobTabId } from "@/lib/job/tabs";

export function JobTabs({
  activeTab,
  basePath,
  counts,
}: {
  activeTab: JobTabId;
  basePath: string;
  /** A number after a tab's label; a tab with no entry shows none. */
  counts?: Partial<Record<JobTabId, number>>;
}) {
  const router = useRouter();
  const items: DetailTabItem[] = JOB_TAB_IDS.map((id) => ({ id, label: JOB_TAB_LABELS[id], count: counts?.[id] }));

  return (
    <DetailTabs
      items={items}
      activeId={activeTab}
      onSelect={(id) => router.push(`${basePath}?tab=${id}`, { scroll: false })}
      ariaLabel="Job sections"
      className="flex-wrap"
    />
  );
}
