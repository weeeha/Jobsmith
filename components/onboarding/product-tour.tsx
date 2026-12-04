"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Compass, Plus } from "lucide-react";

import { useAnnounce } from "@/components/live-announcer";
import { outlineIcon } from "@/components/shell/rail-icons";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { TOUR_FINISH_PATH, TOUR_PARAM, TOUR_STEPS, withoutTourParam, type TourIcon } from "@/lib/onboarding/tour";

function iconFor(icon: TourIcon): React.ReactNode {
  if (icon === "welcome") return <Compass aria-hidden className="size-5" />;
  if (icon === "add") return <Plus aria-hidden className="size-5" />;
  return outlineIcon(icon === "prep" ? "library" : icon);
}

/**
 * The first-run tour. It opens whenever the URL carries `?tour=1` and drops the
 * parameter when it closes, so a reload does not reopen it. Escape, the close
 * button and "Skip tour" all end it; the last step offers Add job.
 */
export function ProductTour() {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const announce = useAnnounce();
  const wanted = searchParams.get(TOUR_PARAM) === "1";
  const [open, setOpen] = React.useState(wanted);
  const [index, setIndex] = React.useState(0);
  const primaryRef = React.useRef<HTMLButtonElement>(null);

  // Opening again from a link (Settings) starts at the first step. Adjusted
  // during render when the parameter appears, not in an effect.
  const [prevWanted, setPrevWanted] = React.useState(wanted);
  if (wanted !== prevWanted) {
    setPrevWanted(wanted);
    if (wanted) {
      setIndex(0);
      setOpen(true);
    }
  }

  const step = TOUR_STEPS[index]!;
  const last = index === TOUR_STEPS.length - 1;

  function close(next?: string) {
    setOpen(false);
    router.replace(next ?? withoutTourParam(pathname, searchParams.toString()), { scroll: false });
  }

  function go(to: number) {
    setIndex(to);
    const target = TOUR_STEPS[to]!;
    announce(`Step ${to + 1} of ${TOUR_STEPS.length}: ${target.title}`);
    // The primary button keeps focus across steps, so Enter walks the tour.
    primaryRef.current?.focus();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
    >
      <DialogContent initialFocus={primaryRef} className="gap-5">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl bg-muted text-foreground">{iconFor(step.icon)}</span>
          <p className="text-xs font-medium text-muted-foreground">
            Step {index + 1} of {TOUR_STEPS.length}
          </p>
        </div>

        <DialogHeader>
          <DialogTitle>{step.title}</DialogTitle>
          <DialogDescription>{step.body}</DialogDescription>
        </DialogHeader>

        {step.where ? (
          <p className="text-xs text-muted-foreground">
            In the menu: <span className="font-medium text-foreground">{step.where}</span>
          </p>
        ) : null}

        <div className="flex items-center gap-1.5" aria-hidden>
          {TOUR_STEPS.map((s, i) => (
            <span
              key={s.id}
              className={cn("size-1.5 rounded-full transition-colors duration-base", i <= index ? "bg-foreground" : "bg-foreground/20")}
            />
          ))}
        </div>

        <DialogFooter className="items-center sm:justify-between">
          <Button type="button" variant="ghost" onClick={() => close()}>
            {last ? "Not now" : "Skip tour"}
          </Button>
          <div className="flex gap-2">
            {index > 0 ? (
              <Button type="button" variant="outline" onClick={() => go(index - 1)}>
                Back
              </Button>
            ) : null}
            {last ? (
              <Button ref={primaryRef} type="button" onClick={() => close(TOUR_FINISH_PATH)}>
                Add a job
              </Button>
            ) : (
              <Button ref={primaryRef} type="button" onClick={() => go(index + 1)}>
                {index === 0 ? "Show me around" : "Next"}
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
