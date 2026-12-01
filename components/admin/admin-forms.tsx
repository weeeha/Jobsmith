"use client";

import { useActionState, useId } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { submitViaTransition } from "@/lib/forms/submit";
import {
  compCreditsAction,
  suspendAction,
  unsuspendAction,
  type AdminFormState,
} from "@/app/(app)/admin/actions";

const SELECT_CLASS =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function Result({ state }: { state: AdminFormState }) {
  if (!state) return null;
  return state.ok ? (
    <p role="status" className="text-sm text-muted-foreground">
      {state.message}
    </p>
  ) : (
    <p role="alert" className="break-words text-sm text-destructive">
      {state.message}
    </p>
  );
}

export function CompForm({ userId }: { userId: string }) {
  const [state, dispatch, pending] = useActionState<AdminFormState, FormData>(compCreditsAction, undefined);
  const id = useId();
  return (
    <form onSubmit={(event) => submitViaTransition(event, dispatch)} className="flex max-w-sm flex-col gap-3" noValidate>
      <h2 className="text-base font-semibold">Comp credits</h2>
      <input type="hidden" name="userId" value={userId} />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-amount`}>Credits (1 to 1,000)</Label>
        <Input id={`${id}-amount`} name="amount" inputMode="numeric" autoComplete="off" />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-reason`}>Reason</Label>
        <select id={`${id}-reason`} name="reason" defaultValue="support" className={SELECT_CLASS}>
          <option value="support">Support</option>
          <option value="beta">Beta</option>
          <option value="refund">Refund</option>
          <option value="abuse">Abuse</option>
          <option value="payment_dispute">Payment dispute</option>
          <option value="other">Other</option>
        </select>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-note`}>Note (200 characters at most)</Label>
        <Input id={`${id}-note`} name="note" maxLength={200} autoComplete="off" />
      </div>
      <Result state={state} />
      <div>
        <Button type="submit" variant="outline" disabled={pending}>
          Comp credits
        </Button>
      </div>
    </form>
  );
}

export function SuspendForm({ userId, suspended }: { userId: string; suspended: boolean }) {
  const [state, dispatch, pending] = useActionState<AdminFormState, FormData>(
    suspended ? unsuspendAction : suspendAction,
    undefined,
  );
  const id = useId();
  return (
    <form onSubmit={(event) => submitViaTransition(event, dispatch)} className="flex max-w-sm flex-col gap-3" noValidate>
      <h2 className="text-base font-semibold">{suspended ? "Unsuspend" : "Suspend"}</h2>
      <input type="hidden" name="userId" value={userId} />
      {suspended ? null : (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-reason`}>Reason</Label>
          <select id={`${id}-reason`} name="reason" defaultValue="abuse" className={SELECT_CLASS}>
            <option value="abuse">Abuse</option>
            <option value="payment_dispute">Payment dispute</option>
            <option value="other">Other</option>
          </select>
        </div>
      )}
      <Result state={state} />
      <div>
        <Button type="submit" variant="outline" disabled={pending}>
          {suspended ? "Unsuspend" : "Suspend"}
        </Button>
      </div>
    </form>
  );
}
