"use client";

import { useActionState, useId } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { submitViaTransition } from "@/lib/forms/submit";
import { changePasswordAction, type ChangePasswordState } from "@/app/(app)/settings/account-actions";

export function ChangePasswordForm() {
  const [state, dispatch, pending] = useActionState<ChangePasswordState, FormData>(changePasswordAction, undefined);
  const id = useId();
  return (
    <form onSubmit={(event) => submitViaTransition(event, dispatch)} className="flex max-w-sm flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-current`}>Current password</Label>
        <Input id={`${id}-current`} name="currentPassword" type="password" required autoComplete="current-password" />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-new`}>New password</Label>
        <Input id={`${id}-new`} name="newPassword" type="password" required minLength={12} autoComplete="new-password" />
      </div>
      {state?.ok === true && (
        <p role="status" className="text-sm text-muted-foreground">
          Password changed. Other sessions were signed out.
        </p>
      )}
      {state?.ok === false && (
        <p role="alert" className="text-sm text-destructive break-words">
          {state.message}
        </p>
      )}
      <div>
        <Button type="submit" variant="outline" disabled={pending}>
          Change password
        </Button>
      </div>
    </form>
  );
}
