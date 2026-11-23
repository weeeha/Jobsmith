"use client";

import * as React from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PLANS, PLAN_LABELS, TRIAL_DAYS, GB, MB, type PlanName } from "@/lib/billing/plans";
import type { UrlResult } from "@/lib/billing/action-result";
import { cn } from "@/lib/utils";

const ORDER: PlanName[] = ["trial", "free", "standard", "plus"];

function storageText(bytes: number): string {
  return bytes >= GB ? `${bytes / GB} GB` : `${Math.round(bytes / MB)} MB`;
}

function creditsText(plan: PlanName): string {
  const credits = PLANS[plan].credits;
  if (plan === "trial") return `${credits} credits to start`;
  return credits === 0 ? "No monthly credits" : `${credits.toLocaleString("en-US")} credits a month`;
}

function describe(plan: PlanName): string {
  if (plan === "trial") return `${TRIAL_DAYS} days, no card needed.`;
  if (plan === "free") return "Keep your jobs and documents. Writing and voice need credits.";
  return "Billed monthly. Change or cancel from Manage billing.";
}

// Every number comes from PLANS, which holds the owner's placeholders.
export function PlanCards({
  signedIn,
  current,
  startCheckout,
}: {
  signedIn: boolean;
  current: PlanName | null;
  startCheckout: (plan: "standard" | "plus") => Promise<UrlResult>;
}) {
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function choose(plan: "standard" | "plus") {
    setBusy(plan);
    setError(null);
    const result = await startCheckout(plan);
    if (result.ok) {
      // Stripe's page is a plain navigation: no script, no frame.
      window.location.assign(result.url);
      return;
    }
    setError(result.message);
    setBusy(null);
  }

  return (
    <div className="flex flex-col gap-4">
      <ul className="grid gap-4 sm:grid-cols-2">
        {ORDER.map((plan) => {
          const paidPlan = plan === "standard" || plan === "plus";
          return (
            <li key={plan} className="min-w-0">
              <Card className="h-full">
                <CardHeader>
                  <CardTitle>{PLAN_LABELS[plan]}</CardTitle>
                  <CardDescription>{PLANS[plan].price === 0 ? "$0" : `$${PLANS[plan].price} a month`}</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col gap-3">
                  <ul className="flex flex-col gap-1 text-sm">
                    <li>{creditsText(plan)}</li>
                    <li>{storageText(PLANS[plan].storageBytes)} of storage</li>
                  </ul>
                  <p className="break-words text-sm text-muted-foreground">{describe(plan)}</p>
                  {current === plan ? <p className="text-sm font-medium">Your current plan</p> : null}
                  {paidPlan ? (
                    <div className="mt-auto">
                      {signedIn ? (
                        <Button type="button" disabled={busy !== null || current === plan} onClick={() => choose(plan)}>
                          {busy === plan ? "Opening checkout" : `Choose ${PLAN_LABELS[plan]}`}
                        </Button>
                      ) : (
                        <a href="/signup" className={cn(buttonVariants({ variant: "default" }))}>
                          Choose {PLAN_LABELS[plan]}
                        </a>
                      )}
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            </li>
          );
        })}
      </ul>
      <p role="alert" className="min-h-5 text-sm text-destructive">
        {error}
      </p>
    </div>
  );
}
