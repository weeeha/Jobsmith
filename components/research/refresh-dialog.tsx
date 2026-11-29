"use client";

import * as React from "react";
import { toast } from "sonner";

import { cancelRefreshAction, refreshPromptAction, requestRefreshAction } from "@/app/(app)/research-actions";
import { useAnnounce } from "@/components/live-announcer";
import { PasteDialogTrigger } from "@/components/job/paste-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { correctFocusOnceLost } from "@/lib/dom/focus";
import type { ArtifactKind } from "@/lib/artifacts/kinds";
import { refreshOffered, writeNewVersionOffered } from "@/lib/research/kinds";
import type { RefreshTarget } from "@/lib/research/target";
import { RefreshNotice } from "./refresh-notice";
import { WriteNewVersion } from "./write-new-version";
import { REFRESH_COPY } from "./research-copy";

const NOTE_MAX = 500;

type OpenRequest = { at: Date; note: string };

export function RefreshDialogTrigger(props: {
  target: RefreshTarget;
  /** The job whose paste action writes the new version; on the company page, the company's newest job. */
  opportunityId: string;
  docKey: string;
  title: string;
  kind: ArtifactKind;
  stageId: string | null;
  version: number;
  /** Refresh is offered only on the latest version. */
  latest: boolean;
  stageOptions: { id: string; label: string }[];
  open: OpenRequest | null;
  /** An AI provider is set up, so a fit brief can be written in the app. */
  aiFitBrief: boolean;
  /** What a fit brief run costs and what the account holds; null when credits are off. */
  fitBriefCost?: { credits: number; balance: number } | null;
}): React.ReactElement | null {
  const [dialogOpen, setDialogOpen] = React.useState(false);
  // The server's request is the starting point; a request or cancel made here
  // shows at once, and a changed server value remounts this through the key
  // the caller puts on it.
  const [request, setRequest] = React.useState<{ at: Date; appliedTo: number | null } | null>(
    props.open ? { at: props.open.at, appliedTo: null } : null,
  );
  const [pending, startTransition] = React.useTransition();
  const announce = useAnnounce();
  const triggerRef = React.useRef<HTMLButtonElement>(null);

  if (!refreshOffered({ kind: props.kind, latest: props.latest })) return null;

  function cancel() {
    startTransition(async () => {
      try {
        const result = await cancelRefreshAction(props.target, props.docKey);
        if (result?.ok) {
          setRequest(null);
          announce(REFRESH_COPY.announceCanceled);
          correctFocusOnceLost(() => triggerRef.current?.focus());
          return;
        }
        toast.error(result?.ok === false ? result.message : REFRESH_COPY.cancelFailed);
      } catch (error) {
        console.error("cancel refresh failed", error);
        toast.error(REFRESH_COPY.cancelFailed);
      }
    });
  }

  return (
    <>
      <Button
        ref={triggerRef}
        type="button"
        variant="outline"
        aria-label={REFRESH_COPY.triggerLabel(props.title)}
        onClick={() => setDialogOpen(true)}
      >
        {REFRESH_COPY.trigger}
      </Button>
      {request ? (
        <RefreshNotice at={request.at} appliedToVersion={request.appliedTo} pending={pending} onCancel={cancel} />
      ) : null}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          {/* Its own component: the popup unmounts its children while closed,
              so every reopen starts with an empty note and no old error. */}
          <RefreshForm
            {...props}
            onClose={() => setDialogOpen(false)}
            onRequested={(at, appliedTo) => setRequest({ at, appliedTo })}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

function RefreshForm(
  props: React.ComponentProps<typeof RefreshDialogTrigger> & {
    onClose: () => void;
    onRequested: (at: Date, appliedTo: number | null) => void;
  },
): React.ReactElement {
  const [note, setNote] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();
  const announce = useAnnounce();
  const requestRef = React.useRef<HTMLButtonElement>(null);
  const noteId = React.useId();
  const countId = `${noteId}-count`;

  const scope = "companyId" in props.target ? "company" : props.target.scope;
  const writeNew = writeNewVersionOffered({ kind: props.kind, key: props.docKey, latest: props.latest, aiOn: props.aiFitBrief });

  function request() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await requestRefreshAction(props.target, props.docKey, note, props.version);
        if (result?.ok) {
          const moved = result.data.movedFrom !== null;
          props.onRequested(new Date(), moved ? result.data.version : null);
          announce(
            moved
              ? `${REFRESH_COPY.announceRequested} ${REFRESH_COPY.appliedToLatest(result.data.version)}`
              : REFRESH_COPY.announceRequested,
          );
          props.onClose();
          return;
        }
        setError(result?.ok === false ? result.message : REFRESH_COPY.failed);
      } catch (cause) {
        console.error("request refresh failed", cause);
        setError(REFRESH_COPY.failed);
      }
      // Chromium drops focus from a button that was disabled while pending.
      correctFocusOnceLost(() => requestRef.current?.focus());
    });
  }

  function copyPrompt() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await refreshPromptAction(props.target, props.docKey, note);
        if (!result.ok) {
          setError(result.message);
          return;
        }
        await navigator.clipboard.writeText(result.data.text);
        announce(REFRESH_COPY.announceCopied);
      } catch (cause) {
        // A refused clipboard write copies nothing; the toast is the way forward.
        console.error("copy refresh prompt failed", cause);
        toast.error(REFRESH_COPY.copyFailed);
      }
    });
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <DialogHeader>
        <DialogTitle className="break-words">{REFRESH_COPY.dialogTitle(props.title)}</DialogTitle>
      </DialogHeader>
      <p className="text-sm text-muted-foreground">{REFRESH_COPY.dialogIntro}</p>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex flex-col gap-1">
        <label htmlFor={noteId} className="text-sm font-medium text-foreground">
          {REFRESH_COPY.noteLabel}
        </label>
        <Textarea
          id={noteId}
          value={note}
          maxLength={NOTE_MAX}
          aria-describedby={countId}
          onChange={(event) => setNote(event.target.value)}
        />
        <p id={countId} className="text-xs text-muted-foreground">
          {REFRESH_COPY.noteCount(note.length, NOTE_MAX)}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button ref={requestRef} type="button" disabled={pending} onClick={request}>
          {REFRESH_COPY.request}
        </Button>
        <Button type="button" variant="outline" disabled={pending} onClick={copyPrompt}>
          {REFRESH_COPY.copyPrompt}
        </Button>
        <PasteDialogTrigger
          opportunityId={props.opportunityId}
          target={{ mode: "version", scope, key: props.docKey }}
          defaultKind={props.kind}
          stages={props.stageOptions}
          initial={{ title: props.title, kind: props.kind, stageId: props.stageId }}
          label={REFRESH_COPY.paste}
          ariaLabel={`Paste a new version of ${props.title}`}
          variant="outline"
        />
      </div>
      {writeNew && "slug" in props.target ? (
        <WriteNewVersion slug={props.target.slug} cost={props.fitBriefCost ?? null} onStarted={props.onClose} />
      ) : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={props.onClose}>
          {REFRESH_COPY.close}
        </Button>
      </DialogFooter>
    </div>
  );
}
