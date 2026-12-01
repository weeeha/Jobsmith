"use client";

import * as React from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { DELETE_PHRASE } from "@/lib/account/phrase";
import type { ConfirmDeleteState, StartDeleteState } from "@/app/(app)/settings/account-actions";

export type DeleteCounts = { jobs: number; documents: number; clips: number };

type Step = "password" | "link_sent" | "typing" | "confirm_link";

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function DeleteAccountDialog({
  counts,
  paid,
  onlyAccount,
  pendingToken,
  start,
  confirm,
}: {
  counts: DeleteCounts;
  paid: boolean;
  onlyAccount: boolean;
  /** The token from a confirmation link, which opens the dialog at its last step. */
  pendingToken?: string;
  start: (password: string) => Promise<StartDeleteState>;
  confirm: (input: { token?: string; typed?: string }) => Promise<ConfirmDeleteState>;
}) {
  const [open, setOpen] = React.useState(Boolean(pendingToken));
  const [step, setStep] = React.useState<Step>(pendingToken ? "confirm_link" : "password");
  const [error, setError] = React.useState<string | null>(null);
  const [typed, setTyped] = React.useState("");
  const [busy, startTransition] = React.useTransition();
  const ids = React.useId();

  function reset(next: boolean) {
    setOpen(next);
    if (!next) {
      setStep(pendingToken ? "confirm_link" : "password");
      setError(null);
      setTyped("");
    }
  }

  function onPassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get("password") ?? "");
    setError(null);
    startTransition(async () => {
      const result = await start(password);
      if (!result.ok) return setError(result.message);
      setStep(result.needsTyping ? "typing" : "link_sent");
    });
  }

  function onConfirm(input: { token?: string; typed?: string }) {
    setError(null);
    startTransition(async () => {
      // A success redirects away, so only a refusal comes back.
      const result = await confirm(input);
      setError(result.message);
    });
  }

  return (
    <>
      <div className="flex flex-col gap-2">
        <div>
          <Button type="button" variant="destructive" disabled={onlyAccount} onClick={() => reset(true)}>
            Delete account
          </Button>
        </div>
        {onlyAccount && <p className="text-sm text-muted-foreground">This is the only account on this instance.</p>}
      </div>
      <Dialog open={open} onOpenChange={reset}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete account</DialogTitle>
            <DialogDescription>
              {step === "link_sent"
                ? "We sent a confirmation link to your email. It works for 60 minutes."
                : step === "confirm_link"
                  ? "One more click. This cannot be undone."
                  : "This removes everything you have in Jobsmith and cannot be undone."}
            </DialogDescription>
          </DialogHeader>

          {step === "password" && (
            <form onSubmit={onPassword} className="flex flex-col gap-4">
              <ul className="list-disc pl-5 text-sm text-muted-foreground">
                <li>{plural(counts.jobs, "job", "jobs")}</li>
                <li>{plural(counts.documents, "document", "documents")}</li>
                <li>{plural(counts.clips, "audio clip", "audio clips")}</li>
              </ul>
              <a href="/settings/export" download className={cn(buttonVariants({ variant: "outline" }), "w-fit")}>
                Download my data first
              </a>
              {paid && (
                <p className="text-sm text-foreground">
                  Your subscription ends now, with no refund for the rest of the period.
                </p>
              )}
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`${ids}-password`}>Current password</Label>
                <Input id={`${ids}-password`} name="password" type="password" required autoComplete="current-password" />
              </div>
              {error && (
                <p role="alert" className="text-sm text-destructive break-words">
                  {error}
                </p>
              )}
              <DialogFooter>
                <Button type="submit" variant="destructive" disabled={busy}>
                  Continue
                </Button>
              </DialogFooter>
            </form>
          )}

          {step === "link_sent" && (
            <p role="status" className="text-sm text-muted-foreground">
              Open the link from the same browser to finish. Nothing is deleted until you do.
            </p>
          )}

          {step === "typing" && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`${ids}-typed`}>Type {DELETE_PHRASE} to confirm</Label>
                <Input
                  id={`${ids}-typed`}
                  value={typed}
                  onChange={(event) => setTyped(event.target.value)}
                  autoComplete="off"
                />
              </div>
              {error && (
                <p role="alert" className="text-sm text-destructive break-words">
                  {error}
                </p>
              )}
              <DialogFooter>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={busy || typed !== DELETE_PHRASE}
                  onClick={() => onConfirm({ typed })}
                >
                  Delete account
                </Button>
              </DialogFooter>
            </div>
          )}

          {step === "confirm_link" && (
            <div className="flex flex-col gap-4">
              {error && (
                <p role="alert" className="text-sm text-destructive break-words">
                  {error}
                </p>
              )}
              <DialogFooter>
                <Button type="button" variant="destructive" disabled={busy} onClick={() => onConfirm({ token: pendingToken })}>
                  Delete account
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
