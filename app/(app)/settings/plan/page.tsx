import Link from "next/link";
import { notFound } from "next/navigation";
import { BillingButtons } from "@/components/billing/billing-buttons";
import { ReturnPoller } from "@/components/billing/return-poller";
import { requireUser } from "@/lib/auth/session";
import { PLAN_LABELS } from "@/lib/billing/plans";
import { features } from "@/lib/hosted/features";
import { openPortalAction, readPlanAction, startCheckoutAction } from "./actions";

export const dynamic = "force-dynamic";

export const metadata = { title: "Plan and billing" };

export default async function PlanPage(props: PageProps<"/settings/plan">) {
  const user = await requireUser();
  if (!features().billing) notFound();
  const searchParams = await props.searchParams;
  const returning = searchParams.checkout === "done";
  const { readPlanForUser } = await import("@/lib/billing/runtime");
  const reading = await readPlanForUser(user.id);
  const paid = reading.plan === "standard" || reading.plan === "plus";
  return (
    <div className="page-column flex flex-col gap-6 px-4 pt-5 pb-6 md:px-6">
      <h1 className="text-xl leading-7 font-semibold">Plan and billing</h1>
      {returning ? <ReturnPoller initial={reading} readPlan={readPlanAction} /> : null}
      <p className="text-sm">
        Your plan is <span className="font-medium">{PLAN_LABELS[reading.plan]}</span>.
      </p>
      <BillingButtons paid={paid} startCheckout={startCheckoutAction} openPortal={openPortalAction} />
      <Link href="/settings" className="text-sm underline underline-offset-4">
        Back to Settings
      </Link>
    </div>
  );
}
