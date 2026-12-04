"use client";

import * as React from "react";
import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { toast } from "sonner";

import { deleteMessageAction } from "@/app/(app)/jobs/[slug]/message-actions";
import { focusAddMessage, MessageEditDialog } from "@/components/job/message-dialog";
import { LocalTime } from "@/components/local-time";
import { Button } from "@/components/ui/button";
import { CHANNEL_LABELS } from "@/lib/messages/threads";
import { messageFor } from "@/lib/pipeline/messages";
import { focusWasLost } from "@/lib/dom/focus";
import { cn } from "@/lib/utils";
import type { MessageChannel, MessageDirection, MessageSource } from "@/lib/db/schema/message";

export type MessageView = {
  id: string;
  personId: string | null;
  counterpart: string;
  direction: MessageDirection;
  channel: MessageChannel;
  subject: string | null;
  bodyMd: string;
  sentAt: Date;
  createdAt: Date;
  source: MessageSource;
  threadKey: string | null;
};

// One message in a thread. Closed, it shows three lines of the body and the
// whole row opens it; open, it shows the rest, who filed it and its actions.
export function MessageItem({
  opportunityId,
  message,
  people,
  jobLabel,
}: {
  opportunityId: string;
  message: MessageView;
  people: string[];
  jobLabel: string;
}) {
  const [open, setOpen] = React.useState(false);
  const [editOpen, setEditOpen] = React.useState(false);
  const [deleting, startTransition] = React.useTransition();
  const whoRef = React.useRef<HTMLButtonElement>(null);
  const deleteRef = React.useRef<HTMLButtonElement>(null);
  const bodyId = React.useId();

  const who = `${message.direction === "in" ? "From" : "To"} ${message.counterpart}`;
  const Arrow = message.direction === "in" ? ArrowDownLeft : ArrowUpRight;
  const paragraphs = message.bodyMd.split(/\n{2,}/);

  function close() {
    setOpen(false);
    whoRef.current?.focus();
  }

  function handleDelete() {
    startTransition(async () => {
      try {
        const result = await deleteMessageAction(opportunityId, message.id);
        if (!result.ok) {
          toast.error(messageFor(result.code));
          if (focusWasLost()) deleteRef.current?.focus();
          return;
        }
        // This row unmounts once the revalidated list lands; the Add button
        // is the one control certain to be there (or its replacement).
        focusAddMessage();
      } catch (error) {
        console.error("delete message failed", error);
        toast.error(messageFor("unexpected"));
        if (focusWasLost()) deleteRef.current?.focus();
      }
    });
  }

  return (
    <li
      className={cn(
        "relative flex flex-col border-t border-border-hover py-3",
        open ? "gap-2" : "group/msg cursor-pointer gap-1",
      )}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
        <button
          ref={whoRef}
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setOpen((value) => !value)}
          className={cn(
            "inline-flex min-h-6 min-w-0 items-center gap-1.5 rounded-sm text-left text-sm font-medium text-foreground underline decoration-transparent underline-offset-3 [overflow-wrap:anywhere] transition-colors duration-fast ease-standard focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
            !open && "group-hover/msg:decoration-current after:absolute after:inset-0",
          )}
        >
          <Arrow aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          {who}
        </button>
        <span>{CHANNEL_LABELS[message.channel]}</span>
        {message.source === "claude" ? <span>Filed by Claude</span> : null}
        <span className="w-full tabular-nums whitespace-nowrap md:ml-auto md:w-auto">
          <LocalTime value={message.sentAt} mode="datetime" />
        </span>
      </div>

      <div
        id={bodyId}
        className={cn("max-w-prose text-sm text-foreground [overflow-wrap:anywhere]", !open && "line-clamp-3")}
      >
        {paragraphs.map((paragraph, index) => (
          <p key={index} className={cn("whitespace-pre-line", index > 0 && "mt-2")}>
            {paragraph}
          </p>
        ))}
      </div>

      {open ? (
        <>
          <p className="text-xs text-muted-foreground">
            {message.source === "claude" ? "Filed by Claude through the bridge on " : "Added by you on "}
            <LocalTime value={message.createdAt} mode={message.source === "claude" ? "datetime" : "date"} />.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {message.source === "manual" ? (
              <Button variant="outline" size="sm" aria-label={`Edit message ${who.toLowerCase()}`} onClick={() => setEditOpen(true)}>
                Edit
              </Button>
            ) : null}
            <Button
              ref={deleteRef}
              variant="outline"
              size="sm"
              disabled={deleting}
              aria-label={`Delete message ${who.toLowerCase()}`}
              onClick={handleDelete}
            >
              Delete
            </Button>
            <Button variant="ghost" size="sm" onClick={close}>
              Close message
            </Button>
          </div>
        </>
      ) : null}

      {message.source === "manual" ? (
        <MessageEditDialog
          open={editOpen}
          onOpenChange={setEditOpen}
          opportunityId={opportunityId}
          people={people}
          jobLabel={jobLabel}
          messageId={message.id}
          initial={{
            direction: message.direction,
            channel: message.channel,
            person: message.counterpart === "Unknown" && !message.personId ? "" : message.counterpart,
            subject: message.subject ?? "",
            bodyMd: message.bodyMd,
            sentAt: message.sentAt,
          }}
        />
      ) : null}
    </li>
  );
}
