import { notFound } from "next/navigation";
import { isFirstRun } from "@/lib/auth/first-run";
import { env } from "@/lib/env";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { getRegistry } from "@/lib/packs/registry";
import { SetupForm } from "./setup-form";

export const dynamic = "force-dynamic";

export default async function SetupPage() {
  if (!(await isFirstRun())) {
    notFound();
  }

  const production = process.env.NODE_ENV === "production";
  const setupTokenConfigured = Boolean(env().SETUP_TOKEN);
  const packs = getRegistry()
    .list()
    .map(({ pack }) => ({ id: pack.id, name: pack.name, description: pack.description }));
  const locked = production && !setupTokenConfigured;

  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          {/* A real <h1>, not <CardTitle>: CardTitle is a plain div with no
              heading semantics (a Card is not always a page's main heading),
              and this page's title is its only heading. The className copies
              CardTitle's own styling so the look is unchanged. */}
          <h1 className="font-heading text-base leading-snug font-medium">
            Create the first account
          </h1>
          <CardDescription>
            This runs once. After this account exists, sign-up closes unless it
            is explicitly allowed.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {locked ? (
            <p className="text-sm text-muted-foreground">
              First-run setup is locked. Set the SETUP_TOKEN environment
              variable, redeploy, then open this page again.
            </p>
          ) : (
            <SetupForm requireSetupToken={setupTokenConfigured} packs={packs} />
          )}
        </CardContent>
      </Card>
    </main>
  );
}
