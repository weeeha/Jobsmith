import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getUser } from "@/lib/auth/session";
import { features } from "@/lib/hosted/features";
import { AuthShell } from "@/components/auth/auth-shell";
import { ResendForm } from "./resend-form";

export const dynamic = "force-dynamic";

export default async function VerifyEmailPage(props: PageProps<"/verify-email">) {
  if (!features().emailVerification) notFound();
  // A verified, signed-in visitor has nothing to wait for. The onboarding page
  // takes this redirect over when it exists.
  if (await getUser()) redirect("/board");
  const searchParams = await props.searchParams;
  const failed = typeof searchParams.error === "string";

  return (
    <AuthShell
      title="Check your email."
      description="We sent a link to finish creating your account. It works for 24 hours."
    >
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          That link has expired or was already used. Ask for a new one below.
        </p>
      )}
      <div className="flex flex-col gap-2">
        <h2 className="text-sm font-medium">No email yet</h2>
        <p className="text-sm text-muted-foreground">
          Check the spam folder, or type your address again and we will send another link.
        </p>
        <ResendForm />
      </div>
      <p className="text-sm text-muted-foreground">
        Verified already?{" "}
        <Link href="/login" className="underline underline-offset-4 hover:text-foreground">
          Log in
        </Link>
      </p>
    </AuthShell>
  );
}
