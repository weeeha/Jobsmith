import Link from "next/link";
import { X } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { SPEAK_COPY } from "@/lib/speak/copy";
import type { SpeakCounts } from "@/lib/speak/load";
import { SPEAK_PAGES, speakHref, type SpeakPageId } from "@/lib/speak/pages";
import { cn } from "cn";

export const SPEAK_COLUMN = "mx-auto w-full max-w-5xl px-4 md:px-6";

/** The module's own header: its name, Close back to where it was opened, and the page tabs. */
export function SpeakHeader({ current, counts, from }: { current: SpeakPageId | "start" | null; counts: SpeakCounts | null; from: string }) {
  const tabs = [{ id: "start" as const, label: SPEAK_COPY.start }, ...SPEAK_PAGES];
  return (
    <header className="sticky top-0 z-20 bg-background">
      <div className={SPEAK_COLUMN}>
        <div className="flex h-12 items-center gap-3 md:h-14">
          <span className="min-w-0 flex-1 text-base font-semibold">{SPEAK_COPY.name}</span>
          <Link href={from} aria-label={SPEAK_COPY.closeLabel} className={buttonVariants({ variant: "ghost", size: "lg" })}>
            <X aria-hidden />
            <span>{SPEAK_COPY.close}</span>
          </Link>
        </div>
        {counts !== null && current !== null ? (
          <nav
            aria-label={SPEAK_COPY.tabsLabel}
            className="-mx-4 flex gap-x-5 overflow-x-auto border-b border-border-hover px-4 md:mx-0 md:gap-x-6 md:px-0"
          >
            {tabs.map((tab) => {
              const active = tab.id === current;
              const count = tab.id === "start" ? null : counts[tab.id].total;
              return (
                <Link
                  key={tab.id}
                  href={speakHref(tab.id === "start" ? null : tab.id, from)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "inline-flex h-10 flex-none items-center border-b-2 border-transparent text-sm font-medium text-muted-foreground transition-colors duration-fast ease-standard hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring",
                    active && "border-primary text-foreground",
                  )}
                >
                  {tab.label}
                  {count !== null ? (
                    <span className={cn("ml-1.5 text-xs font-normal tabular-nums text-text-tertiary", active && "text-muted-foreground")}>{count}</span>
                  ) : null}
                </Link>
              );
            })}
          </nav>
        ) : null}
      </div>
    </header>
  );
}
