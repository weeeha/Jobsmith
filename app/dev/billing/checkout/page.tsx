import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth/session";
import { PLAN_LABELS } from "@/lib/billing/plans";
import { features } from "@/lib/hosted/features";
import { failPaymentAction, payAction } from "./actions";

export const dynamic = "force-dynamic";

export const metadata = { title: "Test checkout" };

// A stand-in for the provider's hosted page, for development and the end to end
// suite. It is a 404 unless billing is on, the driver is the fake one and fake
// drivers are allowed (never a production deployment).
export default async function FakeCheckoutPage(props: PageProps<"/dev/billing/checkout">) {
  const user = await requireUser();
  if (!features().billing) notFound();
  const { fakeCheckoutDeps, fakeCheckoutSession } = await import("@/lib/billing/runtime");
  if (!fakeCheckoutDeps()) notFound();
  const searchParams = await props.searchParams;
  const portal = typeof searchParams.portal === "string" ? searchParams.portal : null;
  const back = typeof searchParams.return === "string" ? searchParams.return : "/settings/plan";
  if (portal) {
    return (
      <main className="mx-auto flex max-w-md flex-col gap-4 p-6">
        <h1 className="text-lg font-semibold">Test billing portal</h1>
        <p className="text-sm text-muted-foreground">A stand-in for the provider&apos;s portal. Nothing here changes a plan.</p>
        <a href={back} className="text-sm underline underline-offset-4">
          Back to the app
        </a>
      </main>
    );
  }
  const sessionId = typeof searchParams.session === "string" ? searchParams.session : "";
  const session = sessionId ? await fakeCheckoutSession(user.id, sessionId) : null;
  if (!session) notFound();
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 p-6">
      <h1 className="text-lg font-semibold">Test checkout</h1>
      <p className="break-words text-sm">
        {PLAN_LABELS[session.plan]} for {session.email}. No card is charged.
      </p>
      <form className="flex flex-wrap gap-3">
        <input type="hidden" name="session" value={sessionId} />
        <Button type="submit" formAction={payAction}>
          Pay
        </Button>
        <Button type="submit" variant="outline" formAction={failPaymentAction}>
          Fail payment
        </Button>
      </form>
    </main>
  );
}
