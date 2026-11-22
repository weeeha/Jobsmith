"use client";

import { useActionState, useId } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { submitViaTransition } from "@/lib/forms/submit";
import { resendVerificationAction, type ResendState } from "./actions";

export function ResendForm() {
  const [state, dispatch, pending] = useActionState<ResendState, FormData>(resendVerificationAction, undefined);
  const id = useId();
  return (
    <form onSubmit={(event) => submitViaTransition(event, dispatch)} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-email`}>Email</Label>
        <Input id={`${id}-email`} name="email" type="email" required autoComplete="email" />
      </div>
      {state?.ok === true && (
        <p role="status" className="text-sm text-muted-foreground">
          Check your email. If this address is waiting for a link, a new one is on its way.
        </p>
      )}
      {state?.ok === false && (
        <p role="alert" className="text-sm text-destructive break-words">
          {state.message}
        </p>
      )}
      <Button type="submit" variant="outline" disabled={pending}>
        Resend
      </Button>
    </form>
  );
}
