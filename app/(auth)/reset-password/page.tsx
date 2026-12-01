import Link from "next/link";
import { notFound } from "next/navigation";
import { features } from "@/lib/hosted/features";
import { AuthShell } from "@/components/auth/auth-shell";
import { NewPasswordForm, RequestResetForm } from "./reset-form";

export const dynamic = "force-dynamic";

export default async function ResetPasswordPage(props: PageProps<"/reset-password">) {
  if (!features().passwordReset) notFound();
  const searchParams = await props.searchParams;
  const token = typeof searchParams.token === "string" ? searchParams.token : undefined;

  return (
    <AuthShell
      title={token ? "Choose a new password" : "Reset your password"}
      description={token ? undefined : "Type your email and we will send a link that works for 60 minutes."}
    >
      {token ? <NewPasswordForm token={token} /> : <RequestResetForm />}
      <p className="text-sm text-muted-foreground">
        <Link href="/login" className="underline underline-offset-4 hover:text-foreground">
          Back to log in
        </Link>
      </p>
    </AuthShell>
  );
}
