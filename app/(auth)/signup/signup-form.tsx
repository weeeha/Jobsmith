"use client";

import { useActionState, useId } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { submitViaTransition } from "@/lib/forms/submit";
import { signUpAction, type SignUpState } from "./actions";

export function SignUpForm({ inviteRequired }: { inviteRequired: boolean }) {
  const [state, dispatch, pending] = useActionState<SignUpState, FormData>(signUpAction, undefined);
  const ids = useId();

  if (state?.ok) {
    return (
      <div role="status" className="flex flex-col gap-2">
        <p className="text-sm font-medium">Check your email.</p>
        <p className="text-sm text-muted-foreground">
          If this address can be used, a link is on its way. It works for 24 hours.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={(event) => submitViaTransition(event, dispatch)} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${ids}-name`}>Name</Label>
        <Input id={`${ids}-name`} name="name" required autoComplete="name" />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${ids}-email`}>Email</Label>
        <Input id={`${ids}-email`} name="email" type="email" required autoComplete="email" />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${ids}-password`}>Password</Label>
        <Input
          id={`${ids}-password`}
          name="password"
          type="password"
          required
          minLength={12}
          autoComplete="new-password"
          aria-describedby={`${ids}-password-hint`}
        />
        <p id={`${ids}-password-hint`} className="text-xs text-muted-foreground">
          At least 12 characters.
        </p>
      </div>
      {inviteRequired && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${ids}-invite`}>Invite code</Label>
          <Input id={`${ids}-invite`} name="invite" required autoComplete="off" />
        </div>
      )}
      <div className="flex items-start gap-2">
        <input
          id={`${ids}-terms`}
          name="acceptTerms"
          type="checkbox"
          required
          className="mt-0.5 size-4 shrink-0 accent-primary"
        />
        <Label htmlFor={`${ids}-terms`} className="font-normal leading-snug">
          I accept the{" "}
          <Link href="/terms" className="underline underline-offset-4">
            terms
          </Link>{" "}
          and the{" "}
          <Link href="/privacy" className="underline underline-offset-4">
            privacy page
          </Link>
          .
        </Label>
      </div>
      {state && !state.ok && (
        <p role="alert" className="text-sm text-destructive break-words">
          {state.message}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        Create account
      </Button>
    </form>
  );
}
