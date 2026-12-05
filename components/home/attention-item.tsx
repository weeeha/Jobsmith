"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";

import { markAppliedFromHomeAction, markDoneFromHomeAction, snoozeFromHomeAction } from "@/app/(app)/home-actions";
import { Ellipsis } from "lucide-react";

import { markResearchedAction } from "@/app/(app)/jobs/[slug]/actions";
import { CARD_ACTIONS_CLASS } from "@/components/card-actions";
import { CompanyLink } from "@/components/companies/company-link";
import { LocalTime } from "@/components/local-time";
import { useAnnounce } from "@/components/live-announcer";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SnoozeMenu } from "@/components/home/snooze-menu";
import { MarkResearchedButton } from "@/components/job/mark-researched-button";
import { ANNOUNCE, FAILURE_MESSAGE, itemCopy, primaryAction, snoozedMessage } from "@/lib/attention/copy";
import type { AttentionItem as Item } from "@/lib/attention/items";
import { SNOOZE_OPTIONS, type SnoozableKind, type SnoozeDays } from "@/lib/attention/snooze";
import { focusWasLost } from "@/lib/dom/focus";
import type { Result } from "@/lib/result";
import { cn } from "@/lib/utils";

export function AttentionItemRow({
  item,
  onActed,
  onFailed,
}: {
  item: Item;
  onActed: () => void;
  onFailed: () => void;
}) {
  const copy = itemCopy(item);
  const action = primaryAction(item);
  const announce = useAnnounce();
  const [pending, startTransition] = React.useTransition();
  const primaryRef = React.useRef<HTMLButtonElement>(null);
  const snoozeRef = React.useRef<HTMLButtonElement>(null);
  const isInterview = item.kind === "interview";

  // Runs one write. On success the revalidated page drops this row and the
  // list recovers focus; on failure the row stays, so focus goes back to the
  // control that was disabled while pending.
  function run<T>(call: () => Promise<Result<T, string>>, onOk: (data: T) => void) {
    onActed();
    startTransition(async () => {
      try {
        const result = await call();
        if (result.ok) {
          onOk(result.data);
          return;
        }
        toast.error(result.message);
      } catch (error) {
        console.error("home action failed", error);
        toast.error(FAILURE_MESSAGE);
      }
      // The row stays, so the list must not move focus the next time it shrinks.
      onFailed();
      if (focusWasLost()) (primaryRef.current ?? snoozeRef.current)?.focus();
    });
  }

  const snooze = (days: SnoozeDays) => {
    if (item.kind === "interview") return;
    run(
      () =>
        snoozeFromHomeAction({
          opportunityId: item.job.id,
          kind: item.kind satisfies SnoozableKind,
          days,
          stageId: item.kind === "passed" ? item.stage.id : null,
        }),
      (data) => toast.success(snoozedMessage(data.at)),
    );
  };

  const markDone = () =>
    action.type === "mark_done"
      ? run(() => markDoneFromHomeAction(item.job.id), () => announce(ANNOUNCE.done))
      : run(() => markAppliedFromHomeAction(item.job.id), () => announce(ANNOUNCE.applied));
  const needsResearch = item.kind === "interview" && !item.researched;

  const { meta } = copy;
  // The role opens the job and stretches over the row (the whole row is the
  // click target); the company opens its profile. Links and actions sit
  // above the stretch. The actions show on hover and keyboard focus and stay
  // while a menu of theirs is open; on a touch screen a More menu holds them.
  return (
    <li className="group/card relative flex flex-col gap-3 px-4 py-4 transition-colors hover:bg-surface-hover lg:flex-row lg:items-center lg:justify-between lg:gap-4">
      <div className="min-w-0 break-words">
        <p className={isInterview ? "text-base font-semibold text-foreground" : "text-sm font-medium text-foreground"}>
          {copy.reason}
        </p>
        <p className="text-sm text-muted-foreground">
          <Link
            href={`/jobs/${item.job.slug}`}
            aria-label={copy.jobLine}
            className="rounded-sm underline-offset-4 outline-none after:absolute after:inset-0 hover:underline focus-visible:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            {item.job.roleTitle}
          </Link>{" "}
          at <CompanyLink companyId={item.job.companyId} name={item.job.companyName} />
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {meta.prefix}
          {meta.time ? <LocalTime value={meta.time.at} mode={meta.time.mode} /> : null}
          {meta.suffix}
        </p>
        {copy.note ? <p className="mt-0.5 text-xs text-muted-foreground">{copy.note}</p> : null}
        {copy.prepLine ? (
          <p className="mt-0.5 text-xs text-muted-foreground">
            {copy.prepLine.href ? (
              <Link
                href={copy.prepLine.href}
                className="relative z-10 rounded-sm text-foreground underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {copy.prepLine.text}
              </Link>
            ) : (
              copy.prepLine.text
            )}
          </p>
        ) : null}
      </div>
      <div
        role="group"
        aria-label={`Actions for ${copy.jobLine}`}
        className={cn(
          "relative z-10 flex shrink-0 flex-wrap items-center gap-2",
          CARD_ACTIONS_CLASS,
          "has-aria-expanded:pointer-events-auto has-aria-expanded:opacity-100",
        )}
      >
        {needsResearch ? <MarkResearchedButton opportunityId={item.job.id} /> : null}
        {action.type === "link" ? (
          // A real link styled as a button: Base UI's Button would add role="button" to an anchor.
          <Link
            data-attention-primary
            href={action.href}
            className={cn(buttonVariants({ variant: isInterview ? "default" : "outline", size: isInterview ? "default" : "sm" }))}
          >
            {action.label}
          </Link>
        ) : (
          <Button ref={primaryRef} data-attention-primary variant="outline" size="sm" disabled={pending} onClick={markDone}>
            {action.label}
          </Button>
        )}
        {isInterview ? null : <SnoozeMenu triggerRef={snoozeRef} disabled={pending} onSnooze={snooze} />}
      </div>
      <div className="relative z-10 hidden self-start pointer-coarse:flex lg:self-center">
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                type="button"
                variant="outline"
                size="touch"
                data-attention-primary
                disabled={pending}
                aria-label={`More actions for ${copy.jobLine}`}
              />
            }
          >
            <Ellipsis aria-hidden className="size-4" />
            More
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="min-w-44">
            {action.type === "link" ? (
              <DropdownMenuItem render={<Link href={action.href} />}>{action.label}</DropdownMenuItem>
            ) : (
              <DropdownMenuItem onClick={markDone}>{action.label}</DropdownMenuItem>
            )}
            {needsResearch ? (
              <DropdownMenuItem onClick={() => run(() => markResearchedAction(item.job.id), () => announce("Marked as researched."))}>
                Mark as researched
              </DropdownMenuItem>
            ) : null}
            {isInterview ? null : (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>Snooze</DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="min-w-36">
                  {SNOOZE_OPTIONS.map((option) => (
                    <DropdownMenuItem key={option.days} onClick={() => snooze(option.days)}>
                      {option.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );
}
