import { redirect } from "next/navigation";
import { isFirstRun } from "@/lib/auth/first-run";
import { getUser } from "@/lib/auth/session";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import Link from "next/link";
import { env } from "@/lib/env";
import { features } from "@/lib/hosted/features";
import { SourceLink } from "@/components/source-link";
import { LoginForm } from "./login-form";
import { DemoButton } from "./demo-button";

export const dynamic = "force-dynamic";

export default async function LoginPage(props: PageProps<"/login">) {
  const searchParams = await props.searchParams;
  const on = features();
  // The demo and public sign-up are exclusive: a hosted boot refuses DEMO_MODE.
  const demo = env().DEMO_MODE && !on.hosted;
  // A demo instance may have no owner account at all; its visitors only ever
  // use demo copies, so first-run setup is not where they should land.
  if (!demo && (await isFirstRun())) {
    redirect("/setup");
  }

  if (await getUser()) {
    redirect("/board");
  }

  const from = typeof searchParams.from === "string" ? searchParams.from : undefined;
  const deleted = searchParams.deleted === "1";

  return (
    <main className="relative flex min-h-dvh items-center justify-center p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          {/* A real <h1>, not <CardTitle>: CardTitle is a plain div with no
              heading semantics (a Card is not always a page's main heading),
              and this page's title is its only heading. The className copies
              CardTitle's own styling so the look is unchanged. */}
          <h1 className="font-heading text-base leading-snug font-medium">Log in</h1>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          {demo && (
            <>
              <DemoButton />
              <Separator />
            </>
          )}
          {deleted && (
            <p role="status" className="text-sm text-muted-foreground">
              Your account is deleted.
            </p>
          )}
          <LoginForm from={from} />
          {(on.passwordReset || on.publicSignup) && (
            <div className="flex flex-col gap-1 text-sm text-muted-foreground">
              {on.passwordReset && (
                <Link href="/reset-password" className="underline underline-offset-4 hover:text-foreground">
                  Forgot your password
                </Link>
              )}
              {on.publicSignup && (
                <Link href="/signup" className="underline underline-offset-4 hover:text-foreground">
                  Create an account
                </Link>
              )}
            </div>
          )}
        </CardContent>
      </Card>
      <footer className="absolute inset-x-0 bottom-0 p-4 text-center text-xs text-muted-foreground">
        <SourceLink />
      </footer>
    </main>
  );
}
