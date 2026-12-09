"use client";

import { useRouter } from "next/navigation";

import { DetailTabs, type DetailTabItem } from "@/components/super-ai/detail-tabs";
import { ME_TAB_IDS, ME_TAB_LABELS, type MeTabId } from "@/lib/me/tabs";

export const ME_PANEL_ID = "me-panel";

/** Profile, Skills and Strengths and gaps, one URL each (?tab=), so a tab can be linked and reloaded. */
export function MeTabs({ activeTab, skillCount }: { activeTab: MeTabId; skillCount: number }) {
  const router = useRouter();
  const items: DetailTabItem[] = ME_TAB_IDS.map((id) => ({
    id,
    label: ME_TAB_LABELS[id],
    count: id === "skills" && skillCount > 0 ? skillCount : undefined,
  }));
  return (
    <DetailTabs
      items={items}
      activeId={activeTab}
      controls={ME_PANEL_ID}
      onSelect={(id) => router.push(`/me?tab=${id}`, { scroll: false })}
      ariaLabel="Me sections"
      className="flex-wrap"
    />
  );
}
