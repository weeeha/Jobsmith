"use client";

import * as React from "react";
import { toast } from "sonner";
import { markResearchedAction } from "@/app/(app)/jobs/[slug]/actions";
import { useAnnounce } from "@/components/live-announcer";
import { Button } from "@/components/ui/button";
import { FAILURE_MESSAGE } from "@/lib/attention/copy";

/** For a person who did the research somewhere else: says so, once, without a document. */
export function MarkResearchedButton({
  opportunityId,
  variant = "outline",
  size = "sm",
  act = markResearchedAction,
  onDone,
}: {
  opportunityId: string;
  variant?: "outline" | "default";
  size?: "sm" | "default";
  act?: typeof markResearchedAction;
  onDone?: () => void;
}) {
  const announce = useAnnounce();
  const [pending, startTransition] = React.useTransition();
  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          try {
            const result = await act(opportunityId);
            if (result.ok) {
              announce("Marked as researched.");
              onDone?.();
            } else {
              toast.error(result.message);
            }
          } catch (error) {
            console.error("mark researched failed", error);
            toast.error(FAILURE_MESSAGE);
          }
        })
      }
    >
      Mark as researched
    </Button>
  );
}
