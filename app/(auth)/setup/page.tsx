import { notFound } from "next/navigation";
import { isFirstRun } from "@/lib/auth/first-run";
import { env } from "@/lib/env";
import { AUTH_PANEL_CLASS, AUTH_TITLE_CLASS, AuthMark } from "@/components/auth/auth-mark";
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
      <div className={AUTH_PANEL_CLASS}>
        <AuthMark />
        <div className="flex flex-col gap-1">
          <h1 className={AUTH_TITLE_CLASS}>Create the first account</h1>
          <p className="text-muted-foreground">
            This runs once. After this account exists, sign-up closes unless it
            is explicitly allowed.
          </p>
        </div>
        {locked ? (
          <p className="text-muted-foreground">
            First-run setup is locked. Set the SETUP_TOKEN environment
            variable, redeploy, then open this page again.
          </p>
        ) : (
          <SetupForm requireSetupToken={setupTokenConfigured} packs={packs} />
        )}
      </div>
    </main>
  );
}
