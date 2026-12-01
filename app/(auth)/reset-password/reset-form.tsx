"use client";

import { useActionState, useId } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { submitViaTransition } from "@/lib/forms/submit";
import {
  requestResetAction,
  resetPasswordAction,
  type RequestResetState,
  type ResetState,
} from "./actions";

export function RequestResetForm() {
  const [state, dispatch, pending] = useActionState<RequestResetState, FormData>(requestResetAction, undefined);
  const id = useId();
  if (state) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {state.answer}. It works for 60 minutes.
      </p>
    );
  }
  return (
    <form onSubmit={(event) => submitViaTransition(event, dispatch)} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-email`}>Email</Label>
        <Input id={`${id}-email`} name="email" type="email" required autoComplete="email" />
      </div>
      <Button type="submit" disabled={pending}>
        Send reset link
      </Button>
    </form>
  );
}

export function NewPasswordForm({ token }: { token: string }) {
  const [state, dispatch, pending] = useActionState<ResetState, FormData>(resetPasswordAction, undefined);
  const id = useId();
  if (state?.ok) {
    return (
      <div role="status" className="flex flex-col gap-2">
        <p className="text-sm font-medium">Your password is changed.</p>
        <p className="text-sm text-muted-foreground">
          Every other session was signed out.{" "}
          <Link href="/login" className="underline underline-offset-4 hover:text-foreground">
            Log in
          </Link>
        </p>
      </div>
    );
  }
  return (
    <form onSubmit={(event) => submitViaTransition(event, dispatch)} className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-password`}>New password</Label>
        <Input
          id={`${id}-password`}
          name="password"
          type="password"
          required
          minLength={12}
          autoComplete="new-password"
        />
      </div>
      {state && !state.ok && (
        <p role="alert" className="text-sm text-destructive break-words">
          {state.message}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        Set new password
      </Button>
    </form>
  );
}
