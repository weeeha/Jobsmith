import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getUser } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { features } from "@/lib/hosted/features";
import { AuthShell } from "@/components/auth/auth-shell";
import { SignUpForm } from "./signup-form";

export const dynamic = "force-dynamic";

export default async function SignUpPage() {
  if (!features().publicSignup) notFound();
  if (await getUser()) redirect("/board");

  return (
    <AuthShell title="Create your account" description="Verify your email, then start tracking your search.">
      <SignUpForm inviteRequired={Boolean(env().HOSTED?.inviteCode)} />
      <p className="text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href="/login" className="underline underline-offset-4 hover:text-foreground">
          Log in
        </Link>
      </p>
    </AuthShell>
  );
}
